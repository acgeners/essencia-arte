#!/usr/bin/env node
// Compatibilidade e reversão da migration do item 39c-1 (devolução de
// materiais no cancelamento), no Supabase LOCAL, pela API de verdade
// (PostgREST), como os painéis chamam:
//   1. estado do branch, com o painel PUBLICADO (cancela por UPDATE com o status
//      esperado): antes da produção, cancela e devolve tudo, com registro; em
//      produção, é recusado (23514), sem mudar nada; a função antiga de
//      cancelamento também. O painel NOVO cancela pela função cancelar_pedido;
//      repetir dá EA007 com o status atual; decisão ausente dá 22023 com o
//      motivo; cliente, visitante e service role não executam; o registro não
//      é escrito à mão;
//   2. a reversão espera um cancelamento em andamento e, quando ele confirma,
//      recusa (o registro dele não pode ser apagado); recusa se houver registro de devolução; com a confirmação,
//      devolve o gatilho do item 37 idêntico (md5) e o painel publicado volta a
//      cancelar em produção como antes (devolução integral);
//   3. a migration é reaplicada numa transação enquanto o painel publicado cria
//      e cancela pedidos sem parar pela API: nenhuma chamada pode falhar;
//   4. depois: o gatilho e a função iguais aos do branch, de novo no histórico,
//      e a função nova responde pela API.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; pnpm test:compat

import { createHmac, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sessao, sql } from "../../scripts/banco-local.mjs"
import {
  adicionaisXY, apagarPedidos, brCode, codigo, esperandoTrava, esperar, estoque, hash, liberaConfirmacoes, sleep, sqlPedidoDeApoio, telefoneAleatorio,
} from "../helpers/compra-sql.mjs"
import { desfazer2b, reaplicar2b } from "../helpers/camada-2b.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")

const VERSAO = "20261215000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_devolucao_de_materiais.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_devolucao_de_materiais_down.sql`, "utf8")
const ITEM37 = readFileSync("supabase/migrations/20261210000000_status_e_estoque.sql", "utf8")
const NOME = "Teste compat devolução"
const ADMIN = "22222222-2222-4222-8222-2222c0c0d39c"
const CLIENTE = "33333333-3333-4333-8333-3333c0c0d39c"
const PRODUTO = sql("SELECT id FROM public.products ORDER BY name LIMIT 1")
const [X] = adicionaisXY()
const estoqueInicial = estoque(X)

const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const corpoDoGatilho = (arquivo) => {
  const i = arquivo.indexOf("AS $$", arquivo.indexOf("FUNCTION public.orders_status_guard()")) + "AS $$".length
  return arquivo.slice(i, arquivo.indexOf("$$;", i))
}
const md5Item37 = md5(corpoDoGatilho(ITEM37))
const md5Do39c1 = md5(corpoDoGatilho(MIGRATION))
const gatilho = () => sql(`SELECT md5(prosrc) || '|' || array_to_string(proacl, ',') FROM pg_proc
  WHERE proname = 'orders_status_guard' AND pronamespace = 'public'::regnamespace`)
const funcaoNova = () => sql(`SELECT coalesce((SELECT md5(prosrc) || '|' || array_to_string(proacl, ',') FROM pg_proc
  WHERE proname = 'cancelar_pedido' AND pronamespace = 'public'::regnamespace), 'nenhuma')`)
const objetos39c1 = () => sql(`SELECT
    (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'devolucao_estoque')
    || '|' || (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('cancelar_pedido', 'orders_devolucao_guard', 'devolucao_estoque_valida'))
    || '|' || (SELECT count(*) FROM pg_trigger WHERE tgname = 'orders_devolucao_guard')
    || '|' || (SELECT count(*) FROM pg_constraint WHERE conname IN ('orders_devolucao_estoque_formato', 'orders_devolucao_so_cancelado'))`)
const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`)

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

async function api(caminho, { metodo = "POST", corpo: c, token = status.SERVICE_ROLE_KEY, chave = status.ANON_KEY } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(`${status.API_URL}/rest/v1/${caminho}`, {
      method: metodo,
      headers: {
        apikey: token === status.SERVICE_ROLE_KEY ? token : chave,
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

/** O painel publicado (itens 37 a 39b) muda o status por UPDATE, só se ainda estiver no status da tela. */
const painelPublicado = (id, de, para) =>
  api(`orders?id=eq.${id}&status=eq.${de}&select=status`, { metodo: "PATCH", corpo: { status: para }, token: TOKEN_ADMIN })
/** O painel novo (39c-1) cancela pela função. */
const painelNovo = (id, de, devolver = null, token = TOKEN_ADMIN) =>
  api("rpc/cancelar_pedido", { corpo: { p_pedido: id, p_status_esperado: de, p_devolver: devolver }, token })

/** Pedido de teste com 1 de X reservado, levado até `status` pelo caminho normal. */
function pedidoEm(status) {
  const id = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X])}`).split("\n").pop()
  const caminho = { pending_payment: [], in_production: ["payment_confirmed", "in_production"] }[status]
  for (const s of caminho) {
    sql(`${liberaConfirmacoes(id)} SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
         UPDATE public.orders SET status = '${s}' WHERE id = '${id}';`)
  }
  return id
}
const registro = (id) => {
  try {
    return sql(`SELECT coalesce(devolucao_estoque ->> 'modo', 'nenhum') || '|' || status FROM public.orders WHERE id = '${id}'`)
  } catch {
    return "coluna apagada"
  }
}

/** A chamada de criação do app publicado (17 parâmetros), uma compra nova a cada vez. */
function compraDoApp() {
  const c = codigo()
  return {
    p_customer_name: NOME, p_customer_phone: telefoneAleatorio(), p_customer_email: null, p_customer_notes: null, p_customer_id: null,
    p_subtotal: 10, p_shipping_cost: 0, p_total: 10, p_deposit: 5, p_balance: 5, p_shipping_id: null, p_shipping_address: null,
    p_items: [{ product_id: PRODUTO, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [{ id: X, price: 0 }] }],
    p_conteudo_hash: hash(randomUUID()), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5),
  }
}

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES
       ('${ADMIN}', 'admin-compat-devolucao@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}'),
       ('${CLIENTE}', 'cliente-compat-devolucao@teste.invalid', 'authenticated', 'authenticated', '{}')
     ON CONFLICT (id) DO NOTHING`)

// A 39c-2b vem por cima: desfeita aqui, reaplicada no fim (tests/helpers/camada-2b.mjs).
const tinha2b = desfazer2b()

try {
  // 1. Estado do branch, pela API ------------------------------------------------
  const gatilhoBranch = gatilho()
  const funcaoBranch = funcaoNova()
  confere("estado do branch: o gatilho é o da migration da 39c-1 (md5); a função nova só para authenticated",
    gatilhoBranch.startsWith(md5Do39c1 + "|") && funcaoBranch.endsWith("|postgres=X/postgres,authenticated=X/postgres") && naHistoria() === "1",
    `${gatilhoBranch} | ${funcaoBranch}`)

  let p = pedidoEm("pending_payment")
  let antes = estoque(X)
  let r = await painelPublicado(p, "pending_payment", "cancelled")
  confere("painel publicado, aguardando pagamento → cancelado (UPDATE): cancela, devolve tudo e registra \"integral\"",
    r.status === 200 && r.corpo?.length === 1 && estoque(X) - antes === 1 && registro(p) === "integral|cancelled",
    `HTTP ${r.status} | estoque X ${estoque(X) - antes >= 0 ? "+" : ""}${estoque(X) - antes} | ${registro(p)}`)

  p = pedidoEm("in_production")
  antes = estoque(X)
  r = await painelPublicado(p, "in_production", "cancelled")
  const antiga = await api("rpc/cancel_order_restore_stock", { corpo: { p_order_id: p }, token: TOKEN_ADMIN })
  confere("painel publicado, em produção → cancelado (UPDATE e função antiga): recusado (23514), nada muda",
    r.status === 400 && r.corpo?.code === "23514" && antiga.corpo?.code === "23514" && estoque(X) === antes && registro(p) === "nenhum|in_production",
    `HTTP ${r.status} ${r.corpo?.code} ${r.corpo?.hint ?? ""} | função antiga: ${antiga.status} ${antiga.corpo?.code} | ${registro(p)}`)

  const semDecisao = await painelNovo(p, "in_production", null)
  r = await painelNovo(p, "in_production", { [X]: 0 })
  confere("painel novo, em produção: sem decisão, 22023 com o motivo pela API; com a decisão (0: material usado), cancela e nada volta",
    semDecisao.status === 400 && semDecisao.corpo?.code === "22023" && semDecisao.corpo?.hint === "decisao_obrigatoria" &&
      r.status === 200 && r.corpo?.modo === "decisao" && r.corpo?.materiais?.[X] === 0 && estoque(X) === antes && registro(p) === "decisao|cancelled",
    `sem decisão: ${semDecisao.status} ${semDecisao.corpo?.code} ${semDecisao.corpo?.hint} | com: ${r.status} ${JSON.stringify(r.corpo?.materiais)} | ${registro(p)}`)

  const repetido = await painelNovo(p, "in_production", { [X]: 1 })
  confere("repetir o cancelamento (tela desatualizada): EA007 com o status atual no details, nada volta de novo",
    repetido.status === 400 && repetido.corpo?.code === "EA007" && repetido.corpo?.details === "cancelled" && estoque(X) === antes,
    `HTTP ${repetido.status} ${repetido.corpo?.code} details=${repetido.corpo?.details}`)

  const q = pedidoEm("in_production")
  const negados = [
    await painelNovo(q, "in_production", { [X]: 1 }, TOKEN_CLIENTE),
    await api("rpc/cancelar_pedido", { corpo: { p_pedido: q, p_status_esperado: "in_production", p_devolver: { [X]: 1 } }, token: status.ANON_KEY }),
    await api("rpc/cancelar_pedido", { corpo: { p_pedido: q, p_status_esperado: "in_production", p_devolver: { [X]: 1 } } }),
  ]
  const escrita = await api(`orders?id=eq.${p}&select=status`, { metodo: "PATCH", corpo: { devolucao_estoque: null }, token: TOKEN_ADMIN })
  confere("cliente, visitante e service role não cancelam pela função; nem a admin reescreve o registro (42501)",
    negados.every((n) => n.status >= 400 && n.corpo?.code === "42501") && escrita.corpo?.code === "42501" && registro(q) === "nenhum|in_production" && registro(p) === "decisao|cancelled",
    `${negados.map((n) => `${n.status} ${n.corpo?.code}`).join(" | ")} | reescrever: ${escrita.status} ${escrita.corpo?.code}`)

  // 2. Reversão --------------------------------------------------------------------
  // 2a. Com um cancelamento em andamento (ainda não confirmado) e nenhum registro
  // confirmado: a reversão tem de esperar o cancelamento e então recusar. Sem a
  // trava, a conferência não vê o registro, e a coluna é apagada logo depois.
  apagarPedidos(NOME)
  const semRegistros = sql("SELECT count(*) FROM public.orders WHERE devolucao_estoque IS NOT NULL") === "0"
  const w = pedidoEm("in_production")
  const cancela = sessao("rv-cancela")
  const reverte = sessao("rv-reversao")
  cancela.enviar(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;
    SELECT 'C:' || (public.cancelar_pedido('${w}', 'in_production', '${JSON.stringify({ [X]: 0 })}'::jsonb) ->> 'modo');`)
  await esperar(() => /C:/.test(cancela.saida()))
  reverte.enviar(REVERSAO)
  const reversaoEsperou = await esperar(() => esperandoTrava("rv-reversao"))
  cancela.enviar("COMMIT;")
  cancela.encerrar()
  reverte.encerrar()
  await Promise.all([cancela.fim, reverte.fim])
  confere("reversão durante um cancelamento em andamento: espera, vê o registro confirmado e recusa; nada muda",
    semRegistros && reversaoEsperou && /prefira a correção progressiva/.test(reverte.saida()) &&
      objetos39c1() === "1|3|1|2" && naHistoria() === "1" && registro(w) === "decisao|cancelled",
    `sem registros antes: ${semRegistros} | reversão esperou: ${reversaoEsperou} | objetos ${objetos39c1()} | histórico ${naHistoria()} | ${registro(w)} | ${reverte.saida().split("\n").find((l) => /ERROR/.test(l))?.slice(0, 90) ?? "(sem erro)"}`)

  const recusada = psql(REVERSAO)
  confere("reversão sem confirmação, havendo registro de devolução: recusada, nada muda",
    !recusada.ok && /prefira a correção progressiva/.test(recusada.saida) && objetos39c1() === "1|3|1|2" && funcaoNova() === funcaoBranch && naHistoria() === "1",
    objetos39c1())

  const revertida = psql(`SET essencia.confirmo_perder_registro_devolucao = 'sim';\n${REVERSAO}`)
  const [mg] = gatilho().split("|")
  confere("reversão com confirmação: gatilho do item 37 idêntico (md5), mesmas permissões; sem função, guarda, restrições e coluna; fora do histórico",
    revertida.ok && mg === md5Item37 && gatilho().split("|")[1] === gatilhoBranch.split("|")[1] && objetos39c1() === "0|0|0|0" && naHistoria() === "0",
    `md5 ${mg} (esperado ${md5Item37}) | objetos ${objetos39c1()}` + (revertida.ok ? "" : ` | ${revertida.saida.slice(0, 200)}`))

  const q2 = pedidoEm("in_production") // o pedido q foi apagado no passo 2a
  antes = estoque(X)
  r = await painelPublicado(q2, "in_production", "cancelled")
  confere("estado revertido: o painel publicado volta a cancelar em produção como no item 37 (devolve tudo)",
    r.status === 200 && r.corpo?.length === 1 && estoque(X) - antes === 1,
    `HTTP ${r.status} ${r.corpo?.code ?? ""} | estoque X +${estoque(X) - antes}`)

  // 3. Migration reaplicada com o painel publicado criando e cancelando pedidos ---------
  await api("rpc/create_order_from_cart", { corpo: compraDoApp() }) // aquece o esquema
  let parar = false
  const chamadas = []
  const trafego = (async () => {
    while (!parar) {
      const criado = await api("rpc/create_order_from_cart", { corpo: compraDoApp() })
      chamadas.push(criado)
      if (typeof criado.corpo === "string") {
        const cancelado = await painelPublicado(criado.corpo, "pending_payment", "cancelled")
        chamadas.push({ ...cancelado, status: cancelado.corpo?.length === 1 ? cancelado.status : -1 })
      }
      await sleep(30)
    }
  })()
  await sleep(500)
  const t0 = Date.now()
  const aplicada = psql(`BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'devolucao_de_materiais', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
  const duracao = Date.now() - t0
  await sleep(1500)
  parar = true
  await trafego
  const falhas = chamadas.filter((c) => c.status !== 200)
  const registrados = sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}' AND devolucao_estoque ->> 'modo' = 'integral'`)
  confere(`migration reaplicada numa transação (${duracao} ms) com o painel publicado criando e cancelando pela API: nenhuma chamada falhou`,
    aplicada.ok && chamadas.length > 20 && falhas.length === 0 && Number(registrados) > 1,
    `${chamadas.length} chamadas, ${falhas.length} falhas${falhas[0] ? ` (ex.: ${falhas[0].status} ${JSON.stringify(falhas[0].corpo).slice(0, 120)})` : ""}, maior espera ${Math.max(...chamadas.map((c) => c.ms))} ms; cancelamentos registrados depois da migration: ${registrados}` +
      (aplicada.ok ? "" : ` | ${aplicada.saida.slice(0, 200)}`))

  // 4. Depois -------------------------------------------------------------------------
  const z = pedidoEm("in_production")
  antes = estoque(X)
  let depois
  for (let i = 0; i < 20; i++) {
    depois = await painelNovo(z, "in_production", { [X]: 1 })
    if (depois.status !== 404 && depois.corpo?.code !== "PGRST202") break
    await sleep(250) // o PostgREST recarrega o esquema
  }
  confere("depois: gatilho e função iguais aos do branch, no histórico; a função nova cancela pela API (1 volta)",
    gatilho() === gatilhoBranch && funcaoNova() === funcaoBranch && objetos39c1() === "1|3|1|2" && naHistoria() === "1" &&
      depois.status === 200 && depois.corpo?.modo === "decisao" && estoque(X) - antes === 1,
    `HTTP ${depois.status} ${depois.corpo?.code ?? depois.corpo?.modo} | ${gatilho()}`)
} finally {
  reaplicar2b(tinha2b)
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial} WHERE option_id = '${X}';
       DELETE FROM auth.users WHERE id IN ('${ADMIN}', '${CLIENTE}');`)
  // Com a 2b reaplicada, o gatilho é o da 2b; sem ela, o da 39c-1.
  const da2b = sql("SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20261217000000'") === "1"
  if (naHistoria() !== "1" || (tinha2b ? !da2b : gatilho().split("|")[0] !== md5Do39c1)) {
    console.error("\nATENÇÃO: o banco local não está no estado do branch. Rode `pnpm db:reset`.")
  }
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade e reversão da 39c-1 passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
