#!/usr/bin/env node
// Painel de pedidos de ponta a ponta (item 37), no navegador, contra o app e o
// banco LOCAIS: confirmar pagamento, agir a partir de uma tela desatualizada
// (duas abas) e cancelar em produção, informando quanto de cada material volta
// (item 39c-1; o diálogo em detalhe está em painel-devolucao.mjs). Cria um admin
// e um pedido fictícios no banco local e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:painel
// Navegador: o Chromium do Playwright; se a versão instalada não for a que o
// Playwright espera, aponte PLAYWRIGHT_CHROMIUM_PATH para o executável.

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { sqlApagaLancamentos, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"

const APP = "http://localhost:3200"
const EMAIL = "painel-e2e@teste.invalid"
const SENHA = randomBytes(12).toString("hex")

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

// O app em :3200 tem de estar usando o banco local: o admin fictício só existe nele.
const pagina = await fetch(APP + "/login").catch(() => null)
if (!pagina?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

// Admin fictício (pela API de Auth local) e um pedido com um adicional físico.
sql(`DELETE FROM auth.users WHERE email = '${EMAIL}'`)
const criado = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: SENHA, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())
const extra = sql(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.name LIMIT 1`)
const estoqueAntes = Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${extra}'`))
const pedido = sql(`SET ROLE service_role; ${sqlPedidoDeApoio("Cliente E2E", [extra])}`).split("\n").pop()
const statusNoBanco = () => sql(`SELECT status FROM orders WHERE id = '${pedido}'`)
const estoque = () => Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${extra}'`))

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const erros = []
const resultados = []
const confere = (nome, ok, detalhe = "") => resultados.push({ nome, ok, detalhe })

try {
  const ctx = await browser.newContext()
  const aba1 = await ctx.newPage()
  for (const p of [aba1]) p.on("pageerror", (e) => erros.push(e.message))
  aba1.setDefaultTimeout(30000)

  await aba1.goto(APP + "/login")
  await aba1.fill('input[name="email"]', EMAIL)
  await aba1.fill('input[name="password"]', SENHA)
  await Promise.all([aba1.waitForURL(/\/admin/), aba1.click('button[type="submit"]')])
  const url = `${APP}/admin/pedidos/${pedido}`
  await aba1.goto(url)

  const botoes = async (p) =>
    (await p.locator("button").allInnerTexts()).map((t) => t.trim()).filter((t) =>
      ["Confirmar pagamento", "Iniciar produção", "Marcar como pronto", "Marcar como enviado", "Confirmar entrega", "Cancelar pedido"].includes(t))

  confere("aguardando pagamento: botões = os da matriz do banco", JSON.stringify(await botoes(aba1)) === JSON.stringify(["Confirmar pagamento", "Cancelar pedido"]), JSON.stringify(await botoes(aba1)))

  // 1. Confirmar pagamento (item 39c-2b: com o recebimento registrado no livro)
  await aba1.getByRole("button", { name: "Confirmar pagamento" }).click()
  const conf = aba1.getByTestId("confirmacao-financeira")
  await conf.locator('input[name="valor"]').fill("5")
  await conf.locator('input[name="data"]').fill(sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date"))
  await conf.locator('select[name="meio"]').selectOption("pix")
  await conf.getByRole("button", { name: "Registrar e confirmar" }).click()
  await aba1.getByText("Pagamento confirmado.").waitFor()
  await aba1.getByRole("button", { name: "Iniciar produção" }).waitFor()
  confere("confirmar pagamento: banco e botões atualizados", statusNoBanco() === "payment_confirmed" && (await aba1.getByText("Notificar cliente").isVisible()), statusNoBanco())

  // 2. Tela desatualizada: outra pessoa inicia a produção por fora.
  sql(`UPDATE orders SET status = 'in_production' WHERE id = '${pedido}'`)
  await aba1.getByRole("button", { name: "Iniciar produção" }).click() // a tela ainda mostra "pago"
  await aba1.getByText('Este pedido já está como "Em produção"').waitFor()
  await aba1.getByRole("button", { name: "Marcar como pronto" }).waitFor()
  confere("ação a partir de tela desatualizada: mensagem clara, nada muda, botões recarregados",
    statusNoBanco() === "in_production" && !(await aba1.getByText("Notificar cliente").isVisible()),
    `${statusNoBanco()} | ${JSON.stringify(await botoes(aba1))}`)

  // 2b. Falha de conexão: a chamada ao servidor não chega a responder.
  await aba1.route(url, (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()))
  await aba1.getByRole("button", { name: "Marcar como pronto" }).click()
  await aba1.getByText("Não foi possível confirmar a mudança").waitFor()
  await aba1.unroute(url)
  const botaoPronto = aba1.getByRole("button", { name: "Marcar como pronto" })
  await botaoPronto.waitFor()
  // HIG-19: o botão fica travado até a página atualizada chegar; depois, volta.
  // (`trial` espera o botão ficar utilizável, sem clicar.)
  const volta = await botaoPronto.click({ trial: true, timeout: 10000 }).then(() => true, () => false)
  confere("falha de conexão: avisa que não deu para confirmar, nada muda e o botão volta a funcionar",
    statusNoBanco() === "in_production" && volta, `${statusNoBanco()}; botão utilizável: ${volta}`)

  // 3. Duas abas: a 2ª abre agora (em produção); a 1ª cancela, informando que o
  // material reservado volta inteiro (item 39c-1: em produção, nada vem preenchido).
  const aba2 = await ctx.newPage()
  aba2.on("pageerror", (e) => erros.push(e.message))
  await aba2.goto(url)
  await aba1.getByRole("button", { name: "Cancelar pedido" }).click()
  const sim = aba1.getByRole("button", { name: "Sim, cancelar" })
  const travadoSemDecisao = await sim.isDisabled()
  await aba1.locator(`[data-testid="decisao-devolucao"] input[data-material="${extra}"]`).fill("1")
  await sim.click()
  await aba1.getByText("Pedido cancelado. Voltou ao estoque: 1 de").waitFor()
  await aba1.getByText("Nenhuma ação disponível para este status.").waitFor()
  await aba1.locator('[data-testid="devolucao-do-pedido"][data-modo="decisao"]').waitFor()
  confere("cancelar em produção: botão travado até decidir; com tudo de volta, cancelado e estoque devolvido",
    travadoSemDecisao && statusNoBanco() === "cancelled" && estoque() === estoqueAntes,
    `travado: ${travadoSemDecisao} | ${statusNoBanco()} | estoque ${estoque()} (antes do pedido ${estoqueAntes})`)

  // 4. Na 2ª aba (ainda "em produção"), tentar marcar como pronto e cancelar de novo.
  await aba2.getByRole("button", { name: "Marcar como pronto" }).click()
  await aba2.getByText('Este pedido já está como "Cancelado"').waitFor()
  await aba2.getByText("Nenhuma ação disponível para este status.").waitFor()
  confere("2ª aba desatualizada: não reabre o pedido nem mexe no estoque", statusNoBanco() === "cancelled" && estoque() === estoqueAntes, `${statusNoBanco()} | estoque ${estoque()}`)
  confere("sem erros de página no navegador", erros.length === 0, erros.join(" | "))
} catch (e) {
  confere("roteiro do navegador", false, e.message.split("\n")[0])
} finally {
  await browser.close()
  sql(`${sqlApagaLancamentos(`id = '${pedido}'`)}
       DELETE FROM order_item_extras WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = '${pedido}');
       DELETE FROM order_items WHERE order_id = '${pedido}';
       DELETE FROM orders WHERE id = '${pedido}';
       UPDATE inventory SET quantity = ${estoqueAntes} WHERE option_id = '${extra}';
       DELETE FROM auth.users WHERE id = '${criado.id}';`)
}

for (const r of resultados) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.nome}${r.ok ? "" : `  (${r.detalhe})`}`)
const falhas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações do painel passaram (app e banco locais).`)
process.exit(falhas ? 1 : 0)
