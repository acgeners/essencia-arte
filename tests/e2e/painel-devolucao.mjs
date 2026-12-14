#!/usr/bin/env node
// Diálogo de cancelamento com devolução de materiais (item 39c-1), no
// navegador, contra o app e o banco LOCAIS:
//   - em produção: nada vem preenchido; o botão só libera com todos os
//     materiais informados (0 é decisão; acima do reservado, não); o que volta
//     fica no estoque e no registro do pedido;
//   - aguardando pagamento: lista o que volta inteiro, mantém os avisos da 39a
//     e oferece a mensagem de "não use mais o PIX";
//   - pedido antigo sem registro da reserva e pedido sem materiais;
//   - material removido do catálogo: fica em 0, sem campo;
//   - tela desatualizada: nada é cancelado nem devolvido.
// Cria um admin e pedidos fictícios no banco local e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:devolucao
// Navegador: o Chromium do Playwright; se a versão instalada não for a que o
// Playwright espera, aponte PLAYWRIGHT_CHROMIUM_PATH para o executável.

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes, randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { adicionaisXY, apagarPedidos, estoque, liberaConfirmacoes, sqlCompra, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"

const APP = "http://localhost:3200"
const EMAIL = "devolucao-e2e@teste.invalid"
const SENHA = randomBytes(12).toString("hex")
const NOME = "Cliente E2E Devolução"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
const pagina = await fetch(APP + "/login").catch(() => null)
if (!pagina?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

sql(`DELETE FROM auth.users WHERE email = '${EMAIL}'`)
const criado = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: SENHA, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())

const [X, Y] = adicionaisXY()
const inicial = { X: estoque(X), Y: estoque(Y) }
const nomeX = sql(`SELECT name FROM options WHERE id = '${X}'`)
const Z = randomUUID() // material temporário, removido do catálogo depois do pedido

const apoio = (extras) => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, extras)}`).split("\n").pop()
function leva(id, ate) {
  const ordem = ["payment_confirmed", "in_production", "ready"]
  for (const s of ordem.slice(0, ordem.indexOf(ate) + 1)) sql(`${liberaConfirmacoes(id)} UPDATE orders SET status = '${s}' WHERE id = '${id}'`)
  return id
}
const statusNoBanco = (id) => sql(`SELECT status FROM orders WHERE id = '${id}'`)
const registro = (id) => sql(`SELECT coalesce(devolucao_estoque::text, 'null') FROM orders WHERE id = '${id}'`)

// Pedidos de cada caso.
const pDecisao = leva(
  sql(`SET ROLE service_role; ${sqlCompra({ nome: NOME, linhas: ["dv-a", "dv-b"], extras: [[X, Y], [X]] })}`).split("\n").pop().replace("R:", ""),
  "in_production"
) // reserva X:2, Y:1
const pIntegral = apoio([X])
const pLegado = leva(apoio([X]), "ready")
sql(`SELECT set_config('essencia.registrando_reserva', 'on', true); UPDATE orders SET estoque_reservado = NULL WHERE id = '${pLegado}';`)
const pSemMateriais = leva(apoio([]), "in_production")
sql(`INSERT INTO options (id, name, type, price, is_tangible, is_active) VALUES ('${Z}', 'Teste E2E removido', 'extra', 0, true, true);
     INSERT INTO inventory (option_id, quantity) VALUES ('${Z}', 10);`)
const pRemovido = leva(apoio([X, Z]), "in_production")
sql(`DELETE FROM order_item_extras WHERE extra_option_id = '${Z}'; DELETE FROM inventory WHERE option_id = '${Z}'; DELETE FROM options WHERE id = '${Z}';`)
const pConflito = leva(apoio([X]), "in_production")

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const erros = []
const resultados = []
const confere = (nome, ok, detalhe = "") => resultados.push({ nome, ok, detalhe })

try {
  const ctx = await browser.newContext()
  const aba = await ctx.newPage()
  aba.on("pageerror", (e) => erros.push(e.message))
  aba.setDefaultTimeout(30000)
  await aba.goto(APP + "/login")
  await aba.fill('input[name="email"]', EMAIL)
  await aba.fill('input[name="password"]', SENHA)
  await Promise.all([aba.waitForURL(/\/admin/), aba.click('button[type="submit"]')])

  const dialogo = aba.locator('[data-testid="confirmar-cancelamento"]')
  const sim = aba.getByRole("button", { name: "Sim, cancelar" })
  const campo = (id) => aba.locator(`[data-testid="decisao-devolucao"] input[data-material="${id}"]`)
  const cartao = (modo) => aba.locator(`[data-testid="devolucao-do-pedido"][data-modo="${modo}"]`)
  async function abrir(id) {
    await aba.goto(`${APP}/admin/pedidos/${id}`)
    await aba.getByRole("button", { name: "Cancelar pedido" }).click()
    await dialogo.waitFor()
    return dialogo.getAttribute("data-tipo")
  }

  // 1. Em produção: decisão por material ------------------------------------------
  let tipo = await abrir(pDecisao)
  const vazios = [await campo(X).inputValue(), await campo(Y).inputValue()]
  const travado1 = await sim.isDisabled()
  const pendente1 = await aba.getByTestId("decisao-pendente").innerText()
  await campo(X).fill("3") // acima do reservado (2)
  await campo(Y).fill("0")
  const travado2 = await sim.isDisabled()
  const pendente2 = await aba.getByTestId("decisao-pendente").innerText()
  confere("em produção: campos vazios, botão travado; acima do reservado continua pendente; 0 conta como decidido",
    tipo === "decisao" && vazios.join() === "," && travado1 && /2 materiais/.test(pendente1) && travado2 && /1 material/.test(pendente2),
    `${tipo} | vazios ${JSON.stringify(vazios)} | ${travado1}/${travado2} | ${pendente1} / ${pendente2}`)

  const antes = { X: estoque(X), Y: estoque(Y) }
  await campo(X).fill("1")
  await sim.click()
  await aba.getByText(`Pedido cancelado. Voltou ao estoque: 1 de ${nomeX}.`).waitFor()
  await cartao("decisao").waitFor()
  const textoCartao = await cartao("decisao").innerText()
  const reg = JSON.parse(registro(pDecisao))
  confere("com tudo informado: cancela, volta só o decidido (1 de X, 0 de Y), registro e cartão mostram o mesmo",
    statusNoBanco(pDecisao) === "cancelled" && estoque(X) - antes.X === 1 && estoque(Y) === antes.Y &&
      reg.modo === "decisao" && reg.materiais[X] === 1 && reg.materiais[Y] === 0 &&
      /1 voltou ao estoque/.test(textoCartao) && /nada voltou/.test(textoCartao) && /Este registro não muda/.test(textoCartao) &&
      (await aba.getByText("Notificar cliente").isVisible()),
    `${statusNoBanco(pDecisao)} | X +${estoque(X) - antes.X}, Y +${estoque(Y) - antes.Y} | ${JSON.stringify(reg.materiais)}`)

  // 2. Aguardando pagamento: integral, avisos da 39a e mensagem do PIX -----------------
  tipo = await abrir(pIntegral)
  const lista = await dialogo.innerText()
  const avisos = await aba.getByTestId("avisos-cancelamento").isVisible()
  const liberado = await sim.isEnabled()
  const antesX = estoque(X)
  await sim.click()
  await aba.getByText(`Pedido cancelado. Voltou ao estoque: 1 de ${nomeX}.`).waitFor()
  await cartao("integral").waitFor()
  const whatsapp = decodeURIComponent((await aba.getByRole("link", { name: "Enviar mensagem no WhatsApp" }).getAttribute("href")) ?? "")
  confere("aguardando pagamento: lista o que volta inteiro, sem campos; avisos da 39a; devolve tudo; mensagem de não usar o PIX",
    tipo === "integral" && lista.includes(`1 de ${nomeX}`) && !(await campo(X).count()) && avisos && liberado &&
      estoque(X) - antesX === 1 && JSON.parse(registro(pIntegral)).modo === "integral" && whatsapp.includes("não use mais o PIX"),
    `${tipo} | avisos ${avisos} | X +${estoque(X) - antesX} | whatsapp ${whatsapp.slice(0, 60)}`)

  // 3. Pedido antigo, sem registro da reserva ----------------------------------------
  tipo = await abrir(pLegado)
  const textoLegado = await dialogo.innerText()
  const antesL = estoque(X)
  await sim.click()
  await aba.getByText("nada voltou ao estoque automaticamente").first().waitFor()
  await cartao("sem_registro").waitFor()
  confere("pronto e sem registro da reserva: avisa, cancela sem decisão e nada volta",
    tipo === "sem_registro" && /Pedido antigo, sem registro da reserva/.test(textoLegado) && estoque(X) === antesL && statusNoBanco(pLegado) === "cancelled",
    `${tipo} | X ${estoque(X) - antesL}`)

  // 4. Sem materiais reservados -------------------------------------------------------
  tipo = await abrir(pSemMateriais)
  const textoSem = await dialogo.innerText()
  await sim.click()
  await cartao("sem_materiais").waitFor()
  confere("em produção sem materiais: avisa e cancela sem decisão",
    tipo === "sem_materiais" && /Este pedido não reservou materiais/.test(textoSem) && statusNoBanco(pSemMateriais) === "cancelled", tipo)

  // 5. Material removido do catálogo ------------------------------------------------
  tipo = await abrir(pRemovido)
  const textoRemovido = await dialogo.innerText()
  const semCampoZ = (await campo(Z).count()) === 0
  await campo(X).fill("0")
  await sim.click()
  await cartao("decisao").waitFor()
  const regR = JSON.parse(registro(pRemovido))
  confere("material removido do catálogo: sem campo, vai com 0; o resto é decidido normalmente",
    tipo === "decisao" && semCampoZ && /removido do catálogo: 0/.test(textoRemovido) && regR.materiais[X] === 0 && regR.materiais[Z] === 0,
    `${tipo} | sem campo ${semCampoZ} | ${JSON.stringify(regR.materiais)}`)

  // 6. Tela desatualizada --------------------------------------------------------------
  tipo = await abrir(pConflito)
  await campo(X).fill("1")
  sql(`UPDATE orders SET status = 'ready' WHERE id = '${pConflito}'`) // outra pessoa marcou como pronto
  const antesC = estoque(X)
  await sim.click()
  await aba.getByText('Este pedido já está como "Pronto"').waitFor()
  await aba.getByRole("button", { name: "Marcar como enviado" }).waitFor()
  confere("tela desatualizada: nada é cancelado nem devolvido; o diálogo fecha e a tela recarrega",
    statusNoBanco(pConflito) === "ready" && estoque(X) === antesC && registro(pConflito) === "null" && !(await dialogo.isVisible()),
    `${statusNoBanco(pConflito)} | X ${estoque(X) - antesC} | ${registro(pConflito)}`)

  confere("sem erros de página no navegador", erros.length === 0, erros.join(" | "))
} catch (e) {
  confere("roteiro do navegador", false, e.message.split("\n")[0])
} finally {
  await browser.close()
  apagarPedidos(NOME)
  sql(`UPDATE inventory SET quantity = ${inicial.X} WHERE option_id = '${X}';
       UPDATE inventory SET quantity = ${inicial.Y} WHERE option_id = '${Y}';
       DELETE FROM inventory WHERE option_id = '${Z}'; DELETE FROM options WHERE id = '${Z}';
       DELETE FROM auth.users WHERE id = '${criado.id}';`)
}

for (const r of resultados) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.nome}${r.ok ? "" : `  (${r.detalhe})`}`)
const falhas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações do cancelamento com devolução passaram (app e banco locais).`)
process.exit(falhas ? 1 : 0)
