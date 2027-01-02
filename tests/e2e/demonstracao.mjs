#!/usr/bin/env node
// Modo demonstração (portfólio, 2026-12-15) no navegador, contra o app e o banco
// LOCAIS. Dois modos:
//
//   MODO_DEMONSTRACAO=1 pnpm dev:local (outro terminal); pnpm test:demonstracao
//     A loja em modo demonstração: faixa, checkout com dados de exemplo,
//     pagamento simulado sem nenhum PIX, nenhum link de WhatsApp, cadastro
//     desativado, aviso no painel e NADA gravado no banco (impressão igual antes
//     e depois).
//
//   pnpm dev:local (app comum); pnpm test:demonstracao --trava-banco
//     A trava do banco (configuracao_loja.modo_demonstracao, EA008): o app comum
//     tenta comprar e o banco recusa, sem gravar nada. A chave volta a ficar
//     desligada no fim, mesmo com falha.
//
// Não abre o WhatsApp: qualquer chamada a ele é bloqueada e reprovada.
// Navegador: o Chromium do Playwright (PLAYWRIGHT_CHROMIUM_PATH, se preciso).

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes, randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { abrirComAparelho } from "../helpers/aparelho.mjs"
import { cadastrarSegundoFator, entrarNoPainel, tokenDeAdminVerificado } from "../helpers/segundo-fator.mjs"

const APP = "http://localhost:3200"
const TRAVA_BANCO = process.argv.includes("--trava-banco")

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
const inicio = await fetch(APP).catch(() => null)
if (!inicio?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}
const appEmDemonstracao = (await inicio.text()).includes('data-testid="faixa-demonstracao"')
if (appEmDemonstracao === TRAVA_BANCO) {
  console.error(
    TRAVA_BANCO
      ? "Para --trava-banco, o app precisa estar no modo comum: reinicie com `pnpm dev:local`."
      : "O app não está em modo demonstração: reinicie com `MODO_DEMONSTRACAO=1 pnpm dev:local`."
  )
  process.exit(2)
}

// Catálogo do banco local: uma caneta com um adicional físico, retirada.
const um = (q) => sql(q).split("\n")[0]
const PRODUTO = um("SELECT p.id FROM products p JOIN product_options po ON po.product_id = p.id JOIN options o ON o.id = po.option_id AND o.type = 'extra' ORDER BY p.name LIMIT 1")
const NOME_PRODUTO = um(`SELECT name FROM products WHERE id = '${PRODUTO}'`)
const PRECO = Number(um(`SELECT base_price FROM products WHERE id = '${PRODUTO}'`))
const COR = um(`SELECT o.id FROM options o WHERE o.type = 'color' AND o.is_active AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${PRODUTO}')) ORDER BY o.name LIMIT 1`)
const EXTRA = um(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id JOIN product_options po ON po.option_id = o.id AND po.product_id = '${PRODUTO}' WHERE o.type = 'extra' AND o.is_tangible AND o.is_active ORDER BY o.name LIMIT 1`)
const PRECO_EXTRA = Number(um(`SELECT price FROM options WHERE id = '${EXTRA}'`))
const RETIRADA = um("SELECT id FROM options WHERE type = 'shipping' AND name ILIKE 'Retirar%' LIMIT 1")
const TOTAL = PRECO + PRECO_EXTRA
const reais = (v) => "R$ " + v.toFixed(2).replace(".", ",")
const semNbsp = (t) => t.replace(/ /g, " ")

/** Tudo o que uma compra, um cadastro ou um pagamento poderiam gravar. */
const impressao = () =>
  um(`SELECT concat_ws('|',
    (SELECT count(*) FROM public.orders), (SELECT count(*) FROM public.order_items),
    (SELECT count(*) FROM public.customers), (SELECT count(*) FROM auth.users),
    (SELECT count(*) FROM public.compras_por_origem), (SELECT count(*) FROM public.movimentos_do_pedido),
    (SELECT count(*) FROM public.confirmacoes_do_pedido), (SELECT coalesce(sum(quantity), 0) FROM public.inventory))`)

const peca = () => ({
  step: 3, categorySlug: "canetas", productId: PRODUTO, modelId: null,
  personalization: { enabled: false, name: "" },
  colors: { primaryId: COR, secondaryEnabled: false, secondaryId: null },
  glitter: { enabled: false, glitterId: null, tasselColorId: null },
  extras: [EXTRA], packaging: { type: "self", optionId: null, message: "" },
  idempotencyKey: "e2e", productDrafts: {}, hasHydrated: true,
})
const itemDaSacola = () => ({
  id: randomUUID(), wizardState: peca(), displayName: `Canetas – ${NOME_PRODUTO}`, categoryName: "Canetas",
  imageSrc: null, totalPrice: TOTAL, productionDays: { min: 3, max: 5 },
})
const entrega = { type: "pickup", shippingOptionId: RETIRADA, cep: "", shippingQuote: null, address: null }

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const errosDaPagina = []
const chamadasWhatsApp = []
/** Consultas de CEP fora do site (ViaCEP): nenhuma na demonstração. */
const consultasCep = []
const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

async function contexto() {
  const ctx = await browser.newContext()
  // Nenhuma conversa: qualquer chamada ao WhatsApp é bloqueada e registrada.
  for (const destino of ["https://api.whatsapp.com/**", "https://wa.me/**", "https://web.whatsapp.com/**"]) {
    await ctx.route(destino, (r) => {
      chamadasWhatsApp.push(new URL(r.request().url()).hostname)
      return r.abort()
    })
  }
  await ctx.route("https://viacep.com.br/**", (r) => {
    consultasCep.push(new URL(r.request().url()).pathname)
    return r.abort()
  })
  return ctx
}
async function aba(ctx) {
  const p = await ctx.newPage()
  p.setDefaultTimeout(45000)
  p.on("pageerror", (e) => errosDaPagina.push(e.message))
  return p
}
async function prepararAparelho(p, itens) {
  await abrirComAparelho(p, APP + "/", { sacola: { items: itens, delivery: entrega }, compras: null })
}
const abrirSacola = (p) => p.locator('button[title="Minha Sacola"]').first().click()
const sacolaGravada = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-cart") ?? "{}").state?.items?.length ?? 0)
const comprasGravadas = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-compras") ?? "{}").compras?.length ?? 0)
/** Links da página que abririam o WhatsApp. */
const linksDeWhatsApp = (p) =>
  p.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href).filter((h) => /whatsapp\.com|wa\.me/.test(h)))

const antes = impressao()
let falhou = false
try {
  if (TRAVA_BANCO) {
    // A trava do banco, com o app comum: a compra chega ao banco e é recusada.
    sql("UPDATE public.configuracao_loja SET modo_demonstracao = true, alterado_em = now()")

    // SEC-19: pela API direta (sem o app), com o token da própria conta. O cliente
    // não grava o cadastro nem endereço (EA008); a administração grava.
    const contaApi = async (papel) => {
      const email = `demo-api-${papel}-${randomBytes(3).toString("hex")}@teste.invalid`
      const senha = randomBytes(12).toString("hex")
      const u = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
        method: "POST",
        headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: senha, email_confirm: true, ...(papel === "admin" ? { app_metadata: { role: "admin" } } : {}) }),
      }).then((r) => r.json())
      // A administração só vale com a sessão verificada (SEC-18): o token dela é o aal2.
      const token = papel === "admin"
        ? await tokenDeAdminVerificado(status, email, senha)
        : await fetch(`${status.API_URL}/auth/v1/token?grant_type=password`, {
          method: "POST", headers: { apikey: status.ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha }),
        }).then((r) => r.json()).then((j) => j.access_token)
      return { id: u.id, email, token }
    }
    const rest = (token, metodo, caminho, corpo) => fetch(`${status.API_URL}/rest/v1/${caminho}`, {
      method: metodo,
      headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: corpo ? JSON.stringify(corpo) : undefined,
    }).then(async (r) => `${r.status} ${(await r.text()).match(/"code":"(\w+)"/)?.[1] ?? ""}`.trim())
    const cliente = await contaApi("cliente")
    const adm = await contaApi("admin")
    try {
      const perfil = await rest(cliente.token, "PATCH", `customers?id=eq.${cliente.id}`, { full_name: "Mudado pela API" })
      const endereco = await rest(cliente.token, "POST", "customer_addresses", {
        customer_id: cliente.id, zip_code: "13140735", street: "Rua", number: "1", district: "Centro", city: "Paulinia", state: "SP",
      })
      const admin = await rest(adm.token, "PATCH", `customers?id=eq.${adm.id}`, { phone: "11900000009" })
      const nomeFicou = um(`SELECT full_name FROM public.customers WHERE id = '${cliente.id}'`)
      confere("trava do banco (SEC-19): pela API direta, o cliente não grava cadastro nem endereço (EA008); a administração grava",
        /EA008/.test(perfil) && /EA008/.test(endereco) && /^20\d/.test(admin) && nomeFicou !== "Mudado pela API",
        `cliente cadastro: ${perfil}; cliente endereço: ${endereco}; admin: ${admin}`)
    } finally {
      sql(`DELETE FROM public.customers WHERE id IN ('${cliente.id}', '${adm.id}'); DELETE FROM auth.users WHERE id IN ('${cliente.id}', '${adm.id}')`)
    }

    const ctx = await contexto()
    const p = await aba(ctx)
    await prepararAparelho(p, [itemDaSacola()])
    await abrirSacola(p)
    await p.getByRole("button", { name: "Finalizar Pedido" }).click()
    await p.fill("#cart-name", "E2E trava " + randomBytes(3).toString("hex"))
    await p.fill("#cart-phone", "11900000001")
    await p.getByRole("button", { name: "Confirmar e pagar" }).click()
    const aviso = await p.getByRole("alert").filter({ hasText: "demonstração" }).innerText()
    confere("trava do banco: o app comum recebe a recusa (EA008) e mostra a mensagem da demonstração",
      aviso.includes("Nada foi gravado"), aviso)
    confere("trava do banco: nada gravado (pedidos, itens, origens, livro, estoque) e a peça continua na sacola",
      impressao() === antes && (await sacolaGravada(p)) === 1, `${antes} → ${impressao()}`)
    await ctx.close()
  } else {
    // 1. Faixa e checkout com dados de exemplo
    const ctx = await contexto()
    const p = await aba(ctx)
    await prepararAparelho(p, [itemDaSacola()])
    const faixa = await p.getByTestId("faixa-demonstracao").innerText()
    confere("faixa da demonstração no topo, com link para a explicação", /demonstração/i.test(faixa), faixa)
    await abrirSacola(p)
    await p.getByRole("button", { name: "Finalizar Pedido" }).click()
    await p.getByTestId("checkout-demonstracao").waitFor()
    const nome = await p.inputValue("#cart-name")
    const fone = await p.inputValue("#cart-phone")
    const travados = await p.evaluate(() =>
      ["cart-name", "cart-phone", "cart-email", "cart-notes"].map((id) => document.getElementById(id)?.hasAttribute("readonly")))
    confere("checkout: aviso da demonstração e dados de exemplo preenchidos e travados (nada de dados reais)",
      nome === "Cliente de Demonstração" && fone === "(11) 90000-0000" && travados.every(Boolean), `${nome} / ${fone} / ${travados}`)

    // 2. Pagamento simulado: sem PIX, sem gravar
    await p.getByRole("button", { name: /Confirmar e pagar/ }).click()
    await p.getByTestId("pagamento-simulado").waitFor()
    const codigo = await p.getByTestId("codigo-simulado").innerText()
    const tela = semNbsp(await p.getByTestId("pagamento-simulado").innerText())
    const html = await p.content()
    confere("pagamento simulado: código DEMO-, entrada do servidor, QR desativado",
      /^DEMO-[A-Z2-9]{8}$/.test(codigo) && tela.includes(reais(Math.ceil(TOTAL * 50) / 100)) &&
        (await p.getByTestId("qr-desativado").isVisible()),
      `${codigo}; ${tela.split("\n").slice(0, 3).join(" / ")}`)
    confere("pagamento simulado: nenhum PIX na página (nem copia-e-cola, nem BR Code)",
      (await p.getByTestId("pix-copia-e-cola").count()) === 0 && !html.includes("000201") && !html.includes("br.gov.bcb.pix"))
    confere("pagamento simulado: as peças saem da sacola e nenhuma compra fica registrada no aparelho",
      (await sacolaGravada(p)) === 0 && (await comprasGravadas(p)) === 0)
    const botaoWhatsApp = p.getByRole("button", { name: "Enviar comprovante no WhatsApp" })
    confere("pagamento simulado: o envio do comprovante pelo WhatsApp fica desativado", await botaoWhatsApp.isDisabled())
    const linkAcompanhar = await p.getByTestId("ver-acompanhamento").count()
    await p.getByRole("button", { name: "Voltar à loja" }).click()

    // 2a. Acompanhamento só com dados fictícios (RV-41): os exemplos e o código simulado.
    await p.goto(APP + "/pedido/acompanhar")
    await p.getByTestId("exemplos-acompanhamento").waitFor()
    const estagios = {}
    for (const rotulo of ["Aguardando o pagamento da entrada", "Em produção", "Entregue", "Cancelado"]) {
      await p.getByTestId("exemplos-acompanhamento").getByRole("button", { name: rotulo, exact: true }).click()
      await p.getByTestId("pedido-ficticio").waitFor()
      estagios[rotulo] = (await p.getByRole("heading", { name: /Pedido #DEMO-/ }).innerText()).replace("Pedido #", "")
    }
    await p.fill("#order-code", codigo)
    await p.getByRole("button", { name: "Buscar Pedido" }).click()
    await p.getByRole("heading", { name: `Pedido #${codigo}` }).waitFor()
    const simulado = await p.getByTestId("pedido-ficticio").innerText().catch(() => "")
    await p.fill("#order-code", "PED-ABCD2345")
    await p.getByRole("button", { name: "Buscar Pedido" }).click()
    const real = await p.getByText("Pedido não encontrado").waitFor({ timeout: 10000 }).then(() => 1, () => 0)
    confere("acompanhamento (RV-41): exemplos fictícios em cada estágio, o código da compra simulada como simulação e nenhum pedido real consultado",
      linkAcompanhar === 1 && Object.values(estagios).every((c) => /^DEMO-/.test(c)) && /Compra simulada/.test(simulado) && real === 1,
      `${JSON.stringify(estagios)}; simulado: ${simulado.slice(0, 40)}; código real: ${real ? "não encontrado" : "ENCONTRADO"}`)

    // 2b. Correios: CEP e endereço de exemplo, sem consultar o CEP fora do site
    await prepararAparelho(p, [itemDaSacola()])
    await abrirSacola(p)
    await p.getByRole("button", { name: "Finalizar Pedido" }).click()
    await p.getByRole("button", { name: "Correios" }).click()
    await p.getByTestId("endereco-demonstracao").waitFor()
    const cep = await p.getByTestId("cep-entrega").inputValue()
    const cepTravado = await p.getByTestId("cep-entrega").evaluate((e) => e.hasAttribute("readonly"))
    const FRETE = 15.9 // PAC para o CEP de exemplo (São Paulo), na tabela do app
    await p.getByRole("button", { name: /Confirmar e pagar/ }).click()
    await p.getByTestId("pagamento-simulado").waitFor()
    const telaCorreios = semNbsp(await p.getByTestId("pagamento-simulado").innerText())
    confere("Correios: CEP e endereço de exemplo travados, frete calculado, nenhuma consulta de CEP fora do site",
      cep === "01001-000" && cepTravado && telaCorreios.includes(reais(Math.ceil((TOTAL + FRETE) * 50) / 100)) && consultasCep.length === 0,
      `${cep}; ${consultasCep.join(", ")}`)
    await p.getByRole("button", { name: "Voltar à loja" }).click()

    // 3. WhatsApp em nenhum link, em nenhuma página pública
    const semWhatsApp = []
    for (const caminho of ["/", "/pedido/acompanhar", "/minha-conta", "/demonstracao"]) {
      await p.goto(APP + caminho)
      semWhatsApp.push(...(await linksDeWhatsApp(p)).map((h) => `${caminho}: ${h}`))
    }
    await p.goto(APP + "/")
    // Etapa 5, entrega 3: nenhum acesso ao WhatsApp na demonstração (nem o botão flutuante,
    // nem o do cabeçalho, nem o do rodapé); no lugar, uma indicação discreta que leva à
    // página da demonstração, na mesma aba.
    const acessos = await p.locator('a[href*="#whatsapp"], a[aria-label="Fale conosco pelo WhatsApp"]').count()
    const rodape = await p.locator("footer").getByRole("link", { name: "Sobre a demonstração" }).getAttribute("href").catch(() => null)
    const cabecalho = await p.getByTestId("indicacao-demonstracao").getAttribute("href").catch(() => null)
    const mesmaAba = await p.getByTestId("indicacao-demonstracao").getAttribute("target").catch(() => "erro")
    confere("WhatsApp: nenhum link abre conversa e não há acesso ao WhatsApp; cabeçalho e rodapé indicam a demonstração, na mesma aba",
      semWhatsApp.length === 0 && acessos === 0 && rodape === "/demonstracao" && cabecalho === "/demonstracao" && mesmaAba === null,
      semWhatsApp.join("; ") || `acessos ${acessos}; rodapé ${rodape}; cabeçalho ${cabecalho}`)

    // 4. Página da demonstração e cadastro desativado
    const resposta = await p.goto(APP + "/demonstracao")
    const titulo = await p.getByRole("heading", { level: 1 }).innerText()
    confere("página \"Sobre esta demonstração\" no ar", resposta?.status() === 200 && titulo === "Sobre esta demonstração", titulo)
    await p.goto(APP + "/minha-conta")
    await p.getByRole("button", { name: "Cadastre-se" }).click()
    await p.getByTestId("cadastro-demonstracao").waitFor()
    confere("cadastro desativado na tela (o servidor também recusa: teste de unidade)",
      await p.getByRole("button", { name: "Criar conta" }).isDisabled())

    // 4b. Conta de cliente que já existe (SEC-19): na demonstração, só a administração entra.
    const emailCliente = `demo-cliente-${randomBytes(3).toString("hex")}@teste.invalid`
    const senhaCliente = randomBytes(12).toString("hex")
    await fetch(`${status.API_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailCliente, password: senhaCliente, email_confirm: true }),
    })
    try {
      await p.goto(APP + "/minha-conta")
      await p.getByTestId("entrada-demonstracao").waitFor()
      await p.fill("#login-email", emailCliente)
      await p.fill("#login-password", senhaCliente)
      await p.getByRole("button", { name: "Entrar", exact: true }).click()
      const recusa = await p.getByText("a área do cliente está desativada").last().waitFor({ timeout: 10000 }).then(() => true, () => false)
      await p.goto(APP + "/minha-conta")
      const saiu = (await p.getByRole("button", { name: "Sair da conta" }).count()) === 0
      confere("conta de cliente existente (SEC-19): a entrada é recusada com aviso e nenhuma sessão fica aberta", recusa && saiu)
    } finally {
      sql(`DELETE FROM public.customers WHERE id IN (SELECT id FROM auth.users WHERE email = '${emailCliente}'); DELETE FROM auth.users WHERE email = '${emailCliente}'`)
    }
    await ctx.close()

    // 5. Painel: o aviso da demonstração no lugar do "PIX com problema"
    const email = `demo-e2e-${randomBytes(3).toString("hex")}@teste.invalid`
    const senha = randomBytes(12).toString("hex")
    await fetch(`${status.API_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { role: "admin" } }),
    })
    const segredo = await cadastrarSegundoFator(status, email, senha)
    // Um pedido antigo, aguardando pagamento, com o PIX gravado (só no banco local).
    const pedidoComPix = sql(sqlPedidoDeApoio("E2E demonstração " + randomBytes(3).toString("hex"))).trim()
    try {
      const ctxa = await contexto()
      const pa = await aba(ctxa)
      await entrarNoPainel(pa, APP, email, senha, segredo)
      await pa.goto(APP + "/admin/pedidos")
      const aviso = await pa.getByTestId("painel-demonstracao").innerText()
      confere("painel: aviso de modo demonstração, sem o alerta de \"PIX com problema\"",
        aviso.includes("não aceita pedidos nem gera PIX") && (await pa.getByText("PIX com problema").count()) === 0, aviso.split("\n")[0])
      await pa.goto(`${APP}/admin/pedidos/${pedidoComPix}`)
      await pa.getByTestId("pix-oculto-demonstracao").waitFor()
      const htmlPainel = await pa.content()
      const pixGravado = um(`SELECT pix_copia_e_cola FROM public.orders WHERE id = '${pedidoComPix}'`)
      confere("painel: o PIX gravado num pedido antigo não chega ao navegador (nem nos dados da página)",
        pixGravado.startsWith("000201") && !htmlPainel.includes(pixGravado) && !htmlPainel.includes("br.gov.bcb.pix"))
      await ctxa.close()
    } finally {
      sql(`DELETE FROM auth.users WHERE email = '${email}'`)
      sql(`DELETE FROM public.orders WHERE id = '${pedidoComPix}'`)
    }

    confere("banco: nada gravado por toda a visita (pedidos, itens, clientes, contas, origens, livro, estoque)",
      impressao() === antes, `${antes} → ${impressao()}`)
  }
  confere("nenhuma chamada ao WhatsApp e nenhum erro de JavaScript nas páginas",
    chamadasWhatsApp.length === 0 && errosDaPagina.length === 0, [...chamadasWhatsApp, ...errosDaPagina].join("; "))
} catch (e) {
  falhou = true
  console.error("ERRO:", e instanceof Error ? e.message : e)
} finally {
  if (TRAVA_BANCO) sql("UPDATE public.configuracao_loja SET modo_demonstracao = false, alterado_em = now()")
  await browser.close()
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações passaram${falhou ? " (com erro: ver acima)" : ""}.`)
process.exit(!falhou && ok === resultados.length ? 0 : 1)
