// Prova de conceito do tratamento de imagens: a página (poc/imagens/index.html). As
// contas ficam em processamento.js; o recorte (B) roda neste computador, pelo servidor
// local. A página só fala com esse servidor (127.0.0.1): nada sai do aparelho.
import {
  ajusteDeCor, caixaDoObjeto, caixaPlausivel, compor, corDoFundo, corrigirCores, dentroDaFoto, enquadramento,
  luminancia, mascaraNoQuadro, mascaraPorDiferenca, parametrosDaReferencia, sombraDaMascara, tamanhoDaSaida,
} from "./processamento.js"
import { criarVista } from "./vista.js"

const $ = (id) => document.getElementById(id)
const LADO_DO_MODELO = 1024
const LADO_DA_ANALISE = 512
const CHAVE_DAS_AVALIACOES = "poc-imagens-avaliacoes"
const CRITERIOS = [
  ["transparencias", "Transparências: sem o fundo antigo aparecendo e sem partes sumindo"],
  ["reflexos", "Reflexos: sem manchas"],
  ["detalhes", "Detalhes pequenos: letras do nome, glitter, tassel, argola"],
  ["cores", "Cores fiéis à peça"],
  ["melhor", "Melhor que a original para a loja"],
]

const estado = { foto: null, analise: null, mascara: null, caixaB: null, carregado: false, provedor: null, tempoB: null }
const telas = ["tela-original", "tela-a", "tela-b", "tela-mascara"].map($)

// --- utilidades --------------------------------------------------------------------
const hexParaRgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) })
const rgbParaHex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
const rgb = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`

function parametros() {
  return {
    proporcao: Number($("proporcao").value),
    margem: Number($("margem").value),
    corDoFundo: hexParaRgb($("cor-do-fundo").value),
    luminancia: Number($("luminancia").value),
    intensidade: Number($("intensidade").value),
    sombra: $("sombra").checked,
    opacidade: Number($("opacidade").value),
    ajuste: { zoom: Number($("zoom-quadro").value), dx: Number($("dx").value), dy: Number($("dy").value) },
  }
}

function contexto(largura, altura) {
  const c = document.createElement("canvas")
  c.width = largura
  c.height = altura
  const ctx = c.getContext("2d", { willReadFrequently: true })
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  return ctx
}

/** A foto inteira (ou a região dada) redesenhada em largura×altura, como imagem RGBA. */
function pixels(fonte, largura, altura) {
  const ctx = contexto(largura, altura)
  ctx.fillStyle = "#fff" // PNG com transparência: achatado sobre branco
  ctx.fillRect(0, 0, largura, altura)
  ctx.drawImage(fonte, 0, 0, largura, altura)
  return { largura, altura, dados: ctx.getImageData(0, 0, largura, altura).data }
}

function reduzida(bitmap, lado) {
  const k = Math.min(1, lado / Math.max(bitmap.width, bitmap.height))
  return pixels(bitmap, Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)))
}

/** O quadro da foto em W×H; o que fica fora da foto recebe a cor dada. */
function quadroDaFoto(bitmap, quadro, W, H, cor) {
  const ctx = contexto(W, H)
  ctx.fillStyle = rgb(cor)
  ctx.fillRect(0, 0, W, H)
  const x0 = Math.max(0, quadro.x), y0 = Math.max(0, quadro.y)
  const x1 = Math.min(bitmap.width, quadro.x + quadro.w), y1 = Math.min(bitmap.height, quadro.y + quadro.h)
  if (x1 > x0 && y1 > y0) {
    const kx = W / quadro.w, ky = H / quadro.h
    ctx.drawImage(bitmap, x0, y0, x1 - x0, y1 - y0, (x0 - quadro.x) * kx, (y0 - quadro.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky)
  }
  return { largura: W, altura: H, dados: ctx.getImageData(0, 0, W, H).data }
}

function desenhar(canvas, img) {
  canvas.width = img.largura
  canvas.height = img.altura
  canvas.getContext("2d").putImageData(new ImageData(img.dados, img.largura, img.altura), 0, 0)
}

function limpar(canvas) {
  canvas.width = 0
  canvas.height = 0
}


// --- A: enquadramento e ajuste geral, sem recorte -------------------------------------
// A peça é achada pela máscara de B, quando ela já existe (só para enquadrar: A não
// recorta nem troca o fundo); antes disso, pela diferença para a cor da borda, ou pelo
// centro da foto se essa caixa não parecer de uma peça. O quadro fica dentro da foto.
function gerarA() {
  if (!estado.foto) return
  const p = parametros()
  const { foto, analise } = estado
  const plausivel = caixaPlausivel(analise.caixa, foto.width, foto.height)
  const caixa = estado.caixaB ?? (plausivel ? analise.caixa : { x0: foto.width * 0.1, y0: foto.height * 0.1, x1: foto.width * 0.9, y1: foto.height * 0.9 })
  const quadro = dentroDaFoto(enquadramento(caixa, p), foto.width, foto.height)
  const { largura: W, altura: H } = tamanhoDaSaida(quadro, p.proporcao)
  const original = quadroDaFoto(foto, quadro, W, H, analise.fundo)
  desenhar($("tela-original"), original)
  const mascara = estado.mascara ? mascaraNoQuadro(estado.mascara, LADO_DO_MODELO, LADO_DO_MODELO, { largura: foto.width, altura: foto.height }, quadro, W, H) : null
  const ajuste = ajusteDeCor(original, analise.fundo, { mascara, luminanciaAlvo: p.luminancia, preservarFoto: true })
  desenhar($("tela-a"), corrigirCores(original, { ...ajuste, intensidade: p.intensidade }))
  $("baixar-a").disabled = false
  const lado = Math.round(Math.max(quadro.w, quadro.h))
  const telaA = $("tela-a")
  telaA.dataset.luminanciaDoFundo = String(Math.round(luminancia(analise.fundo.r, analise.fundo.g, analise.fundo.b)))
  telaA.dataset.dominante = String(Math.round(Math.max(analise.fundo.r, analise.fundo.g, analise.fundo.b) - Math.min(analise.fundo.r, analise.fundo.g, analise.fundo.b)))
  telaA.dataset.dispersaoDoFundo = analise.fundo.dispersao.toFixed(1)
  telaA.dataset.ladoDaPeca = String(lado)
  telaA.dataset.modoDeCor = ajuste.modo
  telaA.dataset.enquadramento = estado.caixaB ? "pela máscara" : plausivel ? "pela diferença do fundo" : "pelo centro da foto"
  $("estado-a").textContent = `A: ${W}×${H} px; enquadrado ${telaA.dataset.enquadramento}; ajuste de cor ${ajuste.modo}. Fundo da foto: ${rgb(analise.fundo)}.` +
    (lado < 2000 ? ` A peça ocupa ${lado} px da foto: o resultado não é ampliado além disso.` : "")
  aplicarVista()
}

// --- B: recorte local, fundo padrão e sombra -------------------------------------------
// O recorte roda NESTE computador, pelo servidor local (scripts/poc-imagens.mjs): a página
// manda só a foto já reduzida a 1024×1024 (a entrada fixa do modelo) e recebe a máscara.
async function gerarB() {
  if (!estado.foto) return
  $("gerar-b").disabled = true
  try {
    $("estado-b").textContent = estado.carregado ? "Recortando neste computador…" : "Carregando o modelo e recortando neste computador (a primeira vez demora mais)…"
    const fotoAtual = estado.foto
    const rgba = pixels(estado.foto, LADO_DO_MODELO, LADO_DO_MODELO).dados
    const r = await fetch("/recortar", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: rgba })
    if (!r.ok) throw new Error(await r.text())
    const bytes = new Uint8Array(await r.arrayBuffer())
    if (estado.foto !== fotoAtual) return
    const mascara = new Float32Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) mascara[i] = bytes[i] / 255
    estado.carregado = true
    estado.mascara = mascara
    estado.tempoB = Number(r.headers.get("X-Recorte-Ms")) || null
    estado.provedor = "este computador (onnxruntime nativo, CPU)"
    if (montarB()) $("tela-b").dataset.ms = String(estado.tempoB ?? "")
    gerarA() // A passa a ser enquadrado pela máscara
    if (estado.mascara && $("tela-b").width) $("estado-b").textContent = `B pronto: recorte em ${(estado.tempoB / 1000).toFixed(1)} s, ${estado.provedor}.`
  } catch (e) {
    $("estado-b").textContent = `Não foi possível gerar B: ${e.message}`
  } finally {
    $("gerar-b").disabled = !estado.foto
  }
}

function sobreXadrez(objeto, alfa) {
  const { largura: w, altura: h, dados } = objeto
  const out = new Uint8ClampedArray(dados.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 4
      const xadrez = ((x >> 4) + (y >> 4)) & 1 ? 250 : 205
      const a = alfa[p]
      out[i] = dados[i] * a + xadrez * (1 - a)
      out[i + 1] = dados[i + 1] * a + xadrez * (1 - a)
      out[i + 2] = dados[i + 2] * a + xadrez * (1 - a)
      out[i + 3] = 255
    }
  }
  return { largura: w, altura: h, dados: out }
}

function montarB() {
  if (!estado.foto || !estado.mascara) return false
  const p = parametros()
  const { foto, analise, mascara } = estado
  const L = LADO_DO_MODELO
  const caixaNaMascara = caixaDoObjeto(mascara, L, L)
  if (!caixaNaMascara) {
    $("estado-b").textContent = "O recorte não encontrou nenhuma peça na foto."
    return false
  }
  const kx = foto.width / L, ky = foto.height / L
  const caixa = { x0: caixaNaMascara.x0 * kx, y0: caixaNaMascara.y0 * ky, x1: caixaNaMascara.x1 * kx, y1: caixaNaMascara.y1 * ky }
  estado.caixaB = caixa
  const quadro = enquadramento(caixa, p)
  const { largura: W, altura: H } = tamanhoDaSaida(quadro, p.proporcao)
  const semAjuste = quadroDaFoto(foto, quadro, W, H, analise.fundo)
  const alfa = mascaraNoQuadro(mascara, L, L, { largura: foto.width, altura: foto.height }, quadro, W, H)
  const ajuste = ajusteDeCor(semAjuste, analise.fundo, { mascara: alfa, luminanciaAlvo: p.luminancia })
  const objeto = corrigirCores(semAjuste, { ...ajuste, intensidade: p.intensidade })
  $("tela-b").dataset.modoDeCor = ajuste.modo
  const sombra = p.sombra ? sombraDaMascara(alfa, W, H) : null
  desenhar($("tela-b"), compor(objeto, alfa, p.corDoFundo, { sombra, opacidade: p.opacidade }))
  // Medidas informativas da máscara: a área da peça no quadro e a fração dela em
  // transição (nem fundo nem peça), onde estão as bordas finas e as partes translúcidas.
  let peca = 0, transicao = 0
  for (let i = 0; i < alfa.length; i++) {
    if (alfa[i] > 0.5) peca++
    if (alfa[i] > 0.1 && alfa[i] < 0.9) transicao++
  }
  $("tela-b").dataset.areaDaPeca = (peca / alfa.length).toFixed(3)
  $("tela-b").dataset.transicao = (transicao / Math.max(1, peca)).toFixed(3)
  desenhar($("tela-mascara"), sobreXadrez(objeto, alfa))
  $("baixar-b").disabled = false
  aplicarVista()
  return true
}

// --- entradas ----------------------------------------------------------------------
const lerBitmap = (arquivo) => createImageBitmap(arquivo, { imageOrientation: "from-image" })

$("arquivo-referencia").addEventListener("change", async (ev) => {
  const arquivo = ev.target.files?.[0]
  if (!arquivo) return
  const bmp = await lerBitmap(arquivo)
  const r = parametrosDaReferencia(reduzida(bmp, 800))
  bmp.close()
  const opcoes = [...$("proporcao").options]
  const maisPerto = opcoes.reduce((m, o) => (Math.abs(Number(o.value) - r.proporcao) < Math.abs(Number(m.value) - r.proporcao) ? o : m), opcoes[0])
  $("proporcao").value = maisPerto.value
  $("margem").value = String(Math.round(r.margem * 100) / 100)
  $("cor-do-fundo").value = rgbParaHex(r.fundo)
  $("luminancia").value = String(Math.min(252, Math.max(180, r.luminancia)))
  atualizar()
})

$("arquivo-foto").addEventListener("change", async (ev) => {
  const arquivo = ev.target.files?.[0]
  if (!arquivo) return
  estado.foto?.close()
  estado.foto = await lerBitmap(arquivo)
  estado.mascara = null
  estado.caixaB = null
  estado.tempoB = null
  const pequena = reduzida(estado.foto, LADO_DA_ANALISE)
  const fundo = corDoFundo(pequena)
  const c = caixaDoObjeto(mascaraPorDiferenca(pequena, fundo), pequena.largura, pequena.altura) ?? { x0: 0, y0: 0, x1: pequena.largura, y1: pequena.altura }
  const k = estado.foto.width / pequena.largura
  estado.analise = { fundo, caixa: { x0: c.x0 * k, y0: c.y0 * k, x1: c.x1 * k, y1: c.y1 * k } }
  limpar($("tela-b"))
  limpar($("tela-mascara"))
  $("baixar-b").disabled = true
  $("estado-b").textContent = ""
  $("gerar-b").disabled = false
  vista.ajustar()
  gerarA()
})

let agendado = false
function atualizar() {
  for (const [id, casas] of [["margem", 2], ["luminancia", 0], ["intensidade", 2], ["opacidade", 2], ["zoom-quadro", 2]]) {
    const saida = $(`${id}-valor`)
    if (saida) saida.textContent = Number($(id).value).toFixed(casas)
  }
  if (agendado) return
  agendado = true
  requestAnimationFrame(() => {
    agendado = false
    montarB() // primeiro B: a caixa da máscara enquadra A
    gerarA()
  })
}
for (const id of ["proporcao", "margem", "cor-do-fundo", "luminancia", "intensidade", "sombra", "opacidade", "zoom-quadro", "dx", "dy"]) {
  $(id).addEventListener("input", atualizar)
}
$("gerar-b").addEventListener("click", gerarB)

// --- comparação: zoom e arrasto sincronizados (vista.js) ---------------------------
const vista = criarVista(telas)
const aplicarVista = vista.aplicar
for (const b of document.querySelectorAll("[data-zoom]")) {
  b.addEventListener("click", () => (b.dataset.zoom === "ajustar" ? vista.ajustar() : b.dataset.zoom === "pixel" ? vista.pixelReal() : vista.dobro()))
}

// --- baixar os resultados ----------------------------------------------------------
const nomeDoArquivo = () => ($("nome-da-peca").value.trim() || "peca").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "peca"
function baixar(canvas, sufixo) {
  canvas.toBlob((blob) => {
    if (!blob) return
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${nomeDoArquivo()}-${sufixo}.webp`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }, "image/webp", 0.92)
}
$("baixar-a").addEventListener("click", () => baixar($("tela-a"), "A"))
$("baixar-b").addEventListener("click", () => baixar($("tela-b"), "B"))

// --- avaliação (só no navegador; a exportação não leva as fotos) -------------------
const corpo = $("criterios")
for (const [chave, rotulo] of CRITERIOS) {
  const tr = document.createElement("tr")
  const td = document.createElement("td")
  td.textContent = rotulo
  tr.append(td)
  for (const alt of ["A", "B"]) {
    const celula = document.createElement("td")
    const sel = document.createElement("select")
    sel.dataset.alternativa = alt
    sel.dataset.criterio = chave
    sel.setAttribute("aria-label", `${rotulo}: ${alt}`)
    for (const [valor, texto] of [["", "—"], ["sim", "Sim"], ["parcial", "Em parte"], ["nao", "Não"]]) {
      const o = document.createElement("option")
      o.value = valor
      o.textContent = texto
      sel.append(o)
    }
    celula.append(sel)
    tr.append(celula)
  }
  corpo.append(tr)
}
const lerAvaliacoes = () => { try { return JSON.parse(localStorage.getItem(CHAVE_DAS_AVALIACOES) ?? "[]") } catch { return [] } }
function contarAvaliacoes() {
  $("estado-avaliacao").textContent = `${lerAvaliacoes().length} peça(s) avaliada(s) neste navegador.`
}
$("salvar-avaliacao").addEventListener("click", () => {
  const notas = { A: {}, B: {} }
  for (const sel of corpo.querySelectorAll("select")) notas[sel.dataset.alternativa][sel.dataset.criterio] = sel.value || null
  const p = parametros()
  const registro = {
    peca: $("nome-da-peca").value.trim() || "(sem nome)",
    em: new Date().toISOString(),
    A: notas.A,
    B: estado.mascara ? notas.B : null,
    observacoes: $("observacoes").value.trim(),
    parametros: { proporcao: p.proporcao, margem: p.margem, corDoFundo: rgbParaHex(p.corDoFundo), luminancia: p.luminancia, intensidade: p.intensidade, sombra: p.sombra, opacidade: p.opacidade },
    recorte: estado.mascara ? { provedor: estado.provedor, segundos: estado.tempoB / 1000 } : null,
  }
  const lista = lerAvaliacoes().filter((r) => r.peca !== registro.peca)
  lista.push(registro)
  localStorage.setItem(CHAVE_DAS_AVALIACOES, JSON.stringify(lista))
  contarAvaliacoes()
})
$("exportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ criterios: Object.fromEntries(CRITERIOS), avaliacoes: lerAvaliacoes() }, null, 2)], { type: "application/json" })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = `avaliacao-imagens-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
})
contarAvaliacoes()
atualizar()
