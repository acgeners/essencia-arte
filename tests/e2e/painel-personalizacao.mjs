#!/usr/bin/env node
// Bloco F, F3: o editor da personalização no painel, como a administração o usa,
// contra o app e o banco LOCAIS (docs/PROPOSTA-PERSONALIZACAO.md §7.1 e critérios 1 a 9).
//
// Num produto de teste (criado e apagado aqui), com a configuração inicial:
//   - validação no campo (nome vazio: mensagem e "Salvar" bloqueado);
//   - lista própria obrigatória, com uma opção que depende de uma cor; texto
//     condicionado a uma opção da lista; preços;
//   - mover para antes da dependência, remover o que outro usa e desmarcar uma cor
//     citada numa condição: recusados, com os nomes;
//   - pré-visualização com o motor da loja (campos aparecendo e preço);
//   - salvar: versão nova no banco e no histórico; a loja segue a configuração;
//   - biblioteca: tipo Material com estoque, usado numa opção de lista; "onde é
//     usada"; edição de nome, preço e cor; aviso ao desativar;
//   - gravações concorrentes (duas abas do editor; formulário do produto aberto
//     antes): a segunda é recusada e a primeira fica intacta;
//   - vínculos pela página de opções com o editor aberto, e por uma página de
//     opções desatualizada: nenhuma tela desfaz o que outra gravou (o banco aplica
//     a diferença, migration 20261223000000);
//   - gravação lenta: a edição fica travada e nada se perde depois; falha de
//     comunicação: a tela destrava, com o rascunho intacto;
//   - produto novo começa vazio (D3) e copia a personalização de outro, com ids
//     novos e as condições valendo; o piso de reversão pelos dados passa a F2b.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:personalizacao
// Capturas de tela (opcional): PRINTS=/pasta pnpm test:personalizacao
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"
const { sql, um, APP, confere, reais, semNbsp } = c
const B = "personalizacao"
const PRINTS = process.env.PRINTS ?? null
if (PRINTS) mkdirSync(PRINTS, { recursive: true })
const print = async (p, nome, opcoes = {}) => { if (PRINTS) await p.screenshot({ path: `${PRINTS}/${nome}.png`, fullPage: true, ...opcoes }) }

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const P = randomUUID()
const NOME_P = `Produto F3 ${RODADA}`
const NOME_Q = `Destino F3 ${RODADA}`
const NOME_MAT = `Fita F3 ${RODADA}`
const NOME_COR = `Cor F3 ${RODADA}`
const cores = sql(`SELECT id || '|' || name FROM options WHERE type = 'color' AND is_active ORDER BY name LIMIT 3`).split("\n").map((l) => l.split("|"))
const [COR1, NOME_COR1] = cores[0]
const versao = (id) => Number(um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${id}'`))
/** Espera um aviso (toast) com o texto dado, em qualquer posição da pilha; devolve o texto. */
async function esperaToast(p, padrao) {
  const t = p.locator("[data-sonner-toast]").filter({ hasText: padrao })
  return semNbsp((await t.first().innerText({ timeout: 8000 }).catch(() => "")).trim())
}

let codigo = 1
const sessoes = []
try {
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', 'Painel F3 ${RODADA}', 'painel-f3-${RODADA}');
       -- Publicado (com a imagem de exemplo), como antes da onda 3: o teste não é sobre a situação.
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${P}', '${CAT}', '${NOME_P}', 20, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');
       INSERT INTO product_options (product_id, option_id)
         SELECT '${P}', id FROM options WHERE is_active AND (type IN ('color', 'glitter', 'tassel_color') OR (type = 'extra' AND NOT is_tangible) OR type = 'shipping');`)

  const sessao = await c.admin({ viewport: { width: 1440, height: 1000 } })
  sessoes.push(sessao)
  const { pa } = sessao
  const dialogos = []
  let aceitar = true
  pa.on("dialog", async (d) => { dialogos.push(d.message()); if (aceitar) await d.accept(); else await d.dismiss() })

  // --- A. Lista de produtos → editor -----------------------------------------
  await pa.goto(`${APP}/admin/produtos`)
  await pa.getByRole("link", { name: `, de ${NOME_P}` }).last().click()
  await pa.waitForURL(new RegExp(`/admin/produtos/${P}/personalizacao`))
  await pa.getByRole("heading", { name: `Personalização: ${NOME_P}` }).waitFor()
  const cartoes = pa.getByTestId("campo-editor")
  const previa = pa.getByTestId("previa-personalizacao")
  const salvar = pa.getByRole("button", { name: "Salvar", exact: true })
  const situacao = pa.getByTestId("situacao-editor")
  confere(B, "lista de produtos → Personalização: os 5 campos da configuração inicial, a prévia com o preço do produto, nada a salvar",
    (await cartoes.count()) === 5 && (await previa.getByTestId("preco-previa").innerText()).includes("20,00") &&
      (await salvar.isDisabled()) && (await situacao.innerText()) === "Tudo salvo")
  await print(pa, "01-editor-inicial")

  const cartao = (rotulo) => pa.locator(`section[aria-label="Campo ${rotulo}"]`)
  // --- B. Validação no campo -------------------------------------------------
  await cartao("Nome personalizado").getByRole("button", { name: "Editar" }).click()
  const nomeCampo = cartao("Nome personalizado").getByLabel("Nome do campo (aparece na loja)")
  await nomeCampo.fill("")
  const vazio = pa.locator('section[aria-label="Campo sem nome"]')
  const msgVazio = await vazio.getByTestId("problema-editor").first().innerText().catch(() => "")
  const bloqueado = await salvar.isDisabled()
  const resumoProblemas = await pa.getByTestId("resumo-problemas").innerText().catch(() => "")
  await print(pa, "02-validacao")
  await vazio.getByLabel("Nome do campo (aparece na loja)").fill("Nome na peça")
  confere(B, "nome vazio: mensagem no campo, \"Salvar\" bloqueado e o aviso de quantos pontos corrigir; corrigido, libera",
    msgVazio.includes("Dê um nome ao campo") && bloqueado && /corrija/.test(resumoProblemas) && (await salvar.isEnabled()),
    msgVazio)

  // --- C. Lista própria obrigatória, com uma opção que depende de uma cor ----
  await pa.getByRole("button", { name: "Escolha numa lista própria" }).click()
  const lista = cartoes.last()
  await lista.getByLabel("Nome do campo (aparece na loja)").fill("Profissão")
  const lp = cartao("Profissão")
  await lp.getByLabel("Mínimo de escolhas").fill("1")
  await lp.getByLabel("Máximo de escolhas").fill("1")
  const opcoesLista = lp.getByTestId("opcao-da-lista")
  await opcoesLista.nth(0).getByLabel("Opção 1", { exact: true }).fill("Professora")
  await opcoesLista.nth(1).getByLabel("Opção 2", { exact: true }).fill("Enfermeira")
  await opcoesLista.nth(1).getByLabel("Preço").fill("1,50")
  await opcoesLista.nth(1).getByRole("button", { name: "+ Condição para esta opção" }).click()
  const condEnf = opcoesLista.nth(1).getByTestId("editor-condicao")
  await condEnf.getByRole("checkbox").first().check()
  await condEnf.getByLabel("Campo da condição").selectOption({ label: 'Quando "Cores"' })
  await condEnf.getByLabel("Como testar").selectOption("inclui")
  await condEnf.getByRole("checkbox", { name: NOME_COR1, exact: true }).check()

  // --- D. Texto condicionado a uma opção da lista ----------------------------
  await pa.getByRole("button", { name: "Texto", exact: true }).click()
  const texto = cartoes.last()
  await texto.getByLabel("Nome do campo (aparece na loja)").fill("Frase da professora")
  const fr = cartao("Frase da professora")
  await fr.getByLabel("Obrigatório").check()
  await fr.getByLabel("Limite de caracteres").fill("20")
  await fr.getByLabel("Preço quando preenchido").fill("3")
  const condFr = fr.getByTestId("editor-condicao")
  await condFr.getByRole("checkbox").first().check()
  await condFr.getByLabel("Campo da condição").selectOption({ label: 'Quando "Profissão"' })
  await condFr.getByLabel("Como testar").selectOption("inclui")
  await condFr.getByRole("checkbox", { name: "Professora", exact: true }).check()
  confere(B, "novos campos montados pela tela: lista obrigatória com opção condicionada a uma cor; texto obrigatório condicionado a \"Professora\"; nada a corrigir",
    (await cartoes.count()) === 7 && (await pa.getByTestId("resumo-problemas").count()) === 0 && (await salvar.isEnabled()))

  // --- E/F. Recusas com o nome do dependente ---------------------------------
  await fr.getByRole("button", { name: "Mover para cima" }).click()
  const recusaMover = await esperaToast(pa, "Não dá para mover")
  await lp.getByRole("button", { name: "Remover campo" }).click()
  const recusaRemover = await esperaToast(pa, "Não dá para remover")
  await cartao("Cores").getByRole("button", { name: "Editar" }).click()
  await cartao("Cores").getByTestId("opcoes-da-biblioteca").getByRole("checkbox", { name: new RegExp(`^${NOME_COR1}`) }).uncheck().catch(() => {})
  const recusaDesmarcar = await esperaToast(pa, "Não dá para desmarcar")
  const aindaMarcada = await cartao("Cores").getByTestId("opcoes-da-biblioteca").getByRole("checkbox", { name: new RegExp(`^${NOME_COR1}`) }).isChecked()
  confere(B, "recusas com o dependente: mover \"Frase\" para antes de \"Profissão\"; remover \"Profissão\"; desmarcar a cor citada numa condição",
    /depende de "Profissão"/.test(recusaMover) && /remover "Profissão".*"Frase da professora"/.test(recusaRemover) &&
      /desmarcar "/.test(recusaDesmarcar) && aindaMarcada && (await cartoes.nth(5).getAttribute("aria-label")) === "Campo Profissão",
    `${recusaMover} | ${recusaRemover} | ${recusaDesmarcar}`)

  // --- G. Pré-visualização com o motor da loja ------------------------------
  const pg = (r) => previa.getByRole("group", { name: r, exact: true })
  const semEnfermeira = (await pg("Profissão").getByRole("button", { name: /Enfermeira/ }).count()) === 0
  await pg("Cores").getByRole("button", { name: `Cor: ${NOME_COR1}`, exact: true }).click()
  const comEnfermeira = (await pg("Profissão").getByRole("button", { name: /Enfermeira/ }).count()) === 1
  const semFrase = (await previa.getByLabel("Frase da professora").count()) === 0
  await pg("Profissão").getByRole("button", { name: "Professora" }).click()
  await previa.getByLabel("Frase da professora").fill("Ao mestre")
  const precoPrevia = semNbsp(await previa.getByTestId("preco-previa").innerText())
  await print(pa, "03-editor-com-previa")
  confere(B, "prévia: \"Enfermeira\" só com a cor da condição; a frase só com \"Professora\"; preço base + frase (R$ 23,00)",
    semEnfermeira && comEnfermeira && semFrase && precoPrevia === reais(23), precoPrevia)

  // --- H. Salvar -------------------------------------------------------------
  const v0 = versao(P)
  const histAntes = Number(um(`SELECT count(*) FROM personalizacao_historico WHERE produto = '${P}'`))
  await salvar.click()
  await pa.getByTestId("situacao-editor").filter({ hasText: "Tudo salvo" }).waitFor()
  await cartoes.nth(6).waitFor()
  const doc = JSON.parse(um(`SELECT personalizacao::text FROM products WHERE id = '${P}'`))
  const refCond = um(`SELECT count(*) FROM personalizacao_referencias WHERE produto = '${P}' AND uso = 'condicao' AND opcao = '${COR1}'`)
  confere(B, "salvar: versão nova no banco e no histórico, com os 7 campos na ordem, o nome corrigido e a condição sobre a cor no índice",
    versao(P) === v0 + 1 && Number(um(`SELECT count(*) FROM personalizacao_historico WHERE produto = '${P}'`)) === histAntes + 1 &&
      doc.campos.map((x) => x.rotulo).join("|") === "Cores|Glitter|Cor do tassel|Nome na peça|Adicionais|Profissão|Frase da professora" && refCond === "1",
    `versão ${v0} → ${versao(P)}`)

  // --- I. A loja segue a configuração ---------------------------------------
  const loja = await c.aba(pa.context())
  await loja.goto(`${APP}/pedido/novo?product=${P}`)
  const lg = (r) => loja.getByRole("group", { name: r, exact: true })
  await lg("Profissão").waitFor()
  const continuar = loja.getByRole("button", { name: "Continuar" })
  // UI-16 (etapa 5, entrega 1): o "Continuar" fica habilitado; com pendência, não avança
  // e leva o foco ao campo. "Travada" = clicar e seguir no mesmo passo, com o foco na Profissão.
  const semPendencias = async () => (await loja.getByTestId("pendencias-da-peca").count()) === 0
  await lg("Cores").getByRole("button", { name: `Cor: ${NOME_COR1}`, exact: true }).click()
  await continuar.click()
  await loja.waitForFunction(() => !!document.activeElement?.closest("[data-campo]"), null, { timeout: 5000 }).catch(() => null)
  const travadaSemProfissao = (await lg("Profissão").evaluate((g) => g.closest("[data-campo]")?.contains(document.activeElement) ?? false)) &&
    (await loja.getByRole("heading", { name: "Personalização" }).isVisible())
  await lg("Profissão").getByRole("button", { name: "Professora" }).click()
  const pedeFrase = (await loja.getByLabel("Frase da professora").count()) === 1 && !(await semPendencias())
  await loja.getByLabel("Frase da professora").fill("Ao mestre")
  const precoLoja = semNbsp((await loja.getByTestId("preco-montagem").first().innerText()).trim())
  confere(B, "loja: \"Profissão\" obrigatória, \"Frase\" só com \"Professora\" e exigida; preço igual ao da prévia",
    travadaSemProfissao && pedeFrase && (await semPendencias()) && precoLoja === reais(23), precoLoja)
  await loja.close()

  // --- J. Biblioteca: Material com estoque, usado numa opção de lista --------
  await pa.goto(`${APP}/admin/opcoes`)
  await pa.getByRole("button", { name: "Nova Opção" }).click()
  await pa.getByLabel("Nome (Ex: Dourado, Tassel Rosa)").fill(NOME_MAT)
  await pa.getByLabel("Tipo").selectOption("material")
  await pa.getByLabel("Possui Estoque Físico? (Tangível)").check()
  await pa.getByRole("button", { name: "Criar Opção" }).click()
  await pa.getByRole("heading", { name: "Materiais" }).waitFor()
  const MAT = um(`SELECT id FROM options WHERE name = '${NOME_MAT}'`)
  sql(`UPDATE inventory SET quantity = 5 WHERE option_id = '${MAT}'`)
  await pa.goto(`${APP}/admin/produtos/${P}/personalizacao`)
  await cartao("Profissão").getByRole("button", { name: "Editar" }).click()
  await cartao("Profissão").getByRole("button", { name: "Adicionar opção" }).click()
  const nova = cartao("Profissão").getByTestId("opcao-da-lista").last()
  await nova.getByLabel("Opção 3", { exact: true }).fill("Com fita")
  await nova.getByLabel("Material (estoque)").selectOption({ label: `${NOME_MAT} (com estoque)` })
  await nova.getByLabel("Preço").fill("4")
  await print(pa, "04-lista-com-material")
  await salvar.click()
  await pa.getByTestId("situacao-editor").filter({ hasText: "Tudo salvo" }).waitFor()
  const refMat = um(`SELECT count(*) FROM personalizacao_referencias WHERE produto = '${P}' AND uso = 'material' AND opcao = '${MAT}'`)
  await pa.goto(`${APP}/admin/opcoes`)
  await pa.getByRole("button", { name: `Onde ${NOME_MAT} é usada` }).click()
  const ondeMat = await pa.getByTestId("onde-e-usada").innerText()
  await print(pa, "05-onde-e-usada", { fullPage: false })
  await pa.getByTestId("onde-e-usada").getByRole("button", { name: "Fechar" }).click()
  await pa.getByRole("button", { name: `Onde ${NOME_COR1} é usada` }).click()
  const ondeCor = await pa.getByTestId("onde-e-usada").innerText()
  await pa.getByTestId("onde-e-usada").getByRole("button", { name: "Fechar" }).click()
  confere(B, "Material: cadastrado com estoque, usado numa opção de lista (índice do banco); \"onde é usada\" mostra o material e a condição",
    refMat === "1" && ondeMat.includes(NOME_P) && /material de "Com fita" no campo "Profissão"/.test(ondeMat) &&
      /condição no campo "Profissão"/.test(ondeCor) && /opção do campo "Cores"/.test(ondeCor),
    `${ondeMat.replace(/\s+/g, " ").slice(0, 140)}`)

  // --- K. Edição de nome, preço e cor; aviso ao desativar --------------------
  await pa.getByRole("button", { name: "Nova Opção" }).click()
  await pa.getByLabel("Nome (Ex: Dourado, Tassel Rosa)").fill(NOME_COR)
  await pa.getByLabel("Tipo").selectOption("color")
  // F4a: a amostra é obrigatória (a loja não tira mais a cor do nome). Vazia, o
  // navegador não envia; sem a trava do navegador, o servidor recusa; nada é criado.
  await pa.getByRole("button", { name: "Criar Opção" }).click()
  const semAmostraNoNavegador = await pa.locator("#corHex").evaluate((el) => el.validity.valueMissing)
  await pa.locator("#corHex").evaluate((el) => { el.removeAttribute("required"); el.removeAttribute("pattern") })
  await pa.getByRole("button", { name: "Criar Opção" }).click()
  const recusaSemAmostra = await pa.locator("[data-sonner-toast]", { hasText: "Escolha a cor da amostra" }).first()
    .waitFor({ timeout: 8000 }).then(() => true, () => false)
  const criadasSemAmostra = um(`SELECT count(*) FROM options WHERE name = '${NOME_COR}'`)
  confere(B, "F4a: cor nova sem amostra não é criada (o navegador barra; sem a trava, o servidor recusa com mensagem clara)",
    semAmostraNoNavegador && recusaSemAmostra && criadasSemAmostra === "0",
    `navegador: ${semAmostraNoNavegador}; recusa do servidor: ${recusaSemAmostra}; criadas: ${criadasSemAmostra}`)
  await pa.locator("#corHex").fill("#123456")
  await pa.getByRole("button", { name: "Criar Opção" }).click()
  await pa.getByRole("button", { name: `Editar ${NOME_COR}` }).waitFor()
  const COR_T = um(`SELECT id FROM options WHERE name = '${NOME_COR}'`)
  const corCriada = um(`SELECT cor_hex FROM options WHERE id = '${COR_T}'`)
  await pa.getByRole("button", { name: `Editar ${NOME_COR}` }).click()
  await pa.getByLabel("Nome (Ex: Dourado, Tassel Rosa)").fill(`${NOME_COR} b`)
  await pa.getByLabel("Preço (Opcional)").fill("0,50")
  await pa.locator("#corHex").fill("#abcdef")
  const tipoTravado = await pa.getByLabel("Tipo").isDisabled()
  await print(pa, "06-editar-opcao", { fullPage: false })
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByRole("button", { name: `Editar ${NOME_COR} b` }).waitFor()
  const editada = um(`SELECT name || '|' || price || '|' || cor_hex || '|' || type FROM options WHERE id = '${COR_T}'`)
  // Onda 1a: a pergunta vem na janela própria; "Cancelar" não muda nada.
  await pa.locator("tr", { hasText: NOME_COR1 }).first().getByTitle("Desativar").click()
  const avisoDesativar = await c.responderConfirmacao(pa, "Cancelar").catch(() => "")
  confere(B, "opção: cor criada com a amostra; nome, preço e cor editados (tipo travado); desativar uma cor usada pergunta antes, listando onde (cancelado: nada muda)",
    corCriada === "#123456" && editada === `${NOME_COR} b|0.50|#ABCDEF|color` && tipoTravado &&
      avisoDesativar.includes(NOME_P) && avisoDesativar.includes("condição") && um(`SELECT is_active FROM options WHERE id = '${COR1}'`) === "t",
    `${editada}; aviso: ${avisoDesativar.split("\n")[0]}`)

  // --- M. Gravações concorrentes ---------------------------------------------
  const abaA = pa
  const abaB = await c.aba(pa.context())
  const abaC = await c.aba(pa.context())
  abaB.on("dialog", (d) => d.accept())
  await abaA.goto(`${APP}/admin/produtos/${P}/personalizacao`)
  await abaB.goto(`${APP}/admin/produtos/${P}/personalizacao`)
  await abaC.goto(`${APP}/admin/produtos`)
  await abaC.locator("tr", { hasText: NOME_P }).getByTitle("Editar").click()
  await abaC.getByRole("heading", { name: "Editar Produto" }).waitFor()
  const vAntes = versao(P)
  // A grava primeiro.
  await abaA.locator('section[aria-label="Campo Frase da professora"]').getByRole("button", { name: "Editar" }).click()
  await abaA.locator('section[aria-label="Campo Frase da professora"]').getByLabel("Limite de caracteres").fill("25")
  await abaA.getByRole("button", { name: "Salvar", exact: true }).click()
  await abaA.getByTestId("situacao-editor").filter({ hasText: "Tudo salvo" }).waitFor()
  await abaA.locator('section[aria-label="Campo Frase da professora"]').waitFor()
  // B (aberta antes) tenta gravar outra mudança.
  await abaB.locator('section[aria-label="Campo Frase da professora"]').getByRole("button", { name: "Editar" }).click()
  await abaB.locator('section[aria-label="Campo Frase da professora"]').getByLabel("Limite de caracteres").fill("30")
  await abaB.getByRole("button", { name: "Salvar", exact: true }).click()
  await abaB.getByTestId("conflito-editor").waitFor()
  const conflito = await abaB.getByTestId("conflito-editor").innerText()
  await print(abaB, "07-conflito")
  // C (formulário do produto aberto antes) tenta gravar o nome.
  await abaC.getByLabel("Nome do Produto").fill(`${NOME_P} renomeado`)
  await abaC.getByRole("button", { name: "Salvar", exact: true }).click()
  const recusaC = await esperaToast(abaC, "outra tela")
  const limite = um(`SELECT c->>'limite' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${P}' AND c->>'rotulo' = 'Frase da professora'`)
  confere(B, "concorrência: a 2ª aba do editor e o formulário do produto aberto antes são recusados (\"outra tela\"); a 1ª gravação fica intacta",
    /outra tela/.test(conflito) && (await abaB.getByRole("button", { name: "Recarregar a versão atual" }).count()) === 1 &&
      /outra tela/.test(recusaC) && limite === "25" && versao(P) === vAntes + 1 && um(`SELECT name FROM products WHERE id = '${P}'`) === NOME_P,
    `limite ${limite}; versão ${vAntes} → ${versao(P)}; C: ${recusaC}`)
  await abaB.close()
  await abaC.close()

  // --- O. Vínculos pela página de opções com o editor aberto ----------------
  const NOME_COR_B = `${NOME_COR} b`
  const S = c.PRODUTO
  const NOME_S = um(`SELECT name FROM products WHERE id = '${S}'`)
  const abaE = await c.aba(pa.context()) // página de opções aberta ANTES de tudo (vai ficar desatualizada)
  await abaE.goto(`${APP}/admin/opcoes`)
  await abaE.getByRole("button", { name: `Editar ${NOME_COR_B}` }).waitFor()
  await pa.goto(`${APP}/admin/produtos/${P}/personalizacao`) // editor aberto
  await cartoes.nth(6).waitFor()
  const abaD = await c.aba(pa.context())
  await abaD.goto(`${APP}/admin/opcoes`)
  const vincularNa = async (aba, produto) => {
    await aba.locator("tr", { hasText: NOME_COR_B }).getByRole("button", { name: /Nenhum produto|produtos/ }).click()
    await aba.locator("label", { hasText: produto }).getByRole("checkbox").check()
    await aba.getByRole("button", { name: "Salvar Vínculos" }).click()
    await esperaToast(aba, "Vínculos atualizados")
  }
  await vincularNa(abaD, NOME_P) // outra tela vincula a cor nova a P, com o editor aberto
  const vinculo = () => um(`SELECT count(*) FROM product_options WHERE product_id = '${P}' AND option_id = '${COR_T}'`)
  const vinculadoAntes = vinculo()
  await cartao("Frase da professora").getByRole("button", { name: "Editar" }).click()
  await cartao("Frase da professora").getByLabel("Limite de caracteres").fill("40")
  await salvar.click()
  await situacao.filter({ hasText: "Tudo salvo" }).waitFor()
  await cartao("Cores").getByRole("button", { name: "Editar" }).click()
  const marcadaNoEditor = await cartao("Cores").getByTestId("opcoes-da-biblioteca").getByRole("checkbox", { name: new RegExp(`^${NOME_COR_B}`) }).isChecked()
  // A página de opções desatualizada (aberta antes) marca outro produto na mesma cor.
  await vincularNa(abaE, NOME_S)
  confere(B, "vínculos: a página de opções vincula com o editor aberto, e salvar o editor não desfaz; o editor passa a mostrá-lo; uma página de opções desatualizada também não desfaz nada",
    vinculadoAntes === "1" && vinculo() === "1" && marcadaNoEditor &&
      um(`SELECT count(*) FROM product_options WHERE product_id = '${S}' AND option_id = '${COR_T}'`) === "1" &&
      um(`SELECT c->>'limite' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${P}' AND c->>'rotulo' = 'Frase da professora'`) === "40",
    `P×cor: ${vinculo()}; marcada no editor: ${marcadaNoEditor}`)
  await abaD.close()
  await abaE.close()

  // --- P. Gravação lenta: edição travada; nada se perde depois ---------------
  const acaoDoEditor = (req) => req.method() === "POST" && !!req.headers()["next-action"] && req.url().includes(`/admin/produtos/${P}/personalizacao`)
  await pa.route(`**/admin/produtos/${P}/personalizacao`, async (route) => {
    if (!acaoDoEditor(route.request())) return route.continue()
    const resposta = await route.fetch()
    await pa.waitForTimeout(2500)
    await route.fulfill({ response: resposta })
  })
  const limiteFrase = cartao("Frase da professora").getByLabel("Limite de caracteres")
  await limiteFrase.fill("41")
  await salvar.click()
  await situacao.filter({ hasText: "Salvando" }).waitFor()
  const area = pa.getByTestId("area-de-edicao")
  const travado = {
    area: (await area.getAttribute("disabled")) !== null && (await area.getAttribute("aria-busy")) === "true",
    campo: await limiteFrase.isDisabled(),
    adicionar: await pa.getByRole("button", { name: "Texto", exact: true }).isDisabled(),
    remover: await cartao("Profissão").getByRole("button", { name: "Remover campo" }).isDisabled(),
    mover: await cartao("Frase da professora").getByRole("button", { name: "Mover para cima" }).isDisabled(),
    copiar: await pa.getByRole("button", { name: "Copiar de outro produto" }).isDisabled(),
    descartar: await pa.getByRole("button", { name: "Descartar" }).isDisabled(),
  }
  await print(pa, "10-salvando-travado", { fullPage: false })
  await situacao.filter({ hasText: "Tudo salvo" }).waitFor()
  await pa.unroute(`**/admin/produtos/${P}/personalizacao`)
  // Depois de salvar, segue editando: nada é apagado por uma remontagem.
  await limiteFrase.fill("42")
  await pa.waitForTimeout(1500)
  confere(B, "gravação lenta: campos, inclusão, remoção, ordem, cópia e descarte travados até terminar; depois, a edição continua sem perder nada",
    Object.values(travado).every(Boolean) && (await limiteFrase.inputValue()) === "42" && (await situacao.innerText()) === "Alterações não salvas" &&
      um(`SELECT c->>'limite' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${P}' AND c->>'rotulo' = 'Frase da professora'`) === "41",
    JSON.stringify(travado))

  // --- Q. Falha de comunicação: a tela destrava, o rascunho fica -----------
  const vFalha = versao(P)
  await pa.route(`**/admin/produtos/${P}/personalizacao`, (route) => (acaoDoEditor(route.request()) ? route.abort("failed") : route.continue()))
  await salvar.click()
  const falha = await pa.getByTestId("conflito-editor").innerText({ timeout: 15000 }).catch(() => "")
  const destravado = !(await limiteFrase.isDisabled()) && (await limiteFrase.inputValue()) === "42"
  await print(pa, "11-falha-de-comunicacao", { fullPage: false })
  await pa.unroute(`**/admin/produtos/${P}/personalizacao`)
  await salvar.click()
  await situacao.filter({ hasText: "Tudo salvo" }).waitFor()
  confere(B, "falha de comunicação: aviso de conferir, a tela destrava com o rascunho intacto, nada gravado; tentar de novo grava",
    /Falha de comunicação/.test(falha) && destravado && versao(P) === vFalha + 1 &&
      um(`SELECT c->>'limite' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${P}' AND c->>'rotulo' = 'Frase da professora'`) === "42",
    falha.split("\n")[0])

  // --- N. Produto novo vazio (D3) e cópia ------------------------------------
  await pa.goto(`${APP}/admin/produtos`)
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  await pa.getByLabel("Nome do Produto").fill(NOME_Q)
  await pa.getByLabel("Preço Base (R$)").fill("30")
  // Na janela do formulário: a lista também tem o filtro "Filtrar por categoria" (etapa 5, entrega 4).
  await pa.getByRole("dialog", { name: "Novo Produto" }).getByLabel("Categoria").selectOption({ label: `Painel F3 ${RODADA}` })
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.waitForURL(/\/admin\/produtos\/[0-9a-f-]{36}\/personalizacao/)
  const Q = pa.url().match(/produtos\/([0-9a-f-]{36})\//)[1]
  await pa.getByTestId("sem-campos").waitFor()
  const vazioNoBanco = um(`SELECT personalizacao::text FROM products WHERE id = '${Q}'`)
  await print(pa, "08-produto-novo-vazio")
  await pa.getByRole("button", { name: "Copiar de outro produto" }).click()
  await pa.getByLabel("Produto", { exact: true }).selectOption({ label: `${NOME_P} (7 campos)` })
  await print(pa, "09-copiar", { fullPage: false })
  await pa.getByRole("dialog", { name: "Copiar de outro produto" }).getByRole("button", { name: "Copiar" }).click()
  await cartoes.nth(6).waitFor()
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByTestId("situacao-editor").filter({ hasText: "Tudo salvo" }).waitFor()
  const idsP = sql(`SELECT c->>'id' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${P}'`).split("\n")
  const docQ = JSON.parse(um(`SELECT personalizacao::text FROM products WHERE id = '${Q}'`))
  const frQ = docQ.campos.find((x) => x.rotulo === "Frase da professora")
  const profQ = docQ.campos.find((x) => x.rotulo === "Profissão")
  const condOk = frQ?.condicao?.campo === profQ?.id && profQ.origem.lista.some((e) => e.rotulo === "Professora" && frQ.condicao.escolhas.includes(e.id))
  const corQ = um(`SELECT count(*) FROM product_options WHERE product_id = '${Q}' AND option_id = '${COR1}'`)
  // Onda 3: o produto novo nasce rascunho (fora da loja). Para a loja, ganha a imagem
  // de exemplo e é publicado (o fluxo pela lista está em test:situacao).
  sql(`UPDATE products SET images = ARRAY['${IMAGEM_DE_EXEMPLO}'] WHERE id = '${Q}'; UPDATE products SET situacao = 'publicado' WHERE id = '${Q}';`)
  // Desde a onda 3 (20261226000000), o piso final é o da estrutura (O3); o dos dados segue à parte.
  const piso = um("SELECT (public.piso_de_reversao()->>'piso_pelos_dados') || '|' || (public.piso_de_reversao()->>'piso')")
  confere(B, "produto novo começa vazio (D3) e copia de outro: 7 campos com ids novos, condição remapeada, cor da condição vinculada; piso F2b pelos dados (O3 pela estrutura)",
    vazioNoBanco === '{"campos": [], "versao": 1, "formato": 1}' && docQ.campos.length === 7 && !docQ.campos.some((x) => idsP.includes(x.id)) &&
      condOk && corQ === "1" && piso === "F2b|O3",
    `piso ${piso}`)
  const lojaQ = await c.aba(pa.context())
  await lojaQ.goto(`${APP}/pedido/novo?product=${Q}`)
  await lojaQ.getByRole("group", { name: "Profissão", exact: true }).waitFor()
  confere(B, "loja: o produto copiado mostra os campos copiados", true)
  await lojaQ.close()

  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 4).join(" / ") : String(e))
  c.resumo()
} finally {
  for (const s of sessoes) await s.sair().catch(() => {})
  // Produtos de teste primeiro (levam a configuração, o índice e o histórico), depois as opções.
  sql(`DELETE FROM products WHERE category_id = '${CAT}'; DELETE FROM categories WHERE id = '${CAT}';
       DELETE FROM options WHERE name IN ('${NOME_MAT}', '${NOME_COR}', '${NOME_COR} b');
       UPDATE options SET is_active = true WHERE id = '${COR1}';`)
  await c.browser.close()
}
process.exit(codigo)
