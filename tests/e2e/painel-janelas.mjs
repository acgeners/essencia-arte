#!/usr/bin/env node
// Onda 1a (melhorias do painel): janelas próprias no lugar dos diálogos do
// navegador, aviso de saída com alterações não salvas, acesso à Personalização na
// lista de produtos e a dica do nome apagado. Contra o app e o banco LOCAIS.
//
// Num produto de teste (criado e apagado aqui):
//   - lista de produtos: botão "Personalização" com a contagem, no computador e no
//     celular; "Sem campos" em destaque;
//   - editor: sair por link interno, pela barra lateral (computador e celular) e
//     pelo "Voltar" do navegador pergunta antes; "Continuar editando" mantém o
//     rascunho; depois de salvar, nada pergunta e o "Voltar" sai de primeira;
//     fechar a aba continua com o aviso do navegador;
//   - teclado: foco inicial em "Cancelar"/"Continuar editando", foco preso na
//     janela, Esc cancela, o foco volta a quem abriu;
//   - remover campo e descartar: janela própria; a dica do nome mostra o nome salvo
//     sem virar valor (a validação continua);
//   - formulários (produto): Esc com algo preenchido pergunta; sem nada, fecha;
//     clique fora não fecha o que foi preenchido; o seletor de imagens é alcançável
//     pelo teclado;
//   - excluir produto: confirmação com o nome; desativar opção usada: lista onde,
//     e Esc cancela; "Onde é usada": Esc fecha e o foco volta ao botão.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:janelas
// Capturas de tela (opcional): PRINTS=/pasta pnpm test:janelas
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"

const { sql, um, APP, confere } = c
const B = "janelas"
const PRINTS = process.env.PRINTS ?? null
if (PRINTS) mkdirSync(PRINTS, { recursive: true })
// Espera a animação de abertura das janelas (100 ms) terminar antes da captura.
const print = async (p, nome, opcoes = {}) => { if (PRINTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${PRINTS}/${nome}.png`, ...opcoes }) } }

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const P = randomUUID()
const V = randomUUID()
const NOME_P = `Janelas ${RODADA}`
const NOME_V = `Janelas vazio ${RODADA}`
const EDITOR = `${APP}/admin/produtos/${P}/personalizacao`
const versao = () => Number(um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${P}'`))
/** Onde está o foco: dentro da janela de confirmação, da janela comum ou fora. */
const foco = (p) => p.evaluate(() => {
  const a = document.activeElement
  return {
    texto: (a?.textContent ?? "").trim().slice(0, 40),
    naConfirmacao: !!a?.closest?.('[data-testid="confirmacao"]'),
    naJanela: !!a?.closest?.('[role="dialog"], [role="alertdialog"]'),
    rotulo: a?.getAttribute?.("aria-label") ?? "",
  }
})
const confirmacao = (p) => p.getByTestId("confirmacao")
/**
 * O Base UI move o foco para dentro da janela (e de volta, ao fechar) no quadro de
 * animação seguinte: espera o foco assentar antes de ler (até 3 s).
 */
const focoAssentado = (p, dentro) => p.waitForFunction((d) => {
  const a = document.activeElement
  const naJanela = !!a?.closest?.('[role="dialog"], [role="alertdialog"]')
  return d ? naJanela : !!a && a !== document.body && !naJanela
}, dentro, { timeout: 3000 }).catch(() => {})
const aberta = async (p) => (await confirmacao(p).count()) > 0 && (await confirmacao(p).isVisible())
async function esperaFechar(p) { await confirmacao(p).waitFor({ state: "hidden", timeout: 8000 }) }

let codigo = 1
const sessoes = []
try {
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', 'Categoria J ${RODADA}', 'categoria-j-${RODADA}');
       -- Publicado (com a imagem de exemplo), como antes da onda 3: o teste não é sobre a situação.
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${P}', '${CAT}', '${NOME_P}', 20, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${V}', '${CAT}', '${NOME_V}', 15, '{"formato": 1, "versao": 1, "campos": []}', ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');
       INSERT INTO product_options (product_id, option_id)
         SELECT '${P}', id FROM options WHERE is_active AND type IN ('color', 'glitter', 'tassel_color');`)

  const sessao = await c.admin({ viewport: { width: 1366, height: 900 } })
  sessoes.push(sessao)
  const { pa } = sessao
  const nativos = []
  pa.on("dialog", async (d) => { nativos.push(`${d.type()}: ${d.message()}`); await d.accept() })

  // --- 1. Lista de produtos: acesso à Personalização (item 1) ------------------
  await pa.goto(`${APP}/admin/produtos`)
  // Onda 3: a célula do nome traz também a etiqueta da situação ("Publicado").
  const celula = (nome) => pa.getByRole("cell", { name: new RegExp(`^${nome}( (Publicado|Rascunho|Arquivado))?( Sem imagem)?$`) })
  await celula(NOME_P).waitFor()
  const linhaP = pa.locator("tr", { has: celula(NOME_P) })
  const linhaV = pa.locator("tr", { has: celula(NOME_V) })
  const botaoP = linhaP.getByTestId("botao-personalizacao")
  const botaoV = linhaV.getByTestId("botao-personalizacao")
  const textoP = (await botaoP.innerText()).replace(/\s+/g, " ").trim()
  const textoV = (await botaoV.innerText()).replace(/\s+/g, " ").trim()
  const nomeAcessivel = await botaoP.getAttribute("aria-label")
  const cabecalho = (await pa.locator("thead").innerText()).replace(/\s+/g, " ")
  await print(pa, "01-lista-computador", { fullPage: true })
  await botaoP.focus()
  const focoNoBotao = (await foco(pa)).rotulo
  confere(B, "lista (computador): coluna \"Personalização\" com botão de texto e a contagem; \"Sem campos\" no produto vazio; alcançável pelo teclado",
    /PERSONALIZAÇÃO/i.test(cabecalho) && textoP === "Personalização 5 campos" && textoV === "Personalização Sem campos" &&
      nomeAcessivel === `Personalização 5 campos, de ${NOME_P}` && focoNoBotao === nomeAcessivel,
    `${textoP} | ${textoV} | ${nomeAcessivel}`)

  const celular = await c.contexto({ ...c.devices["iPhone 13"], defaultBrowserType: undefined })
  await celular.addCookies(await pa.context().cookies())
  const pc = await c.aba(celular)
  pc.on("dialog", (d) => d.accept())
  await pc.goto(`${APP}/admin/produtos`)
  const cartaoV = pc.locator("article", { hasText: NOME_V })
  await cartaoV.waitFor()
  const textoCelular = (await cartaoV.getByTestId("botao-personalizacao").innerText()).replace(/\s+/g, " ").trim()
  const larguraBotao = await cartaoV.getByTestId("botao-personalizacao").evaluate((b) => b.getBoundingClientRect().width)
  await cartaoV.scrollIntoViewIfNeeded()
  await print(pc, "02-lista-celular")
  confere(B, "lista (celular, 390 px): o botão aparece com texto e contagem, na largura do cartão",
    textoCelular === "Personalização Sem campos" && larguraBotao > 250, `${textoCelular}; ${Math.round(larguraBotao)} px`)

  // --- 2. Editor: aviso de saída (achado A) ------------------------------------
  await botaoP.click()
  await pa.waitForURL(EDITOR)
  const cartao = (rotulo) => pa.locator(`section[aria-label="Campo ${rotulo}"]`)
  const situacao = pa.getByTestId("situacao-editor")
  await cartao("Cores").getByRole("button", { name: "Editar" }).click()
  // O 1º campo ("Cores") pela posição: o nome acessível do cartão muda com o nome digitado.
  const nomeCores = pa.getByTestId("campo-editor").first().getByLabel("Nome do campo (aparece na loja)")
  await nomeCores.fill("Cores do rascunho")
  await situacao.filter({ hasText: "Alterações não salvas" }).waitFor()

  // 2a. Link interno ("Produtos", no topo): pergunta; Esc cancela; o rascunho fica.
  await pa.getByRole("link", { name: "Produtos", exact: true }).first().click()
  await confirmacao(pa).waitFor()
  const textoSair = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await focoAssentado(pa, true)
  const focoInicial = await foco(pa)
  await print(pa, "03-sair-sem-salvar", { fullPage: false })
  // Foco preso: 6 Tabs não saem da janela. A guarda de foco do Base UI devolve o foco
  // no quadro seguinte (requestAnimationFrame): com 16 ms ou mais entre as teclas, mesmo
  // com o processador 4× mais lento, fica dentro (medido); sem intervalo nenhum, o que só
  // a automação faz, passaria pela página. 33 ms = a repetição de tecla mais rápida.
  let preso = true
  for (let i = 0; i < 6; i++) {
    await pa.keyboard.press("Tab")
    await pa.waitForTimeout(33)
    if (!(await foco(pa)).naConfirmacao) preso = false
  }
  await pa.keyboard.press("Escape")
  await esperaFechar(pa)
  const ficouNoEditor = pa.url() === EDITOR && (await nomeCores.inputValue()) === "Cores do rascunho"
  confere(B, "editor: link interno com alterações pergunta (\"Sair sem salvar?\"); foco em \"Continuar editando\" e preso na janela; Esc cancela e o rascunho fica",
    /Sair sem salvar\?/.test(textoSair) && focoInicial.texto === "Continuar editando" && preso && ficouNoEditor,
    `foco inicial: ${focoInicial.texto}; preso: ${preso}`)

  // 2b. "Voltar" do navegador: pergunta sem sair; "Continuar editando"; de novo, "Sair sem salvar".
  await pa.evaluate(() => history.back())
  await confirmacao(pa).waitFor()
  const urlNaPergunta = pa.url()
  await confirmacao(pa).getByRole("button", { name: "Continuar editando" }).click()
  await esperaFechar(pa)
  const rascunhoDepoisDoVoltar = await nomeCores.inputValue()
  await pa.evaluate(() => history.back())
  await confirmacao(pa).getByRole("button", { name: "Sair sem salvar" }).click()
  await pa.waitForURL(`${APP}/admin/produtos`)
  confere(B, "editor: \"Voltar\" do navegador com alterações pergunta sem sair da página; ficando, o rascunho continua; confirmando, volta para a lista",
    urlNaPergunta === EDITOR && rascunhoDepoisDoVoltar === "Cores do rascunho" && pa.url() === `${APP}/admin/produtos` && versao() === 1,
    `na pergunta: ${urlNaPergunta.replace(APP, "")}`)

  // 2c. Barra lateral: "Sair sem salvar" troca de página; nada foi gravado.
  await pa.goto(EDITOR)
  await cartao("Cores").getByRole("button", { name: "Editar" }).click()
  await nomeCores.fill("Outro rascunho")
  await pa.locator("aside").getByRole("link", { name: "Pedidos" }).first().click()
  await confirmacao(pa).getByRole("button", { name: "Sair sem salvar" }).click()
  await pa.waitForURL(`${APP}/admin/pedidos`)
  confere(B, "editor: link da barra lateral pergunta; \"Sair sem salvar\" segue para a página; nada gravado",
    versao() === 1 && um(`SELECT personalizacao->'campos'->0->>'rotulo' FROM products WHERE id = '${P}'`) === "Cores")

  // 2d. Depois de salvar: nada pergunta, e o "Voltar" sai de primeira (a sentinela saiu do histórico).
  await pa.goto(`${APP}/admin/produtos`)
  await linhaP.getByTestId("botao-personalizacao").click()
  await pa.waitForURL(EDITOR)
  await cartao("Glitter").getByRole("button", { name: "Editar" }).click()
  await cartao("Glitter").getByLabel("Texto de ajuda (opcional)").fill("Escolha um brilho")
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await situacao.filter({ hasText: "Tudo salvo" }).waitFor()
  await pa.waitForTimeout(500)
  await pa.evaluate(() => history.back())
  await pa.waitForURL(`${APP}/admin/produtos`, { timeout: 8000 }).catch(() => {})
  const saiuDePrimeira = pa.url() === `${APP}/admin/produtos`
  const perguntou = await aberta(pa)
  confere(B, "editor: depois de salvar, o \"Voltar\" sai de primeira, sem pergunta (a entrada extra do histórico foi retirada)",
    saiuDePrimeira && !perguntou && versao() === 2, pa.url().replace(APP, ""))

  // 2e. Fechar a aba com alterações: continua o aviso do navegador.
  const aba2 = await c.aba(pa.context())
  const nativos2 = []
  aba2.on("dialog", async (d) => { nativos2.push(d.type()); await d.accept() })
  await aba2.goto(EDITOR)
  await aba2.locator('section[aria-label="Campo Cores"]').getByRole("button", { name: "Editar" }).click()
  await aba2.locator('section[aria-label="Campo Cores"]').getByLabel("Nome do campo (aparece na loja)").fill("Na aba que fecha")
  await aba2.getByTestId("situacao-editor").filter({ hasText: "Alterações não salvas" }).waitFor()
  await aba2.close({ runBeforeUnload: true })
  for (let i = 0; i < 20 && nativos2.length === 0; i++) await pa.waitForTimeout(100)
  confere(B, "editor: fechar a aba com alterações continua com o aviso do próprio navegador (beforeunload)", nativos2.includes("beforeunload"), nativos2.join(","))

  // 2f. Conflito → "Recarregar a versão atual": recarrega sem deixar a entrada extra do
  // aviso no histórico (antes, era preciso um Voltar a mais).
  await pa.goto(`${APP}/admin/produtos`)
  await linhaP.getByTestId("botao-personalizacao").click()
  await pa.waitForURL(EDITOR)
  await cartao("Glitter").getByRole("button", { name: "Editar" }).click()
  await cartao("Glitter").getByLabel("Texto de ajuda (opcional)").fill("Outra ajuda")
  await situacao.filter({ hasText: "Alterações não salvas" }).waitFor()
  sql(`UPDATE products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb((personalizacao->>'versao')::int + 1)) WHERE id = '${P}'`)
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByTestId("conflito-editor").waitFor()
  await Promise.all([pa.waitForEvent("load"), pa.getByRole("button", { name: "Recarregar a versão atual" }).click()])
  await pa.getByTestId("campo-editor").first().waitFor()
  const semAvisoAoRecarregar = nativos.length === 0
  await pa.evaluate(() => history.back())
  await pa.waitForURL(`${APP}/admin/produtos`, { timeout: 8000 }).catch(() => {})
  confere(B, "conflito: \"Recarregar a versão atual\" recarrega sem pergunta e sem a entrada extra do aviso; um Voltar leva à lista",
    semAvisoAoRecarregar && pa.url() === `${APP}/admin/produtos`, pa.url().replace(APP, ""))

  // 2g. Revisão antes do merge: dois Voltar com a pergunta aberta, e Voltar com a pergunta
  // de um link pendente. Como a administração navega (só por links, mesmo documento).
  // O Next trata o popstate antes do aviso: a página tem de continuar no editor.
  await pa.goto(`${APP}/admin/pedidos`)
  await pa.locator("aside").getByRole("link", { name: "Produtos" }).first().click()
  await pa.waitForURL(`${APP}/admin/produtos`)
  await linhaP.getByTestId("botao-personalizacao").click()
  await pa.waitForURL(EDITOR)
  const ajudaGlitter = cartao("Glitter").getByLabel("Texto de ajuda (opcional)")
  await cartao("Glitter").getByRole("button", { name: "Editar" }).click()
  await ajudaGlitter.fill("Rascunho 2g")
  await situacao.filter({ hasText: "Alterações não salvas" }).waitFor()
  await pa.evaluate(() => history.back())
  await confirmacao(pa).waitFor()
  await pa.evaluate(() => history.back())
  await pa.waitForTimeout(800)
  const doisVoltar = pa.url() === EDITOR && (await confirmacao(pa).count()) === 1 && (await ajudaGlitter.inputValue()) === "Rascunho 2g"
  await confirmacao(pa).getByRole("button", { name: "Continuar editando" }).click()
  await esperaFechar(pa)
  await pa.evaluate(() => history.back())
  const perguntaDeNovo = await confirmacao(pa).waitFor({ timeout: 5000 }).then(() => true, () => false)
  await confirmacao(pa).getByRole("button", { name: "Continuar editando" }).click()
  await esperaFechar(pa)
  // Link pendente + Voltar: continua no editor, uma pergunta só; cancelado, o Voltar ainda pergunta.
  await pa.locator("aside").getByRole("link", { name: "Pedidos" }).first().click()
  await confirmacao(pa).waitFor()
  await pa.evaluate(() => history.back())
  await pa.waitForTimeout(800)
  const linkEVoltar = pa.url() === EDITOR && (await confirmacao(pa).count()) === 1
  await confirmacao(pa).getByRole("button", { name: "Continuar editando" }).click()
  await esperaFechar(pa)
  await pa.evaluate(() => history.back())
  const aindaProtegido = await confirmacao(pa).waitFor({ timeout: 5000 }).then(() => true, () => false)
  await confirmacao(pa).getByRole("button", { name: "Sair sem salvar" }).click()
  await pa.waitForURL(`${APP}/admin/produtos`, { timeout: 8000 }).catch(() => {})
  confere(B, "dois Voltar com a pergunta aberta: fica no editor, com o rascunho e uma pergunta só; cancelado, o Voltar pergunta de novo; Voltar com a pergunta de um link pendente: fica no editor e continua protegido; confirmando, vai para a página anterior (a lista)",
    doisVoltar && perguntaDeNovo && linkEVoltar && aindaProtegido && pa.url() === `${APP}/admin/produtos` && versao() >= 2,
    `dois Voltar ${doisVoltar}; pergunta de novo ${perguntaDeNovo}; link + Voltar ${linkEVoltar}; ainda protegido ${aindaProtegido}; fim ${pa.url().replace(APP, "")}`)

  // --- 3. Dica do nome, remover campo e descartar (itens 3 e 6) ----------------
  await pa.goto(EDITOR)
  await cartao("Cores").getByRole("button", { name: "Editar" }).click()
  await nomeCores.fill("")
  const semNome = pa.locator('section[aria-label="Campo sem nome"]')
  const dica = await semNome.getByLabel("Nome do campo (aparece na loja)").getAttribute("placeholder")
  const valor = await semNome.getByLabel("Nome do campo (aparece na loja)").inputValue()
  const cabecalhoCampo = (await semNome.locator("button[aria-expanded]").first().innerText()).replace(/\s+/g, " ")
  const bloqueado = await pa.getByRole("button", { name: "Salvar", exact: true }).isDisabled()
  const msg = await semNome.getByTestId("problema-editor").first().innerText().catch(() => "")
  await print(pa, "04-dica-do-nome", { fullPage: false })
  confere(B, "dica do nome: apagado, mostra o nome salvo como dica (\"Cores\"), o valor fica vazio, o cabeçalho diz \"antes: Cores\" e \"Salvar\" continua bloqueado",
    dica === "Cores" && valor === "" && /\(sem nome\).*antes: Cores/.test(cabecalhoCampo) && bloqueado && /Dê um nome/.test(msg),
    `dica "${dica}"; cabeçalho "${cabecalhoCampo}"`)

  // Remover campo: Enter no foco inicial (Cancelar) não remove; o botão confirma.
  const totalAntes = await pa.getByTestId("campo-editor").count()
  await cartao("Nome personalizado").getByRole("button", { name: "Remover campo" }).click()
  await confirmacao(pa).waitFor()
  const textoRemover = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await print(pa, "05-remover-campo", { fullPage: false })
  await focoAssentado(pa, true)
  await pa.keyboard.press("Enter")
  await esperaFechar(pa)
  const naoRemoveu = (await pa.getByTestId("campo-editor").count()) === totalAntes
  await focoAssentado(pa, false)
  const focoDevolvido = (await foco(pa)).rotulo
  await cartao("Nome personalizado").getByRole("button", { name: "Remover campo" }).click()
  await confirmacao(pa).getByRole("button", { name: "Remover campo" }).click()
  await esperaFechar(pa)
  const removeu = (await pa.getByTestId("campo-editor").count()) === totalAntes - 1
  confere(B, "remover campo: janela própria com o nome; Enter no foco inicial (Cancelar) não remove e o foco volta ao botão; \"Remover campo\" remove do rascunho",
    /Remover o campo "Nome personalizado"\?/.test(textoRemover) && naoRemoveu && focoDevolvido === "Remover campo" && removeu,
    `foco devolvido: ${focoDevolvido}`)

  // Descartar: volta ao salvo (nome e campo).
  await pa.getByRole("button", { name: "Descartar" }).click()
  const textoDescartar = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await confirmacao(pa).getByRole("button", { name: "Descartar alterações" }).click()
  await esperaFechar(pa)
  await situacao.filter({ hasText: "Tudo salvo" }).waitFor()
  confere(B, "descartar: janela própria; confirmando, volta ao que está salvo (o campo removido e o nome)",
    /Descartar as alterações\?/.test(textoDescartar) && (await pa.getByTestId("campo-editor").count()) === totalAntes &&
      (await cartao("Cores").count()) === 1)

  // --- 4. Formulário do produto: Esc, clique fora e teclado -------------------
  await pa.goto(`${APP}/admin/produtos`)
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  const janela = pa.getByRole("dialog", { name: "Novo Produto" })
  await janela.waitFor()
  await pa.keyboard.press("Escape")
  await janela.waitFor({ state: "hidden" })
  const fechouVazio = true
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  await janela.getByLabel("Nome do Produto").fill("Rascunho de produto")
  await pa.mouse.click(5, 5) // fora da janela
  await pa.waitForTimeout(300)
  const continuaAberta = await janela.isVisible()
  await pa.keyboard.press("Escape")
  await confirmacao(pa).waitFor()
  const textoFechar = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await print(pa, "06-fechar-sem-salvar", { fullPage: false })
  await confirmacao(pa).getByRole("button", { name: "Continuar editando" }).click()
  await esperaFechar(pa)
  const manteve = (await janela.getByLabel("Nome do Produto").inputValue()) === "Rascunho de produto"
  // Teclado: o seletor de imagens é um botão alcançável.
  const seletor = janela.getByRole("button", { name: /Clique para selecionar imagens/ })
  await seletor.focus()
  const seletorFocado = /selecionar imagens/.test((await foco(pa)).texto)
  await pa.keyboard.press("Escape")
  await confirmacao(pa).getByRole("button", { name: "Fechar sem salvar" }).click()
  await janela.waitFor({ state: "hidden" })
  confere(B, "formulário do produto: vazio, Esc fecha; preenchido, o clique fora não fecha e Esc pergunta (\"Fechar sem salvar?\"), mantendo o que foi digitado; seletor de imagens pelo teclado",
    fechouVazio && continuaAberta && /Fechar sem salvar\?/.test(textoFechar) && manteve && seletorFocado && !um(`SELECT id FROM products WHERE name = 'Rascunho de produto'`))

  // --- 5. Opções: desativar usada (Esc cancela) e "Onde é usada" --------------
  const COR = um(`SELECT o.id FROM options o JOIN product_options po ON po.option_id = o.id AND po.product_id = '${P}' WHERE o.type = 'color' ORDER BY o.name LIMIT 1`)
  const NOME_COR = um(`SELECT name FROM options WHERE id = '${COR}'`)
  await pa.goto(`${APP}/admin/opcoes`)
  await pa.locator("tr", { hasText: NOME_COR }).first().getByTitle("Desativar").click()
  await confirmacao(pa).waitFor()
  const textoDesativar = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await print(pa, "07-desativar-opcao", { fullPage: false })
  await pa.keyboard.press("Escape")
  await esperaFechar(pa)
  // Desde a onda 1b, o aviso do campo obrigatório só aparece onde ele de fato fica sem
  // opção (test:melhorias); aqui a cor tem outras ao lado em todos os produtos.
  confere(B, "desativar opção usada: janela própria diz em quantos produtos ela some e lista os produtos (inclusive o de teste), sem alerta onde nada fica sem opção; Esc cancela e nada muda",
    textoDesativar.includes(NOME_P) && /some da loja em \d+ produtos?/.test(textoDesativar) && !/a personalização muda/.test(textoDesativar) &&
      um(`SELECT is_active FROM options WHERE id = '${COR}'`) === "t", textoDesativar.slice(0, 120))

  const botaoOnde = pa.getByRole("button", { name: `Onde ${NOME_COR} é usada` })
  await botaoOnde.click()
  await pa.getByTestId("onde-e-usada").waitFor()
  await pa.keyboard.press("Escape")
  await pa.getByTestId("onde-e-usada").waitFor({ state: "hidden" })
  await focoAssentado(pa, false)
  const voltouAoBotao = (await foco(pa)).rotulo === `Onde ${NOME_COR} é usada`
  confere(B, "\"Onde é usada\": Esc fecha e o foco volta ao botão que abriu", voltouAoBotao)

  // --- 6. Excluir produto (sem pedidos): confirmação com o nome ---------------
  // Onda 3: publicado não se exclui; o produto é arquivado antes (aqui, direto no banco).
  sql(`UPDATE products SET situacao = 'arquivado' WHERE id = '${V}'`)
  await pa.goto(`${APP}/admin/produtos?situacao=arquivado`)
  await linhaV.getByTitle("Excluir").click()
  await confirmacao(pa).waitFor()
  const textoExcluir = (await confirmacao(pa).innerText()).replace(/\s+/g, " ")
  await print(pa, "08-excluir-produto", { fullPage: false })
  const r = await c.confirmarAcao(pa, "Excluir produto")
  for (let i = 0; i < 40 && um(`SELECT count(*) FROM products WHERE id = '${V}'`) !== "0"; i++) await pa.waitForTimeout(250)
  confere(B, "excluir produto: janela própria com o nome e as consequências; confirmando, o produto sai",
    new RegExp(`Excluir definitivamente "${NOME_V}"\\?`).test(textoExcluir) && /pedidos não pode ser excluído/.test(textoExcluir) && r.ok &&
      um(`SELECT count(*) FROM products WHERE id = '${V}'`) === "0")

  // --- 7. Celular: sair do editor pela gaveta do menu ---------------------------
  await pc.goto(EDITOR)
  await pc.locator('section[aria-label="Campo Cores"]').getByRole("button", { name: "Editar" }).click()
  await pc.locator('section[aria-label="Campo Cores"]').getByLabel("Nome do campo (aparece na loja)").fill("Rascunho no celular")
  await pc.getByRole("button", { name: "Abrir menu" }).click()
  await pc.getByRole("link", { name: "Pedidos" }).last().click()
  await confirmacao(pc).waitFor()
  await print(pc, "09-sair-sem-salvar-celular")
  await confirmacao(pc).getByRole("button", { name: "Sair sem salvar" }).click()
  await pc.waitForURL(`${APP}/admin/pedidos`)
  await pc.waitForTimeout(400)
  // A gaveta é uma janela desde a etapa 5 (entrega 4): fechada, sai do documento.
  const gavetaFechada = (await pc.getByTestId("menu-do-painel").count()) === 0
  confere(B, "celular: sair do editor pela gaveta do menu pergunta; confirmando, troca de página e a gaveta fecha", gavetaFechada)
  await celular.close()

  confere(B, "nenhum diálogo nativo do navegador no painel (só o beforeunload da aba fechada, à parte)", nativos.length === 0, nativos.join(" | "))
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 4).join(" / ") : String(e))
  c.resumo()
} finally {
  for (const s of sessoes) await s.sair().catch(() => {})
  sql(`DELETE FROM products WHERE category_id = '${CAT}'; DELETE FROM categories WHERE id = '${CAT}';`)
  await c.browser.close()
}
process.exit(codigo)
