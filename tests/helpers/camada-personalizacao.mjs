// Os testes de compatibilidade de camadas anteriores (item 38, 39b) revertem e
// reaplicam a sua migration; desde o bloco F, a função de pedido é a do F1
// (20261222000000) e, desde o F4b, a do F4b, então eles precisam tirar as camadas do bloco F antes e
// recolocá-las depois: o F4b (20261225000000) sai antes do F4a (20261224000000),
// que sai antes do F3, que sai antes do F1, e voltam na ordem inversa. A onda 3
// (20261226000000, situação do produto) troca a mesma função de pedido e fica
// por cima do bloco F; a onda 4 (20261227000000, padrão por categoria) fica por cima
// dela: as duas saem primeiro e voltam por último (a pilha é linear).
// Por cima de todas, as CAMADAS_DE_CIMA (desde 2026-12-22, a descrição do produto,
// que troca salvar_produto de novo): tirar a onda 4 tira antes as de cima, e
// recolocar a onda 4 recoloca as de cima. As reversões das de cima e a da onda 4
// rodam numa transação só: se a da onda 4 recusar, as de cima também ficam. Assim
// os testes de reversão das camadas de baixo não precisam conhecê-las. Tirar uma
// camada mais baixa com a onda 4 aplicada continua recusado pela reversão dela,
// sem mudar nada.
// Usa os próprios scripts de reversão (com as travas deles) e reaplica cada
// migration numa transação, registrando-a no histórico como a CLI faz.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { ambienteLimpo, psqlArgs, sql } from "../../scripts/banco-local.mjs"

/** As camadas do bloco F e as das ondas 3 e 4, na ordem em que são aplicadas. */
export const CAMADAS = [
  { versao: "20261222000000", nome: "personalizacao" },
  { versao: "20261223000000", nome: "painel_personalizacao" },
  { versao: "20261224000000", nome: "limpeza_catalogo" },
  { versao: "20261225000000", nome: "pedido_so_instantaneo" },
  { versao: "20261226000000", nome: "situacao_do_produto" },
  { versao: "20261227000000", nome: "padrao_por_categoria" },
].map((c) => ({
  ...c,
  migration: readFileSync(`supabase/migrations/${c.versao}_${c.nome}.sql`, "utf8"),
  reversao: readFileSync(`supabase/rollbacks/${c.versao}_${c.nome}_down.sql`, "utf8"),
}))
const F1 = CAMADAS[0]

/** Camadas acima da onda 4, na ordem em que são aplicadas. */
export const CAMADAS_DE_CIMA = [
  { versao: "20261228000000", nome: "descricao_do_produto" },
].map((c) => ({
  ...c,
  migration: readFileSync(`supabase/migrations/${c.versao}_${c.nome}.sql`, "utf8"),
  reversao: readFileSync(`supabase/rollbacks/${c.versao}_${c.nome}_down.sql`, "utf8"),
}))
const TOPO = CAMADAS[CAMADAS.length - 1]
/** As camadas de cima que saíram junto com a onda 4 (voltam com ela). */
const saidasComOTopo = new Set()

function psql(texto) {
  try {
    return { ok: true, saida: execFileSync("psql", psqlArgs(), { input: texto, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
  } catch (e) {
    return { ok: false, saida: String(e.stderr || e.message) }
  }
}

export const naHistoria = (versao) =>
  sql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${versao}'`) === "1"
/** O F1 (a camada de baixo do bloco F) está aplicado? */
export const personalizacaoNaHistoria = () => naHistoria(F1.versao)

/** A reversão sem o BEGIN e o COMMIT dela (cada arquivo tem um de cada, em linha própria). */
const semTransacao = (t) => t.replace(/^BEGIN;\s*$/m, "").replace(/^COMMIT;\s*$/m, "")

/** Reverte as camadas dadas (da de cima para a de baixo) numa transação só; a última é a pedida. */
function reverter(...camadas) {
  const alvo = camadas[camadas.length - 1]
  const r = camadas.length === 1
    ? psql(`\\set ON_ERROR_STOP on\n${alvo.reversao}`)
    : psql(`\\set ON_ERROR_STOP on\nBEGIN;\n${camadas.map((c) => semTransacao(c.reversao)).join("\n")}\nCOMMIT;\n`)
  if (!r.ok) throw new Error(`reversão de ${alvo.versao} recusada: ${r.saida.slice(0, 300)}`)
}

function reaplicar(c) {
  const r = psql(`\\set ON_ERROR_STOP on\nBEGIN;\n${c.migration}\nINSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${c.versao}', '${c.nome}', ARRAY[${"$m$" + c.migration + "$m$"}]);\nCOMMIT;\n`)
  if (!r.ok) throw new Error(`reaplicação de ${c.versao} falhou: ${r.saida.slice(0, 300)}; rode pnpm db:reset`)
}

/**
 * Tira uma camada (se estiver aplicada); a onda 4 leva antes as de cima
 * (CAMADAS_DE_CIMA, da mais alta para a mais baixa). Falha alto se uma reversão
 * recusar.
 */
export function retirarCamada(c) {
  if (!naHistoria(c.versao)) return false
  const deCima = c === TOPO ? [...CAMADAS_DE_CIMA].reverse().filter((d) => naHistoria(d.versao)) : []
  reverter(...deCima, c)
  for (const d of deCima) saidasComOTopo.add(d)
  return true
}

/** Tira só as camadas de cima (para testar a onda 4 sozinha); devolve se tirou alguma. */
export function retirarDeCima() {
  let tirou = false
  for (const d of [...CAMADAS_DE_CIMA].reverse()) tirou = retirarCamada(d) || tirou
  return tirou
}

/** Recoloca as camadas de cima que faltarem (com a onda 4 aplicada). */
export function recolocarDeCima() {
  if (!naHistoria(TOPO.versao)) return
  for (const d of CAMADAS_DE_CIMA) if (!naHistoria(d.versao)) reaplicar(d)
}

/** Recoloca uma camada (se não estiver); a onda 4 recoloca também as de cima que saíram com ela. */
export function recolocarCamada(c) {
  if (!naHistoria(c.versao)) reaplicar(c)
  if (c === TOPO) {
    for (const d of CAMADAS_DE_CIMA) if (saidasComOTopo.has(d) && !naHistoria(d.versao)) reaplicar(d)
    saidasComOTopo.clear()
  }
}

/** Tira as camadas do bloco F, da de cima para a de baixo. */
export function retirarPersonalizacao() {
  let tirou = false
  for (const c of [...CAMADAS].reverse()) tirou = retirarCamada(c) || tirou
  return tirou
}

/** Recoloca as camadas do bloco F, da de baixo para a de cima. */
export function recolocarPersonalizacao() {
  for (const c of CAMADAS) recolocarCamada(c)
}
