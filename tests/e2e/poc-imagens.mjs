#!/usr/bin/env node
// Prova de conceito do tratamento de imagens (poc/imagens; docs/PROPOSTA-FERRAMENTAS-IA.md
// §5), no navegador, com uma foto FICTÍCIA gerada aqui (corpo translúcido, reflexo,
// letras e glitter sobre um fundo com dominante quente). Sobe o próprio servidor local
// (porta 3301) e confere:
//   1. privacidade: todo pedido da página vai ao 127.0.0.1; um envio para fora é
//      barrado pela política da página; a página avisa que nada sai do aparelho;
//   2. A: quadrada, até 2.000 px, fundo neutro e no alvo, peça centrada com a margem;
//      a "original" ao lado sai sem correção (a foto não muda);
//   3. B (se o recorte foi preparado: pnpm poc:imagens:preparar): o recorte roda neste
//      computador, pelo servidor local; o fundo vira a cor escolhida, a peça fica, há
//      sombra abaixo dela e a máscara mostra o xadrez no fundo; um Host de fora (DNS
//      rebinding) é recusado;
//   4. downloads de A e B (WebP) e a avaliação exportada (JSON sem nenhuma imagem);
//   5. galeria (se o recorte foi preparado): duas fotos fictícias processadas pelo
//      pnpm poc:imagens:galeria numa pasta temporária; a página mostra a lista (uma
//      sugerida), os quatro quadros, o zoom e a troca pelo teclado, sem pedidos para fora.
// Uso: pnpm test:poc-imagens  (não usa o banco nem o app da loja)
import { spawn } from "node:child_process"
import { request } from "node:http"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const RAIZ = fileURLToPath(new URL("../..", import.meta.url))
const require = createRequire(RAIZ + "package.json")
const { chromium } = require("@playwright/test")
const PORTA = 3301
const APP = `http://127.0.0.1:${PORTA}`
const temModelo = existsSync(RAIZ + "poc/imagens/local/model.onnx") && existsSync(RAIZ + "poc/imagens/local/node_modules/onnxruntime-node")

const resultados = []
function confere(bloco, nome, ok, detalhe = "") {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} [${bloco}] ${nome}${detalhe ? `\n       ${detalhe}` : ""}`)
}

const servidor = spawn(process.execPath, [RAIZ + "scripts/poc-imagens.mjs", String(PORTA)], { stdio: ["ignore", "pipe", "inherit"] })
await new Promise((ok, falha) => {
  servidor.stdout.on("data", (d) => { if (String(d).includes("http://127.0.0.1")) ok() })
  servidor.on("exit", (c) => falha(new Error(`servidor saiu (${c})`)))
})
const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
let saida = 1
try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 1 })
  const p = await ctx.newPage()
  const pedidos = []
  p.on("request", (r) => pedidos.push(r.url()))
  const erros = []
  p.on("pageerror", (e) => erros.push(String(e)))
  p.on("console", (m) => { if (m.type() === "error") erros.push(m.text()) })
  await p.goto(APP + "/")

  // 1. Privacidade --------------------------------------------------------------------
  const fora = await p.evaluate(() => fetch("https://example.com/").then(() => "passou", () => "barrado"))
  confere("privacidade", "a página avisa que nada sai do aparelho; um envio para fora é barrado pela política da página",
    (await p.getByTestId("aviso-privacidade").innerText()).includes("não saem do aparelho") && fora === "barrado", fora)

  // A foto fictícia: 2400×1800, peça fora do centro.
  const foto = await p.evaluate(() => {
    const c = document.createElement("canvas")
    c.width = 2400; c.height = 1800
    const g = c.getContext("2d")
    const grad = g.createLinearGradient(0, 0, 0, 1800)
    grad.addColorStop(0, "rgb(230, 214, 196)"); grad.addColorStop(1, "rgb(220, 204, 186)")
    g.fillStyle = grad; g.fillRect(0, 0, 2400, 1800)
    g.beginPath(); g.roundRect(1100, 500, 700, 800, 120)
    g.fillStyle = "rgba(60, 140, 210, 0.55)"; g.fill()
    g.lineWidth = 10; g.strokeStyle = "rgba(30, 80, 140, 0.9)"; g.stroke()
    g.fillStyle = "rgba(255, 255, 255, 0.85)"; g.beginPath(); g.ellipse(1300, 650, 90, 30, -0.5, 0, Math.PI * 2); g.fill()
    g.fillStyle = "rgb(30, 30, 40)"; g.font = "bold 160px sans-serif"; g.fillText("ANA", 1300, 1000)
    g.fillStyle = "rgb(212, 175, 55)"
    for (let i = 0; i < 60; i++) { g.beginPath(); g.arc(1180 + ((i * 97) % 540), 1080 + ((i * 53) % 180), 6, 0, Math.PI * 2); g.fill() }
    return c.toDataURL("image/png").split(",")[1]
  })
  await p.setInputFiles("#arquivo-foto", { name: "sintetica.png", mimeType: "image/png", buffer: Buffer.from(foto, "base64") })
  await p.fill("#nome-da-peca", "Peça fictícia")
  await p.waitForFunction(() => document.querySelector('[data-testid="estado-a"]').textContent.startsWith("A:"))

  // Lê pontos de um canvas da página.
  const ler = (id) => p.evaluate((id) => {
    const c = document.getElementById(id)
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data
    const em = (x, y) => { const i = (Math.round(y) * c.width + Math.round(x)) * 4; return [d[i], d[i + 1], d[i + 2]] }
    // Caixa do que difere do canto (a peça), numa grade de 4 px.
    const fundo = em(3, 3)
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0
    for (let y = 0; y < c.height; y += 4) for (let x = 0; x < c.width; x += 4) {
      const v = em(x, y)
      if (Math.max(Math.abs(v[0] - fundo[0]), Math.abs(v[1] - fundo[1]), Math.abs(v[2] - fundo[2])) > 30) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      }
    }
    return { w: c.width, h: c.height, canto: fundo, centro: em(c.width / 2, c.height / 2), caixa: { x0, y0, x1, y1 }, em: [em(c.width / 2, Math.min(c.height - 1, y1 + 0.03 * c.height))] }
  }, id)

  // 2. A ----------------------------------------------------------------------------------
  const a = await ler("tela-a")
  const o = await ler("tela-original")
  const neutro = (c) => Math.max(...c) - Math.min(...c)
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  confere("A", "quadrada, até 2.000 px; o fundo fica neutro e no alvo (243)",
    a.w === a.h && a.w <= 2000 && neutro(a.canto) <= 6 && Math.abs(lum(a.canto) - 243) <= 8,
    `${a.w}×${a.h}; canto ${a.canto} (original ${o.canto}, dominante ${neutro(o.canto)})`)
  const cx = (a.caixa.x0 + a.caixa.x1) / 2 / a.w, cy = (a.caixa.y0 + a.caixa.y1) / 2 / a.h
  const ocupa = (a.caixa.y1 - a.caixa.y0) / a.h
  confere("A", "a peça fica centrada e ocupa o quadro menos a margem de 10%",
    Math.abs(cx - 0.5) < 0.04 && Math.abs(cy - 0.5) < 0.04 && Math.abs(ocupa - 0.8) < 0.06, `centro ${cx.toFixed(3)}, ${cy.toFixed(3)}; ocupa ${ocupa.toFixed(3)}`)
  confere("A", "a original ao lado tem o mesmo enquadramento e sai sem correção (a dominante continua)",
    o.w === a.w && o.h === a.h && neutro(o.canto) >= 25, `canto da original ${o.canto}`)

  // 4a. Download de A ------------------------------------------------------------------------
  const [baixadoA] = await Promise.all([p.waitForEvent("download"), p.click("#baixar-a")])
  const caminhoA = await baixadoA.path()
  confere("download", "A em WebP, com o nome da peça", baixadoA.suggestedFilename() === "peca-ficticia-A.webp" && statSync(caminhoA).size > 1000 &&
    readFileSync(caminhoA).subarray(8, 12).toString() === "WEBP", baixadoA.suggestedFilename())

  // 3. B -----------------------------------------------------------------------------------
  if (!temModelo) {
    console.log("pulado  [B] recorte não preparado (pnpm poc:imagens:preparar)")
  } else {
    await p.click("#gerar-b")
    await p.waitForFunction(() => /B pronto|Não foi possível|não encontrou/.test(document.querySelector('[data-testid="estado-b"]').textContent), null, { timeout: 600000 })
    const estadoB = await p.getByTestId("estado-b").innerText()
    confere("B", "o recorte roda neste computador, pelo servidor local", /B pronto/.test(estadoB), estadoB)
    if (/B pronto/.test(estadoB)) {
      const b = await ler("tela-b")
      const m = await ler("tela-mascara")
      const corB = [247, 246, 244]
      confere("B", "o fundo vira a cor escolhida (#f7f6f4) e a peça fica no centro",
        b.canto.every((v, i) => Math.abs(v - corB[i]) <= 3) && Math.max(...b.centro.map((v, i) => Math.abs(v - corB[i]))) > 30,
        `canto ${b.canto}; centro ${b.centro}`)
      confere("B", "há sombra logo abaixo da peça (mais escura que o fundo)", lum(b.em[0]) < lum(corB) - 2, `abaixo da peça: ${b.em[0]}`)
      const xadrez = await p.evaluate(() => {
        const c = document.getElementById("tela-mascara")
        const d = c.getContext("2d").getImageData(0, 0, 40, 40).data
        return new Set([d[(2 * 40 + 2) * 4], d[(2 * 40 + 18) * 4]]).size // casas vizinhas do xadrez (16 px)
      })
      confere("B", "a máscara mostra o xadrez no fundo (ali o recorte tirou tudo)", m.w === b.w && xadrez === 2)
      const [baixadoB] = await Promise.all([p.waitForEvent("download"), p.click("#baixar-b")])
      confere("download", "B em WebP", baixadoB.suggestedFilename() === "peca-ficticia-B.webp" && statSync(await baixadoB.path()).size > 1000)
    }
  }

  // 4b. Avaliação --------------------------------------------------------------------------
  for (const sel of await p.locator("#criterios select").all()) await sel.selectOption("parcial")
  await p.fill("#observacoes", "Teste com foto fictícia.")
  await p.click("#salvar-avaliacao")
  const [exportado] = await Promise.all([p.waitForEvent("download"), p.click("#exportar")])
  const json = readFileSync(await exportado.path(), "utf8")
  const lido = JSON.parse(json)
  confere("avaliação", "exportada em JSON, com os critérios da peça e sem nenhuma imagem",
    lido.avaliacoes.length === 1 && lido.avaliacoes[0].peca === "Peça fictícia" && lido.avaliacoes[0].A.transparencias === "parcial" &&
      !/data:image|base64/.test(json) && json.length < 5000, `${json.length} bytes`)

  // 5. Galeria ------------------------------------------------------------------------------
  if (temModelo) {
    const pasta = mkdtempSync(join(tmpdir(), "poc-galeria-"))
    try {
      writeFileSync(join(pasta, "clara.png"), Buffer.from(foto, "base64"))
      const escura = await p.evaluate(async (b64) => {
        const img = new Image() // a política da página barra fetch de data:, mas permite <img>
        img.src = `data:image/png;base64,${b64}`
        await img.decode()
        const c = document.createElement("canvas")
        c.width = img.width; c.height = img.height
        const g = c.getContext("2d")
        g.filter = "brightness(0.6)"
        g.drawImage(img, 0, 0)
        return c.toDataURL("image/png").split(",")[1]
      }, foto)
      writeFileSync(join(pasta, "escura.png"), Buffer.from(escura, "base64"))
      const montar = spawn(process.execPath, [RAIZ + "scripts/poc-imagens-galeria.mjs", "--fotos", pasta, "--saida", join(pasta, "galeria"), "--sugerir", "1", "--porta", "3304"], { stdio: ["ignore", "pipe", "pipe"] })
      let saidaMontar = ""
      montar.stdout.on("data", (d) => { saidaMontar += d })
      montar.stderr.on("data", (d) => { saidaMontar += d })
      const codigo = await new Promise((ok) => montar.on("exit", ok))
      const indice = codigo === 0 ? JSON.parse(readFileSync(join(pasta, "galeria", "indice.json"), "utf8")) : null
      confere("galeria", "duas fotos processadas por A e B, uma sugerida, com as medidas", codigo === 0 && indice.fotos.length === 2 &&
        indice.fotos.filter((f) => f.sugerida).length === 1 && indice.fotos.every((f) => f.b && Object.keys(f.arquivos).length === 4 && f.medidas.luminanciaDoFundo > 0),
        codigo === 0 ? indice.fotos.map((f) => `${f.rotulo}: fundo ${f.medidas.luminanciaDoFundo}, transição ${f.medidas.transicao}`).join("; ") : saidaMontar.slice(-300))
      const outro = spawn(process.execPath, [RAIZ + "scripts/poc-imagens.mjs", "3305"], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, POC_GALERIA_DIR: join(pasta, "galeria") } })
      await new Promise((ok) => outro.stdout.on("data", (d) => { if (String(d).includes("http://127.0.0.1")) ok() }))
      try {
        const g = await ctx.newPage()
        const pedidosG = []
        g.on("request", (r) => pedidosG.push(r.url()))
        await g.goto("http://127.0.0.1:3305/galeria")
        await g.waitForFunction(() => [...document.querySelectorAll(".visor img")].every((i) => i.complete && i.naturalWidth > 0))
        const titulo1 = await g.getByTestId("titulo").innerText()
        const lista = [await g.locator("#sugeridas li").count(), await g.locator("#outras li").count()]
        const antes = await g.locator("#img-a").evaluate((i) => i.style.transform)
        await g.click('[data-zoom="pixel"]')
        const depois = await g.locator("#img-a").evaluate((i) => i.style.transform)
        await g.keyboard.press("ArrowRight")
        await g.waitForFunction((t) => document.querySelector('[data-testid="titulo"]').textContent !== t, titulo1)
        const titulo2 = await g.getByTestId("titulo").innerText()
        confere("galeria", "a página mostra a lista (1 sugerida, 1 outra), os quatro quadros, o zoom de 100% e a troca pelo teclado",
          lista[0] === 1 && lista[1] === 1 && /sugerida/.test(titulo1) && antes !== depois && titulo2 !== titulo1, `${titulo1} → ${titulo2}`)
        confere("galeria", "a galeria só falou com o servidor local", pedidosG.every((u) => u.startsWith("http://127.0.0.1:3305/") || /^(blob|data):/.test(u)), `${pedidosG.length} pedidos`)
        await g.close()
      } finally {
        outro.kill()
      }
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  }

  // Privacidade, no fim: nenhum pedido saiu do 127.0.0.1.
  const externos = pedidos.filter((u) => !u.startsWith(APP + "/") && !u.startsWith("blob:") && !u.startsWith("data:"))
  confere("privacidade", "todos os pedidos da página foram ao servidor local", externos.length === 0, externos.slice(0, 3).join(" | ") || `${pedidos.length} pedidos`)
  // Fora o envio barrado de propósito.
  const reais = erros.filter((e) => !/example\.com|Content Security Policy/.test(e))
  confere("página", "sem erros na página", reais.length === 0, reais.slice(0, 3).join(" | "))
  const outroHost = await new Promise((ok) => request({ host: "127.0.0.1", port: PORTA, path: "/", headers: { Host: "exemplo.invalid" } }, (r) => { r.resume(); ok(r.statusCode) }).end())
  confere("privacidade", "o servidor só atende pelo endereço local (outro Host é recusado)", outroHost === 421, `HTTP ${outroHost}`)
  saida = resultados.every(Boolean) ? 0 : 1
} catch (e) {
  console.error("FALHOU:", e instanceof Error ? e.message : e)
  saida = 1
} finally {
  await browser.close()
  servidor.kill()
}
console.log(`\n${resultados.filter(Boolean).length} de ${resultados.length} verificações passaram (servidor local; foto fictícia).`)
process.exit(saida)
