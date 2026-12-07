#!/usr/bin/env node
// Roda supabase/tests/rls.sql contra o banco do Supabase sem alterar nada:
// tudo vai numa única transação que termina em ROLLBACK.
//
// Uso:
//   pnpm test:rls                                     testa o banco como está
//   pnpm test:rls supabase/migrations/<arquivo>.sql   aplica a migration antes e
//                                                     desfaz junto (testa antes de aplicar)
//
// Precisa, no .env.local ou no ambiente: SUPABASE_ACCESS_TOKEN (Management API)
// e NEXT_PUBLIC_SUPABASE_URL (de onde sai o ref do projeto).

import { existsSync, readFileSync } from "node:fs"

function loadEnvLocal() {
  if (!existsSync(".env.local")) return {}
  const vars = {}
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "")
  }
  return vars
}

const env = { ...loadEnvLocal(), ...process.env }
const token = env.SUPABASE_ACCESS_TOKEN
const url = env.NEXT_PUBLIC_SUPABASE_URL
if (!token || !url) {
  console.error("Faltam SUPABASE_ACCESS_TOKEN e/ou NEXT_PUBLIC_SUPABASE_URL.")
  process.exit(2)
}
const ref = new URL(url).hostname.split(".")[0]

const migrations = process.argv.slice(2)
for (const file of migrations) {
  // Um COMMIT dentro do arquivo gravaria de verdade no banco.
  if (/\b(COMMIT|ROLLBACK|START\s+TRANSACTION)\b/i.test(readFileSync(file, "utf8"))) {
    console.error(`${file} controla a própria transação; não dá para testar com rollback.`)
    process.exit(2)
  }
}

const query = [
  "BEGIN;",
  ...migrations.map((file) => readFileSync(file, "utf8")),
  readFileSync("supabase/tests/rls.sql", "utf8"),
  "ROLLBACK;",
].join("\n")

const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query }),
})
const body = await response.json()

if (!response.ok || !Array.isArray(body)) {
  console.error("Falha ao rodar os testes:", body?.message ?? body)
  process.exit(1)
}

if (migrations.length > 0) console.log(`Com (e desfeito): ${migrations.join(", ")}\n`)
for (const row of body) {
  const mark = row.ok ? "ok  " : "FALHOU"
  const detail = row.ok ? "" : `  (esperado ${row.esperado}, obtido ${row.obtido})`
  console.log(`${mark} ${row.papel.padEnd(10)} ${row.verificacao}${detail}`)
}
const failed = body.filter((row) => !row.ok).length
console.log(`\n${body.length - failed} de ${body.length} verificações passaram.`)
process.exit(failed > 0 ? 1 : 0)
