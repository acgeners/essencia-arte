#!/usr/bin/env node
// Montagem de uma peça pelos passos, como um cliente (HIG-25), contra o app e o
// banco LOCAIS. Desde o bloco F, os campos vêm da configuração de cada produto
// (docs/PROPOSTA-PERSONALIZACAO.md §7.2):
//   A. produto com a configuração inicial (igual ao comportamento de antes): cores
//      de 1 a 2 na ordem escolhida (D1), cor física sem estoque esgotada (COE-35),
//      glitter opcional com "sem glitter", cor do tassel só com glitter (e retirada
//      com aviso se o glitter sai), nome no limite de 15 caracteres com a taxa,
//      adicional esgotado desabilitado, preço a cada passo, resumo e sacola;
//   B. produto de teste com campos novos (lista obrigatória, texto condicionado,
//      escolha paga): a loja segue a configuração, sem código; depois, campo
//      obrigatório sem opções (lista toda inativa, biblioteca sem vínculo): aparece,
//      avisa e não avança.
// Funciona nos dois modos (comum e demonstração): a montagem é a mesma.
//
// Muda o catálogo local por instantes (um adicional zerado, uma cor física sem
// estoque, um produto de teste) e devolve tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:montagem
import { randomUUID } from "node:crypto"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"
const { sql, um, APP, confere, reais, semNbsp } = c
const B = "montagem"
const TAXA_NOME = 2 // preço do campo "Nome personalizado" da configuração inicial

const vinculada = (tipo, extra = "") => `SELECT o.id FROM options o JOIN product_options po ON po.option_id = o.id AND po.product_id = '${c.PRODUTO}'
  WHERE o.type = '${tipo}' AND o.is_active ${extra} ORDER BY o.name`
const nome = (id) => um(`SELECT name FROM options WHERE id = '${id}'`)
const CATEGORIA = um(`SELECT c.name FROM categories c JOIN products p ON p.category_id = c.id WHERE p.id = '${c.PRODUTO}'`)
const COR = c.COR
const COR2 = um(`${vinculada("color", `AND o.id <> '${COR}'`)} LIMIT 1`)
const COR3 = um(`${vinculada("color", `AND o.id NOT IN ('${COR}', '${COR2}')`)} LIMIT 1`)
// COE-35: uma cor física sem linha de estoque. Desde o bloco F o "físico" de uma
// opção não muda depois de criada (EA011): a cor é criada só para o teste e apagada no fim.
const COR_FISICA = um(`WITH o AS (INSERT INTO options (type, name, price, is_tangible, cor_hex) VALUES ('color', 'Cor física (teste)', 0, true, '#336699') RETURNING id),
  v AS (INSERT INTO product_options (product_id, option_id) SELECT '${c.PRODUTO}', id FROM o) SELECT id FROM o`)
const GLITTER = um(`${vinculada("glitter")} LIMIT 1`)
const TASSEL = um(`${vinculada("tassel_color")} LIMIT 1`)
const EXTRA = c.EXTRA
const EXTRA_ZERADO = um(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id JOIN product_options po ON po.option_id = o.id AND po.product_id = '${c.PRODUTO}'
  WHERE o.type = 'extra' AND o.is_tangible AND o.is_active AND o.id <> '${EXTRA}' ORDER BY o.name LIMIT 1`)
const estoqueZerado = um(`SELECT quantity FROM inventory WHERE option_id = '${EXTRA_ZERADO}'`)
const campoId = (legado) => um(`SELECT c->>'id' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${c.PRODUTO}' AND c->>'legado' = '${legado}'`)

// B: produto de teste com uma configuração nova.
const RODADA = randomUUID().slice(0, 6)
const CAT_B = randomUUID()
const PROD_B = randomUUID()
const [F_PROF, F_FRASE, F_ACAB, E_PROF1, E_PROF2, E_ACAB, F_COR_B] = Array.from({ length: 7 }, () => randomUUID())

let codigo = 1
try {
  if (!COR2 || !COR3 || !COR_FISICA || !GLITTER || !TASSEL || !EXTRA_ZERADO) throw new Error("catálogo local sem as opções necessárias")
  sql(`UPDATE inventory SET quantity = 0 WHERE option_id = '${EXTRA_ZERADO}';`)

  const ctx = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const p = await c.aba(ctx)
  await p.goto(`${APP}/pedido/novo`)
  const modo = await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))
  const continuar = p.getByRole("button", { name: "Continuar" })
  const preco = async () => semNbsp((await p.getByTestId("preco-montagem").first().innerText().catch(() => "")).trim())
  const grupo = (rotulo) => p.getByRole("group", { name: rotulo, exact: true })
  // UI-16 (entrega 1 do acabamento): o "Continuar" fica habilitado; com pendência, não
  // avança e leva o foco ao campo pendente. "Travado" = clicar e continuar no mesmo passo.
  const semPendencias = async () => (await p.getByTestId("pendencias-da-peca").count()) === 0
  const naoAvanca = async (rotuloDoCampo) => {
    await continuar.click()
    await p.waitForFunction(() => !!document.activeElement?.closest("[data-campo]"), null, { timeout: 5000 }).catch(() => null)
    const noCampo = await grupo(rotuloDoCampo).evaluate((g) => g.closest("[data-campo]")?.contains(document.activeElement) ?? false).catch(() => false)
    return noCampo && (await p.getByRole("heading", { name: "Personalização" }).isVisible())
  }

  // Passos 1 e 2: categoria e produto.
  await p.getByRole("button").filter({ hasText: CATEGORIA }).first().click()
  await continuar.click()
  await p.getByRole("button").filter({ hasText: c.NOME_PRODUTO }).first().click()
  await continuar.click()

  // Passo 3: personalização (configuração inicial).
  await grupo("Cores").waitFor()
  const semCor = (await p.getByTestId("pendencias-da-peca").innerText()).includes("Escolha Cores") && (await naoAvanca("Cores"))
  await grupo("Cores").getByRole("button", { name: `Cor: ${nome(COR)}`, exact: true }).click()
  const comCor = await semPendencias()
  const precoBase = await preco()
  confere(B, "personalização: sem cor não avança (diz o que falta e leva o foco ao campo); com uma cor, nada falta, e o painel mostra o preço base",
    semCor && comCor && precoBase === reais(c.PRECO), `preço: ${precoBase} (esperado ${reais(c.PRECO)})`)

  const esgotada = grupo("Cores").getByRole("button", { name: `Cor: ${nome(COR_FISICA)} (sem estoque)`, exact: true })
  confere(B, "COE-35: cor física sem estoque aparece esgotada e não se escolhe",
    (await esgotada.count()) === 1 && (await esgotada.isDisabled()), nome(COR_FISICA))

  await grupo("Cores").getByRole("button", { name: `Cor: ${nome(COR2)}`, exact: true }).click()
  await grupo("Cores").getByRole("button", { name: `Cor: ${nome(COR3)}`, exact: true }).click() // acima do máximo: ignorada
  const coresTexto = await grupo("Cores").innerText()
  const terceira = await grupo("Cores").getByRole("button", { name: `Cor: ${nome(COR3)}`, exact: true }).getAttribute("aria-pressed")
  confere(B, "D1: duas cores na ordem escolhida (1ª e 2ª); a 3ª não entra (máximo 2)",
    coresTexto.includes("1ª") && coresTexto.includes("2ª") && terceira === "false")

  const tasselAntes = await grupo("Cor do tassel").count()
  await grupo("Glitter").getByRole("button", { name: nome(GLITTER) }).click()
  await grupo("Cor do tassel").waitFor()
  await grupo("Cor do tassel").getByRole("button", { name: `Cor: ${nome(TASSEL)}`, exact: true }).click()
  confere(B, "C1: glitter é escolha opcional; a cor do tassel só aparece com um glitter escolhido",
    tasselAntes === 0 && (await grupo("Cor do tassel").count()) === 1)

  await grupo("Glitter").getByRole("button", { name: "Sem glitter" }).click()
  const aviso = await p.getByTestId("aviso-retirada").innerText().catch(() => "")
  const tasselDepois = await grupo("Cor do tassel").count()
  confere(B, "tirar o glitter retira a cor do tassel, com aviso", tasselDepois === 0 && aviso.includes("Cor do tassel"), aviso)
  await grupo("Glitter").getByRole("button", { name: nome(GLITTER) }).click()

  const campoNome = p.getByLabel("Nome personalizado")
  await campoNome.pressSequentially("Maria Eduarda Sil") // 17 caracteres
  const nomeDigitado = await campoNome.inputValue()
  confere(B, "nome personalizado: para no limite de 15 caracteres e soma a taxa ao preço",
    nomeDigitado.length === 15 && (await preco()) === reais(c.PRECO + TAXA_NOME), `"${nomeDigitado}" (${nomeDigitado.length}); preço ${await preco()}`)

  const zerado = grupo("Adicionais").getByRole("button").filter({ hasText: nome(EXTRA_ZERADO) })
  const zeradoOk = (await zerado.count()) === 1 && (await zerado.first().isDisabled())
  await grupo("Adicionais").getByRole("button").filter({ hasText: nome(EXTRA) }).first().click()
  const precoFinal = await preco()
  const esperado = reais(c.PRECO + TAXA_NOME + c.PRECO_EXTRA)
  confere(B, "adicionais: o esgotado aparece desabilitado; o escolhido soma ao preço do painel (base + nome + adicional)",
    zeradoOk && precoFinal === esperado, `preço: ${precoFinal} (esperado ${esperado}); esgotado desabilitado: ${zeradoOk}`)

  // Passo 4: resumo e sacola.
  await continuar.click()
  await p.getByRole("button", { name: "Adicionar à sacola" }).waitFor()
  const resumo = semNbsp(await p.locator("main").innerText())
  await p.getByRole("button", { name: "Adicionar à sacola" }).click()
  await p.getByRole("heading", { name: "Minha Sacola" }).waitFor()
  const gravado = await p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-cart") ?? "{}").state?.items ?? [])
  const r = gravado[0]?.wizardState?.respostas ?? {}
  const certo = gravado.length === 1 && gravado[0].wizardState.productId === c.PRODUTO &&
    JSON.stringify(r[campoId("cores")]?.escolhas) === JSON.stringify([COR, COR2]) &&
    JSON.stringify(r[campoId("glitter")]?.escolhas) === JSON.stringify([GLITTER]) &&
    r[campoId("nome")]?.texto === nomeDigitado &&
    JSON.stringify(r[campoId("adicionais")]?.escolhas) === JSON.stringify([EXTRA]) &&
    !gravado[0].wizardState.colors
  confere(B, "resumo e sacola: o resumo mostra o produto, as cores na ordem e o nome; a sacola grava as respostas (sem os campos de antes)",
    certo && resumo.includes(c.NOME_PRODUTO) && resumo.includes(nomeDigitado) && resumo.includes(`${nome(COR)} (1ª), ${nome(COR2)} (2ª)`),
    `${gravado.length} peça; modo ${modo === "1" ? "demonstração" : "comum"}`)

  // B: um produto com outra configuração (sem código).
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT_B}', 'Montagem B ${RODADA}', 'montagem-b-${RODADA}');
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${PROD_B}', '${CAT_B}', 'Chaveiro configurado ${RODADA}', 20, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');
       UPDATE products SET personalizacao = jsonb_build_object('formato', 1, 'versao', 2, 'campos', jsonb_build_array(
         jsonb_build_object('id', '${F_PROF}', 'tipo', 'escolha', 'rotulo', 'Profissão', 'min', 1, 'max', 1, 'ativo', true,
           'origem', jsonb_build_object('lista', jsonb_build_array(
             jsonb_build_object('id', '${E_PROF1}', 'rotulo', 'Professora', 'preco', 0, 'ativo', true),
             jsonb_build_object('id', '${E_PROF2}', 'rotulo', 'Enfermeira', 'preco', 0, 'ativo', true)))),
         jsonb_build_object('id', '${F_FRASE}', 'tipo', 'texto', 'rotulo', 'Frase da professora', 'obrigatorio', true, 'limite', 20, 'preco', 3, 'ativo', true,
           'condicao', jsonb_build_object('campo', '${F_PROF}', 'operador', 'inclui', 'escolhas', jsonb_build_array('${E_PROF1}'))),
         jsonb_build_object('id', '${F_ACAB}', 'tipo', 'escolha', 'rotulo', 'Acabamento', 'min', 0, 'max', 1, 'ativo', true,
           'origem', jsonb_build_object('lista', jsonb_build_array(jsonb_build_object('id', '${E_ACAB}', 'rotulo', 'Verniz', 'preco', 1.5, 'ativo', true))))))
       WHERE id = '${PROD_B}';`)
  await p.goto(`${APP}/pedido/novo?product=${PROD_B}`)
  await grupo("Profissão").waitFor()
  const semCoresB = (await grupo("Cores").count()) === 0 && (await grupo("Glitter").count()) === 0
  const travado = await naoAvanca("Profissão")
  await grupo("Profissão").getByRole("button", { name: "Enfermeira" }).click()
  const semFrase = (await p.getByLabel("Frase da professora").count()) === 0 && (await semPendencias())
  await grupo("Profissão").getByRole("button", { name: "Professora" }).click()
  const pedeFrase = (await p.getByLabel("Frase da professora").count()) === 1 && !(await semPendencias())
  await p.getByLabel("Frase da professora").fill("Ao mestre com carinho")
  const fraseDigitada = await p.getByLabel("Frase da professora").inputValue()
  await grupo("Acabamento").getByRole("button", { name: /Verniz/ }).click()
  const precoB = await preco()
  confere(B, "produto com outra configuração: só os campos dele; lista obrigatória; texto condicionado aparece e é exigido só com a escolha; preço com texto e escolha pagos",
    semCoresB && travado && semFrase && pedeFrase && (await semPendencias()) && fraseDigitada.length === 20 && precoB === reais(20 + 3 + 1.5),
    `cores/glitter ausentes: ${semCoresB}; travado sem profissão: ${travado}; sem frase com Enfermeira: ${semFrase}; pede frase: ${pedeFrase}; "${fraseDigitada}"; preço ${precoB}`)

  // Campo obrigatório sem opções (revisão dos PRs #71 a #73, achado 1): a lista
  // toda desativada e um campo de cores sem nenhum vínculo ao produto. Aparecem,
  // dizem que não há opção e a peça não avança; o opcional sem opções fica oculto.
  sql(`UPDATE products SET personalizacao = jsonb_build_object('formato', 1, 'versao', 3, 'campos', jsonb_build_array(
         jsonb_build_object('id', '${F_PROF}', 'tipo', 'escolha', 'rotulo', 'Profissão', 'min', 1, 'max', 1, 'ativo', true,
           'origem', jsonb_build_object('lista', jsonb_build_array(
             jsonb_build_object('id', '${E_PROF1}', 'rotulo', 'Professora', 'preco', 0, 'ativo', false),
             jsonb_build_object('id', '${E_PROF2}', 'rotulo', 'Enfermeira', 'preco', 0, 'ativo', false)))),
         jsonb_build_object('id', '${F_COR_B}', 'tipo', 'escolha', 'rotulo', 'Cor do chaveiro', 'min', 1, 'max', 1, 'ativo', true,
           'origem', jsonb_build_object('biblioteca', 'color')),
         jsonb_build_object('id', '${F_ACAB}', 'tipo', 'escolha', 'rotulo', 'Glitter do chaveiro', 'min', 0, 'max', 1, 'ativo', true,
           'origem', jsonb_build_object('biblioteca', 'glitter'))))
       WHERE id = '${PROD_B}';`)
  await p.goto(`${APP}/pedido/novo?product=${PROD_B}`)
  await grupo("Cor do chaveiro").waitFor()
  const problemasB = await p.getByTestId("problema-campo").allInnerTexts()
  const pendenciasB = await p.getByTestId("pendencias-da-peca").innerText().catch(() => "")
  const semOpcaoOk =
    (await grupo("Profissão").count()) === 1 && (await grupo("Profissão").getByRole("button").count()) === 0 &&
    (await grupo("Glitter do chaveiro").count()) === 0 && (await naoAvanca("Profissão")) &&
    problemasB.includes("Nenhuma opção de Profissão está disponível no momento.") &&
    problemasB.includes("Nenhuma opção de Cor do chaveiro está disponível no momento.") &&
    pendenciasB.includes("Nenhuma opção de Profissão") && pendenciasB.includes("Nenhuma opção de Cor do chaveiro")
  confere(B, "obrigatório sem opções (lista toda inativa; biblioteca sem vínculo): aparece, diz que não há opção e não avança; o opcional sem opções fica oculto",
    semOpcaoOk, `problemas: ${JSON.stringify(problemasB)}; pendências: ${JSON.stringify(pendenciasB)}`)
  await ctx.close()
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  if (EXTRA_ZERADO && estoqueZerado !== "") sql(`UPDATE inventory SET quantity = ${Number(estoqueZerado)} WHERE option_id = '${EXTRA_ZERADO}'`)
  if (COR_FISICA) sql(`DELETE FROM product_options WHERE option_id = '${COR_FISICA}'; DELETE FROM options WHERE id = '${COR_FISICA}'`)
  sql(`DELETE FROM products WHERE id = '${PROD_B}'; DELETE FROM categories WHERE id = '${CAT_B}';`)
  await c.browser.close()
}
process.exit(codigo)
