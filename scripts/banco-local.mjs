// Conexão com o Supabase LOCAL de testes, e só com ele. Usado por todos os
// scripts que escrevem no banco (testes, corridas, ajustes do pnpm db:local).
//
// Três travas:
//   1. Parâmetros fixos: nenhuma URL ou variável de fora escolhe o destino, e o
//      hostaddr=127.0.0.1 dispensa a resolução de nomes.
//   2. O psql roda sem nenhuma variável PG* herdada (PGHOST, PGHOSTADDR,
//      PGSERVICE, PGSERVICEFILE, PGOPTIONS...) e sem .psqlrc (-X): nada disso
//      pode redirecionar a conexão.
//   3. Identificação positiva: o pnpm db:local grava um marcador no banco local
//      (ALTER DATABASE ... SET essencia.ambiente). Antes de rodar, cada script
//      confere o marcador; a produção não o tem. Cobre até um túnel para outro
//      banco na porta local.
//   4. As migrations aplicadas no banco local têm de ser exatamente as do branch
//      atual; senão, `pnpm db:reset`.

import { execFileSync, spawn } from "node:child_process"
import { readdirSync } from "node:fs"

const BASE = "host=127.0.0.1 hostaddr=127.0.0.1 port=54322 dbname=postgres password=postgres sslmode=disable connect_timeout=5"
export const CONEXAO = `${BASE} user=postgres`
export const CONEXAO_ADMIN = `${BASE} user=supabase_admin`
export const MARCADOR = { nome: "essencia.ambiente", valor: "teste-local" }

/** process.env sem nenhuma variável PG*. */
export function ambienteLimpo() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("PG")))
}

/** Argumentos do psql para uma conexão (com application_name opcional). */
export function psqlArgs(conexao = CONEXAO, nome) {
  return [nome ? `${conexao} application_name=${nome}` : conexao, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"]
}

/** Roda SQL no banco local e devolve a saída (sem espaços nas pontas). */
export function sql(consulta, { conexao = CONEXAO, entrada } = {}) {
  const args = entrada === undefined ? [...psqlArgs(conexao), "-c", consulta] : psqlArgs(conexao)
  return execFileSync("psql", args, {
    input: entrada,
    encoding: "utf8",
    env: ambienteLimpo(),
    stdio: ["pipe", "pipe", "pipe"],
  }).trim()
}

/** Sessão psql interativa (para corridas entre duas conexões). */
export function sessao(nome) {
  const p = spawn("psql", psqlArgs(CONEXAO, nome), { env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] })
  let saida = ""
  p.stdout.on("data", (d) => (saida += d))
  p.stderr.on("data", (d) => (saida += d))
  const fim = new Promise((r) => p.on("close", r))
  return { enviar: (t) => p.stdin.write(t + "\n"), encerrar: () => p.stdin.end(), fim, saida: () => saida }
}

/**
 * Sai do processo se o banco em 127.0.0.1:54322 não for o Supabase local de
 * testes, ou se as migrations aplicadas nele não forem exatamente as do branch
 * atual (ex.: depois de trocar de branch, o volume do Docker guarda o banco
 * antigo, e um teste passaria ou falharia pelo motivo errado).
 */
export function confereBancoLocal() {
  let valor
  try {
    valor = sql(`SELECT coalesce(current_setting('${MARCADOR.nome}', true), '')`)
  } catch (err) {
    console.error("Banco local fora do ar (rode `pnpm db:local`) ou psql ausente.\n" + String(err.stderr || err.message))
    process.exit(1)
  }
  if (valor !== MARCADOR.valor) {
    console.error(
      "Recusado: o banco em 127.0.0.1:54322 não tem o marcador do Supabase local de testes. " +
        "Rode `pnpm db:local` (ou `pnpm db:reset`) para criá-lo."
    )
    process.exit(2)
  }

  const noBanco = sql("SELECT string_agg(version, ',' ORDER BY version) FROM supabase_migrations.schema_migrations")
  const noBranch = readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .map((f) => f.split("_")[0])
    .sort()
    .join(",")
  if (noBanco !== noBranch) {
    const banco = new Set(noBanco.split(","))
    const branch = new Set(noBranch.split(","))
    const faltam = [...branch].filter((v) => !banco.has(v))
    const sobram = [...banco].filter((v) => !branch.has(v))
    console.error(
      "Recusado: as migrations do banco local não são as deste branch " +
        `(faltam: ${faltam.join(", ") || "nenhuma"}; a mais: ${sobram.join(", ") || "nenhuma"}). ` +
        "Rode `pnpm db:reset`."
    )
    process.exit(2)
  }
}
