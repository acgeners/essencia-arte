#!/usr/bin/env node
// Compatibilidade e reversão da migration do item 39c-2b (fluxos financeiros),
// no Supabase LOCAL, pela API de verdade (PostgREST):
//   1. estado do branch: o app publicado (até a 39c-1) não confirma pagamento
//      nem entrega por UPDATE (recusa segura, nada muda) e continua criando,
//      cancelando e acompanhando; as funções novas só para a administração;
//   2. o limite de linhas da API (1000) trunca a leitura direta, e não os
//      relatórios agregados (conciliação e resumo);
//   3. a reversão recusa com aplicação entre pedidos, inclusive em andamento,
//      e com confirmação registrada; sem elas, devolve o gatilho da 39c-1 e as funções da 2a idênticos
//      (md5), e o app publicado volta a confirmar;
//   4. a migration é reaplicada numa transação com o app publicado criando,
//      cancelando e acompanhando sem parar: nenhuma chamada falha;
//   5. depois: funções iguais às do branch, no histórico, e a confirmação pela API.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; pnpm test:compat

import { createHmac, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sessao, sql } from "../../scripts/banco-local.mjs"
import {
  apagarPedidos, brCode, codigo, esperandoTrava, esperar, hash, liberaConfirmacoes, sleep, sqlPedidoDeApoio, telefoneAleatorio,
} from "../helpers/compra-sql.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261217000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_fluxos_financeiros.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_fluxos_financeiros_down.sql`, "utf8")
const M39C1 = readFileSync("supabase/migrations/20261215000000_devolucao_de_materiais.sql", "utf8")
const M2A = readFileSync("supabase/migrations/20261216000000_livro_financeiro.sql", "utf8")
const NOME = "Teste compat fluxos"
const ADMIN = "22222222-2222-4222-8222-2222c0c0392c"
const CLIENTE = "33333333-3333-4333-8333-3333c0c0392c"
const PRODUTO = sql("SELECT id FROM public.products ORDER BY name LIMIT 1")
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")

const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const corpo = (arquivo, cabecalho) => {
  const i = arquivo.indexOf("AS $$", arquivo.indexOf(cabecalho)) + "AS $$".length
  return arquivo.slice(i, arquivo.indexOf("$$;", i))
}
const ESPERADO_REVERTIDO = {
  orders_status_guard: md5(corpo(M39C1, "FUNCTION public.orders_status_guard()")),
  registrar_saida: md5(corpo(M2A, "FUNCTION public.registrar_saida(")),
  anular_movimento: md5(corpo(M2A, "FUNCTION public.anular_movimento(")),
  liquido_do_pedido: md5(corpo(M2A, "FUNCTION public.liquido_do_pedido(")),
}
const md5Funcao = (nome) => sql(`SELECT coalesce((SELECT md5(prosrc) FROM pg_proc WHERE proname = '${nome}' AND pronamespace = 'public'::regnamespace), 'nenhuma')`)
const FUNCOES = ["orders_status_guard", "registrar_saida", "anular_movimento", "liquido_do_pedido", "confirmar_pagamento", "confirmar_entrega", "aplicar_valor", "resumo_financeiro", "conciliacao", "pendencias_financeiras", "pix_devolviveis", "livro_recebimento_informado"]
const funcoes = () => FUNCOES.map((f) => `${f}:${md5Funcao(f)}`).join(" ")
const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`)
const colunas2b = () => sql(`SELECT count(*) FROM information_schema.columns WHERE table_name = 'movimentos_do_pedido' AND column_name IN ('par_id', 'pedido_relacionado', 'consentimento')`)
  + "|" + sql(`SELECT count(*) FROM information_schema.columns WHERE table_name = 'situacao_financeira' AND column_name IN ('aplicado_entrada', 'aplicado_saida')`)
  + "|" + sql("SELECT to_regclass('public.confirmacoes_do_pedido') IS NOT NULL")

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}
function jwt(sub) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const c = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 900 })}`
  return `${c}.${createHmac("sha256", status.JWT_SECRET).update(c).digest("base64url")}`
}
const TOKEN_ADMIN = jwt(ADMIN)
const TOKEN_CLIENTE = jwt(CLIENTE)
async function api(caminho, { metodo = "POST", corpo: c, token = status.SERVICE_ROLE_KEY } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(`${status.API_URL}/rest/v1/${caminho}`, {
      method: metodo,
      headers: { apikey: token === status.SERVICE_ROLE_KEY ? token : status.ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
      body: c === undefined ? undefined : JSON.stringify(c),
    })
    return { status: r.status, corpo: await r.json().catch(() => null), ms: Date.now() - t0 }
  } catch (e) {
    return { status: 0, corpo: String(e), ms: Date.now() - t0 }
  }
}
function compraDoApp() {
  const c = codigo()
  return {
    p_customer_name: NOME, p_customer_phone: telefoneAleatorio(), p_customer_email: null, p_customer_notes: null, p_customer_id: null,
    p_subtotal: 10, p_shipping_cost: 0, p_total: 10, p_deposit: 5, p_balance: 5, p_shipping_id: null, p_shipping_address: null,
    p_items: [{ product_id: PRODUTO, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [] }],
    p_conteudo_hash: hash(randomUUID()), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5),
  }
}
const pedidoNovo = () => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()
const leva = (id, ...passos) => {
  for (const s of passos) sql(`${liberaConfirmacoes(id)} UPDATE public.orders SET status = '${s}' WHERE id = '${id}';`)
}
const rec = (valor) => ({ valor, data: HOJE, meio: "dinheiro" })
const consent = { meio: "whatsapp", data: HOJE, descricao: "cliente pediu para usar no pedido novo", cliente_concordou: true }

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES
       ('${ADMIN}', 'admin-compat-fluxos@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}'),
       ('${CLIENTE}', 'cliente-compat-fluxos@teste.invalid', 'authenticated', 'authenticated', '{}')
     ON CONFLICT (id) DO NOTHING`)

try {
  // 1. Estado do branch -------------------------------------------------------------------
  const funcoesBranch = funcoes()
  const p = pedidoNovo()
  const confPatch = await api(`orders?id=eq.${p}&status=eq.pending_payment&select=status`, { metodo: "PATCH", corpo: { status: "payment_confirmed" }, token: TOKEN_ADMIN })
  const q = pedidoNovo()
  leva(q, "payment_confirmed", "in_production", "ready", "shipped")
  const entPatch = await api(`orders?id=eq.${q}&status=eq.shipped&select=status`, { metodo: "PATCH", corpo: { status: "delivered" }, token: TOKEN_ADMIN })
  const criado = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
  const cancelado = await api("rpc/cancelar_pedido", { corpo: { p_pedido: criado.corpo, p_status_esperado: "pending_payment" }, token: TOKEN_ADMIN })
  const acompanhado = await api("rpc/track_order", { corpo: { p_code: sql(`SELECT code FROM public.orders WHERE id = '${criado.corpo}'`) }, token: status.ANON_KEY })
  confere("app publicado: confirmar pagamento e entrega por UPDATE é recusado (23514, nada muda); criar, cancelar e acompanhar seguem",
    confPatch.corpo?.code === "23514" && confPatch.corpo?.hint === "confirmar_pelo_livro" && entPatch.corpo?.hint === "confirmar_entrega_pelo_livro" &&
      sql(`SELECT status FROM public.orders WHERE id = '${p}'`) === "pending_payment" && sql(`SELECT status FROM public.orders WHERE id = '${q}'`) === "shipped" &&
      criado.status === 200 && cancelado.status === 200 && acompanhado.corpo?.[0]?.status === "cancelled",
    `${confPatch.status} ${confPatch.corpo?.hint} | ${entPatch.status} ${entPatch.corpo?.hint} | ${criado.status} ${cancelado.status} ${acompanhado.status}`)

  const conf = await api("rpc/confirmar_pagamento", { corpo: { p_pedido: p, p_status_esperado: "pending_payment", p_recebimento: rec(5), p_chave: randomUUID() }, token: TOKEN_ADMIN })
  const semDeclaracao = await api("rpc/confirmar_entrega", { corpo: { p_pedido: q, p_status_esperado: "shipped", p_chave: randomUUID(), p_confirmo_saldo: true }, token: TOKEN_ADMIN })
  const ent = await api("rpc/confirmar_entrega", {
    corpo: { p_pedido: q, p_status_esperado: "shipped", p_chave: randomUUID(), p_confirmo_saldo: true, p_declaracao: "entregue na retirada; cliente pagará o restante" },
    token: TOKEN_ADMIN,
  })
  const declarada = sql(`SELECT tipo || '|' || saldo_declarado || '|' || declaracao FROM public.confirmacoes_do_pedido WHERE order_id = '${q}'`)
  const o = pedidoNovo()
  await api("rpc/registrar_recebimento", { corpo: { p_pedido: o, p_valor: 5, p_data: HOJE, p_meio: "pix", p_chave: randomUUID() }, token: TOKEN_ADMIN })
  await api("rpc/cancelar_pedido", { corpo: { p_pedido: o, p_status_esperado: "pending_payment" }, token: TOKEN_ADMIN })
  const d = pedidoNovo()
  const apl = await api("rpc/aplicar_valor", { corpo: { p_origem: o, p_destino: d, p_valor: 5, p_consentimento: consent, p_chave: randomUUID(), p_confirmo_titulares_diferentes: true }, token: TOKEN_ADMIN })
  const negados = [
    await api("rpc/confirmar_pagamento", { corpo: { p_pedido: d, p_status_esperado: "pending_payment", p_chave: randomUUID() }, token: TOKEN_CLIENTE }),
    await api("rpc/aplicar_valor", { corpo: { p_origem: o, p_destino: d, p_valor: 1, p_consentimento: consent, p_chave: randomUUID() }, token: status.ANON_KEY }),
    await api("rpc/resumo_financeiro", { corpo: { p_de: HOJE, p_ate: HOJE }, token: status.SERVICE_ROLE_KEY }),
  ]
  confere("painel novo pela API: confirma pagamento (com o recebimento), entrega com saldo (só com a declaração, registrada) e aplica; cliente, visitante e servidor não (42501)",
    conf.corpo?.status === "payment_confirmed" && semDeclaracao.corpo?.hint === "declaracao_obrigatoria" && ent.corpo?.status === "delivered" && ent.corpo?.saldo === 10 &&
      declarada === "entrega|10.00|entregue na retirada; cliente pagará o restante" && apl.corpo?.saida?.id && negados.every((n) => n.corpo?.code === "42501"),
    `${conf.status} ${conf.corpo?.status} | sem declaração: ${semDeclaracao.status} ${semDeclaracao.corpo?.hint} | ${ent.status} saldo ${ent.corpo?.saldo} (${declarada}) | ${apl.status} | ${negados.map((n) => `${n.status} ${n.corpo?.code}`).join(" ")}`)

  // 2. Limite de linhas: a leitura direta trunca; os agregados não ----------------------------
  const muitos = pedidoNovo()
  sql(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
       SELECT count(public.registrar_recebimento('${muitos}', 0.01, '${HOJE}', 'dinheiro', NULL, NULL, gen_random_uuid(), true)) FROM generate_series(1, 1005);`)
  const direto = await api(`movimentos_do_pedido?order_id=eq.${muitos}&select=id`, { metodo: "GET", token: TOKEN_ADMIN })
  const conc = await api("rpc/conciliacao", { corpo: { p_de: HOJE, p_ate: HOJE }, token: TOKEN_ADMIN })
  const doPedido = Array.isArray(conc.corpo) ? conc.corpo.filter((l) => l.order_id === muitos).length : -1
  const resumo = await api("rpc/resumo_financeiro", { corpo: { p_de: HOJE, p_ate: HOJE }, token: TOKEN_ADMIN })
  const totalHoje = sql(`SELECT count(*) FROM public.movimentos_do_pedido m WHERE m.tipo IN ('recebimento', 'saida') AND m.data_no_banco = '${HOJE}' AND public.movimento_efetivo(m.id)`)
  confere("1005 lançamentos num pedido: a leitura direta pela API para em 1000; a conciliação traz os 1005 e o resumo conta todos",
    direto.corpo?.length === 1000 && doPedido === 1005 && String(resumo.corpo?.caixa?.lancamentos) === totalHoje,
    `direto ${direto.corpo?.length} | conciliação ${doPedido} | resumo ${resumo.corpo?.caixa?.lancamentos} de ${totalHoje}`)

  // 3. Reversão --------------------------------------------------------------------------
  const recusada = psql(REVERSAO)
  confere("reversão com aplicação entre pedidos: recusada; nada muda",
    !recusada.ok && /Há aplicações entre pedidos/.test(recusada.saida) && naHistoria() === "1" && colunas2b() === "3|2|t", colunas2b())

  apagarPedidos(NOME)
  const c1 = pedidoNovo()
  const soConfirmacao = await api("rpc/confirmar_pagamento", { corpo: { p_pedido: c1, p_status_esperado: "pending_payment", p_recebimento: rec(5), p_chave: randomUUID() }, token: TOKEN_ADMIN })
  const recusadaConf = psql(REVERSAO)
  confere("reversão com uma confirmação registrada (sem aplicações): recusada; nada muda",
    soConfirmacao.corpo?.status === "payment_confirmed" && !recusadaConf.ok && /Há confirmações registradas/.test(recusadaConf.saida) && naHistoria() === "1" && colunas2b() === "3|2|t",
    `${soConfirmacao.corpo?.status} | ${colunas2b()}`)

  apagarPedidos(NOME)
  const o2 = pedidoNovo()
  const d2 = pedidoNovo()
  sql(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
       SELECT public.registrar_recebimento('${o2}', 5, '${HOJE}', 'dinheiro', NULL, NULL, gen_random_uuid(), true);
       SELECT public.cancelar_pedido('${o2}', 'pending_payment', NULL);`)
  const semAplicacoes = sql("SELECT count(*) FROM public.movimentos_do_pedido WHERE tipo LIKE 'aplicacao%'") === "0"
  const aplica = sessao("fx-aplica")
  const reverte = sessao("fx-reversao")
  aplica.enviar(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
    SELECT 'C:' || (public.aplicar_valor('${o2}', '${d2}', 5, '${JSON.stringify(consent)}'::jsonb, gen_random_uuid(), true) ->> 'repetido');`)
  await esperar(() => /C:/.test(aplica.saida()))
  reverte.enviar(REVERSAO)
  const esperou = await esperar(() => esperandoTrava("fx-reversao"))
  aplica.enviar("COMMIT;")
  aplica.encerrar()
  reverte.encerrar()
  await Promise.all([aplica.fim, reverte.fim])
  confere("reversão durante uma aplicação em andamento: espera, vê a aplicação confirmada e recusa",
    semAplicacoes && esperou && /Há aplicações entre pedidos/.test(reverte.saida()) && naHistoria() === "1",
    `sem aplicações antes: ${semAplicacoes} | esperou: ${esperou} | histórico ${naHistoria()}`)

  apagarPedidos(NOME)
  const revertida = psql(REVERSAO)
  const iguais = Object.entries(ESPERADO_REVERTIDO).map(([f, m]) => `${f}:${md5Funcao(f) === m ? "igual" : "DIFERENTE"}`)
  const p3 = pedidoNovo()
  const confAntigo = await api(`orders?id=eq.${p3}&status=eq.pending_payment&select=status`, { metodo: "PATCH", corpo: { status: "payment_confirmed" }, token: TOKEN_ADMIN })
  confere("reversão sem aplicações: gatilho da 39c-1 e funções da 2a idênticos (md5); sem as funções e colunas da 2b; o app publicado volta a confirmar",
    revertida.ok && iguais.every((x) => x.endsWith("igual")) && md5Funcao("confirmar_pagamento") === "nenhuma" && colunas2b() === "0|0|f" &&
      naHistoria() === "0" && confAntigo.corpo?.[0]?.status === "payment_confirmed",
    `${iguais.join(" ")} | colunas ${colunas2b()} | confirmar (UPDATE): ${confAntigo.status}` + (revertida.ok ? "" : ` | ${revertida.saida.slice(0, 200)}`))

  // 4. Migration reaplicada com o app publicado chamando a API sem parar ---------------------
  let parar = false
  const chamadas = []
  const trafego = (async () => {
    while (!parar) {
      const c = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
      chamadas.push(c)
      if (typeof c.corpo === "string") {
        const x = await api("rpc/cancelar_pedido", { corpo: { p_pedido: c.corpo, p_status_esperado: "pending_payment" }, token: TOKEN_ADMIN })
        chamadas.push(x)
        const t = await api("rpc/track_order", { corpo: { p_code: "PED-NAOEXIST" }, token: status.ANON_KEY })
        chamadas.push(t)
      }
      await sleep(30)
    }
  })()
  await sleep(500)
  const t0 = Date.now()
  const aplicada = psql(`BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'fluxos_financeiros', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
  const duracao = Date.now() - t0
  await sleep(1500)
  parar = true
  await trafego
  const falhas = chamadas.filter((c) => c.status !== 200)
  confere(`migration reaplicada numa transação (${duracao} ms) com o app publicado criando, cancelando e acompanhando: nenhuma chamada falhou`,
    aplicada.ok && chamadas.length > 20 && falhas.length === 0,
    `${chamadas.length} chamadas, ${falhas.length} falhas${falhas[0] ? ` (ex.: ${falhas[0].status} ${JSON.stringify(falhas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...chamadas.map((c) => c.ms))} ms` +
      (aplicada.ok ? "" : ` | ${aplicada.saida.slice(0, 200)}`))

  // 5. Depois -------------------------------------------------------------------------------
  const z = pedidoNovo()
  let depois
  for (let i = 0; i < 20; i++) {
    depois = await api("rpc/confirmar_pagamento", { corpo: { p_pedido: z, p_status_esperado: "pending_payment", p_recebimento: rec(5), p_chave: randomUUID() }, token: TOKEN_ADMIN })
    if (depois.status !== 404 && depois.corpo?.code !== "PGRST202") break
    await sleep(250)
  }
  confere("depois: funções iguais às do branch, no histórico; a confirmação pela API funciona",
    funcoes() === funcoesBranch && naHistoria() === "1" && depois.corpo?.status === "payment_confirmed",
    `HTTP ${depois.status} ${depois.corpo?.status ?? depois.corpo?.code} | funções ${funcoes() === funcoesBranch ? "iguais" : "DIFERENTES"}`)
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id IN ('${ADMIN}', '${CLIENTE}')`)
  if (naHistoria() !== "1") console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão da 39c-2b passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
