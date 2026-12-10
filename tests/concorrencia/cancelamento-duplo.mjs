#!/usr/bin/env node
// Concorrência: dois cancelamentos do MESMO pedido ao mesmo tempo (duas abas do
// painel, ou o painel e a futura expiração automática). O estoque tem de voltar
// uma vez só.
//
// SÓ no banco local (supabase start). Cria um pedido de teste de verdade no
// banco local, força a corrida com duas sessões e desfaz tudo no fim.
// Uso: pnpm test:concorrencia
//
// REPRODUZ O DEFEITO CONHECIDO COE-20 até o item 37: a função de cancelamento
// lê o status sem trancar a linha, e as duas sessões devolvem o estoque. O teste
// afirma o comportamento certo (uma devolução só), por isso falha hoje; a
// correção do item 37 tem de fazê-lo passar.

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

// Preparação (gravada no banco local; desfeita no fim)
const [extra, antes] = sql(
  `SELECT o.id || '|' || i.quantity FROM options o JOIN inventory i ON i.option_id = o.id
    WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.name LIMIT 1`
).split("|")
sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'concorrencia@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)
const pedido = sql(`SET ROLE service_role; SELECT create_order_from_cart('Teste concorrência', '11999999999', NULL, NULL, NULL,
  10, 0, 10, 5, 5, NULL, NULL, jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM products LIMIT 1),
  'price', 10, 'extras', jsonb_build_array(jsonb_build_object('id', '${extra}', 'price', 0)))))`).split("\n").pop()

let resultado
try {
  const a = sessao("conc-A")
  const b = sessao("conc-B")
  // A cancela e segura a transação aberta.
  a.enviar(`BEGIN; ${COMO_ADMIN} SELECT 'A cancelou', cancel_order_restore_stock('${pedido}');`)
  await esperar(() => a.saida().includes("A cancelou"))
  // B cancela o mesmo pedido: lê o status antigo e fica esperando a trava do estoque.
  b.enviar(`BEGIN; ${COMO_ADMIN} SELECT 'B cancelou', cancel_order_restore_stock('${pedido}'); COMMIT;`)
  const bEsperando = await esperar(
    () => sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name = 'conc-B' AND wait_event_type = 'Lock'`) === "1"
  )
  a.enviar("COMMIT;")
  a.encerrar()
  b.encerrar()
  await Promise.all([a.fim, b.fim])
  const depois = Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${extra}'`))
  resultado = { antes: Number(antes), depois, bEsperouTrava: bEsperando }
} finally {
  // Desfaz: estoque de volta ao valor inicial, pedido de teste e usuário fictício apagados.
  sql(`UPDATE inventory SET quantity = ${Number(antes)} WHERE option_id = '${extra}';
       DELETE FROM order_item_extras WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = '${pedido}');
       DELETE FROM order_items WHERE order_id = '${pedido}';
       DELETE FROM orders WHERE id = '${pedido}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

const ok = resultado.depois === resultado.antes
console.log(
  `${ok ? "ok    " : "FALHOU (defeito conhecido COE-20, item 37)"} dois cancelamentos simultâneos devolvem o estoque uma vez só ` +
    `(estoque antes do pedido ${resultado.antes}, depois dos dois cancelamentos ${resultado.depois}; ` +
    `2ª sessão esperou a trava: ${resultado.bEsperouTrava ? "sim" : "não"})`
)
process.exit(ok ? 0 : 1)
