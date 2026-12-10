#!/usr/bin/env node
// Supabase LOCAL para os testes (Docker + supabase CLI), montado só com as
// migrations do repositório e sem dados reais.
//
//   pnpm db:local   sobe os contêineres (Docker Desktop aberto)
//   pnpm db:reset   refaz o banco LOCAL do zero com todas as migrations
//   pnpm db:stop    desliga os contêineres
//
// Nenhum destes comandos alcança o projeto remoto: `supabase start` e
// `supabase stop` só mexem em contêineres desta máquina, e o reset vai sempre
// com --local. Atenção: a pasta do projeto está ligada ao Supabase remoto
// (supabase/.temp); `supabase db reset --linked` digitado à mão apagaria a
// produção. Use sempre `pnpm db:reset`.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"

const cmd = process.argv[2] ?? "start"

// Mesma imagem do Postgres de produção (conferida em 2026-12-10). Sem este
// arquivo, a CLI usa a imagem padrão dela, que pode ser outra.
const PG_VERSION = "17.6.1.111"
if (!existsSync("supabase/.temp/postgres-version")) {
  mkdirSync("supabase/.temp", { recursive: true })
  writeFileSync("supabase/.temp/postgres-version", PG_VERSION)
}

if (cmd === "stop") {
  execFileSync("supabase", ["stop"], { stdio: "inherit" })
  process.exit(0)
}
if (cmd === "start") execFileSync("supabase", ["start"], { stdio: "inherit" })
else if (cmd === "reset") execFileSync("supabase", ["db", "reset", "--local"], { stdio: "inherit" })
else {
  console.error(`Comando desconhecido: ${cmd} (use start, reset ou stop)`)
  process.exit(2)
}

// Ajuste só do banco local. A imagem 17.6.1.111 traz o supautils 3.2.x com um
// defeito conhecido (supabase/supautils#214, #225; corrigido no supautils 3.2.3,
// imagens 17.6.1.155+): com supautils.hint_roles lido do arquivo de configuração,
// um papel dessa lista (anon, authenticated, service_role) que chama uma função
// sem permissão derruba a conexão (signal 11) em vez de receber "permission
// denied". O hint_roles só acrescenta uma dica ao texto desse erro; desligá-lo
// não muda permissões, RLS nem o código do erro (42501). Ver README, "Testes".
const admin = "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres"
execFileSync(
  "psql",
  [admin, "-X", "-q", "-v", "ON_ERROR_STOP=1",
    "-c", "ALTER SYSTEM SET supautils.hint_roles = ''",
    "-c", "SELECT pg_reload_conf()"],
  { stdio: ["ignore", "ignore", "inherit"] }
)

console.log("\nBanco local pronto (migrations do repositório, sem dados reais).")
console.log("  pnpm test:db             testes de banco (RLS, funções, pedidos)")
console.log("  pnpm test:concorrencia   corridas entre sessões")
console.log("  pnpm db:stop             desliga os contêineres")
