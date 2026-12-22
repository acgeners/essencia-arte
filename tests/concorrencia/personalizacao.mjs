#!/usr/bin/env node
// Corridas do bloco F (migration 20261222000000; docs/PROPOSTA-PERSONALIZACAO.md
// §4.1 e §17.2), entre sessões de verdade:
//   1. o catálogo muda entre a validação (leitura da versão) e a gravação: EA010,
//      nada gravado;
//   2. pedido em andamento × mudança do catálogo: a mudança espera o pedido;
//   3. mudança do catálogo em andamento × pedido: o pedido espera e recebe EA010;
//   4. duas gravações do mesmo produto com a mesma versão esperada: uma EA009;
//   5. laço de pedidos × gravação do produto × vínculos × estoque, em ordens
//      aleatórias: nenhum impasse (40P01) e só resultados esperados.
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria um produto, um
// material e uma categoria próprios e apaga tudo no fim.
// Uso: pnpm test:concorrencia (ou node tests/concorrencia/personalizacao.mjs)
import { randomUUID } from "node:crypto"
import { IMAGEM_DE_EXEMPLO, confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, brCode, codigo, esperandoTrava, esperar, hash, sleep, telefoneAleatorio } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"
confereBancoLocal()

const ADMIN = "7c7c7c7c-7c7c-47c7-87c7-7c7c7c7c7c7c"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const NOME = "Corrida personalização"
const CAT = randomUUID()
const PROD = randomUUID()
const CAMPO = randomUUID()
const ESC = randomUUID()
let MAT = null

const versao = () => Number(sql("SELECT versao FROM public.catalogo_versao"))
const versaoConfig = () => Number(sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${PROD}'`))
const pedidosGravados = () => Number(sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}'`))

/** A chamada da função de pedido com uma peça no formato do instantâneo. */
function sqlPedido(v) {
  const code = codigo()
  const snap = {
    v: 1, config_versao: versaoConfig(), catalogo_versao: v,
    produto: { id: PROD, nome: "Produto corrida F", preco_base: 10 },
    campos: [{ id: CAMPO, rotulo: "Material", tipo: "escolha", preco: 0,
      escolhas: [{ id: ESC, rotulo: "Material corrida", opcao: MAT, preco: 0 }] }],
  }
  const itens = [{ product_id: PROD, price: 10, linha_hash: hash(`linha:${randomUUID()}`), personalizacao: snap }]
  return `SELECT 'R:' || public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
    '${JSON.stringify(itens)}'::jsonb, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), 5)}', '${code.replace("-", "")}', NULL, ${v});`
}

function sqlSalvar(versaoEsperada, nome = "Produto corrida F") {
  const dados = { name: nome, base_price: 10, production_days_min: 3, production_days_max: 5, category_id: CAT, images: [IMAGEM_DE_EXEMPLO] }
  return `SELECT 'R:salvou ' || public.salvar_produto('${PROD}', '${JSON.stringify(dados)}'::jsonb, ARRAY['color'], ${versaoEsperada ?? "NULL"});`
}

const resultado = (s) => s.split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"
let falhas = 0
let total = 0
function confere(ok, titulo, detalhe) {
  total++
  if (!ok) falhas++
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'corrida-personalizacao@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Corrida F', 'corrida-f-${CAT.slice(0, 8)}');
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao)
       VALUES ('${PROD}', '${CAT}', 'Produto corrida F', 10, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');`)
sql(sessaoDeTeste(ADMIN))
MAT = sql(`INSERT INTO public.options (type, name, price, is_tangible) VALUES ('material', 'Material corrida', 0, true) RETURNING id`)
sql(`INSERT INTO public.inventory (option_id, quantity) VALUES ('${MAT}', 100000);
     UPDATE public.products SET personalizacao = jsonb_build_object('formato', 1, 'versao', 2, 'campos', jsonb_build_array(
       jsonb_build_object('id', '${CAMPO}', 'tipo', 'escolha', 'rotulo', 'Material', 'min', 1, 'max', 1, 'ativo', true,
         'origem', jsonb_build_object('lista', jsonb_build_array(jsonb_build_object('id', '${ESC}', 'material', '${MAT}', 'preco', 0, 'ativo', true))))))
      WHERE id = '${PROD}';`)

try {
  // 1. O catálogo muda depois da leitura da versão.
  {
    const v = versao()
    sql(`UPDATE public.options SET price = 0 WHERE id = '${MAT}'`)
    const antes = pedidosGravados()
    let saida = ""
    try {
      saida = sql(sqlPedido(v))
    } catch (e) {
      saida = String(e.stderr || e.message)
    }
    confere(/EA010|catálogo mudou/.test(saida) && pedidosGravados() === antes,
      "catálogo mudou depois da leitura da versão: EA010 e nada gravado", saida.split("\n")[0].slice(0, 120))
  }

  // 2. Pedido em andamento (segura a versão compartilhada) × mudança do catálogo.
  {
    const v = versao()
    const [a, b] = [sessao("pers-A-pedido"), sessao("pers-B-mudanca")]
    a.enviar(`BEGIN; ${sqlPedido(v)}`)
    await esperar(() => /R:|ERROR/.test(a.saida()))
    b.enviar(`BEGIN; ${COMO_ADMIN} UPDATE public.options SET price = price WHERE id = '${MAT}' RETURNING 'R:mudou'; COMMIT;`)
    const bEsperou = await esperar(() => esperandoTrava("pers-B-mudanca"))
    a.enviar("COMMIT;")
    a.encerrar()
    b.encerrar()
    await Promise.all([a.fim, b.fim])
    confere(bEsperou && /^R:[0-9a-f-]{36}/.test(resultado(a.saida())) && /R:mudou/.test(b.saida()) && versao() > v,
      "pedido em andamento × mudança do catálogo: a mudança espera; o pedido grava",
      `B esperou: ${bEsperou ? "sim" : "NÃO"} | A: ${resultado(a.saida()).slice(0, 60)} | B: ${resultado(b.saida()).slice(0, 40)}`)
  }

  // 3. Mudança do catálogo em andamento (versão exclusiva) × pedido validado antes.
  {
    const v = versao()
    const antes = pedidosGravados()
    const [b, a] = [sessao("pers-B-mudanca2"), sessao("pers-A-pedido2")]
    b.enviar(`BEGIN; ${COMO_ADMIN} UPDATE public.products SET base_price = base_price WHERE id = '${PROD}' RETURNING 'R:mudou';`)
    await esperar(() => /R:/.test(b.saida()))
    a.enviar(`BEGIN; ${sqlPedido(v)} COMMIT;`)
    const aEsperou = await esperar(() => esperandoTrava("pers-A-pedido2"))
    b.enviar("COMMIT;")
    b.encerrar()
    a.encerrar()
    await Promise.all([a.fim, b.fim])
    confere(aEsperou && /EA010|catálogo mudou/.test(a.saida()) && pedidosGravados() === antes,
      "mudança do catálogo em andamento × pedido: o pedido espera e recebe EA010; nada gravado",
      `A esperou: ${aEsperou ? "sim" : "NÃO"} | A: ${resultado(a.saida()).slice(0, 90)}`)
  }

  // 4. Duas gravações do produto com a mesma versão esperada.
  {
    const vc = versaoConfig()
    const config = sql(`SELECT jsonb_set(personalizacao, '{versao}', '${vc + 1}')::text FROM public.products WHERE id = '${PROD}'`)
    const salvarCom = (nome) => {
      const dados = { name: nome, base_price: 10, production_days_min: 3, production_days_max: 5, category_id: CAT, images: [IMAGEM_DE_EXEMPLO], personalizacao: JSON.parse(config) }
      return `SELECT 'R:salvou ' || public.salvar_produto('${PROD}', '${JSON.stringify(dados)}'::jsonb, ARRAY['color'], ${vc});`
    }
    const [a, b] = [sessao("pers-A-salvar"), sessao("pers-B-salvar")]
    a.enviar(`BEGIN; ${COMO_ADMIN} ${salvarCom("Produto corrida F (A)")}`)
    await esperar(() => /R:|ERROR/.test(a.saida()))
    b.enviar(`BEGIN; ${COMO_ADMIN} ${salvarCom("Produto corrida F (B)")} COMMIT;`)
    const bEsperou = await esperar(() => esperandoTrava("pers-B-salvar"))
    a.enviar("COMMIT;")
    a.encerrar()
    b.encerrar()
    await Promise.all([a.fim, b.fim])
    const nome = sql(`SELECT name FROM public.products WHERE id = '${PROD}'`)
    confere(bEsperou && /R:salvou/.test(a.saida()) && /EA009|alterado em outra tela/.test(b.saida()) && nome.endsWith("(A)") && versaoConfig() === vc + 1,
      "duas gravações do mesmo produto com a mesma versão: a segunda espera e recebe EA009; a primeira fica",
      `B esperou: ${bEsperou ? "sim" : "NÃO"} | B: ${resultado(b.saida()).slice(0, 80)} | nome: ${nome}`)
  }

  // 5. Laço em ordens aleatórias: nenhum impasse.
  {
    const RODADAS = 12
    let impasses = 0
    let inesperados = 0
    for (let i = 0; i < RODADAS; i++) {
      const v = versao()
      const ops = [
        { nome: `pers-L-pedido-${i}`, sql: `BEGIN; ${sqlPedido(v)} COMMIT;`, esperado: /^R:[0-9a-f-]{36}|EA010|catálogo mudou/ },
        { nome: `pers-L-salvar-${i}`, sql: `BEGIN; ${COMO_ADMIN} ${sqlSalvar(null)} COMMIT;`, esperado: /R:salvou/ },
        { nome: `pers-L-vinculo-${i}`, sql: `BEGIN; ${COMO_ADMIN} SELECT 'R:vinculou ' || public.alterar_vinculos_da_opcao('${MAT}', ARRAY['${PROD}']::uuid[], ARRAY[]::uuid[]); COMMIT;`, esperado: /R:vinculou/ },
        { nome: `pers-L-estoque-${i}`, sql: `BEGIN; UPDATE public.inventory SET quantity = quantity WHERE option_id = '${MAT}' RETURNING 'R:estoque'; COMMIT;`, esperado: /R:estoque/ },
      ].sort(() => Math.random() - 0.5)
      const sessoes = ops.map((o) => ({ ...o, s: sessao(o.nome) }))
      for (const o of sessoes) {
        o.s.enviar(o.sql)
        await sleep(Math.floor(Math.random() * 15))
      }
      for (const o of sessoes) o.s.encerrar()
      await Promise.all(sessoes.map((o) => o.s.fim))
      for (const o of sessoes) {
        const saida = o.s.saida()
        if (/deadlock detected|40P01/.test(saida)) impasses++
        else if (!o.esperado.test(saida)) {
          inesperados++
          console.log(`       inesperado em ${o.nome}: ${resultado(saida).slice(0, 120)}`)
        }
      }
    }
    confere(impasses === 0 && inesperados === 0,
      `laço de ${RODADAS} rodadas (pedido × salvar produto × vínculo × estoque, em ordem aleatória): nenhum impasse`,
      `impasses: ${impasses} | resultados inesperados: ${inesperados}`)
  }
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM public.products WHERE id = '${PROD}';
       DELETE FROM public.inventory WHERE option_id = '${MAT}';
       DELETE FROM public.options WHERE id = '${MAT}';
       DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
console.log(`\n${total - falhas} de ${total} corridas da personalização passaram.`)
process.exit(falhas > 0 ? 1 : 0)
