#!/usr/bin/env node
// Teste ponta a ponta da prova de conceito da edição generativa (scripts/poc-imagens-ia.mjs),
// sem rede e sem chamadas reais: fotos fictícias geradas aqui (com EXIF, texto no PNG e
// nomes de pessoa nos arquivos), um servidor falso da OpenAI em 127.0.0.1 e uma pasta
// temporária no lugar de poc/imagens-ia/local. Confere:
// - o preparo (orientação, tamanho, metadados) e o pedido enviado (só as chaves previstas,
//   store false, sem nome de arquivo nem rótulo);
// - o teto (pior caso das incertas, 13 chamadas, US$ 3, a primeira chamada de cada variante
//   e formato sozinha, a parada quando o custo real passa do reservado) e as recusas (foto
//   sem autorização, repetição, trava, endereço);
// - o plano da avaliação complementar (só os itens dele, cada um uma vez, os presets, a
//   saída em WebP 90, o manifesto C2PA) e a conferência da procedência (o manifesto some no
//   preparo do formulário; a transparência real, pelos pixels);
// - a conferência da chave sem mostrá-la e o provedor simulado;
// - a galeria (a conferência antes do envio, o mapa das gerações, as versões em abas, todas
//   juntas, a vitrine com estilos escolhidos, os custos; abre do disco, sem pedidos para
//   fora, sem HTML vindo do provedor);
// - o protótipo da edição no painel (os estilos e fundos, a tira de versões, descartar e
//   desfazer, adicionar depois de conferir, a confirmação ao fechar, a falha, a cota e a
//   ferramenta desligada), sem IA.
// O .env.local de verdade nunca é lido: o script usa um arquivo de teste (POC_IA_ENV_ARQUIVO).
import { spawn } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { crc32 } from "node:zlib"
import { CHAVES_DO_PEDIDO, TEXTO_GENERICO, TEXTO_ORIGINAL, custoContabilizado, custoDoUso, metadadosNaImagem, montarInstrucao, passouDaEstimativa, procedenciaNaImagem } from "../../poc/imagens-ia/nucleo.mjs"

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
  const webp = await new Promise((r) => desenhar(1024, 1024).toBlob(r, "image/webp", 0.9))
  return { jpeg: await b64(jpeg), png: await b64(png), webp: await b64(webp) }
})

// O resultado falso em WebP leva um manifesto C2PA, como o da OpenAI: o formato estendido
// (VP8X) e um bloco C2PA depois da imagem.
function webpComC2PA(simples, lado) {
  const bloco = (id, conteudo) => {
    const cab = Buffer.alloc(8)
    cab.write(id, 0, "latin1")
    cab.writeUInt32LE(conteudo.length, 4)
    return Buffer.concat([cab, conteudo, conteudo.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)])
  }
  const vp8x = Buffer.alloc(10)
  vp8x.writeUIntLE(lado - 1, 4, 3)
  vp8x.writeUIntLE(lado - 1, 7, 3)
  // O canvas do Chrome já grava o formato estendido; senão, ele ganha o VP8X.
  const estendido = simples.toString("latin1", 12, 16) === "VP8X"
  const corpo = Buffer.concat([Buffer.from("WEBP", "latin1"), estendido ? Buffer.alloc(0) : bloco("VP8X", vp8x), simples.subarray(12), bloco("C2PA", Buffer.from("jumbc2pa manifesto de teste da OpenAI", "latin1"))])
  const riff = Buffer.alloc(8)
  riff.write("RIFF", 0, "latin1")
  riff.writeUInt32LE(corpo.length, 4)
  return Buffer.concat([riff, corpo])
}
const webpFalso = webpComC2PA(Buffer.from(geradas.webp, "base64"), 1024)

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
    { n: 1, rotulo: "Caneta Angel fictícia, com EXIF", arquivo: foto1, texto: "original", envioAutorizado: true, referencia },
    { n: 2, rotulo: "Caneta Avião fictícia, em PNG", arquivo: foto2, envioAutorizado: false },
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
  else if (comportamento === "webp") json(200, { created: 1, data: [{ b64_json: webpFalso.toString("base64") }], usage: USO, size: "1024x1024", quality: "high", output_format: "webp" })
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
    verificar(c.frase.includes("da foto 2 (Caneta Avião fictícia, em PNG)") && !c.frase.includes("Caneta Angel fictícia") && c.selos[0] === "envio autorizado" && c.selos[1].includes("aguardando"), "conferência: a frase de autorização traz só as fotos que faltam", JSON.stringify([c.frase, c.selos]))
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
  verificar(!/Maria|fictícia|originais|fotos\.json/.test(p1?.bruto ?? "x"), "pedido: sem nome de arquivo, rótulo ou caminho")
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

  // ---------------------------------------------------------------- plano da avaliação complementar
  const n0 = pedidos.length
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "1,4"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("em WEBP vai sozinha") && pedidos.length === n0, "plano: a primeira chamada em WebP vai sozinha", r.saida)
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "2"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("a foto 3 não está na lista") && pedidos.length === n0, "plano: item com foto fora da lista é recusado", r.saida)
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "3"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("não foi autorizado") && pedidos.length === n0, "plano: a foto sem autorização continua recusada", r.saida)
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "8"], comOpenAI)
  const r2 = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--fotos", "1"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("fora do plano") && r2.codigo === 1 && r2.saida.includes("--itens") && pedidos.length === n0, "plano: só os itens do plano, e só por --itens", r.saida + r2.saida)
  comportamento = "webp"
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "1"], comOpenAI)
  const pw = pedidos.at(-1)
  c = ultima()
  verificar(r.codigo === 0 && pedidos.length === n0 + 1 && pw.corpo.output_format === "webp" && pw.corpo.output_compression === 90 && Object.keys(pw.corpo).every((k) => CHAVES_DO_PEDIDO.includes(k)),
    "plano: o item 1 sai em WebP 90, com só as chaves previstas", JSON.stringify(Object.keys(pw?.corpo ?? {})))
  verificar(pw.corpo.prompt === montarInstrucao("aprimorar", null) && Buffer.from(String(pw.corpo.images?.[0]?.image_url).replace(/^data:image\/webp;base64,/, ""), "base64").equals(entrada1),
    "plano: o texto é o preset do modo, e a foto é a original preparada (nunca um resultado)")
  verificar(c.plano === "complementar" && c.item === 1 && c.modo === "aprimorar" && c.paleta === null && c.formato === "webp" && c.resultado.endsWith("-aprimorar-" + c.id + ".webp") && c.arquivo?.procedencia?.c2pa === true && c.arquivo.procedencia.openai && r.saida.includes("C2PA presente"),
    "plano: o registro guarda o modo, a paleta, o formato e o manifesto C2PA do resultado", JSON.stringify(c))
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "1"], comOpenAI)
  const r3 = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "1", "--nova"], comOpenAI)
  verificar(r.codigo === 1 && r.saida.includes("cada item do plano vai uma vez") && r3.codigo === 1 && r3.saida.includes("--nova não vale") && pedidos.length === n0 + 1, "plano: cada item vai uma vez, sem --nova", r.saida + r3.saida)
  r = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "4,6"], comOpenAI)
  verificar(r.codigo === 0 && pedidos.length === n0 + 3 && pedidos.at(-2).corpo.prompt === montarInstrucao("estudio", "rosa") && pedidos.at(-1).corpo.prompt === montarInstrucao("decorativo", "offwhite"),
    "plano: depois da primeira medida, os itens seguintes vão em sequência, cada um com o seu preset", r.saida)
  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(/item 1: foto 1 \(Caneta Angel\), Aprimorar original: #\d+ concluida/.test(r.saida) && r.saida.includes("item 2: foto 3 (Letra Nome), Aprimorar original: pendente"), "situação: o andamento do plano, item por item", r.saida)
  r = await rodar(["procedencia", "--provedor", "openai"])
  const arqProc = join(dir, "procedencia-openai.json")
  const proc = existsSync(arqProc) ? JSON.parse(readFileSync(arqProc, "utf8")).resultados : {}
  const doWebp = Object.values(proc).filter((x) => x.tipo === "image/webp")
  verificar(r.codigo === 0 && doWebp.length === 3 && doWebp.every((x) => x.procedencia.c2pa && !x.depoisDoPreparo.procedencia.c2pa && x.depoisDoPreparo.tipo === "image/webp"),
    "procedência: o manifesto C2PA está no resultado e some no preparo do formulário (que regrava a imagem)", r.saida)
  const transp = JSON.parse(readFileSync(arqProc, "utf8")).transparencia ?? {}
  verificar(Object.keys(transp).includes("enviada-foto-1.webp") && Object.values(transp).every((v) => v === false),
    "procedência: a transparência real, pelos pixels (as fotos de teste são opacas, mesmo com o canal alfa do WebP)", JSON.stringify(transp))
  verificar(procedenciaNaImagem(webpFalso).c2pa, "procedência: o resultado falso tem mesmo o manifesto")
  comportamento = "sucesso"

  // ---------------------------------------------------------------- provedor simulado
  const n1 = pedidos.length
  r = await rodar(["gerar", "--fotos", "1,2"])
  const sim = JSON.parse(readFileSync(join(dir, "registro-simulado.json"), "utf8")).chamadas
  verificar(r.codigo === 0 && sim.length === 2 && sim.every((x) => x.estado === "concluida") && pedidos.length === n1, "simulado: sem chave, sem rede e sem pedir autorização das fotos", r.saida)
  verificar(sim[1].texto === "generico", "simulado: a foto sem texto definido usa o genérico")
  verificar(TEXTO_GENERICO !== TEXTO_ORIGINAL, "os dois textos existem e são diferentes")

  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(r.codigo === 0 && r.saida.includes("de 13 chamadas") && r.saida.includes("pior caso"), "situação: chamadas, custo real e pior caso", r.saida)
  verificar(r.saida.includes("chave da OpenAI: não encontrada") && r.saida.includes("foto 2 (Caneta Avião fictícia, em PNG): preparada · envio não autorizado"), "situação: sem a chave, e foto por foto (preparada, autorizada)", r.saida)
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

  // As gerações encerradas (2026-12-28): a OpenAI de verdade é recusada antes de ler a chave.
  // Sem chave e sem o endereço do servidor falso: mesmo com a trava quebrada, nada sairia.
  const antesDoEncerramento = pedidos.length
  const encerrada1 = await rodar(["gerar", "--provedor", "openai", "--fotos", "1", "--nova"])
  const encerrada2 = await rodar(["gerar", "--provedor", "openai", "--plano", "complementar", "--itens", "1"])
  r = await rodar(["situacao", "--provedor", "openai"])
  verificar(encerrada1.codigo === 1 && encerrada1.saida.includes("encerradas em 2026-12-28") && encerrada2.codigo === 1 && encerrada2.saida.includes("encerradas em 2026-12-28") &&
    !encerrada1.saida.includes("falta a chave") && pedidos.length === antesDoEncerramento && r.saida.includes("gerações encerradas em 2026-12-28"),
    "gerações encerradas: a OpenAI de verdade é recusada antes da chave, com e sem o plano, e a situação avisa", encerrada1.saida + encerrada2.saida)

  // ---------------------------------------------------------------- galeria
  r = await rodar(["galeria", "--provedor", "openai"])
  const pagina = join(dir, "galeria", "index.html")
  verificar(r.codigo === 0 && existsSync(pagina) && existsSync(join(dir, "galeria", "fontes.css")), "galeria: montada (com a folha das fontes, vazia se não houver o build)", r.saida)
  const { p, fora, bloqueios } = await abrirGaleria()
  const g = await p.evaluate(() => ({
    comparacoes: document.querySelectorAll("section.foto.comparacao").length,
    conferir: document.querySelectorAll("section.foto.conferir").length,
    quebradas: [...document.images].filter((i) => !i.hidden && !i.naturalWidth).map((i) => i.getAttribute("src")),
    mapa: [...document.querySelectorAll("#mapa .titulo-coluna")].map((e) => [e.querySelector("span:not(.bolinha)").textContent, e.classList.contains("nao-testada")]),
    celulas: document.querySelectorAll("#mapa .celula:not(.vazia)").length,
    cobertura: document.querySelector("#mapa .cobertura")?.textContent ?? "",
    encerradas: document.querySelector(".encerradas")?.textContent ?? "",
    abas: [...document.querySelectorAll("#produto-1 .aba")].map((a) => [a.textContent, a.classList.contains("falhou"), a.getAttribute("aria-selected")]),
    direita: document.querySelector("#produto-1 .colunas-2 figure:nth-child(2) img")?.getAttribute("src") ?? "",
    legenda: document.querySelector("#produto-1 .colunas-2 figure:nth-child(2) .legenda")?.textContent ?? "",
    instrucao: document.querySelector("#produto-1 .instrucao p")?.textContent ?? "",
    larguras: [...document.querySelectorAll("#produto-1 .colunas-2 .visor")].map((v) => v.getBoundingClientRect().width / innerWidth),
    xadrez: document.querySelectorAll(".visor.xadrez").length,
    leitura: document.querySelector(".leitura")?.textContent ?? "",
    atalhos: [...document.querySelectorAll(".atalhos a")].map((a) => a.getAttribute("href")),
    aviso: !!document.querySelector(".aviso"),
  }))
  verificar(g.comparacoes === 1 && g.conferir === 1 && g.quebradas.length === 0, "galeria: a foto com chamadas em comparação, a sem chamada em conferência, e todas as imagens carregam do disco", JSON.stringify(g.quebradas))
  const testadas = g.mapa.filter(([, nao]) => !nao).map(([nome]) => nome)
  verificar(g.mapa.length === 9 && testadas.join() === "Aprimorar original,Fotografia de estúdio · Off-white quente,Fotografia de estúdio · Rosa suave,Cenário decorativo · Off-white quente" && g.celulas === 4 &&
    g.cobertura.includes("4 de 9 combinações") && g.cobertura.includes("Cenário decorativo · Lavanda") && g.cobertura.includes("não está validada individualmente"),
    "galeria: o mapa mostra as nove combinações e separa as geradas das não testadas", JSON.stringify([g.mapa, g.cobertura]))
  verificar(g.encerradas.includes("Gerações encerradas em 28/12/2026") && g.leitura.includes("pigmentação") && g.leitura.includes("sem reconstruir a peça"),
    "galeria: o encerramento das gerações e os critérios da Ana para o cenário estendido e a transparência", g.encerradas)
  verificar(g.abas.length === 9 && g.abas.filter(([, falhou]) => falhou).length === 3 && g.abas.at(-1)[0] === "Referência (ChatGPT)" && g.abas[7][2] === "true" && g.direita.includes("-decorativo-offwhite-"),
    "galeria: uma aba por versão (as falhas marcadas, a referência no fim), aberta na mais recente", JSON.stringify(g.abas))
  verificar(g.legenda.includes("Avaliação complementar") && g.legenda.includes("WebP") && g.legenda.includes("C2PA ✓") && g.instrucao.includes("Componha um cenário"),
    "galeria: a versão mostra a rodada, o custo, o formato, o manifesto e a instrução enviada", g.legenda)
  verificar(g.larguras.length === 2 && g.larguras.every((x) => x > 0.4) && g.xadrez === 0, "galeria: a enviada e a versão lado a lado, grandes, sobre a superfície neutra (nenhuma tem transparência real)", JSON.stringify([g.larguras, g.xadrez]))
  verificar(g.leitura.includes("Estética (preliminar)") && g.leitura.includes("Fidelidade (definitiva, eliminatória)") && g.leitura.includes("Layout da ferramenta") && g.atalhos.join() === "#mapa,#vitrine,#chamadas,prototipo.html",
    "galeria: os três critérios separados e os atalhos", JSON.stringify(g.atalhos))
  await p.click('#produto-1 .aba:has-text("(falhou)") >> nth=2')
  const falhou = await p.evaluate(() => ({ erro: document.querySelector("#produto-1 .visor.vazio .erro")?.textContent ?? "", injetado: window.__injetado ?? null }))
  verificar(falhou.erro.includes("<img") && falhou.injetado === null, "galeria: a falha aparece como texto, sem HTML do provedor", JSON.stringify(falhou))
  await p.click('#produto-1 .aba:has-text("Aprimorar original")')
  await p.click("#produto-1 >> text=100%")
  const zoom = await p.evaluate(() => ({ src: document.querySelector("#produto-1 .colunas-2 figure:nth-child(2) img").getAttribute("src"), escalas: [...document.querySelectorAll("#produto-1 .colunas-2 img")].map((i) => i.style.transform) }))
  verificar(zoom.src.includes("-aprimorar-") && zoom.escalas.every((t) => /scale\(1\)/.test(t)), "galeria: trocar de aba troca a versão, e o 100% vale para os dois quadros", JSON.stringify(zoom))
  await p.click('#produto-1 .modo-de-ver button:has-text("Todas")')
  const todasAs = await p.evaluate(() => ({ cartoes: document.querySelectorAll("#produto-1 .todas figure").length, classe: document.querySelector("#produto-1 .todas")?.className ?? "", abasOcultas: document.querySelector("#produto-1 .abas").hidden }))
  verificar(todasAs.cartoes === 7 && todasAs.classe.includes("colunas-3") && todasAs.abasOcultas, "galeria: \"Todas\" mostra a enviada e cada versão com imagem, juntas", JSON.stringify(todasAs))
  await p.selectOption('select[name="vitrine-2"]', "estudio:rosa")
  const vit = await p.evaluate(() => [...document.querySelectorAll(".vitrine .linha")].map((l) => ({
    opcoes: l.querySelectorAll("option").length,
    quadros: [...l.querySelectorAll(".quadro")].map((q) => {
      const b = q.getBoundingClientRect(), img = q.querySelector("img")
      return { quadrado: Math.abs(b.width - b.height) < 1, ajuste: img ? getComputedStyle(img).objectFit : null, vazio: q.classList.contains("vazio"), src: img?.getAttribute("src") ?? null }
    }),
  })))
  verificar(vit.length === 2 && vit.every((l) => l.opcoes === 5) && vit[0].quadros.every((q) => q.quadrado && q.ajuste === "cover" && q.src.startsWith("enviada-")) && vit[1].quadros[0].src.includes("-estudio-rosa-") && vit[1].quadros[1].vazio,
    "vitrine: o cartão da loja (quadrado, recortado ao centro), com o estilo de cada linha escolhido na hora", JSON.stringify(vit))
  const tab = await p.evaluate(() => ({
    linhas: [...document.querySelectorAll("#chamadas tbody tr")].map((t) => [...t.children].map((c) => c.textContent)),
    somas: [...document.querySelectorAll("#chamadas tfoot tr")].map((t) => t.textContent),
  }))
  const webps = tab.linhas.filter((l) => l[8].startsWith("WebP"))
  verificar(tab.linhas.length === 8 && webps.length === 3 && webps.every((l) => l[9].startsWith("sim") && l[9].includes("OpenAI") && l[10] === "C2PA perdido") && tab.somas.at(-1).includes("8 de 13"),
    "custos e tempos: uma linha por chamada, com o arquivo, o manifesto e o que acontece com ele no preparo do formulário", JSON.stringify(tab))
  verificar(fora.length === 0 && bloqueios.length === 0 && !g.aviso, "galeria: nenhum pedido para fora e nenhum bloqueio", JSON.stringify([fora, bloqueios]))

  // ---------------------------------------------------------------- protótipo
  const pr = await abrirGaleria("prototipo.html", "?rapido")
  const q = pr.p
  const form = await q.evaluate(() => {
    const m = document.querySelector(".miniatura").getBoundingClientRect()
    return { miniaturas: document.querySelectorAll(".miniatura").length, quadrada: Math.abs(m.width - m.height) < 1, botoes: document.querySelectorAll(".miniatura .editar-ia").length }
  })
  verificar(form.miniaturas === 1 && form.quadrada && form.botoes === 1, "protótipo: a miniatura quadrada (o recorte da loja), com o botão da IA", JSON.stringify(form))
  await q.click("button.editar-ia")
  const ab = await q.evaluate(() => ({
    dialogo: !!document.querySelector('[role="dialog"][aria-modal="true"]'),
    modos: [...document.querySelectorAll('[role="radio"][data-modo]')].map((b) => b.dataset.modo + (b.getAttribute("aria-checked") === "true" ? "*" : "")),
    nomes: [...document.querySelectorAll(".nome-modo")].map((e) => e.textContent),
    paletas: [...document.querySelectorAll('[role="radio"][data-paleta]')].map((b) => b.dataset.paleta + (b.getAttribute("aria-checked") === "true" ? "*" : "")),
    exemplos: [...document.querySelectorAll(".exemplo-modo img")].map((i) => i.getAttribute("src")),
    radioNativo: document.querySelectorAll('.editor input[type="radio"]').length,
    foco: document.activeElement?.dataset?.modo ?? null,
    cota: document.querySelector(".cota")?.textContent ?? "",
  }))
  verificar(ab.dialogo && ab.modos.join() === "aprimorar,estudio*,decorativo" && ab.nomes.join() === "Aprimorar original,Fotografia de estúdio,Cenário decorativo" && ab.paletas.join() === "offwhite*,branco,rosa,lavanda" && ab.radioNativo === 0 && ab.foco === "estudio",
    "protótipo: três estilos em cartões (sem o rádio nativo) e quatro fundos, com estúdio e off-white marcados e o foco no estilo", JSON.stringify(ab))
  verificar(ab.exemplos.length === 3 && ab.exemplos.every((s) => s.startsWith("openai-")) && ab.cota.includes("36 de 40"), "protótipo: os exemplos dos estilos são resultados reais, e a cota aparece", JSON.stringify(ab))
  await q.click('[data-modo="aprimorar"]')
  const semFundo = await q.evaluate(() => document.querySelector(".bloco.paletas").hidden)
  await q.keyboard.press("ArrowRight")
  const pelaSeta = await q.evaluate(() => document.querySelector('[role="radio"][data-modo][aria-checked="true"]').dataset.modo)
  verificar(semFundo && pelaSeta === "estudio", "protótipo: o fundo só aparece onde se aplica, e as setas trocam o estilo", JSON.stringify([semFundo, pelaSeta]))
  await q.click("button.gerar")
  await q.waitForSelector('.versao[data-versao="v1"]')
  const v1 = await q.evaluate(() => ({ src: document.querySelector(".quadro-ed:nth-child(2) img").getAttribute("src"), adicionar: document.querySelector("button.adicionar-versao").disabled, cota: document.querySelector(".cota").textContent, gerar: document.querySelector("button.gerar").textContent }))
  await q.check("input.conferi")
  const liberado = !(await q.locator("button.adicionar-versao").isDisabled())
  verificar(v1.src.includes("-padrao-") && v1.adicionar && liberado && v1.cota.includes("35 de 40") && v1.gerar.includes("Gerar outra versão"),
    "protótipo: a versão gerada aparece ao lado da original e na tira; só se adiciona depois de conferir; a cota desce", JSON.stringify(v1))
  await q.click('[data-paleta="rosa"]')
  await q.click("button.gerar")
  await q.waitForSelector('.versao[data-versao="v2"]')
  const v2 = await q.evaluate(() => ({ sel: document.querySelector('.versao[aria-selected="true"]')?.dataset.versao, src: document.querySelector(".quadro-ed:nth-child(2) img").getAttribute("src") }))
  await q.click('.versao[data-versao="v1"]')
  const volta = await q.evaluate(() => document.querySelector(".quadro-ed:nth-child(2) img").getAttribute("src"))
  verificar(v2.sel === "v2" && v2.src.includes("-estudio-rosa-") && volta.includes("-padrao-"), "protótipo: as versões da sessão ficam na tira, e escolher uma a compara com a original", JSON.stringify([v2, volta]))
  await q.click('.versao[data-versao="v2"]')
  await q.click("button.descartar")
  const descartada = await q.evaluate(() => ({ n: document.querySelectorAll(".versao[data-versao]").length, aviso: document.getElementById("aviso-rapido").textContent }))
  await q.click("#aviso-rapido button.desfazer")
  const desfeita = await q.evaluate(() => document.querySelectorAll(".versao[data-versao]").length)
  verificar(descartada.n === 1 && descartada.aviso.includes("descartada") && desfeita === 2, "protótipo: descartar tira a versão da tira, com \"Desfazer\"", JSON.stringify([descartada, desfeita]))
  await q.click('.versao[data-versao="v1"]')
  await q.click("button.adicionar-versao")
  const add = await q.evaluate(() => ({
    miniaturas: document.querySelectorAll(".miniatura").length, gerada: document.querySelectorAll(".miniatura.gerada .selo-ia").length,
    botaoNaGerada: document.querySelectorAll(".miniatura.gerada .editar-ia").length, ok: document.querySelectorAll('.versao[data-versao="v1"] .mini-ok').length,
    aviso: document.getElementById("aviso-rapido").textContent, nota: document.querySelector(".nota-form")?.textContent ?? "",
  }))
  verificar(add.miniaturas === 2 && add.gerada === 1 && add.botaoNaGerada === 0 && add.ok === 1 && add.aviso.includes("quando você salvar") && add.nota.includes("ainda não salva"),
    "protótipo: adicionar põe a versão no formulário, marcada e sem o botão da IA (a edição parte sempre da original)", JSON.stringify(add))
  await q.keyboard.press("Escape")
  const conf = await q.evaluate(() => document.querySelector(".confirmacao h3")?.textContent ?? "")
  await q.click("button.confirmar-nao")
  const aindaAberto = await q.evaluate(() => !document.getElementById("dialogo").hidden)
  await q.keyboard.press("Escape")
  await q.click("button.confirmar-sim")
  const fechado = await q.evaluate(() => ({ fechado: document.getElementById("dialogo").hidden, miniaturas: document.querySelectorAll(".miniatura").length }))
  verificar(conf === "Descartar a versão não adicionada?" && aindaAberto && fechado.fechado && fechado.miniaturas === 2, "protótipo: fechar com versão não adicionada pede confirmação; a adicionada fica no formulário", JSON.stringify([conf, fechado]))
  await q.selectOption("#simular", "recusa")
  await q.click(".miniatura:not(.gerada) button.editar-ia")
  await q.click("button.gerar")
  await q.waitForSelector(".falha:not([hidden])")
  const rec = await q.evaluate(() => ({ falha: document.querySelector(".falha").textContent, gerar: document.querySelector("button.gerar").textContent, versoes: document.querySelectorAll(".versao[data-versao]").length, cota: document.querySelector(".cota").textContent }))
  verificar(rec.falha.includes("recusou") && rec.falha.includes("conta na cota") && rec.gerar.includes("Tentar de novo") && rec.versoes === 0 && rec.cota.includes("33 de 40"), "protótipo: a recusa aparece, conta na cota e permite tentar de novo", JSON.stringify(rec))
  await q.keyboard.press("Escape")
  await q.selectOption("#simular", "cota")
  await q.click(".miniatura:not(.gerada) button.editar-ia")
  const esgotada = await q.evaluate(() => ({ gerar: document.querySelector("button.gerar").disabled, nota: document.querySelector(".nota-gerar").textContent, cota: document.querySelector(".cota").textContent }))
  verificar(esgotada.gerar && esgotada.nota.includes("acabou") && esgotada.cota.includes("esgotada"), "protótipo: com a cota esgotada, gerar fica desabilitado e explicado", JSON.stringify(esgotada))
  await q.keyboard.press("Escape")
  await q.selectOption("#simular", "custo")
  await q.click(".miniatura:not(.gerada) button.editar-ia")
  const semCusto = await q.evaluate(() => ({ gerar: document.querySelector("button.gerar").disabled, nota: document.querySelector(".nota-gerar").textContent, cota: document.querySelector(".cota").textContent, titulo: document.querySelector(".cota").title }))
  verificar(semCusto.gerar && semCusto.nota.includes("limite de custo foi atingido antes das 40 gerações") && semCusto.cota.includes("esgotada") && semCusto.titulo.includes("31 de 40"),
    "protótipo: o limite de custo atingido antes do número de gerações esgota a cota e diz o motivo", JSON.stringify(semCusto))
  await q.keyboard.press("Escape")
  await q.selectOption("#simular", "desligada")
  const desligada = await q.locator("button.editar-ia").count()
  await q.selectOption("#simular", "sucesso")
  await q.selectOption("#produto", "2")
  await q.click("button.editar-ia")
  await q.click("button.gerar")
  await q.waitForSelector('.versao[data-versao="v1"]')
  const semExemplo = await q.evaluate(() => ({ vazio: document.querySelector(".estado-vazio")?.textContent ?? "", conferi: document.querySelector("input.conferi").disabled }))
  verificar(desligada === 0 && semExemplo.vazio.includes("Sem exemplo real") && semExemplo.conferi, "protótipo: desligada, a IA não aparece; numa combinação sem resultado real, o quadro avisa", JSON.stringify([desligada, semExemplo]))

  // As instruções adicionais (docs/PROPOSTA-FERRAMENTAS-IA.md, seção 5.8).
  await q.keyboard.press("Escape") // a versão sem imagem real não pede confirmação: não há nada a perder
  await q.selectOption("#produto", "1")
  await q.click(".miniatura:not(.gerada) button.editar-ia")
  const ins0 = await q.evaluate(() => ({
    expandido: document.querySelector("button.abrir-instrucoes").getAttribute("aria-expanded"),
    corpo: document.querySelector(".corpo-instrucoes").hidden,
    selo: document.querySelector(".selo-instrucoes").textContent,
  }))
  await q.click("button.abrir-instrucoes")
  const ins1 = await q.evaluate(() => ({
    expandido: document.querySelector("button.abrir-instrucoes").getAttribute("aria-expanded"),
    foco: document.activeElement?.classList.contains("campo-instrucoes"),
    ajuda: document.querySelector(".ajuda-instrucoes").textContent,
    exemplo: document.querySelector("textarea.campo-instrucoes").placeholder,
    contador: document.querySelector(".contador-instrucoes").textContent,
  }))
  verificar(ins0.expandido === "false" && ins0.corpo && ins0.selo === "opcional" && ins1.expandido === "true" && ins1.foco && ins1.ajuda.includes("fundo é liso") && ins1.exemplo.startsWith("Ex.:") && ins1.contador === "0/500",
    "protótipo: as instruções adicionais começam recolhidas e, abertas, dizem o que vale no estilo escolhido", JSON.stringify([ins0, ins1]))
  await q.fill("textarea.campo-instrucoes", "Coloque flores secas ao fundo e mude a cor da caneta para azul.")
  const noEstudio = await q.evaluate(() => {
    const g = document.querySelector("button.gerar").getBoundingClientRect(), l = document.querySelector(".lateral").getBoundingClientRect()
    return { avisos: [...document.querySelectorAll(".aviso-instrucoes")].map((a) => a.dataset.aviso), gerarVisivel: g.top >= l.top && g.bottom <= l.bottom + 1 }
  })
  await q.click("button.trocar-estilo")
  const depoisDaTroca = await q.evaluate(() => ({
    modo: document.querySelector('[role="radio"][data-modo][aria-checked="true"]').dataset.modo,
    avisos: [...document.querySelectorAll(".aviso-instrucoes")].map((a) => a.dataset.aviso),
    texto: document.querySelector("textarea.campo-instrucoes").value,
    selo: document.querySelector(".selo-instrucoes").textContent,
  }))
  verificar(noEstudio.avisos.join() === "elementos,peca" && depoisDaTroca.modo === "decorativo" && depoisDaTroca.avisos.join() === "peca" && depoisDaTroca.texto.includes("flores secas") && depoisDaTroca.selo === "revisar",
    "protótipo: os avisos mostram o conflito com o estilo (com a troca em um clique) e o pedido de mudar a peça, sem apagar o texto", JSON.stringify([noEstudio, depoisDaTroca]))
  verificar(noEstudio.gerarVisivel, "protótipo: com o campo aberto e dois avisos, o botão Gerar continua visível na lateral", JSON.stringify(noEstudio))
  await q.fill("textarea.campo-instrucoes", "  Tema de Natal,\n\ncom ramos de pinheiro\u200b desfocados ao fundo.  ")
  const normalizado = "Tema de Natal, com ramos de pinheiro desfocados ao fundo."
  const antes = await q.evaluate(() => ({
    contador: document.querySelector(".contador-instrucoes").textContent, avisos: document.querySelectorAll(".aviso-instrucoes").length,
    selo: document.querySelector(".selo-instrucoes").textContent, nota: document.querySelector(".nota-gerar").textContent,
  }))
  await q.click("button.gerar")
  await q.waitForSelector('.versao[data-versao="v1"]')
  const comTexto = await q.evaluate(() => ({
    chip: !!document.querySelector(".chip-instrucoes"), rotulo: document.querySelector('.versao[data-versao="v1"]').getAttribute("aria-label"),
    campo: document.querySelector("textarea.campo-instrucoes").value, cartao: document.querySelector(".cartao-instrucoes").hidden,
  }))
  verificar(antes.contador === `${[...normalizado].length}/500` && antes.avisos === 0 && antes.selo === "em uso" && antes.nota.includes("Com as instruções adicionais") &&
    comTexto.chip && comTexto.rotulo.includes("com instruções") && comTexto.campo.includes("Tema de Natal") && comTexto.cartao,
    "protótipo: o texto é normalizado (espaços, quebras e invisíveis), vai com a geração e fica no campo para a próxima", JSON.stringify([antes, comTexto]))
  await q.click("button.chip-instrucoes")
  const cartao = await q.evaluate(() => ({ visivel: !document.querySelector(".cartao-instrucoes").hidden, texto: document.querySelector(".texto-instrucoes")?.textContent ?? "", aviso: document.querySelector(".cartao-instrucoes").textContent }))
  await q.click("button.limpar-instrucoes")
  const limpo = await q.evaluate(() => ({ campo: document.querySelector("textarea.campo-instrucoes").value, selo: document.querySelector(".selo-instrucoes").textContent }))
  await q.click("button.usar-instrucoes")
  const reusado = await q.evaluate(() => document.querySelector("textarea.campo-instrucoes").value)
  verificar(cartao.visivel && cartao.texto === `“${normalizado}”` && cartao.aviso.includes("não reflete as instruções") && limpo.campo === "" && limpo.selo === "opcional" && reusado === normalizado,
    "protótipo: a versão guarda as próprias instruções, que podem voltar ao campo", JSON.stringify([cartao, limpo, reusado]))
  await q.fill("textarea.campo-instrucoes", "a".repeat(501))
  const longo = await q.evaluate(() => ({
    contador: document.querySelector(".contador-instrucoes").textContent, passou: document.querySelector(".contador-instrucoes").classList.contains("passou"),
    invalido: document.querySelector("textarea.campo-instrucoes").getAttribute("aria-invalid"), gerar: document.querySelector("button.gerar").disabled, nota: document.querySelector(".nota-gerar").textContent,
  }))
  await q.fill("textarea.campo-instrucoes", "")
  const vazio = await q.evaluate(() => !document.querySelector("button.gerar").disabled)
  await q.click("button.gerar")
  await q.waitForSelector('.versao[data-versao="v2"]')
  const semTexto = await q.evaluate(() => ({ chip: !!document.querySelector(".chip-instrucoes"), rotulo: document.querySelector('.versao[data-versao="v2"]').getAttribute("aria-label") }))
  verificar(longo.contador === "501/500" && longo.passou && longo.invalido === "true" && longo.gerar && longo.nota.includes("passam de 500") && vazio && !semTexto.chip && !semTexto.rotulo.includes("instruções"),
    "protótipo: acima de 500 caracteres, Gerar fica desabilitado; com o campo vazio, a geração é a de antes", JSON.stringify([longo, vazio, semTexto]))
  await q.selectOption("#simular", "recusa")
  await q.fill("textarea.campo-instrucoes", "Luz quente de fim de tarde.")
  const avisoDaLuz = await q.evaluate(() => [...document.querySelectorAll(".aviso-instrucoes")].map((a) => a.dataset.aviso).join())
  await q.click("button.gerar")
  await q.waitForSelector(".falha:not([hidden])")
  const recusaComTexto = await q.evaluate(() => document.querySelector(".falha").textContent)
  await q.click("button.abrir-instrucoes")
  const recolhido = await q.evaluate(() => ({ corpo: document.querySelector(".corpo-instrucoes").hidden, selo: document.querySelector(".selo-instrucoes").textContent }))
  verificar(avisoDaLuz === "luz" && recusaComTexto.includes("recusou o pedido") && recusaComTexto.includes("reformule ou apague") && recolhido.corpo && recolhido.selo === "revisar",
    "protótipo: luz colorida avisa sobre a cor da peça; a recusa orienta a rever o texto; recolhido, o selo diz que há texto a revisar", JSON.stringify([avisoDaLuz, recusaComTexto, recolhido]))
  await q.selectOption("#simular", "sucesso")
  verificar(pr.fora.length === 0 && pr.bloqueios.length === 0, "protótipo: abre do disco, sem pedidos para fora, bloqueios ou erros", JSON.stringify([pr.fora, pr.bloqueios]))
  await q.close()

  r = await rodar(["galeria"])
  await p.goto(pathToFileURL(pagina).href)
  const s = await p.evaluate(() => ({
    aviso: document.querySelector(".aviso")?.textContent ?? "",
    vitrine: document.querySelector("#vitrine h2")?.textContent ?? "",
    abas: document.querySelectorAll("#produto-1 .aba").length,
  }))
  verificar(s.aviso.includes("SIMULADO") && s.vitrine === "Vitrine simulada" && s.abas === 2, "galeria simulada: aviso, as versões e a vitrine", JSON.stringify(s))
} finally {
  await navegador.close()
  servidor.close()
  rmSync(dir, { recursive: true, force: true })
}

const total = ok + falhas.length
console.log(`\n${ok}/${total} verificações`)
if (falhas.length) process.exit(1)
