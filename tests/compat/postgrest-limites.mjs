#!/usr/bin/env node
// Compatibilidade e reversão da migration do item 39b, no Supabase LOCAL, pela
// API de verdade (PostgREST), como o app chama:
//   1. estado do branch: a chamada nova (com origem) e a do app atual (sem
//      origem) funcionam; o limite por telefone vale também para a chamada sem
//      origem; as tabelas de origem e de recusas não são acessíveis pela API;
//   2. a reversão devolve a função do fechamento (20261213000000) idêntica (md5,
//      17 parâmetros, só service role), sem tabelas, rotina nem extensão;
//   3. a migration é aplicada numa transação enquanto o app atual (sem origem)
//      cria pedidos sem parar pela API: nenhuma chamada pode falhar;
//   4. depois: a função igual à do branch e a rotina agendada de novo.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; pnpm test:compat

import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { recolocarPersonalizacao, retirarPersonalizacao } from "../helpers/camada-personalizacao.mjs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, brCode, codigo, hash, sleep, telefoneAleatorio } from "../helpers/compra-sql.mjs"

confereBancoLocal()
// Bloco F: a camada do F1 sai antes e volta no fim (tests/helpers/camada-personalizacao.mjs).
const tirouPersonalizacao = retirarPersonalizacao()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261214000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_limites_de_compra.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_limites_de_compra_down.sql`, "utf8")
const FECHAMENTO = readFileSync("supabase/migrations/20261213000000_fechar_caminho_anterior.sql", "utf8")
const NOME = "Teste compat limites"
const PRODUTO = sql("SELECT id FROM public.products p WHERE coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado' ORDER BY name LIMIT 1")

const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const corpo = (arquivo) => {
  const i = arquivo.indexOf("AS $function$", arquivo.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
  return arquivo.slice(i, arquivo.indexOf("$function$;", i))
}
const md5DoFechamento = md5(corpo(FECHAMENTO))
const md5Do39b = md5(corpo(MIGRATION))
const ACL = "postgres=X/postgres,service_role=X/postgres"
const funcao = () => sql(`SELECT md5(prosrc) || '|' || array_to_string(proacl, ',') || '|' || pronargs FROM pg_proc
  WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace`)
const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`)
const tarefa = () => sql("SELECT count(*) FROM pg_extension WHERE extname = 'pg_cron'") === "1"
  ? sql("SELECT count(*) FROM cron.job WHERE jobname = 'essencia-limpeza-origem'") : "sem pg_cron"

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}

async function api(caminho, { metodo = "POST", corpo: c, chave = status.SERVICE_ROLE_KEY } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(`${status.API_URL}/rest/v1/${caminho}`, {
      method: metodo,
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: c === undefined ? undefined : JSON.stringify(c),
    })
    return { status: r.status, corpo: await r.json().catch(() => null), ms: Date.now() - t0 }
  } catch (e) {
    return { status: 0, corpo: String(e), ms: Date.now() - t0 }
  }
}

/** A chamada do app atual (17 parâmetros, sem origem), uma compra nova a cada vez. */
function chamadaAtual(telefone = telefoneAleatorio()) {
  const c = codigo()
  return {
    p_customer_name: NOME, p_customer_phone: telefone, p_customer_email: null, p_customer_notes: null, p_customer_id: null,
    p_subtotal: 10, p_shipping_cost: 0, p_total: 10, p_deposit: 5, p_balance: 5, p_shipping_id: null, p_shipping_address: null,
    p_items: [{ product_id: PRODUTO, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [] }],
    p_conteudo_hash: hash(randomUUID()), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5),
  }
}

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

try {
  // 1. Estado do branch, pela API ---------------------------------------------
  const md5Branch = funcao()
  const nova = await api("rpc/create_order_from_cart", { corpo: { ...chamadaAtual(), p_origem: { situacao: "ok", hash: hash("compat") } } })
  const atual = await api("rpc/create_order_from_cart", { corpo: chamadaAtual() })
  const situacoes = sql(`SELECT string_agg(situacao, ',' ORDER BY situacao) FROM public.compras_por_origem WHERE order_id IN ('${nova.corpo}', '${atual.corpo}')`)
  confere("estado do branch: a chamada nova (com origem) e a do app atual (sem origem) criam pedido; a situação é gravada",
    nova.status === 200 && atual.status === 200 && situacoes === "app_anterior,ok", `HTTP ${nova.status}/${atual.status} | ${situacoes}`)
  const t = telefoneAleatorio()
  const tres = []
  for (let i = 0; i < 3; i++) tres.push(await api("rpc/create_order_from_cart", { corpo: chamadaAtual(t) }))
  const quarta = await api("rpc/create_order_from_cart", { corpo: chamadaAtual(t) })
  confere("o limite por telefone vale também para o app atual (sem origem): a 4ª chamada recebe EA005 pela API",
    tres.every((r) => r.status === 200) && quarta.corpo?.code === "EA005", `HTTP ${quarta.status} ${quarta.corpo?.code}`)
  const leituras = [
    await api("compras_por_origem?select=*", { metodo: "GET" }),
    await api("recusas_por_limite?select=*", { metodo: "GET" }),
    await api("compras_por_origem?select=*", { metodo: "GET", chave: status.ANON_KEY }),
    await api("rpc/registrar_recusa_limite", { corpo: { p_tipo: "origem" }, chave: status.ANON_KEY }),
    await api("rpc/limpar_dados_de_origem", { corpo: {} }),
  ]
  confere("pela API: nem o servidor lê as tabelas de origem e de recusas; visitante não registra recusa; a limpeza não é chamável",
    leituras.every((r) => r.status >= 400), leituras.map((r) => `${r.status} ${r.corpo?.code ?? ""}`).join(" | "))

  // 2. Reversão ----------------------------------------------------------------
  const revertida = psql(REVERSAO)
  const [m, acl, n] = funcao().split("|")
  const restos = sql(`SELECT (to_regclass('public.compras_por_origem') IS NULL)::text || '|' || (to_regclass('public.recusas_por_limite') IS NULL)::text
    || '|' || (SELECT count(*) FROM pg_proc WHERE proname IN ('telefone_normalizado', 'estado_protecao_compras', 'limpar_dados_de_origem', 'registrar_recusa_limite'))`)
  confere("reversão: a função do fechamento volta idêntica (md5, 17 parâmetros, só service role); sem tabelas, funções, rotina e extensão; fora do histórico",
    revertida.ok && m === md5DoFechamento && n === "17" && acl === ACL && restos === "true|true|0" && tarefa() === "sem pg_cron" && naHistoria() === "0",
    `md5 ${m} (esperado ${md5DoFechamento}) | ${restos} | rotina: ${tarefa()}` + (revertida.ok ? "" : ` | ${revertida.saida.slice(0, 200)}`))

  // 3. Migration com o app atual criando pedidos sem parar ------------------------
  await api("rpc/create_order_from_cart", { corpo: chamadaAtual() }) // aquece o esquema
  let parar = false
  const chamadas = []
  const trafego = (async () => {
    while (!parar) {
      chamadas.push(await api("rpc/create_order_from_cart", { corpo: chamadaAtual() }))
      await sleep(40)
    }
  })()
  await sleep(500)
  const t0 = Date.now()
  const aplicada = psql(`BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'limites_de_compra', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
  const duracao = Date.now() - t0
  await sleep(1500)
  parar = true
  await trafego
  const falhas = chamadas.filter((c) => c.status !== 200 || typeof c.corpo !== "string")
  confere(`migration aplicada numa transação (${duracao} ms) com o app atual chamando a API: nenhuma chamada falhou`,
    aplicada.ok && chamadas.length > 20 && falhas.length === 0,
    `${chamadas.length} chamadas, ${falhas.length} falhas${falhas[0] ? ` (ex.: ${falhas[0].status} ${JSON.stringify(falhas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...chamadas.map((c) => c.ms))} ms` +
      (aplicada.ok ? "" : ` | ${aplicada.saida.slice(0, 200)}`))

  // 4. Depois ---------------------------------------------------------------------
  const depois = await api("rpc/create_order_from_cart", { corpo: { ...chamadaAtual(), p_origem: { situacao: "ok", hash: hash("compat-2") } } })
  confere("depois: a chamada nova funciona; a função é igual à do branch; a rotina de limpeza está agendada",
    depois.status === 200 && funcao() === md5Branch && funcao().startsWith(md5Do39b) && tarefa() === "1" && naHistoria() === "1",
    `HTTP ${depois.status} | ${funcao()} | rotina ${tarefa()}`)
} finally {
  apagarPedidos(NOME)
  if (naHistoria() !== "1") console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
  if (tirouPersonalizacao) recolocarPersonalizacao()
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão da 39b passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
