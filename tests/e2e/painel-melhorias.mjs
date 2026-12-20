#!/usr/bin/env node
// Onda 1b (melhorias do painel): prévia da personalização, campos obrigatórios do
// produto, nota da entrega e "Onde é usada". Contra o app e o banco LOCAIS.
//
// Num produto de teste (criado e apagado aqui):
//   - prévia no computador (1366×768): não passa da altura da janela; corpo com
//     rolagem própria; o preço da peça sempre visível, inclusive com a página
//     rolada; "Recolher"/"Expandir" pelo teclado, guardado no navegador;
//   - prévia no celular (390 px): barra fixa com o preço; "Ver prévia" abre a
//     gaveta; o preço da barra segue o que se escolhe nela;
//   - formulário do produto: marca de obrigatório, mensagem em cada campo com a
//     mesma regra do servidor (nome só com espaços, prazo máximo menor que o
//     mínimo, sem categoria), foco no primeiro erro; a entrega virou nota e os
//     vínculos de entrega gravados ficam como estão;
//   - "Onde é usada": cabeçalho da opção, contagem, grupos por categoria, uso
//     protegido; desativar uma cor que é a única do campo obrigatório avisa
//     exatamente onde a peça deixa de poder ser concluída.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:melhorias
// Capturas de tela (opcional): PRINTS=/pasta pnpm test:melhorias
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"

const { sql, um, APP, confere, reais, semNbsp } = c
const B = "melhorias"
const PRINTS = process.env.PRINTS ?? null
if (PRINTS) mkdirSync(PRINTS, { recursive: true })
const print = async (p, nome, opcoes = {}) => { if (PRINTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${PRINTS}/${nome}.png`, ...opcoes }) } }

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const P = randomUUID()
const NOME_P = `Melhorias ${RODADA}`
const NOME_CAT = `Categoria M ${RODADA}`
const EDITOR = `${APP}/admin/produtos/${P}/personalizacao`
// Uma cor só no produto (o campo "Cores" é obrigatório na configuração inicial).
const [COR, NOME_COR] = sql(`SELECT id || '|' || name FROM options WHERE type = 'color' AND is_active ORDER BY name LIMIT 1`).split("|")
const ENVIOS = sql(`SELECT id FROM options WHERE type = 'shipping' AND is_active ORDER BY name LIMIT 2`).split("\n").filter(Boolean)
const caixa = (p, sel) => p.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), h: innerHeight } })

let codigo = 1
const sessoes = []
try {
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', '${NOME_CAT}', 'categoria-m-${RODADA}');
       -- Publicado (com a imagem de exemplo), como antes da onda 3: o teste não é sobre a situação.
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${P}', '${CAT}', '${NOME_P}', 20, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');
       INSERT INTO product_options (product_id, option_id)
         SELECT '${P}', id FROM options WHERE id IN ('${COR}', ${ENVIOS.map((e) => `'${e}'`).join(", ")})
            OR (is_active AND type IN ('glitter', 'tassel_color'));`)

  const sessao = await c.admin({ viewport: { width: 1366, height: 768 } })
  sessoes.push(sessao)
  const { pa } = sessao
  pa.on("dialog", (d) => d.accept()) // só o beforeunload de uma saída com alterações (nenhum previsto)

  // --- 1. Prévia no computador (item 2) --------------------------------------
  await pa.goto(EDITOR)
  await pa.evaluate(() => localStorage.removeItem("essencia-arte:previa-recolhida"))
  await pa.reload()
  const previa = pa.getByTestId("previa-personalizacao")
  await previa.waitFor()
  for (const b of await pa.getByTestId("campo-editor").all()) await b.getByRole("button", { name: "Editar" }).click()
  const corpo = pa.getByTestId("corpo-previa")
  const caixaPrevia = await caixa(pa, '[data-testid="previa-personalizacao"]')
  const rolagemPropria = await corpo.evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === "auto")
  // Rola a página: a prévia acompanha, e o preço continua na tela.
  await pa.mouse.move(400, 500)
  await pa.mouse.wheel(0, 1600)
  await pa.waitForTimeout(500)
  const rolou = await pa.evaluate(() => window.scrollY > 0 || document.querySelector("main").scrollTop > 0)
  const precoRolado = await caixa(pa, '[data-testid="rodape-previa"]')
  const previaRolada = await caixa(pa, '[data-testid="previa-personalizacao"]')
  await print(pa, "01-previa-computador-rolada")
  // O corpo rola sozinho, sem mexer na página.
  const paginaAntes = await pa.evaluate(() => window.scrollY + document.querySelector("main").scrollTop)
  await corpo.evaluate((el) => { el.scrollTop = el.scrollHeight })
  const paginaDepois = await pa.evaluate(() => window.scrollY + document.querySelector("main").scrollTop)
  confere(B, "prévia (computador): não passa da altura da janela; corpo com rolagem própria; com a página rolada, a prévia acompanha e o preço da peça continua visível",
    caixaPrevia.bottom <= caixaPrevia.h && rolagemPropria && rolou && precoRolado.top >= 0 && precoRolado.bottom <= precoRolado.h &&
      previaRolada.top >= 0 && paginaAntes === paginaDepois,
    `prévia ${caixaPrevia.top}→${caixaPrevia.bottom} de ${caixaPrevia.h}; rolada ${previaRolada.top}→${previaRolada.bottom}; preço ${precoRolado.top}→${precoRolado.bottom}`)

  // O preço do rodapé segue a prévia: o "Nome personalizado" da configuração inicial cobra R$ 2.
  await corpo.getByLabel("Nome personalizado").fill("Ana")
  const precoComExtra = semNbsp(await pa.getByTestId("preco-previa").innerText()) === reais(22)
  await corpo.getByLabel("Nome personalizado").fill("")

  // Recolher pelo teclado: fica só o preço; a coluna estreita; guardado ao recarregar.
  const alternar = pa.getByTestId("alternar-previa")
  await alternar.focus()
  await pa.keyboard.press("Enter")
  await pa.waitForTimeout(200)
  const recolhida = (await previa.getAttribute("data-recolhida")) === "1" && (await corpo.count()) === 0 &&
    (await alternar.getAttribute("aria-expanded")) === "false" && (await pa.getByTestId("preco-previa").isVisible())
  const larguraRecolhida = (await caixa(pa, '[data-testid="previa-personalizacao"]')).width
  await print(pa, "02-previa-recolhida", { fullPage: false })
  await pa.reload()
  await previa.waitFor()
  // O servidor não lê o navegador: a prévia chega aberta e recolhe ao hidratar (um instante).
  const continuaRecolhida = await pa.waitForFunction(() => document.querySelector('[data-testid="previa-personalizacao"]')?.getAttribute("data-recolhida") === "1", null, { timeout: 8000 })
    .then(() => true, () => false)
  await pa.getByTestId("alternar-previa").click()
  const expandida = (await previa.getAttribute("data-recolhida")) === null && (await corpo.count()) === 1
  confere(B, "prévia: \"Recolher\" pelo teclado deixa só o preço, numa coluna estreita; a escolha fica guardada ao recarregar; \"Expandir\" volta; o preço segue o que se escolhe",
    recolhida && larguraRecolhida < 260 && continuaRecolhida && expandida && precoComExtra,
    `largura recolhida ${larguraRecolhida}px; recolhida ${recolhida}; continua ao recarregar ${continuaRecolhida}; expandida ${expandida}; preço com o nome ${precoComExtra}`)

  // --- 2. Prévia no celular (item 2) -----------------------------------------
  const celular = await c.contexto({ ...c.devices["iPhone 13"], defaultBrowserType: undefined })
  await celular.addCookies(await pa.context().cookies())
  const pc = await c.aba(celular)
  await pc.goto(EDITOR)
  const barra = pc.getByTestId("barra-previa")
  await barra.waitFor()
  const semLateral = (await pc.getByTestId("previa-personalizacao").count()) === 0
  const caixaBarra = await caixa(pc, '[data-testid="barra-previa"]')
  const precoBarra = semNbsp(await pc.getByTestId("preco-barra-previa").innerText())
  await print(pc, "03-previa-celular-barra")
  await barra.getByRole("button", { name: "Ver prévia" }).click()
  const gaveta = pc.getByRole("dialog", { name: "Prévia na loja" })
  await gaveta.waitFor()
  await gaveta.getByLabel("Nome personalizado").fill("Ana")
  const precoGaveta = semNbsp(await gaveta.getByTestId("preco-previa").innerText())
  await print(pc, "04-previa-celular-gaveta")
  await pc.keyboard.press("Escape")
  await gaveta.waitFor({ state: "hidden" })
  const precoNaBarraDepois = semNbsp(await pc.getByTestId("preco-barra-previa").innerText())
  confere(B, "prévia (celular): sem a coluna lateral; barra fixa no pé com o preço; \"Ver prévia\" abre a gaveta; Esc fecha; a barra mostra o preço do que se escolheu na gaveta",
    semLateral && caixaBarra.bottom === caixaBarra.h && precoBarra === reais(20) && precoGaveta === reais(22) && precoNaBarraDepois === reais(22),
    `barra ${precoBarra} → ${precoNaBarraDepois}; gaveta ${precoGaveta}`)
  await celular.close()

  // --- 3. Formulário do produto: obrigatórios e nota da entrega (item 4) ------
  await pa.goto(`${APP}/admin/produtos`)
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  const janela = pa.getByRole("dialog", { name: "Novo Produto" })
  await janela.waitFor()
  const legenda = await janela.getByTestId("legenda-obrigatorios").innerText()
  const semCaixasDeEntrega = (await janela.getByText("Selecionar todos").count()) === 0 && (await janela.getByTestId("nota-entrega").isVisible())
  await janela.getByLabel("Nome do Produto").fill("   ")
  await janela.getByLabel("Mínimo (dias úteis)").fill("6")
  await janela.getByLabel("Máximo (dias úteis)").fill("5")
  await janela.getByRole("button", { name: "Salvar", exact: true }).click()
  await janela.getByTestId("erro-campo-produto").first().waitFor()
  const mensagens = await janela.getByTestId("erro-campo-produto").allInnerTexts()
  const focoNoNome = await pa.evaluate(() => document.activeElement?.id === "name")
  const invalido = await janela.getByLabel("Nome do Produto").getAttribute("aria-invalid")
  await print(pa, "05-formulario-obrigatorios", { fullPage: false })
  const nadaCriado = um(`SELECT count(*) FROM products WHERE category_id = '${CAT}'`) === "1"
  // Corrigido o nome, a mensagem dele some ao digitar.
  await janela.getByLabel("Nome do Produto").fill("Rascunho M")
  const nomeLimpo = !(await janela.getByTestId("erro-campo-produto").allInnerTexts()).some((t) => /nome/.test(t))
  confere(B, "formulário: legenda e marca de obrigatório; nome só com espaços, prazo máximo menor que o mínimo, preço e categoria vazios recusados na tela, com a mensagem no campo e o foco no primeiro; nada gravado; sem caixas de entrega, com a nota",
    /Obrigatório/.test(legenda) && semCaixasDeEntrega && focoNoNome && invalido === "true" && nadaCriado && nomeLimpo &&
      mensagens.some((t) => /Dê um nome/.test(t)) && mensagens.some((t) => /preço/i.test(t)) && mensagens.some((t) => /Prazo máximo/.test(t)) && mensagens.some((t) => /categoria/.test(t)),
    mensagens.join(" | "))
  await pa.keyboard.press("Escape")
  await c.responderConfirmacao(pa, "Fechar sem salvar")

  // Editar o produto de teste não mexe nos vínculos de entrega gravados.
  const envioAntes = um(`SELECT count(*) FROM product_options po JOIN options o ON o.id = po.option_id WHERE po.product_id = '${P}' AND o.type = 'shipping'`)
  await pa.locator("tr", { hasText: NOME_P }).getByTitle("Editar").click()
  const edicao = pa.getByRole("dialog", { name: "Editar Produto" })
  await edicao.getByLabel("Nome do Produto").fill(`${NOME_P} editado`)
  await print(pa, "06-formulario-nota-entrega", { fullPage: false })
  await edicao.getByRole("button", { name: "Salvar", exact: true }).click()
  await edicao.waitFor({ state: "hidden" })
  const envioDepois = um(`SELECT count(*) FROM product_options po JOIN options o ON o.id = po.option_id WHERE po.product_id = '${P}' AND o.type = 'shipping'`)
  confere(B, "editar o produto: o nome muda; os vínculos de entrega gravados ficam como estavam (dados preservados)",
    um(`SELECT name FROM products WHERE id = '${P}'`) === `${NOME_P} editado` && envioAntes === String(ENVIOS.length) && envioDepois === envioAntes,
    `entrega: ${envioAntes} → ${envioDepois}`)
  sql(`UPDATE products SET name = '${NOME_P}' WHERE id = '${P}'`)

  // --- 4. "Onde é usada" e desativar (item 8) --------------------------------
  // Uma condição sobre a cor no produto de teste (protege o vínculo).
  const cfg = JSON.parse(um(`SELECT personalizacao::text FROM products WHERE id = '${P}'`))
  const cores = cfg.campos.find((x) => x.origem?.biblioteca === "color")
  const nome = cfg.campos.find((x) => x.tipo === "texto")
  nome.condicao = { campo: cores.id, operador: "inclui", escolhas: [COR] }
  cfg.versao += 1
  sql(`UPDATE products SET personalizacao = '${JSON.stringify(cfg).replace(/'/g, "''")}'::jsonb WHERE id = '${P}'`)

  await pa.goto(`${APP}/admin/opcoes`)
  await pa.getByRole("button", { name: `Onde ${NOME_COR} é usada` }).click()
  const onde = pa.getByTestId("onde-e-usada")
  await onde.waitFor()
  const cabecalho = await onde.getByTestId("cabecalho-da-opcao").innerText()
  const contagem = await onde.getByTestId("contagem-de-usos").innerText()
  const grupo = onde.getByRole("region", { name: `Categoria ${NOME_CAT}` })
  const textoGrupo = (await grupo.innerText()).replace(/\s+/g, " ")
  const protegida = (await grupo.getByText(/Protegida: usada numa condição/).count()) === 1
  const link = await grupo.getByRole("link", { name: NOME_P }).getAttribute("href")
  await print(pa, "07-onde-e-usada", { fullPage: false })
  await pa.keyboard.press("Escape")
  confere(B, "\"Onde é usada\": cabeçalho com tipo e situação, contagem de produtos, grupo por categoria com o uso do campo e a condição protegida, link para a personalização",
    /ativa/.test(cabecalho) && /Usada em \d+ produtos?/.test(contagem) && /em campos/.test(contagem) &&
      textoGrupo.includes(NOME_P) && /opção do campo "Cores"/.test(textoGrupo) && /condição no campo/.test(textoGrupo) && protegida &&
      link === `/admin/produtos/${P}/personalizacao`,
    `${cabecalho.replace(/\s+/g, " ")} | ${contagem.replace(/\s+/g, " ")}`)

  await pa.locator("tr", { hasText: NOME_COR }).first().getByTitle("Desativar").click()
  const conf = pa.getByTestId("confirmacao")
  await conf.waitFor()
  const alerta = await conf.getByTestId("alerta-desativar").innerText().catch(() => "")
  const avisos = await conf.getByTestId("avisos-desativar").allInnerTexts()
  const primeiraCategoria = await conf.getByTestId("resumo-de-usos").locator("section").first().getAttribute("aria-label")
  await print(pa, "08-desativar-com-alerta", { fullPage: false })
  await conf.getByRole("button", { name: "Cancelar" }).click()
  await conf.waitFor({ state: "hidden" })
  const avisoDoTeste = avisos.join(" ").replace(/\s+/g, " ")
  confere(B, "desativar a única cor de um campo obrigatório: a confirmação diz em quantos produtos a personalização muda e, primeiro, o produto afetado: o campo \"Cores\" fica sem opção e a condição deixa de se cumprir; cancelado, nada muda",
    /a personalização muda/.test(alerta) && /Campo "Cores": Nenhuma opção ativa marcada: o campo é obrigatório/.test(avisoDoTeste) &&
      /A condição cita uma opção desativada/.test(avisoDoTeste) && primeiraCategoria === `Categoria ${NOME_CAT}` &&
      um(`SELECT is_active FROM options WHERE id = '${COR}'`) === "t",
    alerta.replace(/\s+/g, " "))

  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 4).join(" / ") : String(e))
  c.resumo()
} finally {
  for (const s of sessoes) await s.sair().catch(() => {})
  sql(`DELETE FROM products WHERE category_id = '${CAT}'; DELETE FROM categories WHERE id = '${CAT}';
       UPDATE options SET is_active = true WHERE id = '${COR}';`)
  await c.browser.close()
}
process.exit(codigo)
