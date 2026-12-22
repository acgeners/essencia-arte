#!/usr/bin/env node
// Corridas da onda 4 (migration 20261227000000; docs/MELHORIAS-PAINEL.md §9): o
// padrão de personalização por categoria entre sessões de verdade.
//   1. gravação do padrão × compra de um seguidor, nas duas ordens: com a compra em
//      andamento, a gravação espera e o pedido fica; com a gravação em andamento, a
//      compra espera e é recusada pela versão do catálogo (EA010);
//   2. gravação do padrão × adoção com a versão da prévia, nas duas ordens: a adoção
//      que chega depois da gravação recebe EA009 (o padrão mudou); a gravação que
//      chega depois da adoção propaga também para o produto que acabou de aderir;
//   3. gravação do padrão × gravação do seguidor (tela aberta antes), nas duas
//      ordens: a segunda espera; a tela com a versão de antes recebe EA009;
//   4. gravação do padrão × página de opções: vincular a um seguidor espera e é
//      recusado (EA012); vincular a um independente em andamento faz a gravação do
//      padrão esperar, e as duas valem;
//   5. tornar independente × gravação do padrão: a gravação espera e não mexe mais
//      no produto que saiu;
//   6. laço: seis sessões em ordem aleatória (gravação do padrão, adoção, tornar
//      independente, dados próprios, compras e vínculos): nenhum impasse, e no fim
//      todo seguidor tem a configuração derivada do padrão e os vínculos dele.
//   7. exclusão de categoria × criação do padrão, nas duas ordens: com a criação em
//      andamento, a exclusão (de uma tela que não viu o padrão) espera e é recusada
//      (EA009), e os dois ficam; com a exclusão em andamento, a criação espera e não
//      acha mais a categoria;
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria uma categoria, o
// padrão, produtos, opções e pedidos próprios e apaga tudo no fim.
// Uso: pnpm test:concorrencia (ou node tests/concorrencia/padroes.mjs)
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { COM_VERSAO, apagarPedidos, brCode, codigo, esperandoTrava, esperar, hash, itemComInstantaneo, sleep, telefoneAleatorio } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"
confereBancoLocal()

const ADMIN = randomUUID()
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const COMO_SERVIDOR = `SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false); SET ROLE service_role;`
const NOME = "Corrida padrão"
const CAT = randomUUID()
const [CAT2, CAT3] = [randomUUID(), randomUUID()]
const COR = randomUUID()
const COR2 = randomUUID()
const IMG = "http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/products/corrida-padrao.webp"
const PRODUTOS = Array.from({ length: 5 }, () => randomUUID())
const [P, P2, P3, P4, P5] = PRODUTOS
const BIBLIOTECA = "ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']"

const versaoDe = (p) => Number(sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${p}'`))
const versaoDoPadrao = () => Number(sql(`SELECT personalizacao->>'versao' FROM public.padroes_personalizacao WHERE categoria = '${CAT}'`))
const catalogo = () => Number(sql("SELECT versao FROM public.catalogo_versao"))
const pedidosDe = (p) => Number(sql(`SELECT count(*) FROM public.order_items WHERE product_id = '${p}'`))
const segue = (p) => sql(`SELECT count(*) FROM public.padrao_seguidores WHERE produto = '${p}'`) === "1"
const rotuloDoGlitter = (p) => sql(`SELECT c->>'rotulo' FROM public.products, jsonb_array_elements(personalizacao->'campos') c WHERE id = '${p}' AND c->>'legado' = 'glitter'`)
const resultado = (s) => s.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"

/** O mapa pela marca da configuração inicial, calculado na hora (como o painel). */
const mapaSql = (p) => `(SELECT coalesce(jsonb_object_agg(pc->>'id', ac->>'id'), '{}') FROM public.padroes_personalizacao pp, jsonb_array_elements(pp.personalizacao->'campos') pc,
  public.products pr, jsonb_array_elements(pr.personalizacao->'campos') ac WHERE pp.categoria = '${CAT}' AND pr.id = '${p}' AND pc->>'legado' = ac->>'legado')`
const versaoSql = (p) => `(SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = '${p}')`
const versaoDoPadraoSql = `(SELECT (personalizacao->>'versao')::int FROM public.padroes_personalizacao WHERE categoria = '${CAT}')`
/** Gravação do padrão com o glitter renomeado, com a versão indicada (a que o editor leu) ou a de agora. */
const sqlPadrao = (rotulo, versao = null) => `SELECT 'R:padrao ' || public.salvar_padrao('${CAT}',
  jsonb_set(jsonb_set(pp.personalizacao, '{versao}', to_jsonb(${versao ?? "(pp.personalizacao->>'versao')::int"} + 1)), '{campos,1,rotulo}', '"${rotulo}"'),
  '{}'::uuid[], '{}'::uuid[], ${versao ?? "(pp.personalizacao->>'versao')::int"})::text FROM public.padroes_personalizacao pp WHERE pp.categoria = '${CAT}';`
const sqlSeguir = (p, versaoPadrao = null) => `SELECT 'R:seguir ' || public.seguir_padrao('${p}', ${mapaSql(p)}, ${versaoSql(p)}, ${versaoPadrao ?? versaoDoPadraoSql});`
const sqlIndependente = (p) => `SELECT 'R:independente ' || public.tornar_independente('${p}', ${versaoSql(p)});`
const sqlSalvar = (p, dados, versao) => `SELECT 'R:salvar ' || public.salvar_produto('${p}', '${JSON.stringify(dados)}'::jsonb, '{}'::text[], ${versao ?? "NULL"});`
const sqlOpcao = (opcao, p) => `SELECT 'R:opcao ' || public.alterar_vinculos_da_opcao('${opcao}', ARRAY['${p}']::uuid[], '{}'::uuid[]);`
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
/** Seguidores fora do padrão (configuração ou vínculos da personalização diferentes do derivado). */
const incoerentes = () => Number(sql(`SELECT count(*) FROM public.padrao_seguidores s
  JOIN public.products p ON p.id = s.produto JOIN public.padroes_personalizacao pp ON pp.categoria = s.categoria
 WHERE s.categoria = '${CAT}' AND (
   (p.personalizacao - 'versao') IS DISTINCT FROM (public.personalizacao_remapeada(pp.personalizacao, s.mapa) - 'versao')
   OR EXISTS (SELECT po.option_id FROM public.product_options po JOIN public.options o ON o.id = po.option_id
               WHERE po.product_id = p.id AND o.type = ANY (${BIBLIOTECA})
              EXCEPT SELECT opcao FROM public.padrao_opcoes WHERE categoria = s.categoria)
   OR EXISTS (SELECT opcao FROM public.padrao_opcoes WHERE categoria = s.categoria
              EXCEPT SELECT po.option_id FROM public.product_options po WHERE po.product_id = p.id))`))

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'corrida-o4-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Corrida padrão', 'corrida-padrao-${CAT.slice(0, 8)}'),
       ('${CAT2}', 'Corrida padrão 2', 'corrida-padrao-${CAT2.slice(0, 8)}'), ('${CAT3}', 'Corrida padrão 3', 'corrida-padrao-${CAT3.slice(0, 8)}');
     INSERT INTO public.options (id, type, name, price, cor_hex) VALUES ('${COR}', 'color', 'Corrida padrão cor', 0, '#336699'), ('${COR2}', 'color', 'Corrida padrão cor 2', 0, '#996633');
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao)
       VALUES ${PRODUTOS.map((p, i) => `('${p}', '${CAT}', 'Teste corrida padrão ${i}', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'publicado')`).join(", ")};
     INSERT INTO public.product_options (product_id, option_id) VALUES ('${P}', '${COR}');`)
sql(sessaoDeTeste(ADMIN))

try {
  // O padrão nasce de P, que passa a segui-lo.
  sql(`${COMO_ADMIN} SELECT public.criar_padrao_do_produto('${P}', ${versaoDe(P)}, true);`)

  // 1. Gravação do padrão × compra de um seguidor.
  {
    const r = await corrida("o4-compra", COMO_SERVIDOR, sqlCompra(P), "o4-padrao", COMO_ADMIN, sqlPadrao("Brilho 1"))
    const versaoAntes = catalogo()
    const r2 = await corrida("o4-padrao-2", COMO_ADMIN, sqlPadrao("Brilho 2"), "o4-compra-2", COMO_SERVIDOR, sqlCompra(P, { versao: versaoAntes }))
    confere(r.bEsperou && /R:compra/.test(r.a) && /R:padrao/.test(r.b) && r2.bEsperou && /R:padrao/.test(r2.a) && /EA010|cat[aá]logo mudou/i.test(r2.b) &&
        pedidosDe(P) === 1 && rotuloDoGlitter(P) === "Brilho 2",
      "gravação do padrão × compra de um seguidor, nas duas ordens: a segunda espera; a compra em andamento termina (pedido gravado); a que chega depois recebe EA010",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | ${r.b.slice(0, 50)} | ${r2.b.slice(0, 60)} | pedidos: ${pedidosDe(P)}`)
  }

  // 2. Gravação do padrão × adoção com a versão da prévia.
  {
    const vp = versaoDoPadrao()
    const r = await corrida("o4-padrao-3", COMO_ADMIN, sqlPadrao("Brilho 3", vp), "o4-seguir", COMO_ADMIN, sqlSeguir(P2, vp))
    const p2DepoisDaPrimeira = segue(P2)
    const r2 = await corrida("o4-seguir-2", COMO_ADMIN, sqlSeguir(P2), "o4-padrao-4", COMO_ADMIN, sqlPadrao("Brilho 4"))
    confere(r.bEsperou && /R:padrao/.test(r.a) && /EA009|mudou depois da prévia/.test(r.b) && !p2DepoisDaPrimeira &&
        r2.bEsperou && /R:seguir/.test(r2.a) && /R:padrao .*"alterados": 2/.test(r2.b) && segue(P2) && rotuloDoGlitter(P2) === "Brilho 4" && incoerentes() === 0,
      "gravação do padrão × adoção: a adoção com a versão da prévia, depois da gravação, recebe EA009 (nada muda); a gravação depois da adoção propaga também para quem acabou de aderir",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | ${r.b.slice(0, 60)} | ${r2.a.slice(0, 30)} | ${r2.b.slice(0, 60)} | segue: ${segue(P2)} | glitter: ${rotuloDoGlitter(P2)} | fora: ${incoerentes()}`)
  }

  // 3. Gravação do padrão × gravação do seguidor (tela aberta antes).
  {
    const v = versaoDe(P2)
    const r = await corrida("o4-padrao-5", COMO_ADMIN, sqlPadrao("Brilho 5"), "o4-salvar", COMO_ADMIN, sqlSalvar(P2, { name: "Teste corrida padrão 1 (editado)" }, v))
    const r2 = await corrida("o4-salvar-2", COMO_ADMIN, sqlSalvar(P2, { name: "Teste corrida padrão 1" }, versaoDe(P2)), "o4-padrao-6", COMO_ADMIN, sqlPadrao("Brilho 6"))
    const impasse = /40P01|deadlock/i.test(r.saidaB + r2.saidaB)
    confere(r.bEsperou && r2.bEsperou && !impasse && /R:padrao/.test(r.a) && /EA009|alterado em outra tela/.test(r.b) &&
        /R:salvar/.test(r2.a) && /R:padrao/.test(r2.b) && rotuloDoGlitter(P2) === "Brilho 6" &&
        sql(`SELECT name FROM public.products WHERE id = '${P2}'`) === "Teste corrida padrão 1",
      "gravação do padrão × gravação do seguidor, nas duas ordens: a segunda espera, nenhum impasse; a tela com a versão de antes da propagação recebe EA009; os dados próprios continuam editáveis",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | ${r.b.slice(0, 60)} | ${r2.b.slice(0, 40)}`)
  }

  // 4. Gravação do padrão × página de opções.
  {
    const r = await corrida("o4-padrao-7", COMO_ADMIN, sqlPadrao("Brilho 7"), "o4-opcao", COMO_ADMIN, sqlOpcao(COR2, P))
    const r2 = await corrida("o4-opcao-2", COMO_ADMIN, sqlOpcao(COR2, P3), "o4-padrao-8", COMO_ADMIN, sqlPadrao("Brilho 8"))
    const vinculadoNoSeguidor = sql(`SELECT count(*) FROM public.product_options WHERE product_id = '${P}' AND option_id = '${COR2}'`)
    const vinculadoNoIndependente = sql(`SELECT count(*) FROM public.product_options WHERE product_id = '${P3}' AND option_id = '${COR2}'`)
    confere(r.bEsperou && r2.bEsperou && /R:padrao/.test(r.a) && /EA012|segue o padr/.test(r.b) && /R:opcao/.test(r2.a) && /R:padrao/.test(r2.b) &&
        vinculadoNoSeguidor === "0" && vinculadoNoIndependente === "1" && incoerentes() === 0,
      "gravação do padrão × página de opções: vincular a um seguidor espera e é recusado (EA012); com o vínculo a um independente em andamento, a gravação espera, e as duas valem",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | ${r.b.slice(0, 60)} | seguidor: ${vinculadoNoSeguidor}, independente: ${vinculadoNoIndependente}`)
  }

  // 5. Tornar independente × gravação do padrão.
  {
    const antes = versaoDe(P2)
    const r = await corrida("o4-independente", COMO_ADMIN, sqlIndependente(P2), "o4-padrao-9", COMO_ADMIN, sqlPadrao("Brilho 9"))
    confere(r.bEsperou && /R:independente/.test(r.a) && /R:padrao .*"alterados": 1/.test(r.b) && !segue(P2) && rotuloDoGlitter(P2) === "Brilho 8" &&
        versaoDe(P2) === antes + 1 && rotuloDoGlitter(P) === "Brilho 9",
      "tornar independente × gravação do padrão: a gravação espera e não mexe mais no produto que saiu (fica com a configuração de quando saiu)",
      `esperou: ${r.bEsperou} | ${r.b.slice(0, 60)} | P2: ${rotuloDoGlitter(P2)} v${versaoDe(P2)}`)
  }

  // 6. Laço.
  {
    const acoes = []
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 6; k++) {
        const p = PRODUTOS[1 + Math.floor(Math.random() * (PRODUTOS.length - 1))]
        const s = Math.random()
        // Cada ação lê o estado na hora: o objetivo é a mistura de travas, não a conferência de tela (itens 2 a 5).
        if (s < 0.2) acoes.push({ papel: COMO_ADMIN, q: sqlPadrao(`Laço ${i}-${k}`) })
        else if (s < 0.35) acoes.push({ papel: COMO_ADMIN, q: sqlSeguir(p) })
        else if (s < 0.5) acoes.push({ papel: COMO_ADMIN, q: sqlIndependente(p) })
        else if (s < 0.65) acoes.push({ papel: COMO_ADMIN, q: sqlSalvar(p, { name: `Teste corrida padrão ${i}-${k}` }, null) })
        else if (s < 0.8) acoes.push({ papel: COMO_ADMIN, q: sqlOpcao(COR2, p) })
        else acoes.push({ papel: COMO_SERVIDOR, q: sqlCompra([P, P2, P3, P4, P5][Math.floor(Math.random() * 5)]) })
      }
    }
    const marca = sql("SELECT now()")
    const sessoes = Array.from({ length: 6 }, (_, i) => sessao(`o4-laco-${i}`))
    sessoes.forEach((s) => s.enviar("\\set ON_ERROR_STOP off"))
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 6; i++) {
        const a = acoes[i * 6 + k]
        sessoes[i].enviar(`BEGIN; ${a.papel} ${a.q} COMMIT; RESET ROLE;`)
      }
      await sleep(30)
    }
    sessoes.forEach((s) => s.encerrar())
    await Promise.all(sessoes.map((s) => s.fim))
    const saidas = sessoes.map((s) => s.saida()).join("\n")
    const impasses = (saidas.match(/40P01|deadlock/gi) ?? []).length
    const aceitas = (saidas.match(/R:compra/g) ?? []).length
    const gravadas = Number(sql(`SELECT count(*) FROM public.order_items i JOIN public.orders o ON o.id = i.order_id WHERE o.customer_name = '${NOME}' AND o.created_at >= '${marca}'`))
    const fora = incoerentes()
    confere(impasses === 0 && fora === 0 && aceitas === gravadas,
      "laço: seis sessões em ordem aleatória (padrão, adoção, independência, dados próprios, vínculos e compras): nenhum impasse; todo seguidor com a configuração e os vínculos derivados do padrão",
      `impasses: ${impasses} | seguidores fora do padrão: ${fora} | compras aceitas: ${aceitas} | gravadas: ${gravadas}`)
  }

  // 7. Exclusão de categoria × criação do padrão.
  {
    const criar = (cat) => `SELECT 'R:criar ' || public.salvar_padrao('${cat}', '{"formato": 1, "versao": 1, "campos": []}'::jsonb, '{}'::uuid[], '{}'::uuid[], NULL)::text;`
    const excluir = (cat) => `SELECT public.excluir_categoria('${cat}', NULL); SELECT 'R:excluir';`
    const r = await corrida("o4-criar-padrao", COMO_ADMIN, criar(CAT2), "o4-excluir-categoria", COMO_ADMIN, excluir(CAT2))
    const ficou = sql(`SELECT (SELECT count(*) FROM public.categories WHERE id = '${CAT2}') || '|' || (SELECT count(*) FROM public.padroes_personalizacao WHERE categoria = '${CAT2}')`)
    const r2 = await corrida("o4-excluir-categoria-2", COMO_ADMIN, excluir(CAT3), "o4-criar-padrao-2", COMO_ADMIN, criar(CAT3))
    const saiu = sql(`SELECT (SELECT count(*) FROM public.categories WHERE id = '${CAT3}') || '|' || (SELECT count(*) FROM public.padroes_personalizacao WHERE categoria = '${CAT3}')`)
    confere(r.bEsperou && /R:criar/.test(r.a) && /mudou em outra tela/.test(r.b) && ficou === "1|1" &&
        r2.bEsperou && /R:excluir/.test(r2.a) && /Categoria não encontrada/.test(r2.b) && saiu === "0|0",
      "exclusão de categoria × criação do padrão, nas duas ordens: a segunda espera; a exclusão que não viu o padrão criado é recusada (os dois ficam); a criação depois da exclusão não acha a categoria",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | ${r.b.slice(0, 60)} → ${ficou} | ${r2.b.slice(0, 60)} → ${saiu}`)
  }
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM public.products WHERE category_id = '${CAT}';
       DELETE FROM public.imagens_descartadas WHERE caminho = 'products/corrida-padrao.webp';
       DELETE FROM public.padroes_personalizacao WHERE categoria IN ('${CAT}', '${CAT2}', '${CAT3}');
       DELETE FROM public.categories WHERE id IN ('${CAT}', '${CAT2}', '${CAT3}');
       DELETE FROM public.options WHERE id IN ('${COR}', '${COR2}');
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

console.log(`\n${total - falhas}/${total} verificações passaram.`)
if (falhas > 0) process.exit(1)
