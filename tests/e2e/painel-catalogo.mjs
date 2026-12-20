#!/usr/bin/env node
// Catálogo pelo painel (VF-07) no navegador, contra o app e o banco LOCAIS:
// cadastro de categoria e produto (preço, prazo, cor e adicional), o produto novo
// fora da vitrine (rascunho, onda 3), edição com imagem no Storage local (HIG-21),
// publicação pela lista e vitrine, opção desativada e reativada, estoque ajustado
// e devolvido, produto publicado sem "Excluir" (arquivar antes; a recusa do
// produto com pedido, COE-32, está em test:situacao), categoria com produto
// recusada, inclusive por uma aba desatualizada (COE-31), e exclusão final sem
// sobras, com a imagem do produto excluído fora do Storage (onda 3).
// Cria dados fictícios no banco local e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:catalogo
import * as c from "../helpers/painel-local.mjs"
const { sql, um, APP, confere } = c
const B = "catálogo"
const IMG = new URL("../../public/logo.jpg", import.meta.url).pathname
const COR_NOME = um(`SELECT name FROM options WHERE id = '${c.COR}'`)
const EXTRA_NOME = um(`SELECT name FROM options WHERE id = '${c.EXTRA}'`)
const produtoPorNome = (n) => um(`SELECT id FROM products WHERE name = '${n}'`)
const categoriaPorNome = (n) => um(`SELECT id FROM categories WHERE name = '${n}'`)
const objetos = () => Number(um("SELECT count(*) FROM storage.objects"))
const anon = (q) => fetch(`${c.status.API_URL}/rest/v1/${q}`, { headers: { apikey: c.status.ANON_KEY } }).then((r) => r.json())

if (produtoPorNome("TESTE") || categoriaPorNome("TESTE") || categoriaPorNome("TESTE COE31")) { console.error("Sobrou TESTE de uma rodada anterior."); process.exit(2) }

const { pa, sair } = await c.admin()
// Onda 1a: as exclusões e a desativação pedem confirmação na janela própria do sistema
// (c.confirmarAcao / c.responderConfirmacao); diálogo nativo restante seria só o
// aviso do navegador ao sair de uma página com alterações (aceito).
pa.on("dialog", (d) => d.accept())
const estoqueAntes = c.estoque()
const objetosAntes = objetos()
let pedidoApoio = null
try {
  // 2. Categoria e produto TESTE, com imagem, preço, prazo, uma cor e um adicional com estoque.
  await pa.goto(APP + "/admin/categorias")
  await pa.getByRole("button", { name: "Nova Categoria" }).click()
  await pa.locator('input[name="name"]').fill("TESTE")
  await pa.getByRole("button", { name: "Salvar" }).click()
  for (let i = 0; i < 40 && !categoriaPorNome("TESTE"); i++) await pa.waitForTimeout(250)

  await pa.goto(APP + "/admin/produtos")
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  await pa.locator('input[name="name"]').fill("TESTE")
  // COE-36: o campo de preço recusa na própria tela o que o servidor recusaria.
  const campoPreco = pa.locator('input[name="basePrice"]')
  const validade = {}
  for (const v of ["12abc", "-5", "1e3", "0", "20"]) {
    await campoPreco.fill(v)
    validade[v] = await campoPreco.evaluate((el) => el.checkValidity())
  }
  confere(B, "COE-36 tela: o preço aceita só número maior que zero com até 2 casas (\"12abc\", \"-5\", \"1e3\" e \"0\" ficam inválidos)",
    !validade["12abc"] && !validade["-5"] && !validade["1e3"] && !validade["0"] && validade["20"], JSON.stringify(validade))
  await campoPreco.fill("20")
  await pa.locator('input[name="productionDaysMin"]').fill("2")
  await pa.locator('input[name="productionDaysMax"]').fill("4")
  await pa.locator("#product-category").selectOption({ label: "TESTE" })
  // F3: o formulário do produto não marca cores nem adicionais (só envio); o
  // produto novo começa sem personalização (D3) e a tela segue para o editor.
  const semGrupos = (await pa.getByRole("button", { name: "Cores", exact: true }).count()) === 0
  await pa.getByRole("button", { name: "Salvar" }).click()
  await pa.waitForURL(/\/admin\/produtos\/[0-9a-f-]{36}\/personalizacao/)
  const P = produtoPorNome("TESTE")
  const vazio = um(`SELECT jsonb_array_length(personalizacao->'campos') FROM products WHERE id = '${P}'`)
  // Na Personalização: um campo de cores e um de adicionais, com uma opção marcada em cada.
  for (const [tipo, nome] of [["color", COR_NOME], ["extra", EXTRA_NOME]]) {
    await pa.getByLabel("Escolha da biblioteca").selectOption(tipo)
    await pa.getByTestId("campo-editor").last().getByTestId("opcoes-da-biblioteca").getByRole("checkbox", { name: new RegExp(`^${nome}`) }).check()
  }
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByTestId("situacao-editor").filter({ hasText: "Tudo salvo" }).waitFor()
  await pa.getByTestId("campo-editor").nth(1).waitFor()
  const dados = sql(`SELECT base_price || '|' || production_days_min || '|' || production_days_max || '|' || cardinality(images) || '|' || (SELECT count(*) FROM product_options WHERE product_id = '${P}') || '|' || jsonb_array_length(personalizacao->'campos') FROM products WHERE id = '${P}'`)
  confere(B, "VF-07 cadastro: produto na categoria TESTE, com preço e prazo, sem personalização (D3); na Personalização, uma cor e um adicional",
    !!P && semGrupos && vazio === "0" && dados === "20.00|2|4|0|2|2", `${dados}; campos ao criar: ${vazio}`)

  // 3. Vitrine: o produto novo é rascunho (onda 3) e não aparece; vai à loja publicado.
  const loja = await c.aba(await c.contexto({ viewport: { width: 1280, height: 860 } }))
  await loja.goto(`${APP}/produto/${P}`, { waitUntil: "networkidle" })
  await loja.getByTestId("produto-indisponivel").waitFor({ timeout: 10000 }).catch(() => {})
  const rascunhoFora = await loja.getByTestId("produto-indisponivel").count()
  confere(B, "VF-07 vitrine (onda 3): o produto novo nasce rascunho e não aparece na loja",
    rascunhoFora === 1 && um(`SELECT situacao FROM products WHERE id = '${P}'`) === "rascunho")

  // 4. Edição: preço, prazo e imagem nova. COE-34: o produto TESTE ganha, por
  // fora, um vínculo com uma embalagem (como os 12 da produção); salvar pela
  // tela não pode apagá-lo, e o formulário não mostra embalagens.
  const EMBALAGEM = um("SELECT id FROM options WHERE type = 'packaging' ORDER BY name LIMIT 1")
  sql(`INSERT INTO product_options (product_id, option_id) VALUES ('${P}', '${EMBALAGEM}');`)
  await pa.goto(APP + "/admin/produtos?situacao=rascunho")
  await pa.locator("tr", { hasText: "TESTE" }).getByTitle("Editar").first().click()
  const grupoEmbalagem = await pa.getByRole("button", { name: "Embalagens", exact: true }).count()
  await pa.locator('input[name="basePrice"]').fill("25")
  await pa.locator('input[name="productionDaysMax"]').fill("5")
  await pa.locator('input[type="file"]').setInputFiles(IMG)
  await pa.getByRole("button", { name: "Salvar" }).click()
  for (let i = 0; i < 60 && um(`SELECT base_price FROM products WHERE id = '${P}'`) !== "25.00"; i++) await pa.waitForTimeout(250)
  // Desde o F4a (20261224000000) o vínculo mora só em product_options (option_ids saiu).
  const vinculoEmbalagem = um(`SELECT count(*) FROM product_options WHERE product_id = '${P}' AND option_id = '${EMBALAGEM}'`)
  confere(B, "COE-34: o formulário não mostra embalagens, e salvar o produto preserva o vínculo existente com uma embalagem",
    grupoEmbalagem === 0 && vinculoEmbalagem === "1", `grupo na tela: ${grupoEmbalagem}; vínculos: ${vinculoEmbalagem}`)
  await pa.goto(APP + "/admin/opcoes")
  await pa.getByRole("button", { name: /Nova Opção/ }).first().click()
  const tiposDeOpcao = await pa.locator("select#type option").allInnerTexts()
  const avisoEmbalagem = await pa.getByTestId("embalagem-fora-da-loja").count()
  confere(B, "COE-34: o cadastro de opção não oferece \"Embalagem\", e a lista avisa que as embalagens estão fora da loja",
    !tiposDeOpcao.some((t) => /Embalagem/.test(t)) && avisoEmbalagem === 1, `tipos: ${tiposDeOpcao.join(", ")}; aviso: ${avisoEmbalagem}`)
  await pa.keyboard.press("Escape")
  confere(B, "VF-07 edição: preço, prazo e imagem nova gravados; a imagem foi para o Storage",
    um(`SELECT base_price || '|' || production_days_max || '|' || cardinality(images) FROM products WHERE id = '${P}'`) === "25.00|5|1" && objetos() === objetosAntes + 1,
    `objetos no Storage ${objetosAntes} → ${objetos()}`)
  // Onda 3: com a imagem, publica pela lista (rascunho → publicado).
  await pa.goto(APP + "/admin/produtos?situacao=rascunho")
  await pa.locator("tr", { hasText: "TESTE" }).getByTitle("Publicar").first().click()
  const publicou = await c.confirmarAcao(pa, "Publicar")
  const errosAntes = c.errosDaPagina.length
  const resp = await loja.goto(`${APP}/produto/${P}`, { waitUntil: "networkidle" })
  const texto2 = c.semNbsp(await loja.locator("main").innerText())
  const imagensVitrine = await loja.evaluate(() => [...document.images].filter((i) => /products/.test(decodeURIComponent(i.currentSrc || i.src))).map((i) => i.complete && i.naturalWidth > 0))
  confere(B, "VF-07 vitrine com imagem (HIG-21), depois de publicado pela lista: nome, preço novo, prazo e a imagem do Storage local carregada",
    publicou.ok && resp?.status() === 200 && texto2.includes("TESTE") && texto2.includes("25,00") && /2\s*(a|–|-)\s*5/.test(texto2) &&
      imagensVitrine.length > 0 && imagensVitrine.every(Boolean) && c.errosDaPagina.length === errosAntes,
    `imagens do produto: ${JSON.stringify(imagensVitrine)}; erros novos: ${c.errosDaPagina.slice(errosAntes).join(" | ") || "nenhum"}`)

  // 5. Desativar o adicional: some do catálogo público (o mesmo filtro da montagem) e volta.
  const ativosPublicos = async () => (await anon(`options?select=id&type=eq.extra&is_active=eq.true&id=eq.${c.EXTRA}`)).length
  await pa.goto(APP + "/admin/opcoes")
  const linha = pa.locator("tr", { hasText: EXTRA_NOME })
  await linha.getByTitle("Desativar").first().click()
  // Usado na personalização de algum produto: a janela própria pergunta antes.
  await c.responderConfirmacao(pa, "Desativar opção", { timeout: 3000 }).catch(() => "")
  for (let i = 0; i < 40 && (await ativosPublicos()) !== 0; i++) await pa.waitForTimeout(250)
  const desativado = await ativosPublicos()
  await pa.reload()
  await pa.locator("tr", { hasText: EXTRA_NOME }).getByTitle("Ativar").first().click()
  for (let i = 0; i < 40 && (await ativosPublicos()) !== 1; i++) await pa.waitForTimeout(250)
  confere(B, "VF-07 opção: desativada some do catálogo público (filtro da vitrine) e volta ao reativar", desativado === 0 && (await ativosPublicos()) === 1)

  // 6. Estoque: ajustar e voltar exatamente ao valor anotado.
  await pa.goto(APP + "/admin/estoque")
  const linhaEstoque = pa.locator("tr", { hasText: EXTRA_NOME })
  const campoEstoque = (p) => p.locator("tr", { hasText: EXTRA_NOME }).getByLabel(`Quantidade de ${EXTRA_NOME}`)
  await campoEstoque(pa).fill(String(estoqueAntes + 5))
  await linhaEstoque.getByTitle("Salvar").first().click()
  for (let i = 0; i < 40 && c.estoque() !== estoqueAntes + 5; i++) await pa.waitForTimeout(250)
  const ajustado = c.estoque()
  await pa.reload()
  await campoEstoque(pa).fill(String(estoqueAntes))
  await pa.locator("tr", { hasText: EXTRA_NOME }).getByTitle("Salvar").first().click()
  for (let i = 0; i < 40 && c.estoque() !== estoqueAntes; i++) await pa.waitForTimeout(250)
  confere(B, "VF-07 estoque: o ajuste aparece e volta exatamente ao valor anotado", ajustado === estoqueAntes + 5 && c.estoque() === estoqueAntes, `${estoqueAntes} → ${ajustado} → ${c.estoque()}`)

  // COE-37: uma reserva entre abrir a tela e salvar. A contagem digitada se baseou
  // no número antigo: salvar é recusado, nada é gravado por cima, e o campo
  // volta para o número atual.
  await pa.reload()
  await campoEstoque(pa).fill(String(estoqueAntes + 7))
  sql(`UPDATE inventory SET quantity = quantity - 1 WHERE option_id = '${c.EXTRA}'`) // a "reserva"
  await pa.locator("tr", { hasText: EXTRA_NOME }).getByTitle("Salvar").first().click()
  const avisoEstoque = await pa.locator("[data-sonner-toast]", { hasText: "mudou desde que a tela abriu" }).first()
    .waitFor({ timeout: 8000 }).then(() => true, () => false)
  await pa.waitForTimeout(300)
  const depoisDaRecusa = c.estoque()
  const campoDepois = await campoEstoque(pa).inputValue()
  confere(B, "COE-37 estoque: com uma reserva no meio, salvar é recusado com aviso, nada é gravado por cima e o campo volta para o atual",
    avisoEstoque && depoisDaRecusa === estoqueAntes - 1 && campoDepois === String(estoqueAntes - 1),
    `aviso: ${avisoEstoque}; banco: ${depoisDaRecusa} (esperado ${estoqueAntes - 1}); campo: ${campoDepois}`)
  sql(`UPDATE inventory SET quantity = ${estoqueAntes} WHERE option_id = '${c.EXTRA}'`)

  // 7. Produto com pedido: a exclusão é recusada e o pedido fica intacto.
  const { sqlPedidoDeApoio } = await import("../helpers/compra-sql.mjs")
  pedidoApoio = sql(`SET ROLE service_role; ${sqlPedidoDeApoio("Cliente Exemplo Catalogo", [])}`).split("\n").pop()
  const comPedido = um(`SELECT product_id FROM order_items WHERE order_id = '${pedidoApoio}'`)
  const nomeComPedido = um(`SELECT name FROM products WHERE id = '${comPedido}'`)
  // Onda 3: publicado não tem "Excluir" (arquivar antes). A recusa do arquivado com
  // pedido, com a mensagem (COE-32), está em test:situacao.
  await pa.goto(APP + "/admin/produtos")
  const linhaComPedido = pa.locator("tr", { hasText: nomeComPedido }).first()
  await linhaComPedido.waitFor()
  const botoesExcluir = await linhaComPedido.getByTitle("Excluir").count()
  confere(B, "VF-07 produto publicado com pedido (COE-32, onda 3): a lista não oferece \"Excluir\" (arquivar antes); produto e pedido intactos",
    botoesExcluir === 0 && (await linhaComPedido.getByTitle("Arquivar").count()) === 1 &&
      !!produtoPorNome(nomeComPedido) && um(`SELECT count(*) FROM order_items WHERE order_id = '${pedidoApoio}'`) === "1",
    `botões "Excluir" na linha: ${botoesExcluir}`)

  // 8a. Categoria com produto, página atualizada: a tela recusa.
  await pa.goto(APP + "/admin/categorias")
  await pa.locator("tr", { hasText: /^\s*TESTE\b/ }).getByTitle("Excluir").first().click().catch(async () => {
    await pa.locator("tr", { hasText: "TESTE" }).first().getByTitle("Excluir").click()
  })
  const msgCat = await pa.locator("[data-sonner-toast]").first().innerText().catch(() => "(sem mensagem)")
  confere(B, "VF-07 categoria com produto (página atualizada): a tela recusa e nada é apagado",
    !!categoriaPorNome("TESTE") && !!produtoPorNome("TESTE"), `mensagem: "${msgCat.replace(/\s+/g, " ").slice(0, 120)}"`)

  // 8b. COE-31: a mesma exclusão por uma aba aberta antes de o produto existir.
  await pa.goto(APP + "/admin/categorias")
  await pa.getByRole("button", { name: "Nova Categoria" }).click()
  await pa.locator('input[name="name"]').fill("TESTE COE31")
  await pa.getByRole("button", { name: "Salvar" }).click()
  for (let i = 0; i < 40 && !categoriaPorNome("TESTE COE31"); i++) await pa.waitForTimeout(250)
  await pa.reload() // aba A: a categoria aparece vazia
  const abaB = await c.aba(pa.context())
  await abaB.goto(APP + "/admin/produtos")
  await abaB.getByRole("button", { name: "Novo Produto" }).click()
  await abaB.locator('input[name="name"]').fill("TESTE COE31")
  await abaB.locator('input[name="basePrice"]').fill("10")
  await abaB.locator("#product-category").selectOption({ label: "TESTE COE31" })
  await abaB.getByRole("button", { name: "Salvar" }).click()
  for (let i = 0; i < 60 && !produtoPorNome("TESTE COE31"); i++) await abaB.waitForTimeout(250)
  const produtoCriado = !!produtoPorNome("TESTE COE31")
  await pa.bringToFront()
  await pa.locator("tr", { hasText: "TESTE COE31" }).getByTitle("Excluir").first().click()
  const recusaCoe31 = await c.confirmarAcao(pa, "Excluir categoria")
  const msgCoe31 = recusaCoe31.ok ? "(excluída: sem recusa)" : recusaCoe31.msg
  confere(B, "COE-31 (corrigido): pela aba desatualizada, a exclusão é recusada com mensagem clara; a categoria e o produto ficam",
    produtoCriado && !!categoriaPorNome("TESTE COE31") && !!produtoPorNome("TESTE COE31") && /tem produtos/.test(msgCoe31),
    `produto criado na aba B: ${produtoCriado}; depois da tentativa na aba A: categoria ${categoriaPorNome("TESTE COE31") ? "existe" : "APAGADA"}, produto ${produtoPorNome("TESTE COE31") ? "existe" : "APAGADO"}; mensagem: "${msgCoe31.replace(/\s+/g, " ").slice(0, 120)}"`)
  await abaB.close()

  // 9. Excluir os produtos TESTE (sem pedidos) e depois as categorias, pelo nome exato da linha.
  const linhaExata = (pagina, nome) => pagina.locator("tr").filter({ has: pagina.getByRole("cell", { name: nome, exact: true }) })
  // Produto: a célula do nome traz também a etiqueta da situação (onda 3).
  const linhaDoProduto = (pagina, nome) => pagina.locator("tr").filter({ has: pagina.getByRole("cell", { name: new RegExp(`^${nome}( (Publicado|Rascunho|Arquivado))?( Sem imagem)?$`) }) })
  const objetosComTeste = objetos()
  // Onda 3: o TESTE (publicado) é arquivado antes; o TESTE COE31 é rascunho.
  await pa.goto(APP + "/admin/produtos?situacao=publicado")
  await linhaDoProduto(pa, "TESTE").getByTitle("Arquivar").first().click()
  await c.confirmarAcao(pa, "Arquivar")
  for (const [nome, aba] of [["TESTE COE31", "rascunho"], ["TESTE", "arquivado"]]) {
    await pa.goto(`${APP}/admin/produtos?situacao=${aba}`)
    await linhaDoProduto(pa, nome).getByTitle("Excluir").first().click()
    await c.confirmarAcao(pa, "Excluir produto")
    for (let i = 0; i < 40 && produtoPorNome(nome); i++) await pa.waitForTimeout(250)
  }
  // A imagem do produto excluído sai do Storage depois da resposta (after()).
  for (let i = 0; i < 40 && objetos() !== objetosComTeste - 1; i++) await pa.waitForTimeout(250)
  const fora = await loja.goto(`${APP}/produto/${P}`)
  // A tela de carregamento da loja vem antes do conteúdo: espera o "não disponível"
  // aparecer (lido no evento load, às vezes ainda era o esqueleto; 1 em 12 no teste).
  await loja.getByTestId("produto-indisponivel").waitFor({ timeout: 10000 }).catch(() => {})
  const foraTexto = await loja.locator("body").innerText()
  await pa.goto(APP + "/admin/categorias")
  for (const nome of ["TESTE COE31", "TESTE"]) {
    await pa.reload()
    await linhaExata(pa, nome).getByTitle("Excluir").first().click()
    await c.confirmarAcao(pa, "Excluir categoria")
    for (let i = 0; i < 40 && categoriaPorNome(nome); i++) await pa.waitForTimeout(250)
  }
  confere(B, "VF-07 exclusão: o produto sai da vitrine (\"não está disponível\"), a categoria vazia sai, e nada \"TESTE\" sobra",
    !produtoPorNome("TESTE") && !categoriaPorNome("TESTE") && !produtoPorNome("TESTE COE31") && !categoriaPorNome("TESTE COE31") && /não está disponível/.test(foraTexto),
    `página do produto excluído: HTTP ${fora?.status()} (soft 404, com noindex); "não está disponível": ${/não está disponível/.test(foraTexto)} (início da página: "${foraTexto.replace(/\s+/g, " ").slice(0, 100)}"); ` +
      `sobra: produto TESTE ${!!produtoPorNome("TESTE")}, categoria TESTE ${!!categoriaPorNome("TESTE")}, produto COE31 ${!!produtoPorNome("TESTE COE31")}, categoria COE31 ${!!categoriaPorNome("TESTE COE31")}`)
  confere(B, "VF-07 imagens (onda 3): excluir o produto tira a imagem dele do Storage (nenhum outro produto a usa)", objetos() === objetosComTeste - 1,
    `objetos no Storage: antes ${objetosAntes}, com o TESTE ${objetosComTeste}, depois da exclusão ${objetos()}`)
} catch (e) {
  // Um erro no meio do roteiro conta como falha (antes, a saída podia ficar verde).
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
} finally {
  await sair()
  if (pedidoApoio) {
    const { apagarPedidos } = await import("../helpers/compra-sql.mjs")
    apagarPedidos("Cliente Exemplo Catalogo")
  }
  // Rede de segurança do banco LOCAL: nada "TESTE" e o estoque e a opção como antes.
  sql(`DELETE FROM products WHERE name IN ('TESTE', 'TESTE COE31'); DELETE FROM categories WHERE name IN ('TESTE', 'TESTE COE31');
       UPDATE options SET is_active = true WHERE id = '${c.EXTRA}'; UPDATE inventory SET quantity = ${estoqueAntes} WHERE option_id = '${c.EXTRA}';`)
  await c.browser.close()
  process.exit(c.resumo())
}
