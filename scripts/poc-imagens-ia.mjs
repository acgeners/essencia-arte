#!/usr/bin/env node
// Prova de conceito da edição generativa das fotos dos produtos (2026-12-27).
// Tudo fica em poc/imagens-ia/local/ (fora do Git): a lista das fotos, as fotos
// preparadas, os resultados, o registro das chamadas e a galeria.
//
//   pnpm poc:imagens-ia preparar [--fotos 1,2]
//       Prepara as fotos da lista (local/fotos.json) como o painel já faz
//       (src/lib/catalogo/preparar-imagem.ts, num Chromium sem tela e sem rede):
//       orientação aplicada, lado maior de até 2.000 px, WebP, sem metadados.
//       É exatamente o que seria enviado. Nada sai do computador.
//
//   pnpm poc:imagens-ia gerar --fotos 1,2,3,4 [--variante padrao] [--provedor simulado|openai] [--nova]
//       Uma geração por foto, uma chamada de cada vez. O padrão é o provedor
//       simulado, que não usa a rede. Com --provedor openai, cada foto precisa de
//       "envioAutorizado": true na lista, e a chamada só sai se couber no teto:
//       13 chamadas e US$ 3 no total, contando o custo real das concluídas, o pior
//       caso das incertas e a estimativa conservadora da próxima (nucleo.mjs).
//       Uma foto que já tem geração na variante só vai de novo com --nova. A primeira
//       chamada real de cada variante vai sozinha (as estimativas são recalculadas com o
//       uso medido antes das próximas). Para na primeira falha, sem nova tentativa
//       automática, e também quando o custo real passa do valor reservado.
//
//   pnpm poc:imagens-ia situacao [--provedor simulado|openai]
//       Chamadas, custos e estimativas. Com openai, também se a chave está no .env.local
//       (sem mostrá-la) e, foto por foto, se está preparada e se o envio foi autorizado.
//
//   pnpm poc:imagens-ia galeria [--provedor simulado|openai] [--abrir]
//       A galeria local: a enviada e os resultados lado a lado, grandes, com zoom
//       sincronizado, e a vitrine simulada (o cartão da loja). Uma foto ainda sem chamada
//       aparece para conferência: a imagem exata que seria enviada, o que vai e o que não
//       vai, e a frase de autorização. Junto, prototipo.html: a edição no painel, sem IA.
//
// A chave da OpenAI vem de OPENAI_API_KEY ou do .env.local (só essa linha é lida) e
// nunca é impressa nem gravada.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { createRequire, stripTypeScriptTypes } from "node:module"
import { extname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs, parseEnv } from "node:util"
import {
  LIMITES, MODELO, TEXTOS, VARIANTES, classificarFalha, corpoDoPedido, custoContabilizado, custoDoUso,
  estimativaConservadora, formatoDeChave, jaGerada, lerResposta, metadadosNaImagem, passouDaEstimativa, podeChamar,
  situacao, temMedida, tipoDaImagem,
} from "../poc/imagens-ia/nucleo.mjs"
import { enderecoPermitido, provedorOpenAI, provedorSimulado } from "../poc/imagens-ia/provedores.mjs"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const PASTA_POC = join(RAIZ, "poc", "imagens-ia")
const DIR = process.env.POC_IA_DIR ? resolve(process.env.POC_IA_DIR) : join(PASTA_POC, "local")
// Só os testes trocam o arquivo da chave, para nunca lerem o .env.local de verdade.
const ARQ_ENV = process.env.POC_IA_ENV_ARQUIVO ? resolve(process.env.POC_IA_ENV_ARQUIVO) : join(RAIZ, ".env.local")
const EXT = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" }

const [comando, ...resto] = process.argv.slice(2)
const { values: op } = parseArgs({
  args: resto,
  options: {
    fotos: { type: "string" },
    variante: { type: "string", default: "padrao" },
    provedor: { type: "string", default: "simulado" },
    nova: { type: "boolean", default: false },
    abrir: { type: "boolean", default: false },
  },
})

class Recusa extends Error {}
const usd = (v) => `US$ ${v.toFixed(4)}`
const sha256 = (b) => createHash("sha256").update(b).digest("hex")
const lerJson = (arq, padrao) => (existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) : padrao)
function gravarJson(arq, dados) {
  const tmp = `${arq}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(dados, null, 2) + "\n", { mode: 0o600 })
  renameSync(tmp, arq)
}

/** A lista das fotos (local/fotos.json): { fotos: [{ n, rotulo, arquivo, texto?, envioAutorizado?, referencia? }] } */
function lerLista() {
  const arq = join(DIR, "fotos.json")
  if (!existsSync(arq)) throw new Recusa(`falta a lista das fotos: ${arq} (veja poc/imagens-ia/fotos.exemplo.json)`)
  const lista = JSON.parse(readFileSync(arq, "utf8"))
  for (const f of lista.fotos ?? []) {
    if (!Number.isInteger(f.n) || f.n < 1) throw new Recusa("cada foto precisa de um número (n) inteiro e positivo")
    if (f.texto && !TEXTOS[f.texto]) throw new Recusa(`foto ${f.n}: texto desconhecido (${f.texto}); use ${Object.keys(TEXTOS).join(" ou ")}`)
  }
  return lista.fotos ?? []
}
function escolher(fotos) {
  if (!op.fotos) throw new Recusa("informe as fotos: --fotos 1,2,3,4")
  const ns = op.fotos.split(",").map((s) => Number(s.trim()))
  return ns.map((n) => {
    const f = fotos.find((x) => x.n === n)
    if (!f) throw new Recusa(`a foto ${n} não está na lista`)
    return f
  })
}
const arqRegistro = (provedor) => join(DIR, `registro-${provedor}.json`)
const lerRegistro = (provedor) => lerJson(arqRegistro(provedor), { versao: 1, chamadas: [] })
const indiceDasEntradas = () => lerJson(join(DIR, "entradas", "indice.json"), { fotos: {} })

// ---------------------------------------------------------------- preparar

const ORIGEM = "http://poc.invalid"
const PAGINA = `<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"@/":"/src/"}}</script>`

/** Serve à página só o código do app (src/), sem os tipos; o resto é recusado. */
function servirDoApp(caminho) {
  if (caminho === "/") return { status: 200, contentType: "text/html", body: PAGINA }
  if (!caminho.startsWith("/src/")) return null
  const base = resolve(RAIZ, "." + caminho)
  const arq = extname(base) ? base : base + ".ts"
  if (!arq.startsWith(join(RAIZ, "src") + sep) || !existsSync(arq)) return null
  return { status: 200, contentType: "text/javascript", body: stripTypeScriptTypes(readFileSync(arq, "utf8"), { mode: "strip" }) }
}

async function abrirNavegador() {
  const require = createRequire(join(RAIZ, "package.json"))
  const { chromium } = require("@playwright/test")
  const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
  return chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
}

async function preparar() {
  const fotos = op.fotos ? escolher(lerLista()) : lerLista()
  if (fotos.length === 0) throw new Recusa("a lista das fotos está vazia")
  const pasta = join(DIR, "entradas")
  mkdirSync(pasta, { recursive: true, mode: 0o700 })
  const indice = indiceDasEntradas()
  const externos = []
  const navegador = await abrirNavegador()
  try {
    const ctx = await navegador.newContext()
    await ctx.route("**/*", (rota) => {
      const url = new URL(rota.request().url())
      const r = url.origin === ORIGEM ? servirDoApp(url.pathname) : null
      if (url.origin !== ORIGEM) externos.push(url.origin)
      return r ? rota.fulfill(r) : rota.abort()
    })
    const p = await ctx.newPage()
    await p.goto(ORIGEM + "/")
    for (const f of fotos) {
      if (!existsSync(f.arquivo)) throw new Recusa(`foto ${f.n}: o arquivo não existe`)
      const original = readFileSync(f.arquivo)
      const tipoOriginal = tipoDaImagem(original)
      if (!tipoOriginal) throw new Recusa(`foto ${f.n}: não é JPEG, PNG nem WebP`)
      // O nome passado ao preparo é neutro: o do arquivo original não entra em nada.
      const r = await p.evaluate(async ({ b64, tipo, nome }) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const { prepararImagem } = await import("/src/lib/catalogo/preparar-imagem")
        const res = await prepararImagem(new File([bin], nome, { type: tipo }))
        if (!res.ok) return { erro: res.erro }
        const out = new Uint8Array(await res.file.arrayBuffer())
        let s = ""
        for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000))
        return { b64: btoa(s), tipo: res.file.type, largura: res.largura, altura: res.altura }
      }, { b64: original.toString("base64"), tipo: tipoOriginal, nome: `foto-${f.n}.${EXT[tipoOriginal]}` })
      if (r.erro) throw new Recusa(`foto ${f.n}: ${r.erro}`)
      const bytes = Buffer.from(r.b64, "base64")
      const tipo = tipoDaImagem(bytes)
      const meta = metadadosNaImagem(bytes)
      if (!tipo || tipo !== r.tipo) throw new Recusa(`foto ${f.n}: o preparo devolveu um tipo inesperado`)
      if (meta.length) throw new Recusa(`foto ${f.n}: o preparo deixou metadados (${meta.join(", ")})`)
      const arquivo = `foto-${f.n}.${EXT[tipo]}`
      writeFileSync(join(pasta, arquivo), bytes, { mode: 0o600 })
      indice.fotos[f.n] = { arquivo, tipo, largura: r.largura, altura: r.altura, bytes: bytes.length, sha256: sha256(bytes), metadadosNoOriginal: metadadosNaImagem(original), preparadaEm: new Date().toISOString() }
      console.log(`foto ${f.n} (${f.rotulo}): ${r.largura}×${r.altura}, ${Math.round(bytes.length / 1024)} KB, ${tipo}, sem metadados`)
    }
    gravarJson(join(pasta, "indice.json"), indice)
  } finally {
    await navegador.close()
  }
  if (externos.length) throw new Recusa(`o navegador tentou ${externos.length} pedido(s) para fora (${[...new Set(externos)].join(", ")}): recusados`)
}

// ---------------------------------------------------------------- gerar

function lerChave() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY
  return existsSync(ARQ_ENV) ? parseEnv(readFileSync(ARQ_ENV, "utf8")).OPENAI_API_KEY : undefined
}

/** Onde a chave está, se o formato parece certo e as permissões do arquivo; nunca o valor. */
function estadoDaChave() {
  const chave = lerChave()
  if (!chave) return "não encontrada: falta a linha OPENAI_API_KEY=... no .env.local"
  const onde = process.env.OPENAI_API_KEY ? "na variável de ambiente" : "no .env.local"
  const partes = [`encontrada ${onde}`]
  partes.push(formatoDeChave(chave) ? "formato esperado" : "FORMATO INESPERADO: confira se a linha é OPENAI_API_KEY=sk-..., com a chave inteira, sem espaços nem aspas")
  if (!process.env.OPENAI_API_KEY) {
    const modo = (statSync(ARQ_ENV).mode & 0o777).toString(8)
    partes.push(modo === "600" ? "arquivo só seu (600)" : `permissões ${modo}: o recomendado é 600 (chmod 600 .env.local)`)
  }
  return `${partes.join(", ")} (o valor não é exibido)`
}

function criarProvedor(nome) {
  if (nome === "simulado") return provedorSimulado()
  if (nome !== "openai") throw new Recusa(`provedor desconhecido: ${nome} (use simulado ou openai)`)
  const chave = lerChave()
  if (!chave) throw new Recusa("falta a chave: OPENAI_API_KEY no .env.local")
  const tempo = Number(process.env.POC_IA_TEMPO_LIMITE_MS) || 300_000
  return provedorOpenAI({ chave, base: enderecoPermitido(process.env.POC_IA_BASE_URL), tempoLimiteMs: tempo })
}

const vivo = (pid) => {
  try { process.kill(pid, 0); return true } catch (e) { return e.code === "EPERM" }
}
function travar() {
  const t = join(DIR, ".trava")
  try {
    writeFileSync(t, String(process.pid), { flag: "wx", mode: 0o600 })
  } catch {
    const pid = Number(readFileSync(t, "utf8"))
    if (pid && vivo(pid)) throw new Recusa(`outra execução está em andamento (processo ${pid})`)
    writeFileSync(t, String(process.pid), { mode: 0o600 })
  }
  return () => { try { unlinkSync(t) } catch { /* já saiu */ } }
}

async function gerar() {
  const variante = op.variante
  if (!VARIANTES[variante]) throw new Recusa(`variante desconhecida: ${variante} (use ${Object.keys(VARIANTES).join(", ")})`)
  const fotos = escolher(lerLista())
  const indice = indiceDasEntradas()
  const provedor = criarProvedor(op.provedor)
  if (provedor.nome === "openai" && fotos.length > 1 && !temMedida(lerRegistro(provedor.nome).chamadas, variante)) {
    throw new Recusa(`a primeira chamada real da variante ${variante} vai sozinha (--fotos com uma foto): depois dela, as estimativas são recalculadas com o uso medido e o custo real é conferido antes das próximas`)
  }
  mkdirSync(join(DIR, "resultados"), { recursive: true, mode: 0o700 })
  const destravar = travar()
  try {
    for (const f of fotos) {
      const reg = lerRegistro(provedor.nome)
      const ent = indice.fotos[f.n]
      if (!ent) throw new Recusa(`foto ${f.n}: prepare antes (pnpm poc:imagens-ia preparar)`)
      const bytes = readFileSync(join(DIR, "entradas", ent.arquivo))
      if (sha256(bytes) !== ent.sha256) throw new Recusa(`foto ${f.n}: a foto preparada mudou; prepare de novo`)
      const meta = metadadosNaImagem(bytes)
      if (meta.length) throw new Recusa(`foto ${f.n}: há metadados na foto preparada (${meta.join(", ")})`)
      if (provedor.nome === "openai" && f.envioAutorizado !== true) throw new Recusa(`foto ${f.n}: o envio não foi autorizado (envioAutorizado na lista)`)
      if (jaGerada(reg.chamadas, f.n, variante) && !op.nova) throw new Recusa(`foto ${f.n}: já há geração na variante ${variante}; para uma nova, use --nova`)
      const est = estimativaConservadora(variante, reg.chamadas)
      const pode = podeChamar(reg.chamadas, est.dolares)
      if (!pode.ok) throw new Recusa(`foto ${f.n}: ${pode.motivo}`)

      const texto = f.texto ?? "generico"
      const corpo = corpoDoPedido({ imagem: bytes, tipo: ent.tipo, variante, texto })
      const id = reg.chamadas.reduce((m, c) => Math.max(m, c.id), 0) + 1
      /** @type {Record<string, any>} */
      const chamada = {
        id, provedor: provedor.nome, foto: f.n, rotulo: f.rotulo, variante, texto, modelo: MODELO, parametros: VARIANTES[variante],
        estado: "reservada", custoEstimado: est.dolares, estimativa: est.tokens, inicio: new Date().toISOString(),
      }
      reg.chamadas.push(chamada)
      gravarJson(arqRegistro(provedor.nome), reg) // reservada antes do envio

      const r = await provedor.editar(corpo)
      Object.assign(chamada, { fim: new Date().toISOString(), ms: r.ms, requestId: r.requestId })
      if (r.ok) {
        const uso = r.json?.usage ?? null
        chamada.uso = uso
        chamada.custoReal = custoDoUso(uso)
        chamada.estado = uso ? "concluida" : "concluida_sem_uso"
        try {
          const img = Buffer.from(lerResposta(r.json).b64, "base64")
          const tipo = tipoDaImagem(img)
          if (!tipo) throw new Error("a imagem devolvida não é PNG, JPEG nem WebP")
          chamada.resultado = `${provedor.nome}-foto-${f.n}-${variante}-${id}.${EXT[tipo]}`
          writeFileSync(join(DIR, "resultados", chamada.resultado), img, { mode: 0o600 })
        } catch (e) {
          chamada.erro = { status: null, codigo: "RESPOSTA_SEM_IMAGEM", mensagem: String(e.message).slice(0, 300) }
        }
      } else {
        chamada.estado = classificarFalha(r)
        chamada.erro = { status: r.status, ...r.erro }
      }
      gravarJson(arqRegistro(provedor.nome), reg)
      const s = situacao(reg.chamadas)
      const custo = chamada.estado === "concluida" ? usd(chamada.custoReal) : `${usd(custoContabilizado(chamada))} (pior caso)`
      console.log(`#${id} foto ${f.n} (${f.rotulo}), ${variante}: ${chamada.estado}, ${custo}, ${(r.ms / 1000).toFixed(1)} s · comprometido ${usd(s.comprometido)} de US$ ${LIMITES.dolares} · ${s.chamadas} de ${LIMITES.chamadas} chamadas`)
      if (chamada.erro) console.log(`   ${chamada.erro.status ?? ""} ${chamada.erro.codigo ?? ""}: ${chamada.erro.mensagem}`.trimEnd())
      if (chamada.estado !== "concluida" || !chamada.resultado) throw new Recusa("parado na primeira falha, sem nova tentativa automática")
      console.log(`   estimativa recalculada da próxima chamada ${variante}: ${usd(estimativaConservadora(variante, reg.chamadas).dolares)}`)
      if (passouDaEstimativa(chamada)) {
        throw new Recusa(`o custo real (${usd(chamada.custoReal)}) passou do valor reservado (${usd(chamada.custoEstimado)}): a premissa da estimativa falhou. Parado para conferir; as próximas estimativas já usam o valor medido`)
      }
    }
  } finally {
    destravar()
  }
}

// ---------------------------------------------------------------- situacao

function mostrarSituacao() {
  const reg = lerRegistro(op.provedor)
  const s = situacao(reg.chamadas)
  if (op.provedor === "openai") {
    console.log(`chave da OpenAI: ${estadoDaChave()}`)
    const indice = indiceDasEntradas()
    for (const f of lerLista()) {
      const ent = indice.fotos[f.n]
      console.log(`foto ${f.n} (${f.rotulo}): ${ent ? "preparada" : "NÃO preparada"} · envio ${f.envioAutorizado === true ? "autorizado" : "não autorizado"} · texto ${f.texto ?? "generico"}`)
    }
  }
  console.log(`provedor ${op.provedor}: ${s.chamadas} de ${LIMITES.chamadas} chamadas`)
  console.log(`custo real ${usd(s.custoReal)} · pior caso pendente ${usd(s.piorCasoPendente)} · comprometido ${usd(s.comprometido)} · restante ${usd(s.restante)} de US$ ${LIMITES.dolares}`)
  for (const v of Object.keys(VARIANTES)) console.log(`próxima chamada ${v}: estimativa conservadora ${usd(estimativaConservadora(v, reg.chamadas).dolares)}${temMedida(reg.chamadas, v) ? "" : " (só pelas premissas; a primeira vai sozinha)"}`)
  for (const c of reg.chamadas) {
    const custo = c.estado === "concluida" && typeof c.custoReal === "number" ? `${usd(c.custoReal)} (reservado ${usd(c.custoEstimado ?? 0)})` : `${usd(custoContabilizado(c))} (pior caso)`
    console.log(`#${c.id} foto ${c.foto}, ${c.variante}: ${c.estado}, ${custo}${c.ms ? `, ${(c.ms / 1000).toFixed(1)} s` : ""}${passouDaEstimativa(c) ? " · PASSOU DO RESERVADO" : ""}`)
  }
}

// ---------------------------------------------------------------- galeria

function montarGaleria() {
  const fotos = lerLista()
  const indice = indiceDasEntradas()
  const reg = lerRegistro(op.provedor)
  const saida = join(DIR, "galeria")
  rmSync(saida, { recursive: true, force: true })
  mkdirSync(saida, { recursive: true, mode: 0o700 })
  for (const a of ["galeria.js", "vista.js", "estilos.css", "prototipo.js", "prototipo.css"]) copyFileSync(join(PASTA_POC, a), join(saida, a))
  const dados = {
    geradoEm: new Date().toISOString(),
    provedor: op.provedor,
    modelo: MODELO,
    textos: TEXTOS,
    variantes: VARIANTES,
    limites: LIMITES,
    situacao: situacao(reg.chamadas),
    fotos: [],
  }
  for (const f of fotos) {
    const ent = indice.fotos[f.n]
    if (!ent) continue
    copyFileSync(join(DIR, "entradas", ent.arquivo), join(saida, `enviada-${ent.arquivo}`))
    let referencia = null
    if (f.referencia && existsSync(f.referencia)) {
      const b = readFileSync(f.referencia)
      const tipo = tipoDaImagem(b)
      if (tipo) {
        referencia = `referencia-${f.n}.${EXT[tipo]}`
        writeFileSync(join(saida, referencia), b, { mode: 0o600 })
      }
    }
    const chamadas = reg.chamadas.filter((c) => c.foto === f.n).map((c) => {
      if (c.resultado && existsSync(join(DIR, "resultados", c.resultado))) copyFileSync(join(DIR, "resultados", c.resultado), join(saida, c.resultado))
      return {
        id: c.id, variante: c.variante, estado: c.estado, ms: c.ms ?? null, resultado: c.resultado ?? null, erro: c.erro ?? null,
        custo: custoContabilizado(c), custoReal: c.estado === "concluida" ? c.custoReal ?? null : null,
      }
    })
    dados.fotos.push({
      n: f.n, rotulo: f.rotulo, texto: f.texto ?? "generico", envioAutorizado: f.envioAutorizado === true,
      enviada: { arquivo: `enviada-${ent.arquivo}`, largura: ent.largura, altura: ent.altura, bytes: ent.bytes, metadadosNoOriginal: ent.metadadosNoOriginal ?? [] },
      referencia, chamadas,
    })
  }
  // O JSON vai num <script type="application/json">, que não executa; o "<" escapado
  // impede que um texto vindo de fora (uma mensagem de erro) feche a tag.
  const json = JSON.stringify(dados).replace(/</g, "\\u003c")
  // As duas páginas abrem direto do disco e não carregam nada de fora (a política abaixo
  // só aceita os arquivos da própria pasta).
  const pagina = (titulo, css, corpo, scripts) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${titulo}</title>
<link rel="stylesheet" href="${css}">
</head>
<body>
${corpo}
<script type="application/json" id="dados">${json}</script>
${scripts.map((s) => `<script src="${s}"></script>`).join("\n")}
</body>
</html>
`
  writeFileSync(join(saida, "index.html"), pagina("Edição generativa: galeria da prova de conceito", "estilos.css",
    `<header id="topo"></header>\n<main id="galeria"></main>`, ["vista.js", "galeria.js"]), { mode: 0o600 })
  writeFileSync(join(saida, "prototipo.html"), pagina("Edição com IA: protótipo local do painel", "prototipo.css",
    `<div id="faixa" class="faixa"></div>\n<main id="painel" class="painel"></main>\n<div id="dialogo" hidden></div>\n<div id="aviso-rapido" role="status" hidden></div>`,
    ["vista.js", "prototipo.js"]), { mode: 0o600 })
  const arq = join(saida, "index.html")
  console.log(`galeria: ${arq} (${dados.fotos.length} fotos, ${reg.chamadas.length} chamadas)`)
  if (op.abrir) spawn("open", [arq], { stdio: "ignore", detached: true }).unref()
}

// ----------------------------------------------------------------

try {
  if (comando === "preparar") await preparar()
  else if (comando === "gerar") await gerar()
  else if (comando === "situacao") mostrarSituacao()
  else if (comando === "galeria") montarGaleria()
  else throw new Recusa("uso: pnpm poc:imagens-ia preparar|gerar|situacao|galeria (veja o começo de scripts/poc-imagens-ia.mjs)")
} catch (e) {
  if (e instanceof Recusa) {
    console.error(`recusado: ${e.message}`)
    process.exitCode = 1
  } else {
    throw e
  }
}
