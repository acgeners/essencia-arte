// Os testes de compatibilidade de camadas anteriores (item 38, 39b) revertem e
// reaplicam a sua migration; desde o bloco F, a função de pedido é a do F1
// (20261222000000), então eles precisam tirar a camada do F1 antes e recolocá-la
// depois. Usa o próprio script de reversão (com as travas dele) e reaplica a
// migration numa transação, registrando-a no histórico como a CLI faz.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, psqlArgs, sql } from "../../scripts/banco-local.mjs"

const VERSAO = "20261222000000"
const MIGRATION = readFileSync(`supabase/migrations/${VERSAO}_personalizacao.sql`, "utf8")
const REVERSAO = readFileSync(`supabase/rollbacks/${VERSAO}_personalizacao_down.sql`, "utf8")

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}

export const personalizacaoNaHistoria = () =>
  sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${VERSAO}'`) === "1"

/** Tira a camada do F1 (se estiver aplicada). Falha alto se a reversão recusar. */
export function retirarPersonalizacao() {
  if (!personalizacaoNaHistoria()) return false
  const r = psql(`\\set ON_ERROR_STOP on\n${REVERSAO}`)
  if (!r.ok) throw new Error(`reversão do F1 recusada: ${r.saida.slice(0, 300)}`)
  return true
}

/** Recoloca a camada do F1 (se não estiver). */
export function recolocarPersonalizacao() {
  if (personalizacaoNaHistoria()) return
  const r = psql(`\\set ON_ERROR_STOP on\nBEGIN;\n${MIGRATION}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERSAO}', 'personalizacao', ARRAY[${"$m$" + MIGRATION + "$m$"}]);\nCOMMIT;\n`)
  if (!r.ok) throw new Error(`reaplicação do F1 falhou: ${r.saida.slice(0, 300)}; rode pnpm db:reset`)
}
