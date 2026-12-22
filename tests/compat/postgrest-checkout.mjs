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
// E o fechamento do caminho anterior (20261213000000), que vem por cima:
//   0. no estado do branch, a chamada de 13 parâmetros é recusada pela API
//      (EA004, nada gravado); a reversão do fechamento devolve a função do
//      item 38 idêntica (md5), com as mesmas permissões;
//   6. o fechamento é aplicado numa transação enquanto o app NOVO cria pedidos
//      sem parar pela API: nenhuma chamada pode falhar; depois, a chamada de
//      13 parâmetros volta a ser recusada.
// A 39b (20261214000000) vem por cima de tudo: é desfeita no começo e reaplicada
// no fim (o teste dela é tests/compat/postgrest-limites.mjs).
// Termina com o banco local igual ao do branch (mesmas migrations).
//
// Uso: pnpm db:local; pnpm test:compat

import { createHmac, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { recolocarPersonalizacao, retirarPersonalizacao } from "../helpers/camada-personalizacao.mjs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sql } from "../../scripts/banco-local.mjs"
import { adicionaisXY, apagarPedidos, brCode, codigo, criarECancelar, estoque, hash, sleep, sqlCompra, sqlCompraAnterior } from "../helpers/compra-sql.mjs"

confereBancoLocal()
// Bloco F: a camada do F1 sai antes e volta no fim (tests/helpers/camada-personalizacao.mjs).
const tirouPersonalizacao = retirarPersonalizacao()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261212000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_checkout_robusto.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_checkout_robusto_down.sql`, "utf8")
const VERSAO_F = "20261213000000"
const FECHAMENTO = readFileSync(`supabase/migrations/${VERSAO_F}_fechar_caminho_anterior.sql`, "utf8")
const REVERSAO_F = readFileSync(`supabase/rollbacks/${VERSAO_F}_fechar_caminho_anterior_down.sql`, "utf8")
const VERSAO_39B = "20261214000000"
const MIGRATION_39B = readFileSync(`supabase/migrations/${VERSAO_39B}_limites_de_compra.sql`, "utf8")
const REVERSAO_39B = readFileSync(`supabase/rollbacks/${VERSAO_39B}_limites_de_compra_down.sql`, "utf8")
const NOME = "Teste compat"
const ADMIN = "22222222-2222-4222-8222-2222c0c0c0ca"
const [X, Y] = adicionaisXY()
const estoqueInicial = { X: estoque(X), Y: estoque(Y) }
// Folga para o tráfego contínuo (dezenas de pedidos); o fim devolve o estoque original.
sql(`UPDATE public.inventory SET quantity = 1000 WHERE option_id IN ('${X}', '${Y}')`)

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
const naHistoria = (v = VERSAO) => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${v}'`)

// Corpo da função do item 37, como está na migration 20261210000000 (o prosrc é o texto entre os $function$).
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const m37 = readFileSync("supabase/migrations/20261210000000_status_e_estoque.sql", "utf8")
const ini37 = m37.indexOf("AS $function$", m37.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
const md5Do37 = md5(m37.slice(ini37, m37.indexOf("$function$;", ini37)))
// E o do item 38 (migration 20261212000000), que a reversão do fechamento devolve.
const ini38 = MIGRATION.indexOf("AS $function$", MIGRATION.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
const md5Do38 = md5(MIGRATION.slice(ini38, MIGRATION.indexOf("$function$;", ini38)))
const ACL = "postgres=X/postgres,service_role=X/postgres"
const pedidosDoTeste = () => sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}'`)

const COR = sql("SELECT id FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1")
const PRODUTO = sql("SELECT id FROM public.products p WHERE coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado' ORDER BY name LIMIT 1")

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
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", aal: "aal2", session_id: sub, exp: Math.floor(Date.now() / 1000) + 600 })}`
  return `${corpo}.${createHmac("sha256", status.JWT_SECRET).update(corpo).digest("base64url")}`
}

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

try {
  // A 39b sai antes (volta ao estado do fechamento) e volta no fim.
  const funcao39b = md5Funcao()
  if (naHistoria(VERSAO_39B) === "1") {
    const r = psql(REVERSAO_39B)
    if (!r.ok) throw new Error(`reversão da 39b: ${r.saida.slice(0, 200)}`)
  }
  const md5Fechado = md5Funcao()

  // 0. Caminho anterior fechado; reversão do fechamento -----------------------
  const n0 = pedidosDoTeste()
  const recusa13 = await rpc(chamadaAnterior())
  confere("estado do branch: a chamada do app de antes do item 38 (13 parâmetros) pela API é recusada (EA004), sem gravar",
    recusa13.status !== 200 && recusa13.corpo?.code === "EA004" && pedidosDoTeste() === n0,
    `HTTP ${recusa13.status} ${recusa13.corpo?.code}: ${String(recusa13.corpo?.message).slice(0, 80)}`)
  const revF = psql(REVERSAO_F)
  const [md5F, aclF, nargsF] = md5Funcao().split("|")
  confere("reversão do fechamento: a função do item 38 volta idêntica (md5), com as mesmas permissões, fora do histórico",
    revF.ok && md5F === md5Do38 && nargsF === "17" && aclF === ACL && naHistoria(VERSAO_F) === "0",
    `md5 ${md5F} (esperado ${md5Do38})` + (revF.ok ? "" : ` | ${revF.saida.slice(0, 200)}`))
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
  const antes = await criarECancelar({ nome: NOME, admin: ADMIN, X, Y, sqlCriacao: sqlCompraAnterior(NOME, [[Y], [X]]), anterior: true })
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

  confere("a função reaplicada é idêntica à da migration do item 38 (md5 e permissões)", md5Funcao() === md5Novo, md5Funcao())

  // 6. Fechamento com o app novo criando pedidos sem parar ----------------------
  const chamadaNova = () => {
    const c = codigo()
    return { ...corpoNovo, p_items: [{ ...itensNovos[0], linha_hash: hash(randomUUID()) }], p_conteudo_hash: hash(randomUUID()),
      p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5) }
  }
  let pararNovo = false
  const novas = []
  const trafegoNovo = (async () => {
    while (!pararNovo) {
      novas.push(await rpc(chamadaNova()))
      await sleep(40)
    }
  })()
  await sleep(500)
  const tF = Date.now()
  const fechada = psql(
    `BEGIN;\n${FECHAMENTO}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO_F}', 'fechar_caminho_anterior', ARRAY[${"$m$" + FECHAMENTO + "$m$"}]);\nCOMMIT;\n`
  )
  const duracaoF = Date.now() - tF
  await sleep(1500)
  pararNovo = true
  await trafegoNovo
  const falhasNovas = novas.filter((c) => c.status !== 200 || typeof c.corpo !== "string")
  confere(`fechamento aplicado numa transação (${duracaoF} ms) com o app novo chamando a API: nenhuma chamada falhou`,
    fechada.ok && novas.length > 20 && falhasNovas.length === 0,
    `${novas.length} chamadas, ${falhasNovas.length} falhas${falhasNovas[0] ? ` (ex.: ${falhasNovas[0].status} ${JSON.stringify(falhasNovas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...novas.map((c) => c.ms))} ms` +
      (fechada.ok ? "" : ` | ${fechada.saida.slice(0, 200)}`))
  const n6 = pedidosDoTeste()
  const depoisF = await rpc(chamadaAnterior())
  confere("depois do fechamento: 13 parâmetros recusados (EA004), nada gravado; função igual à do branch, mesmas permissões",
    depoisF.corpo?.code === "EA004" && pedidosDoTeste() === n6 && md5Funcao() === md5Fechado && naHistoria(VERSAO_F) === "1",
    `HTTP ${depoisF.status} ${depoisF.corpo?.code} | ${md5Funcao()}`)
  const de_novo = psql(`BEGIN;\n${MIGRATION_39B}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO_39B}', 'limites_de_compra', ARRAY[${"$m$" + MIGRATION_39B + "$m$"}]);\nCOMMIT;\n`)
  confere("a 39b reaplicada no fim: a função volta a ser a do branch", de_novo.ok && md5Funcao() === funcao39b, md5Funcao())
} finally {
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial.X} WHERE option_id = '${X}';
       UPDATE public.inventory SET quantity = ${estoqueInicial.Y} WHERE option_id = '${Y}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
  // Se algo parou no meio, o banco local pode ter ficado no estado do item 37.
  if (naHistoria() !== "1" || naHistoria(VERSAO_F) !== "1" || naHistoria(VERSAO_39B) !== "1") console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
  if (tirouPersonalizacao) recolocarPersonalizacao()
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
