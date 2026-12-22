#!/usr/bin/env node
// Onda 3 (docs/MELHORIAS-PAINEL.md §8): rascunho, publicado e arquivado, no
// painel e na loja. Contra o app e o banco LOCAIS.
//   1. produto novo pelo formulário (duas imagens enviadas): nasce rascunho, com
//      nomes aleatórios na pasta do app; a personalização avisa que é rascunho;
//   2. loja (visitante): o rascunho não aparece (início, busca, categoria) e a
//      página dele é o "não disponível" da loja (noindex; a resposta é em streaming);
//   3. publicar pela lista (em outra aba, com a edição aberta no rascunho): o
//      resumo do que vai para a loja e o aviso de "sem campos"; publicado, aparece
//      na loja; a tela de edição aberta no rascunho, ao salvar, é recusada (EA009);
//   4. alteração em outra tela: arquivar com o estado velho é recusado na janela
//      (EA009), e nada muda;
//   5. tirar a última imagem de um publicado: recusado, nada muda; tirar uma de
//      duas: a retirada sai do Storage (fica a lápide na fila), a outra fica; um
//      envio com a gravação recusada não deixa arquivo;
//   6. arquivar: some da loja; a sacola antiga com ele é recusada na finalização,
//      com a peça indicada e a frase de fora da loja; nada gravado;
//   7. restaurar (volta a rascunho) e excluir: some do painel e o arquivo dele
//      sai do Storage; produto com pedido não se exclui (a janela explica);
//      rascunho sem imagem não tem "Publicar";
//   8. lista no celular.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:situacao
// Capturas de tela (opcional): PRINTS=/pasta pnpm test:situacao
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"
import { apagarPedidos, brCode, codigo, hash, itemComInstantaneo, telefoneAleatorio } from "../helpers/compra-sql.mjs"

const { sql, um, APP, confere } = c
const B = "situação"
const PRINTS = process.env.PRINTS ?? null
if (PRINTS) mkdirSync(PRINTS, { recursive: true })
const print = async (p, nome, opcoes = {}) => { if (PRINTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${PRINTS}/${nome}.png`, ...opcoes }) } }

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const NOME_CAT = `Vitrine O3 ${RODADA}`
const NOME_P = `Produto O3 ${RODADA}`
const NOME_PED = `Com pedido O3 ${RODADA}`
const NOME_SEM = `Sem imagem O3 ${RODADA}`
const CLIENTE = `Cliente O3 ${RODADA}`
const PED = randomUUID()
const SEM = randomUUID()
// PNG de 1×1 (o Storage guarda o arquivo como veio).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")
const arquivos = () => sql("SELECT coalesce(string_agg(name, ',' ORDER BY name), '') FROM storage.objects WHERE bucket_id = 'essencia_arte' AND name LIKE 'products/%'").split(",").filter(Boolean)
const existe = (caminho) => sql(`SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte' AND name = '${caminho}'`) === "1"
const caminhoDe = (url) => url.match(/\/essencia_arte\/(products\/[^/?#]+)$/)?.[1] ?? null
const linha = (p, nome) => p.getByTestId("linha-produto").filter({ hasText: nome }).first()
const aba = (p, s) => p.getByTestId(`aba-${s}`).first()

let P = null
const sessoes = []
const antesDoTeste = new Set(arquivos())
const filaAntes = new Set(sql("SELECT coalesce(string_agg(caminho, ','), '') FROM public.imagens_descartadas").split(",").filter(Boolean))
/** Situação do caminho na fila: lápide (removida), pendente ou fora. */
const naFila = (caminho) => sql(`SELECT coalesce((SELECT CASE WHEN removida_em IS NOT NULL THEN 'lapide' ELSE 'pendente' END FROM public.imagens_descartadas WHERE caminho = '${caminho}'), 'fora')`)
try {
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', '${NOME_CAT}', 'vitrine-o3-${RODADA}');
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${PED}', '${CAT}', '${NOME_PED}', 25, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado'),
                ('${SEM}', '${CAT}', '${NOME_SEM}', 25, public.personalizacao_padrao(), '{}', 'rascunho');`)
  // O produto com pedido: comprado publicado, depois arquivado.
  {
    const cod = codigo()
    const item = itemComInstantaneo({ produtoId: PED, preco: 25, linhaHash: hash(`linha:${randomUUID()}`) })
    sql(`SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false); SET ROLE service_role;
         SELECT public.create_order_from_cart('${CLIENTE}', '${telefoneAleatorio()}', NULL, NULL, NULL, 25, 0, 25, 12.5, 12.5, NULL, NULL,
           '${JSON.stringify([item]).replace(/'/g, "''")}'::jsonb, '${hash(randomUUID())}', '${cod}', '${brCode(cod.replace("-", ""), 12.5)}', '${cod.replace("-", "")}',
           p_catalogo_versao => (SELECT versao FROM public.catalogo_versao));
         RESET ROLE; UPDATE products SET situacao = 'arquivado' WHERE id = '${PED}';`)
  }

  const sessao = await c.admin({ viewport: { width: 1366, height: 900 } })
  sessoes.push(sessao)
  const { pa } = sessao

  // --- 1. Produto novo: rascunho ---------------------------------------------------
  await pa.goto(`${APP}/admin/produtos`)
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  await pa.fill("#name", NOME_P)
  await pa.fill("#basePrice", "30,00")
  await pa.selectOption("#product-category", CAT)
  await pa.setInputFiles("#imageFileInput", [
    { name: "capa.png", mimeType: "image/png", buffer: PNG },
    { name: "Segunda Foto.PNG", mimeType: "image/png", buffer: PNG },
  ])
  await Promise.all([pa.waitForURL(/\/personalizacao$/), pa.getByRole("button", { name: "Salvar" }).click()])
  P = pa.url().match(/produtos\/([0-9a-f-]{36})\/personalizacao/)?.[1]
  const criado = JSON.parse(um(`SELECT json_build_object('situacao', situacao, 'imagens', images) FROM products WHERE id = '${P}'`))
  const caminhos = criado.imagens.map(caminhoDe)
  await pa.getByTestId("aviso-rascunho").waitFor()
  const aviso = await pa.getByTestId("aviso-rascunho").innerText()
  await print(pa, "01-personalizacao-aviso-rascunho")
  // Desde 2026-12-22, o navegador grava cada imagem de novo antes do envio (WebP, ou JPEG onde não há WebP).
  confere(B, "produto novo: nasce rascunho; as duas imagens vão com nome aleatório para a pasta do app e existem no Storage; a personalização avisa que é rascunho",
    criado.situacao === "rascunho" && caminhos.length === 2 && caminhos.every((x) => /^products\/[0-9a-f-]{36}\.(webp|jpg)$/.test(x ?? "")) &&
      caminhos.every(existe) && /rascunho/i.test(aviso),
    `${criado.situacao} | ${caminhos.join(", ")} | ${aviso}`)

  await pa.goto(`${APP}/admin/produtos?situacao=rascunho`)
  await linha(pa, NOME_P).waitFor()
  const contagens = await pa.getByTestId("abas-situacao").innerText()
  await print(pa, "02-lista-rascunhos")
  confere(B, "lista: abas com contagem; o produto novo na aba Rascunhos, com a etiqueta",
    /Publicados \(\d+\)/.test(contagens) && /Rascunhos \(\d+\)/.test(contagens) && /Arquivados \(\d+\)/.test(contagens) &&
      (await linha(pa, NOME_P).getByTestId("situacao-produto").innerText()).includes("Rascunho"),
    contagens.replace(/\s+/g, " "))

  // --- 2. Loja: o rascunho não aparece ------------------------------------------------
  const ctxV = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const pv = await c.aba(ctxV)
  const r404 = await pv.goto(`${APP}/produto/${P}`)
  await pv.getByTestId("produto-indisponivel").waitFor()
  const indisponivel = await pv.getByTestId("produto-indisponivel").innerText()
  const temCabecalho = await pv.locator('button[title="Minha Sacola"]').count()
  const semIndice = (await pv.locator('meta[name="robots"][content*="noindex"]').count()) > 0
  const nomeNaPagina = (await pv.content()).includes(NOME_P)
  await print(pv, "03-loja-produto-indisponivel")
  await pv.goto(`${APP}/busca?q=${encodeURIComponent(NOME_P)}`)
  // A busca repete o termo pesquisado; o que conta é o link do produto nos resultados.
  const naBusca = (await pv.locator(`a[href="/produto/${P}"]`).count()) > 0
  await pv.goto(`${APP}/`)
  const noInicio = (await pv.content()).includes(NOME_CAT)
  confere(B, "loja: a página do rascunho é o \"não disponível\" da loja (com o cabeçalho, fora dos buscadores: noindex), sem o nome; não aparece na busca; a categoria só com rascunho não aparece",
    /não está disponível/i.test(indisponivel) && temCabecalho > 0 && semIndice && !nomeNaPagina && !naBusca && !noInicio,
    `HTTP ${r404.status()} (streaming) | ${indisponivel.split("\n")[0]} | noindex ${semIndice} | busca ${naBusca} | início ${noInicio}`)

  // --- 3. Publicar pela lista, em outra aba, com a edição aberta no rascunho ----------------------
  await linha(pa, NOME_P).getByRole("button", { name: `Editar ${NOME_P}` }).click()
  await pa.locator("#name").fill(`${NOME_P} (tela velha)`)
  const pb = await c.aba(pa.context())
  await pb.goto(`${APP}/admin/produtos?situacao=rascunho`)
  await linha(pb, NOME_P).getByRole("button", { name: `Publicar ${NOME_P}` }).click()
  const janela = pb.getByTestId("confirmacao")
  await janela.waitFor()
  const resumoPub = await janela.innerText()
  await print(pb, "04-publicar-resumo-e-aviso")
  const pub = await c.confirmarAcao(pb, "Publicar")
  await pb.close()
  // A tela aberta enquanto era rascunho salva depois da publicação: recusada, nada muda.
  await pa.bringToFront()
  await pa.getByRole("button", { name: "Salvar" }).click()
  const telaVelha = await pa.locator("[data-sonner-toast]").filter({ hasText: /outra tela/ }).first().innerText({ timeout: 15000 })
  await print(pa, "04b-tela-aberta-no-rascunho-recusada")
  confere(B, "edição aberta no rascunho, salva depois de outra aba publicar: recusada (outra tela); o nome não muda",
    /outra tela/i.test(telaVelha) && um(`SELECT name || '|' || situacao FROM products WHERE id = '${P}'`) === `${NOME_P}|publicado`, telaVelha.split("\n")[0])
  await pa.keyboard.press("Escape")
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Fechar sem salvar" }).click().catch(() => {})
  await pa.goto(`${APP}/admin/produtos?situacao=publicado`)
  await linha(pa, NOME_P).waitFor()
  const r200 = await pv.goto(`${APP}/produto/${P}`)
  const naLoja = (await pv.content()).includes(NOME_P)
  await print(pv, "05-loja-produto-publicado")
  confere(B, "publicar: a janela resume o que vai para a loja (2 imagens, preço) e avisa que não há campos de personalização; publicado, aparece na loja",
    /2 imagens/.test(resumoPub) && /R\$\s?30,00/.test(c.semNbsp(resumoPub)) && /sem campos de personalização/i.test(resumoPub) && pub.ok &&
      um(`SELECT situacao FROM products WHERE id = '${P}'`) === "publicado" && r200.status() === 200 && naLoja,
    resumoPub.replace(/\s+/g, " ").slice(0, 220))

  // --- 4. Alteração em outra tela -------------------------------------------------------------
  sql(`UPDATE products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb((personalizacao->>'versao')::int + 1)) WHERE id = '${P}'`)
  await linha(pa, NOME_P).getByRole("button", { name: `Arquivar ${NOME_P}` }).click()
  // A recusa aparece na própria janela; a captura vem antes de cancelar.
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Arquivar", exact: true }).click()
  await pa.getByTestId("erro-confirmacao").waitFor()
  await print(pa, "06-outra-tela")
  const velho = { ok: false, msg: (await pa.getByTestId("erro-confirmacao").innerText()).trim() }
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Cancelar", exact: true }).click()
  confere(B, "outra tela: arquivar com o estado que a lista mostrou (versão velha) é recusado na janela, e nada muda",
    !velho.ok && /outra tela/i.test(velho.msg) && um(`SELECT situacao FROM products WHERE id = '${P}'`) === "publicado", velho.msg)
  await pa.reload()

  // --- 5. Imagens na edição -------------------------------------------------------------------
  const abrirEdicao = async () => {
    await pa.goto(`${APP}/admin/produtos?situacao=publicado`)
    await linha(pa, NOME_P).getByRole("button", { name: `Editar ${NOME_P}` }).click()
    await pa.locator("#name").waitFor()
  }
  // 5a. As duas imagens fora de um publicado: recusado.
  await abrirEdicao()
  await pa.getByRole("button", { name: "Remover a imagem 1" }).click({ force: true })
  await pa.getByRole("button", { name: "Remover a imagem 1" }).click({ force: true })
  await pa.getByRole("button", { name: "Salvar" }).click()
  const recusaImagem = await pa.locator("[data-sonner-toast]").filter({ hasText: /imagem/ }).first().innerText({ timeout: 15000 })
  await print(pa, "07-publicado-sem-imagem-recusado")
  confere(B, "tirar a última imagem de um publicado: recusado com a explicação; nada muda (as duas imagens e os dois arquivos ficam)",
    /publicado precisa de pelo menos uma imagem/i.test(recusaImagem) &&
      um(`SELECT cardinality(images) FROM products WHERE id = '${P}'`) === "2" && caminhos.every(existe),
    recusaImagem)
  // 5b. Envio com a gravação recusada (outra tela mudou o produto): o arquivo enviado sai.
  await pa.keyboard.press("Escape")
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Fechar sem salvar" }).click().catch(() => {})
  await abrirEdicao()
  sql(`UPDATE products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb((personalizacao->>'versao')::int + 1)) WHERE id = '${P}'`)
  const antesDoEnvio = new Set(arquivos())
  await pa.setInputFiles("#imageFileInput", [{ name: "terceira.png", mimeType: "image/png", buffer: PNG }])
  await pa.getByRole("button", { name: "Salvar" }).click()
  const recusaVersao = await pa.locator("[data-sonner-toast]").filter({ hasText: /outra tela/ }).first().innerText({ timeout: 15000 })
  await pa.waitForTimeout(1500)
  const sobrou = arquivos().filter((a) => !antesDoEnvio.has(a))
  confere(B, "envio com a gravação recusada (EA009): o arquivo enviado não fica no Storage (na fila, só a lápide)",
    /outra tela/i.test(recusaVersao) && sobrou.length === 0 &&
      sql("SELECT count(*) FROM public.imagens_descartadas WHERE motivo = 'envio_sem_gravacao' AND removida_em IS NULL") === "0",
    `${recusaVersao} | sobrou: ${sobrou.join(", ") || "nada"}`)
  // 5c. Uma de duas: a retirada sai do Storage; a outra fica.
  await pa.keyboard.press("Escape")
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Fechar sem salvar" }).click().catch(() => {})
  await abrirEdicao()
  await pa.getByRole("button", { name: "Remover a imagem 2" }).click({ force: true })
  await pa.getByRole("button", { name: "Salvar" }).click()
  await pa.locator("#name").waitFor({ state: "hidden", timeout: 15000 })
  await pa.waitForTimeout(1500)
  confere(B, "tirar uma de duas imagens: a retirada sai do Storage e fica a lápide na fila (nenhuma referência volta a ela); a que ficou continua",
    um(`SELECT cardinality(images) FROM products WHERE id = '${P}'`) === "1" && existe(caminhos[0]) && !existe(caminhos[1]) &&
      naFila(caminhos[1]) === "lapide" && naFila(caminhos[0]) === "fora",
    `ficou ${existe(caminhos[0])} | retirada ${existe(caminhos[1]) ? "AINDA no Storage" : "removida"}`)

  // --- 6. Arquivar; sacola antiga recusada ------------------------------------------------------
  await pa.goto(`${APP}/admin/produtos?situacao=publicado`)
  await linha(pa, NOME_P).getByRole("button", { name: `Arquivar ${NOME_P}` }).click()
  const textoArquivar = await pa.getByTestId("confirmacao").innerText()
  await print(pa, "08-arquivar")
  const arq = await c.confirmarAcao(pa, "Arquivar")
  const arquivado = um(`SELECT situacao FROM products WHERE id = '${P}'`)
  await pv.goto(`${APP}/produto/${P}`)
  await pv.getByTestId("produto-indisponivel").waitFor()
  confere(B, "arquivar: a janela explica (sai da loja, sacolas recusadas, pedidos preservados, pode restaurar); arquivado, a página dele é a de não disponível",
    arq.ok && arquivado === "arquivado" && /sai da loja/i.test(textoArquivar) && /pedidos/i.test(textoArquivar) && /restaurar/i.test(textoArquivar) && !(await pv.content()).includes(NOME_P),
    textoArquivar.replace(/\s+/g, " ").slice(0, 200))

  const pedidosAntes = um("SELECT count(*) FROM orders")
  const itemArquivado = { ...c.item(false), id: randomUUID(), displayName: `${NOME_CAT} – ${NOME_P}`, categoryName: NOME_CAT, totalPrice: 30 }
  itemArquivado.wizardState = { ...itemArquivado.wizardState, productId: P, categorySlug: `vitrine-o3-${RODADA}` }
  const ctxS = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const ps = await c.aba(ctxS)
  await c.prepararSacola(ps, [itemArquivado])
  await ps.locator('button[title="Minha Sacola"]').first().click()
  await ps.getByRole("button", { name: "Finalizar Pedido" }).click()
  if (!(await ps.getByTestId("checkout-demonstracao").count())) {
    await ps.fill("#cart-name", CLIENTE)
    await ps.fill("#cart-phone", "11900000003")
  }
  await ps.getByRole("button", { name: /Confirmar/ }).click()
  await ps.getByTestId("peca-a-revisar").waitFor()
  const revisar = await ps.getByTestId("peca-a-revisar").innerText()
  await print(ps, "09-sacola-produto-arquivado")
  confere(B, "sacola antiga com o produto arquivado: recusada na finalização, com a peça indicada e a frase de fora da loja; nenhum pedido gravado",
    /não está mais disponível/i.test(revisar) && um("SELECT count(*) FROM orders") === pedidosAntes, revisar.split("\n")[0])
  await ctxS.close()

  // --- 7. Restaurar, excluir; produto com pedido; sem imagem --------------------------------------
  await pa.goto(`${APP}/admin/produtos?situacao=arquivado`)
  await linha(pa, NOME_PED).waitFor()
  await print(pa, "10-lista-arquivados")
  await linha(pa, NOME_PED).getByRole("button", { name: `Excluir ${NOME_PED}` }).click()
  const comPedido = await c.confirmarAcao(pa, "Excluir produto")
  confere(B, "excluir um arquivado com pedido: a janela explica que o histórico depende dele (pode ficar arquivado), e nada muda",
    !comPedido.ok && /pedidos/i.test(comPedido.msg) && um(`SELECT count(*) FROM products WHERE id = '${PED}'`) === "1", comPedido.msg)

  await linha(pa, NOME_P).getByRole("button", { name: `Restaurar ${NOME_P}` }).click()
  const textoRestaurar = await pa.getByTestId("confirmacao").innerText()
  const rest = await c.confirmarAcao(pa, "Restaurar")
  confere(B, "restaurar: volta como rascunho (a janela avisa que é preciso publicar de novo)",
    rest.ok && um(`SELECT situacao FROM products WHERE id = '${P}'`) === "rascunho" && /rascunho/i.test(textoRestaurar), textoRestaurar.replace(/\s+/g, " ").slice(0, 160))

  await aba(pa, "rascunho").click()
  await linha(pa, NOME_SEM).waitFor()
  const semPublicar = await linha(pa, NOME_SEM).getByRole("button", { name: `Publicar ${NOME_SEM}` }).count()
  const etiquetaSem = await linha(pa, NOME_SEM).getByTestId("sem-imagem").count()
  confere(B, "rascunho sem imagem: sem o botão Publicar, com a etiqueta \"Sem imagem\"", semPublicar === 0 && etiquetaSem === 1, `${semPublicar} | ${etiquetaSem}`)

  await linha(pa, NOME_P).getByRole("button", { name: `Excluir ${NOME_P}` }).click()
  const exc = await c.confirmarAcao(pa, "Excluir produto")
  await pa.waitForTimeout(1500)
  confere(B, "excluir o rascunho: sai do painel e do banco; o arquivo da imagem dele sai do Storage (fica a lápide na fila)",
    exc.ok && um(`SELECT count(*) FROM products WHERE id = '${P}'`) === "0" && !existe(caminhos[0]) &&
      naFila(caminhos[0]) === "lapide" && (await linha(pa, NOME_P).count()) === 0,
    `arquivo ${existe(caminhos[0]) ? "AINDA no Storage" : "removido"}`)
  P = null

  // --- 8. Celular ------------------------------------------------------------------------------------
  const cel = await c.admin({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  sessoes.push(cel)
  await cel.pa.goto(`${APP}/admin/produtos?situacao=arquivado`)
  await cel.pa.getByTestId("cartao-produto").filter({ hasText: NOME_PED }).first().waitFor()
  await print(cel.pa, "11-lista-celular-arquivados", { fullPage: true })
  const larguraOk = await cel.pa.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  confere(B, "celular: abas e ações do cartão cabem na tela (sem rolagem lateral)", larguraOk)
  await ctxV.close()
} finally {
  for (const s of sessoes) await s.sair().catch(() => {})
  apagarPedidos(CLIENTE)
  if (P) sql(`UPDATE products SET situacao = 'arquivado' WHERE id = '${P}' AND situacao = 'publicado'`)
  sql(`DELETE FROM product_options WHERE product_id IN (SELECT id FROM products WHERE category_id = '${CAT}');
       DELETE FROM products WHERE category_id = '${CAT}';
       DELETE FROM categories WHERE id = '${CAT}';`)
  // Arquivos que o teste enviou e ainda estejam no Storage local: pela API, com a service role.
  const sobras = arquivos().filter((a) => !antesDoTeste.has(a))
  if (sobras.length) {
    await fetch(`${c.status.API_URL}/storage/v1/object/essencia_arte`, {
      method: "DELETE",
      headers: { apikey: c.status.SERVICE_ROLE_KEY, Authorization: `Bearer ${c.status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: sobras }),
    }).catch(() => null)
  }
  // A fila e as lápides que o teste criou (só no banco local).
  const daRodada = sql("SELECT coalesce(string_agg(caminho, ','), '') FROM public.imagens_descartadas").split(",").filter((x) => x && !filaAntes.has(x))
  sql(`DELETE FROM public.imagens_descartadas WHERE caminho IN (${[...daRodada, "x"].map((a) => `'${a}'`).join(", ")})`)
  await c.browser.close()
}
process.exit(c.resumo())
