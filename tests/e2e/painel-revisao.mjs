#!/usr/bin/env node
// Item 39a de ponta a ponta, no navegador, contra o app e o banco LOCAIS:
// pedidos aguardando pagamento com 10 h, 50 h e 80 h (e um pago com 100 h);
// confere que a lista (filtro "A revisar" e marcações), o painel inicial, a
// página do pedido (prazo, roteiro, lembrete, avisos do cancelamento) e o
// estoque (reservado por pedidos não pagos) concordam entre si e com o banco;
// e que o cliente vê o prazo no acompanhamento. Não envia mensagem (só lê o
// link do WhatsApp); cancela só um pedido de teste local. Apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:revisao

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { liberaConfirmacoes, sqlApagaLancamentos, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { cadastrarSegundoFator, entrarNoPainel } from "../helpers/segundo-fator.mjs"

const APP = "http://localhost:3200"
const RODADA = randomBytes(3).toString("hex")
const EMAIL = `revisao-e2e-${RODADA}@teste.invalid`
const SENHA = randomBytes(12).toString("hex")
const NOME = `E2E revisão ${RODADA}`
const H = 3_600_000

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (!(await fetch(APP + "/login").catch(() => null))?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

// Mesmo formato do formatDateTime do app (fuso da loja).
const fmt = (d) =>
  `${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d)} às ` +
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d)
const semNbsp = (t) => t.replace(/ /g, " ")

// Admin fictício e quatro pedidos com um adicional físico X.
sql(`DELETE FROM auth.users WHERE email = '${EMAIL}'`)
const admin = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: SENHA, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())
const SEGREDO = await cadastrarSegundoFator(status, EMAIL, SENHA)
const X = sql(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.name LIMIT 1`)
const estoqueAntes = Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${X}'`))
const novo = (horas) => {
  const id = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X])}`).split("\n").pop()
  sql(`UPDATE orders SET created_at = now() - interval '${horas} hours', customer_phone = '11987654321' WHERE id = '${id}'`)
  const [code, criado, pix] = sql(`SELECT code || '|' || to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '|' || pix_copia_e_cola FROM orders WHERE id = '${id}'`).split("|")
  return { id, code, criado: new Date(criado), pix }
}
const A = novo(10)
const B = novo(50)
const C = novo(80)
const D = novo(100)
sql(`${liberaConfirmacoes(D.id)} UPDATE orders SET status = 'payment_confirmed' WHERE id = '${D.id}'`)
const ids = [A, B, C, D].map((p) => `'${p.id}'`).join(",")

/** O que o banco diz agora (referência para comparar com as telas, mesmo com outros pedidos locais). */
const doBanco = () => {
  const [aRevisar, podeCancelar, reservado, reservadoARevisar] = sql(`SELECT
      count(*) FILTER (WHERE created_at < now() - interval '48 hours') || '|' ||
      count(*) FILTER (WHERE created_at < now() - interval '72 hours') || '|' ||
      coalesce(sum((estoque_reservado->>'${X}')::int), 0) || '|' ||
      coalesce(sum((estoque_reservado->>'${X}')::int) FILTER (WHERE created_at < now() - interval '48 hours'), 0)
    FROM orders WHERE status = 'pending_payment'`).split("|").map(Number)
  return { aRevisar, podeCancelar, reservado, reservadoARevisar }
}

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
let etapa = ""

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  // Nunca abre o WhatsApp.
  await ctx.route("https://api.whatsapp.com/**", (r) => r.abort())
  const p = await ctx.newPage()
  p.setDefaultTimeout(30000)
  p.on("pageerror", (e) => erros.push(e.message))
  await entrarNoPainel(p, APP, EMAIL, SENHA, SEGREDO)

  // 1. Painel inicial ----------------------------------------------------------
  etapa = "painel inicial"
  let banco = doBanco()
  await p.goto(`${APP}/admin`)
  const aviso = semNbsp(await p.getByTestId("aviso-a-revisar").innerText())
  confere("painel inicial: o aviso conta os pedidos a revisar e os que já podem ser cancelados, como o banco",
    aviso.includes(`${banco.aRevisar} pedidos a revisar`) &&
      aviso.includes(`${banco.podeCancelar} ${banco.podeCancelar === 1 ? "já pode ser cancelado" : "já podem ser cancelados"}`),
    aviso.replace(/\n/g, " "))

  // 2. Lista: filtro "A revisar" e marcações ------------------------------------
  etapa = "lista"
  await p.goto(`${APP}/admin/pedidos?status=a-revisar`)
  const contagem = await p.getByText(/pedidos? encontrados? com os filtros/).innerText()
  const tabela = await p.locator("table").innerText()
  confere("lista filtrada \"A revisar\": a mesma contagem do banco e do painel; tem os de 50 h e 80 h, não o de 10 h nem o pago",
    contagem.startsWith(`${banco.aRevisar} `) && tabela.includes(B.code) && tabela.includes(C.code) && !tabela.includes(A.code) && !tabela.includes(D.code),
    contagem)
  await p.goto(`${APP}/admin/pedidos?q=${encodeURIComponent(NOME)}`)
  const situacaoNaLista = async (code) =>
    p.locator("table tr", { hasText: code }).getByTestId("prazo-na-lista").getAttribute("data-situacao").catch(() => null)
  const marcas = [await situacaoNaLista(A.code), await situacaoNaLista(B.code), await situacaoNaLista(C.code), await situacaoNaLista(D.code)]
  confere("lista: 10 h no prazo, 50 h a revisar, 80 h pode cancelar; o pago sem marcação",
    JSON.stringify(marcas) === JSON.stringify(["no_prazo", "a_revisar", "pode_cancelar", null]), JSON.stringify(marcas))

  // 3. Página do pedido de 50 h: prazo, roteiro, lembrete e avisos do cancelamento
  etapa = "pedido a revisar"
  await p.goto(`${APP}/admin/pedidos/${B.id}`)
  const cartaoB = p.getByTestId("prazo-do-pedido")
  const textoB = semNbsp(await cartaoB.innerText())
  const lembrete = semNbsp(new URL(await p.getByTestId("lembrete-whatsapp").getAttribute("href")).searchParams.get("text") ?? "")
  const foneLembrete = new URL(await p.getByTestId("lembrete-whatsapp").getAttribute("href")).searchParams.get("phone")
  confere("pedido de 50 h: \"A revisar\", pagar até (criação + 48 h), cancelável a partir de (criação + 72 h), roteiro sem depender do txid",
    (await cartaoB.getAttribute("data-situacao")) === "a_revisar" && textoB.includes(fmt(new Date(B.criado.getTime() + 48 * H))) &&
      textoB.includes(`a partir de ${fmt(new Date(B.criado.getTime() + 72 * H))}`) && textoB.includes("valor exato da entrada, R$ 5,00") &&
      textoB.includes(B.code.replace("-", "")) && textoB.includes("Nada é cancelado sozinho"),
    textoB.split("\n").slice(0, 6).join(" / "))
  confere("lembrete: abre o WhatsApp do cliente com código, entrada, prazo combinado e o PIX do pedido (nada enviado)",
    foneLembrete === "5511987654321" && lembrete.includes(B.code) && lembrete.includes("R$ 5,00") &&
      lembrete.includes(`O prazo combinado era até ${fmt(new Date(B.criado.getTime() + 48 * H))}`) && lembrete.includes(B.pix) &&
      !/expir|automaticamente/i.test(lembrete),
    lembrete.slice(0, 140))
  await p.getByRole("button", { name: "Cancelar pedido" }).click()
  const avisosB = await p.getByTestId("avisos-cancelamento").innerText()
  await p.getByRole("button", { name: "Voltar" }).click()
  confere("cancelar antes de 72 h: o diálogo orienta (a partir de quando, conferir o extrato, PIX não expira) sem bloquear",
    avisosB.includes(`a partir de ${fmt(new Date(B.criado.getTime() + 72 * H))}`) && avisosB.includes("não expira") &&
      avisosB.includes("extrato") && (await p.getByRole("button", { name: "Cancelar pedido" }).isEnabled()) &&
      sql(`SELECT status FROM orders WHERE id = '${B.id}'`) === "pending_payment",
    avisosB.replace(/\n/g, " / "))

  // 4. Página do pedido de 80 h: pode cancelar; cancela (pedido de teste local)
  etapa = "pedido cancelável"
  await p.goto(`${APP}/admin/pedidos/${C.id}`)
  const situacaoC = await p.getByTestId("prazo-do-pedido").getAttribute("data-situacao")
  await p.getByRole("button", { name: "Cancelar pedido" }).click()
  const avisosC = await p.getByTestId("avisos-cancelamento").innerText()
  const estoqueAntesDeCancelar = Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${X}'`))
  await p.getByRole("button", { name: "Sim, cancelar" }).click()
  await p.getByText("Pedido cancelado. Voltou ao estoque:").waitFor()
  const avisoCliente = semNbsp(new URL(await p.getByRole("link", { name: "Enviar mensagem no WhatsApp" }).getAttribute("href")).searchParams.get("text") ?? "")
  confere("pedido de 80 h: pode cancelar; o diálogo não fala de prazo a esperar; cancelado, o estoque volta e a mensagem pede para não usar mais o PIX",
    situacaoC === "pode_cancelar" && !avisosC.includes("a partir de") && avisosC.includes("não expira") &&
      sql(`SELECT status FROM orders WHERE id = '${C.id}'`) === "cancelled" &&
      Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${X}'`)) === estoqueAntesDeCancelar + 1 &&
      avisoCliente.includes("não use mais o PIX deste pedido") && avisoCliente.includes(C.code),
    avisoCliente.slice(0, 140))

  // 5. Pedido de 10 h no prazo; pedido pago sem cartão de prazo
  etapa = "no prazo e pago"
  await p.goto(`${APP}/admin/pedidos/${A.id}`)
  const textoA = await p.getByTestId("prazo-do-pedido").innerText()
  const situacaoA = await p.getByTestId("prazo-do-pedido").getAttribute("data-situacao")
  await p.goto(`${APP}/admin/pedidos/${D.id}`)
  await p.getByText("Mudar Status").waitFor()
  const cartaoD = await p.getByTestId("prazo-do-pedido").count()
  confere("pedido de 10 h: no prazo, com o tempo que falta; pedido pago: sem cartão de prazo",
    situacaoA === "no_prazo" && /faltam \d+ h/.test(textoA) && cartaoD === 0, `${situacaoA} | ${cartaoD}`)

  // 6. Estoque: reservado por pedidos não pagos, separando os a revisar ----------
  etapa = "estoque"
  banco = doBanco()
  await p.goto(`${APP}/admin/estoque`)
  const linhaX = p.locator(`[data-testid="reserva"][data-opcao="${X}"]`)
  const reservado = Number(await linhaX.locator('[data-campo="reservado"]').innerText())
  const reservadoARevisar = Number(await linhaX.locator('[data-campo="a-revisar"]').innerText())
  confere("estoque: reservado por pedidos aguardando pagamento e a parte dos pedidos a revisar, iguais ao banco",
    reservado === banco.reservado && reservadoARevisar === banco.reservadoARevisar,
    `tela ${reservado}/${reservadoARevisar} | banco ${banco.reservado}/${banco.reservadoARevisar}`)

  // 7. Cliente: o prazo no acompanhamento (só aguardando pagamento) -------------
  etapa = "acompanhamento"
  const prazoNoAcompanhamento = async (code) => {
    await p.goto(`${APP}/pedido/acompanhar`)
    await p.getByPlaceholder("Ex: PED-7KQ4M2XA").fill(code)
    await p.locator('button[type="submit"]').first().click()
    await p.getByText(`Pedido #${code}`).waitFor()
    return p.getByTestId("prazo-pagamento").count().then((n) => (n ? p.getByTestId("prazo-pagamento").innerText() : null))
  }
  const prazoA = await prazoNoAcompanhamento(A.code)
  const prazoD = await prazoNoAcompanhamento(D.code)
  confere("acompanhamento: aguardando pagamento mostra \"pague até\" (criação + 48 h), sem falar em expirar; pago não mostra prazo",
    !!prazoA && prazoA.includes(fmt(new Date(A.criado.getTime() + 48 * H))) && !/expir|cancelad/i.test(prazoA) && prazoD === null,
    `${prazoA} | ${prazoD}`)

  confere("nenhum erro de JavaScript nas páginas", erros.length === 0, erros.slice(0, 2).join(" | "))
} catch (e) {
  confere("o roteiro chegou ao fim", false, `etapa "${etapa}": ${String(e.message ?? e).split("\n")[0]}`)
} finally {
  await browser.close()
  sql(`${sqlApagaLancamentos(`id IN (${ids})`)}
       DELETE FROM order_item_extras WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN (${ids}));
       DELETE FROM order_items WHERE order_id IN (${ids});
       DELETE FROM orders WHERE id IN (${ids});
       UPDATE inventory SET quantity = ${estoqueAntes} WHERE option_id = '${X}';
       DELETE FROM auth.users WHERE id = '${admin.id}';`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da revisão de pedidos passaram (app e banco locais).`)
process.exit(ok === resultados.length ? 0 : 1)
