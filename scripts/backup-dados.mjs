#!/usr/bin/env node
// Cópia dos dados do banco (OPS-0): no plano gratuito da Supabase não dá para
// contar com restauração pelo painel, então a loja guarda as próprias cópias.
//
// Exporta todas as tabelas do schema public para um arquivo JSON, só com
// leituras (SELECT). Contas de login (auth.users) ficam de fora.
//
// Uso:
//   pnpm backup:dados            salva em ../backups (fora do repositório)
//   pnpm backup:dados <pasta>    salva na pasta indicada
//
// O arquivo tem dados pessoais de clientes (nome, telefone, endereço):
// guardar em local seguro, não compartilhar e nunca versionar. O script se
// recusa a salvar dentro do repositório.
//
// Precisa, no .env.local ou no ambiente: SUPABASE_ACCESS_TOKEN (Management API)
// e NEXT_PUBLIC_SUPABASE_URL (de onde sai o ref do projeto).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, relative, resolve, isAbsolute } from "node:path"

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

const repo = resolve(".")
const outDir = resolve(process.argv[2] ?? join("..", "backups"))
const rel = relative(repo, outDir)
if (!rel.startsWith("..") && !isAbsolute(rel)) {
  console.error(`Pasta dentro do repositório (${outDir}): os dados de clientes não podem ir para o Git.`)
  process.exit(2)
}

async function query(sql) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  })
  const body = await response.json()
  if (!response.ok || !Array.isArray(body)) {
    throw new Error(body?.message ?? JSON.stringify(body))
  }
  return body
}

const tables = (
  await query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"
  )
).map((r) => r.table_name)

const data = {}
for (const table of tables) {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`Nome de tabela inesperado: ${table}`)
  const [row] = await query(`SELECT coalesce(json_agg(t), '[]'::json) AS rows FROM public."${table}" t`)
  data[table] = row?.rows ?? []
}

const now = new Date()
const stamp = now.toISOString().replace(/[:T]/g, "-").slice(0, 16)
mkdirSync(outDir, { recursive: true })
const file = join(outDir, `essencia-arte-dados-${stamp}.json`)
writeFileSync(
  file,
  JSON.stringify({ exportado_em: now.toISOString(), projeto: ref, tabelas: data }, null, 2) + "\n",
  { mode: 0o600 }
)

for (const table of tables) console.log(`${String(data[table].length).padStart(5)}  ${table}`)
console.log(`\nCópia salva em ${file}`)
