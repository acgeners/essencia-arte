#!/usr/bin/env node
// Teste ponta a ponta da prova de conceito da edição generativa (scripts/poc-imagens-ia.mjs),
// sem rede e sem chamadas reais: fotos fictícias geradas aqui (com EXIF, texto no PNG e
// nomes de pessoa nos arquivos), um servidor falso da OpenAI em 127.0.0.1 e uma pasta
// temporária no lugar de poc/imagens-ia/local. Confere o preparo (orientação, tamanho,
// metadados), o pedido enviado (só as chaves previstas, store false, sem nome de arquivo
// nem rótulo), o teto (pior caso das incertas, 13 chamadas, US$ 3, a primeira chamada de
// cada variante sozinha, a parada quando o custo real passa do reservado), as recusas
// (foto sem autorização, repetição, trava, endereço), a conferência da chave sem mostrá-la,
// o provedor simulado, a galeria (a conferência antes do envio, os resultados lado a lado e
// a vitrine simulada; abre do disco, sem pedidos para fora, sem HTML vindo do provedor) e o
// protótipo da edição no painel (o fluxo inteiro, sem IA). O .env.local de verdade nunca é
// lido: o script usa um arquivo de teste (POC_IA_ENV_ARQUIVO).
import { spawn } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { crc32 } from "node:zlib"
import { CHAVES_DO_PEDIDO, TEXTO_GENERICO, TEXTO_ORIGINAL, custoContabilizado, custoDoUso, metadadosNaImagem, passouDaEstimativa } from "../../poc/imagens-ia/nucleo.mjs"

const RAIZ = fileURLToPath(new URL("../..", import.meta.url))
const SCRIPT = join(RAIZ, "scripts", "poc-imagens-ia.mjs")
const CHAVE = "sk-test-chave-de-teste-Zq9x"

let ok = 0
const falhas = []
function verificar(condicao, nome, detalhe = "") {
  if (condicao) { ok++; console.log(`✓ ${nome}`) } else { falhas.push(nome); console.log(`✗ ${nome}${detalhe ? `: ${detalhe}` : ""}`) }
}

const dir = mkdtempSync(join(tmpdir(), "poc-imagens-ia-"))
const pastaFotos = join(dir, "originais")
mkdirSync(pastaFotos)

// ---------------------------------------------------------------- fotos fictícias

const require = createRequire(join(RAIZ, "package.json"))
const { chromium } = require("@playwright/test")
const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const navegador = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})

const geradas = await (await navegador.newPage()).evaluate(async () => {
  function desenhar(w, h) {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const g = c.getContext("2d")
    g.fillStyle = "#5a4d44"
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${(i % 7) / 80})`; g.fillRect((i * 97) % w, (i * 53) % h, 9, 9) }
    g.fillStyle = "rgba(240,150,190,0.55)"
    g.beginPath(); g.roundRect(w * 0.3, h * 0.2, w * 0.4, h * 0.6, 40); g.fill()
    for (let i = 0; i < 400; i++) { g.fillStyle = "#fff"; g.fillRect(w * 0.3 + ((i * 31) % (w * 0.4)), h * 0.2 + ((i * 17) % (h * 0.6)), 2, 2) }
    g.fillStyle = "#e00"
    g.fillRect(0, 0, w * 0.2, h * 0.1)
    return c
  }
  const b64 = async (blob) => {
    const b = new Uint8Array(await blob.arrayBuffer())
    let s = ""
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
  }
  const jpeg = await new Promise((r) => desenhar(1600, 800).toBlob(r, "image/jpeg", 0.9))
  const png = await new Promise((r) => desenhar(900, 1200).toBlob(r, "image/png"))
  return { jpeg: await b64(jpeg), png: await b64(png) }
})

// JPEG com EXIF: orientação 6 (girar 90° no sentido horário) e um campo de texto.
const tiff = Buffer.from([
  0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x02,
  0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
  0x01, 0x31, 0x00, 0x02, 0x00, 0x00, 0x00, 0x04, 0x54, 0x73, 0x74, 0x00,
  0x00, 0x00, 0x00, 0x00,
])
const app1 = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff])
const jpegOriginal = Buffer.from(geradas.jpeg, "base64")
const jpegComExif = Buffer.concat([jpegOriginal.subarray(0, 2), Buffer.from([0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255]), app1, jpegOriginal.subarray(2)])
// PNG com um bloco de texto logo depois do IHDR.
const pngOriginal = Buffer.from(geradas.png, "base64")
const texto = Buffer.from("Comment\0foto de cliente", "latin1")
const tipoTexto = Buffer.from("tEXt", "latin1")
const tamanho = Buffer.alloc(4); tamanho.writeUInt32BE(texto.length)
const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tipoTexto, texto])))
const pngComTexto = Buffer.concat([pngOriginal.subarray(0, 33), tamanho, tipoTexto, texto, crc, pngOriginal.subarray(33)])

const foto1 = join(pastaFotos, "Maria Exemplo - caneta.jpg")
const foto2 = join(pastaFotos, "João Exemplo.png")
const referencia = join(pastaFotos, "resultado-chatgpt.png")
writeFileSync(foto1, jpegComExif)
writeFileSync(foto2, pngComTexto)
writeFileSync(referencia, pngOriginal)
writeFileSync(join(dir, "fotos.json"), JSON.stringify({
  fotos: [
    { n: 1, rotulo: "Peça fictícia com EXIF", arquivo: foto1, texto: "original", envioAutorizado: true, referencia },
    { n: 2, rotulo: "Peça fictícia em PNG", arquivo: foto2, envioAutorizado: false },
  ],
}))

// ---------------------------------------------------------------- servidor falso da OpenAI

const pedidos = []
let comportamento = "sucesso"
const USO = { input_tokens: 2300, input_tokens_details: { text_tokens: 300, image_tokens: 2000 }, output_tokens: 1756, total_tokens: 4056 }
// Uma saída muito acima da publicada: o custo real passa do valor reservado.
const USO_CARO = { ...USO, output_tokens: 20000, total_tokens: 22300 }
const servidor = createServer(async (req, res) => {
  const partes = []
  for await (const c of req) partes.push(c)
  const bruto = Buffer.concat(partes).toString("utf8")
  let corpo = null
  try { corpo = JSON.parse(bruto) } catch { /* fica null */ }
  pedidos.push({ metodo: req.method, url: req.url, auth: req.headers.authorization, tipo: req.headers["content-type"], corpo, bruto })
  const json = (status, dados) => { res.writeHead(status, { "content-type": "application/json", "x-request-id": "req_teste" }); res.end(JSON.stringify(dados)) }
  if (comportamento === "sucesso" || comportamento === "caro") json(200, { created: 1, data: [{ b64_json: geradas.png }], usage: comportamento === "caro" ? USO_CARO : USO, size: "1024x1024", quality: "high", output_format: "png" })
  else if (comportamento === "401") json(401, { error: { message: `Incorrect API key provided: sk-test-****${CHAVE.slice(-4)}. You can find your API key...`, type: "invalid_request_error", code: "invalid_api_key" } })
  else if (comportamento === "400") json(400, { error: { message: "Recusado <img src=x onerror=\"window.__injetado=1\"> pelo filtro", type: "invalid_request_error", code: "moderation_blocked" } })
  // "demora": não responde; o script desiste pelo tempo limite.
})
await new Promise((r) => servidor.listen(0, "127.0.0.1", r))
const PORTA = servidor.address().port

function rodar(args, env = {}) {
  return new Promise((resolver) => {
    const filho = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", SCRIPT, ...args], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, POC_IA_DIR: dir, POC_IA_ENV_ARQUIVO: join(dir, "env-de-teste"), ...env },
      stdio: ["ignore", "pipe", "pipe"],
    })
    let saida = ""
    filho.stdout.on("data", (d) => { saida += d })
    filho.stderr.on("data", (d) => { saida += d })
    filho.on("exit", (codigo) => resolver({ codigo, saida }))
  })
}
const comOpenAI = { OPENAI_API_KEY: CHAVE, POC_IA_BASE_URL: `http://127.0.0.1:${PORTA}/v1`, POC_IA_TEMPO_LIMITE_MS: "1500" }
const registro = () => JSON.parse(readFileSync(join(dir, "registro-openai.json"), "utf8"))
const ultima = () => registro().chamadas.at(-1)
async function abrirGaleria(pagina = "index.html", busca = "") {
  const p = await navegador.newPage()
  const fora = [], bloqueios = []
  p.on("request", (q) => { if (!q.url().startsWith("file://")) fora.push(q.url()) })
  p.on("console", (m) => { if (/Content Security Policy/i.test(m.text()) || m.type() === "error") bloqueios.push(m.text()) })
  p.on("pageerror", (e) => bloqueios.push(String(e)))
  await p.goto(pathToFileURL(join(dir, "galeria", pagina)).href + busca)
  await p.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 10000 })
  return { p, fora, bloqueios }
}

try {
  // ---------------------------------------------------------------- preparar
  const prep = await rodar(["preparar"])
  verificar(prep.codigo === 0, "preparar: as duas fotos fictícias", prep.saida)
  const indice = JSON.parse(readFileSync(join(dir, "entradas", "indice.json"), "utf8"))
  const e1 = indice.fotos["1"], e2 = indice.fotos["2"]
  verificar(e1.largura === 800 && e1.altura === 1600, "preparar: a orientação do EXIF é aplicada (1600×800 vira 800×1600)", `${e1.largura}×${e1.altura}`)
  verificar(e1.tipo === "image/webp" && e2.tipo === "image/webp" && e2.largura === 900 && e2.altura === 1200, "preparar: WebP, sem ampliar", JSON.stringify([e1.tipo, e2.tipo, e2.largura, e2.altura]))
  const entrada1 = readFileSync(join(dir, "entradas", e1.arquivo))
  verificar(e1.metadadosNoOriginal.includes("exif") && e2.metadadosNoOriginal.includes("texto"), "preparar: os originais tinham metadados (EXIF e texto do PNG)", JSON.stringify([e1.metadadosNoOriginal, e2.metadadosNoOriginal]))
  verificar(metadadosNaImagem(entrada1).length === 0 && metadadosNaImagem(readFileSync(join(dir, "entradas", e2.arquivo))).length === 0, "preparar: as fotos preparadas saem sem metadados")
  verificar(e1.arquivo === "foto-1.webp" && !prep.saida.includes("Maria"), "preparar: nome neutro, sem o nome do arquivo original")

  // ---------------------------------------------------------------- conferência antes do envio
  let r = await rodar(["galeria", "--provedor", "openai"])
  {
    const { p, fora, bloqueios } = await abrirGaleria()
    const c = await p.evaluate(() => ({
      titulo: document.querySelector("h1")?.textContent ?? "",
      caixa: !!document.querySelector(".conferencia"),
      frase: document.querySelector(".frase")?.textContent ?? "",
      secoes: document.querySelectorAll("section.foto.conferir").length,
      imagens: [...document.images].map((i) => i.naturalWidth),
      selos: [...document.querySelectorAll(".selo")].map((e) => e.textContent),
      fichas: [...document.querySelectorAll(".ficha")].map((e) => e.textContent),
    }))
    verificar(r.codigo === 0 && c.caixa && c.titulo.includes("conferência") && c.secoes === 2 && c.imagens.length === 2 && c.imagens.every((w) => w > 0), "conferência: as fotos preparadas, uma por seção, antes de qualquer chamada", JSON.stringify(c))
    verificar(c.frase.includes("da foto 2 (Peça fictícia em PNG)") && !c.frase.includes("Peça fictícia com EXIF") && c.selos[0] === "envio autorizado" && c.selos[1].includes("aguardando"), "conferência: a frase de autorização traz só as fotos que faltam", JSON.stringify([c.frase, c.selos]))
    verificar(c.fichas[0].includes("texto original") && c.fichas[0].includes("EXIF") && c.fichas[1].includes("texto genérico") && c.fichas[1].includes("textos do PNG") && c.fichas[0].includes("800×1600"), "conferência: o que vai (imagem, texto, pedido) e o que não vai (nome, metadados do original)", JSON.stringify(c.fichas))
    verificar(fora.length === 0 && bloqueios.length === 0 && !JSON.stringify(c).includes("Maria"), "conferência: nada sai do disco e o nome do arquivo original não aparece", JSON.stringify([fora, bloqueios]))
    await p.close()
  }

  // ---------------------------------------------------------------- gerar com o servidor falso
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1,2"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("vai sozinha") && pedidos.length === 0, "a primeira chamada real da variante vai sozinha", r.saida)

  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1"], comOpenAI)
  const p1 = pedidos[0]
  verificar(r.codigo === 0 && pedidos.length === 1, "gerar: uma chamada concluída", r.saida)
  verificar(p1?.metodo === "POST" && p1.url === "/v1/images/edits" && p1.tipo === "application/json" && p1.auth === `Bearer ${CHAVE}`, "pedido: POST /v1/images/edits em JSON, com a chave no cabeçalho")
  const chaves = Object.keys(p1?.corpo ?? {})
  verificar(chaves.every((k) => CHAVES_DO_PEDIDO.includes(k)) && p1.corpo.store === false && p1.corpo.model === "gpt-image-2.6-sunburst" && p1.corpo.size === "1024x1024" && p1.corpo.quality === "high" && !("complexity" in p1.corpo), "pedido: só as chaves previstas, store false, 1024 alta", chaves.join(","))
  verificar(p1?.corpo.prompt === TEXTO_ORIGINAL, "pedido: o texto original na foto marcada como original")
  const enviada = Buffer.from(String(p1?.corpo.images?.[0]?.image_url).replace(/^data:image\/webp;base64,/, ""), "base64")
  verificar(enviada.equals(entrada1) && metadadosNaImagem(enviada).length === 0, "pedido: a foto enviada é exatamente a preparada, sem metadados")
  verificar(!/Maria|Peça fictícia|originais|fotos\.json/.test(p1?.bruto ?? "x"), "pedido: sem nome de arquivo, rótulo ou caminho")
  const c1 = ultima()
  verificar(c1.estado === "concluida" && Math.abs(c1.custoReal - custoDoUso(USO)) < 1e-12 && existsSync(join(dir, "resultados", c1.resultado)), "registro: custo real pelo uso e o resultado gravado", JSON.stringify(c1))
  verificar(!r.saida.includes(CHAVE) && !readFileSync(join(dir, "registro-openai.json"), "utf8").includes(CHAVE), "a chave não aparece na saída nem no registro")

  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("--nova") && pedidos.length === 1, "repetição: a mesma foto na mesma variante só vai com --nova", r.saida)

  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "2"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("não foi autorizado") && pedidos.length === 1, "foto sem envioAutorizado: recusada, sem pedido", r.saida)

  comportamento = "demora"
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], comOpenAI)
  let c = ultima()
  verificar(r.codigo === 1 && pedidos.length === 2 && c.estado === "incerta" && custoContabilizado(c) === c.custoEstimado && c.custoEstimado > 0.18, "tempo esgotado: incerta, contabilizada pelo pior caso", JSON.stringify(c))

  comportamento = "401"
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--variante", "complexidade-baixa"], comOpenAI)
  c = ultima()
  verificar(pedidos[2]?.corpo?.complexity === "low" && c.estado === "sem_cobranca" && custoContabilizado(c) === 0, "chave recusada: sem cobrança; a variante leva complexity low", JSON.stringify(c))
  verificar(!r.saida.includes(CHAVE.slice(-4)) && !JSON.stringify(c).includes(CHAVE.slice(-4)) && c.erro.mensagem.includes("sk-…"), "chave recusada: o pedaço da chave sai da mensagem", c.erro?.mensagem)

  comportamento = "400"
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--variante", "1536x1536"], comOpenAI)
  c = ultima()
  verificar(pedidos[3]?.corpo?.size === "1536x1536" && c.estado === "recusada" && custoContabilizado(c) === c.custoEstimado && c.custoEstimado > 0.3, "erro do provedor: recusada, pior caso; 1536 com a estimativa maior", JSON.stringify(c))

  comportamento = "caro"
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], comOpenAI)
  c = ultima()
  verificar(r.codigo === 1 && pedidos.length === 5 && c.estado === "concluida" && passouDaEstimativa(c) && existsSync(join(dir, "resultados", c.resultado)) && r.saida.includes("passou do valor reservado"), "custo real acima do reservado: guarda o resultado e para para conferir", r.saida)
  r = await rodar(["situacao", "--provedor", "openai"])
  const estimada = Number(/próxima chamada padrao: estimativa conservadora US\$ ([\d.]+)/.exec(r.saida)?.[1])
  verificar(r.saida.includes("PASSOU DO RESERVADO") && estimada > c.custoReal, "a estimativa seguinte é recalculada com o uso medido (1,5 vez o maior)", r.saida)

  // Teto: com o registro semeado, a próxima chamada não sai.
  const real = readFileSync(join(dir, "registro-openai.json"), "utf8")
  const semear = (chamadas) => writeFileSync(join(dir, "registro-openai.json"), JSON.stringify({ versao: 1, chamadas }))
  comportamento = "sucesso"
  semear(Array.from({ length: 13 }, (_, i) => ({ id: i + 1, foto: 9, variante: "padrao", estado: "concluida", custoEstimado: 0.19, custoReal: 0.01 })))
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("13 chamadas") && pedidos.length === 5, "teto: a 14ª chamada não sai", r.saida)
  semear([{ id: 1, foto: 9, variante: "padrao", estado: "incerta", custoEstimado: 2.9 }])
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("passaria do teto") && pedidos.length === 5, "teto: o pior caso de uma incerta segura a próxima", r.saida)
  writeFileSync(join(dir, "registro-openai.json"), real)

  writeFileSync(join(dir, ".trava"), String(process.pid))
  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("outra execução") && pedidos.length === 5, "trava: duas execuções ao mesmo tempo não chamam em dobro", r.saida)
  rmSync(join(dir, ".trava"))

  r = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"], { ...comOpenAI, POC_IA_BASE_URL: "https://example.com/v1" })
  verificar(r.codigo === 1 && r.saida.includes("não permitido") && pedidos.length === 5, "endereço fora da OpenAI e do próprio computador: recusado", r.saida)

  // ---------------------------------------------------------------- provedor simulado
  r = await rodar(["gerar", "--fotos", "1,2"])
  const sim = JSON.parse(readFileSync(join(dir, "registro-simulado.json"), "utf8")).chamadas
  verificar(r.codigo === 0 && sim.length === 2 && sim.every((x) => x.estado === "concluida") && pedidos.length === 5, "simulado: sem chave, sem rede e sem pedir autorização das fotos", r.saida)
  verificar(sim[1].texto === "generico", "simulado: a foto sem texto definido usa o genérico")
  verificar(TEXTO_GENERICO !== TEXTO_ORIGINAL, "os dois textos existem e são diferentes")

  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(r.codigo === 0 && r.saida.includes("de 13 chamadas") && r.saida.includes("pior caso"), "situação: chamadas, custo real e pior caso", r.saida)
  verificar(r.saida.includes("chave da OpenAI: não encontrada") && r.saida.includes("foto 2 (Peça fictícia em PNG): preparada · envio não autorizado"), "situação: sem a chave, e foto por foto (preparada, autorizada)", r.saida)
  const envTeste = join(dir, "env-de-teste")
  writeFileSync(envTeste, `OUTRA=1\nOPENAI_API_KEY=${CHAVE}\n`)
  chmodSync(envTeste, 0o644)
  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(r.saida.includes("encontrada no .env.local, formato esperado, permissões 644") && !r.saida.includes(CHAVE) && !r.saida.includes(CHAVE.slice(-4)), "situação: a chave encontrada, sem mostrar o valor, e o aviso das permissões", r.saida)
  writeFileSync(envTeste, `OPENAI_API_KEY="${CHAVE} "\n`, { mode: 0o600 })
  chmodSync(envTeste, 0o600)
  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(r.saida.includes("FORMATO INESPERADO") && r.saida.includes("arquivo só seu (600)") && !r.saida.includes(CHAVE.slice(-4)), "situação: uma chave mal colada é apontada, sem mostrar o valor", r.saida)
  rmSync(envTeste)

  // ---------------------------------------------------------------- galeria
  r = await rodar(["galeria", "--provedor", "openai"])
  const pagina = join(dir, "galeria", "index.html")
  verificar(r.codigo === 0 && existsSync(pagina), "galeria: montada", r.saida)
  const { p, fora, bloqueios } = await abrirGaleria()
  const g = await p.evaluate(() => ({
    secoes: document.querySelectorAll("section.foto").length,
    conferir: document.querySelectorAll("section.foto.conferir").length,
    imagens: [...document.images].map((i) => [i.getAttribute("src"), i.naturalWidth]),
    vazios: [...document.querySelectorAll(".visor.vazio .erro")].map((e) => e.textContent),
    injetado: window.__injetado ?? null,
    aviso: !!document.querySelector(".aviso"),
    leitura: document.querySelector(".leitura")?.textContent ?? "",
    atalhos: [...document.querySelectorAll(".atalhos a")].map((a) => a.getAttribute("href")),
    colunas: document.querySelector("section.comparacao .lado-a-lado")?.className ?? "",
    larguras: [...document.querySelectorAll("section.comparacao .visor")].slice(0, 2).map((v) => v.getBoundingClientRect().width / innerWidth),
    vitrine: [...document.querySelectorAll(".vitrine .linha")].map((l) => [...l.querySelectorAll(".quadro")].map((q) => {
      const b = q.getBoundingClientRect(), img = q.querySelector("img")
      return { quadrado: Math.abs(b.width - b.height) < 1, ajuste: img ? getComputedStyle(img).objectFit : null, vazio: q.classList.contains("vazio") }
    })),
  }))
  // 8 imagens: a enviada da foto 2 (conferência), a enviada, a referência e os 2 resultados
  // da foto 1, e 3 na vitrine (as 2 enviadas e o resultado da foto 1).
  verificar(g.secoes === 2 && g.conferir === 1 && g.imagens.length === 8 && g.imagens.every(([, w]) => w > 0), "galeria: enviada, referência e resultados carregam do disco; a foto sem chamada fica para conferência", JSON.stringify(g.imagens))
  verificar(g.colunas.includes("colunas-2") && g.larguras.length === 2 && g.larguras.every((x) => x > 0.4), "galeria: a enviada e o resultado lado a lado, cada um com quase metade da largura", JSON.stringify([g.colunas, g.larguras]))
  verificar(g.leitura.includes("Estética (preliminar)") && g.leitura.includes("Fidelidade (definitiva, eliminatória)") && g.atalhos.join() === "#vitrine,prototipo.html", "galeria: a avaliação estética separada da fidelidade, e os atalhos para a vitrine e o protótipo", JSON.stringify([g.leitura.slice(0, 80), g.atalhos]))
  const [hoje, editadas] = g.vitrine
  verificar(g.vitrine.length === 2 && [...hoje, ...editadas].every((q) => q.quadrado) && hoje.every((q) => q.ajuste === "cover") && editadas[0].ajuste === "cover" && editadas[1].vazio, "vitrine: o cartão da loja (quadrado, recortado ao centro), com as fotos atuais e as editadas", JSON.stringify(g.vitrine))
  verificar(g.vazios.length === 3 && g.vazios.some((t) => t.includes("<img")) && g.injetado === null, "galeria: as falhas aparecem como texto, sem HTML do provedor", JSON.stringify(g.vazios))
  verificar(fora.length === 0 && bloqueios.length === 0 && !g.aviso, "galeria: nenhum pedido para fora e nenhum bloqueio", JSON.stringify([fora, bloqueios]))
  await p.click("section.foto >> nth=0 >> text=100%")
  const escala = await p.evaluate(() => document.querySelector("section.foto img").style.transform)
  verificar(/scale\(1\)/.test(escala), "galeria: o botão 100% mostra o pixel real", escala)

  // ---------------------------------------------------------------- protótipo
  const pr = await abrirGaleria("prototipo.html", "?rapido")
  const q = pr.p
  await q.click("button.editar-ia")
  const escolha = await q.evaluate(() => ({
    modos: [...document.querySelectorAll('input[name="modo"]')].map((i) => i.value),
    paletas: [...document.querySelectorAll('input[name="paleta"]')].map((i) => i.value),
    marcados: [document.querySelector('input[name="modo"]:checked')?.value, document.querySelector('input[name="paleta"]:checked')?.value],
    dialogo: !!document.querySelector('[role="dialog"][aria-modal="true"]'),
  }))
  await q.click('label.cartao-modo:has(input[value="melhorar"])')
  const semPaleta = await q.locator('input[name="paleta"]').count()
  verificar(escolha.dialogo && escolha.modos.join() === "melhorar,estudio,decorativo" && escolha.paletas.join() === "offwhite,branco,rosa,lavanda" && escolha.marcados.join() === "estudio,offwhite" && semPaleta === 0,
    "protótipo: três modos e quatro paletas, com Estúdio e off-white marcados; o Melhorar não pede fundo", JSON.stringify([escolha, semPaleta]))
  await q.click('label.cartao-modo:has(input[value="estudio"])')
  await q.click("button.gerar")
  await q.waitForSelector(".comparar")
  const antes = await q.locator("button.usar").isDisabled()
  await q.check(".marca input")
  await q.click("button.usar")
  const depois = await q.evaluate(() => ({ miniaturas: document.querySelectorAll(".miniatura").length, selo: document.querySelector(".selo-ia")?.textContent ?? "", aviso: document.getElementById("aviso-rapido").textContent, aberto: !document.getElementById("dialogo").hidden }))
  verificar(antes && depois.miniaturas === 2 && depois.selo.includes("ainda não salva") && depois.aviso.includes("quando você salvar") && !depois.aberto,
    "protótipo: gerar, comparar e usar só depois de conferir; a imagem entra no formulário, marcada, sem salvar", JSON.stringify(depois))
  await q.selectOption("#simular", "recusa")
  await q.click("button.editar-ia")
  await q.click("button.gerar")
  await q.waitForSelector(".falha")
  const falha = await q.evaluate(() => ({ texto: document.querySelector(".falha")?.textContent ?? "", cota: document.querySelector(".cota")?.textContent ?? "" }))
  await q.keyboard.press("Escape")
  await q.selectOption("#simular", "desligada")
  const desligada = await q.locator("button.editar-ia").isDisabled()
  verificar(falha.texto.includes("recusou") && falha.cota.includes("6 de 40") && desligada, "protótipo: a falha e o consumo da cota aparecem; desligada, a ferramenta não age", JSON.stringify([falha, desligada]))
  verificar(pr.fora.length === 0 && pr.bloqueios.length === 0, "protótipo: abre do disco, sem pedidos para fora, bloqueios ou erros", JSON.stringify([pr.fora, pr.bloqueios]))
  await q.close()

  r = await rodar(["galeria"])
  await p.goto(pathToFileURL(pagina).href)
  const s = await p.evaluate(() => ({
    aviso: document.querySelector(".aviso")?.textContent ?? "",
    vitrine: document.querySelector("#vitrine h2")?.textContent ?? "",
    colunas: [...document.querySelectorAll("section.comparacao .lado-a-lado")].map((e) => e.className.replace("lado-a-lado ", "")),
  }))
  verificar(s.aviso.includes("SIMULADO") && s.vitrine === "Vitrine simulada", "galeria simulada: aviso e a vitrine", JSON.stringify(s))
  verificar(s.colunas.join() === "colunas-3,colunas-2", "galeria: com a referência do ChatGPT, três quadros na mesma linha", JSON.stringify(s.colunas))
} finally {
  await navegador.close()
  servidor.close()
  rmSync(dir, { recursive: true, force: true })
}

const total = ok + falhas.length
console.log(`\n${ok}/${total} verificações`)
if (falhas.length) process.exit(1)
