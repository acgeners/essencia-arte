#!/usr/bin/env node
// Paridade da onda 4 (padrão por categoria): o banco (public.personalizacao_remapeada
// e public.padrao_mapa_problemas) e o app (src/lib/montagem/padrao.ts) têm de dar
// o MESMO resultado:
//   1. nos casos compartilhados (tests/fixtures/padrao/casos.mjs), que também têm de
//      dar o esperado;
//   2. nos casamentos que o painel calcula (casarComPadrao) em variações aleatórias
//      (semente fixa) do padrão e do produto: o mapa do app é aceito pelo banco, e a
//      configuração derivada é a mesma nos dois.
//
// SÓ no Supabase local de testes (só leitura: as funções não gravam nada).
// Uso: node tests/compat/padroes-paridade.mjs [quantidade de variações]
import { register } from "node:module"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { CASOS_MAPA, CASOS_REMAP, atual, padrao } from "../fixtures/padrao/casos.mjs"

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(especificador, contexto, proximo) {
  if (especificador.startsWith("@/")) {
    const url = new URL("../../src/" + especificador.slice(2) + ".ts", ${JSON.stringify(import.meta.url)})
    return { url: url.href, shortCircuit: true }
  }
  return proximo(especificador, contexto)
}`))
const { remapearConfiguracao, problemasDoMapa, casarComPadrao } = await import("../../src/lib/montagem/padrao.ts")

confereBancoLocal()
const VARIACOES = Number(process.argv[2] ?? 300)

let semente = 20261227
const aleatorio = () => {
  semente |= 0
  semente = (semente + 0x6d2b79f5) | 0
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const um = (lista) => lista[Math.floor(aleatorio() * lista.length)]
let contador = 0
const idNovo = () => `f4f00000-0000-4000-8000-${String(++contador).padStart(12, "0")}`
const ROTULOS = ["Cores", "cores", "Glitter", "Brilho", "Nome personalizado", "Tamanho", "Frase", "Acabamento"]

/** Uma variação do documento: ids trocados, rótulos trocados, campos removidos ou duplicados (com ids novos). */
function variar(doc) {
  const d = structuredClone(doc)
  for (const c of d.campos) {
    if (aleatorio() < 0.5) c.id = idNovo()
    if (aleatorio() < 0.2) c.rotulo = um(ROTULOS)
    if (aleatorio() < 0.3) delete c.legado
    if (c.origem?.lista) for (const e of c.origem.lista) {
      if (aleatorio() < 0.5) e.id = idNovo()
      if (aleatorio() < 0.2 && e.rotulo) e.rotulo = um(["Pequeno", "Grande", "Sem acabamento"])
    }
    // As condições acompanham só quando o id citado continua: ficam como estão (a validação não é o objetivo aqui).
  }
  if (aleatorio() < 0.3 && d.campos.length > 1) d.campos.splice(Math.floor(aleatorio() * d.campos.length), 1)
  if (aleatorio() < 0.3) {
    const copia = structuredClone(um(d.campos))
    copia.id = idNovo()
    delete copia.legado
    delete copia.condicao
    if (copia.origem?.lista) for (const e of copia.origem.lista) { e.id = idNovo(); delete e.condicao }
    d.campos.push(copia)
  }
  return d
}

const nomeDaOpcao = (id) => ({ "f4e00000-0000-4000-8000-000000000002": "Material" })[id]
const remaps = CASOS_REMAP.map((c) => ({ nome: c.nome, config: padrao(), mapa: c.mapa, esperado: c.esperado }))
const mapas = CASOS_MAPA.map((c) => ({ nome: c.nome, padrao: padrao(), mapa: c.mapa, atual: (c.atual ?? atual)(), esperado: c.esperado }))
for (let i = 0; i < VARIACOES; i++) {
  const p = variar(padrao())
  const a = variar(aleatorio() < 0.5 ? padrao() : atual())
  const c = casarComPadrao(p, a, nomeDaOpcao)
  mapas.push({ nome: `casamento ${i + 1}`, padrao: p, mapa: c.mapa, atual: a, esperado: problemasDoMapa(p, c.mapa, a) })
  remaps.push({ nome: `casamento ${i + 1}`, config: p, mapa: c.mapa, esperado: remapearConfiguracao(p, c.mapa) })
}

const literal = (v) => "'" + JSON.stringify(v).replace(/'/g, "''") + "'"
const MARCA = "@@paridade@@"
const saida = sql(null, {
  entrada: `SELECT '${MARCA}' || jsonb_build_object(
  'remap', (SELECT jsonb_agg(public.personalizacao_remapeada(x->'config', x->'mapa') = (x->'esperado') ORDER BY n)
              FROM jsonb_array_elements(${literal(remaps)}::jsonb) WITH ORDINALITY AS t(x, n)),
  'mapa', (SELECT jsonb_agg(to_jsonb(public.padrao_mapa_problemas(x->'padrao', x->'mapa', x->'atual')) ORDER BY n)
              FROM jsonb_array_elements(${literal(mapas)}::jsonb) WITH ORDINALITY AS t(x, n)))::text;`,
})
const linha = saida.split("\n").find((l) => l.startsWith(MARCA))
if (!linha) {
  console.error("Resultado do banco ausente:\n" + saida.slice(0, 2000))
  process.exit(1)
}
const doBanco = JSON.parse(linha.slice(MARCA.length))

let falhas = 0
remaps.forEach((c, i) => {
  const app = JSON.stringify(remapearConfiguracao(c.config, c.mapa)) === JSON.stringify(c.esperado)
  if (!app || doBanco.remap[i] !== true) {
    falhas++
    console.log(`FALHOU remapeamento: ${c.nome} (app ${app}, banco ${doBanco.remap[i]})`)
  }
})
let aceitos = 0
mapas.forEach((c, i) => {
  const app = problemasDoMapa(c.padrao, c.mapa, c.atual)
  const banco = doBanco.mapa[i] ?? []
  const ok = JSON.stringify(app) === JSON.stringify(banco) && JSON.stringify(app) === JSON.stringify(c.esperado) &&
    (!c.nome.startsWith("casamento") || app.length === 0)
  if (c.nome.startsWith("casamento") && app.length === 0) aceitos++
  if (!ok) {
    falhas++
    console.log(`FALHOU mapa: ${c.nome}\n  app:   ${app.join(" ")}\n  banco: ${banco.join(" ")}\n  esperado: ${c.esperado.join(" ")}`)
  }
})
console.log(`${remaps.length + mapas.length - falhas} de ${remaps.length + mapas.length} com o mesmo resultado no app e no banco ` +
  `(${CASOS_REMAP.length + CASOS_MAPA.length} casos compartilhados; ${VARIACOES} casamentos, ${aceitos} mapas aceitos pelo banco).`)
process.exit(falhas > 0 ? 1 : 0)
