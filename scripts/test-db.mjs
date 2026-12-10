#!/usr/bin/env node
// Testes de banco: roda cada supabase/tests/*.sql (menos os que começam com _)
// numa transação própria que termina em ROLLBACK, com a base comum
// (_harness.sql) antes. Cada arquivo grava as verificações em _rls.
//
// SÓ no banco local (pnpm db:local). Não há modo remoto: testes que escrevem,
// mesmo com rollback, não rodam em produção. Se um dia for preciso conferir uma
// migration contra os dados reais, é um procedimento à parte, com autorização
// explícita (ver README, "Testes").
//
// Uso:
//   pnpm test:db                              todos os arquivos
//   pnpm test:db supabase/tests/pedidos.sql   só os indicados

import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"

const LOCAL_DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"])
const DIR = "supabase/tests"

const url = process.env.SUPABASE_TEST_DB_URL || LOCAL_DB_URL
const host = new URL(url).hostname
if (!LOCAL_HOSTS.has(host)) {
  console.error(`Recusado: ${host} não é o banco local. Os testes de banco só rodam no Supabase local.`)
  process.exit(2)
}

const harness = readFileSync(join(DIR, "_harness.sql"), "utf8")
const args = process.argv.slice(2)
const files = args.length
  ? args
  : readdirSync(DIR).filter((f) => f.endsWith(".sql") && !f.startsWith("_")).sort().map((f) => join(DIR, f))

let total = 0
let failed = 0
for (const file of files) {
  const sql = readFileSync(file, "utf8")
  // Um COMMIT no arquivo gravaria de verdade (comentários "--" não contam).
  if (/\b(COMMIT|ROLLBACK|START\s+TRANSACTION)\b/i.test(sql.replace(/--.*$/gm, ""))) {
    console.error(`${file} controla a própria transação; não dá para rodar com rollback.`)
    process.exit(2)
  }
  const rows = run(`BEGIN;\n${harness}\n${sql}\nSELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY n), '[]'::jsonb) FROM _rls r;\nROLLBACK;\n`)
  console.log(`\n== ${basename(file)}`)
  for (const row of rows) {
    const mark = row.ok ? "ok  " : "FALHOU"
    const detail = row.ok ? "" : `  (esperado ${row.esperado}, obtido ${row.obtido})`
    console.log(`${mark} ${row.papel.padEnd(10)} ${row.verificacao}${detail}`)
  }
  total += rows.length
  failed += rows.filter((row) => !row.ok).length
}
console.log(`\n${total - failed} de ${total} verificações passaram (banco local).`)
process.exit(failed > 0 ? 1 : 0)

function run(query) {
  let out
  try {
    out = execFileSync("psql", [url, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"], {
      input: query,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    })
  } catch (err) {
    const msg = String(err.stderr || err.message)
    console.error(
      /could not connect|Connection refused|ENOENT/.test(msg)
        ? "Banco local fora do ar (rode `pnpm db:local`) ou psql ausente.\n" + msg
        : "Falha ao rodar os testes:\n" + msg
    )
    process.exit(1)
  }
  // A última linha é o resultado em JSON; o SELECT final do próprio arquivo vem antes.
  const json = out.trim().split("\n").reverse().find((line) => line.startsWith("["))
  return JSON.parse(json ?? "[]")
}
