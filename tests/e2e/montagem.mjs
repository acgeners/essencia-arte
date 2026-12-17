#!/usr/bin/env node
// Montagem de uma peça pelos passos, como um cliente (HIG-25), contra o app e o
// banco LOCAIS: categoria, produto, cor e 2ª cor, glitter, nome no limite,
// adicional, preço do painel lateral a cada passo, resumo e sacola gravada. Com
// as regras novas: escolha ligada sem seleção não avança (COE-39) e opção física
// sem estoque aparece esgotada também fora dos adicionais (COE-35).
// Funciona nos dois modos (comum e demonstração): a montagem é a mesma.
//
// Muda o catálogo local por instantes (um adicional zerado, uma cor marcada como
// física sem estoque) e devolve tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:montagem
import * as c from "../helpers/painel-local.mjs"
const { sql, um, APP, confere, reais, semNbsp } = c
const B = "montagem"
const TAXA_NOME = 2 // PERSONALIZATION_FEE

const permitida = (tipo, extra = "") => `SELECT o.id FROM options o WHERE o.type = '${tipo}' AND o.is_active ${extra}
  AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${c.PRODUTO}'))
  ORDER BY o.name`
const nome = (id) => um(`SELECT name FROM options WHERE id = '${id}'`)
const CATEGORIA = um(`SELECT c.name FROM categories c JOIN products p ON p.category_id = c.id WHERE p.id = '${c.PRODUTO}'`)
const COR = c.COR
const COR2 = um(`${permitida("color", `AND o.id <> '${COR}'`)} LIMIT 1`)
// COE-35: uma cor física sem linha de estoque. Desde o bloco F o "físico" de uma
// opção não muda depois de criada (EA011): a cor é criada só para o teste e apagada no fim.
const COR_FISICA = um(`WITH o AS (INSERT INTO options (type, name, price, is_tangible) VALUES ('color', 'Cor física (teste)', 0, true) RETURNING id),
  v AS (INSERT INTO product_options (product_id, option_id) SELECT '${c.PRODUTO}', id FROM o) SELECT id FROM o`)
const GLITTER = um(`${permitida("glitter")} LIMIT 1`)
const EXTRA = c.EXTRA
const EXTRA_ZERADO = um(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id JOIN product_options po ON po.option_id = o.id AND po.product_id = '${c.PRODUTO}'
  WHERE o.type = 'extra' AND o.is_tangible AND o.is_active AND o.id <> '${EXTRA}' ORDER BY o.name LIMIT 1`)
const estoqueZerado = um(`SELECT quantity FROM inventory WHERE option_id = '${EXTRA_ZERADO}'`)

let codigo = 1
try {
  if (!COR2 || !COR_FISICA || !GLITTER || !EXTRA_ZERADO) throw new Error("catálogo local sem as opções necessárias")
  // COE-35: um adicional zerado e uma cor física sem linha de estoque.
  sql(`UPDATE inventory SET quantity = 0 WHERE option_id = '${EXTRA_ZERADO}';`)

  const ctx = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const p = await c.aba(ctx)
  await p.goto(`${APP}/pedido/novo`)
  const modo = await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))
  const continuar = p.getByRole("button", { name: "Continuar" })
  const preco = async () => semNbsp((await p.getByTestId("preco-montagem").first().innerText().catch(() => "")).trim())

  // Passos 1 e 2: categoria e produto.
  await p.getByRole("button").filter({ hasText: CATEGORIA }).first().click()
  await continuar.click()
  await p.getByRole("button").filter({ hasText: c.NOME_PRODUTO }).first().click()
  await continuar.click()

  // Passo 3: personalização.
  await p.getByText("Cor principal").waitFor()
  const semCor = await continuar.isDisabled()
  const primeira = p.getByRole("radiogroup").first()
  await primeira.getByRole("button", { name: `Cor: ${nome(COR)}`, exact: true }).click()
  const comCor = await continuar.isEnabled()
  const precoBase = await preco()
  confere(B, "personalização: sem a cor principal não avança; com ela, avança, e o painel mostra o preço base",
    semCor && comCor && precoBase === reais(c.PRECO), `preço: ${precoBase} (esperado ${reais(c.PRECO)})`)

  const esgotada = primeira.getByRole("button", { name: `Cor: ${nome(COR_FISICA)} (sem estoque)`, exact: true })
  confere(B, "COE-35: cor física sem estoque aparece esgotada e não se escolhe",
    (await esgotada.count()) === 1 && (await esgotada.isDisabled()), nome(COR_FISICA))

  await p.getByRole("button", { name: "Sim", exact: true }).click()
  const incompleta2 = (await p.getByTestId("incompleto-segunda_cor").count()) === 1 && (await continuar.isDisabled())
  await p.getByRole("radiogroup").nth(1).getByRole("button", { name: `Cor: ${nome(COR2)}`, exact: true }).click()
  const completa2 = (await p.getByTestId("incompleto-segunda_cor").count()) === 0 && (await continuar.isEnabled())
  confere(B, "COE-39: \"2 cores\" sem a 2ª cor mostra o aviso e não avança; escolhida, avança", incompleta2 && completa2)

  await p.getByRole("button").filter({ hasText: "Glitter & Efeitos" }).first().click()
  const incompletaG = (await p.getByTestId("incompleto-glitter").count()) === 1 && (await continuar.isDisabled())
  await p.getByRole("button").filter({ hasText: nome(GLITTER) }).filter({ hasText: "✨" }).first().click()
  const completaG = (await p.getByTestId("incompleto-glitter").count()) === 0 && (await continuar.isEnabled())
  confere(B, "COE-39: glitter ligado sem glitter mostra o aviso e não avança; escolhido, avança", incompletaG && completaG)

  await p.getByRole("button").filter({ hasText: "Nome personalizado" }).first().click()
  await p.locator("#custom-name").pressSequentially("Maria Eduarda Sil") // 17 caracteres
  const nomeDigitado = await p.locator("#custom-name").inputValue()
  confere(B, "nome personalizado: para no limite de 15 caracteres e soma a taxa ao preço",
    nomeDigitado.length === 15 && (await preco()) === reais(c.PRECO + TAXA_NOME), `"${nomeDigitado}" (${nomeDigitado.length}); preço ${await preco()}`)

  await p.getByRole("button").filter({ hasText: "Adicionais" }).filter({ hasText: "Itens extras" }).first().click()
  const zerado = p.getByRole("button").filter({ hasText: nome(EXTRA_ZERADO) }).filter({ hasText: "Sem estoque" })
  const zeradoOk = (await zerado.count()) === 1 && (await zerado.first().isDisabled())
  await p.getByRole("button").filter({ hasText: nome(EXTRA) }).filter({ hasText: "+ R$" }).first().click()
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
  const w = gravado[0]?.wizardState
  const certo = gravado.length === 1 && w?.productId === c.PRODUTO && w.colors.primaryId === COR && w.colors.secondaryId === COR2 &&
    w.glitter.enabled && w.glitter.glitterId === GLITTER && w.personalization.name === nomeDigitado && JSON.stringify(w.extras) === JSON.stringify([EXTRA])
  confere(B, "resumo e sacola: o resumo mostra o produto e o nome; a sacola grava exatamente o que foi montado",
    certo && resumo.includes(c.NOME_PRODUTO) && resumo.includes(nomeDigitado), `${gravado.length} peça; modo ${modo === "1" ? "demonstração" : "comum"}`)
  await ctx.close()
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  if (EXTRA_ZERADO && estoqueZerado !== "") sql(`UPDATE inventory SET quantity = ${Number(estoqueZerado)} WHERE option_id = '${EXTRA_ZERADO}'`)
  if (COR_FISICA) sql(`DELETE FROM product_options WHERE option_id = '${COR_FISICA}'; DELETE FROM options WHERE id = '${COR_FISICA}'`)
  await c.browser.close()
}
process.exit(codigo)
