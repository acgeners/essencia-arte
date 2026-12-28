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
// Gerações encerradas em 2026-12-28 (GERACOES_ENCERRADAS em nucleo.mjs): com 11 das 13
// chamadas, a Ana encerrou as chamadas pagas desta etapa. "gerar" com a OpenAI de verdade
// é recusado antes de ler a chave; o simulado e o servidor falso dos testes continuam.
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
//   pnpm poc:imagens-ia gerar --plano complementar --itens 1[,2,...] [--provedor simulado|openai]
//       A avaliação complementar (2026-12-28): os itens do plano fechado (PLANO_COMPLEMENTAR
//       em nucleo.mjs), com os presets dos três modos e das quatro paletas e a saída em WebP.
//       Valem as mesmas regras de cima; com openai, cada item vai uma vez (sem --nova), e o
//       primeiro em WebP vai sozinho.
//
//   pnpm poc:imagens-ia procedencia [--provedor simulado|openai]
//       Confere o manifesto C2PA de cada resultado, como veio e depois do preparo que o
//       formulário faz com uma foto escolhida no computador (o mesmo Chromium sem rede do
//       preparar). Nada sai do computador. O resultado vai para a galeria.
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
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { createRequire, stripTypeScriptTypes } from "node:module"
import { extname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs, parseEnv } from "node:util"
import {
  DECORACAO, GERACOES_ENCERRADAS, LIMITES, MODELO, MODOS, PALETAS, PLANO_COMPLEMENTAR, PRESETS_VERSAO, SAIDA_WEBP, TEXTOS, VARIANTES,
  classificarFalha, corpoDoPedido, custoContabilizado, custoDoUso, estiloDaChamada, estimativaConservadora, formatoDeChave,
  jaGerada, lerResposta, metadadosNaImagem, montarInstrucao, passouDaEstimativa, podeChamar, podeTerTransparencia,
  procedenciaNaImagem, situacao, temMedida, tipoDaImagem,
} from "../poc/imagens-ia/nucleo.mjs"
import { BASE_OPENAI, enderecoPermitido, provedorOpenAI, provedorSimulado } from "../poc/imagens-ia/provedores.mjs"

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
    plano: { type: "string" },
    itens: { type: "string" },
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

/** Abre a página do app no Chromium sem rede, roda `fazer(pagina)` e fecha. */
async function comPaginaDoApp(fazer) {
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
    await fazer(p)
  } finally {
    await navegador.close()
  }
  if (externos.length) throw new Recusa(`o navegador tentou ${externos.length} pedido(s) para fora (${[...new Set(externos)].join(", ")}): recusados`)
}

/**
 * Se algum pixel da imagem não é opaco (a transparência real, não só o canal alfa no
 * arquivo: o WebP do canvas do Chrome tem canal alfa mesmo numa foto opaca).
 */
const transparenciaNaPagina = (p, bytes, tipo) => p.evaluate(async ({ b64, tipo }) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const bmp = await createImageBitmap(new Blob([bin], { type: tipo }))
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const g = c.getContext("2d")
  g.drawImage(bmp, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true
  return false
}, { b64: Buffer.from(bytes).toString("base64"), tipo })

/** Roda o prepararImagem do app (src/lib/catalogo/preparar-imagem.ts) na página aberta. */
const prepararNaPagina = (p, bytes, tipo, nome) => p.evaluate(async ({ b64, tipo, nome }) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const { prepararImagem } = await import("/src/lib/catalogo/preparar-imagem")
  const res = await prepararImagem(new File([bin], nome, { type: tipo }))
  if (!res.ok) return { erro: res.erro }
  const out = new Uint8Array(await res.file.arrayBuffer())
  let s = ""
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000))
  return { b64: btoa(s), tipo: res.file.type, largura: res.largura, altura: res.altura }
}, { b64: Buffer.from(bytes).toString("base64"), tipo, nome })

async function preparar() {
  const fotos = op.fotos ? escolher(lerLista()) : lerLista()
  if (fotos.length === 0) throw new Recusa("a lista das fotos está vazia")
  const pasta = join(DIR, "entradas")
  mkdirSync(pasta, { recursive: true, mode: 0o700 })
  const indice = indiceDasEntradas()
  await comPaginaDoApp(async (p) => {
    for (const f of fotos) {
      if (!existsSync(f.arquivo)) throw new Recusa(`foto ${f.n}: o arquivo não existe`)
      const original = readFileSync(f.arquivo)
      const tipoOriginal = tipoDaImagem(original)
      if (!tipoOriginal) throw new Recusa(`foto ${f.n}: não é JPEG, PNG nem WebP`)
      // O nome passado ao preparo é neutro: o do arquivo original não entra em nada.
      const r = await prepararNaPagina(p, original, tipoOriginal, `foto-${f.n}.${EXT[tipoOriginal]}`)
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
  })
  gravarJson(join(pasta, "indice.json"), indice)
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
  const base = enderecoPermitido(process.env.POC_IA_BASE_URL)
  // Encerradas: a OpenAI de verdade é recusada antes de ler a chave (o servidor falso dos testes segue).
  if (GERACOES_ENCERRADAS && base === BASE_OPENAI) throw new Recusa(`as gerações da prova de conceito foram encerradas em ${GERACOES_ENCERRADAS.em} (${GERACOES_ENCERRADAS.motivo}): nada foi enviado`)
  const chave = lerChave()
  if (!chave) throw new Recusa("falta a chave: OPENAI_API_KEY no .env.local")
  const tempo = Number(process.env.POC_IA_TEMPO_LIMITE_MS) || 300_000
  return provedorOpenAI({ chave, base, tempoLimiteMs: tempo })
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

/**
 * Os itens do plano da avaliação complementar pedidos em --itens, na ordem do plano, cada
 * um com a foto da lista. A foto precisa ser do produto do item (o rótulo começa pelo nome).
 */
function escolherDoPlano(fotos) {
  if (op.plano !== "complementar") throw new Recusa("plano desconhecido: use --plano complementar")
  if (op.fotos) throw new Recusa("com --plano, os itens vêm de --itens, não de --fotos")
  if (!op.itens) throw new Recusa(`informe os itens: --itens 1 (de 1 a ${PLANO_COMPLEMENTAR.length})`)
  const pedidos = new Set(op.itens.split(",").map((t) => Number(t.trim())))
  const itens = PLANO_COMPLEMENTAR.filter((i) => pedidos.has(i.item))
  if (itens.length !== pedidos.size) throw new Recusa(`item fora do plano: use números de 1 a ${PLANO_COMPLEMENTAR.length}`)
  return itens.map((i) => {
    const f = fotos.find((x) => x.n === i.foto)
    if (!f) throw new Recusa(`item ${i.item}: a foto ${i.foto} não está na lista`)
    if (!f.rotulo.startsWith(i.produto)) throw new Recusa(`item ${i.item}: a foto ${i.foto} não é da ${i.produto} (${f.rotulo}); confira a numeração da lista`)
    return { f, item: i.item, modo: i.modo, paleta: i.paleta }
  })
}

async function gerar() {
  const variante = op.variante
  if (!VARIANTES[variante]) throw new Recusa(`variante desconhecida: ${variante} (use ${Object.keys(VARIANTES).join(", ")})`)
  const comPlano = op.plano !== undefined
  if (comPlano && variante !== "padrao") throw new Recusa("o plano usa a variante padrão (1024×1024, alta)")
  const lista = lerLista()
  const pedidos = comPlano ? escolherDoPlano(lista) : escolher(lista).map((f) => ({ f, item: null, modo: null, paleta: null }))
  const formato = comPlano ? SAIDA_WEBP.formato : "png"
  const indice = indiceDasEntradas()
  const provedor = criarProvedor(op.provedor)
  if (provedor.nome === "openai" && comPlano && op.nova) throw new Recusa("cada item do plano vai uma vez: --nova não vale com --plano")
  if (provedor.nome === "openai" && pedidos.length > 1 && !temMedida(lerRegistro(provedor.nome).chamadas, variante, formato)) {
    throw new Recusa(`a primeira chamada real da variante ${variante} em ${formato.toUpperCase()} vai sozinha (${comPlano ? "--itens" : "--fotos"} com um só): depois dela, as estimativas são recalculadas com o uso medido e o custo real é conferido antes das próximas`)
  }
  mkdirSync(join(DIR, "resultados"), { recursive: true, mode: 0o700 })
  const destravar = travar()
  try {
    for (const { f, item, modo, paleta } of pedidos) {
      const reg = lerRegistro(provedor.nome)
      const ent = indice.fotos[f.n]
      if (!ent) throw new Recusa(`foto ${f.n}: prepare antes (pnpm poc:imagens-ia preparar)`)
      const bytes = readFileSync(join(DIR, "entradas", ent.arquivo))
      if (sha256(bytes) !== ent.sha256) throw new Recusa(`foto ${f.n}: a foto preparada mudou; prepare de novo`)
      const meta = metadadosNaImagem(bytes)
      if (meta.length) throw new Recusa(`foto ${f.n}: há metadados na foto preparada (${meta.join(", ")})`)
      if (provedor.nome === "openai" && f.envioAutorizado !== true) throw new Recusa(`foto ${f.n}: o envio não foi autorizado (envioAutorizado na lista)`)
      const estilo = comPlano ? { modo, paleta } : {}
      const nomeDoEstilo = comPlano ? `${MODOS[modo].nome}${paleta ? ` · ${PALETAS[paleta].nome}` : ""}` : variante
      if (jaGerada(reg.chamadas, f.n, variante, estilo) && !op.nova) {
        throw new Recusa(comPlano ? `item ${item} (foto ${f.n}, ${nomeDoEstilo}): já foi gerado; cada item do plano vai uma vez` : `foto ${f.n}: já há geração na variante ${variante}; para uma nova, use --nova`)
      }
      const est = estimativaConservadora(variante, reg.chamadas)
      const pode = podeChamar(reg.chamadas, est.dolares)
      if (!pode.ok) throw new Recusa(`foto ${f.n}: ${pode.motivo}`)

      const texto = comPlano ? null : f.texto ?? "generico"
      const corpo = comPlano
        ? corpoDoPedido({ imagem: bytes, tipo: ent.tipo, variante, modo, paleta })
        : corpoDoPedido({ imagem: bytes, tipo: ent.tipo, variante, texto: texto ?? "generico" })
      const id = reg.chamadas.reduce((m, c) => Math.max(m, c.id), 0) + 1
      /** @type {Record<string, any>} */
      const chamada = {
        id, provedor: provedor.nome, foto: f.n, rotulo: f.rotulo, variante, texto, modelo: MODELO, parametros: VARIANTES[variante],
        ...(comPlano ? { plano: "complementar", item, modo, paleta, presets: PRESETS_VERSAO, formato, compressao: SAIDA_WEBP.compressao } : {}),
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
          const estiloNoNome = comPlano ? [modo, paleta].filter(Boolean).join("-") : variante
          chamada.resultado = `${provedor.nome}-foto-${f.n}-${estiloNoNome}-${id}.${EXT[tipo]}`
          writeFileSync(join(DIR, "resultados", chamada.resultado), img, { mode: 0o600 })
          chamada.arquivo = { tipo, bytes: img.length, procedencia: procedenciaNaImagem(img), podeTerTransparencia: podeTerTransparencia(img) }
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
      console.log(`#${id}${item ? ` (item ${item})` : ""} foto ${f.n} (${f.rotulo}), ${nomeDoEstilo}: ${chamada.estado}, ${custo}, ${(r.ms / 1000).toFixed(1)} s · comprometido ${usd(s.comprometido)} de US$ ${LIMITES.dolares} · ${s.chamadas} de ${LIMITES.chamadas} chamadas`)
      if (chamada.erro) console.log(`   ${chamada.erro.status ?? ""} ${chamada.erro.codigo ?? ""}: ${chamada.erro.mensagem}`.trimEnd())
      if (chamada.arquivo) {
        const pr = chamada.arquivo.procedencia
        console.log(`   ${chamada.arquivo.tipo}, ${Math.round(chamada.arquivo.bytes / 1024)} KB · C2PA ${pr.c2pa ? `presente (${pr.bytes} bytes${pr.openai ? ", cita a OpenAI" : ""})` : "AUSENTE"}${chamada.uso ? ` · tokens: imagem ${chamada.uso.input_tokens_details?.image_tokens ?? "?"}, texto ${chamada.uso.input_tokens_details?.text_tokens ?? "?"}, saída ${chamada.uso.output_tokens ?? "?"}` : ""}`)
      }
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
  if (op.provedor === "openai" && GERACOES_ENCERRADAS) console.log(`gerações encerradas em ${GERACOES_ENCERRADAS.em} (${GERACOES_ENCERRADAS.motivo})`)
  console.log(`custo real ${usd(s.custoReal)} · pior caso pendente ${usd(s.piorCasoPendente)} · comprometido ${usd(s.comprometido)} · restante ${usd(s.restante)} de US$ ${LIMITES.dolares}`)
  for (const v of Object.keys(VARIANTES)) console.log(`próxima chamada ${v}: estimativa conservadora ${usd(estimativaConservadora(v, reg.chamadas).dolares)}${temMedida(reg.chamadas, v) ? "" : " (só pelas premissas; a primeira vai sozinha)"}`)
  for (const c of reg.chamadas) {
    const custo = c.estado === "concluida" && typeof c.custoReal === "number" ? `${usd(c.custoReal)} (reservado ${usd(c.custoEstimado ?? 0)})` : `${usd(custoContabilizado(c))} (pior caso)`
    const e = estiloDaChamada(c)
    const estilo = `${MODOS[e.modo]?.nome ?? e.modo}${e.paleta ? ` · ${PALETAS[e.paleta]?.nome ?? e.paleta}` : ""}`
    console.log(`#${c.id}${c.item ? ` (item ${c.item})` : ""} foto ${c.foto}, ${estilo}, ${(c.formato ?? "png").toUpperCase()}: ${c.estado}, ${custo}${c.ms ? `, ${(c.ms / 1000).toFixed(1)} s` : ""}${passouDaEstimativa(c) ? " · PASSOU DO RESERVADO" : ""}`)
  }
  console.log(`plano complementar (presets ${PRESETS_VERSAO}, saída WebP ${SAIDA_WEBP.compressao}):`)
  for (const i of PLANO_COMPLEMENTAR) {
    const feita = reg.chamadas.find((c) => c.plano === "complementar" && c.item === i.item && c.estado !== "sem_cobranca" && c.estado !== "nao_enviada")
    console.log(`  item ${i.item}: foto ${i.foto} (${i.produto}), ${MODOS[i.modo].nome}${i.paleta ? ` · ${PALETAS[i.paleta].nome}` : ""}: ${feita ? `#${feita.id} ${feita.estado}` : "pendente"}`)
  }
  if (!temMedida(reg.chamadas, "padrao", SAIDA_WEBP.formato)) console.log("  (a primeira chamada em WebP vai sozinha)")
}

// ---------------------------------------------------------------- procedencia

/**
 * O manifesto C2PA de cada resultado: como veio e depois do preparo do formulário (o
 * caminho de uma foto escolhida no computador). E a transparência real, pelos pixels, das
 * enviadas e dos resultados (a galeria só põe o quadriculado atrás de quem tem). Grava em
 * local/procedencia-<provedor>.json.
 */
async function conferirProcedencia() {
  const reg = lerRegistro(op.provedor)
  const comArquivo = reg.chamadas.filter((c) => c.resultado && existsSync(join(DIR, "resultados", c.resultado)))
  if (comArquivo.length === 0) throw new Recusa("não há resultados para conferir")
  const arq = join(DIR, `procedencia-${op.provedor}.json`)
  const saida = { conferidoEm: new Date().toISOString(), resultados: {}, transparencia: {} }
  const indice = indiceDasEntradas()
  await comPaginaDoApp(async (p) => {
    for (const ent of Object.values(indice.fotos)) {
      const b = readFileSync(join(DIR, "entradas", ent.arquivo))
      saida.transparencia[`enviada-${ent.arquivo}`] = await transparenciaNaPagina(p, b, tipoDaImagem(b))
    }
    for (const c of comArquivo) {
      const bytes = readFileSync(join(DIR, "resultados", c.resultado))
      const tipo = tipoDaImagem(bytes)
      const antes = procedenciaNaImagem(bytes)
      const r = await prepararNaPagina(p, bytes, tipo, `resultado.${EXT[tipo]}`)
      if (r.erro) throw new Recusa(`#${c.id}: o preparo recusou o resultado (${r.erro})`)
      const depois = Buffer.from(r.b64, "base64")
      const pr = procedenciaNaImagem(depois)
      saida.transparencia[c.resultado] = await transparenciaNaPagina(p, bytes, tipo)
      saida.resultados[c.resultado] = {
        id: c.id, tipo, bytes: bytes.length, procedencia: antes,
        depoisDoPreparo: { tipo: r.tipo, bytes: depois.length, largura: r.largura, altura: r.altura, procedencia: pr },
      }
      console.log(`#${c.id} ${tipo}, ${Math.round(bytes.length / 1024)} KB, C2PA ${antes.c2pa ? "presente" : "ausente"} → depois do preparo do formulário: ${r.tipo}, ${Math.round(depois.length / 1024)} KB, C2PA ${pr.c2pa ? "presente" : "AUSENTE"} · transparência real: ${saida.transparencia[c.resultado] ? "sim" : "não"}`)
    }
  })
  const opacas = Object.values(saida.transparencia).filter((v) => !v).length
  console.log(`transparência real: ${Object.keys(saida.transparencia).length - opacas} de ${Object.keys(saida.transparencia).length} imagens (enviadas e resultados)`)
  gravarJson(arq, saida)
}

// ---------------------------------------------------------------- galeria

/** As amostras de cor das paletas na tela (a galeria e o protótipo). */
const AMOSTRAS = { offwhite: "#f1e9df", branco: "#f7f7f5", rosa: "#f3deda", lavanda: "#e6e0f0" }

/**
 * As fontes do painel (Poppins e Inter, as do next/font), copiadas do build local
 * (.next/static), se houver: a galeria abre do disco e não busca nada na web. Sem o
 * build, ficam as fontes do sistema. Devolve o CSS das @font-face.
 */
function copiarFontes(saida) {
  const pasta = join(RAIZ, ".next", "static")
  const chunks = join(pasta, "chunks")
  if (!existsSync(chunks)) return ""
  const regras = []
  const vistas = new Set()
  for (const nome of readdirSync(chunks).filter((n) => n.endsWith(".css"))) {
    const css = readFileSync(join(chunks, nome), "utf8")
    for (const m of css.matchAll(/@font-face\{font-family:(Poppins|Inter);font-style:normal;font-weight:(\d+);[^}]*?src:url\(\.\.\/media\/([\w.-]+\.woff2)\)[^}]*?unicode-range:U\+\?\?,/g)) {
      const [, familia, peso, arquivo] = m
      if (Number(peso) > 700 || vistas.has(`${familia}-${peso}`)) continue
      const origem = join(pasta, "media", arquivo)
      if (!existsSync(origem)) continue
      vistas.add(`${familia}-${peso}`)
      mkdirSync(join(saida, "fontes"), { recursive: true, mode: 0o700 })
      copyFileSync(origem, join(saida, "fontes", arquivo))
      regras.push(`@font-face { font-family: "${familia}"; font-style: normal; font-weight: ${peso}; font-display: swap; src: url("fontes/${arquivo}") format("woff2"); }`)
    }
  }
  return regras.join("\n")
}

function montarGaleria() {
  const fotos = lerLista()
  const indice = indiceDasEntradas()
  const reg = lerRegistro(op.provedor)
  const conferencia = lerJson(join(DIR, `procedencia-${op.provedor}.json`), { resultados: {}, transparencia: {} })
  const procedencia = conferencia.resultados ?? {}
  // A transparência real (pelos pixels, do comando procedencia); sem ela, a do cabeçalho.
  const transparencia = (nome, b) => conferencia.transparencia?.[nome] ?? podeTerTransparencia(b)
  const saida = join(DIR, "galeria")
  rmSync(saida, { recursive: true, force: true })
  mkdirSync(saida, { recursive: true, mode: 0o700 })
  for (const a of ["galeria.js", "vista.js", "estilos.css", "prototipo.js", "prototipo.css"]) copyFileSync(join(PASTA_POC, a), join(saida, a))
  const fontes = copiarFontes(saida)
  writeFileSync(join(saida, "fontes.css"), fontes + "\n", { mode: 0o600 })
  const dados = {
    geradoEm: new Date().toISOString(),
    provedor: op.provedor,
    modelo: MODELO,
    textos: TEXTOS,
    variantes: VARIANTES,
    limites: LIMITES,
    encerradas: op.provedor === "openai" ? GERACOES_ENCERRADAS : null,
    situacao: situacao(reg.chamadas),
    fontes: fontes.length > 0,
    presets: {
      versao: PRESETS_VERSAO,
      decoracao: DECORACAO,
      saida: SAIDA_WEBP,
      modos: MODOS,
      paletas: Object.fromEntries(Object.entries(PALETAS).map(([id, p]) => [id, { nome: p.nome, cor: AMOSTRAS[id] }])),
    },
    plano: PLANO_COMPLEMENTAR,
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
      let arquivo = null
      const origem = c.resultado ? join(DIR, "resultados", c.resultado) : null
      if (origem && existsSync(origem)) {
        const b = readFileSync(origem)
        copyFileSync(origem, join(saida, c.resultado))
        const pr = procedenciaNaImagem(b)
        const depois = procedencia[c.resultado]?.depoisDoPreparo ?? null
        arquivo = {
          tipo: tipoDaImagem(b), bytes: b.length, c2pa: pr.c2pa, c2paBytes: pr.bytes, c2paOpenAI: pr.openai, transparencia: transparencia(c.resultado, b),
          depoisDoPreparo: depois ? { tipo: depois.tipo, bytes: depois.bytes, c2pa: depois.procedencia.c2pa } : null,
        }
      }
      const e = estiloDaChamada(c)
      const u = c.uso ?? null
      return {
        id: c.id, item: c.item ?? null, variante: c.variante, modo: e.modo, paleta: e.paleta, formato: c.formato ?? "png",
        estado: c.estado, ms: c.ms ?? null, resultado: c.resultado ?? null, erro: c.erro ?? null,
        custo: custoContabilizado(c), custoReal: c.estado === "concluida" ? c.custoReal ?? null : null,
        tokens: u ? { imagem: u.input_tokens_details?.image_tokens ?? null, texto: u.input_tokens_details?.text_tokens ?? null, saida: u.output_tokens ?? null } : null,
        instrucao: c.modo ? montarInstrucao(c.modo, c.paleta) : TEXTOS[c.texto ?? "generico"] ?? null,
        rodada: c.plano === "complementar" ? "complementar" : "inicial",
        arquivo,
      }
    })
    const enviada = readFileSync(join(DIR, "entradas", ent.arquivo))
    dados.fotos.push({
      n: f.n, rotulo: f.rotulo, texto: f.texto ?? "generico", envioAutorizado: f.envioAutorizado === true,
      enviada: {
        arquivo: `enviada-${ent.arquivo}`, largura: ent.largura, altura: ent.altura, bytes: ent.bytes, metadadosNoOriginal: ent.metadadosNoOriginal ?? [],
        transparencia: transparencia(`enviada-${ent.arquivo}`, enviada),
      },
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
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${titulo}</title>
<link rel="stylesheet" href="fontes.css">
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
  else if (comando === "procedencia") await conferirProcedencia()
  else throw new Recusa("uso: pnpm poc:imagens-ia preparar|gerar|situacao|procedencia|galeria (veja o começo de scripts/poc-imagens-ia.mjs)")
} catch (e) {
  if (e instanceof Recusa) {
    console.error(`recusado: ${e.message}`)
    process.exitCode = 1
  } else {
    throw e
  }
}
