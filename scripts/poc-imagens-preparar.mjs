#!/usr/bin/env node
// Prepara a alternativa B da prova de conceito das imagens, numa pasta fora do Git
// (poc/imagens/local/), sem mexer nas dependências do app:
//   1. o modelo do recorte, BiRefNet-lite em ONNX (licença MIT), na revisão fixa
//      abaixo, conferido pelo sha256 (~224 MB);
//   2. o onnxruntime nativo (onnxruntime-node, MIT), na versão exata, sem scripts de
//      instalação (os binários vêm no pacote).
// Só baixa: nada é enviado. Uso: pnpm poc:imagens:preparar
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

const MODELO = {
  repositorio: "onnx-community/BiRefNet_lite-ONNX",
  revisao: "de15b22ba131738a16dff04aab8bdf8dc32e3ac1",
  arquivo: "onnx/model.onnx",
  sha256: "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333",
  tamanho: 224005088,
}
const ONNXRUNTIME_NODE = "1.31.1"

const LOCAL = fileURLToPath(new URL("../poc/imagens/local/", import.meta.url))
const DESTINO = join(LOCAL, "model.onnx")
mkdirSync(LOCAL, { recursive: true })

async function sha256(caminho) {
  const h = createHash("sha256")
  await pipeline(createReadStream(caminho), h)
  return h.digest("hex")
}

// 1. O modelo.
if (existsSync(DESTINO) && (await sha256(DESTINO)) === MODELO.sha256) {
  console.log(`Modelo já baixado e conferido (sha256 ${MODELO.sha256.slice(0, 12)}…).`)
} else {
  const url = `https://huggingface.co/${MODELO.repositorio}/resolve/${MODELO.revisao}/${MODELO.arquivo}`
  console.log(`Baixando ${MODELO.repositorio}@${MODELO.revisao.slice(0, 7)} (${Math.round(MODELO.tamanho / 1e6)} MB)…`)
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error(`Download recusado: HTTP ${r.status}`)
  const parcial = DESTINO + ".parcial"
  await pipeline(Readable.fromWeb(r.body), createWriteStream(parcial))
  const obtido = await sha256(parcial)
  if (obtido !== MODELO.sha256) {
    rmSync(parcial, { force: true })
    throw new Error(`sha256 diferente do esperado (${obtido}); nada foi gravado.`)
  }
  renameSync(parcial, DESTINO)
  console.log(`Modelo conferido (sha256 ${MODELO.sha256.slice(0, 12)}…).`)
}

// 2. O onnxruntime nativo, isolado do app.
writeFileSync(join(LOCAL, "package.json"), JSON.stringify({ private: true, description: "Ferramentas locais da prova de conceito das imagens (fora do Git).", dependencies: { "onnxruntime-node": ONNXRUNTIME_NODE } }, null, 2) + "\n")
execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: LOCAL, stdio: "inherit" })
console.log(`onnxruntime-node ${ONNXRUNTIME_NODE} instalado em ${LOCAL}`)
console.log("Pronto. Suba a página com: pnpm poc:imagens")
