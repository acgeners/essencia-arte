#!/usr/bin/env node
// Checkout de ponta a ponta (item 38), no navegador, contra o app e o banco
// LOCAIS: clique duplo, fechar e recarregar, resposta perdida depois de gravar,
// duas abas, valores alterados, estoque esgotado, status mudado no painel,
// mensagem de WhatsApp, compra sem resposta ao recarregar e o PIX no painel.
// Revisão final: recusa que chega depois do pedido criado em outra aba,
// navegador sem armazenamento e compra com linhas em dois pedidos.
// Cria pedidos fictícios no banco local e apaga tudo no fim. Não abre o
// WhatsApp (a chamada é bloqueada e só a URL é conferida).
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:checkout
// PIX inválido: reinicie o app com PIX_KEY=19999999999 pnpm dev:local e rode
//   pnpm test:checkout --pix-invalido
// Navegador: o Chromium do Playwright (PLAYWRIGHT_CHROMIUM_PATH, se preciso).

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { brCode, COM_VERSAO, comInstantaneo, hash, liberaConfirmacoes, sqlApagaLancamentos } from "../helpers/compra-sql.mjs"
import { abrirComAparelho, gravarAntesDoApp } from "../helpers/aparelho.mjs"
import { criarEvidencias } from "../helpers/evidencias.mjs"

const APP = "http://localhost:3200"
const PIX_INVALIDO = process.argv.includes("--pix-invalido")

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (!(await fetch(APP).catch(() => null))?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

// Catálogo do banco local: uma caneta, uma cor, um adicional físico, retirada.
const um = (q) => sql(q).split("\n")[0]
const PRODUTO = um("SELECT p.id FROM products p JOIN product_options po ON po.product_id = p.id JOIN options o ON o.id = po.option_id AND o.type = 'extra' ORDER BY p.name LIMIT 1")
const NOME_PRODUTO = um(`SELECT name FROM products WHERE id = '${PRODUTO}'`)
const PRECO = Number(um(`SELECT base_price FROM products WHERE id = '${PRODUTO}'`))
const COR = um(`SELECT o.id FROM options o WHERE o.type = 'color' AND o.is_active AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${PRODUTO}')) ORDER BY o.name LIMIT 1`)
const EXTRA = um(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id JOIN product_options po ON po.option_id = o.id AND po.product_id = '${PRODUTO}' WHERE o.type = 'extra' AND o.is_tangible AND o.is_active ORDER BY o.name LIMIT 1`)
const NOME_EXTRA = um(`SELECT name FROM options WHERE id = '${EXTRA}'`)
const PRECO_EXTRA = Number(um(`SELECT price FROM options WHERE id = '${EXTRA}'`))
const RETIRADA = um("SELECT id FROM options WHERE type = 'shipping' AND name ILIKE 'Retirar%' LIMIT 1")
const estoque = () => Number(um(`SELECT quantity FROM inventory WHERE option_id = '${EXTRA}'`))
const ESTOQUE_INICIAL = estoque()
const TOTAL = PRECO + PRECO_EXTRA
const reais = (v) => "R$ " + v.toFixed(2).replace(".", ",")
// O formatador do app (Intl, pt-BR) põe espaço não separável depois de "R$".
const semNbsp = (t) => t.replace(/\u00a0/g, " ")

const RODADA = randomBytes(3).toString("hex")
const nomeCliente = (s) => `E2E ${s} ${RODADA}`
// Um telefone por cliente de teste: o limite de 3 pedidos aguardando pagamento
// por telefone (item 39b) tem teste próprio (test:limites).
const telefoneDe = (nome) => "119" + String(parseInt(createHash("sha256").update(nome).digest("hex").slice(0, 8), 16) % 1e8).padStart(8, "0")
const pedidos = (nome) => sql(`SELECT count(*) FROM orders WHERE customer_name = '${nome}'`)
const pedidoDe = (nome) => {
  const [code, pix, txid, total, st] = um(`SELECT code || '|' || coalesce(pix_copia_e_cola, '') || '|' || coalesce(pix_txid, '') || '|' || total || '|' || status
    FROM orders WHERE customer_name = '${nome}' ORDER BY created_at LIMIT 1`).split("|")
  return { code, pix, txid, total: Number(total), status: st }
}

const peca = () => ({
  step: 3, categorySlug: "canetas", productId: PRODUTO, modelId: null,
  personalization: { enabled: false, name: "" },
  colors: { primaryId: COR, secondaryEnabled: false, secondaryId: null },
  glitter: { enabled: false, glitterId: null, tasselColorId: null },
  extras: [EXTRA], packaging: { type: "self", optionId: null, message: "" },
  idempotencyKey: "e2e", productDrafts: {}, hasHydrated: true,
})
const itemDaSacola = (precoEstimado = TOTAL) => ({
  id: randomUUID(), wizardState: peca(), displayName: `Canetas – ${NOME_PRODUTO}`, categoryName: "Canetas",
  imageSrc: null, totalPrice: precoEstimado, productionDays: { min: 3, max: 5 },
})
const entrega = { type: "pickup", shippingOptionId: RETIRADA, cep: "", shippingQuote: null, address: null }

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const errosDaPagina = []
const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

let urlWhatsApp = ""
let etapa = ""
// Falha intermitente "o roteiro chegou ao fim" (vista poucas vezes, sem a mensagem
// guardada): na falha, as evidências vão para uma pasta fora do repositório.
const evidencias = criarEvidencias(`checkout-${RODADA}`)
/** Marca a etapa. Com CHECKOUT_FALHA_SIMULADA=<etapa>, falha de propósito nela (para conferir as evidências). */
function passo(nome) {
  etapa = nome
  if (process.env.CHECKOUT_FALHA_SIMULADA === nome) throw new Error(`falha simulada na etapa "${nome}" (CHECKOUT_FALHA_SIMULADA)`)
}
async function contexto() {
  const ctx = await browser.newContext()
  await evidencias.acompanhar(ctx)
  // Nunca abre o WhatsApp: guarda a URL e bloqueia.
  await ctx.route("https://api.whatsapp.com/**", (r) => {
    urlWhatsApp = r.request().url()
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
/** Grava a sacola (e as compras dadas, ou nenhuma) como o app grava, antes de o app carregar (HIG-22). */
async function prepararAparelho(p, itens, compras) {
  await abrirComAparelho(p, APP + "/", { sacola: { items: itens, delivery: entrega }, compras: compras ?? null })
}
/** Admin fictício (pela API de Auth local), logado numa aba nova. Devolve a aba e a função que apaga o admin. */
async function entrarComoAdmin() {
  const email = `checkout-e2e-${RODADA}@teste.invalid`
  const senha = randomBytes(12).toString("hex")
  sql(`DELETE FROM auth.users WHERE email = '${email}'`)
  await fetch(`${status.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { role: "admin" } }),
  })
  const ctx = await contexto()
  const pa = await aba(ctx)
  await pa.goto(APP + "/login")
  await pa.fill('input[name="email"]', email)
  await pa.fill('input[name="password"]', senha)
  await Promise.all([pa.waitForURL(/\/admin/), pa.click('button[type="submit"]')])
  return { pa, sair: async () => { await ctx.close(); sql(`DELETE FROM auth.users WHERE email = '${email}'`) } }
}
const abrirSacola = (p) => p.locator('button[title="Minha Sacola"]').first().click()
async function irAoCheckout(p, nome) {
  await abrirSacola(p)
  await p.getByRole("button", { name: "Finalizar Pedido" }).click()
  await p.fill("#cart-name", nome)
  await p.fill("#cart-phone", telefoneDe(nome))
}
const sacolaGravada = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-cart") ?? "{}").state?.items?.map((i) => i.id) ?? [])
const copiaECola = (p) => p.getByTestId("pix-copia-e-cola").innerText()

try {
  if (PIX_INVALIDO) {
    // Configuração de PIX inválida: recusa sem gravar nada.
    const ctx = await contexto()
    const p = await aba(ctx)
    const nome = nomeCliente("pix")
    const antes = estoque()
    await prepararAparelho(p, [itemDaSacola()])
    await irAoCheckout(p, nome)
    await p.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p.getByRole("alert").filter({ hasText: "pagamento pelo site está indisponível" }).waitFor()
    confere("PIX inválido: a compra é recusada com mensagem ao cliente, nada gravado, estoque intacto",
      pedidos(nome) === "0" && estoque() === antes && (await sacolaGravada(p)).length === 1)
    await ctx.close()
    const { pa, sair } = await entrarComoAdmin()
    await pa.goto(`${APP}/admin/pedidos`)
    const aviso = await pa.getByRole("alert").filter({ hasText: "PIX com problema" }).innerText()
    confere("PIX inválido: a lista de pedidos do painel avisa, sem mostrar a chave",
      aviso.includes("o site não está aceitando pedidos") && aviso.includes("pode ser CPF ou celular") && !aviso.includes("19999999999"),
      aviso.replace(/\n/g, " / "))
    await sair()
  } else {
    // 1. Clique duplo -------------------------------------------------------
    passo("clique duplo")
    const ctx1 = await contexto()
    const p1 = await aba(ctx1)
    const n1 = nomeCliente("duplo")
    const e1 = estoque()
    await prepararAparelho(p1, [itemDaSacola()])
    await irAoCheckout(p1, n1)
    await p1.getByRole("button", { name: "Confirmar e pagar" }).dblclick()
    await p1.getByText("Pedido criado!").waitFor()
    const ped1 = pedidoDe(n1)
    // Item 39a: o prazo para pagar a entrada (criação + 48 h, no horário de Brasília), calculado no servidor.
    const criado1 = new Date(um(`SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') FROM orders WHERE code = '${ped1.code}'`))
    const ate1 = new Date(criado1.getTime() + 48 * 3_600_000)
    const fmt = (d) =>
      `${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d)} às ` +
      new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d)
    const prazo1 = await p1.getByTestId("prazo-pagamento").innerText()
    confere("tela de pagamento: \"pague a entrada até\" a criação + 48 h, sem dizer que o PIX expira",
      prazo1.includes(fmt(ate1)) && !/expir|automaticamente/i.test(prazo1), prazo1)
    confere("clique duplo: 1 pedido, 1 baixa, PIX gravado com o txid do código e o mesmo na tela; a peça sai da sacola",
      pedidos(n1) === "1" && estoque() === e1 - 1 && ped1.txid === ped1.code.replace("-", "") &&
        (await copiaECola(p1)) === ped1.pix && (await sacolaGravada(p1)).length === 0,
      `${ped1.code}, estoque ${estoque() - e1}`)
    // Bloco F: a peça da sacola estava no formato de antes (campos fixos); o servidor
    // a converteu e gravou o instantâneo do contratado, sem os campos fixos.
    const inst1 = um(`SELECT (i.personalizacao->'produto'->>'nome') || '|' || (SELECT string_agg(c->>'rotulo', ',' ORDER BY n)
        FROM jsonb_array_elements(i.personalizacao->'campos') WITH ORDINALITY x(c, n)) || '|' || (i.primary_color_id IS NULL)::text
        || '|' || (SELECT count(*) FROM order_item_extras e WHERE e.order_item_id = i.id)
      FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.code = '${ped1.code}'`)
    confere("bloco F: peça de antes convertida; o pedido grava o instantâneo (produto, cores e adicionais), sem os campos fixos",
      inst1 === `${NOME_PRODUTO}|Cores,Adicionais|true|0`, inst1)

    // 2. WhatsApp: peças da compra e valores do servidor, sem dados pessoais
    passo("WhatsApp")
    const [popup] = await Promise.all([p1.waitForEvent("popup"), p1.getByRole("button", { name: "Enviar comprovante no WhatsApp" }).click()])
    for (let i = 0; i < 50 && !urlWhatsApp; i++) await new Promise((r) => setTimeout(r, 100))
    await popup.close()
    const texto = semNbsp(urlWhatsApp ? new URL(urlWhatsApp).searchParams.get("text") ?? "" : "")
    confere("WhatsApp: código, peças e valores do servidor; sem nome nem telefone",
      texto.includes(ped1.code) && texto.includes(NOME_PRODUTO) && texto.includes(`Total: ${reais(TOTAL)}`) &&
        texto.includes(`Entrada: ${reais(Math.ceil(TOTAL * 50) / 100)}`) && !texto.includes(n1) && !texto.includes(telefoneDe(n1)),
      texto.replace(/\n/g, " / "))

    // 3. Fechar a gaveta, reabrir e recarregar: o pagamento volta ------------
    passo("fechar e recarregar")
    await p1.locator('button[title="Fechar"]').click()
    await abrirSacola(p1)
    await p1.getByText(`Pedido ${ped1.code} aguardando pagamento`).waitFor()
    await p1.getByRole("button", { name: "Ver pagamento" }).click()
    const depoisDeFechar = await copiaECola(p1)
    await p1.reload()
    await abrirSacola(p1)
    await p1.getByRole("button", { name: "Ver pagamento" }).click()
    const depoisDeRecarregar = await copiaECola(p1)
    confere("fechar e reabrir, e recarregar a página: a tela de pagamento volta com o PIX gravado",
      depoisDeFechar === ped1.pix && depoisDeRecarregar === ped1.pix)

    // 4. Painel: o PIX gravado, para a loja reenviar em outro aparelho --------
    passo("painel")
    const { pa, sair } = await entrarComoAdmin()
    await pa.goto(`${APP}/admin/pedidos/${um(`SELECT id FROM orders WHERE code = '${ped1.code}'`)}`)
    await pa.getByText("Pagamento (PIX)").waitFor()
    const noPainel = await pa.locator("code").filter({ hasText: "br.gov.bcb.pix" }).innerText()
    await pa.goto(`${APP}/admin/pedidos`)
    const avisoPix = await pa.getByText("PIX com problema").count()
    confere("painel: a página do pedido mostra o copia-e-cola gravado e o txid; a lista não acusa problema de PIX",
      noPainel === ped1.pix && (await pa.content()).length > 0 && avisoPix === 0)
    await sair()

    // 5. Status mudado no painel: pago e cancelado, sem QR ----------------------
    passo("status mudado")
    sql(`${liberaConfirmacoes(sql(`SELECT id FROM orders WHERE code = '${ped1.code}'`))} UPDATE orders SET status = 'payment_confirmed' WHERE code = '${ped1.code}'`)
    await p1.reload()
    await abrirSacola(p1)
    await p1.getByRole("button", { name: "Ver pagamento" }).click()
    await p1.getByText("O pagamento da entrada já foi confirmado.").waitFor()
    const qrPago = await p1.getByTestId("pix-copia-e-cola").count()
    sql(`UPDATE orders SET status = 'cancelled' WHERE code = '${ped1.code}'`)
    await p1.reload()
    // Sem pendência (pago não é pendência): o pedido sai do aviso.
    await abrirSacola(p1)
    const avisoDepois = await p1.getByText("aguardando pagamento").count()
    confere("pedido pago no painel: a tela mostra 'pagamento confirmado', sem QR; e sai do aviso de pendências",
      qrPago === 0 && avisoDepois === 0)
    await ctx1.close()

    // 6. Resposta perdida depois de gravar: "Tentar de novo" mostra o mesmo pedido
    passo("resposta perdida")
    const ctx2 = await contexto()
    const p2 = await aba(ctx2)
    const n2 = nomeCliente("perdida")
    let interceptou = false
    await p2.route("**/*", async (route) => {
      const req = route.request()
      if (!interceptou && req.method() === "POST" && req.headers()["next-action"] && (req.postData() ?? "").includes('"exibido"')) {
        interceptou = true
        await route.fetch() // o servidor recebe e grava...
        return route.abort("connectionreset") // ...mas a resposta não chega
      }
      return route.continue()
    })
    await prepararAparelho(p2, [itemDaSacola()])
    await irAoCheckout(p2, n2)
    await p2.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p2.getByText("Não conseguimos confirmar o pedido").waitFor()
    const gravadoAntes = pedidos(n2)
    await p2.getByRole("button", { name: "Tentar de novo" }).click()
    await p2.getByText("Pedido criado!").waitFor()
    confere("resposta perdida depois de gravar: a tela diz que pode ter sido registrado; 'Tentar de novo' mostra o mesmo pedido",
      gravadoAntes === "1" && pedidos(n2) === "1" && (await p2.getByText(pedidoDe(n2).code).count()) > 0)
    await ctx2.close()

    // 7. Outra aba põe peças enquanto a compra é enviada e na tela de pagamento
    passo("outra aba")
    const ctx3 = await contexto()
    const p3 = await aba(ctx3)
    const n3 = nomeCliente("outra-aba")
    const comprada = itemDaSacola()
    const durante = itemDaSacola()
    const depois = itemDaSacola()
    let segurou = false
    let soltar
    const solto = new Promise((r) => (soltar = r))
    await p3.route("**/*", async (route) => {
      const req = route.request()
      if (!segurou && req.method() === "POST" && req.headers()["next-action"] && (req.postData() ?? "").includes('"exibido"')) {
        segurou = true
        await solto // a resposta do servidor demora...
      }
      return route.continue()
    })
    await prepararAparelho(p3, [comprada])
    await irAoCheckout(p3, n3)
    const p3b = await aba(ctx3)
    await p3b.goto(APP + "/")
    const porNaSacola = (item) =>
      p3b.evaluate((item) => {
        const v = JSON.parse(localStorage.getItem("essencia-arte-cart"))
        v.state.items.push(item)
        localStorage.setItem("essencia-arte-cart", JSON.stringify(v))
      }, item)
    await p3.getByRole("button", { name: "Confirmar e pagar" }).click()
    while (!segurou) await new Promise((r) => setTimeout(r, 50))
    await porNaSacola(durante) // ...e, enquanto isso, a outra aba põe uma peça
    soltar()
    await p3.getByText("Pedido criado!").waitFor()
    await porNaSacola(depois) // e outra, com a tela de pagamento aberta
    await p3.getByRole("button", { name: "Voltar à loja" }).click()
    await abrirSacola(p3)
    const ficou = await sacolaGravada(p3)
    const naTela = await p3.locator("li button.truncate").allInnerTexts()
    confere("peças postas em outra aba durante o envio e no pagamento: só a comprada sai; as outras ficam e não entram no pedido",
      JSON.stringify(ficou) === JSON.stringify([durante.id, depois.id]) && naTela.length === 2 &&
        um(`SELECT count(*) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.customer_name = '${n3}'`) === "1",
      `sacola: ${ficou.length} peças, na tela ${naTela.length}`)
    await ctx3.close()

    // 8. Duas abas confirmando a primeira compra ao mesmo tempo -----------------
    passo("duas abas")
    const ctx4 = await contexto()
    const a = await aba(ctx4)
    const n4 = nomeCliente("duas-abas")
    const e4 = estoque()
    await prepararAparelho(a, [itemDaSacola()])
    const b = await aba(ctx4)
    await b.goto(APP + "/")
    await irAoCheckout(a, n4)
    await irAoCheckout(b, n4)
    // Os dois cliques disparados no mesmo instante, dentro das páginas (sem as esperas do Playwright).
    const clicar = () =>
      [...document.querySelectorAll("button")].find((x) => x.textContent?.includes("Confirmar e pagar"))?.click()
    await Promise.all([a.evaluate(clicar), b.evaluate(clicar)])
    // Cada aba termina no pagamento do MESMO pedido: pela própria resposta ou, se a
    // outra aba concluiu antes e esvaziou a sacola, pelo aviso "Ver pagamento".
    const noPagamento = async (p) => {
      await p.getByText("Pedido criado!").or(p.getByRole("button", { name: "Ver pagamento" })).first().waitFor()
      if (!(await p.getByText("Pedido criado!").count())) await p.getByRole("button", { name: "Ver pagamento" }).click()
      await p.getByText("Pedido criado!").waitFor()
    }
    await Promise.all([noPagamento(a), noPagamento(b)])
    const ped4 = pedidoDe(n4)
    confere("duas abas confirmando a primeira compra no mesmo instante: 1 pedido, 1 baixa, as duas no pagamento do mesmo código",
      pedidos(n4) === "1" && estoque() === e4 - 1 && (await a.getByText(ped4.code).count()) > 0 && (await b.getByText(ped4.code).count()) > 0)

    // E com cliques normais, um logo depois do outro (a segunda aba pode encontrar a sacola já vazia).
    passo("duas abas, em sequência")
    const ctx4c = await contexto()
    const e = await aba(ctx4c)
    const n4c = nomeCliente("abas-seq")
    await prepararAparelho(e, [itemDaSacola()])
    const f = await aba(ctx4c)
    await f.goto(APP + "/")
    await irAoCheckout(e, n4c)
    await irAoCheckout(f, n4c)
    await e.getByRole("button", { name: "Confirmar e pagar" }).click()
    await e.getByText("Pedido criado!").waitFor()
    await f.getByRole("button", { name: "Ver pagamento" }).click()
    await f.getByText("Pedido criado!").waitFor()
    confere("a outra aba, com a sacola esvaziada pela compra: mostra o aviso e leva ao pagamento do mesmo pedido",
      pedidos(n4c) === "1" && (await f.getByText(pedidoDe(n4c).code).count()) > 0)
    await ctx4c.close()
    await ctx4.close()

    // 8b. Aba desatualizada: a peça já comprada volta à sacola e é confirmada com outros dados
    passo("aba desatualizada com outros dados")
    const ctx4b = await contexto()
    const c = await aba(ctx4b)
    const n4b = nomeCliente("abas-dados")
    const linhaComprada = itemDaSacola()
    await prepararAparelho(c, [linhaComprada])
    await irAoCheckout(c, n4b)
    await c.getByRole("button", { name: "Confirmar e pagar" }).click()
    await c.getByText("Pedido criado!").waitFor()
    const d = await aba(ctx4b)
    // Uma aba atrasada regrava a sacola com a peça que já virou pedido
    // (antes de o app dela carregar, para ele não gravar por cima: HIG-22).
    await gravarAntesDoApp(d, { acrescentar: linhaComprada })
    await d.goto(APP + "/")
    await irAoCheckout(d, n4b)
    await d.fill("#cart-notes", "outra observação")
    await d.getByRole("button", { name: "Confirmar e pagar" }).click()
    await d.getByText("alterações feitas depois não foram aplicadas").waitFor()
    confere("peça já comprada confirmada de novo, com outros dados (aba desatualizada): nenhum pedido novo; mostra o existente e avisa",
      pedidos(n4b) === "1" && (await d.getByText(pedidoDe(n4b).code).count()) > 0 && (await sacolaGravada(d)).length === 0)
    await ctx4b.close()

    // 9. Valores mudaram desde a sacola: confirmar de novo, sem gravar antes --
    passo("valores mudaram")
    const ctx5 = await contexto()
    const p5 = await aba(ctx5)
    const n5 = nomeCliente("valores")
    await prepararAparelho(p5, [itemDaSacola(1)])
    await irAoCheckout(p5, n5)
    await p5.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p5.getByRole("alert").filter({ hasText: "Os valores foram atualizados" }).waitFor()
    const mostrado = semNbsp(await p5.getByTestId("total-checkout").innerText())
    const antesDeConfirmar = pedidos(n5)
    await p5.getByRole("button", { name: "Confirmar com os novos valores" }).click()
    await p5.getByText("Pedido criado!").waitFor()
    confere("valor da sacola desatualizado: nada gravado, a tela mostra o total do servidor e a nova confirmação cria o pedido com ele",
      antesDeConfirmar === "0" && mostrado === reais(TOTAL) && pedidos(n5) === "1" && pedidoDe(n5).total === TOTAL, `total mostrado ${mostrado}`)
    await ctx5.close()

    // 10. Estoque esgotado ----------------------------------------------------
    passo("esgotado")
    const ctx6 = await contexto()
    const p6 = await aba(ctx6)
    const n6 = nomeCliente("esgotado")
    sql(`UPDATE inventory SET quantity = 0 WHERE option_id = '${EXTRA}'`)
    await prepararAparelho(p6, [itemDaSacola()])
    await irAoCheckout(p6, n6)
    await p6.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p6.getByRole("alert").filter({ hasText: `acabou o estoque de: ${NOME_EXTRA}` }).waitFor()
    confere("estoque esgotado: recusa com o nome do adicional, nada gravado, a peça continua na sacola",
      pedidos(n6) === "0" && (await sacolaGravada(p6)).length === 1)
    sql(`UPDATE inventory SET quantity = ${ESTOQUE_INICIAL} WHERE option_id = '${EXTRA}'`)
    await ctx6.close()

    // 11. Página recarregada com compra sem resposta ------------------------------
    passo("recarregada")
    // (a) o servidor tinha gravado: a consulta acha o pedido e a peça sai da sacola.
    const ctx7 = await contexto()
    const p7 = await aba(ctx7)
    const n7 = nomeCliente("recarregada")
    const linha = itemDaSacola()
    const code = "PED-" + Array.from(randomBytes(8), (x) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join("")
    const entrada = Math.ceil(TOTAL * 50) / 100
    sql(`SET ROLE service_role; SELECT public.create_order_from_cart('${n7}', '${telefoneDe(n7)}', NULL, NULL, NULL, ${TOTAL}, 0, ${TOTAL}, ${entrada}, ${TOTAL - entrada}, '${RETIRADA}', NULL,
      '${JSON.stringify([comInstantaneo({ product_id: PRODUTO, primary_color_id: COR, price: TOTAL, linha_hash: hash(`linha:${linha.id}`), extras: [{ id: EXTRA, price: PRECO_EXTRA }] })])}'::jsonb,
      '${hash("e2e")}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}'${COM_VERSAO})`)
    const registro = (id, linhas, ha) => ({
      id, linhas, estado: "enviando", criadaEm: Date.now() - ha, ultimoEnvioEm: Date.now() - ha, incertoDesde: null,
      envio: { itens: linhas.map((l) => ({ linha: l, peca: peca() })), entrega, cliente: { name: n7, phone: telefoneDe(n7), email: "", notes: "" }, exibido: { subtotal: 0, frete: 0, total: 0, entrada: 0 } },
      resumo: { itens: linhas.map((l) => ({ linha: l, nome: NOME_PRODUTO })), entrega: "Retirada" }, pedido: null, consultadoEm: null, aviso: null,
    })
    // (b) não gravado, envio de 20 minutos atrás: passado o prazo, sai, com aviso.
    // (c) não gravado, envio de 1 minuto atrás: pode estar em andamento, fica.
    const semPedidoVelha = itemDaSacola()
    const semPedidoNova = itemDaSacola()
    await prepararAparelho(p7, [linha, semPedidoVelha, semPedidoNova], [
      registro("r-a", [linha.id], 5 * 60_000),
      registro("r-b", [semPedidoVelha.id], 20 * 60_000),
      registro("r-c", [semPedidoNova.id], 61_000),
    ])
    await abrirSacola(p7)
    await p7.getByText(`Pedido ${code} aguardando pagamento`).waitFor()
    // As três são consultadas em sequência: espera a última resolver.
    await p7.waitForFunction(() => {
      const cs = JSON.parse(localStorage.getItem("essencia-arte-compras") ?? '{"compras":[]}').compras
      return !cs.some((c) => c.id === "r-b") && cs.some((c) => c.id === "r-c" && c.estado === "incerto")
    }, null, { timeout: 20000 }).catch(() => {})
    const compras7 = await p7.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-compras")).compras.map((c) => `${c.id}:${c.estado}`).sort())
    const sacola7 = await sacolaGravada(p7)
    const avisoDescarte = await p7.getByRole("status").filter({ hasText: "Não encontramos pedido registrado" }).innerText().catch(() => "")
    confere("recarregada com compras sem resposta: a gravada vira pedido (e sai da sacola); a velha sem pedido sai, com aviso; a recente fica incerta",
      JSON.stringify(compras7) === JSON.stringify(["r-a:criado", "r-c:incerto"]) &&
        sacola7.length === 2 && !sacola7.includes(linha.id) && (await p7.getByText("Compra aguardando confirmação").count()) === 1 &&
        avisoDescarte.includes("As peças continuam na sacola"),
      `${compras7.join(", ")} | sacola com ${sacola7.length} | aviso: ${avisoDescarte || "nenhum"}`)
    const semDados = await p7.evaluate(() => localStorage.getItem("essencia-arte-compras"))
    confere("a compra resolvida não guarda mais nome nem telefone; a sem resposta ainda guarda (para repetir igual)",
      (semDados.match(new RegExp(telefoneDe(n7), "g")) ?? []).length === 1)
    await ctx7.close()

    // 12. Recusa que chega depois de o pedido ser criado em outra aba (revisão 2.1)
    passo("recusa atrasada")
    const ctx8 = await contexto()
    const g = await aba(ctx8) // compra
    const h = await aba(ctx8) // envia antes, com um nome que só o servidor recusa; a resposta demora
    const n8 = nomeCliente("recusa-atrasada")
    await prepararAparelho(g, [itemDaSacola()])
    await h.goto(APP + "/")
    let pedidoB = null
    let respondeuB = false
    let soltarB
    const soltoB = new Promise((r) => (soltarB = r))
    await h.route("**/*", async (route) => {
      const req = route.request()
      if (!pedidoB && req.method() === "POST" && req.headers()["next-action"] && (req.postData() ?? "").includes('"exibido"')) {
        pedidoB = req
        const resposta = await route.fetch() // o servidor recusa agora...
        respondeuB = true
        await soltoB // ...mas a resposta só chega depois
        return route.fulfill({ response: resposta })
      }
      return route.continue()
    })
    await irAoCheckout(h, n8)
    await h.fill("#cart-name", "N".repeat(121)) // o navegador aceita; o servidor recusa (mais de 120 caracteres)
    await h.getByRole("button", { name: "Confirmar e pagar" }).click()
    while (!respondeuB) await new Promise((r) => setTimeout(r, 50))
    await irAoCheckout(g, n8)
    await g.getByRole("button", { name: "Confirmar e pagar" }).click()
    await g.getByText("Pedido criado!").waitFor()
    const ped8 = pedidoDe(n8)
    await g.close() // quem comprou fecha a aba
    const terminou = h.waitForEvent("requestfinished", (r) => r === pedidoB)
    soltarB()
    await terminou
    await new Promise((r) => setTimeout(r, 1000))
    const compras8 = await h.evaluate(() =>
      JSON.parse(localStorage.getItem("essencia-arte-compras") ?? '{"compras":[]}').compras.map((c) => `${c.estado}:${c.pedido?.codigo ?? ""}`)
    )
    const avisoB = await h.getByText(`Pedido ${ped8.code} aguardando pagamento`).count()
    confere("recusa que chega depois do pedido criado em outra aba (já fechada): o pedido continua guardado e o pagamento acessível",
      pedidos(n8) === "1" && JSON.stringify(compras8) === JSON.stringify([`criado:${ped8.code}`]) && avisoB === 1,
      `registros: ${compras8.join(", ") || "nenhum"} | aviso na aba: ${avisoB} | gaveta: ${(await h.locator("h2").allInnerTexts()).join("/")}`)
    await ctx8.close()

    // 13. Navegador sem armazenamento (revisão 2.4)
    passo("sem armazenamento")
    // (a) só LER window.localStorage já lança (dados do site bloqueados): o site não quebra.
    const ctx9 = await contexto()
    await ctx9.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("Access is denied for this document.", "SecurityError")
        },
      })
    })
    const p9 = await aba(ctx9)
    const errosAntes = errosDaPagina.length
    await p9.goto(APP + "/")
    await abrirSacola(p9)
    await p9.getByRole("heading", { name: "Minha Sacola" }).waitFor()
    await p9.waitForTimeout(500)
    confere("dados do site bloqueados (ler o localStorage lança): a página e a sacola abrem, sem erro de JavaScript",
      errosDaPagina.length === errosAntes, errosDaPagina.slice(errosAntes, errosAntes + 2).join(" | "))
    await ctx9.close()

    // (b) gravar falha (cheio ou bloqueado): a compra segue, a tela pede para anotar o
    // código, e repetir depois de recarregar mostra o mesmo pedido.
    const ctx10 = await contexto()
    const p10 = await aba(ctx10)
    const n10 = nomeCliente("sem-gravar")
    await prepararAparelho(p10, [itemDaSacola()])
    await ctx10.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
      }
    })
    await p10.reload()
    await irAoCheckout(p10, n10)
    const avisoCheckout = await p10.getByText("Seu navegador não está guardando dados deste site").count()
    await p10.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p10.getByText("Pedido criado!").waitFor()
    const ped10 = pedidoDe(n10)
    const avisoPagamento = await p10.getByText("Anote o código do pedido").count()
    await p10.reload() // a sacola gravada ainda tem a peça (a remoção não pôde ser gravada)
    await irAoCheckout(p10, n10)
    await p10.getByRole("button", { name: "Confirmar e pagar" }).click()
    await p10.getByText("Pedido criado!").waitFor()
    confere("gravação falhando: avisa no checkout e no pagamento (anotar o código); depois de recarregar, confirmar de novo mostra o mesmo pedido",
      avisoCheckout === 1 && avisoPagamento === 1 && pedidos(n10) === "1" && (await p10.getByText(ped10.code).count()) > 0,
      `avisos ${avisoCheckout}/${avisoPagamento}, pedidos ${pedidos(n10)}`)
    await ctx10.close()

    // 14. Compra com linhas em dois pedidos (revisão 2.5), pela API local de verdade
    passo("linhas em dois pedidos")
    const ctx11 = await contexto()
    const p11 = await aba(ctx11)
    const n11 = nomeCliente("dois-pedidos")
    const criarPedido = (linhaId) => {
      const cod = "PED-" + Array.from(randomBytes(8), (x) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join("")
      sql(`SET ROLE service_role; SELECT public.create_order_from_cart('${n11}', '${telefoneDe(n11)}', NULL, NULL, NULL, ${TOTAL}, 0, ${TOTAL}, ${entrada}, ${TOTAL - entrada}, '${RETIRADA}', NULL,
        '${JSON.stringify([comInstantaneo({ product_id: PRODUTO, primary_color_id: COR, price: TOTAL, linha_hash: hash(`linha:${linhaId}`), extras: [{ id: EXTRA, price: PRECO_EXTRA }] })])}'::jsonb,
        '${hash("e2e-" + linhaId)}', '${cod}', '${brCode(cod.replace("-", ""), entrada)}', '${cod.replace("-", "")}'${COM_VERSAO})`)
      return cod
    }
    const lx = itemDaSacola()
    const ly = itemDaSacola()
    const cancelado = criarPedido(lx.id)
    sql(`UPDATE orders SET status = 'cancelled' WHERE code = '${cancelado}'`)
    const pendente = criarPedido(ly.id)
    await prepararAparelho(p11, [lx, ly], [{ ...registro("r-xy", [lx.id, ly.id], 5 * 60_000), envio: null }])
    await abrirSacola(p11)
    await p11.getByText(`Pedido ${pendente} aguardando pagamento`).waitFor()
    await p11.waitForFunction(() => JSON.parse(localStorage.getItem("essencia-arte-compras") ?? '{"compras":[]}').compras.length === 2, null, { timeout: 10000 }).catch(() => {})
    const compras11 = await p11.evaluate(() =>
      JSON.parse(localStorage.getItem("essencia-arte-compras")).compras.map((c) => `${c.pedido?.codigo}:${c.pedido?.status}:${c.linhas.length}`).sort()
    )
    confere("compra com linhas em dois pedidos (um cancelado, um aguardando): cada um ganha o seu registro; o pendente aparece no aviso",
      JSON.stringify(compras11) === JSON.stringify([`${cancelado}:cancelled:1`, `${pendente}:pending_payment:1`].sort()) &&
        (await sacolaGravada(p11)).length === 0,
      compras11.join(", "))
    await ctx11.close()
  }
} catch (e) {
  const pasta = await evidencias.guardar(e, etapa).catch((x) => `(não deu para gravar as evidências: ${x.message})`)
  confere("o roteiro chegou ao fim", false,
    `etapa "${etapa}": ${String(e.message ?? e).split("\n").slice(0, 6).join(" / ")}\n       evidências (rastreamento, telas, HTML, console e rede): ${pasta}`)
} finally {
  sql(`${sqlApagaLancamentos(`customer_name LIKE 'E2E % ${RODADA}'`)}
       DELETE FROM order_item_extras WHERE order_item_id IN (SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.customer_name LIKE 'E2E % ${RODADA}');
       DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_name LIKE 'E2E % ${RODADA}');
       DELETE FROM orders WHERE customer_name LIKE 'E2E % ${RODADA}';
       UPDATE inventory SET quantity = ${ESTOQUE_INICIAL} WHERE option_id = '${EXTRA}';`)
  await browser.close()
}

confere("nenhum erro de JavaScript nas páginas", errosDaPagina.length === 0, errosDaPagina.slice(0, 3).join(" | "))
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de ponta a ponta passaram (app e banco locais${PIX_INVALIDO ? ", PIX inválido" : ""}).`)
process.exit(ok === resultados.length ? 0 : 1)
