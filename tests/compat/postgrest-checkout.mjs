#!/usr/bin/env node
// Compatibilidade e reversão da migration do item 38, no Supabase LOCAL, pela
// API de verdade (PostgREST), como os apps chamam:
//   1. a reversão recusa se houver registro de compra, e com a confirmação
//      volta ao estado do item 37 (função idêntica, conferida por md5);
//   2. no estado do item 37, o criar × cancelar em ordens opostas trava (40P01):
//      a demonstração do problema que a migration resolve;
//   3. a migration é aplicada (numa transação, como em produção) enquanto o
//      "app publicado" cria pedidos sem parar pela API, com os 13 parâmetros:
//      nenhuma chamada pode falhar;
//   4. a chamada do app novo (17 parâmetros) passa assim que o PostgREST
//      recarrega o esquema; visitante e cliente logado continuam sem acesso;
//   5. no estado novo, o mesmo criar × cancelar não trava.
// Termina com o banco local igual ao do branch (mesmas migrations).
//
// Uso: pnpm db:local; pnpm test:compat

import { createHmac, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sql } from "../../scripts/banco-local.mjs"
import { adicionaisXY, apagarPedidos, criarECancelar, estoque, sleep, sqlCompra, sqlCompraAnterior } from "../helpers/compra-sql.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261212000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_checkout_robusto.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_checkout_robusto_down.sql`, "utf8")
const NOME = "Teste compat"
const ADMIN = "22222222-2222-4222-8222-2222c0c0c0ca"
const [X, Y] = adicionaisXY()
const estoqueInicial = { X: estoque(X), Y: estoque(Y) }

/** psql com um script inteiro; devolve { ok, saida }. */
function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}

const md5Funcao = () =>
  sql(`SELECT md5(prosrc) || '|' || array_to_string(proacl, ',') || '|' || pronargs FROM pg_proc
        WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace`)
const temColunas = () => sql(`SELECT count(*) FROM information_schema.columns
  WHERE table_schema = 'public' AND column_name IN ('conteudo_hash', 'pix_copia_e_cola', 'pix_txid', 'linha_hash')`)
const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`)

// Corpo da função do item 37, como está na migration 20261210000000 (o prosrc é o texto entre os $function$).
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const m37 = readFileSync("supabase/migrations/20261210000000_status_e_estoque.sql", "utf8")
const ini37 = m37.indexOf("AS $function$", m37.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
const md5Do37 = md5(m37.slice(ini37, m37.indexOf("$function$;", ini37)))

const COR = sql("SELECT id FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1")
const PRODUTO = sql("SELECT id FROM public.products ORDER BY name LIMIT 1")

/** POST na API como o supabase-js faz (rpc). */
async function rpc(corpo, chave = status.SERVICE_ROLE_KEY, bearer = chave) {
  const t0 = Date.now()
  try {
    const r = await fetch(`${status.API_URL}/rest/v1/rpc/create_order_from_cart`, {
      method: "POST",
      headers: { apikey: chave, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    })
    const corpoResposta = await r.json().catch(() => null)
    return { status: r.status, corpo: corpoResposta, ms: Date.now() - t0 }
  } catch (e) {
    return { status: 0, corpo: String(e), ms: Date.now() - t0 }
  }
}

// Exatamente o que o app publicado (antes do item 38) manda: 13 parâmetros.
const chamadaAnterior = () => ({
  p_customer_name: NOME,
  p_customer_phone: "11999999999",
  p_customer_email: null,
  p_customer_notes: null,
  p_customer_id: null,
  p_subtotal: 10,
  p_shipping_cost: 0,
  p_total: 10,
  p_deposit: 5,
  p_balance: 5,
  p_shipping_id: null,
  p_shipping_address: null,
  p_items: [{
    product_id: PRODUTO, personalization_name: null, primary_color_id: COR, secondary_color_id: null,
    glitter_id: null, tassel_color_id: null, packaging_id: null, price: 10, extras: [{ id: X, price: 0 }],
  }],
})

/** JWT de cliente logado (HS256 com o segredo do Supabase local). */
function jwtCliente(sub = randomUUID()) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 600 })}`
  return `${corpo}.${createHmac("sha256", status.JWT_SECRET).update(corpo).digest("base64url")}`
}

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

try {
  const md5Novo = md5Funcao()

  // 1. Reversão -------------------------------------------------------------
  const compraNova = sql(`SET ROLE service_role; ${sqlCompra({ nome: NOME, linhas: [randomUUID()], extras: [X] })}`)
  const recusada = psql(REVERSAO)
  confere("reversão sem confirmação, havendo pedido com registro da compra: recusada, nada muda",
    !recusada.ok && /Há pedidos com o registro da compra/.test(recusada.saida) && md5Funcao() === md5Novo && temColunas() === "4",
    `pedido de teste: ${compraNova.split("\n").pop().slice(0, 12)}…`)

  const revertida = psql(`SET essencia.confirmo_perder_registro_compra = 'sim';\n${REVERSAO}`)
  const [md5Agora, acl, nargs] = md5Funcao().split("|")
  confere("reversão com confirmação: função do item 37 idêntica (md5), só service role, sem as colunas e fora do histórico",
    revertida.ok && md5Agora === md5Do37 && nargs === "13" && acl === "postgres=X/postgres,service_role=X/postgres" &&
      temColunas() === "0" && naHistoria() === "0",
    `md5 ${md5Agora} (esperado ${md5Do37}), ${nargs} parâmetros, permissões ${acl}`)

  // 2. Antes: o travamento mútuo ----------------------------------------------
  const antes = await criarECancelar({ nome: NOME, admin: ADMIN, X, Y, sqlCriacao: sqlCompraAnterior(NOME, [[Y], [X]]) })
  confere("estado do item 37: criar (itens Y,X) × cancelar (X,Y) TRAVA (40P01), o problema que a migration resolve",
    antes.travou, `cancelar: ${antes.rc} | criar: ${antes.rr}`)

  // 3. Migration com o app publicado criando pedidos sem parar -----------------
  // Aquece a API (cache do esquema e conexões) antes de medir.
  await rpc(chamadaAnterior())
  let parar = false
  const chamadas = []
  const trafego = (async () => {
    while (!parar) {
      chamadas.push(await rpc(chamadaAnterior()))
      await sleep(40)
    }
  })()
  await sleep(500)
  const t0 = Date.now()
  const aplicada = psql(
    `BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'checkout_robusto', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`
  )
  const duracao = Date.now() - t0
  await sleep(1500)
  parar = true
  await trafego
  const falhas = chamadas.filter((c) => c.status !== 200 || typeof c.corpo !== "string")
  confere(`migration aplicada numa transação (${duracao} ms) com o app publicado chamando a API: nenhuma chamada falhou`,
    aplicada.ok && chamadas.length > 20 && falhas.length === 0,
    `${chamadas.length} chamadas, ${falhas.length} falhas${falhas[0] ? ` (ex.: ${falhas[0].status} ${JSON.stringify(falhas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...chamadas.map((c) => c.ms))} ms` +
      (aplicada.ok ? "" : ` | ${aplicada.saida.slice(0, 200)}`))

  const depois13 = await rpc(chamadaAnterior())
  const linha = sql(`SELECT (conteudo_hash IS NULL AND pix_txid IS NULL)::text || '|' || (estoque_reservado->>'${X}') FROM public.orders WHERE id = '${depois13.corpo}'`)
  confere("depois da migration, a chamada do app publicado (13 parâmetros) cria como antes: sem PIX gravado, com a reserva",
    depois13.status === 200 && linha === "true|1", `HTTP ${depois13.status}, ${linha}`)

  // 4. App novo pela API, permissões --------------------------------------------
  const codigoNovo = "PED-" + "CMPAT234"
  const itensNovos = [{ product_id: PRODUTO, primary_color_id: COR, price: 10, linha_hash: "a".repeat(64), extras: [{ id: X, price: 0 }] }]
  const { brCode, hash } = await import("../helpers/compra-sql.mjs")
  const corpoNovo = {
    ...chamadaAnterior(),
    p_items: itensNovos,
    p_conteudo_hash: hash("compat"),
    p_code: codigoNovo,
    p_pix_txid: codigoNovo.replace("-", ""),
    p_pix_copia_e_cola: brCode(codigoNovo.replace("-", ""), 5),
  }
  let novo
  const tNovo = Date.now()
  do {
    novo = await rpc(corpoNovo)
    if (novo.status === 200) break
    await sleep(200)
  } while (Date.now() - tNovo < 10000)
  const repetida = await rpc({ ...corpoNovo, p_code: "PED-CMPAT235", p_pix_txid: "PEDCMPAT235", p_pix_copia_e_cola: brCode("PEDCMPAT235", 5) })
  confere("chamada do app novo (17 parâmetros) pela API: cria; repetida, devolve o mesmo pedido",
    novo.status === 200 && repetida.status === 200 && repetida.corpo === novo.corpo,
    `pronta ${Date.now() - tNovo < 300 ? "na hora" : `em ${Date.now() - tNovo} ms`} (recarga do esquema do PostgREST) | HTTP ${novo.status}/${repetida.status}`)

  const anon = await rpc(chamadaAnterior(), status.ANON_KEY)
  const logado = await rpc(chamadaAnterior(), status.ANON_KEY, jwtCliente())
  confere("visitante e cliente logado continuam sem executar a função pela API (42501)",
    anon.corpo?.code === "42501" && logado.corpo?.code === "42501", `visitante HTTP ${anon.status} ${anon.corpo?.code}, logado HTTP ${logado.status} ${logado.corpo?.code}`)

  // Leitura direta das colunas novas pela API (o que um cliente conseguiria fazer à mão).
  const dono = "33333333-3333-4333-8333-3333c0c0c0ca"
  sql(`INSERT INTO auth.users (id, email, aud, role) VALUES ('${dono}', 'dono-compat@teste.invalid', 'authenticated', 'authenticated') ON CONFLICT (id) DO NOTHING`)
  const doDono = await rpc({ ...corpoNovo, p_customer_id: dono, p_items: [{ ...itensNovos[0], linha_hash: "b".repeat(64) }],
    p_code: "PED-CMPAT236", p_pix_txid: "PEDCMPAT236", p_pix_copia_e_cola: brCode("PEDCMPAT236", 5) })
  const ler = async (bearer, tabela, colunas) => {
    const r = await fetch(`${status.API_URL}/rest/v1/${tabela}?select=${colunas}&${tabela === "orders" ? "id" : "order_id"}=eq.${doDono.corpo}`, {
      headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${bearer}` },
    })
    return (await r.json()).length
  }
  const leituras = [
    await ler(status.ANON_KEY, "orders", "pix_copia_e_cola,conteudo_hash"),
    await ler(status.ANON_KEY, "order_items", "linha_hash"),
    await ler(jwtCliente(), "orders", "pix_copia_e_cola"),
    await ler(jwtCliente(dono), "orders", "pix_copia_e_cola,pix_txid"),
  ]
  confere("pela API: visitante e outro cliente não leem o PIX nem os resumos; o dono logado lê o PIX do próprio pedido",
    doDono.status === 200 && JSON.stringify(leituras) === "[0,0,0,1]", `visitante ${leituras[0]}/${leituras[1]}, outro cliente ${leituras[2]}, dono ${leituras[3]}`)
  sql(`DELETE FROM auth.users WHERE id = '${dono}'`)

  // 5. Depois: sem travamento --------------------------------------------------
  const depois = await criarECancelar({ nome: NOME, admin: ADMIN, X, Y, sqlCriacao: sqlCompraAnterior(NOME, [[Y], [X]]) })
  confere("estado novo: o mesmo criar × cancelar termina sem 40P01", !depois.travou && depois.rr.startsWith("R:") && depois.rc === "R:cancelou",
    `cancelar: ${depois.rc} | criar: ${depois.rr}`)

  confere("a função reaplicada é idêntica à da migration do branch (md5 e permissões)", md5Funcao() === md5Novo, md5Funcao())
} finally {
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial.X} WHERE option_id = '${X}';
       UPDATE public.inventory SET quantity = ${estoqueInicial.Y} WHERE option_id = '${Y}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
  // Se algo parou no meio, o banco local pode ter ficado no estado do item 37.
  if (naHistoria() !== "1") console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
