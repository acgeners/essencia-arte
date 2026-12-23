#!/usr/bin/env node
// Monta a galeria da prova de conceito das imagens: processa cada foto de uma pasta
// local por A e B, com a própria página da prova de conceito (num Chromium sem tela,
// falando só com o servidor local), e grava os quatro quadros (WebP) e o índice na
// pasta da galeria, fora do Git. Nada sai do computador: o script confere que nenhum
// pedido da página foi para fora e para se algum for.
//
// Uso: pnpm poc:imagens:galeria --fotos <pasta> [--rotulos <json>] [--sugerir 4] [--saida <pasta>]
//   --rotulos: { "<caminho relativo à pasta>": { "rotulo": "...", "produto": "..." } };
//              com ele, só as fotos listadas entram.
//   --sugerir: quantas fotos marcar como "para começar" (padrão 4), de produtos
//              diferentes e com a maior diversidade nas medidas (ver sugerir()).
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const { values: op } = parseArgs({ options: { fotos: { type: "string" }, rotulos: { type: "string" }, sugerir: { type: "string", default: "4" }, saida: { type: "string" }, porta: { type: "string", default: "3303" } } })
if (!op.fotos) { console.error("Informe a pasta das fotos: --fotos <pasta>"); process.exit(2) }
const SAIDA = op.saida ?? join(RAIZ, "poc", "imagens", "local", "galeria")
const PORTA = Number(op.porta)
const APP = `http://127.0.0.1:${PORTA}`
if (!existsSync(join(RAIZ, "poc", "imagens", "local", "model.onnx"))) { console.error("Prepare o recorte antes: pnpm poc:imagens:preparar"); process.exit(2) }

// As fotos: todas as imagens da pasta (e subpastas) ou só as dos rótulos.
const rotulos = op.rotulos ? JSON.parse(readFileSync(op.rotulos, "utf8")) : null
const todas = []
const varrer = (d) => { for (const n of readdirSync(d).sort()) { const c = join(d, n); if (statSync(c).isDirectory()) varrer(c); else if (/\.(jpe?g|png|webp)$/i.test(n)) todas.push(c) } }
varrer(op.fotos)
const fotos = rotulos ? todas.filter((c) => rotulos[relative(op.fotos, c)]) : todas
if (fotos.length === 0) { console.error("Nenhuma foto encontrada."); process.exit(2) }

rmSync(SAIDA, { recursive: true, force: true })
mkdirSync(SAIDA, { recursive: true })

const servidor = spawn(process.execPath, [join(RAIZ, "scripts", "poc-imagens.mjs"), String(PORTA)], { stdio: ["ignore", "pipe", "inherit"] })
await new Promise((ok, falha) => {
  servidor.stdout.on("data", (d) => { if (String(d).includes("http://127.0.0.1")) ok() })
  servidor.on("exit", (c) => falha(new Error(`servidor saiu (${c})`)))
})
const require = createRequire(join(RAIZ, "package.json"))
const { chromium } = require("@playwright/test")
const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const registro = []
try {
  const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
  const externos = []
  p.on("request", (r) => { if (!r.url().startsWith(APP + "/") && !/^(blob|data):/.test(r.url())) externos.push(r.url()) })
  await p.goto(APP + "/")
  for (const [n, caminho] of fotos.entries()) {
    const rel = relative(op.fotos, caminho)
    const id = String(n + 1).padStart(2, "0")
    await p.evaluate(() => { document.getElementById("estado-a").textContent = "" })
    await p.setInputFiles("#arquivo-foto", caminho)
    await p.waitForFunction(() => document.getElementById("estado-a").textContent.startsWith("A:"), null, { timeout: 60000 })
    await p.click("#gerar-b")
    await p.waitForFunction(() => /B pronto|Não foi possível|não encontrou/.test(document.getElementById("estado-b").textContent), null, { timeout: 180000 })
    const comB = /B pronto/.test(await p.textContent("#estado-b"))
    const dados = await p.evaluate(async (comB) => {
      const telas = { original: "tela-original", a: "tela-a", ...(comB ? { b: "tela-b", mascara: "tela-mascara" } : {}) }
      const arquivos = {}
      for (const [chave, idTela] of Object.entries(telas)) {
        const blob = await new Promise((ok) => document.getElementById(idTela).toBlob(ok, "image/webp", 0.92))
        const bytes = new Uint8Array(await blob.arrayBuffer())
        let bin = ""
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        arquivos[chave] = btoa(bin)
      }
      const foto = await createImageBitmap(document.getElementById("arquivo-foto").files[0], { imageOrientation: "from-image" })
      const a = document.getElementById("tela-a").dataset, b = document.getElementById("tela-b").dataset
      return {
        arquivos, largura: foto.width, altura: foto.height,
        medidas: { luminanciaDoFundo: Number(a.luminanciaDoFundo), dominante: Number(a.dominante), dispersaoDoFundo: Number(a.dispersaoDoFundo), ladoDaPeca: Number(a.ladoDaPeca),
          enquadramentoA: a.enquadramento, ajusteA: a.modoDeCor, ...(comB ? { ajusteB: b.modoDeCor } : {}),
          ...(comB ? { transicao: Number(b.transicao), areaDaPeca: Number(b.areaDaPeca) } : {}) },
        ms: comB ? Number(b.ms) : null,
      }
    }, comB)
    if (externos.length) throw new Error(`pedido para fora da máquina: ${externos[0]}`)
    const nomes = {}
    for (const [chave, b64] of Object.entries(dados.arquivos)) {
      nomes[chave] = `${id}-${chave}.webp`
      writeFileSync(join(SAIDA, nomes[chave]), Buffer.from(b64, "base64"))
    }
    const r = rotulos?.[rel] ?? {}
    registro.push({ id, rotulo: r.rotulo ?? rel, produto: r.produto ?? null, arquivo: rel, largura: dados.largura, altura: dados.altura,
      medidas: dados.medidas, b: comB ? { ms: dados.ms } : null, arquivos: nomes, sugerida: false, motivo: null })
    console.log(`${id}/${fotos.length} ${r.rotulo ?? "(sem rótulo)"}: A${comB ? ` e B (${(dados.ms / 1000).toFixed(1)} s)` : ", sem B"}`)
  }
} finally {
  await browser.close()
  servidor.kill()
}

/**
 * As sugeridas, sem olhar as fotos, por medidas e por produto (um por produto):
 *   1. a de maior transição na máscara (bordas finas e partes translúcidas);
 *   2. a de luz mais diferente da mediana (fundo mais escuro ou mais claro);
 *   3. a de fundo com mais textura ou variação;
 *   4. em diante, a mais distante das já escolhidas nas medidas.
 */
function sugerir(fotos, quantas) {
  const escolhidas = []
  const livre = (f) => !escolhidas.includes(f) && !escolhidas.some((e) => e.produto && e.produto === f.produto)
  const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0 }
  const medLuz = mediana(fotos.map((f) => f.medidas.luminanciaDoFundo))
  const regras = [
    ["Mais transição na máscara: bordas finas ou partes translúcidas.", (f) => f.medidas.transicao ?? -1],
    ["Luz mais diferente das demais.", (f) => Math.abs(f.medidas.luminanciaDoFundo - medLuz) + f.medidas.dominante],
    ["Fundo com mais textura ou variação.", (f) => f.medidas.dispersaoDoFundo],
  ]
  const vetor = (f) => [f.medidas.luminanciaDoFundo / 255, f.medidas.dominante / 60, f.medidas.dispersaoDoFundo / 20, f.medidas.transicao ?? 0]
  const dist = (a, b) => Math.hypot(...vetor(a).map((v, i) => v - vetor(b)[i]))
  for (let k = 0; k < quantas; k++) {
    const candidatas = fotos.filter(livre)
    if (candidatas.length === 0) break
    const [motivo, nota] = regras[k] ?? ["A mais diferente das já escolhidas.", (f) => Math.min(...escolhidas.map((e) => dist(e, f)))]
    const melhor = candidatas.reduce((m, f) => (nota(f) > nota(m) ? f : m), candidatas[0])
    melhor.sugerida = true
    melhor.motivo = `Sugerida por medida (sem olhar a foto): ${motivo}`
    escolhidas.push(melhor)
  }
}
sugerir(registro, Number(op.sugerir))
writeFileSync(join(SAIDA, "indice.json"), JSON.stringify({ geradoEm: new Date().toISOString(), parametros: "padrão da página (1:1, margem de 10%, fundo #f7f6f4, luminância 243)", fotos: registro }, null, 2))
console.log(`\nGaleria com ${registro.length} foto(s) em ${SAIDA}; sugeridas: ${registro.filter((f) => f.sugerida).map((f) => f.rotulo).join("; ")}`)
console.log("Abra com: pnpm poc:imagens, e depois http://127.0.0.1:3300/galeria")
