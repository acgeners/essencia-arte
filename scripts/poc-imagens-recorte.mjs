#!/usr/bin/env node
// Um recorte da alternativa B da prova de conceito das imagens, num processo curto
// (chamado pelo scripts/poc-imagens.mjs a cada foto): lê da entrada padrão a foto
// reduzida a 1024×1024 em RGBA e escreve na saída a máscara (0 a 255, 1024×1024). O
// modelo usa até ~4,2 GB; ao terminar, o processo devolve toda essa memória ao sistema
// (um servidor com a sessão aberta a manteria presa). Não fala com a rede nem grava nada.
import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { entradaDoModelo } from "../poc/imagens/processamento.js"

const LOCAL = fileURLToPath(new URL("../poc/imagens/local/", import.meta.url))
const LADO = 1024

const partes = []
for await (const p of process.stdin) partes.push(p)
const rgba = Buffer.concat(partes)
if (rgba.length !== LADO * LADO * 4) {
  process.stderr.write(`Esperado RGBA ${LADO}×${LADO} (${LADO * LADO * 4} bytes), recebido ${rgba.length}.\n`)
  process.exit(2)
}
const ort = createRequire(join(LOCAL, "package.json"))("onnxruntime-node")
const sessao = await ort.InferenceSession.create(join(LOCAL, "model.onnx"), { graphOptimizationLevel: "all", enableCpuMemArena: false })
const entrada = new ort.Tensor("float32", entradaDoModelo({ largura: LADO, altura: LADO, dados: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length) }), [1, 3, LADO, LADO])
const saida = (await sessao.run({ [sessao.inputNames[0]]: entrada }))[sessao.outputNames[0]].data
const mascara = new Uint8Array(saida.length)
for (let i = 0; i < saida.length; i++) mascara[i] = Math.round(255 / (1 + Math.exp(-saida[i])))
process.stdout.write(mascara, () => process.exit(0))
