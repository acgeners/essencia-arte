#!/usr/bin/env node
// Roda supabase/tests/rls.sql numa única transação que termina em ROLLBACK.
//
// Por padrão, SÓ no Supabase local (supabase start). Para produção é preciso
// pedir com --remote: um `pnpm test:rls` digitado por hábito nunca chega lá.
//
// Uso:
//   pnpm test:rls                                       banco local
//   pnpm test:rls supabase/migrations/<arquivo>.sql     aplica a migration antes e
//                                                       desfaz junto (testa antes de aplicar)
//   pnpm test:rls --remote [migration.sql]              banco de PRODUÇÃO (com rollback);
//                                                       só com autorização
//
// Local: SUPABASE_TEST_DB_URL (padrão: o banco do `supabase start`). O script
// recusa qualquer endereço que não seja a própria máquina.
// Remoto: SUPABASE_ACCESS_TOKEN (Management API) e NEXT_PUBLIC_SUPABASE_URL
// (de onde sai o ref do projeto), do .env.local ou do ambiente.

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"

const LOCAL_DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"])

const args = process.argv.slice(2)
const remote = args.includes("--remote")
const migrations = args.filter((a) => a !== "--remote")

for (const file of migrations) {
  // Um COMMIT dentro do arquivo gravaria de verdade no banco.
  if (/\b(COMMIT|ROLLBACK|START\s+TRANSACTION)\b/i.test(readFileSync(file, "utf8"))) {
    console.error(`${file} controla a própria transação; não dá para testar com rollback.`)
    process.exit(2)
  }
}

const body = [
  ...migrations.map((file) => readFileSync(file, "utf8")),
  readFileSync("supabase/tests/rls.sql", "utf8"),
].join("\n")

const rows = remote ? await runRemote(body) : runLocal(body)

if (migrations.length > 0) console.log(`Com (e desfeito): ${migrations.join(", ")}\n`)
for (const row of rows) {
  const mark = row.ok ? "ok  " : "FALHOU"
  const detail = row.ok ? "" : `  (esperado ${row.esperado}, obtido ${row.obtido})`
  console.log(`${mark} ${row.papel.padEnd(10)} ${row.verificacao}${detail}`)
}
const failed = rows.filter((row) => !row.ok).length
console.log(`\n${rows.length - failed} de ${rows.length} verificações passaram (${remote ? "PRODUÇÃO" : "banco local"}).`)
process.exit(failed > 0 ? 1 : 0)

function runLocal(sql) {
  const url = process.env.SUPABASE_TEST_DB_URL || LOCAL_DB_URL
  const host = new URL(url).hostname
  if (!LOCAL_HOSTS.has(host)) {
    console.error(`Recusado: ${host} não é o banco local. Para produção, use --remote (só com autorização).`)
    process.exit(2)
  }
  // A última linha é o resultado em JSON; o SELECT do próprio rls.sql vem antes.
  const query = `BEGIN;\n${sql}\nSELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY n), '[]'::jsonb) FROM _rls r;\nROLLBACK;\n`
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
        ? "Banco local fora do ar (rode `supabase start`) ou psql ausente.\n" + msg
        : "Falha ao rodar os testes:\n" + msg
    )
    process.exit(1)
  }
  const json = out.trim().split("\n").reverse().find((line) => line.startsWith("["))
  return JSON.parse(json ?? "[]")
}

async function runRemote(sql) {
  const env = { ...loadEnvLocal(), ...process.env }
  const token = env.SUPABASE_ACCESS_TOKEN
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  if (!token || !url) {
    console.error("Faltam SUPABASE_ACCESS_TOKEN e/ou NEXT_PUBLIC_SUPABASE_URL.")
    process.exit(2)
  }
  const ref = new URL(url).hostname.split(".")[0]
  console.log(`ATENÇÃO: banco de PRODUÇÃO (${ref}), numa transação desfeita no fim.\n`)
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: `BEGIN;\n${sql}\nROLLBACK;` }),
  })
  const result = await response.json()
  if (!response.ok || !Array.isArray(result)) {
    console.error("Falha ao rodar os testes:", result?.message ?? result)
    process.exit(1)
  }
  return result
}

function loadEnvLocal() {
  if (!existsSync(".env.local")) return {}
  const vars = {}
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "")
  }
  return vars
}
