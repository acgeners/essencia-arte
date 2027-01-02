#!/usr/bin/env node
// Sugestão de descrição por IA no painel (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1), no
// navegador, contra o app e o banco LOCAIS, com o provedor SIMULADO (o `pnpm dev:local`
// fixa IA_DESCRICOES=simulado e a chave de texto vazia: nada sai para a OpenAI).
//
// O fluxo: o botão abaixo do campo Descrição, o painel (a cota em sugestões, o selo do
// simulado), "Dados usados" com os valores do formulário, gerar com instruções (o
// registro da ferramenta, sem o texto nem as instruções), os avisos ao editar, usar e
// desfazer, gerar outra e descartar, salvar só pelo "Salvar", a resposta atrasada que
// não vai para outro produto (nem depois de cancelar), o produto novo antes do primeiro
// salvamento, a mensagem de falha e a segurança da rota.
// Cria dados fictícios (uma categoria e dois rascunhos) e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:ia-descricao
import { randomBytes } from "node:crypto"
import * as c from "../helpers/painel-local.mjs"
const { sql, um, APP, confere } = c
const B = "descrição com IA"
const SUF = randomBytes(2).toString("hex")
const NOME = `TESTE DESCRICAO ${SUF}`
const NOME_B = `TESTE DESCRICAO B ${SUF}`
const NOVO = `NOVO ${NOME}`
const ORIGINAL = "Descrição original do teste, escrita à mão."
const ORIGINAL_B = "Descrição do produto B."
const ROTA = "**/api/admin/ia/descricao"

const CATEGORIA = um(`INSERT INTO categories (name, slug) VALUES ('${NOME}', 'teste-descricao-${randomBytes(3).toString("hex")}') RETURNING id`)
const novoProduto = (nome, descricao) =>
  um(`INSERT INTO products (category_id, name, base_price, personalizacao, situacao, descricao) VALUES ('${CATEGORIA}', '${nome}', 10, public.personalizacao_padrao(), 'rascunho', '${descricao}') RETURNING id`)
const PRODUTO = novoProduto(NOME, ORIGINAL)
const PRODUTO_B = novoProduto(NOME_B, ORIGINAL_B)
// As opções ativas de cada tipo da biblioteca, vinculadas: os campos da personalização padrão
// (cores, glitter, tassel e adicionais) se aplicam e aparecem com exemplos em "Dados usados".
sql(`INSERT INTO product_options (product_id, option_id) SELECT '${PRODUTO}', id FROM options WHERE type IN ('color', 'glitter', 'tassel_color', 'extra') AND is_active`)

const chamadasAntes = Number(um("SELECT coalesce(max(id), 0) FROM ia_chamadas"))
const doMes = () => Number(um("SELECT count(*) FROM ia_chamadas WHERE ferramenta = 'descricao' AND estado <> 'sem_cobranca' AND criada_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'"))
const fotosDoMes = () => Number(um("SELECT count(*) FROM ia_chamadas WHERE ferramenta = 'fotos'"))
const usadasAntes = doMes()
const fotosAntes = fotosDoMes()
const junto = (t) => String(t ?? "").replace(/\s+/g, " ").trim()
const descricaoNoBanco = (id) => junto(sql(`SELECT coalesce(descricao, '') FROM products WHERE id = '${id}'`))
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))
const ehSugestao = (r) => r.method() === "POST" && !String(r.postData() ?? "").includes('"previa":true')
const focado = () => pa.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("data-testid") || document.activeElement?.tagName)

const { pa, sair } = await c.admin({ viewport: { width: 1366, height: 900 } })
const painel = pa.getByTestId("painel-sugestao")
const campo = pa.locator("#descricao")
const cancelarFormulario = () => pa.locator('button:not([data-testid="cancelar-sugestao"])', { hasText: /^Cancelar$/ }).click()
const abrirLista = () => pa.goto(APP + "/admin/produtos?situacao=rascunho")
const editar = async (nome) => {
  await pa.getByRole("button", { name: `Editar ${nome}` }).click()
  await campo.waitFor()
}
const abrirPainel = async () => {
  await pa.getByTestId("sugerir-descricao").click()
  await painel.getByTestId("cota-sugestao").filter({ hasText: "de 100 sugestões utilizadas" }).waitFor()
}
const gerarEEsperar = async () => {
  const antes = await painel.getByTestId("texto-sugestao").count() ? await painel.getByTestId("texto-sugestao").inputValue() : null
  await painel.getByTestId("gerar-sugestao").click()
  await pa.waitForFunction((a) => { const t = document.querySelector('[data-testid="texto-sugestao"]'); return !!t && t.value !== a && !document.querySelector('[data-testid="cancelar-sugestao"]') }, antes)
  return painel.getByTestId("texto-sugestao").inputValue()
}

try {
  // 1. O botão e o painel.
  await abrirLista()
  await editar(NOME)
  await abrirPainel()
  const aberto = { simulado: await painel.getByTestId("selo-simulado-descricao").count(), cota: await painel.getByTestId("cota-sugestao").innerText(), campo: await campo.inputValue(), sugestao: await painel.getByTestId("texto-sugestao").count(), foco: await focado() }
  confere(B, "o botão abre o painel abaixo do campo, com a cota em sugestões (de 100), o selo do simulado, nenhuma sugestão ainda, a descrição atual intacta e o foco no título do painel",
    aberto.simulado === 1 && aberto.cota.includes(`${usadasAntes} de 100 sugestões utilizadas`) && aberto.campo === ORIGINAL && aberto.sugestao === 0 && aberto.foco === "titulo-sugestao", JSON.stringify(aberto))

  // 2. "Dados usados", com os valores atuais do formulário (o nome mudado, ainda não salvo).
  await pa.locator("#name").fill(`${NOME} alterado`)
  await painel.getByTestId("dados-usados").locator("summary").click()
  await painel.getByTestId("texto-dados-usados").waitFor()
  const dados = await painel.getByTestId("texto-dados-usados").innerText()
  confere(B, "\"Dados usados\": o nome do formulário (não salvo), a categoria, a descrição atual, os fatos da loja, a personalização com exemplos e os adicionais à parte, sem preço",
    dados.includes(`- Nome: ${NOME} alterado`) && dados.includes(`- Categoria: ${NOME}`) && dados.includes(ORIGINAL) && dados.includes("confeccionados artesanalmente") &&
      dados.includes("PERSONALIZAÇÃO (o cliente escolhe; nada disto vem incluído por padrão)") && dados.includes("exemplos de opções, não todas:") && dados.includes("ADICIONAIS OPCIONAIS") && !/R\$/.test(dados),
    dados.slice(0, 1500))

  // 2b. Expandido, "Dados usados" acompanha as mudanças: o nome, as instruções e a categoria trocada antes de salvar.
  const dadosAtuais = () => painel.getByTestId("texto-dados-usados").innerText()
  const ate = async (condicao) => { for (let i = 0; i < 40; i++) { const t = await dadosAtuais(); if (condicao(t)) return t; await esperar(150) } return dadosAtuais() }
  await pa.locator("#name").fill(NOME)
  const comNome = await ate((t) => t.includes(`- Nome: ${NOME}\n`))
  await painel.getByTestId("instrucoes-sugestao").fill("Tom delicado e texto curto.")
  const comInstrucoes = await ate((t) => t.includes("<<<\nTom delicado e texto curto.\n>>>"))
  const [outraId, outraNome] = um(`SELECT id || '|' || name FROM categories WHERE id <> '${CATEGORIA}' ORDER BY name LIMIT 1`).split("|")
  await pa.locator("#product-category").selectOption(outraId)
  const comOutra = await ate((t) => t.includes(`- Categoria: ${outraNome}`))
  await pa.locator("#product-category").selectOption(CATEGORIA)
  const deVolta = await ate((t) => t.includes(`- Categoria: ${NOME}`))
  confere(B, "\"Dados usados\" expandido acompanha as mudanças do formulário e das instruções, inclusive a categoria trocada antes de salvar (com a personalização salva do produto)",
    comNome.includes(`- Nome: ${NOME}\n`) && comInstrucoes.includes("Tom delicado e texto curto.") && comOutra.includes(`- Categoria: ${outraNome}`) && comOutra.includes("PERSONALIZAÇÃO (o cliente escolhe") && deVolta.includes(`- Categoria: ${NOME}`),
    `${comNome.slice(0, 60)} | ${comOutra.split("\n").find((l) => l.startsWith("- Categoria")) ?? ""}`)
  await painel.getByTestId("dados-usados").locator("summary").click()

  // 3. Gerar, com instruções.
  await painel.getByTestId("instrucoes-sugestao").fill("Tom delicado e texto curto.")
  const sug1 = await gerarEEsperar()
  await painel.getByTestId("cota-sugestao").filter({ hasText: `${usadasAntes + 1} de 100` }).waitFor()
  const linha = um(`SELECT ferramenta || '|' || coalesce(modo, '-') || '|' || coalesce(paleta, '-') || '|' || estado || '|' || com_instrucoes || '|' || (custo_real IS NOT NULL) || '|' || (resultado_sha256 IS NOT NULL) FROM ia_chamadas WHERE id > ${chamadasAntes} AND produto = '${PRODUTO}' ORDER BY id DESC LIMIT 1`)
  confere(B, "gerar: a sugestão aparece editável, a cota avança, o registro tem a descrição concluída (sem modo nem paleta, com instruções, custo e impressão digital), e o campo continua com o texto original",
    sug1.includes(NOME) && linha === "descricao|-|-|concluida|true|true|true" && (await campo.inputValue()) === ORIGINAL && doMes() === usadasAntes + 1 && fotosDoMes() === fotosAntes,
    `${linha} | ${sug1.slice(0, 80)}`)
  const destaque = await painel.evaluate((e) => ({
    usar: e.querySelector('[data-testid="usar-sugestao"]')?.classList.contains("bg-primary"),
    gerar: e.querySelector('[data-testid="gerar-sugestao"]')?.classList.contains("bg-primary"),
  }))
  confere(B, "com a sugestão pronta, o destaque passa para \"Usar esta descrição\" (\"Gerar outra\" vira secundário)", destaque.usar === true && destaque.gerar === false, JSON.stringify(destaque))
  const vazou = um(`SELECT count(*) FROM ia_chamadas WHERE id > ${chamadasAntes} AND (coalesce(uso::text, '') ILIKE '%delicado%' OR coalesce(erro, '') ILIKE '%delicado%' OR coalesce(pedido, '') ILIKE '%delicado%')`)
  confere(B, "o registro não guarda as instruções nem o texto; as fotos não ganharam nenhuma linha", vazou === "0" && fotosDoMes() === fotosAntes, `${vazou} ${fotosAntes}→${fotosDoMes()}`)

  // 4. Os avisos acompanham a edição.
  await painel.getByTestId("texto-sugestao").fill(`${sug1} Mede 15 cm e custa R$ 30.`)
  const avisos = await painel.getByTestId("avisos-sugestao").locator("li").evaluateAll((ls) => ls.map((l) => l.dataset.aviso))
  await painel.getByTestId("texto-sugestao").fill(sug1)
  const semAvisos = await painel.getByTestId("avisos-sugestao").count()
  confere(B, "os avisos acompanham a edição: o número fora dos dados e o preço aparecem; voltando o texto, somem", avisos.join() === "numero,preco" && semAvisos === 0, `${avisos} | ${semAvisos}`)
  await painel.getByTestId("texto-sugestao").fill("Texto longo. ".repeat(80))
  const longo = { usar: await painel.getByTestId("usar-sugestao").isDisabled(), limite: await painel.getByTestId("limite-sugestao").count(), aviso: await painel.locator('[data-aviso="tamanho"]').count() }
  await painel.getByTestId("texto-sugestao").fill(sug1)
  const curto = { usar: await painel.getByTestId("usar-sugestao").isDisabled(), limite: await painel.getByTestId("limite-sugestao").count() }
  confere(B, "acima de 1.000 caracteres, \"Usar\" fica desabilitado, com uma única explicação (sem repetir nos avisos); dentro do limite, habilita de novo", longo.usar && longo.limite === 1 && longo.aviso === 0 && !curto.usar && curto.limite === 0, JSON.stringify({ longo, curto }))

  // 5. Usar e desfazer.
  await painel.getByTestId("usar-sugestao").click()
  const usado = { campo: await campo.inputValue(), contador: await pa.getByTestId("tamanho-descricao").innerText(), banco: descricaoNoBanco(PRODUTO), desfazer: await pa.getByTestId("desfazer-descricao").count(), painel: await painel.count(), aviso: await pa.getByTestId("estado-da-descricao").innerText(), foco: await focado() }
  confere(B, "usar: o campo recebe a sugestão (o contador acompanha), o painel fecha (o texto não fica repetido), \"Desfazer\" e a confirmação aparecem ao lado do campo, e nada foi gravado no banco",
    usado.campo === sug1 && usado.contador.startsWith(`${[...sug1].length.toLocaleString("pt-BR")}/`) && usado.banco === ORIGINAL && usado.desfazer === 1 && usado.painel === 0 && usado.aviso.includes("Salve o produto") && usado.foco === "sugerir-descricao", JSON.stringify(usado))
  await pa.getByTestId("desfazer-descricao").click()
  confere(B, "desfazer: o texto original volta ao campo, com a confirmação", (await campo.inputValue()) === ORIGINAL && (await pa.getByTestId("desfazer-descricao").count()) === 0 && (await pa.getByTestId("estado-da-descricao").innerText()).includes("voltou"), await campo.inputValue())

  // 6. Reabrir (as instruções e a última sugestão continuam), gerar outra e descartar.
  await abrirPainel()
  const reaberto = { instrucoes: await painel.getByTestId("instrucoes-sugestao").inputValue(), sugestao: await painel.getByTestId("texto-sugestao").inputValue() }
  confere(B, "reabrir o painel: as instruções e a última sugestão continuam", reaberto.instrucoes === "Tom delicado e texto curto." && reaberto.sugestao === sug1, JSON.stringify(reaberto).slice(0, 200))
  const sug2 = await gerarEEsperar()
  // Etapa 5, entrega 4: o X do canto só recolhe. A sugestão (que já contou na cota) fica
  // guardada e volta ao reabrir; só "Descartar" a apaga.
  await painel.getByTestId("recolher-sugestao").click()
  const recolhido = { painel: await painel.count(), aviso: await pa.getByTestId("estado-da-descricao").innerText(), foco: await focado(), campo: await campo.inputValue() }
  await abrirPainel()
  const depoisDeRecolher = await painel.getByTestId("texto-sugestao").inputValue()
  confere(B, "o X recolhe sem descartar: o painel fecha, o aviso diz que a sugestão ficou guardada, o foco volta ao botão e, ao reabrir, a sugestão continua",
    recolhido.painel === 0 && recolhido.aviso.includes("guardada") && recolhido.foco === "sugerir-descricao" && recolhido.campo === ORIGINAL && depoisDeRecolher === sug2,
    `${JSON.stringify(recolhido)} | ${depoisDeRecolher.slice(0, 40)}`)
  await painel.getByTestId("descartar-sugestao").click()
  const focoAoFechar = await focado()
  confere(B, "gerar outra substitui a sugestão; descartar fecha o painel sem tocar no campo e devolve o foco ao botão", sug2 !== sug1 && (await painel.count()) === 0 && (await campo.inputValue()) === ORIGINAL && focoAoFechar === "sugerir-descricao", `${sug2.slice(0, 60)} | ${await campo.inputValue()} | ${focoAoFechar}`)

  // 7. O texto só vai ao banco pelo "Salvar" do produto.
  await abrirPainel()
  const sug3 = await gerarEEsperar()
  await painel.getByTestId("usar-sugestao").click()
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByText("Produto atualizado!").waitFor()
  confere(B, "salvar: o texto usado vai ao banco pelo fluxo normal do produto", descricaoNoBanco(PRODUTO) === junto(sug3), `${descricaoNoBanco(PRODUTO).slice(0, 60)}`)

  // 8. A resposta atrasada não é aplicada: nem depois de fechar o formulário e abrir outro produto, nem depois de cancelar.
  await pa.route(ROTA, async (route) => {
    if (!ehSugestao(route.request())) return route.continue()
    await esperar(2500)
    try { await route.continue() } catch { /* o navegador cancelou o pedido */ }
  })
  await editar(NOME)
  await abrirPainel()
  await painel.getByTestId("gerar-sugestao").click()
  await painel.getByTestId("cancelar-sugestao").waitFor()
  await cancelarFormulario()
  await editar(NOME_B)
  await esperar(3500)
  const outro = { campo: await campo.inputValue(), painel: await painel.count(), sugestao: await pa.getByTestId("texto-sugestao").count() }
  confere(B, "a resposta atrasada não vai para outro produto: fechado o formulário durante a geração, o produto aberto em seguida continua com a própria descrição",
    outro.campo === ORIGINAL_B && outro.painel === 0 && outro.sugestao === 0, JSON.stringify(outro))
  await abrirPainel()
  await painel.getByTestId("gerar-sugestao").click()
  await painel.getByTestId("cancelar-sugestao").click()
  await esperar(3500)
  const cancelado = { sugestao: await painel.getByTestId("texto-sugestao").count(), aviso: await painel.getByTestId("informacao-sugestao").innerText(), campo: await campo.inputValue() }
  confere(B, "cancelar durante a geração: nenhuma sugestão aparece depois, o aviso diz que pode contar na cota, e o campo fica intacto",
    cancelado.sugestao === 0 && cancelado.aviso.includes("conta na cota") && cancelado.campo === ORIGINAL_B, JSON.stringify(cancelado))
  await cancelarFormulario()
  await pa.unroute(ROTA)

  // 8b. Digitar no painel não marca o produto como alterado: Esc fecha o formulário sem pedir confirmação.
  await editar(NOME_B)
  await abrirPainel()
  await painel.getByTestId("instrucoes-sugestao").fill("Só as instruções mudaram.")
  await pa.keyboard.press("Escape")
  await esperar(500)
  const fechou = (await campo.count()) === 0
  if (!fechou) await cancelarFormulario()
  confere(B, "as instruções não são campos do produto: com só elas mudadas, Esc fecha o formulário sem confirmação", fechou, String(fechou))

  // 8c. Recolher durante a geração (etapa 5, entrega 4): o aviso ao lado do botão acompanha o
  // pedido, e reabrir mostra o resultado, ou a falha, sem gerar de novo. O pedido fica retido
  // aqui até ser liberado.
  let liberar = null
  let pedidos = 0
  const reter = (responder) => pa.route(ROTA, async (route) => {
    if (!ehSugestao(route.request())) return route.continue()
    pedidos++
    await new Promise((ok) => { liberar = ok })
    try { await responder(route) } catch { /* o navegador cancelou o pedido */ }
  })
  const soltar = async () => { while (!liberar) await esperar(50); liberar(); liberar = null }
  const estado = pa.getByTestId("estado-da-descricao")
  await reter((route) => route.continue())
  await editar(NOME_B)
  await abrirPainel()
  await painel.getByTestId("gerar-sugestao").click()
  await painel.getByTestId("cancelar-sugestao").waitFor()
  await painel.getByTestId("recolher-sugestao").click()
  const durante = await estado.innerText()
  await soltar()
  await estado.filter({ hasText: "ficou pronta" }).waitFor()
  const pronta = await estado.innerText()
  const antesDeReabrir = pedidos
  await abrirPainel()
  const reaberta = { texto: await painel.getByTestId("texto-sugestao").inputValue(), novos: pedidos - antesDeReabrir, falha: await painel.getByTestId("falha-sugestao").count(), campo: await campo.inputValue() }
  confere(B, "recolher durante a geração: o aviso diz que a sugestão continua sendo gerada e passa a \"pronta\" quando o pedido termina; ao reabrir, ela está lá, sem gerar de novo",
    durante.includes("continua sendo gerada") && pronta.includes("ficou pronta") && reaberta.texto.length > 0 && reaberta.novos === 0 && reaberta.falha === 0 && reaberta.campo === ORIGINAL_B,
    `${durante} → ${pronta} | ${JSON.stringify({ ...reaberta, texto: reaberta.texto.slice(0, 30) })}`)
  await pa.unroute(ROTA)
  await reter((route) => route.fulfill({ json: { ok: false, motivo: "indisponivel", titulo: "A sugestão com IA está indisponível", mensagem: "A configuração precisa de revisão. Nada foi cobrado.", contaNaCota: false, cota: null } }))
  await painel.getByTestId("gerar-sugestao").click()
  await painel.getByTestId("cancelar-sugestao").waitFor()
  await painel.getByTestId("recolher-sugestao").click()
  await soltar()
  await estado.filter({ hasText: "não foi gerada" }).waitFor()
  const falhouRecolhido = await estado.innerText()
  const antesDeReabrirFalha = pedidos
  await abrirPainel()
  const reabertaFalha = { falha: await painel.getByTestId("falha-sugestao").innerText().catch(() => ""), anterior: await painel.getByTestId("texto-sugestao").inputValue(), novos: pedidos - antesDeReabrirFalha }
  confere(B, "a falha com o painel recolhido: o aviso diz que a sugestão não foi gerada e por quê; ao reabrir, a falha continua à vista (com a sugestão anterior), sem gerar de novo",
    falhouRecolhido.includes("indisponível") && reabertaFalha.falha.includes("Nada foi cobrado") && reabertaFalha.anterior === reaberta.texto && reabertaFalha.novos === 0,
    `${falhouRecolhido} | ${JSON.stringify({ ...reabertaFalha, anterior: reabertaFalha.anterior.slice(0, 30) })}`)
  await cancelarFormulario()
  await pa.unroute(ROTA)

  // 9. O produto novo, antes do primeiro salvamento.
  await abrirLista()
  await pa.getByRole("button", { name: /Novo Produto/ }).click()
  await pa.locator("#name").fill(NOVO)
  await pa.locator("#product-category").selectOption(CATEGORIA)
  await abrirPainel()
  await painel.getByTestId("dados-usados").locator("summary").click()
  await painel.getByTestId("texto-dados-usados").waitFor()
  const dadosNovo = await painel.getByTestId("texto-dados-usados").innerText()
  const sugNovo = await gerarEEsperar()
  await painel.getByTestId("usar-sugestao").click()
  const novo = { dados: dadosNovo.includes(`- Nome: ${NOVO}`) && dadosNovo.includes("- Descrição atual: nenhuma") && dadosNovo.includes("PERSONALIZAÇÃO: nenhuma configurada"), campo: (await campo.inputValue()) === sugNovo && sugNovo.includes(NOVO) }
  await cancelarFormulario()
  const criado = um(`SELECT count(*) FROM products WHERE name = '${NOVO}'`)
  confere(B, "produto novo, antes do primeiro salvamento: os dados vêm do formulário (a categoria de teste não tem padrão), a sugestão entra no campo, e nada é criado sem salvar",
    novo.dados && novo.campo && criado === "0", `${JSON.stringify(novo)} ${criado}`)

  // 10. Uma falha aparece em frase curta, sem tocar no campo.
  await pa.route(ROTA, (route) => ehSugestao(route.request())
    ? route.fulfill({ json: { ok: false, motivo: "indisponivel", titulo: "A sugestão com IA está indisponível", mensagem: "A configuração precisa de revisão. Nada foi cobrado.", contaNaCota: false, cota: null } })
    : route.continue())
  await editar(NOME_B)
  await abrirPainel()
  await painel.getByTestId("gerar-sugestao").click()
  await painel.getByTestId("falha-sugestao").waitFor()
  const falha = { texto: await painel.getByTestId("falha-sugestao").innerText(), campo: await campo.inputValue() }
  confere(B, "falha: o título e a mensagem curta aparecem, e o campo fica intacto", falha.texto.includes("indisponível") && falha.texto.includes("Nada foi cobrado") && falha.campo === ORIGINAL_B, JSON.stringify(falha))
  await cancelarFormulario()
  await pa.unroute(ROTA)

  // 11. Segurança da rota.
  const antes = doMes()
  const corpo = JSON.stringify({ chave: crypto.randomUUID(), nome: "x" })
  const semSessao = await fetch(`${APP}/api/admin/ia/descricao`, { method: "POST", body: corpo, headers: { origin: APP, "content-type": "application/json" } })
  const outraOrigem = await pa.context().request.post(`${APP}/api/admin/ia/descricao`, { headers: { origin: "https://outro.site", "content-type": "application/json" }, data: corpo })
  const cotaComSessao = await pa.context().request.get(`${APP}/api/admin/ia/descricao`)
  confere(B, "segurança: a rota recusa sem sessão (401) e de outra origem mesmo com a sessão (403); com a sessão, a cota responde; nenhuma tentativa gerou chamada",
    semSessao.status === 401 && outraOrigem.status() === 403 && cotaComSessao.status() === 200 && doMes() === antes, `${semSessao.status} ${outraOrigem.status()} ${cotaComSessao.status()} ${antes}→${doMes()}`)
} catch (e) {
  confere(B, "o roteiro chegou ao fim sem erro", false, String(e?.message ?? e).slice(0, 400))
} finally {
  await sair()
  // Só as linhas deste teste: o registro local pode ter as da avaliação.
  sql(`DELETE FROM ia_chamadas WHERE id > ${chamadasAntes} AND ferramenta = 'descricao' AND (produto IN ('${PRODUTO}', '${PRODUTO_B}') OR produto IS NULL)`)
  sql(`DELETE FROM product_options WHERE product_id IN ('${PRODUTO}', '${PRODUTO_B}')`)
  sql(`DELETE FROM products WHERE id IN ('${PRODUTO}', '${PRODUTO_B}') OR name = '${NOVO}'`)
  sql(`DELETE FROM categories WHERE id = '${CATEGORIA}'`)
  await c.browser.close()
}
process.exit(c.resumo())
