#!/usr/bin/env node
// Reversão da migration do bloco F (F1, 20261222000000; docs/PROPOSTA-PERSONALIZACAO.md
// §4.4 e §17.5), no Supabase LOCAL:
//   1. com um pedido com instantâneo, a reversão é RECUSADA e nada muda;
//   2. com uma configuração alterada (versão > 1), também, a menos que a sessão
//      declare a exportação;
//   3. declarada, a reversão devolve a função de pedido do 39b idêntica (md5,
//      18 parâmetros, só service role), sem os objetos do F1, fora do histórico,
//      e a chamada do app anterior continua gravando;
//   4. reaplicada, a migration volta inteira (configuração inicial, piso "qualquer").
// Com o F3 (20261223000000) aplicado por cima, a reversão do F1 é recusada; o
// teste tira o F4b (20261225000000), o F4a (20261224000000) e o F3 antes, e os
// recoloca no fim. Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/personalizacao-reversao.mjs
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, personalizacaoNaHistoria, recolocarCamada, recolocarPersonalizacao, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import { apagarPedidos, brCode, codigo, hash, telefoneAleatorio } from "../helpers/compra-sql.mjs"

confereBancoLocal()
if (!personalizacaoNaHistoria()) throw new Error("O F1 não está aplicado: rode pnpm db:reset.")
const REVERSAO = readFileSync("supabase/rollbacks/20261222000000_personalizacao_down.sql", "utf8")
const M39B = readFileSync("supabase/migrations/20261214000000_limites_de_compra.sql", "utf8")
const NOME = "Teste reversão F1"
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const corpo = (arquivo) => {
  const i = arquivo.indexOf("AS $function$", arquivo.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
  return arquivo.slice(i, arquivo.indexOf("$function$;", i))
}
const funcao = () => sql(`SELECT md5(prosrc) || '|' || pronargs || '|' || proacl::text FROM pg_proc WHERE proname = 'create_order_from_cart'`)
// Tabela da versão | colunas novas | funções do F1 (nenhuma pode sobrar depois da reversão).
const objetosF1 = () => sql(`SELECT (to_regclass('public.catalogo_versao') IS NOT NULL)::text || '|'
  || (SELECT count(*) FROM information_schema.columns WHERE table_name IN ('products', 'order_items', 'options') AND column_name IN ('personalizacao', 'cor_hex')) || '|'
  || (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
        AND (proname LIKE 'personalizacao%' OR proname IN ('piso_de_reversao', 'salvar_produto', 'vincular_opcao', 'instantaneo_valido',
             'catalogo_subir_versao', 'catalogo_versao_guarda', 'options_imutaveis', 'products_personalizacao_guarda', 'products_personalizacao_registro')))`)

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: `\\set ON_ERROR_STOP on\n${texto}`, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}
const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

function pedidoComInstantaneo() {
  const prod = sql("SELECT id || '|' || base_price || '|' || (personalizacao->>'versao') || '|' || name FROM public.products ORDER BY name LIMIT 1").split("|")
  const v = sql("SELECT versao FROM public.catalogo_versao")
  const code = codigo()
  const preco = Number(prod[1])
  const snap = { v: 1, config_versao: Number(prod[2]), catalogo_versao: Number(v), produto: { id: prod[0], nome: prod[3], preco_base: preco }, campos: [] }
  const itens = [{ product_id: prod[0], price: preco, linha_hash: hash(`linha:${randomUUID()}`), personalizacao: snap }]
  const entrada = Math.ceil(preco * 50) / 100
  return sql(`SELECT public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, ${preco}, 0, ${preco}, ${entrada}, ${preco - entrada}, NULL, NULL,
    '${JSON.stringify(itens).replace(/'/g, "''")}'::jsonb, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}', NULL, ${v})`)
}

// 0. Com o F3 aplicado, a reversão do F1 recusa (a onda 3, o F4b, o F4a e o F3 saem antes).
const [F1, F3, F4A, F4B, O3, O4] = CAMADAS
const r0 = naHistoria(F3.versao) ? psql(REVERSAO) : { ok: false, saida: "(F3 não aplicado)" }
confere("com o F3 aplicado por cima, a reversão do F1 é recusada e nada muda",
  !r0.ok && /F3/.test(r0.saida) && personalizacaoNaHistoria() && naHistoria(F3.versao),
  r0.saida.split("\n").find((l) => /ERROR/.test(l))?.slice(0, 110))
// A onda 4 (por cima da 3) sai antes.
retirarCamada(O4)
retirarCamada(O3)
retirarCamada(F4B)
retirarCamada(F4A)
retirarCamada(F3)

const antes = { funcao: funcao(), objetos: objetosF1() }
try {
  // 1. Pedido com instantâneo: recusa.
  const pid = pedidoComInstantaneo()
  const r1 = psql(REVERSAO)
  confere("com pedido com instantâneo: reversão recusada e nada muda",
    !r1.ok && /instantâneo/.test(r1.saida) && funcao() === antes.funcao && objetosF1() === antes.objetos && personalizacaoNaHistoria(),
    `pedido ${pid.slice(0, 8)} | ${r1.saida.split("\n").find((l) => /ERROR/.test(l))?.slice(0, 110) ?? "(sem erro)"}`)
  apagarPedidos(NOME)

  // 2a. Produto criado JÁ com configuração própria, na versão 1 (como o F3 fará):
  //     recusa sem a declaração, pelo conteúdo e não pela versão (revisão, achado 3).
  const cat = sql("SELECT category_id FROM public.products ORDER BY name LIMIT 1")
  const proprio = sql(`INSERT INTO public.products (category_id, name, base_price, personalizacao) VALUES ('${cat}', 'Reversão: configuração própria', 10,
    jsonb_build_object('formato', 1, 'versao', 1, 'campos', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tipo', 'texto',
      'rotulo', 'Frase', 'obrigatorio', true, 'limite', 20, 'preco', 0, 'ativo', true)))) RETURNING id`).split("\n")[0]
  const r2a = psql(REVERSAO)
  confere("com produto criado já com configuração própria (versão 1) e sem declarar a exportação: recusada e nada muda",
    !r2a.ok && /próprias/.test(r2a.saida) && funcao() === antes.funcao && personalizacaoNaHistoria() &&
      sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${proprio}'`) === "1",
    r2a.saida.split("\n").find((l) => /ERROR/.test(l))?.slice(0, 110))
  sql(`DELETE FROM public.products WHERE id = '${proprio}'`)

  // 2. Configuração editada (mesmo conteúdo, versão 2: o histórico tem a edição): recusa sem a declaração.
  const prod = sql("SELECT id FROM public.products ORDER BY name LIMIT 1")
  sql(`UPDATE public.products SET personalizacao = jsonb_set(personalizacao, '{versao}', '2') WHERE id = '${prod}'`)
  const r2 = psql(REVERSAO)
  confere("com configuração alterada e sem declarar a exportação: recusada e nada muda",
    !r2.ok && /alteradas/.test(r2.saida) && funcao() === antes.funcao && personalizacaoNaHistoria(),
    r2.saida.split("\n").find((l) => /ERROR/.test(l))?.slice(0, 110))

  // 3. Declarada: reverte.
  const r3 = psql(`SET essencia.personalizacao_exportada = 'sim';\n${REVERSAO}`)
  const [m, n, acl] = funcao().split("|")
  const gatilho = sql("SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgname = 'order_items_linha_guard'")
  confere("declarada a exportação: a função de pedido do 39b volta idêntica (md5, 18 parâmetros, só service role), sem os objetos do F1, fora do histórico",
    r3.ok && m === md5(corpo(M39B)) && n === "18" && acl === "{postgres=X/postgres,service_role=X/postgres}" &&
      objetosF1() === "false|0|0" && !personalizacaoNaHistoria() && /UPDATE OF linha_hash ON/.test(gatilho),
    `${m} (39b ${md5(corpo(M39B))}) | ${n} | objetos ${objetosF1()}` + (r3.ok ? "" : ` | ${r3.saida.slice(0, 200)}`))
  const code = codigo()
  const legado = sql(`SELECT public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
    '${JSON.stringify([{ product_id: prod, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [] }])}'::jsonb,
    '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), 5)}', '${code.replace("-", "")}')`)
  confere("revertido: a chamada do app anterior grava", /^[0-9a-f-]{36}$/.test(legado), legado.slice(0, 40))
  apagarPedidos(NOME)

  // 4. Reaplicada (só o F1; o F3 e o F4a voltam no fim).
  recolocarCamada(F1)
  confere("reaplicada: função do F1 de volta, configuração inicial em todos os produtos, piso \"qualquer\"",
    funcao() === antes.funcao && objetosF1() === antes.objetos && personalizacaoNaHistoria() &&
      sql("SELECT count(*) FROM public.products WHERE personalizacao->>'versao' <> '1'") === "0" &&
      sql("SELECT public.piso_de_reversao()->>'piso'") === "qualquer",
    `função igual: ${funcao() === antes.funcao} | objetos ${objetosF1()}`)
} finally {
  apagarPedidos(NOME)
  recolocarPersonalizacao()
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da reversão do F1 passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
