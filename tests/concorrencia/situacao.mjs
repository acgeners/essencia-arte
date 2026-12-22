#!/usr/bin/env node
// Corridas da onda 3 (migration 20261226000000; docs/MELHORIAS-PAINEL.md §8): a
// situação do produto (rascunho, publicado, arquivado) entre sessões de verdade.
//   1. a ordem das travas do catálogo: mudança de situação em andamento × gravação
//      do produto (salvar_produto) e × vínculos pela página de opções, nas duas
//      ordens: a segunda espera; nenhum impasse. A gravação com a versão de antes
//      da mudança de situação (tela aberta no rascunho) recebe EA009;
//   2. arquivar × comprar: com a compra em andamento, o arquivamento espera e o
//      pedido fica; com o arquivamento em andamento, a compra espera e é recusada
//      pela versão do catálogo (EA010); refeita com a versão nova, é recusada como
//      fora da loja; nenhum pedido do produto depois do arquivamento;
//   3. publicar × tirar a última imagem, nas duas ordens: a segunda espera e é
//      recusada (EA009 pela versão, ou a regra da tabela); nunca fica publicado
//      sem imagem;
//   4. publicar em duas telas com o mesmo estado conferido: a segunda espera e
//      recebe EA009 (a situação mudou);
//   5. excluir × comprar: a compra espera a exclusão e é recusada (EA010);
//   6. laço: seis sessões, em ordem aleatória, publicando, arquivando,
//      restaurando, trocando imagens e comprando: nenhum impasse, nenhum produto
//      publicado sem imagem e nenhum pedido de produto fora da loja;
//   7. reserva de imagens × referência nova ao mesmo arquivo, nas duas ordens: a
//      referência em andamento faz a reserva esperar e não reservar; a reserva em
//      andamento faz a referência esperar e ser recusada (imagem_removida).
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria produtos, uma
// categoria e pedidos próprios e apaga tudo no fim.
// Uso: pnpm test:concorrencia (ou node tests/concorrencia/situacao.mjs)
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { COM_VERSAO, apagarPedidos, brCode, codigo, esperandoTrava, esperar, hash, itemComInstantaneo, sleep, telefoneAleatorio } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"
confereBancoLocal()

const ADMIN = randomUUID()
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const COMO_SERVIDOR = `SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false); SET ROLE service_role;`
const NOME = "Corrida situação"
const CAT = randomUUID()
const OPCAO = randomUUID()
const IMG = (n) => `http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/products/corrida-situacao-${n}.webp`
const PRODUTOS = Array.from({ length: 4 }, () => randomUUID())
const [P, P2, P3, P4] = PRODUTOS

const situacaoDe = (p) => sql(`SELECT situacao FROM public.products WHERE id = '${p}'`)
const versaoDe = (p) => Number(sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${p}'`))
const catalogo = () => Number(sql("SELECT versao FROM public.catalogo_versao"))
const pedidosDe = (p) => Number(sql(`SELECT count(*) FROM public.order_items WHERE product_id = '${p}'`))
const resultado = (s) => s.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"
const sqlSituacao = (p, de, para, versao) => `SELECT 'R:situacao ' || public.alterar_situacao_produto('${p}', '${de}', '${para}', ${versao});`
const sqlSalvar = (p, dados, versao) => `SELECT 'R:salvar ' || public.salvar_produto('${p}', '${JSON.stringify(dados)}'::jsonb, '{}'::text[], ${versao ?? "NULL"});`
const sqlOpcao = (p) => `SELECT 'R:opcao ' || public.alterar_vinculos_da_opcao('${OPCAO}', ARRAY['${p}']::uuid[], '{}'::uuid[]);`
const sqlExcluir = (p, versao) => `SELECT public.excluir_produto('${p}', ${versao}); SELECT 'R:excluir';`
/** A compra de uma peça (preço 20, sem campos) como o servidor, com a versão do catálogo de agora ou a indicada. */
function sqlCompra(p, { versao = null } = {}) {
  const c = codigo()
  const item = itemComInstantaneo({ produtoId: p, preco: 20, linhaHash: hash(`linha:${randomUUID()}`) })
  const itens = `'${JSON.stringify([item]).replace(/'/g, "''")}'::jsonb`
  return `SELECT 'R:compra ' || public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 20, 0, 20, 10, 10, NULL, NULL, ${itens},
    '${hash(randomUUID())}', '${c}', '${brCode(c.replace("-", ""), 10)}', '${c.replace("-", "")}'${versao === null ? COM_VERSAO : `, p_catalogo_versao => ${versao}`});`
}

let falhas = 0
let total = 0
function confere(ok, titulo, detalhe) {
  total++
  if (!ok) falhas++
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}
/** A em andamento (transação aberta, já com as travas); B começa e tem de esperar; A termina. */
async function corrida(nomeA, papelA, sqlA, nomeB, papelB, sqlB) {
  const [a, b] = [sessao(nomeA), sessao(nomeB)]
  a.enviar(`BEGIN; ${papelA} ${sqlA}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; ${papelB} ${sqlB} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava(nomeB))
  a.enviar("COMMIT;")
  a.encerrar()
  b.encerrar()
  await Promise.all([a.fim, b.fim])
  return { bEsperou, a: resultado(a), b: resultado(b), saidaB: b.saida() }
}
/** Volta o produto a rascunho com uma imagem, pelo dono do banco (preparação). */
function preparar(p, situacao = "rascunho", imagens = [IMG(p.slice(0, 8))]) {
  sql(`UPDATE public.products SET situacao = 'arquivado' WHERE id = '${p}' AND situacao = 'publicado';
       UPDATE public.products SET situacao = 'rascunho' WHERE id = '${p}' AND situacao = 'arquivado';
       UPDATE public.products SET images = ARRAY[${imagens.map((i) => `'${i}'`).join(",")}]::text[] WHERE id = '${p}';
       ${situacao === "publicado" ? `UPDATE public.products SET situacao = 'publicado' WHERE id = '${p}';` : ""}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'corrida-o3-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Corrida situação', 'corrida-situacao-${CAT.slice(0, 8)}');
     INSERT INTO public.options (id, type, name, price, cor_hex) VALUES ('${OPCAO}', 'color', 'Corrida situação cor', 0, '#336699');
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images)
       VALUES ${PRODUTOS.map((p, i) => `('${p}', '${CAT}', 'Teste corrida situação ${i}', 20, public.personalizacao_padrao(), ARRAY['${IMG(p.slice(0, 8))}'])`).join(", ")};`)
sql(sessaoDeTeste(ADMIN))

try {
  // 1. Ordem das travas do catálogo.
  {
    preparar(P)
    const v = versaoDe(P)
    // Toda gravação do produto sobe a versão, inclusive a mudança de situação.
    const r = await corrida("o3-sit", COMO_ADMIN, sqlSituacao(P, "rascunho", "publicado", v), "o3-salvar", COMO_ADMIN, sqlSalvar(P, { name: "Teste corrida situação 0 (editado)" }, v))
    const r2 = await corrida("o3-salvar-2", COMO_ADMIN, sqlSalvar(P, { name: "Teste corrida situação 0" }, null), "o3-sit-2", COMO_ADMIN, sqlSituacao(P, "publicado", "arquivado", v + 2))
    const r3 = await corrida("o3-sit-3", COMO_ADMIN, sqlSituacao(P, "arquivado", "rascunho", v + 3), "o3-opcao", COMO_ADMIN, sqlOpcao(P))
    const r4 = await corrida("o3-opcao-2", COMO_ADMIN, sqlOpcao(P2), "o3-sit-4", COMO_ADMIN, sqlSituacao(P2, "rascunho", "arquivado", versaoDe(P2)))
    const impasse = /40P01|deadlock/i.test(r.saidaB + r2.saidaB + r3.saidaB + r4.saidaB)
    confere(r.bEsperou && r2.bEsperou && r3.bEsperou && r4.bEsperou && !impasse &&
        /R:situacao publicado/.test(r.a) && /EA009|alterado em outra tela/.test(r.b) && /R:salvar/.test(r2.a) && /R:situacao arquivado/.test(r2.b) &&
        /R:situacao rascunho/.test(r3.a) && /R:opcao/.test(r3.b) && /R:opcao/.test(r4.a) && /R:situacao arquivado/.test(r4.b) &&
        situacaoDe(P) === "rascunho" && situacaoDe(P2) === "arquivado",
      "ordem das travas: situação × gravação do produto e × vínculos da página de opções, nas duas ordens: a segunda espera, nenhum impasse; a gravação com a versão de antes da publicação (tela aberta no rascunho) recebe EA009",
      `esperou: ${[r, r2, r3, r4].map((x) => x.bEsperou).join("/")} | ${[r.b, r2.b, r3.b, r4.b].map((x) => x.slice(0, 40)).join(" ; ")}`)
  }

  // 2. Arquivar × comprar.
  {
    preparar(P, "publicado")
    let v = versaoDe(P)
    const r = await corrida("o3-compra", COMO_SERVIDOR, sqlCompra(P), "o3-arquiva", COMO_ADMIN, sqlSituacao(P, "publicado", "arquivado", v))
    const pedidosDepois = pedidosDe(P)
    confere(r.bEsperou && /R:compra/.test(r.a) && /R:situacao arquivado/.test(r.b) && pedidosDepois === 1,
      "arquivar com uma compra em andamento: o arquivamento espera a compra terminar, e o pedido fica",
      `esperou: ${r.bEsperou} | compra: ${r.a.slice(0, 40)} | arquivar: ${r.b.slice(0, 40)} | pedidos: ${pedidosDepois}`)

    preparar(P, "publicado")
    v = versaoDe(P)
    const versaoAntes = catalogo()
    const r2 = await corrida("o3-arquiva-2", COMO_ADMIN, sqlSituacao(P, "publicado", "arquivado", v), "o3-compra-2", COMO_SERVIDOR, sqlCompra(P, { versao: versaoAntes }))
    let refeita = ""
    try {
      sql(`${COMO_SERVIDOR} ${sqlCompra(P)}`)
      refeita = "(aceita)"
    } catch (e) {
      refeita = String(e.stderr ?? e).split("\n").filter((l) => /ERROR|HINT/.test(l)).join(" / ")
    }
    confere(r2.bEsperou && /R:situacao arquivado/.test(r2.a) && /EA010|cat[aá]logo mudou/i.test(r2.b) && /produto_indisponivel/.test(refeita) && pedidosDe(P) === 1,
      "comprar com um arquivamento em andamento: a compra espera e é recusada pela versão do catálogo (EA010); refeita com a versão nova, é recusada como fora da loja; nenhum pedido novo",
      `esperou: ${r2.bEsperou} | compra: ${r2.b.slice(0, 60)} | refeita: ${refeita.slice(0, 80)}`)
  }

  // 3. Publicar × tirar a última imagem, nas duas ordens.
  {
    preparar(P3)
    const v = versaoDe(P3)
    const r = await corrida("o3-tira", COMO_ADMIN, sqlSalvar(P3, { images: [] }, v), "o3-publica", COMO_ADMIN, sqlSituacao(P3, "rascunho", "publicado", v))
    const depois1 = situacaoDe(P3)
    preparar(P3)
    const v2 = versaoDe(P3)
    // Sem versão esperada (gravação direta): quem recusa é a regra da tabela.
    const r2 = await corrida("o3-publica-2", COMO_ADMIN, sqlSituacao(P3, "rascunho", "publicado", v2), "o3-tira-2", COMO_ADMIN, sqlSalvar(P3, { images: [] }, null))
    const depois2 = sql(`SELECT situacao || '|' || cardinality(images) FROM public.products WHERE id = '${P3}'`)
    const semImagem = Number(sql("SELECT count(*) FROM public.products WHERE situacao = 'publicado' AND NOT public.tem_imagem(images)"))
    confere(r.bEsperou && r2.bEsperou && /R:salvar/.test(r.a) && /EA009|alterado em outra tela/.test(r.b) && depois1 === "rascunho" &&
        /R:situacao publicado/.test(r2.a) && /23514|products_publicado_com_imagem/.test(r2.saidaB) && depois2 === "publicado|1" && semImagem === 0,
      "publicar × tirar a última imagem, nas duas ordens: a segunda espera e é recusada (EA009 pela versão; a regra da tabela); nunca fica publicado sem imagem",
      `1ª: ${r.b.slice(0, 50)} → ${depois1} | 2ª: ${r2.b.slice(0, 50)} → ${depois2} | publicados sem imagem: ${semImagem}`)
  }

  // 4. Publicar em duas telas com o mesmo estado conferido.
  {
    preparar(P4)
    const v = versaoDe(P4)
    const r = await corrida("o3-tela-1", COMO_ADMIN, sqlSituacao(P4, "rascunho", "publicado", v), "o3-tela-2", COMO_ADMIN, sqlSituacao(P4, "rascunho", "arquivado", v))
    confere(r.bEsperou && /R:situacao publicado/.test(r.a) && /EA009|alterado em outra tela/.test(r.b) && situacaoDe(P4) === "publicado",
      "duas telas com o mesmo estado conferido (rascunho): a segunda espera e recebe EA009 (a situação mudou); fica só a primeira",
      `segunda: ${r.b.slice(0, 70)}`)
  }

  // 5. Excluir × comprar.
  {
    const PX = randomUUID()
    sql(`INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao)
         VALUES ('${PX}', '${CAT}', 'Teste corrida situação excluir', 20, public.personalizacao_padrao(), ARRAY['${IMG("x")}'], 'publicado');
         UPDATE public.products SET situacao = 'arquivado' WHERE id = '${PX}';`)
    const versaoAntes = catalogo()
    const r = await corrida("o3-exclui", COMO_ADMIN, sqlExcluir(PX, versaoDe(PX)), "o3-compra-3", COMO_SERVIDOR, sqlCompra(PX, { versao: versaoAntes }))
    confere(r.bEsperou && /R:excluir/.test(r.a) && /EA010|cat[aá]logo mudou/i.test(r.b) && sql(`SELECT count(*) FROM public.products WHERE id = '${PX}'`) === "0",
      "excluir com uma compra chegando: a compra espera e é recusada (EA010); o produto sai",
      `compra: ${r.b.slice(0, 60)}`)
  }

  // 6. Laço: seis sessões em ordem aleatória, a partir dos quatro produtos publicados.
  {
    for (const p of PRODUTOS) preparar(p, "publicado")
    const acoes = []
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 6; k++) {
        const p = PRODUTOS[Math.floor(Math.random() * PRODUTOS.length)]
        const sorteio = Math.random()
        // Cada ação lê o estado na hora (sem versão esperada fixa): o objetivo é a
        // mistura de travas, não a conferência de tela (itens 3 e 4).
        if (sorteio < 0.2) acoes.push({ papel: COMO_SERVIDOR, q: sqlCompra(p) })
        else if (sorteio < 0.4) acoes.push({ papel: COMO_ADMIN, q: `SELECT 'R:imagens ' || public.salvar_produto('${p}', jsonb_build_object('images', CASE WHEN random() < 0.5 THEN '[]'::jsonb ELSE '["${IMG(`laco-${i}-${k}`)}"]'::jsonb END), '{}'::text[]);` })
        else if (sorteio < 0.6) acoes.push({ papel: COMO_ADMIN, q: `SELECT 'R:opcao ' || public.alterar_vinculos_da_opcao('${OPCAO}', ARRAY['${p}']::uuid[], '{}'::uuid[]);` })
        else {
          const [de, para] = [["rascunho", "publicado"], ["publicado", "arquivado"], ["arquivado", "rascunho"], ["rascunho", "arquivado"]][Math.floor(Math.random() * 4)]
          acoes.push({ papel: COMO_ADMIN, q: `SELECT 'R:situacao ' || public.alterar_situacao_produto('${p}', '${de}', '${para}', (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = '${p}'));` })
        }
      }
    }
    const marca = sql("SELECT now()")
    const sessoes = Array.from({ length: 6 }, (_, i) => sessao(`o3-laco-${i}`))
    // Um erro esperado (transição, imagem, fora da loja, EA009) não encerra a sessão.
    sessoes.forEach((s) => s.enviar("\\set ON_ERROR_STOP off"))
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 6; i++) {
        const a = acoes[i * 6 + k]
        // Cada ação numa transação própria (com erro, o COMMIT desfaz).
        sessoes[i].enviar(`BEGIN; ${a.papel} ${a.q} COMMIT; RESET ROLE;`)
      }
      await sleep(30)
    }
    sessoes.forEach((s) => s.encerrar())
    await Promise.all(sessoes.map((s) => s.fim))
    const saidas = sessoes.map((s) => s.saida()).join("\n")
    const impasses = (saidas.match(/40P01|deadlock/gi) ?? []).length
    const semImagem = Number(sql("SELECT count(*) FROM public.products WHERE situacao = 'publicado' AND NOT public.tem_imagem(images)"))
    // Toda compra aceita gravou exatamente um item (nada pela metade). A recusa de
    // produto fora da loja sob a trava da versão está nos itens 2 e 5.
    const aceitas = (saidas.match(/R:compra/g) ?? []).length
    const gravadas = Number(sql(`SELECT count(*) FROM public.order_items i JOIN public.orders o ON o.id = i.order_id WHERE o.customer_name = '${NOME}' AND o.created_at >= '${marca}'`))
    // Sob disputa, muitas compras recebem EA010 (a versão mudou durante a espera): é o
    // comportamento certo (o app revalida); compra × situação está nos itens 2 e 5.
    confere(impasses === 0 && semImagem === 0 && aceitas === gravadas,
      "laço: seis sessões em ordem aleatória (compras, imagens, vínculos e situação): nenhum impasse, nenhum publicado sem imagem, cada compra aceita gravou um pedido",
      `impasses: ${impasses} | publicados sem imagem: ${semImagem} | compras aceitas: ${aceitas} | gravadas: ${gravadas}`)
  }

  // 7. Reserva de imagens × referência nova ao mesmo arquivo.
  {
    const P7 = randomUUID()
    const X = "products/corrida-situacao-x7.webp"
    const URL_X = `http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/${X}`
    sql(`INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images)
           VALUES ('${P7}', '${CAT}', 'Teste corrida situação reserva', 20, public.personalizacao_padrao(), ARRAY['${IMG("r7")}']);
         INSERT INTO public.imagens_descartadas (caminho, motivo) VALUES ('${X}', 'retirada');`)
    const sqlReservar = `SELECT 'R:reserva ' || coalesce(string_agg(caminho, ','), '') FROM public.reservar_imagens_para_remocao(100);`
    const sqlReferenciar = `SELECT 'R:salvar ' || public.salvar_produto('${P7}', '${JSON.stringify({ images: [IMG("r7"), URL_X] })}'::jsonb, '{}'::text[], NULL);`
    const estadoX = () => sql(`SELECT coalesce((SELECT CASE WHEN removida_em IS NOT NULL THEN 'removida' WHEN reservada_em IS NOT NULL THEN 'reservada' ELSE 'livre' END
                                 FROM public.imagens_descartadas WHERE caminho = '${X}'), 'fora da fila') || '|' ||
                               (SELECT cardinality(images) FROM public.products WHERE id = '${P7}')`)
    // a) Referência em andamento: a reserva espera; depois, o arquivo está em uso e não é reservado.
    const a = await corrida("o3-referencia", COMO_ADMIN, sqlReferenciar, "o3-reserva", COMO_SERVIDOR, sqlReservar)
    const depoisA = estadoX()
    // b) Volta para a fila (sai do produto); a reserva em andamento faz a referência esperar e ser recusada.
    sql(`UPDATE public.products SET images = ARRAY['${IMG("r7")}'] WHERE id = '${P7}'`)
    const b = await corrida("o3-reserva-2", COMO_SERVIDOR, sqlReservar, "o3-referencia-2", COMO_ADMIN, sqlReferenciar)
    const depoisB = estadoX()
    confere(a.bEsperou && /R:salvar/.test(a.a) && !new RegExp(X).test(a.b) && depoisA === "fora da fila|2" &&
        b.bEsperou && new RegExp(X).test(b.a) && /imagem_removida|em remoção/.test(b.saidaB) && depoisB === "reservada|1",
      "reserva de imagens × referência nova, nas duas ordens: referência em andamento → a reserva espera e não reserva o arquivo em uso; reserva em andamento → a referência espera e é recusada",
      `a) ${a.b.slice(0, 60)} → ${depoisA} | b) ${b.saidaB.split("\n").find((l) => /ERROR/.test(l))?.slice(0, 70)} → ${depoisB}`)
  }
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM public.product_options WHERE product_id IN (${PRODUTOS.map((p) => `'${p}'`).join(", ")}) OR option_id = '${OPCAO}';
       DELETE FROM public.products WHERE category_id = '${CAT}';
       DELETE FROM public.imagens_descartadas WHERE caminho LIKE 'products/corrida-situacao-%';
       DELETE FROM public.options WHERE id = '${OPCAO}';
       DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

console.log(`\n${total - falhas} de ${total} corridas da onda 3 passaram.`)
process.exit(falhas > 0 ? 1 : 0)
