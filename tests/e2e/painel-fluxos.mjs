#!/usr/bin/env node
// Fluxos financeiros (item 39c-2b) no navegador, contra o app e o banco LOCAIS:
//   painel:
//   - confirmar pagamento: o recebimento que não completa a entrada não confirma
//     (registra-se só ele); com o complemento, confirma sem duplicar o já lançado;
//   - confirmar entrega: sem o restante nem a declaração, não confirma; marcada
//     a declaração, exige a justificativa; com ela, entregue com saldo a
//     receber, sem lançamento fictício, e a declaração registrada e visível;
//   - aplicação entre pedidos: consentimento, titulares diferentes, os dois lados;
//     o destino coberto confirma sem recebimento novo;
//   cliente (sacola e acompanhamento):
//   - situação guardada no aparelho (pagamento registrado, prazo) não aparece
//     antes da verificação desta visita;
//   - a verificação ao voltar à página falhando: o PIX já mostrado sai da tela;
//     "verificar de novo" o traz de volta;
//   - pagamento parcial percebido ao voltar à página (sem recarregar): sem o PIX
//     da entrada inteira;
//   - entrada coberta por aplicação: sem PIX, "recebemos o pagamento";
//   - leitura do livro falhando: sem PIX, "verificar de novo"; o acompanhamento
//     não pede a entrada; ao voltar a funcionar, a verificação mostra o certo.
// Cria pedidos e um admin fictícios no banco local e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:fluxos

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes, randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, liberaConfirmacoes, sqlCompra, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { abrirComAparelho } from "../helpers/aparelho.mjs"
import { cadastrarSegundoFator, entrarNoPainel, sessaoDeTeste } from "../helpers/segundo-fator.mjs"

const APP = "http://localhost:3200"
const EMAIL = "fluxos-e2e@teste.invalid"
const SENHA = randomBytes(12).toString("hex")
const NOME = "Cliente E2E Fluxos"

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
const SEGREDO = await cadastrarSegundoFator(status, EMAIL, SENHA)
sql(sessaoDeTeste(criado.id))
const ADM = `SELECT set_config('request.jwt.claims', '{"sub":"${criado.id}","role":"authenticated","aal":"aal2","session_id":"${criado.id}"}', false); SET ROLE authenticated;`
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")
const pedido = () => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop() // total 10, entrada 5
const statusDe = (id) => sql(`SELECT status FROM orders WHERE id = '${id}'`)
const codigoDe = (id) => sql(`SELECT code FROM orders WHERE id = '${id}'`)
const nMov = (id) => sql(`SELECT count(*) FROM movimentos_do_pedido WHERE order_id = '${id}'`)
const situacao = (id) => sql(`${ADM} SELECT situacao FROM public.situacao_financeira WHERE order_id = '${id}'`).split("\n").pop()
const lancar = (id, valor, meio = "dinheiro") =>
  sql(`${ADM} SELECT public.registrar_recebimento('${id}', ${valor}, '${HOJE}', '${meio}', NULL, NULL, '${randomUUID()}', true);`)
const consent = `jsonb_build_object('meio', 'whatsapp', 'data', '${HOJE}', 'descricao', 'cliente pediu para usar no pedido', 'cliente_concordou', true)`

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const erros = []
const resultados = []
const confere = (nome, ok, detalhe = "") => resultados.push({ nome, ok, detalhe })
let etapa = "login"

try {
  const ctx = await browser.newContext()
  const aba = await ctx.newPage()
  aba.on("pageerror", (e) => erros.push(e.message))
  aba.setDefaultTimeout(30000)
  await entrarNoPainel(aba, APP, EMAIL, SENHA, SEGREDO)
  const dialogo = aba.getByTestId("confirmacao-financeira")
  async function preencher(valor, meio = "pix") {
    await dialogo.locator('input[name="valor"]').fill(valor)
    await dialogo.locator('input[name="data"]').fill(HOJE)
    await dialogo.locator('select[name="meio"]').selectOption(meio)
  }
  const esperarStatus = async (id, s) => {
    for (let i = 0; i < 60 && statusDe(id) !== s; i++) await aba.waitForTimeout(250)
    return statusDe(id)
  }

  // 1. Confirmar pagamento ----------------------------------------------------------
  etapa = "confirmar pagamento"
  const P = pedido()
  await aba.goto(`${APP}/admin/pedidos/${P}`)
  await aba.getByRole("button", { name: "Confirmar pagamento" }).click()
  const vazio = await dialogo.locator('input[name="valor"]').inputValue()
  await dialogo.getByRole("button", { name: "Confirmar pagamento" }).click()
  await dialogo.getByText("Falta R$").first().waitFor()
  const semNada = statusDe(P)
  await preencher("3")
  await dialogo.getByTestId("nao-completa").waitFor()
  await dialogo.getByRole("button", { name: "Registrar só o recebimento" }).click()
  await aba.getByText("Recebimento registrado. O pedido continua aguardando").waitFor()
  const depoisParcial = `${statusDe(P)}|${nMov(P)}`
  // HIG-19: reaberto logo em seguida (o clique espera o botão, travado enquanto a
  // tela se atualiza), o diálogo já mostra o valor novo, nunca o anterior.
  await aba.getByRole("button", { name: "Confirmar pagamento" }).click()
  const registrado = await dialogo.getByTestId("registrado").innerText()
  await preencher("2", "dinheiro")
  await dialogo.getByRole("button", { name: "Registrar e confirmar" }).click()
  await aba.getByText("Pagamento confirmado.").waitFor()
  confere("confirmar pagamento: nada pré-preenchido; sem recebimento não confirma; 3 de 5 registra só o recebimento; reaberto logo depois, mostra os 3 (HIG-19); com o complemento (2), confirma usando o já registrado",
    vazio === "" && semNada === "pending_payment" && depoisParcial === "pending_payment|1" && /R\$\s3,00/.test(registrado) &&
      (await esperarStatus(P, "payment_confirmed")) === "payment_confirmed" && nMov(P) === "2" && (await aba.getByText("Notificar cliente").isVisible()),
    `${vazio} | ${semNada} | ${depoisParcial} | ${registrado.slice(0, 60)} | ${statusDe(P)} | ${nMov(P)}`)

  // 1b. Aba desatualizada (HIG-19) ---------------------------------------------------
  // Uma aba aberta antes de outro registro não grava com base no que mostrava:
  // o servidor recusa, nada é gravado, a tela se atualiza e o mesmo envio,
  // conferido com o valor novo, segue.
  etapa = "aba desatualizada"
  const Q = pedido()
  const velha = await ctx.newPage()
  velha.on("pageerror", (e) => erros.push(e.message))
  velha.setDefaultTimeout(30000)
  await velha.goto(`${APP}/admin/pedidos/${Q}`)
  const dialogoVelho = velha.getByTestId("confirmacao-financeira")
  await velha.getByRole("button", { name: "Confirmar pagamento" }).click()
  const mostrava = await dialogoVelho.getByTestId("registrado").innerText()
  lancar(Q, 3) // outro acesso registra 3 de 5; esta aba não sabe
  await dialogoVelho.locator('input[name="valor"]').fill("2")
  await dialogoVelho.locator('input[name="data"]').fill(HOJE)
  await dialogoVelho.locator('select[name="meio"]').selectOption("dinheiro")
  await dialogoVelho.getByRole("button", { name: "Registrar só o recebimento" }).click()
  await dialogoVelho.getByText("mudaram depois que a tela foi aberta").waitFor()
  const recusado = `${statusDe(Q)}|${nMov(Q)}`
  await dialogoVelho.getByTestId("registrado").filter({ hasText: /R\$\s3,00/ }).waitFor()
  await dialogoVelho.getByRole("button", { name: "Registrar e confirmar" }).click()
  await velha.getByText("Pagamento confirmado.").waitFor()
  confere("HIG-19 aba desatualizada: o envio feito com o valor antigo é recusado com aviso e nada é gravado; a tela se atualiza (3,00) e o mesmo envio confirma",
    /R\$\s0,00/.test(mostrava) && recusado === "pending_payment|1" && (await esperarStatus(Q, "payment_confirmed")) === "payment_confirmed" && nMov(Q) === "2",
    `${mostrava.replace(/\s+/g, " ").slice(0, 50)} | recusado: ${recusado} | ${statusDe(Q)} | ${nMov(Q)}`)
  await velha.close()

  // 2. Confirmar entrega -------------------------------------------------------------
  etapa = "confirmar entrega"
  sql(`${liberaConfirmacoes(P)} UPDATE orders SET status = 'in_production' WHERE id = '${P}'; UPDATE orders SET status = 'ready' WHERE id = '${P}'; UPDATE orders SET status = 'shipped' WHERE id = '${P}';`)
  await aba.goto(`${APP}/admin/pedidos/${P}`)
  await aba.getByRole("button", { name: "Confirmar entrega" }).click()
  await dialogo.getByRole("button", { name: "Confirmar entrega" }).click()
  await dialogo.getByText("Registre o restante recebido ou declare").waitFor()
  const semRestante = statusDe(P)
  await dialogo.locator('input[name="declaroSaldo"]').check()
  await dialogo.getByRole("button", { name: "Confirmar entrega" }).click()
  await dialogo.getByText("Justifique a entrega sem quitação").waitFor()
  const semJustificativa = statusDe(P)
  const JUSTIFICATIVA = "entregue na retirada; cliente pagará o restante na sexta"
  await dialogo.locator('textarea[name="declaracao"]').fill(JUSTIFICATIVA)
  await dialogo.getByRole("button", { name: "Confirmar entrega" }).click()
  await aba.getByText("Entrega confirmada.").waitFor()
  const entregue = await esperarStatus(P, "delivered")
  const registro = sql(`SELECT tipo || '|' || saldo_declarado || '|' || declaracao || '|' || (registrado_por = '${criado.id}') FROM confirmacoes_do_pedido WHERE order_id = '${P}' AND tipo = 'entrega'`)
  await aba.reload()
  const lista = await aba.getByTestId("confirmacoes").innerText()
  confere("confirmar entrega: sem o restante nem a declaração, não confirma; sem justificativa, também não; com ela, entregue com saldo a receber, sem lançamento novo, declaração registrada e visível",
    semRestante === "shipped" && semJustificativa === "shipped" && entregue === "delivered" && situacao(P) === "restante_nao_registrado" && nMov(P) === "2" &&
      registro === `entrega|5.00|${JUSTIFICATIVA}|true` && /Pagamento confirmado/.test(lista) && /Entrega confirmada/.test(lista) && lista.includes(JUSTIFICATIVA),
    `${semRestante} | ${semJustificativa} | ${statusDe(P)} | ${situacao(P)} | ${nMov(P)} | ${registro} | ${lista.replace(/\s+/g, " ").slice(0, 160)}`)

  // 3. Aplicação entre pedidos ----------------------------------------------------------
  etapa = "aplicação"
  const O = pedido()
  lancar(O, 5, "pix")
  sql(`${ADM} SELECT public.cancelar_pedido('${O}', 'pending_payment', NULL);`)
  const D = pedido()
  await aba.goto(`${APP}/admin/pedidos/${O}`)
  await aba.getByRole("button", { name: "Aplicar em outro pedido" }).click()
  const form = aba.getByTestId("form-aplicacao")
  await form.locator('input[name="codigoDestino"]').fill(codigoDe(D))
  await form.getByRole("button", { name: "Buscar" }).click()
  await form.getByTestId("destino-aplicacao").waitFor()
  await form.locator('input[name="valorAplicacao"]').fill("5")
  await form.getByRole("button", { name: "Aplicar" }).click()
  await form.getByText("Registre como o cliente concordou").waitFor()
  await form.locator('select[name="meioConsentimento"]').selectOption("whatsapp")
  await form.locator('input[name="dataConsentimento"]').fill(HOJE)
  await form.locator('textarea[name="descricaoConsentimento"]').fill("cliente pediu pelo WhatsApp para usar no pedido novo")
  await form.locator('input[name="clienteConcordou"]').check()
  await form.getByRole("button", { name: "Aplicar" }).click()
  await form.getByText("Os titulares são diferentes").first().waitFor()
  const antesTitulares = nMov(D)
  await form.locator('input[name="titularesDiferentes"]').check()
  await form.getByRole("button", { name: "Aplicar" }).click()
  await aba.getByText(`Valor aplicado no pedido ${codigoDe(D)}.`).waitFor()
  const sitO = situacao(O)
  await aba.goto(`${APP}/admin/pedidos/${D}`)
  await aba.getByText(`Aplicado do pedido`).waitFor()
  await aba.getByRole("button", { name: "Confirmar pagamento" }).click()
  const coberto = await dialogo.getByTestId("registrado").innerText()
  await dialogo.getByRole("button", { name: "Confirmar pagamento" }).click()
  await aba.getByText("Pagamento confirmado.").waitFor()
  confere("aplicação: exige consentimento e, com titulares diferentes, a confirmação; grava os dois lados; o destino coberto confirma sem recebimento novo",
    antesTitulares === "0" && sitO === "devolvido" && /coberto/.test(coberto) && (await esperarStatus(D, "payment_confirmed")) === "payment_confirmed" && nMov(D) === "1",
    `${antesTitulares} | origem ${sitO} | ${coberto.slice(0, 60)} | ${statusDe(D)} | lançamentos no destino ${nMov(D)}`)

  // 4. Cliente: sacola e acompanhamento ------------------------------------------------------
  etapa = "sacola: PIX"
  const L = randomUUID()
  const C = sql(`SET ROLE service_role; ${sqlCompra({ nome: NOME, linhas: [L] })}`).split("\n").pop().replace("R:", "") // total 5, entrada 2,50
  const codC = codigoDe(C)
  const cliente = await browser.newContext()
  const pc = await cliente.newPage()
  pc.on("pageerror", (e) => erros.push(e.message))
  pc.setDefaultTimeout(30000)
  // As consultas da sacola são ações do servidor (POST com o cabeçalho Next-Action):
  // aqui elas podem ser seguradas (para ver a tela antes da resposta) ou derrubadas.
  let modo = "normal"
  let soltar = () => {}
  await pc.route(`${APP}/**`, async (rota) => {
    if (rota.request().method() !== "POST" || !rota.request().headers()["next-action"]) return rota.continue()
    if (modo === "falhar") return rota.abort("failed")
    if (modo === "segurar") await new Promise((r) => (soltar = r))
    return rota.continue()
  })
  // Situação guardada no aparelho numa visita anterior, já desatualizada: dizia
  // que havia pagamento registrado e um prazo. Gravada antes de o app carregar
  // (HIG-22), com as consultas já seguradas desde a primeira carga.
  const agora = Date.now()
  modo = "segurar"
  await abrirComAparelho(pc, APP + "/", { compras: [{
    id: randomUUID(), linhas: [L], estado: "criado", criadaEm: agora, ultimoEnvioEm: agora, incertoDesde: null, envio: null,
    resumo: { itens: [{ linha: L, nome: "Peça" }], entrega: "Retirada" },
    pedido: { codigo: codC, status: "pending_payment", valores: { subtotal: 500, frete: 0, total: 500, entrada: 250, saldo: 250 },
      linhas: [{ linha: L, precoCentavos: 500 }], pecas: 1, pagarAte: new Date(agora + 86400000).toISOString(),
      pagamentoRegistrado: { recebido: 250, falta: 0 }, pagamentoIndisponivel: false },
    consultadoEm: null, aviso: null }] })
  const abrirPagamento = async () => {
    await pc.locator('button[title="Minha Sacola"]').first().click()
    await pc.getByRole("button", { name: "Ver pagamento" }).click()
  }
  await abrirPagamento()
  await pc.getByText("Verificando o pedido...").waitFor()
  const antesDaVerificacao = [
    await pc.getByTestId("pagamento-registrado").count(),
    await pc.getByTestId("prazo-pagamento").count(),
    await pc.getByTestId("pix-copia-e-cola").count(),
  ].join("")
  modo = "normal"
  soltar()
  await pc.getByTestId("pix-copia-e-cola").waitFor()
  const pixInicial = await pc.getByTestId("pix-copia-e-cola").count()
  confere("sacola: a situação guardada no aparelho (pagamento registrado, prazo) não aparece antes da verificação; verificada, mostra o PIX da entrada",
    antesDaVerificacao === "000" && pixInicial === 1 && (await pc.getByTestId("pagamento-registrado").count()) === 0, `antes: ${antesDaVerificacao}`)

  etapa = "sacola: verificação falhando ao voltar à página"
  modo = "falhar"
  await pc.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await pc.getByText("Não foi possível verificar o pedido agora").waitFor()
  const pixNaFalha = (await pc.getByTestId("pix-copia-e-cola").count()) + (await pc.getByTestId("prazo-pagamento").count())
  modo = "normal"
  await pc.getByRole("button", { name: "Verificar de novo" }).click()
  await pc.getByTestId("pix-copia-e-cola").waitFor()
  confere("sacola: a verificação ao voltar à página falha: o PIX já mostrado e o prazo saem da tela; \"verificar de novo\" os traz de volta",
    pixNaFalha === 0, `PIX ou prazo na falha: ${pixNaFalha}`)
  await pc.waitForTimeout(15500) // no máximo uma verificação ao voltar à página a cada 15 s

  etapa = "sacola: parcial ao voltar à página"
  lancar(C, 1)
  await pc.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await pc.getByTestId("pagamento-registrado").waitFor()
  const parcial = await pc.getByTestId("pagamento-registrado").innerText()
  confere("sacola aberta: PIX da entrada; registrado um pagamento parcial, ao voltar à página (sem recarregar) some o PIX e aparece o que falta",
    pixInicial === 1 && /Recebemos R\$\s1,00 da entrada\. Faltam R\$\s1,50/.test(parcial) && (await pc.getByTestId("pix-copia-e-cola").count()) === 0,
    parcial)

  etapa = "sacola: coberto por aplicação"
  const O2 = pedido()
  lancar(O2, 1.5)
  sql(`${ADM} SELECT public.cancelar_pedido('${O2}', 'pending_payment', NULL);`)
  sql(`${ADM} SELECT public.aplicar_valor('${O2}', '${C}', 1.5, ${consent}, '${randomUUID()}', true);`)
  await pc.reload()
  await abrirPagamento()
  await pc.getByText("Recebemos o pagamento da entrada").waitFor()
  confere("entrada coberta por aplicação de valor: sem PIX nem prazo de pagamento; \"recebemos o pagamento\"",
    (await pc.getByTestId("pix-copia-e-cola").count()) === 0 && (await pc.getByTestId("prazo-pagamento").count()) === 0)

  etapa = "acompanhamento"
  const acompanhar = await cliente.newPage()
  acompanhar.on("pageerror", (e) => erros.push(e.message))
  await acompanhar.goto(APP + "/pedido/acompanhar")
  await acompanhar.fill('input[placeholder="Ex: PED-7KQ4M2XA"]', codC)
  await acompanhar.click('button[type="submit"]')
  const avisoAcomp = await acompanhar.getByTestId("pagamento-registrado").innerText()

  etapa = "livro indisponível"
  sql("REVOKE EXECUTE ON FUNCTION public.entrada_recebida(text[]) FROM service_role")
  try {
    await pc.reload()
    await abrirPagamento()
    await pc.getByTestId("pagamento-indisponivel").waitFor()
    const semPix = (await pc.getByTestId("pix-copia-e-cola").count()) === 0
    await acompanhar.reload()
    await acompanhar.fill('input[placeholder="Ex: PED-7KQ4M2XA"]', codC)
    await acompanhar.click('button[type="submit"]')
    await acompanhar.getByTestId("pagamento-indisponivel").waitFor()
    const acompSemCobranca = (await acompanhar.getByTestId("prazo-pagamento").count()) === 0
    sql("GRANT EXECUTE ON FUNCTION public.entrada_recebida(text[]) TO service_role")
    await pc.getByRole("button", { name: "Verificar de novo" }).click()
    await pc.getByText("Recebemos o pagamento da entrada").waitFor()
    confere("acompanhamento sem valores; leitura do livro falhando: sem PIX na sacola e sem pedir a entrada no acompanhamento; de volta, \"verificar de novo\" mostra o certo",
      /Recebemos o pagamento da entrada/.test(avisoAcomp) && !/R\$/.test(avisoAcomp) && semPix && acompSemCobranca, avisoAcomp)
  } finally {
    sql("GRANT EXECUTE ON FUNCTION public.entrada_recebida(text[]) TO service_role")
  }
  await cliente.close()

  confere("sem erros de página no navegador", erros.length === 0, erros.join(" | "))
} catch (e) {
  if (process.env.CAPTURAS) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) {
      await pg.screenshot({ path: `${process.env.CAPTURAS}/falha-${i}.png`, fullPage: true, timeout: 5000 }).catch(() => {})
      console.log(`aba ${i}: ${pg.url().replace(APP, "")} | ${(await pg.locator("body").innerText({ timeout: 5000 }).catch(() => "?")).replace(/\s+/g, " ").slice(0, 600)}`)
    }
  }
  // A linha "waiting for ..." do Playwright diz qual elemento faltou.
  const linhas = e.message.split("\n")
  confere(`roteiro do navegador (etapa: ${etapa})`, false, [linhas[0], ...linhas.filter((l) => /^\s+- /.test(l)).slice(0, 6).map((l) => l.trim())].join(" | "))
} finally {
  await browser.close()
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id = '${criado.id}'`)
}

for (const r of resultados) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.nome}${r.ok ? "" : `  (${r.detalhe})`}`)
const falhas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações dos fluxos financeiros passaram (app e banco locais).`)
process.exit(falhas ? 1 : 0)
