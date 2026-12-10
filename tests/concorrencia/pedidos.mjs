#!/usr/bin/env node
// Corridas entre duas sessões de verdade sobre o MESMO pedido (duas abas do
// painel, ou o painel e uma futura expiração automática). Em cada cenário, a
// sessão A faz a sua mudança e segura a transação aberta; a B tenta a dela e
// fica esperando a trava da linha; A confirma; confere-se o resultado.
//
// SÓ no banco local (pnpm db:local). Cria pedidos de teste no banco local e
// desfaz tudo no fim. Uso: pnpm test:concorrencia
//
// "app novo" = painel do item 37 (UPDATE com o status que a tela mostrava);
// "app no ar" = versão publicada em 2026-12-10 (cancela pela função
// cancel_order_restore_stock e muda os demais status com UPDATE sem conferir o
// status atual).

import { execFileSync, spawn } from "node:child_process"

const URL_LOCAL = process.env.SUPABASE_TEST_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(URL_LOCAL).hostname)) {
  console.error("Recusado: teste de concorrência só roda no banco local.")
  process.exit(2)
}
const ADMIN = "22222222-2222-4222-8222-2222c0c0c0c0"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', false); SET ROLE authenticated;`

const sql = (q) => execFileSync("psql", [URL_LOCAL, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function sessao(nome) {
  const p = spawn("psql", [URL_LOCAL, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"], {
    env: { ...process.env, PGAPPNAME: nome },
    stdio: ["pipe", "pipe", "pipe"],
  })
  let saida = ""
  p.stdout.on("data", (d) => (saida += d))
  p.stderr.on("data", (d) => (saida += d))
  const fim = new Promise((r) => p.on("close", r))
  return { enviar: (t) => p.stdin.write(t + "\n"), encerrar: () => p.stdin.end(), fim, saida: () => saida }
}

async function esperar(cond, ms = 5000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(50)) if (cond()) return true
  return false
}

// Comandos de cada lado. Cada um imprime "<rótulo>:<linhas afetadas>" ou "<rótulo>:ok".
const updateEsperado = (rot, id, de, para) =>
  `WITH u AS (UPDATE public.orders SET status = '${para}' WHERE id = '${id}' AND status = '${de}' RETURNING 1) SELECT '${rot}:' || count(*) FROM u;`
const updateSemConferir = (rot, id, para) =>
  `WITH u AS (UPDATE public.orders SET status = '${para}' WHERE id = '${id}' RETURNING 1) SELECT '${rot}:' || count(*) FROM u;`
const funcaoCancelar = (rot, id) => `SELECT '${rot}:ok' FROM (SELECT public.cancel_order_restore_stock('${id}')) s;`

const cenarios = [
  {
    nome: "dois cancelamentos simultâneos, app no ar (função): estoque volta uma vez",
    a: (id) => funcaoCancelar("A", id),
    b: (id) => funcaoCancelar("B", id),
    esperado: { status: "cancelled", estoque: 0, b: "B:ok" },
  },
  {
    nome: "dois cancelamentos simultâneos, app novo (status esperado): o 2º não acontece",
    a: (id) => updateEsperado("A", id, "pending_payment", "cancelled"),
    b: (id) => updateEsperado("B", id, "pending_payment", "cancelled"),
    esperado: { status: "cancelled", estoque: 0, b: "B:0" },
  },
  {
    nome: "cancelar × confirmar pagamento (app novo): a confirmação não acontece",
    a: (id) => updateEsperado("A", id, "pending_payment", "cancelled"),
    b: (id) => updateEsperado("B", id, "pending_payment", "payment_confirmed"),
    esperado: { status: "cancelled", estoque: 0, b: "B:0" },
  },
  {
    nome: "confirmar pagamento × cancelar (app novo): o cancelamento não acontece",
    a: (id) => updateEsperado("A", id, "pending_payment", "payment_confirmed"),
    b: (id) => updateEsperado("B", id, "pending_payment", "cancelled"),
    esperado: { status: "payment_confirmed", estoque: -1, b: "B:0" },
  },
  {
    nome: "cancelar × confirmar pagamento (app no ar, sem conferir): a confirmação é recusada",
    a: (id) => funcaoCancelar("A", id),
    b: (id) => updateSemConferir("B", id, "payment_confirmed"),
    esperado: { status: "cancelled", estoque: 0, b: "ERROR:  Transição de status não permitida: cancelled → payment_confirmed" },
  },
  {
    nome: "confirmar × cancelar pela função (app no ar): pago → cancelado é permitido, estoque volta uma vez",
    a: (id) => updateSemConferir("A", id, "payment_confirmed"),
    b: (id) => funcaoCancelar("B", id),
    esperado: { status: "cancelled", estoque: 0, b: "B:ok" },
  },
]

const extra = sql(
  `SELECT o.id FROM public.options o JOIN public.inventory i ON i.option_id = o.id
    WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.name LIMIT 1`
)
const estoqueInicial = Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${extra}'`))
sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'concorrencia@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)

const pedidos = []
let falhas = 0
try {
  for (const c of cenarios) {
    const antes = Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${extra}'`))
    const id = sql(`SET ROLE service_role; SELECT public.create_order_from_cart('Teste concorrência', '11999999999', NULL, NULL, NULL,
      10, 0, 10, 5, 5, NULL, NULL, jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products LIMIT 1),
      'price', 10, 'extras', jsonb_build_array(jsonb_build_object('id', '${extra}', 'price', 0)))))`).split("\n").pop()
    pedidos.push(id)

    const a = sessao("conc-A")
    const b = sessao("conc-B")
    a.enviar(`BEGIN; ${COMO_ADMIN} ${c.a(id)}`)
    await esperar(() => /A:/.test(a.saida()))
    b.enviar(`BEGIN; ${COMO_ADMIN} ${c.b(id)} COMMIT;`)
    const bEsperou = await esperar(
      () => sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name = 'conc-B' AND wait_event_type = 'Lock'`) === "1"
    )
    a.enviar("COMMIT;")
    a.encerrar()
    b.encerrar()
    await Promise.all([a.fim, b.fim])

    const status = sql(`SELECT status FROM public.orders WHERE id = '${id}'`)
    const variacao = Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${extra}'`)) - antes
    const saidaB = b.saida().split("\n").find((l) => /^B:|ERROR/.test(l)) ?? "(nada)"
    const ok = bEsperou && status === c.esperado.status && variacao === c.esperado.estoque && saidaB.startsWith(c.esperado.b)
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} ${c.nome}`)
    console.log(`       B esperou a trava: ${bEsperou ? "sim" : "NÃO"} | B: ${saidaB} | status final: ${status} | estoque: ${variacao >= 0 ? "+" : ""}${variacao} em relação a antes do pedido`)
  }
} finally {
  // Desfaz: pedidos de teste apagados, estoque de volta ao valor inicial, admin fictício removido.
  if (pedidos.length) {
    const ids = pedidos.map((p) => `'${p}'`).join(",")
    sql(`DELETE FROM public.order_item_extras WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id IN (${ids}));
         DELETE FROM public.order_items WHERE order_id IN (${ids});
         DELETE FROM public.orders WHERE id IN (${ids});`)
  }
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial} WHERE option_id = '${extra}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

console.log(`\n${cenarios.length - falhas} de ${cenarios.length} corridas com o resultado certo (banco local).`)
process.exit(falhas ? 1 : 0)
