#!/usr/bin/env node
// Paridade da validação da configuração de personalização (bloco F): a função do
// banco (public.personalizacao_problemas) e o validador do app
// (src/lib/montagem/configuracao.ts) têm de dar os MESMOS códigos:
//   1. nos casos compartilhados (tests/fixtures/personalizacao/casos.mjs), que
//      também têm de dar o esperado;
//   2. em variações aleatórias (semente fixa, reproduzível) de documentos válidos;
//   3. no tamanho do documento (length(jsonb::text)).
//
// SÓ no Supabase local de testes: cria a biblioteca de teste numa transação desfeita.
// Uso: node tests/compat/personalizacao-paridade.mjs [quantidade de variações]
import { register } from "node:module"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { BIBLIOTECA, CASOS, TIPOS, padrao, rica } from "../fixtures/personalizacao/casos.mjs"

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(especificador, contexto, proximo) {
  if (especificador.startsWith("@/")) {
    const url = new URL("../../src/" + especificador.slice(2) + ".ts", ${JSON.stringify(import.meta.url)})
    return { url: url.href, shortCircuit: true }
  }
  return proximo(especificador, contexto)
}`))
const { problemasDaConfiguracao, tamanhoComoNoBanco } = await import("../../src/lib/montagem/configuracao.ts")

confereBancoLocal()
const VARIACOES = Number(process.argv[2] ?? 600)

// PRNG com semente fixa (mulberry32): a mesma sequência a cada execução.
let semente = 20261222
const aleatorio = () => {
  semente |= 0
  semente = (semente + 0x6d2b79f5) | 0
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const um = (lista) => lista[Math.floor(aleatorio() * lista.length)]
const VALORES = [null, 0, -1, 1, 2, 1.5, 1.005, 0.29, 101, 200, 201, "", "  ", "x", "Rótulo", "a\nb", "é".repeat(61), true, false, [], {},
  ...Object.values(BIBLIOTECA).map((o) => o.id), "a0000000-0000-4000-8000-000000000002", "a0000000-0000-4000-8000-000000000007",
  "preenchido", "vazio", "inclui", "nao_inclui", "color", "glitter", "extra", "material", "shipping", "nome", "cores",
  { campo: "a0000000-0000-4000-8000-000000000002", operador: "preenchido" },
  { campo: "a0000000-0000-4000-8000-000000000005", operador: "inclui", escolhas: [BIBLIOTECA.extra.id] },
  { biblioteca: "glitter" }, { lista: [{ id: "a0000000-0000-4000-8000-000000000099", rotulo: "Z", preco: 1, ativo: true }] }]
const CHAVES = ["id", "tipo", "rotulo", "ajuda", "ativo", "condicao", "legado", "obrigatorio", "limite", "preco", "origem", "min", "max",
  "campo", "operador", "escolhas", "biblioteca", "lista", "material", "formato", "versao", "campos", "extra"]

/** Todos os "lugares" (objeto, chave) de um documento, para mutar um ao acaso. */
function lugares(no, saida = []) {
  if (Array.isArray(no)) no.forEach((x, i) => { saida.push([no, i]); lugares(x, saida) })
  else if (no && typeof no === "object") for (const k of Object.keys(no)) { saida.push([no, k]); lugares(no[k], saida) }
  return saida
}
function mutar(doc) {
  const d = structuredClone(doc)
  const n = 1 + Math.floor(aleatorio() * 3)
  for (let i = 0; i < n; i++) {
    const ls = lugares(d)
    if (ls.length === 0) break
    const [pai, chave] = um(ls)
    const op = aleatorio()
    if (op < 0.45) pai[chave] = structuredClone(um(VALORES))
    else if (op < 0.65) {
      if (Array.isArray(pai)) pai.splice(chave, 1)
      else delete pai[chave]
    } else if (op < 0.8 && !Array.isArray(pai)) pai[um(CHAVES)] = structuredClone(um(VALORES))
    else if (Array.isArray(pai)) pai.splice(Math.floor(aleatorio() * (pai.length + 1)), 0, structuredClone(pai[chave]))
    else if (Array.isArray(d.campos) && d.campos.length > 1) {
      const a = Math.floor(aleatorio() * d.campos.length)
      const b = Math.floor(aleatorio() * d.campos.length)
      ;[d.campos[a], d.campos[b]] = [d.campos[b], d.campos[a]]
    }
  }
  return d
}

const docs = [...CASOS.map(([nome, doc, esperado]) => ({ nome, doc, esperado }))]
for (let i = 0; i < VARIACOES; i++) docs.push({ nome: `variação ${i + 1}`, doc: mutar(aleatorio() < 0.5 ? padrao() : rica()) })

// Um só psql: cria a biblioteca de teste, avalia tudo e desfaz.
const literal = (v) => "'" + JSON.stringify(v).replace(/'/g, "''") + "'"
// Desde o F4a (20261224000000), as cores da biblioteca precisam da amostra.
const comAmostra = (tipo) => (tipo === "color" || tipo === "tassel_color" ? "'#808080'" : "NULL")
const opcoes = Object.values(BIBLIOTECA).map((o) => `('${o.id}', '${o.type}', 'Paridade ${o.type}', 0, false, ${comAmostra(o.type)})`).join(", ")
const MARCA = "@@paridade@@"
const saida = sql(null, {
  entrada: `BEGIN;
INSERT INTO public.options (id, type, name, price, is_tangible, cor_hex) VALUES ${opcoes};
SELECT '${MARCA}' || jsonb_agg(jsonb_build_object('p', public.personalizacao_problemas(d.doc), 't', length(d.doc::text)) ORDER BY d.n)::text
  FROM jsonb_array_elements(${literal(docs.map((x) => x.doc))}::jsonb) WITH ORDINALITY AS d(doc, n);
ROLLBACK;`,
})
const linha = saida.split("\n").find((l) => l.startsWith(MARCA))
if (!linha) {
  console.error("Resultado do banco ausente:\n" + saida.slice(0, 2000))
  process.exit(1)
}
const doBanco = JSON.parse(linha.slice(MARCA.length))

let falhas = 0
let validas = 0
const ordena = (l) => [...(l ?? [])].sort()
docs.forEach((c, i) => {
  const app = ordena(problemasDaConfiguracao(c.doc, TIPOS))
  const banco = ordena(doBanco[i].p)
  const tamanhoApp = tamanhoComoNoBanco(c.doc)
  const okParidade = JSON.stringify(app) === JSON.stringify(banco)
  const okEsperado = !c.esperado || JSON.stringify(app) === JSON.stringify(ordena(c.esperado))
  const okTamanho = typeof c.doc !== "object" || c.doc === null || tamanhoApp === doBanco[i].t
  if (app.length === 0) validas++
  if (!okParidade || !okEsperado || !okTamanho) {
    falhas++
    console.log(`FALHOU ${c.nome}\n  app:   ${app.join(" ")}\n  banco: ${banco.join(" ")}${c.esperado ? `\n  esperado: ${ordena(c.esperado).join(" ")}` : ""}` +
      (okTamanho ? "" : `\n  tamanho app ${tamanhoApp} × banco ${doBanco[i].t}`))
    if (c.nome.startsWith("variação")) console.log("  documento: " + JSON.stringify(c.doc).slice(0, 600))
  }
})
console.log(`${docs.length - falhas} de ${docs.length} documentos com o mesmo resultado no app e no banco ` +
  `(${CASOS.length} casos compartilhados + ${VARIACOES} variações; ${validas} válidos).`)
process.exit(falhas > 0 ? 1 : 0)
