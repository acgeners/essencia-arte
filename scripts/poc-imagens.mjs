#!/usr/bin/env node
// Servidor LOCAL da prova de conceito do tratamento de imagens (poc/imagens): só em
// 127.0.0.1. Serve a página e faz o recorte da alternativa B neste computador, com o
// onnxruntime nativo e o modelo preparados por `pnpm poc:imagens:preparar`
// (poc/imagens/local/, fora do Git). A política de segurança (CSP) proíbe qualquer
// endereço de fora: a página só fala com este servidor, e ele não envia nada a
// ninguém nem grava nada em disco. Nada aqui fala com o banco, o Storage ou a produção.
//
// Por que o recorte roda aqui, e não no navegador (medido em 2026-12-22, Apple M4,
// Chrome 1228, onnxruntime-web 1.31.1): o modelo tem entrada fixa de 1024×1024 e pico
// de ~4,2 GB, acima dos 4 GB do WebAssembly de 32 bits; e o WebGPU dele pede 11 (EP
// nova) ou 17 (JSEP) buffers por shader, e a GPU da Apple oferece 10.
// Uso: pnpm poc:imagens [porta]   (padrão 3300)
import { createServer } from "node:http"
import { createReadStream, existsSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { extname, join, normalize, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { entradaDoModelo } from "../poc/imagens/processamento.js"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const PAGINA = join(RAIZ, "poc", "imagens")
const LOCAL = join(PAGINA, "local")
const MODELO = join(LOCAL, "model.onnx")
const LADO = 1024
const porta = Number(process.argv[2] ?? process.env.PORTA ?? 3300)
const preparado = () => existsSync(MODELO) && existsSync(join(LOCAL, "node_modules", "onnxruntime-node"))

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
}
const CSP = [
  "default-src 'none'", "script-src 'self'", "connect-src 'self'",
  "img-src 'self' blob: data:", "style-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ")

/** O arquivo de `base` que o caminho pede, sem sair dela; null se não houver. */
function dentro(base, relativo) {
  const alvo = normalize(join(base, relativo))
  if (alvo !== base && !alvo.startsWith(base + sep)) return null
  return existsSync(alvo) && statSync(alvo).isFile() ? alvo : null
}

function resolver(caminho) {
  if (caminho === "/") return dentro(PAGINA, "index.html")
  return /^\/[\w-]+\.(js|css)$/.test(caminho) ? dentro(PAGINA, caminho.slice(1)) : null
}

// O recorte: uma sessão do modelo, criada no primeiro pedido, e um recorte por vez.
let sessao = null
let fila = Promise.resolve()
async function obterSessao() {
  if (!sessao) {
    const ort = createRequire(join(LOCAL, "package.json"))("onnxruntime-node")
    sessao = { ort, s: await ort.InferenceSession.create(MODELO, { graphOptimizationLevel: "all" }) }
  }
  return sessao
}
/** RGBA 1024×1024 → máscara de 0 a 255 (1024×1024), pela sigmoide da saída. */
async function recortar(rgba) {
  const { ort, s } = await obterSessao()
  const entrada = new ort.Tensor("float32", entradaDoModelo({ largura: LADO, altura: LADO, dados: rgba }), [1, 3, LADO, LADO])
  const saida = (await s.run({ [s.inputNames[0]]: entrada }))[s.outputNames[0]].data
  const mascara = new Uint8Array(saida.length)
  for (let i = 0; i < saida.length; i++) mascara[i] = Math.round(255 / (1 + Math.exp(-saida[i])))
  return mascara
}

function lerCorpo(req, limite) {
  return new Promise((ok, falha) => {
    const partes = []
    let total = 0
    req.on("data", (p) => {
      total += p.length
      if (total > limite) { falha(new Error("grande demais")); req.destroy() } else partes.push(p)
    })
    req.on("end", () => ok(Buffer.concat(partes)))
    req.on("error", falha)
  })
}

const servidor = createServer((req, res) => {
  const cabecalhos = {
    "Content-Security-Policy": CSP,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  }
  const texto = (status, msg) => res.writeHead(status, { ...cabecalhos, "Content-Type": "text/plain; charset=utf-8" }).end(msg)
  // Só pelo endereço local: um site de fora que aponte um nome para 127.0.0.1 (DNS
  // rebinding) chega com outro Host e é recusado.
  if (![`127.0.0.1:${porta}`, `localhost:${porta}`].includes(req.headers.host ?? "")) return texto(421, "Use http://127.0.0.1:" + porta + "/")
  const caminho = decodeURIComponent(new URL(req.url ?? "/", "http://127.0.0.1").pathname)
  if (caminho === "/recortar") {
    if (req.method !== "POST") return texto(405, "Use POST.")
    if (!preparado()) return texto(503, "Recorte não preparado: rode pnpm poc:imagens:preparar.")
    const tamanho = LADO * LADO * 4
    lerCorpo(req, tamanho).then((corpo) => {
      if (corpo.length !== tamanho) return texto(400, `Esperado RGBA ${LADO}×${LADO} (${tamanho} bytes).`)
      const vez = fila.then(async () => {
        const t0 = Date.now()
        const mascara = await recortar(new Uint8ClampedArray(corpo.buffer, corpo.byteOffset, corpo.length))
        res.writeHead(200, { ...cabecalhos, "Content-Type": "application/octet-stream", "Content-Length": String(mascara.length),
          "X-Recorte-Ms": String(Date.now() - t0), "Cache-Control": "no-store" }).end(Buffer.from(mascara.buffer))
      })
      fila = vez.catch(() => {})
      return vez
    }).catch((e) => { if (!res.headersSent) texto(500, `Falha no recorte: ${String(e?.message ?? e).slice(0, 200)}`) })
    return
  }
  if (req.method !== "GET" && req.method !== "HEAD") return texto(405, "")
  const arquivo = resolver(caminho)
  if (!arquivo) return texto(404, "Não encontrado.")
  const tamanho = statSync(arquivo).size
  res.writeHead(200, {
    ...cabecalhos,
    "Content-Type": TIPOS[extname(arquivo)] ?? "application/octet-stream",
    "Content-Length": String(tamanho),
    "Cache-Control": "no-store",
  })
  if (req.method === "HEAD") res.end()
  else createReadStream(arquivo).pipe(res)
})

servidor.listen(porta, "127.0.0.1", () => {
  console.log(`Prova de conceito das imagens em http://127.0.0.1:${porta}/ (só neste computador).`)
  if (!preparado()) console.log("Para a alternativa B, prepare o recorte antes: pnpm poc:imagens:preparar")
})
