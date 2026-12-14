#!/usr/bin/env node
// Livro financeiro (item 39c-2a) no navegador, contra o app e o banco LOCAIS:
//   - nada vem preenchido; o txid do pedido no lugar do identificador é barrado;
//   - entrada parcial: a situação, o lembrete com só o que falta (sem o PIX da
//     entrada inteira) e o acompanhamento do cliente sem pedir a entrada inteira;
//   - lançamento igual pede confirmação; anulação com motivo, que fica visível;
//   - resposta perdida DEPOIS de gravar: o rascunho guarda a chave, sobrevive à
//     recarga, e o reenvio não duplica;
//   - cancelamento com dinheiro: o aviso, "a devolver" pelo integral, devolução
//     pelo PIX original, saída a mais só com confirmação (inconsistente);
//   - pendências e conciliação.
// Cria um admin e um pedido fictícios no banco local e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:pagamentos

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"

const APP = "http://localhost:3200"
const EMAIL = "pagamentos-e2e@teste.invalid"
const SENHA = randomBytes(12).toString("hex")
const NOME = "Cliente E2E Pagamentos"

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

const P = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop() // total 10, entrada 5
const [CODIGO, TXID, PIX] = sql(`SELECT code || '|' || pix_txid || '|' || pix_copia_e_cola FROM orders WHERE id = '${P}'`).split("|")
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")
const E2E = `E12345678${HOJE.replace(/-/g, "")}1200xxxxxxxxe2e`
const efetivos = (tipo) =>
  sql(`SELECT count(*) FROM movimentos_do_pedido m WHERE m.order_id = '${P}' AND m.tipo = '${tipo}' AND NOT EXISTS (SELECT 1 FROM movimentos_do_pedido a WHERE a.anula_id = m.id)`)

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
  await aba.goto(APP + "/login")
  await aba.fill('input[name="email"]', EMAIL)
  await aba.fill('input[name="password"]', SENHA)
  await Promise.all([aba.waitForURL(/\/admin/), aba.click('button[type="submit"]')])
  const url = `${APP}/admin/pedidos/${P}`
  const card = aba.getByTestId("pagamentos-do-pedido")
  const form = aba.getByTestId("form-lancamento")
  const situacao = () => card.getAttribute("data-situacao")
  const esperarSituacao = async (s) => {
    for (let i = 0; i < 60 && (await situacao()) !== s; i++) await aba.waitForTimeout(250)
    return situacao()
  }
  async function preencher({ valor, meio, id = "", obs = "" }) {
    await form.locator('input[name="valor"]').fill(valor)
    await form.locator('input[name="data"]').fill(HOJE)
    await form.locator('select[name="meio"]').selectOption(meio)
    await form.locator('input[name="idTransacao"]').fill(id)
    await form.locator('input[name="observacao"]').fill(obs)
  }

  // 1. Nada vem preenchido; txid barrado -------------------------------------------
  etapa = "formulário vazio"
  await aba.goto(url)
  const inicial = await situacao()
  await card.getByRole("button", { name: "Registrar recebimento" }).click()
  const vazios = await Promise.all(["valor", "data", "idTransacao", "observacao"].map((n) => form.locator(`input[name="${n}"]`).inputValue()))
  const meioVazio = await form.locator('select[name="meio"]').inputValue()
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  const errosVazio = await form.locator(".text-destructive").count()
  await preencher({ valor: "3", meio: "pix", id: TXID })
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await form.getByText("Isso é o código do pedido (txid)").waitFor()
  confere("formulário vazio (nada pré-preenchido); sem valor, data e meio não envia; txid do pedido no lugar do identificador: barrado",
    inicial === "aguardando_entrada" && vazios.join("") === "" && meioVazio === "" && errosVazio >= 3 && efetivos("recebimento") === "0",
    `${inicial} | vazios ${JSON.stringify(vazios)} | erros ${errosVazio} | lançamentos ${efetivos("recebimento")}`)

  // 2. Entrada parcial: situação, lembrete com só o que falta, acompanhamento do cliente
  etapa = "entrada parcial"
  await form.locator('input[name="idTransacao"]').fill(E2E)
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByText("Lançamento registrado.").waitFor()
  const sitParcial = await esperarSituacao("entrada_parcial")
  await aba.getByTestId("entrada-parcial").waitFor()
  const lembrete = decodeURIComponent((await aba.getByTestId("lembrete-whatsapp").getAttribute("href")) ?? "")
  confere("recebimento parcial (3 de 5): entrada parcial; o lembrete diz o que falta, com um PIX só dele, e não o da entrada inteira",
    sitParcial === "entrada_parcial" && lembrete.includes("faltam *R$ 2,00*") && lembrete.includes("Não é preciso pagar a entrada inteira de novo") && !lembrete.includes(PIX),
    `${sitParcial} | ${lembrete.slice(0, 120)}`)

  const cliente = await ctx.newPage()
  cliente.on("pageerror", (e) => erros.push(e.message))
  await cliente.goto(APP + "/pedido/acompanhar")
  await cliente.fill('input[placeholder="Ex: PED-7KQ4M2XA"]', CODIGO)
  await cliente.click('button[type="submit"]')
  const avisoCliente = await cliente.getByTestId("pagamento-registrado").innerText()
  const semPrazo = (await cliente.getByTestId("prazo-pagamento").count()) === 0
  confere("acompanhamento do cliente: \"recebemos parte da entrada\", sem pedir a entrada inteira nem mostrar valores",
    /Recebemos parte da entrada/.test(avisoCliente) && semPrazo && !/R\$/.test(avisoCliente), avisoCliente)
  await cliente.close()

  // 3. Lançamento igual: confirmação; anulação com motivo ------------------------------
  etapa = "lançamento igual e anulação"
  await card.getByRole("button", { name: "Registrar recebimento" }).click()
  await preencher({ valor: "3", meio: "pix" })  // mesmo valor, data e meio, sem identificador
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByTestId("confirmar-lancamento").waitFor()
  const antesConfirmar = efetivos("recebimento")
  await aba.getByRole("button", { name: "Registrar mesmo assim" }).click()
  await aba.getByText("Lançamento registrado.").first().waitFor()
  await esperarSituacao("entrada_recebida")
  const depoisConfirmar = efetivos("recebimento")
  const ultimo = card.getByTestId("lancamento").last()
  await ultimo.getByRole("button", { name: "Anular" }).click()
  await aba.getByTestId("form-anulacao").locator('input[name="motivoAnulacao"]').fill("lançado em dobro")
  await aba.getByRole("button", { name: "Confirmar anulação" }).click()
  const sitAnulado = await esperarSituacao("entrada_parcial")
  const anulado = await card.locator('[data-testid="lancamento"][data-anulado="sim"]').count()
  confere("recebimento igual (valor, data e meio): pede confirmação; confirmado, entra; anulado com motivo, sai das contas e continua visível",
    antesConfirmar === "1" && depoisConfirmar === "2" && sitAnulado === "entrada_parcial" && anulado === 1 && (await card.getByText("Anulado: lançado em dobro").count()) === 1,
    `${antesConfirmar} → ${depoisConfirmar} | ${sitAnulado} | anulados ${anulado}`)

  // 4. Resposta perdida DEPOIS de gravar: rascunho, recarga e reenvio sem duplicar ------
  etapa = "resposta perdida"
  await card.getByRole("button", { name: "Registrar recebimento" }).click()
  await preencher({ valor: "2", meio: "dinheiro", obs: "restante da entrada" })
  await aba.route(url, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    await route.fetch() // o servidor recebe e grava...
    await route.abort("failed") // ...mas a resposta não chega
  })
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByTestId("lancamento-incerto").waitFor()
  await aba.unroute(url)
  const gravouUma = efetivos("recebimento")
  await aba.reload()
  await aba.getByTestId("lancamento-incerto").waitFor()
  await card.getByRole("button", { name: "Registrar recebimento" }).click()
  const restaurado = await form.locator('input[name="valor"]').inputValue()
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByText("Este envio já estava registrado: nada foi duplicado.").waitFor()
  await aba.getByTestId("lancamento-incerto").waitFor({ state: "detached" })
  confere("resposta perdida depois de gravar: aviso; recarregada a página, o rascunho volta com a mesma chave; o reenvio não duplica",
    gravouUma === "2" && restaurado === "2" && efetivos("recebimento") === "2" && (await esperarSituacao("entrada_recebida")) === "entrada_recebida",
    `após a perda: ${gravouUma} | valor restaurado: ${restaurado} | após o reenvio: ${efetivos("recebimento")}`)

  // 5. Cancelamento com dinheiro, devolução pelo PIX original, saída a mais ------------
  etapa = "cancelamento e reembolso"
  await aba.getByRole("button", { name: "Cancelar pedido" }).click()
  const aviso = await aba.getByTestId("aviso-financeiro").innerText()
  await aba.getByRole("button", { name: "Sim, cancelar" }).click()
  const sitCancelado = await esperarSituacao("a_devolver")
  const valorDevolver = await aba.getByTestId("situacao-financeira").innerText()
  await card.getByRole("button", { name: "Registrar reembolso ou estorno" }).click()
  await form.locator('input[name="motivo"][value="reembolso"]').check()
  await preencher({ valor: "3", meio: "devolucao_pix" })
  await form.locator('select[name="devolve"]').selectOption({ index: 1 })
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByText("Lançamento registrado.").first().waitFor()
  await esperarSituacao("a_devolver")
  await card.getByRole("button", { name: "Registrar reembolso ou estorno" }).click()
  await form.locator('input[name="motivo"][value="reembolso"]').check()
  await preencher({ valor: "2", meio: "pix" })
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await esperarSituacao("devolvido")
  await card.getByRole("button", { name: "Registrar reembolso ou estorno" }).click()
  await form.locator('input[name="motivo"][value="reembolso"]').check()
  // 2,00 por PIX de novo no mesmo dia (igual) e além do recebido (nada resta): duas confirmações, uma de cada fato.
  await preencher({ valor: "2", meio: "pix" })
  await form.getByRole("button", { name: "Registrar", exact: true }).click()
  await aba.getByTestId("confirmar-lancamento").getByText("Já existe um lançamento igual").waitFor()
  await aba.getByRole("button", { name: "Registrar mesmo assim" }).click()
  await aba.getByTestId("confirmar-lancamento").getByText("passa do que foi recebido").waitFor()
  const antesDaSegunda = efetivos("saida")
  await aba.getByRole("button", { name: "Registrar mesmo assim" }).click()
  const sitInconsistente = await esperarSituacao("inconsistente")
  confere("cancelar com dinheiro: aviso; \"a devolver\" 5,00 (integral); devolução pelo PIX original; saída igual e a mais: duas confirmações, depois inconsistente",
    /R\$\s5,00/.test(aviso) && sitCancelado === "a_devolver" && /R\$\s5,00/.test(valorDevolver) && antesDaSegunda === "2" &&
      sitInconsistente === "inconsistente" && efetivos("saida") === "3",
    `${aviso.slice(0, 50)} | ${sitCancelado} ${valorDevolver.slice(-20)} | antes da 2ª: ${antesDaSegunda} | ${sitInconsistente} | saídas ${efetivos("saida")}`)

  // 6. Pendências e conciliação ----------------------------------------------------------
  etapa = "pendências e conciliação"
  await aba.goto(`${APP}/admin/pagamentos`)
  const pend = aba.locator('[data-testid="pendencias-financeiras"] [data-situacao="inconsistente"]')
  const naLista = await pend.getByText(CODIGO).count()
  const entradas = await aba.locator('[data-total="entradas"]').innerText()
  const saidas = await aba.locator('[data-total="saidas"]').innerText()
  confere("pendências: o pedido em \"inconsistente\"; conciliação de hoje: entradas 5,00 (o anulado fora) e saídas 7,00",
    naLista === 1 && /5,00/.test(entradas) && /7,00/.test(saidas), `${naLista} | ${entradas} | ${saidas}`)

  confere("sem erros de página no navegador", erros.length === 0, erros.join(" | "))
} catch (e) {
  confere(`roteiro do navegador (etapa: ${etapa})`, false, e.message.split("\n")[0])
} finally {
  await browser.close()
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id = '${criado.id}'`)
}

for (const r of resultados) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.nome}${r.ok ? "" : `  (${r.detalhe})`}`)
const falhas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações do livro financeiro passaram (app e banco locais).`)
process.exit(falhas ? 1 : 0)
