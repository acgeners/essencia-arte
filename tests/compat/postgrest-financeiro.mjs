#!/usr/bin/env node
// Compatibilidade e reversão da migration do item 39c-2a (livro financeiro), no
// Supabase LOCAL, pela API de verdade (PostgREST), como os apps chamam:
//   1. estado do branch: o app publicado (até a 39c-1) continua criando,
//      confirmando, cancelando e acompanhando pedidos; as funções novas só para a
//      administração; o livro não é lido nem escrito direto pela API (nem pelo
//      servidor); a situação só para a administração; a leitura para as telas do
//      cliente só para o servidor;
//   2. a reversão recusa com qualquer lançamento (sem confirmação que libere),
//      inclusive com um lançamento em andamento (espera e recusa); sem
//      lançamentos, apaga só o que a migration criou (a 39c-1 fica igual);
//   3. a migration é reaplicada numa transação com o app publicado criando,
//      confirmando e acompanhando pedidos sem parar: nenhuma chamada falha;
//   4. depois: funções iguais às do branch, no histórico, e o lançamento pela API.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; pnpm test:compat

import { createHmac, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sessao, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, brCode, codigo, esperandoTrava, esperar, hash, sleep, sqlPedidoDeApoio, telefoneAleatorio } from "../helpers/compra-sql.mjs"
import { desfazer2b, reaplicar2b } from "../helpers/camada-2b.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261216000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_livro_financeiro.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_livro_financeiro_down.sql`, "utf8")
const NOME = "Teste compat livro"
const ADMIN = "22222222-2222-4222-8222-2222c0c03920"
const CLIENTE = "33333333-3333-4333-8333-3333c0c03920"
const PRODUTO = sql("SELECT id FROM public.products ORDER BY name LIMIT 1")
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")

const FUNCOES = "('registrar_recebimento', 'registrar_saida', 'anular_movimento', 'entrada_recebida', 'liquido_do_pedido', 'movimento_efetivo', 'livro_conferir_lancamento', 'livro_conferir_transacao', 'livro_financeiro_guard')"
const funcoes = () => sql(`SELECT coalesce(string_agg(proname || ':' || md5(prosrc) || ':' || coalesce(array_to_string(proacl, ','), 'padrao'), ' ' ORDER BY proname), 'nenhuma')
  FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ${FUNCOES}`)
const objetos = () => sql(`SELECT (to_regclass('public.movimentos_do_pedido') IS NOT NULL)::text || '|' || (to_regclass('public.livro_financeiro') IS NOT NULL)::text
  || '|' || (to_regclass('public.situacao_financeira') IS NOT NULL)::text
  || '|' || (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ${FUNCOES})`)
const da39c1 = () => sql(`SELECT md5(prosrc) FROM pg_proc WHERE proname = 'cancelar_pedido'`) + "|" + sql(`SELECT md5(prosrc) FROM pg_proc WHERE proname = 'orders_status_guard'`)
const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`)
const lancamentos = () => {
  try {
    return sql("SELECT count(*) FROM public.movimentos_do_pedido")
  } catch {
    return "sem tabela"
  }
}

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}

function jwt(sub) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 900 })}`
  return `${corpo}.${createHmac("sha256", status.JWT_SECRET).update(corpo).digest("base64url")}`
}
const TOKEN_ADMIN = jwt(ADMIN)
const TOKEN_CLIENTE = jwt(CLIENTE)

async function api(caminho, { metodo = "POST", corpo: c, token = status.SERVICE_ROLE_KEY } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(`${status.API_URL}/rest/v1/${caminho}`, {
      method: metodo,
      headers: {
        apikey: token === status.SERVICE_ROLE_KEY ? token : status.ANON_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: c === undefined ? undefined : JSON.stringify(c),
    })
    return { status: r.status, corpo: await r.json().catch(() => null), ms: Date.now() - t0 }
  } catch (e) {
    return { status: 0, corpo: String(e), ms: Date.now() - t0 }
  }
}

/** O app publicado: cria (17 parâmetros), confirma por UPDATE, acompanha pelo código. */
function compraDoApp() {
  const c = codigo()
  return {
    p_customer_name: NOME, p_customer_phone: telefoneAleatorio(), p_customer_email: null, p_customer_notes: null, p_customer_id: null,
    p_subtotal: 10, p_shipping_cost: 0, p_total: 10, p_deposit: 5, p_balance: 5, p_shipping_id: null, p_shipping_address: null,
    p_items: [{ product_id: PRODUTO, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [] }],
    p_conteudo_hash: hash(randomUUID()), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5),
  }
}
const recebimento = (pedido, valor, chave = randomUUID(), token = TOKEN_ADMIN) =>
  api("rpc/registrar_recebimento", { corpo: { p_pedido: pedido, p_valor: valor, p_data: HOJE, p_meio: "dinheiro", p_chave: chave }, token })
const pedidoNovo = () => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES
       ('${ADMIN}', 'admin-compat-livro@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}'),
       ('${CLIENTE}', 'cliente-compat-livro@teste.invalid', 'authenticated', 'authenticated', '{}')
     ON CONFLICT (id) DO NOTHING`)

// A 39c-2b vem por cima: desfeita aqui, reaplicada no fim (tests/helpers/camada-2b.mjs).
const tinha2b = desfazer2b()

try {
  // 1. Estado do branch -------------------------------------------------------------
  const funcoesBranch = funcoes()
  const da39c1Branch = da39c1()
  const criado = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
  const confirmado = await api(`orders?id=eq.${criado.corpo}&status=eq.pending_payment&select=status`, { metodo: "PATCH", corpo: { status: "payment_confirmed" }, token: TOKEN_ADMIN })
  const outro = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
  const cancelado = await api("rpc/cancelar_pedido", { corpo: { p_pedido: outro.corpo, p_status_esperado: "pending_payment" }, token: TOKEN_ADMIN })
  const codigoCriado = sql(`SELECT code FROM public.orders WHERE id = '${criado.corpo}'`)
  const acompanhado = await api("rpc/track_order", { corpo: { p_code: codigoCriado }, token: status.ANON_KEY })
  confere("app publicado: cria, confirma (UPDATE), cancela (39c-1) e acompanha pela API como antes",
    criado.status === 200 && confirmado.corpo?.length === 1 && cancelado.status === 200 && acompanhado.corpo?.[0]?.status === "payment_confirmed",
    `${criado.status} ${confirmado.status} ${cancelado.status} ${acompanhado.status}`)

  const chave = randomUUID()
  const r1 = await recebimento(criado.corpo, 5, chave)
  const r2 = await recebimento(criado.corpo, 5, chave)
  const negados = [await recebimento(criado.corpo, 1, randomUUID(), TOKEN_CLIENTE), await recebimento(criado.corpo, 1, randomUUID(), status.ANON_KEY), await recebimento(criado.corpo, 1, randomUUID(), status.SERVICE_ROLE_KEY)]
  confere("lançar pela API: a administração lança; a mesma chave devolve o mesmo lançamento; cliente, visitante e servidor não (42501)",
    r1.status === 200 && r2.corpo?.id === r1.corpo?.id && r2.corpo?.repetido === true && negados.every((n) => n.corpo?.code === "42501"),
    `${r1.status} repetido=${r2.corpo?.repetido} | ${negados.map((n) => `${n.status} ${n.corpo?.code}`).join(" | ")}`)

  const direto = [
    await api("movimentos_do_pedido?select=id", { metodo: "GET", token: status.ANON_KEY }),
    await api("movimentos_do_pedido?select=id", { metodo: "GET", token: status.SERVICE_ROLE_KEY }),
    await api(`movimentos_do_pedido?id=eq.${r1.corpo?.id}`, { metodo: "PATCH", corpo: { valor: 1 }, token: TOKEN_ADMIN }),
    await api(`movimentos_do_pedido?id=eq.${r1.corpo?.id}`, { metodo: "DELETE", token: TOKEN_ADMIN }),
    await api("movimentos_do_pedido", { corpo: { order_id: criado.corpo, tipo: "recebimento", valor: 1, data_no_banco: HOJE, meio: "pix", chave: randomUUID(), registrado_por: ADMIN }, token: TOKEN_ADMIN }),
  ]
  const doCliente = await api("movimentos_do_pedido?select=id", { metodo: "GET", token: TOKEN_CLIENTE })
  confere("livro direto pela API: visitante e servidor não leem; ninguém altera, apaga ou insere (42501); o cliente vê 0 linhas",
    direto.every((d) => d.corpo?.code === "42501") && doCliente.status === 200 && doCliente.corpo?.length === 0,
    direto.map((d) => `${d.status} ${d.corpo?.code}`).join(" | ") + ` | cliente: ${doCliente.status} ${doCliente.corpo?.length}`)

  const sitAdmin = await api(`situacao_financeira?order_id=eq.${criado.corpo}&select=situacao,liquido`, { metodo: "GET", token: TOKEN_ADMIN })
  const sitCliente = await api("situacao_financeira?select=order_id", { metodo: "GET", token: TOKEN_CLIENTE })
  const sitAnon = await api("situacao_financeira?select=order_id", { metodo: "GET", token: status.ANON_KEY })
  const entServ = await api("rpc/entrada_recebida", { corpo: { p_codigos: [codigoCriado] } })
  const entAnon = await api("rpc/entrada_recebida", { corpo: { p_codigos: [codigoCriado] }, token: status.ANON_KEY })
  confere("situação: a administração lê (restante a receber); o cliente vê 0; visitante não; a leitura das telas do cliente é só do servidor",
    sitAdmin.corpo?.[0]?.situacao === "restante_a_receber" && sitCliente.corpo?.length === 0 && sitAnon.corpo?.code === "42501" &&
      Number(entServ.corpo?.[0]?.recebido) === 5 && entAnon.corpo?.code === "42501",
    `${JSON.stringify(sitAdmin.corpo)} | cliente ${sitCliente.corpo?.length} | visitante ${sitAnon.status} | servidor ${JSON.stringify(entServ.corpo)} | visitante ${entAnon.status}`)

  // 2. Reversão ----------------------------------------------------------------------
  const recusada = psql(REVERSAO)
  confere("reversão com lançamentos: recusada, sem confirmação que libere; nada muda",
    !recusada.ok && /Registro financeiro não se apaga/.test(recusada.saida) && objetos() === "true|true|true|9" && naHistoria() === "1",
    objetos())

  apagarPedidos(NOME) // limpa os lançamentos de teste (só no banco local, com as guardas desligadas)
  const vazio = lancamentos() === "0"
  const p = pedidoNovo()
  const lanca = sessao("lv-lanca")
  const reverte = sessao("lv-reversao")
  lanca.enviar(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
    SELECT 'C:' || (public.registrar_recebimento('${p}', 2, '${HOJE}', 'dinheiro', NULL, NULL, '${randomUUID()}', false) ->> 'id');`)
  await esperar(() => /C:/.test(lanca.saida()))
  reverte.enviar(REVERSAO)
  const esperou = await esperar(() => esperandoTrava("lv-reversao"))
  lanca.enviar("COMMIT;")
  lanca.encerrar()
  reverte.encerrar()
  await Promise.all([lanca.fim, reverte.fim])
  confere("reversão durante um lançamento em andamento: espera, vê o lançamento confirmado e recusa",
    vazio && esperou && /Registro financeiro não se apaga/.test(reverte.saida()) && lancamentos() === "1" && naHistoria() === "1",
    `livro vazio antes: ${vazio} | esperou: ${esperou} | lançamentos: ${lancamentos()} | histórico ${naHistoria()}`)

  apagarPedidos(NOME)
  const revertida = psql(REVERSAO)
  const depoisCria = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
  confere("reversão sem lançamentos: apaga só o que a migration criou; a 39c-1 igual; o app publicado continua criando",
    revertida.ok && objetos() === "false|false|false|0" && naHistoria() === "0" && da39c1() === da39c1Branch && depoisCria.status === 200,
    `${objetos()} | 39c-1 ${da39c1() === da39c1Branch ? "igual" : "MUDOU"}` + (revertida.ok ? "" : ` | ${revertida.saida.slice(0, 200)}`))

  // 3. Migration reaplicada com o app publicado chamando a API sem parar --------------
  let parar = false
  const chamadas = []
  const trafego = (async () => {
    while (!parar) {
      const c = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
      chamadas.push(c)
      if (typeof c.corpo === "string") {
        const u = await api(`orders?id=eq.${c.corpo}&status=eq.pending_payment&select=code`, { metodo: "PATCH", corpo: { status: "payment_confirmed" }, token: TOKEN_ADMIN })
        chamadas.push({ ...u, status: u.corpo?.length === 1 ? u.status : -1 })
        const t = await api("rpc/track_order", { corpo: { p_code: u.corpo?.[0]?.code ?? "x" }, token: status.ANON_KEY })
        chamadas.push({ ...t, status: t.corpo?.length === 1 ? t.status : -1 })
      }
      await sleep(30)
    }
  })()
  await sleep(500)
  const t0 = Date.now()
  const aplicada = psql(`BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'livro_financeiro', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
  const duracao = Date.now() - t0
  await sleep(1500)
  parar = true
  await trafego
  const falhas = chamadas.filter((c) => c.status !== 200)
  confere(`migration reaplicada numa transação (${duracao} ms) com o app publicado criando, confirmando e acompanhando: nenhuma chamada falhou`,
    aplicada.ok && chamadas.length > 20 && falhas.length === 0,
    `${chamadas.length} chamadas, ${falhas.length} falhas${falhas[0] ? ` (ex.: ${falhas[0].status} ${JSON.stringify(falhas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...chamadas.map((c) => c.ms))} ms` +
      (aplicada.ok ? "" : ` | ${aplicada.saida.slice(0, 200)}`))

  // 4. Depois --------------------------------------------------------------------------
  const z = pedidoNovo()
  let depois
  for (let i = 0; i < 20; i++) {
    depois = await recebimento(z, 1)
    if (depois.status !== 404 && depois.corpo?.code !== "PGRST202") break
    await sleep(250) // o PostgREST recarrega o esquema
  }
  confere("depois: funções iguais às do branch, no histórico; o lançamento pela API funciona",
    funcoes() === funcoesBranch && naHistoria() === "1" && depois.status === 200 && !!depois.corpo?.id,
    `HTTP ${depois.status} ${depois.corpo?.code ?? ""} | funções ${funcoes() === funcoesBranch ? "iguais" : "DIFERENTES"}`)
} finally {
  reaplicar2b(tinha2b)
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id IN ('${ADMIN}', '${CLIENTE}')`)
  if (naHistoria() !== "1") console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão da 39c-2a passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
