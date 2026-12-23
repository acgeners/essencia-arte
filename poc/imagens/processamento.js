// Prova de conceito do tratamento de imagens (docs/PROPOSTA-FERRAMENTAS-IA.md §5): as
// contas, sem DOM, usadas pela página (poc/imagens/app.js) e pelos testes
// (tests/unit/poc-imagens.test.ts). Tudo roda no navegador de quem usa: nenhuma foto
// sai do aparelho.
//
// Uma imagem aqui é { largura, altura, dados }, com `dados` em RGBA (Uint8ClampedArray),
// como o ImageData do canvas.

/** Luminância relativa (0 a 255), pesos do Rec. 709. */
export const luminancia = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** @param {ArrayLike<number>} valores @returns {number} */
const mediana = (valores) => {
  const v = Float64Array.from(valores).sort()
  const m = v.length >> 1
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

/**
 * A cor do fundo: a mediana de uma faixa da borda da foto (fração `faixa` de cada
 * lado) e a dispersão dela (mediana do desvio absoluto, média dos canais). Usada para
 * o branco, a exposição e o recorte por diferença.
 * @returns {{ r: number, g: number, b: number, dispersao: number }}
 */
export function corDoFundo(img, faixa = 0.04) {
  const { largura: w, altura: h, dados } = img
  const bx = Math.max(1, Math.round(w * faixa)), by = Math.max(1, Math.round(h * faixa))
  const passo = Math.max(1, Math.floor(Math.sqrt((2 * (w * by + h * bx)) / 20000)))
  const r = [], g = [], b = []
  for (let y = 0; y < h; y += passo) {
    for (let x = 0; x < w; x += passo) {
      if (x >= bx && x < w - bx && y >= by && y < h - by) continue
      const i = (y * w + x) * 4
      r.push(dados[i]); g.push(dados[i + 1]); b.push(dados[i + 2])
    }
  }
  const mr = mediana(r), mg = mediana(g), mb = mediana(b)
  const dispersao = (mediana(r.map((v) => Math.abs(v - mr))) + mediana(g.map((v) => Math.abs(v - mg))) + mediana(b.map((v) => Math.abs(v - mb)))) / 3
  return { r: mr, g: mg, b: mb, dispersao }
}

/**
 * Ganhos por canal que deixam o fundo neutro (cinza da mesma luminância), limitados a
 * [min, max] para não inventar cor numa foto com fundo colorido de propósito.
 */
export function ganhosDeBranco(fundo, { min = 0.8, max = 1.25 } = {}) {
  const alvo = (fundo.r + fundo.g + fundo.b) / 3
  const lim = (v) => Math.min(max, Math.max(min, v))
  return { r: lim(alvo / Math.max(1, fundo.r)), g: lim(alvo / Math.max(1, fundo.g)), b: lim(alvo / Math.max(1, fundo.b)) }
}

/**
 * Curva de exposição (tabela de 256 valores): leva a luminância do fundo `de` ao valor
 * `para`, linear até lá e com um ombro suave acima, para não estourar os reflexos
 * (o 255 continua 255 e nada acima do fundo é achatado num só valor). Monotônica.
 */
export function curvaDeExposicao(de, para) {
  const lut = new Uint8ClampedArray(256)
  const a = Math.min(254, Math.max(1, de)), b = Math.min(254, Math.max(1, para))
  // Acima do fundo: b + (255 − b) · (1 − (1 − t)^s), com a mesma inclinação da parte
  // linear na emenda (s) e terminando em 255.
  const s = ((b / a) * (255 - a)) / (255 - b)
  for (let v = 0; v < 256; v++) {
    lut[v] = v <= a ? Math.round((v * b) / a) : Math.round(b + (255 - b) * (1 - Math.pow(1 - (v - a) / (255 - a), s)))
  }
  return lut
}

/**
 * Aplica o branco e a exposição a uma cópia da imagem, com `intensidade` de 0 a 1
 * (mistura com a original; 0 = sem correção).
 */
export function corrigirCores(img, { ganhos, lut, intensidade = 1 }) {
  const { dados } = img
  const out = new Uint8ClampedArray(dados.length)
  const k = Math.min(1, Math.max(0, intensidade))
  for (let i = 0; i < dados.length; i += 4) {
    const r = lut[Math.min(255, Math.round(dados[i] * ganhos.r))]
    const g = lut[Math.min(255, Math.round(dados[i + 1] * ganhos.g))]
    const b = lut[Math.min(255, Math.round(dados[i + 2] * ganhos.b))]
    out[i] = dados[i] + (r - dados[i]) * k
    out[i + 1] = dados[i + 1] + (g - dados[i + 1]) * k
    out[i + 2] = dados[i + 2] + (b - dados[i + 2]) * k
    out[i + 3] = dados[i + 3]
  }
  return { largura: img.largura, altura: img.altura, dados: out }
}

/**
 * Máscara grosseira do objeto, sem IA (alternativa A): 1 onde a cor se afasta do fundo
 * mais que o limiar (pelo menos 18 níveis, ou 4× a dispersão da borda). Serve só para
 * achar a caixa do objeto e enquadrar; não recorta nada.
 */
export function mascaraPorDiferenca(img, fundo) {
  const { largura: w, altura: h, dados } = img
  const limiar = Math.max(18, 4 * fundo.dispersao)
  const m = new Float32Array(w * h)
  for (let p = 0, i = 0; p < m.length; p++, i += 4) {
    const d = Math.max(Math.abs(dados[i] - fundo.r), Math.abs(dados[i + 1] - fundo.g), Math.abs(dados[i + 2] - fundo.b))
    m[p] = d > limiar ? 1 : 0
  }
  return m
}

/**
 * A caixa do objeto numa máscara (valores de 0 a 1): a união das regiões conectadas
 * (vizinhança de 8) acima de `limiar` que tenham pelo menos `fracaoDoMaior` da área da
 * maior região e `minPontos` pontos. Pontos soltos (poeira, ruído) ficam de fora; uma
 * parte fina ligada ao corpo (tassel, argola) entra inteira. Coordenadas na escala da
 * máscara; null se não houver objeto.
 */
export function caixaDoObjeto(mascara, w, h, { limiar = 0.5, fracaoDoMaior = 0.01, minPontos = 4 } = {}) {
  const rotulo = new Int32Array(w * h).fill(-1)
  const regioes = []
  const fila = new Int32Array(w * h)
  for (let inicio = 0; inicio < w * h; inicio++) {
    if (rotulo[inicio] >= 0 || !(mascara[inicio] > limiar)) continue
    const r = { area: 0, x0: w, y0: h, x1: 0, y1: 0 }
    const id = regioes.length
    regioes.push(r)
    let ler = 0, escrever = 0
    fila[escrever++] = inicio
    rotulo[inicio] = id
    while (ler < escrever) {
      const p = fila[ler++]
      const x = p % w, y = (p - x) / w
      r.area++
      if (x < r.x0) r.x0 = x
      if (x > r.x1) r.x1 = x
      if (y < r.y0) r.y0 = y
      if (y > r.y1) r.y1 = y
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const q = ny * w + nx
          if (rotulo[q] < 0 && mascara[q] > limiar) { rotulo[q] = id; fila[escrever++] = q }
        }
      }
    }
  }
  if (regioes.length === 0) return null
  const maior = Math.max(...regioes.map((r) => r.area))
  const minimo = Math.max(minPontos, maior * fracaoDoMaior)
  let caixa = null
  for (const r of regioes) {
    if (r.area < minimo) continue
    caixa = caixa
      ? { x0: Math.min(caixa.x0, r.x0), y0: Math.min(caixa.y0, r.y0), x1: Math.max(caixa.x1, r.x1 + 1), y1: Math.max(caixa.y1, r.y1 + 1) }
      : { x0: r.x0, y0: r.y0, x1: r.x1 + 1, y1: r.y1 + 1 }
  }
  return caixa
}

/**
 * O enquadramento (na escala da foto): a caixa do objeto ocupa o quadro menos a margem
 * (fração de cada lado) na dimensão que limita, centrada, na proporção dada
 * (largura/altura). Pode sair da foto; aí a página completa com a cor do fundo.
 * `ajuste` = { zoom, dx, dy } (zoom > 1 aproxima; dx e dy em fração do quadro).
 */
export function enquadramento(caixa, { proporcao = 1, margem = 0.08, ajuste = { zoom: 1, dx: 0, dy: 0 } } = {}) {
  const cw = caixa.x1 - caixa.x0, ch = caixa.y1 - caixa.y0
  const util = Math.max(0.05, 1 - 2 * margem)
  let w = Math.max(cw / util, (ch / util) * proporcao)
  let h = w / proporcao
  w /= ajuste.zoom ?? 1; h /= ajuste.zoom ?? 1
  const cx = (caixa.x0 + caixa.x1) / 2 + (ajuste.dx ?? 0) * w
  const cy = (caixa.y0 + caixa.y1) / 2 + (ajuste.dy ?? 0) * h
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

/** Tamanho da saída: o lado maior até `ladoMaximo`, sem ampliar além do recorte na foto. */
export function tamanhoDaSaida(quadro, proporcao, ladoMaximo = 2000) {
  const lado = Math.min(ladoMaximo, Math.round(Math.max(quadro.w, quadro.h)))
  return proporcao >= 1
    ? { largura: lado, altura: Math.max(1, Math.round(lado / proporcao)) }
    : { largura: Math.max(1, Math.round(lado * proporcao)), altura: lado }
}

/** Entrada do modelo (BiRefNet): 1024×1024, RGB, de 0 a 1, normalizada (ImageNet), NCHW. */
export function entradaDoModelo(img) {
  const { largura: w, altura: h, dados } = img
  const n = w * h
  const t = new Float32Array(3 * n)
  const media = [0.485, 0.456, 0.406], desvio = [0.229, 0.224, 0.225]
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    for (let c = 0; c < 3; c++) t[c * n + p] = (dados[i + c] / 255 - media[c]) / desvio[c]
  }
  return t
}

/** Sigmoide de cada valor (a saída do modelo vem em logits). */
export function sigmoide(logits) {
  const m = new Float32Array(logits.length)
  for (let i = 0; i < logits.length; i++) m[i] = 1 / (1 + Math.exp(-logits[i]))
  return m
}

/**
 * Amostra a máscara do modelo (mw×mh, a foto inteira esticada) no quadro de saída:
 * para cada ponto da saída (W×H), o ponto correspondente da foto (largura×altura da
 * foto) e, nele, a máscara por interpolação bilinear. Fora da foto, 0.
 */
export function mascaraNoQuadro(mascara, mw, mh, foto, quadro, W, H) {
  const out = new Float32Array(W * H)
  const sx = quadro.w / W, sy = quadro.h / H
  const kx = mw / foto.largura, ky = mh / foto.altura
  for (let y = 0; y < H; y++) {
    const fy = quadro.y + (y + 0.5) * sy
    for (let x = 0; x < W; x++) {
      const fx = quadro.x + (x + 0.5) * sx
      if (fx < 0 || fy < 0 || fx >= foto.largura || fy >= foto.altura) continue
      const mx = Math.min(mw - 1, Math.max(0, fx * kx - 0.5)), my = Math.min(mh - 1, Math.max(0, fy * ky - 0.5))
      const x0 = Math.floor(mx), y0 = Math.floor(my), x1 = Math.min(mw - 1, x0 + 1), y1 = Math.min(mh - 1, y0 + 1)
      const ax = mx - x0, ay = my - y0
      const v = (mascara[y0 * mw + x0] * (1 - ax) + mascara[y0 * mw + x1] * ax) * (1 - ay) +
        (mascara[y1 * mw + x0] * (1 - ax) + mascara[y1 * mw + x1] * ax) * ay
      out[y * W + x] = v
    }
  }
  return out
}

/** Desfoque de caixa separável, três passadas (aproxima o gaussiano). */
export function desfocar(valores, w, h, raio) {
  if (raio < 1) return Float32Array.from(valores)
  let a = Float32Array.from(valores), b = new Float32Array(valores.length)
  const r = Math.round(raio)
  for (let passada = 0; passada < 3; passada++) {
    for (let y = 0; y < h; y++) {
      let soma = 0
      for (let x = -r; x <= r; x++) soma += a[y * w + Math.min(w - 1, Math.max(0, x))]
      for (let x = 0; x < w; x++) {
        b[y * w + x] = soma / (2 * r + 1)
        soma += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]
      }
    }
    for (let x = 0; x < w; x++) {
      let soma = 0
      for (let y = -r; y <= r; y++) soma += b[Math.min(h - 1, Math.max(0, y)) * w + x]
      for (let y = 0; y < h; y++) {
        a[y * w + x] = soma / (2 * r + 1)
        soma += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]
      }
    }
  }
  return a
}

/**
 * A sombra suave sob o objeto: a máscara deslocada para baixo e desfocada, de 0 a 1.
 * `deslocamento` e `raio` em fração da altura da saída.
 */
export function sombraDaMascara(alfa, w, h, { deslocamento = 0.015, raio = 0.02 } = {}) {
  const d = Math.round(h * deslocamento)
  const deslocada = new Float32Array(w * h)
  for (let y = d; y < h; y++) deslocada.set(alfa.subarray((y - d) * w, (y - d + 1) * w), y * w)
  return desfocar(deslocada, w, h, Math.max(1, h * raio))
}

/**
 * Compõe o objeto (imagem do quadro) sobre o fundo padrão: saída = objeto × alfa +
 * fundo × (1 − alfa), com a sombra escurecendo só o fundo. Onde alfa = 1, o ponto do
 * objeto sai intacto.
 * @param {{ largura: number, altura: number, dados: Uint8ClampedArray }} objeto
 * @param {Float32Array} alfa
 * @param {{ r: number, g: number, b: number }} fundo
 * @param {{ sombra?: Float32Array | null, opacidade?: number }} [opcoes]
 */
export function compor(objeto, alfa, fundo, { sombra = null, opacidade = 0.22 } = {}) {
  const { largura: w, altura: h, dados } = objeto
  const out = new Uint8ClampedArray(w * h * 4)
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const a = Math.min(1, Math.max(0, alfa[p]))
    const s = sombra ? 1 - opacidade * Math.min(1, sombra[p]) : 1
    out[i] = dados[i] * a + fundo.r * s * (1 - a)
    out[i + 1] = dados[i + 1] * a + fundo.g * s * (1 - a)
    out[i + 2] = dados[i + 2] * a + fundo.b * s * (1 - a)
    out[i + 3] = 255
  }
  return { largura: w, altura: h, dados: out }
}

/**
 * Os parâmetros que a foto de referência define: proporção (arredondada para a mais
 * próxima entre as comuns), cor e luminância do fundo e a margem do objeto.
 */
export function parametrosDaReferencia(img) {
  const fundo = corDoFundo(img)
  const caixa = caixaDoObjeto(mascaraPorDiferenca(img, fundo), img.largura, img.altura)
  const p = img.largura / img.altura
  const comuns = [1, 4 / 5, 3 / 4, 4 / 3, 5 / 4]
  const proporcao = comuns.reduce((m, c) => (Math.abs(c - p) < Math.abs(m - p) ? c : m), comuns[0])
  let margem = 0.08
  if (caixa) {
    const mx = Math.min(caixa.x0, img.largura - caixa.x1) / img.largura
    const my = Math.min(caixa.y0, img.altura - caixa.y1) / img.altura
    margem = Math.min(0.3, Math.max(0.02, Math.min(mx, my)))
  }
  return { proporcao, fundo: { r: Math.round(fundo.r), g: Math.round(fundo.g), b: Math.round(fundo.b) }, luminancia: Math.round(luminancia(fundo.r, fundo.g, fundo.b)), margem }
}

/** Percentil `p` (0 a 1) da luminância, só nos pontos com máscara > 0,5 (ou em todos). */
export function percentilDaLuminancia(img, mascara, p) {
  const { dados } = img
  const hist = new Uint32Array(256)
  let n = 0
  for (let q = 0, i = 0; i < dados.length; q++, i += 4) {
    if (mascara && !(mascara[q] > 0.5)) continue
    hist[Math.min(255, Math.round(luminancia(dados[i], dados[i + 1], dados[i + 2])))]++
    n++
  }
  if (n === 0) return 255
  let acumulado = 0
  for (let v = 0; v < 256; v++) { acumulado += hist[v]; if (acumulado >= p * n) return v }
  return 255
}

/**
 * O ajuste de cor de A (e da peça em B), conforme a foto:
 *   - "fundo claro": fundo claro e liso (luminância ≥ 200, dispersão ≤ 12): o branco
 *     pelo fundo e o fundo levado ao alvo (curva com ombro);
 *   - "conservador": nos outros casos (fundo escuro, colorido ou com textura, como mesa
 *     ou tecido), sem mexer no branco (o fundo não é referência de neutro) e clareando
 *     pela própria peça: o percentil 98 da luminância dela vai a ~235, com ganho entre
 *     1 e 1,6, para não lavar a peça. Com `preservarFoto` (A, que mantém o fundo), o
 *     ganho também não deixa o percentil 99 da foto inteira passar de 250: um fundo
 *     mais claro que a peça não estoura.
 * @param {{ largura: number, altura: number, dados: Uint8ClampedArray }} img
 * @param {{ r: number, g: number, b: number, dispersao: number }} fundo
 * @param {{ mascara?: Float32Array | null, luminanciaAlvo?: number, preservarFoto?: boolean }} [opcoes]
 * @returns {{ ganhos: { r: number, g: number, b: number }, lut: Uint8ClampedArray, modo: string }}
 */
export function ajusteDeCor(img, fundo, { mascara = null, luminanciaAlvo = 243, preservarFoto = false } = {}) {
  const lumFundo = luminancia(fundo.r, fundo.g, fundo.b)
  if (lumFundo >= 200 && fundo.dispersao <= 12) {
    const ganhos = ganhosDeBranco(fundo)
    return { ganhos, lut: curvaDeExposicao(luminancia(fundo.r * ganhos.r, fundo.g * ganhos.g, fundo.b * ganhos.b), luminanciaAlvo), modo: "fundo claro" }
  }
  const p98 = Math.max(1, percentilDaLuminancia(img, mascara, 0.98))
  let ganho = Math.min(1.6, Math.max(1, 235 / p98))
  let de = p98
  if (preservarFoto) {
    const p99 = Math.max(1, percentilDaLuminancia(img, null, 0.99))
    ganho = Math.min(ganho, Math.max(1, 250 / p99))
    de = p99
  }
  return { ganhos: { r: 1, g: 1, b: 1 }, lut: curvaDeExposicao(de, Math.min(250, de * ganho)), modo: "conservador" }
}

/** A caixa parece de uma peça (nem um ponto, nem a foto inteira)? Entre 0,5% e 85% da área. */
export function caixaPlausivel(caixa, largura, altura) {
  if (!caixa) return false
  const f = ((caixa.x1 - caixa.x0) * (caixa.y1 - caixa.y0)) / (largura * altura)
  return f >= 0.005 && f <= 0.85
}

/**
 * O quadro dentro da foto (para A, que não troca o fundo e não deve completar bordas):
 * reduzido, mantendo a proporção, se for maior que a foto, e deslocado para dentro.
 */
export function dentroDaFoto(quadro, largura, altura) {
  const k = Math.min(1, largura / quadro.w, altura / quadro.h)
  const w = quadro.w * k, h = quadro.h * k
  const cx = quadro.x + quadro.w / 2, cy = quadro.y + quadro.h / 2
  return { x: Math.min(largura - w, Math.max(0, cx - w / 2)), y: Math.min(altura - h, Math.max(0, cy - h / 2)), w, h }
}
