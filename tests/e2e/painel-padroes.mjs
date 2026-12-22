#!/usr/bin/env node
// Onda 4 (docs/MELHORIAS-PAINEL.md §9): padrão de personalização por categoria, no
// painel e na loja. Contra o app e o banco LOCAIS.
//   1. categorias: criar o padrão a partir de um produto, com a escolha explícita de
//      ele seguir (o botão só habilita depois da escolha, e o resumo diz o que
//      acontece); o editor do padrão abre;
//   2. seguidor: a personalização fica só para leitura (abre e mostra, não edita),
//      com "Editar o padrão" e "Tornar independente";
//   3. adoção com a prévia (campos iguais; opção que passa a ser oferecida); a sacola
//      montada antes da adoção finaliza sem peça a revisar (ids preservados);
//   4. gravação do padrão: a confirmação mostra o efeito em cada seguidor (rascunho
//      e publicado); aplicada aos dois;
//   5. adoção de um arquivado com um campo próprio: a prévia mostra o que sai;
//   6. lista de produtos (etiquetas "Padrão" e "Própria") e criação seguindo o
//      padrão (três caminhos; o novo nasce seguindo, com os ids do padrão);
//   7. página de opções: o vínculo de um seguidor aparece sem poder mudar;
//   8. prévia desatualizada: o padrão muda em outra tela; a adoção é recusada na
//      janela, e nada muda;
//   9. tornar independente: volta a ser editável, com a mesma personalização;
//  10. remover o padrão: os seguidores ficam independentes, com o que têm;
//  11. "Onde é usada" e "Desativar" de uma opção usada só por um padrão sem
//      seguidores: o padrão aparece (com o link), sem contar como produto;
//  12. exclusão de categoria com a confirmação desatualizada: outra aba cria o padrão
//      depois que a lista abriu; a exclusão é recusada na janela, e a categoria e o
//      padrão ficam; recarregada, a confirmação cita o padrão, e os dois saem juntos;
//  13. categorias no celular.
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:padroes
// Capturas de tela (opcional): PRINTS=/pasta pnpm test:padroes
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import * as c from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"
import { apagarPedidos } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

const { sql, um, APP, confere } = c
const B = "padrão"
const PRINTS = process.env.PRINTS ?? null
if (PRINTS) mkdirSync(PRINTS, { recursive: true })
const print = async (p, nome, opcoes = {}) => { if (PRINTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${PRINTS}/${nome}.png`, ...opcoes }) } }

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const CAT_V = randomUUID()
const NOME_CAT_V = `Vazia O4 ${RODADA}`
const NOME_CAT = `Vitrine O4 ${RODADA}`
const [A, PB, PC] = [randomUUID(), randomUUID(), randomUUID()]
const NOME_A = `Origem O4 ${RODADA}`
const NOME_B = `Publicado O4 ${RODADA}`
const NOME_C = `Arquivado O4 ${RODADA}`
const NOME_NOVO = `Novo O4 ${RODADA}`
const CLIENTE = `Cliente O4 ${RODADA}`
const [COR1, COR2, GLITTER, EXCLUSIVA] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const NOME_EXCLUSIVA = `Só do padrão O4 ${RODADA}`
const NOME_COR1 = `Rosa O4 ${RODADA}`
const NOME_COR2 = `Azul O4 ${RODADA}`
const ids = (p) => um(`SELECT string_agg(c->>'id', ',' ORDER BY n) FROM products, jsonb_array_elements(personalizacao->'campos') WITH ORDINALITY x(c, n) WHERE id = '${p}'`)
const conteudo = (p) => um(`SELECT md5((personalizacao - 'versao')::text) FROM products WHERE id = '${p}'`)
const segue = (p) => um(`SELECT count(*) FROM padrao_seguidores WHERE produto = '${p}'`) === "1"
const rotulo = (p, legado) => um(`SELECT c->>'rotulo' FROM products, jsonb_array_elements(personalizacao->'campos') c WHERE id = '${p}' AND c->>'legado' = '${legado}'`)
const campoDe = (p, legado) => um(`SELECT c->>'id' FROM products, jsonb_array_elements(personalizacao->'campos') c WHERE id = '${p}' AND c->>'legado' = '${legado}'`)
const vinculos = (p) => um(`SELECT coalesce(string_agg(o.name, ',' ORDER BY o.name), '') FROM product_options po JOIN options o ON o.id = po.option_id WHERE po.product_id = '${p}' AND o.type IN ('color', 'glitter')`)
const linhaCategoria = (p) => p.getByTestId("linha-categoria").filter({ hasText: NOME_CAT }).first()
const janela = (p) => p.getByRole("dialog").last()

const sessoes = []
try {
  // Três produtos da categoria com a configuração inicial (ids próprios). C tem também um campo próprio.
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', '${NOME_CAT}', 'vitrine-o4-${RODADA}');
       INSERT INTO options (id, name, type, price, is_active, cor_hex) VALUES
         ('${COR1}', '${NOME_COR1}', 'color', 0, true, '#F4C2C2'), ('${COR2}', '${NOME_COR2}', 'color', 0, true, '#5DADE2'),
         ('${GLITTER}', 'Prata O4 ${RODADA}', 'glitter', 0, true, NULL);
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao) VALUES
         ('${A}', '${CAT}', '${NOME_A}', 30, public.personalizacao_padrao(), '{}', 'rascunho'),
         ('${PB}', '${CAT}', '${NOME_B}', 25, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado'),
         ('${PC}', '${CAT}', '${NOME_C}', 20, (SELECT jsonb_set(p, '{campos}', (p->'campos') || jsonb_build_array(jsonb_build_object(
             'id', gen_random_uuid(), 'tipo', 'texto', 'rotulo', 'Frase', 'obrigatorio', false, 'limite', 30, 'preco', 0, 'ativo', true)))
             FROM (SELECT public.personalizacao_padrao() p) x), '{}', 'arquivado');
       INSERT INTO product_options (product_id, option_id) VALUES
         ('${A}', '${COR1}'), ('${A}', '${COR2}'), ('${A}', '${GLITTER}'), ('${PB}', '${COR1}'), ('${PB}', '${GLITTER}'), ('${PC}', '${COR1}');`)

  const sessao = await c.admin({ viewport: { width: 1366, height: 900 } })
  sql(sessaoDeTeste(sessao.id))
  sessoes.push(sessao)
  const { pa } = sessao

  // --- 1. Criar o padrão a partir de um produto ---------------------------------------------
  await pa.goto(`${APP}/admin/categorias`)
  await linhaCategoria(pa).getByRole("button", { name: "Criar padrão" }).click()
  await janela(pa).waitFor()
  await pa.selectOption("#produto-do-padrao", A)
  const desabilitadoAntes = await janela(pa).getByRole("button", { name: "Criar padrão" }).isDisabled()
  await janela(pa).getByText("Sim, passa a seguir").click()
  const resumoCriar = await pa.getByTestId("resumo-criar-padrao").innerText()
  await print(pa, "01-criar-padrao-escolha-explicita")
  const idsDeA = ids(A)
  await Promise.all([pa.waitForURL(/\/admin\/categorias\/[0-9a-f-]{36}\/personalizacao$/), janela(pa).getByRole("button", { name: "Criar padrão" }).click()])
  await pa.getByTestId("explicacao-padrao").waitFor()
  const explicacao = await pa.getByTestId("explicacao-padrao").innerText()
  await print(pa, "02-editor-do-padrao")
  confere(B, "criar a partir de um produto: o botão só habilita depois da escolha explícita; o resumo diz que ele passa a seguir; o padrão nasce com os campos dele (mesmos ids), e ele o segue",
    desabilitadoAntes && new RegExp(`"${NOME_A}" passa a seguir o padrão`).test(resumoCriar) &&
      um(`SELECT string_agg(c->>'id', ',' ORDER BY n) FROM padroes_personalizacao, jsonb_array_elements(personalizacao->'campos') WITH ORDINALITY x(c, n) WHERE categoria = '${CAT}'`) === idsDeA &&
      segue(A) && /Seguem agora: 1 de 3 produtos/.test(explicacao),
    `${resumoCriar.replace(/\s+/g, " ").slice(0, 140)} | ${explicacao.slice(0, 120)}`)

  // --- 2. Seguidor: só leitura ------------------------------------------------------------------
  await pa.goto(`${APP}/admin/produtos/${A}/personalizacao`)
  await pa.getByTestId("aviso-segue-padrao").waitFor()
  const salvarVisivel = await pa.getByRole("button", { name: "Salvar", exact: true }).count()
  const glitterA = pa.locator('section[aria-label="Campo Glitter"]')
  await glitterA.getByRole("button", { name: "Ver" }).first().click()
  const rotuloDesabilitado = await pa.locator(`#rotulo-${campoDe(A, "glitter")}`).isDisabled()
  await print(pa, "03-seguidor-somente-leitura")
  confere(B, "seguidor: aviso com \"Editar o padrão\" e \"Tornar independente\"; sem Salvar; o campo abre para ver, sem editar",
    salvarVisivel === 0 && rotuloDesabilitado && (await pa.getByRole("link", { name: "Editar o padrão" }).count()) === 1 &&
      (await pa.getByRole("button", { name: "Tornar independente" }).count()) === 1,
    `salvar: ${salvarVisivel} | rótulo desabilitado: ${rotuloDesabilitado}`)

  // --- 3. Adoção com a prévia; sacola montada antes continua válida --------------------------------
  const idsDeB = ids(PB)
  const respostas = { [campoDe(PB, "cores")]: { escolhas: [COR1] }, [campoDe(PB, "nome")]: { texto: "Ana" } }
  const pecaDeB = {
    id: randomUUID(), displayName: `${NOME_CAT} – ${NOME_B}`, categoryName: NOME_CAT, imageSrc: null, totalPrice: 27, productionDays: { min: 3, max: 5 },
    wizardState: { step: 3, categorySlug: `vitrine-o4-${RODADA}`, productId: PB, modelId: null, respostas, idempotencyKey: "validacao", productDrafts: {}, hasHydrated: true },
  }
  await pa.goto(`${APP}/admin/produtos/${PB}/personalizacao`)
  await pa.getByTestId("aviso-padrao-disponivel").getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("previa-adocao").waitFor()
  const previaB = await pa.getByTestId("previa-adocao").innerText()
  const mantidosB = await pa.getByTestId("adocao-mantido").innerText()
  const saemB = await pa.getByTestId("adocao-removido").count()
  const opcoesB = await pa.getByTestId("adocao-opcoes").innerText()
  await print(pa, "04-adocao-previa")
  await janela(pa).getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("aviso-segue-padrao").waitFor()
  confere(B, "adoção: a prévia mostra os cinco campos iguais e a opção que passa a ser oferecida; confirmada, os ids do produto ficam, e as opções são as do padrão",
    /\(5\)/.test(mantidosB) && new RegExp(`Passam a ser oferecidas: ${NOME_COR2}`).test(opcoesB) && saemB === 0 &&
      segue(PB) && ids(PB) === idsDeB && vinculos(PB) === [NOME_COR2, `Prata O4 ${RODADA}`, NOME_COR1].sort((x, y) => x.localeCompare(y)).join(","),
    previaB.replace(/\s+/g, " ").slice(0, 220))

  const ctxS = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const ps = await c.aba(ctxS)
  await c.prepararSacola(ps, [pecaDeB])
  await ps.locator('button[title="Minha Sacola"]').first().click()
  await ps.getByRole("button", { name: "Finalizar Pedido" }).click()
  if (!(await ps.getByTestId("checkout-demonstracao").count())) {
    await ps.fill("#cart-name", CLIENTE)
    await ps.fill("#cart-phone", "11900000004")
  }
  await ps.getByRole("button", { name: /Confirmar/ }).click()
  const fim = await Promise.race([
    ps.getByTestId("peca-a-revisar").waitFor({ timeout: 30000 }).then(() => "revisar"),
    ps.getByTestId("prazo-pagamento").waitFor({ timeout: 30000 }).then(() => "pedido"),
    ps.getByTestId("pagamento-indisponivel").waitFor({ timeout: 30000 }).then(() => "pedido"),
    ps.getByTestId("pix-oculto-demonstracao").waitFor({ timeout: 30000 }).then(() => "pedido"),
  ]).catch(() => "nada")
  await print(ps, "05-sacola-antes-da-adocao-finalizada")
  confere(B, "sacola montada antes da adoção (respostas pelos ids do produto): finaliza sem peça a revisar", fim === "pedido", fim)
  await ctxS.close()

  // --- 4. Gravação do padrão: o efeito em cada seguidor --------------------------------------------
  await pa.goto(`${APP}/admin/categorias/${CAT}/personalizacao`)
  const glitterP = pa.locator('section[aria-label="Campo Glitter"]')
  await glitterP.getByRole("button", { name: "Editar" }).first().click()
  await pa.fill(`#rotulo-${campoDe(A, "glitter")}`, "Brilho")
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByTestId("efeito-nos-seguidores").waitFor()
  const efeito = await pa.getByTestId("confirmacao").innerText()
  await print(pa, "06-gravar-padrao-efeito-nos-seguidores")
  const [vA, vB] = [um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${A}'`), um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${PB}'`)]
  await c.responderConfirmacao(pa, "Salvar e aplicar")
  await pa.getByText("Tudo salvo").waitFor()
  confere(B, "gravar o padrão: a confirmação lista cada seguidor (rascunho e publicado) e o que muda; aplicado aos dois, com a versão de cada um subindo",
    /2 produtos mudam/.test(efeito) && efeito.includes(NOME_A) && efeito.includes(NOME_B) && /rascunho/.test(efeito) && /publicado/.test(efeito) &&
      rotulo(A, "glitter") === "Brilho" && rotulo(PB, "glitter") === "Brilho" &&
      Number(um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${A}'`)) === Number(vA) + 1 &&
      Number(um(`SELECT personalizacao->>'versao' FROM products WHERE id = '${PB}'`)) === Number(vB) + 1,
    efeito.replace(/\s+/g, " ").slice(0, 220))

  // --- 5. Adoção de um arquivado com um campo próprio ------------------------------------------------
  await pa.goto(`${APP}/admin/produtos/${PC}/personalizacao`)
  await pa.getByTestId("aviso-padrao-disponivel").getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("previa-adocao").waitFor()
  const previaC = await pa.getByTestId("previa-adocao").innerText()
  const mudamC = await pa.getByTestId("adocao-alterado").innerText()
  const saemC = await pa.getByTestId("adocao-removido").innerText()
  await print(pa, "07-adocao-arquivado-campo-que-sai")
  await janela(pa).getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("aviso-segue-padrao").waitFor()
  confere(B, "adoção de um arquivado: a prévia mostra o campo que muda (Glitter → Brilho) e o próprio que sai (Frase); confirmada, segue o padrão",
    /\(1\)/.test(mudamC) && /Brilho/.test(mudamC) && /\(1\)/.test(saemC) && /Frase/.test(saemC) && segue(PC) && rotulo(PC, "glitter") === "Brilho",
    previaC.replace(/\s+/g, " ").slice(0, 240))

  // --- 6. Lista de produtos e criação seguindo o padrão ------------------------------------------------
  await pa.goto(`${APP}/admin/produtos?situacao=publicado`)
  const etiqueta = await pa.getByTestId("linha-produto").filter({ hasText: NOME_B }).first().getByTestId("heranca-produto").innerText()
  await print(pa, "08-lista-etiqueta-padrao")
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  await pa.fill("#name", NOME_NOVO)
  await pa.fill("#basePrice", "18,00")
  await pa.selectOption("#product-category", CAT)
  await pa.getByTestId("modo-personalizacao").waitFor()
  const modos = await pa.getByTestId("modo-personalizacao").innerText()
  await print(pa, "09-criacao-tres-caminhos")
  await Promise.all([pa.waitForURL(/\/personalizacao$/), pa.getByRole("button", { name: "Salvar" }).click()])
  const NOVO = pa.url().match(/produtos\/([0-9a-f-]{36})\/personalizacao/)?.[1]
  await pa.getByTestId("aviso-segue-padrao").waitFor()
  confere(B, "lista: etiqueta \"Padrão\" no seguidor; criação numa categoria com padrão oferece os três caminhos; o novo nasce seguindo, com os ids do padrão",
    etiqueta === "Padrão" && /Seguir o padrão da categoria \(recomendado\)/.test(modos) && /Copiar o padrão e editar à parte/.test(modos) &&
      /Começar sem personalização/.test(modos) && !!NOVO && segue(NOVO) && ids(NOVO) === ids(A),
    `${etiqueta} | ${modos.replace(/\s+/g, " ").slice(0, 120)}`)

  // --- 7. Página de opções: o vínculo do seguidor só pelo padrão ----------------------------------------
  await pa.goto(`${APP}/admin/opcoes`)
  await pa.locator("tr").filter({ hasText: NOME_COR1 }).first().getByRole("button", { name: /produtos?$/ }).click()
  await janela(pa).waitFor()
  const doSeguidor = janela(pa).getByTestId("produto-segue-padrao").filter({ hasText: NOME_B })
  const travado = await doSeguidor.locator("input[type=checkbox]").isDisabled()
  const textoTravado = await doSeguidor.innerText()
  await print(pa, "10-opcoes-vinculo-do-seguidor")
  await janela(pa).getByRole("button", { name: "Cancelar" }).click()
  confere(B, "página de opções: o vínculo de um seguidor aparece marcado e sem poder mudar, com o caminho para o padrão",
    travado && new RegExp(`segue o padrão de "${NOME_CAT}"`).test(textoTravado), textoTravado)

  // --- 8. Prévia desatualizada: o padrão muda em outra tela ----------------------------------------------
  await pa.goto(`${APP}/admin/produtos/${PB}/personalizacao`)
  await pa.getByRole("button", { name: "Tornar independente" }).click()
  await c.confirmarAcao(pa, "Tornar independente")
  await pa.getByTestId("aviso-padrao-disponivel").waitFor()
  const conteudoB = conteudo(PB)
  await pa.getByTestId("aviso-padrao-disponivel").getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("previa-adocao").waitFor()
  // Outra tela grava o padrão (a versão sobe) enquanto a prévia está aberta.
  sql(`SELECT set_config('request.jwt.claims', '{"sub":"${sessao.id}","role":"authenticated","aal":"aal2","session_id":"${sessao.id}"}', false); SET ROLE authenticated;
       SELECT public.salvar_padrao('${CAT}', jsonb_set(personalizacao, '{versao}', to_jsonb((personalizacao->>'versao')::int + 1)), '{}'::uuid[], '{}'::uuid[], (personalizacao->>'versao')::int)
         FROM public.padroes_personalizacao WHERE categoria = '${CAT}';`)
  await janela(pa).getByRole("button", { name: "Seguir o padrão" }).click()
  await pa.getByTestId("erro-adocao").waitFor()
  const erroAdocao = await pa.getByTestId("erro-adocao").innerText()
  await print(pa, "11-adocao-previa-desatualizada")
  confere(B, "tornar independente e, com a prévia aberta, o padrão muda em outra tela: a adoção é recusada na janela (recarregar), e nada muda",
    /mudou em outra tela/.test(erroAdocao) && /Recarregar/.test(erroAdocao) && !segue(PB) && conteudo(PB) === conteudoB, erroAdocao.replace(/\s+/g, " "))
  await janela(pa).getByRole("button", { name: "Cancelar" }).click()

  // --- 9. Independente: editável, com a mesma personalização -----------------------------------------------
  await pa.reload()
  await pa.getByRole("button", { name: "Salvar", exact: true }).waitFor()
  await print(pa, "12-independente-editavel")
  confere(B, "independente: volta a ser editável (Salvar, Copiar e Adicionar campo), com a personalização que tinha",
    (await pa.getByTestId("adicionar-campo").count()) === 1 && (await pa.getByRole("button", { name: "Copiar de outro produto" }).count()) === 1 &&
      ids(PB) === idsDeB && rotulo(PB, "glitter") === "Brilho")

  // --- 10. Remover o padrão --------------------------------------------------------------------------------
  const antesA = conteudo(A)
  await pa.goto(`${APP}/admin/categorias`)
  await linhaCategoria(pa).getByRole("button", { name: "Remover" }).click()
  const textoRemover = await pa.getByTestId("confirmacao").innerText()
  await print(pa, "13-remover-padrao")
  const removido = await c.confirmarAcao(pa, "Remover padrão")
  confere(B, "remover o padrão: a janela diz quantos seguem e que ficam independentes com o que têm; removido, eles continuam iguais",
    removido.ok && /3 produtos seguem/.test(textoRemover) && /independentes/.test(textoRemover) &&
      um(`SELECT count(*) FROM padroes_personalizacao WHERE categoria = '${CAT}'`) === "0" && !segue(A) && !segue(PC) && conteudo(A) === antesA,
    textoRemover.replace(/\s+/g, " ").slice(0, 200))

  // --- 11. Opção usada só por um padrão sem seguidores ------------------------------------------------------
  sql(`INSERT INTO options (id, name, type, price, is_active, cor_hex) VALUES ('${EXCLUSIVA}', '${NOME_EXCLUSIVA}', 'color', 0, true, '#123456');
       SELECT set_config('request.jwt.claims', '{"sub":"${sessao.id}","role":"authenticated","aal":"aal2","session_id":"${sessao.id}"}', false); SET ROLE authenticated;
       SELECT public.salvar_padrao('${CAT}', '${JSON.stringify({ formato: 1, versao: 1, campos: [{ id: randomUUID(), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 1, ativo: true }] })}'::jsonb,
         ARRAY['${EXCLUSIVA}']::uuid[], '{}'::uuid[], NULL);`)
  await pa.goto(`${APP}/admin/opcoes`)
  const linhaExclusiva = pa.locator("tr").filter({ hasText: NOME_EXCLUSIVA }).first()
  await linhaExclusiva.getByRole("button", { name: `Onde ${NOME_EXCLUSIVA} é usada` }).click()
  await pa.getByTestId("contagem-de-usos").waitFor()
  const onde = await janela(pa).innerText()
  const link = await janela(pa).getByRole("link", { name: "Padrão da categoria" }).getAttribute("href")
  await print(pa, "15-onde-e-usada-padrao-sem-seguidores")
  await janela(pa).getByRole("button", { name: "Fechar" }).first().click()
  await linhaExclusiva.getByTitle("Desativar").click()
  const desativar = await pa.getByTestId("confirmacao").innerText()
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Cancelar", exact: true }).click()
  confere(B, "opção usada só por um padrão sem seguidores: \"Onde é usada\" mostra o padrão (com o link para o editor), sem contá-lo como produto; desativar explica que nenhum produto a oferece e que ela está no padrão",
    /Usada no padrão de 1 categoria/.test(onde) && link === `/admin/categorias/${CAT}/personalizacao` &&
      /Nenhum produto a oferece na loja agora/.test(desativar) && /padrão de 1 categoria/.test(desativar) &&
      um(`SELECT is_active::text FROM options WHERE id = '${EXCLUSIVA}'`) === "true",
    `${onde.replace(/\s+/g, " ").slice(0, 160)} | ${desativar.replace(/\s+/g, " ").slice(0, 160)}`)

  // --- 12. Exclusão de categoria com a confirmação desatualizada ----------------------------------------------
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT_V}', '${NOME_CAT_V}', 'vazia-o4-${RODADA}')`)
  await pa.goto(`${APP}/admin/categorias`)
  const linhaV = pa.getByTestId("linha-categoria").filter({ hasText: NOME_CAT_V }).first()
  await linhaV.waitFor()
  // Outra aba cria o padrão da categoria depois que a lista abriu (ela ainda mostra "Sem padrão").
  sql(`SELECT set_config('request.jwt.claims', '{"sub":"${sessao.id}","role":"authenticated","aal":"aal2","session_id":"${sessao.id}"}', false); SET ROLE authenticated;
       SELECT public.salvar_padrao('${CAT_V}', '{"formato": 1, "versao": 1, "campos": []}'::jsonb, '{}'::uuid[], '{}'::uuid[], NULL);`)
  await linhaV.getByTitle("Excluir").first().click()
  const textoVelho = await pa.getByTestId("confirmacao").innerText()
  const recusa = await c.confirmarAcao(pa, "Excluir categoria")
  const ficaram = um(`SELECT (SELECT count(*) FROM categories WHERE id = '${CAT_V}') || '|' || (SELECT count(*) FROM padroes_personalizacao WHERE categoria = '${CAT_V}')`)
  await pa.reload()
  await pa.getByTestId("linha-categoria").filter({ hasText: NOME_CAT_V }).first().getByTitle("Excluir").first().click()
  const textoNovo = await pa.getByTestId("confirmacao").innerText()
  await print(pa, "16-excluir-categoria-com-padrao")
  const excluida = await c.confirmarAcao(pa, "Excluir categoria")
  const sairam = um(`SELECT (SELECT count(*) FROM categories WHERE id = '${CAT_V}') || '|' || (SELECT count(*) FROM padroes_personalizacao WHERE categoria = '${CAT_V}')`)
  confere(B, "excluir categoria: com o padrão criado em outra aba depois de a lista abrir, a exclusão é recusada (a categoria e o padrão ficam); recarregada, a confirmação cita o padrão e os dois saem juntos",
    !/padrão/.test(textoVelho) && !recusa.ok && /mudou em outra tela/.test(recusa.msg) && ficaram === "1|1" &&
      /junto com o padrão de personalização/.test(textoNovo) && excluida.ok && sairam === "0|0",
    `${recusa.msg} | ${ficaram} | ${textoNovo.replace(/\s+/g, " ").slice(0, 120)} | ${sairam}`)

  // --- 13. Categorias no celular ----------------------------------------------------------------------------
  const cel = await c.admin({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  sessoes.push(cel)
  await cel.pa.goto(`${APP}/admin/categorias`)
  const cartao = cel.pa.locator("article").filter({ hasText: NOME_CAT }).first()
  await cartao.getByTestId("padrao-da-categoria").waitFor()
  await cartao.scrollIntoViewIfNeeded()
  await print(cel.pa, "14-categorias-celular")
  confere(B, "categorias no celular: a personalização da categoria no cartão (padrão, campos e quantos seguem)", /Padrão · 1 campo · 0 de 4 seguem/.test(await cartao.innerText()), (await cartao.innerText()).replace(/\s+/g, " ").slice(0, 160))
} finally {
  for (const s of sessoes) await s.sair().catch(() => null)
  apagarPedidos(CLIENTE)
  sql(`DELETE FROM products WHERE category_id = '${CAT}';
       DELETE FROM padroes_personalizacao WHERE categoria IN ('${CAT}', '${CAT_V}');
       DELETE FROM categories WHERE id IN ('${CAT}', '${CAT_V}');
       DELETE FROM options WHERE id IN ('${COR1}', '${COR2}', '${GLITTER}', '${EXCLUSIVA}');`)
  await c.browser.close()
}
process.exit(c.resumo())
