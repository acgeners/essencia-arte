#!/usr/bin/env node
// Item 39b de ponta a ponta, no navegador, contra o app e o banco LOCAIS:
//   - o cliente vê as mensagens aprovadas quando o telefone ou a conexão estão
//     no limite; nada é gravado e a sacola fica;
//   - com uma conexão nova, a compra passa e a origem gravada é o HMAC esperado;
//   - o painel distingue: funcionamento normal; pedidos sem proteção por origem
//     (sem IP; versão anterior do site); e a limpeza aguardando a primeira
//     execução, comprovada, atrasada ou com erro (dados com mais de 72 h);
//   - a rota de diagnóstico só responde com token assinado e no prazo, e não
//     devolve IP nem HMAC;
//   - modo --sem-configuracao (app sem o segredo): o painel acusa a configuração
//     ausente mesmo sem pedidos, e a compra continua passando.
// A origem é simulada pelo cabeçalho de teste do pnpm dev:local (x-origem-teste).
// Apaga os pedidos de teste no fim; limpa só os dados efêmeros de origem do banco local.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:limites
//      ORIGEM_HMAC_SEGREDO= pnpm dev:local; pnpm test:limites --sem-configuracao

import { createHmac, randomBytes, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { sqlApagaLancamentos, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { abrirComAparelho } from "../helpers/aparelho.mjs"
import { cadastrarSegundoFator, entrarNoPainel } from "../helpers/segundo-fator.mjs"

const APP = "http://localhost:3200"
const SEM_CONFIGURACAO = process.argv.includes("--sem-configuracao")
const SEGREDO = process.env.ORIGEM_HMAC_SEGREDO ?? "segredo-de-teste-local-com-mais-de-32-caracteres" // o do pnpm dev:local
const RODADA = randomBytes(3).toString("hex")
const NOME = `E2E limites ${RODADA}`
const EMAIL = `limites-e2e-${RODADA}@teste.invalid`
const SENHA = randomBytes(12).toString("hex")

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (!(await fetch(APP + "/login").catch(() => null))?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

const um = (q) => sql(q).split("\n")[0]
const PRODUTO = um("SELECT p.id FROM products p WHERE coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado' ORDER BY p.name LIMIT 1")
const COR = um(`SELECT o.id FROM options o WHERE o.type = 'color' AND o.is_active AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${PRODUTO}')) ORDER BY o.name LIMIT 1`)
const PRECO = Number(um(`SELECT base_price FROM products WHERE id = '${PRODUTO}'`))
const RETIRADA = um("SELECT id FROM options WHERE type = 'shipping' AND name ILIKE 'Retirar%' LIMIT 1")
const telefone = () => "119" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0")
const hmac = (ip) => createHmac("sha256", SEGREDO).update(`origem:${ip}`).digest("hex")
const pedidosDoTelefone = (t) => um(`SELECT count(*) FROM orders WHERE customer_phone = '${t}'`)

const item = () => ({
  id: randomUUID(), displayName: "Canetas – teste", categoryName: "Canetas", imageSrc: null, totalPrice: PRECO, productionDays: { min: 3, max: 5 },
  wizardState: { step: 3, categorySlug: "canetas", productId: PRODUTO, modelId: null, personalization: { enabled: false, name: "" },
    colors: { primaryId: COR, secondaryEnabled: false, secondaryId: null }, glitter: { enabled: false, glitterId: null, tasselColorId: null },
    extras: [], packaging: { type: "self", optionId: null, message: "" }, idempotencyKey: "e2e", productDrafts: {}, hasHydrated: true },
})

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const erros = []
const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

/** Uma aba "de outra conexão": o cabeçalho de teste faz o papel do IP. */
async function aba(ip) {
  const ctx = await browser.newContext(ip ? { extraHTTPHeaders: { "x-origem-teste": ip } } : {})
  await ctx.route("https://api.whatsapp.com/**", (r) => r.abort())
  const p = await ctx.newPage()
  p.setDefaultTimeout(30000)
  p.on("pageerror", (e) => erros.push(e.message))
  return p
}
/** Sacola com uma peça e confirmação com o telefone dado; devolve o alerta ou "criado". */
async function comprar(p, tel) {
  await abrirComAparelho(p, APP + "/", {
    sacola: { items: [item()], delivery: { type: "pickup", shippingOptionId: RETIRADA, cep: "", shippingQuote: null, address: null } },
  })
  await p.locator('button[title="Minha Sacola"]').first().click()
  await p.getByRole("button", { name: "Finalizar Pedido" }).click()
  await p.fill("#cart-name", NOME)
  await p.fill("#cart-phone", tel)
  await p.getByRole("button", { name: "Confirmar e pagar" }).click()
  await p.getByText("Pedido criado!").or(p.getByRole("alert").filter({ hasText: /\w/ })).first().waitFor()
    .catch(async (e) => { await p.screenshot({ path: process.env.CAPTURA ?? "/dev/null" }).catch(() => {}); throw e })
  if (await p.getByText("Pedido criado!").count()) return "criado"
  return (await p.getByRole("alert").filter({ hasText: /\w/ }).allInnerTexts()).join(" | ")
}
const sacola = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-cart") ?? "{}").state?.items?.length ?? 0)

// Admin fictício
sql(`DELETE FROM auth.users WHERE email = '${EMAIL}'`)
const admin = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: SENHA, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())
const SEGREDO_TOTP = await cadastrarSegundoFator(status, EMAIL, SENHA)
async function painel() {
  const p = await aba()
  await entrarNoPainel(p, APP, EMAIL, SENHA, SEGREDO_TOTP)
  return p
}
const estadoNoPainel = async (pa) => {
  await pa.goto(`${APP}/admin/pedidos`)
  const el = pa.getByTestId("protecao-compras")
  return { estado: await el.getAttribute("data-estado"), limpeza: await el.getAttribute("data-limpeza"), texto: (await el.innerText()).replace(/\s+/g, " ") }
}
const JOBID = () => um("SELECT jobid FROM cron.job WHERE jobname = 'essencia-limpeza-origem'")
/** Simula uma execução da rotina (só no banco local): runid negativo, apagado no fim. */
const execucao = (status, minutosAtras) => sql(`INSERT INTO cron.job_run_details (jobid, runid, database, username, command, status, return_message, start_time, end_time)
  VALUES (${JOBID()}, -${Math.floor(Math.random() * 1e9)}, 'postgres', 'postgres', 'teste', '${status}', 'teste', now() - interval '${minutosAtras + 1} minutes', now() - interval '${minutosAtras} minutes')`)
const origemOk = (ip) => ({ situacao: "ok", hash: hmac(ip) })

// Só os dados efêmeros de origem e recusas do banco LOCAL: cada estado do painel começa limpo.
sql("DELETE FROM public.compras_por_origem; DELETE FROM public.recusas_por_limite;")
let etapa = ""
try {
  const pa = await painel()
  if (SEM_CONFIGURACAO) {
    etapa = "sem configuração"
    const antes = await estadoNoPainel(pa)
    const c = await aba("203.0.113.60")
    const r = await comprar(c, telefone())
    const situacao = um(`SELECT c.situacao FROM compras_por_origem c JOIN orders o ON o.id = c.order_id WHERE o.customer_name = '${NOME}' ORDER BY c.criado_em DESC LIMIT 1`)
    confere("sem o segredo: o painel acusa a configuração ausente mesmo sem pedidos recentes; a compra passa e fica registrada como sem configuração",
      antes.estado === "sem_configuracao" && antes.texto.includes("ORIGEM_HMAC_SEGREDO") && r === "criado" && situacao === "sem_configuracao",
      `${antes.estado} | ${antes.texto.slice(0, 120)} | compra: ${r} | ${situacao}`)
  } else {
    // 1. Limite por telefone ------------------------------------------------------
    etapa = "telefone"
    const t = telefone()
    for (let i = 0; i < 3; i++) sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [], 10, { telefone: t, origem: origemOk(`198.51.100.${i}`) })}`)
    const c1 = await aba("203.0.113.40")
    const r1 = await comprar(c1, t)
    confere("telefone com 3 pedidos aguardando: a mensagem aprovada, nada gravado, a peça continua na sacola",
      r1.includes("Você já tem 3 pedidos aguardando pagamento") && pedidosDoTelefone(t) === "3" && (await sacola(c1)) === 1, r1)

    // 2. Limite por origem ----------------------------------------------------------
    etapa = "origem"
    for (let i = 0; i < 5; i++) {
      sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [], 10, { telefone: telefone(), origem: origemOk("203.0.113.50") })}`)
    }
    const c2 = await aba("203.0.113.50")
    const t2 = telefone()
    const r2 = await comprar(c2, t2)
    confere("conexão com 5 pedidos aguardando: a mensagem aprovada, nada gravado, a peça continua na sacola",
      r2.includes("Recebemos muitos pedidos desta conexão") && pedidosDoTelefone(t2) === "0" && (await sacola(c2)) === 1, r2)
    const recusas = um("SELECT string_agg(tipo, ',' ORDER BY tipo) FROM public.recusas_por_limite")
    confere("as duas recusas foram contadas (sem dados pessoais)", recusas === "origem,telefone", recusas)

    // 3. Conexão nova: compra normal; origem gravada = HMAC esperado --------------------
    etapa = "compra normal"
    const c3 = await aba("203.0.113.51")
    const t3 = telefone()
    const r3 = await comprar(c3, t3)
    const gravada = um(`SELECT c.situacao || '|' || c.origem FROM compras_por_origem c JOIN orders o ON o.id = c.order_id WHERE o.customer_phone = '${t3}'`)
    confere("conexão nova: a compra passa e a origem gravada é o HMAC do IP com o segredo (o IP não é gravado)",
      r3 === "criado" && gravada === `ok|${hmac("203.0.113.51")}` && !um("SELECT string_agg(coalesce(origem, ''), '') FROM compras_por_origem").includes("203.0.113"),
      gravada.slice(0, 20))

    // 4. Painel: funcionamento normal; a limpeza sem execução e depois comprovada ----
    etapa = "painel normal"
    sql("DELETE FROM cron.job_run_details")
    const aguardando = await estadoNoPainel(pa)
    execucao("succeeded", 30)
    const comprovada = await estadoNoPainel(pa)
    confere("painel normal: recusas das últimas 24 h, sem identificadores; a limpeza \"aguardando a primeira execução\" e, depois de uma execução bem-sucedida, \"comprovada\"",
      aguardando.estado === "normal" && aguardando.limpeza === "aguardando_primeira" && aguardando.texto.includes("1 por telefone, 1 por origem") &&
        comprovada.estado === "normal" && comprovada.limpeza === "comprovada" && !/[0-9a-f]{64}/.test(comprovada.texto),
      `${aguardando.limpeza} → ${comprovada.limpeza} | ${comprovada.texto}`)
    sql("DELETE FROM cron.job_run_details")
    execucao("succeeded", 180)
    const atrasada = await estadoNoPainel(pa)
    sql("DELETE FROM cron.job_run_details")
    confere("limpeza atrasada (último sucesso há 3 h): o painel acusa", atrasada.limpeza === "falha" && atrasada.texto.includes("atrasada"), atrasada.texto.slice(0, 160))

    // 4b. Pedido da versão anterior do site (sem p_origem): sem proteção por origem
    etapa = "app anterior"
    sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [], 10, { telefone: telefone() })}`)
    const anterior = await estadoNoPainel(pa)
    confere("pedido da versão anterior do site: o painel mostra pedidos sem proteção por origem, com o motivo",
      anterior.estado === "sem_protecao" && anterior.texto.includes("versão anterior do site: 1"), anterior.texto.slice(0, 200))

    // 5. Painel: falha na identificação (pedido sem IP) -----------------------------------
    etapa = "sem IP"
    const c4 = await aba() // sem o cabeçalho de origem
    const r4 = await comprar(c4, telefone())
    const semIp = await estadoNoPainel(pa)
    confere("pedido sem IP: a compra passa; o painel acusa falha na identificação (e não configuração ausente)",
      r4 === "criado" && semIp.estado === "falha_identificacao" && semIp.texto.includes("Falha ao identificar a origem em 1 pedido"), semIp.texto.slice(0, 160))

    // 6. Painel: limpeza ------------------------------------------------------------------
    etapa = "limpeza"
    sql(`UPDATE public.compras_por_origem SET criado_em = now() - interval '80 hours'
          WHERE order_id = (SELECT id FROM orders WHERE customer_phone = '${t3}')`)
    const velho = await estadoNoPainel(pa)
    sql("SELECT public.limpar_dados_de_origem()")
    const limpo = await estadoNoPainel(pa)
    execucao("succeeded", 20)
    execucao("failed", 5)
    const falhou = await estadoNoPainel(pa)
    sql("DELETE FROM cron.job_run_details WHERE runid < 0")
    confere("limpeza: dado com mais de 72 h é acusado; depois da limpeza some; uma execução com erro é acusada",
      velho.texto.includes("mais de 72 horas") && !limpo.texto.includes("mais de 72 horas") && falhou.texto.includes("A última limpeza dos dados de origem falhou"),
      `${velho.estado} → ${limpo.estado} → ${falhou.estado}`)
  }
  // 7. Rota de diagnóstico: só com token assinado e no prazo; sem IP nem HMAC ---------
  etapa = "diagnóstico"
  const token = (ate) => ({ "x-diagnostico-ate": String(ate), "x-diagnostico-assinatura": createHmac("sha256", SEGREDO).update(`diagnostico-origem:${ate}`).digest("hex") })
  const semToken = (await fetch(`${APP}/api/origem`)).status
  const vencido = (await fetch(`${APP}/api/origem`, { headers: token(Date.now() - 1000) })).status
  const longo = (await fetch(`${APP}/api/origem`, { headers: token(Date.now() + 40 * 60_000) })).status
  const valido = await fetch(`${APP}/api/origem`, { headers: { ...token(Date.now() + 5 * 60_000), "x-diagnostico-esperado": "198.51.100.9", "x-origem-teste": "198.51.100.9" } })
  const corpo = await valido.text()
  confere("diagnóstico: 404 sem token, com token vencido ou com prazo longo demais; com token válido, responde sem IP nem HMAC",
    semToken === 404 && vencido === 404 && longo === 404 && valido.status === (SEM_CONFIGURACAO ? 404 : 200) &&
      !corpo.includes("198.51.100") && !/[0-9a-f]{64}/.test(corpo),
    `${semToken}/${vencido}/${longo}/${valido.status} ${corpo.slice(0, 160)}`)

  confere("nenhum erro de JavaScript nas páginas", erros.length === 0, erros.slice(0, 2).join(" | "))
} catch (e) {
  confere("o roteiro chegou ao fim", false, `etapa "${etapa}": ${String(e.message ?? e).split("\n")[0]}`)
} finally {
  await browser.close()
  sql(`${sqlApagaLancamentos(`customer_name = '${NOME}'`)}
       DELETE FROM order_item_extras WHERE order_item_id IN (SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.customer_name = '${NOME}');
       DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_name = '${NOME}');
       DELETE FROM orders WHERE customer_name = '${NOME}';
       DELETE FROM public.recusas_por_limite;
       DELETE FROM auth.users WHERE id = '${admin.id}';`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações dos limites passaram (app e banco locais${SEM_CONFIGURACAO ? ", sem configuração" : ""}).`)
process.exit(ok === resultados.length ? 0 : 1)
