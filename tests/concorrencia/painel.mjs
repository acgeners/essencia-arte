#!/usr/bin/env node
// Corridas do F3 (migration 20261223000000; docs/PROPOSTA-PERSONALIZACAO.md §18.7):
// as três telas do painel que gravam produtos e vínculos (formulário do produto,
// editor da personalização e página de opções), entre sessões de verdade.
//   0. controle negativo: o jeito anterior (o conjunto inteiro, a partir de uma
//      leitura feita antes) desfazia o vínculo que outra tela gravou no meio tempo;
//      desde o F4a (20261224000000) o banco o recusa, e o vínculo fica;
//   1. editor (diferença) em andamento × página de opções: a opções espera, e as
//      duas mudanças ficam; e na ordem inversa;
//   2. remoções simultâneas em pares diferentes: as duas valem;
//   3. o mesmo par, marcar × desmarcar: uma espera a outra; vale a última, sem erro;
//   4. formulário do produto × editor com a mesma versão esperada: a segunda
//      espera e recebe EA009; nada misturado (nome de um, configuração de outro);
//   5. laço: seis sessões em ordem aleatória, cada uma marcando e desmarcando as
//      suas opções pelas duas funções, mais edições do nome: o resultado final é
//      exatamente a soma das mudanças; nenhum impasse.
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria produtos,
// opções e uma categoria próprios e apaga tudo no fim.
// Uso: pnpm test:concorrencia (ou node tests/concorrencia/painel.mjs)
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { esperandoTrava, esperar, sleep } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"
confereBancoLocal()

const ADMIN = randomUUID()
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const CAT = randomUUID()
const P = randomUUID()
const P2 = randomUUID()
const BIBLIOTECA = "ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']"
const OPCOES = Array.from({ length: 16 }, (_, i) => ({ id: randomUUID(), nome: `Corrida F3 ${String(i).padStart(2, "0")}` }))
const [X, Y, Z, W] = OPCOES

const vinculosDe = (prod) => sql(`SELECT coalesce(string_agg(o.name, ',' ORDER BY o.name), '') FROM public.product_options po JOIN public.options o ON o.id = po.option_id WHERE po.product_id = '${prod}' AND o.name LIKE 'Corrida F3%'`)
const versaoDe = (prod) => Number(sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${prod}'`))
const resultado = (s) => s.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"
const sqlEditor = (prod, { adicionar = [], remover = [] }, versao = null) =>
  `SELECT 'R:editor ' || public.salvar_produto('${prod}', '${JSON.stringify({ vinculos_adicionar: adicionar, vinculos_remover: remover })}'::jsonb, ${BIBLIOTECA}, ${versao ?? "NULL"});`
const sqlOpcao = (opcao, adicionar = [], remover = []) =>
  `SELECT 'R:opcao ' || public.alterar_vinculos_da_opcao('${opcao}', ARRAY[${adicionar.map((x) => `'${x}'`).join(",")}]::uuid[], ARRAY[${remover.map((x) => `'${x}'`).join(",")}]::uuid[]);`

let falhas = 0
let total = 0
function confere(ok, titulo, detalhe) {
  total++
  if (!ok) falhas++
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}
/** A em andamento (transação aberta, já com a trava); B começa e tem de esperar; A termina. */
async function corrida(nomeA, sqlA, nomeB, sqlB) {
  const [a, b] = [sessao(nomeA), sessao(nomeB)]
  a.enviar(`BEGIN; ${COMO_ADMIN} ${sqlA}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; ${COMO_ADMIN} ${sqlB} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava(nomeB))
  a.enviar("COMMIT;")
  a.encerrar()
  b.encerrar()
  await Promise.all([a.fim, b.fim])
  return { bEsperou, a: resultado(a), b: resultado(b) }
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'corrida-f3-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Corrida F3', 'corrida-f3-${CAT.slice(0, 8)}');
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao) VALUES ('${P}', '${CAT}', 'Produto corrida F3', 10, public.personalizacao_padrao()), ('${P2}', '${CAT}', 'Produto corrida F3 (2)', 10, public.personalizacao_padrao());
     INSERT INTO public.options (id, type, name, price, cor_hex) VALUES ${OPCOES.map((o) => `('${o.id}', 'color', '${o.nome}', 0, '#336699')`).join(", ")};`)
sql(sessaoDeTeste(ADMIN))

try {
  // 0. Controle negativo: o conjunto inteiro, montado com uma leitura de antes.
  {
    sql(`DELETE FROM public.product_options WHERE product_id = '${P}'; INSERT INTO public.product_options (product_id, option_id) VALUES ('${P}', '${X.id}');`)
    const lidos = sql(`SELECT string_agg(option_id::text, ',') FROM public.product_options WHERE product_id = '${P}'`).split(",")
    // Outra tela (página de opções) vincula Y a P depois da leitura.
    sql(`${COMO_ADMIN} ${sqlOpcao(Y.id, [P])}`)
    // A tela manda o conjunto lido + a sua mudança (Z), como o app anterior ao F3 fazia.
    // Até o F3, isso DESFAZIA o vínculo com Y (o problema corrigido); desde o F4a
    // (20261224000000), o banco recusa o conjunto inteiro, e nada se perde.
    const dados = { vinculos: [...lidos, Z.id] }
    let recusa = ""
    try {
      sql(`${COMO_ADMIN} SELECT public.salvar_produto('${P}', '${JSON.stringify(dados)}'::jsonb, ${BIBLIOTECA});`)
    } catch (e) {
      recusa = String(e.stderr ?? e).split("\n").filter((l) => /ERROR|HINT/.test(l)).join(" / ")
    }
    const final = vinculosDe(P)
    confere(/modo_antigo/.test(recusa) && final === [X, Y].map((o) => o.nome).sort().join(","),
      "controle negativo: o conjunto inteiro montado com uma leitura de antes (o jeito que desfazia o vínculo gravado no meio tempo) é recusado pelo banco desde o F4a, e o vínculo fica",
      `recusa: ${recusa.slice(0, 120)} | final: ${final}`)
  }

  // 1. Editor (diferença) em andamento × página de opções; e na ordem inversa.
  {
    sql(`DELETE FROM public.product_options WHERE product_id IN ('${P}', '${P2}')`)
    const r = await corrida("f3-editor", sqlEditor(P, { adicionar: [X.id] }), "f3-opcoes", sqlOpcao(Y.id, [P]))
    const r2 = await corrida("f3-opcoes-2", sqlOpcao(Z.id, [P, P2]), "f3-editor-2", sqlEditor(P, { adicionar: [W.id] }))
    const final = vinculosDe(P)
    confere(r.bEsperou && r2.bEsperou && /R:editor/.test(r.a) && /R:opcao/.test(r.b) && /R:opcao/.test(r2.a) && /R:editor/.test(r2.b) &&
        final === [X, Y, Z, W].map((o) => o.nome).sort().join(",") && vinculosDe(P2) === Z.nome,
      "editor × página de opções, nas duas ordens: a segunda espera a primeira, e as quatro mudanças ficam",
      `esperou: ${r.bEsperou}/${r2.bEsperou} | P: ${final} | P2: ${vinculosDe(P2)}`)
  }

  // 2. Remoções simultâneas em pares diferentes.
  {
    const r = await corrida("f3-rem-editor", sqlEditor(P, { remover: [X.id] }), "f3-rem-opcoes", sqlOpcao(Y.id, [], [P]))
    const final = vinculosDe(P)
    confere(r.bEsperou && /R:editor/.test(r.a) && /R:opcao/.test(r.b) && final === [Z, W].map((o) => o.nome).sort().join(","),
      "remoções simultâneas em pares diferentes (editor tira X; página de opções tira P de Y): as duas valem",
      `P: ${final}`)
  }

  // 3. O mesmo par: marcar × desmarcar.
  {
    const r = await corrida("f3-par-editor", sqlEditor(P, { adicionar: [X.id] }), "f3-par-opcoes", sqlOpcao(X.id, [], [P]))
    const r2 = await corrida("f3-par-opcoes2", sqlOpcao(Y.id, [], [P]), "f3-par-editor2", sqlEditor(P, { adicionar: [Y.id] }))
    const final = vinculosDe(P)
    confere(r.bEsperou && r2.bEsperou && /R:/.test(r.a + r.b + r2.a + r2.b) && !/ERROR/.test(r.a + r.b + r2.a + r2.b) &&
        !final.includes(X.nome) && final.includes(Y.nome),
      "o mesmo par, marcar × desmarcar, nas duas ordens: a segunda espera e vale a última, sem erro",
      `P: ${final}`)
  }

  // 4. Formulário do produto × editor com a mesma versão esperada.
  {
    const v = versaoDe(P)
    const config = JSON.parse(sql(`SELECT personalizacao::text FROM public.products WHERE id = '${P}'`))
    const editor = `SELECT 'R:editor ' || public.salvar_produto('${P}', '${JSON.stringify({ personalizacao: { ...config, versao: v + 1, campos: [] }, vinculos_adicionar: [X.id] })}'::jsonb, ${BIBLIOTECA}, ${v});`
    const formulario = `SELECT 'R:formulario ' || public.salvar_produto('${P}', '{"name": "Produto corrida F3 (formulário)"}'::jsonb, ARRAY['shipping'], ${v});`
    const r = await corrida("f3-form", formulario, "f3-form-editor", editor)
    const estado = sql(`SELECT name || '|' || jsonb_array_length(personalizacao->'campos') || '|' || (personalizacao->>'versao') FROM public.products WHERE id = '${P}'`)
    confere(r.bEsperou && /R:formulario/.test(r.a) && /EA009|alterado em outra tela/.test(r.b) &&
        estado === `Produto corrida F3 (formulário)|${config.campos.length}|${v + 1}` && !vinculosDe(P).includes(X.nome),
      "formulário do produto × editor com a mesma versão esperada: o editor espera e recebe EA009; fica só o formulário (nada misturado)",
      `editor: ${r.b.slice(0, 70)} | estado: ${estado}`)
  }

  // 5. Laço: seis sessões, cada uma com as suas opções, pelas duas funções, em ordem aleatória.
  {
    sql(`DELETE FROM public.product_options WHERE product_id IN ('${P}', '${P2}')`)
    const RODADAS = 10
    const esperado = new Map() // "produto|opção" → vinculado?
    let impasses = 0
    let inesperados = 0
    for (let i = 0; i < RODADAS; i++) {
      const ops = []
      for (let s = 0; s < 6; s++) {
        const minhas = OPCOES.slice(4 + s * 2, 6 + s * 2) // duas opções por sessão, sem sobreposição
        const o = minhas[Math.floor(Math.random() * 2)]
        const prod = Math.random() < 0.5 ? P : P2
        const marcar = Math.random() < 0.6
        esperado.set(`${prod}|${o.id}`, marcar)
        const texto = Math.random() < 0.5
          ? sqlEditor(prod, marcar ? { adicionar: [o.id] } : { remover: [o.id] })
          : sqlOpcao(o.id, marcar ? [prod] : [], marcar ? [] : [prod])
        ops.push({ nome: `f3-laco-${i}-${s}`, sql: `BEGIN; ${COMO_ADMIN} ${texto} COMMIT;`, esperado: /R:(editor|opcao)/ })
      }
      ops.push({ nome: `f3-laco-${i}-nome`, sql: `BEGIN; ${COMO_ADMIN} SELECT 'R:editor ' || public.salvar_produto('${P}', '{"name": "Produto corrida F3 ${i}"}'::jsonb, ARRAY['shipping']); COMMIT;`, esperado: /R:editor/ })
      ops.sort(() => Math.random() - 0.5)
      const sessoes = ops.map((o) => ({ ...o, s: sessao(o.nome) }))
      for (const o of sessoes) {
        o.s.enviar(o.sql)
        await sleep(Math.floor(Math.random() * 10))
      }
      for (const o of sessoes) o.s.encerrar()
      await Promise.all(sessoes.map((o) => o.s.fim))
      for (const o of sessoes) {
        const saida = o.s.saida()
        if (/deadlock detected|40P01/.test(saida)) impasses++
        else if (!o.esperado.test(saida)) {
          inesperados++
          console.log(`       inesperado em ${o.nome}: ${resultado(o.s).slice(0, 120)}`)
        }
      }
    }
    // Cada par tem uma só sessão dona, na ordem das rodadas: o estado final é a última mudança de cada par.
    const atual = new Set(sql(`SELECT product_id || '|' || option_id FROM public.product_options WHERE product_id IN ('${P}', '${P2}')`).split("\n").filter(Boolean))
    const divergentes = [...esperado].filter(([par, vinculado]) => atual.has(par) !== vinculado).length
    const sobrando = [...atual].filter((par) => !esperado.has(par)).length
    confere(impasses === 0 && inesperados === 0 && divergentes === 0 && sobrando === 0,
      `laço de ${RODADAS} rodadas (6 sessões marcando e desmarcando pelas duas funções + edição do nome, em ordem aleatória): o resultado é exatamente a soma das mudanças; nenhum impasse`,
      `pares conferidos: ${esperado.size} | divergentes: ${divergentes} | sobrando: ${sobrando} | impasses: ${impasses} | inesperados: ${inesperados}`)
  }
} finally {
  sql(`DELETE FROM public.products WHERE category_id = '${CAT}';
       DELETE FROM public.options WHERE id IN (${OPCOES.map((o) => `'${o.id}'`).join(",")});
       DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
console.log(`\n${total - falhas} de ${total} corridas do painel (F3) passaram.`)
process.exit(falhas > 0 ? 1 : 0)
