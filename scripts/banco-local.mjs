// Conexão com o Supabase LOCAL de testes, e só com ele. Usado por todos os
// scripts que escrevem no banco (testes, corridas, ajustes do pnpm db:local).
//
// Travas:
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
//   5. O banco local tem de ser o da imagem de produção (PG_VERSAO), tanto o
//      servidor quanto o catálogo; senão, `pnpm db:reset`.

import { execFileSync, spawn } from "node:child_process"
import { readdirSync } from "node:fs"

// Mesma imagem do Postgres de produção (atualizada em 2026-12-10, SEC-13). O
// pnpm db:local grava esta versão em supabase/.temp/postgres-version, que a CLI
// lê; o backup:restaurar-local usa a mesma.
export const PG_VERSAO = "17.12.0.002"

const BASE = "host=127.0.0.1 hostaddr=127.0.0.1 port=54322 dbname=postgres password=postgres sslmode=disable connect_timeout=5"
export const CONEXAO = `${BASE} user=postgres`
export const CONEXAO_ADMIN = `${BASE} user=supabase_admin`
export const MARCADOR = { nome: "essencia.ambiente", valor: "teste-local" }

/**
 * Imagem de exemplo, SÓ do ambiente local (onda 3, docs/MELHORIAS-PAINEL.md §8):
 * produto publicado precisa de imagem, e o catálogo fictício das migrations não
 * tem nenhuma. Vai embutida no endereço (data:), sem arquivo no Storage e sem
 * nada na pasta public/ (não chega à produção). O next/image não otimiza data:.
 */
export const IMAGEM_DE_EXEMPLO = "data:image/svg+xml;base64," + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="#f3e8e2"/>' +
  '<text x="300" y="312" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#8a6a5e">Imagem de exemplo</text></svg>'
).toString("base64")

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

/** "versão do servidor|extensões fora da versão padrão da imagem" (vazio se nenhuma). */
export const SQL_VERSAO =
  "SELECT current_setting('server_version') || '|' || coalesce((" +
  "SELECT string_agg(name || ' ' || installed_version || ' (a imagem traz ' || default_version || ')', ', ' ORDER BY name) " +
  "FROM pg_available_extensions WHERE installed_version IS NOT NULL AND installed_version <> default_version), '')"

/**
 * Sai do processo se o banco local não for o da imagem PG_VERSAO de ponta a
 * ponta. Há dois casos em que a CLI não troca a imagem sozinha (testados em
 * 2026-12-10, de 17.6.1.111 para 17.12.0.002):
 *   - um contêiner de outra imagem ainda ligado: o `supabase start` responde
 *     "already running" e deixa tudo como estava;
 *   - um volume criado por outra imagem: o contêiner novo roda o servidor certo
 *     sobre o catálogo antigo, e as extensões ficam na versão da imagem anterior
 *     (num banco recém-criado, todas estão na versão padrão da imagem).
 * Nos dois casos, `pnpm db:reset` recria o banco com a imagem certa.
 */
export function confereVersaoLocal() {
  const [servidor, foraDoPadrao] = sql(SQL_VERSAO).split("|")
  const esperado = PG_VERSAO.split(".").slice(0, 2).join(".")
  if (servidor.split(" ")[0] !== esperado) {
    console.error(
      `Recusado: o banco local roda o Postgres ${servidor}, não o ${esperado} da produção (contêiner de outra imagem ainda ligado). ` +
        "Rode `pnpm db:reset`."
    )
    process.exit(2)
  }
  if (foraDoPadrao) {
    console.error(
      `Recusado: o catálogo do banco local veio de outra imagem (extensões fora da versão da ${PG_VERSAO}: ${foraDoPadrao}). ` +
        "Rode `pnpm db:reset`."
    )
    process.exit(2)
  }
}

/**
 * Sai do processo se o banco em 127.0.0.1:54322 não for o Supabase local de
 * testes, se não for o da imagem de produção, ou se as migrations aplicadas nele
 * não forem exatamente as do branch atual (ex.: depois de trocar de branch, o
 * volume do Docker guarda o banco antigo, e um teste passaria ou falharia pelo
 * motivo errado).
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

  confereVersaoLocal()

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
