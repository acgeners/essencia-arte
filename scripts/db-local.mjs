#!/usr/bin/env node
// Sobe o Supabase LOCAL para os testes (Docker + supabase CLI) com as migrations
// do repositório, e aplica o ajuste que o ambiente local precisa. Não toca o
// projeto remoto: `supabase start` só usa contêineres desta máquina.
//
// Uso: pnpm db:local        (para desligar: supabase stop)

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"

// Mesma imagem do Postgres de produção (conferida em 2026-12-10). Sem este
// arquivo, a CLI usa a imagem padrão dela, que pode ser outra.
const PG_VERSION = "17.6.1.111"
if (!existsSync("supabase/.temp/postgres-version")) {
  mkdirSync("supabase/.temp", { recursive: true })
  writeFileSync("supabase/.temp/postgres-version", PG_VERSION)
}

execFileSync("supabase", ["start"], { stdio: "inherit" })

// No Docker do Mac, o recurso de "dica" do supautils (hint_roles) derruba a
// conexão (signal 11) sempre que um visitante chama uma função sem permissão,
// em vez de responder "permission denied". Em produção a mesma configuração
// responde normalmente (conferido em 2026-12-10). Desligar a dica no banco
// local deixa o comportamento igual ao de produção.
const admin = "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres"
execFileSync(
  "psql",
  [admin, "-X", "-q", "-v", "ON_ERROR_STOP=1",
    "-c", "ALTER SYSTEM SET supautils.hint_roles = ''",
    "-c", "SELECT pg_reload_conf()"],
  { stdio: ["ignore", "ignore", "inherit"] }
)

console.log("\nBanco local pronto (migrations do repositório aplicadas).")
console.log("  pnpm test:rls            permissões (RLS) e funções do banco")
console.log("  pnpm test:concorrencia   corridas entre sessões")
console.log("  supabase stop            desliga os contêineres")
