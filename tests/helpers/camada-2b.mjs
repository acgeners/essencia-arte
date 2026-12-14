// A 39c-2b (20261217000000) vem por cima da 39c-1 e da 39c-2a e troca o gatilho
// de status. Os testes de compatibilidade dessas etapas desfazem e refazem as
// próprias migrations: antes, desfazem a 2b; no fim, reaplicam-na, deixando o
// banco local como o do branch. (O teste da 2b é tests/compat/postgrest-fluxos.mjs.)

import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, psqlArgs, sql } from "../../scripts/banco-local.mjs"

const VERSAO = "20261217000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_fluxos_financeiros.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_fluxos_financeiros_down.sql`, "utf8")

const naHistoria = () => sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`) === "1"
const psql = (texto) => execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] })

/** Desfaz a 2b, se aplicada. Devolve se estava aplicada (para reaplicar no fim). */
export function desfazer2b() {
  if (!naHistoria()) return false
  psql(REVERSAO)
  return true
}

/** Reaplica a 2b (se tinha sido desfeita e não voltou). */
export function reaplicar2b(estava) {
  if (!estava || naHistoria()) return
  psql(`BEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'fluxos_financeiros', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
}
