// Prova de conceito do tratamento de imagens (docs/PROPOSTA-FERRAMENTAS-IA.md §5): as
// contas de poc/imagens/processamento.js, com imagens fictícias geradas aqui. A página,
// o recorte e a privacidade: tests/e2e/poc-imagens.mjs.
import { describe, expect, it } from "vitest"
import {
  ajusteDeCor, caixaDoObjeto, caixaPlausivel, compor, corDoFundo, corrigirCores, curvaDeExposicao, dentroDaFoto, enquadramento,
  entradaDoModelo, ganhosDeBranco, luminancia, mascaraNoQuadro, mascaraPorDiferenca, parametrosDaReferencia, percentilDaLuminancia,
  sombraDaMascara, tamanhoDaSaida,
} from "../../poc/imagens/processamento.js"

type Img = { largura: number; altura: number; dados: Uint8ClampedArray }

/** Fundo com dominante quente e um pouco de ruído; um retângulo de outra cor. */
function foto(w: number, h: number, fundo = [226, 210, 192], obj = { x0: 0.4, y0: 0.3, x1: 0.7, y1: 0.8, cor: [60, 120, 200] }): Img {
  const dados = new Uint8ClampedArray(w * h * 4)
  let semente = 7
  const ruido = () => ((semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 6
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const dentro = x >= obj.x0 * w && x < obj.x1 * w && y >= obj.y0 * h && y < obj.y1 * h
      const c = dentro ? obj.cor : fundo
      dados[i] = c[0]! + ruido(); dados[i + 1] = c[1]! + ruido(); dados[i + 2] = c[2]! + ruido(); dados[i + 3] = 255
    }
  }
  return { largura: w, altura: h, dados }
}
const ponto = (img: Img, x: number, y: number): [number, number, number] => {
  const i = (y * img.largura + x) * 4
  return [img.dados[i]!, img.dados[i + 1]!, img.dados[i + 2]!]
}

describe("poc imagens: fundo, branco e exposição (A)", () => {
  const img = foto(400, 300)
  const fundo = corDoFundo(img)
  it("a cor do fundo vem da borda, sem o objeto, com dispersão pequena", () => {
    expect(Math.abs(fundo.r - 226)).toBeLessThan(2)
    expect(Math.abs(fundo.g - 210)).toBeLessThan(2)
    expect(Math.abs(fundo.b - 192)).toBeLessThan(2)
    expect(fundo.dispersao).toBeLessThan(3)
  })
  it("os ganhos deixam o fundo neutro e ficam dentro dos limites", () => {
    const g = ganhosDeBranco(fundo)
    const [r, gg, b] = [fundo.r * g.r, fundo.g * g.g, fundo.b * g.b]
    expect(Math.max(r, gg, b) - Math.min(r, gg, b)).toBeLessThan(1)
    const forte = ganhosDeBranco({ r: 250, g: 120, b: 120, dispersao: 0 })
    expect(forte.r).toBeGreaterThanOrEqual(0.8)
    expect(forte.g).toBeLessThanOrEqual(1.25)
  })
  it("a curva leva o fundo ao alvo, é monotônica e não estoura os reflexos", () => {
    const lut = curvaDeExposicao(200, 243)
    expect(lut[0]).toBe(0)
    expect(lut[255]).toBe(255)
    expect(Math.abs(lut[200]! - 243)).toBeLessThanOrEqual(1)
    for (let v = 1; v < 256; v++) expect(lut[v]!).toBeGreaterThanOrEqual(lut[v - 1]!)
    // Acima do fundo ainda há tons distintos (o reflexo não vira uma mancha branca).
    expect(new Set(Array.from(lut.slice(201))).size).toBeGreaterThan(8)
    // Escurecer também funciona.
    const escurece = curvaDeExposicao(250, 230)
    expect(Math.abs(escurece[250]! - 230)).toBeLessThanOrEqual(1)
    for (let v = 1; v < 256; v++) expect(escurece[v]!).toBeGreaterThanOrEqual(escurece[v - 1]!)
  })
  it("corrigir: o fundo fica neutro e no alvo; intensidade 0 não muda nada", () => {
    const g = ganhosDeBranco(fundo)
    const de = luminancia(fundo.r * g.r, fundo.g * g.g, fundo.b * g.b)
    const c = corrigirCores(img, { ganhos: g, lut: curvaDeExposicao(de, 243), intensidade: 1 })
    const [r, gg, b] = ponto(c, 5, 5)
    expect(Math.max(r, gg, b) - Math.min(r, gg, b)).toBeLessThan(8)
    expect(Math.abs(luminancia(r, gg, b) - 243)).toBeLessThan(6)
    const nada = corrigirCores(img, { ganhos: g, lut: curvaDeExposicao(de, 243), intensidade: 0 })
    expect(Array.from(nada.dados)).toEqual(Array.from(img.dados))
  })
})

describe("poc imagens: caixa e enquadramento", () => {
  const img = foto(400, 300)
  const fundo = corDoFundo(img)
  it("a caixa do objeto, ignorando pontos soltos", () => {
    const m = mascaraPorDiferenca(img, fundo)
    m[10 * 400 + 10] = 1 // poeira
    m[290 * 400 + 390] = 1
    const c = caixaDoObjeto(m, 400, 300)!
    expect(c).toEqual({ x0: 160, y0: 90, x1: 280, y1: 240 })
    expect(caixaDoObjeto(new Float32Array(400 * 300), 400, 300)).toBeNull()
  })
  it("uma parte fina ligada ao corpo (o tassel) entra inteira na caixa", () => {
    const w = 200, h = 200
    const m = new Float32Array(w * h)
    for (let y = 40; y < 100; y++) for (let x = 60; x < 140; x++) m[y * w + x] = 1 // corpo
    for (let y = 100; y < 180; y++) m[y * w + 100] = 1 // fio de 1 ponto de largura
    m[5 * w + 5] = 1 // poeira
    expect(caixaDoObjeto(m, w, h)).toEqual({ x0: 60, y0: 40, x1: 140, y1: 180 })
  })
  it("o quadro respeita a proporção, a margem e o centro; o ajuste aproxima e move", () => {
    const caixa = { x0: 160, y0: 90, x1: 280, y1: 240 } // 120 × 150
    const q = enquadramento(caixa, { proporcao: 1, margem: 0.1 })
    expect(q.w).toBeCloseTo(q.h, 6)
    expect(150 / q.h).toBeCloseTo(0.8, 6) // a altura limita: o objeto ocupa 80%
    expect(q.x + q.w / 2).toBeCloseTo(220, 6)
    expect(q.y + q.h / 2).toBeCloseTo(165, 6)
    const retrato = enquadramento(caixa, { proporcao: 0.8, margem: 0.1 })
    expect(retrato.w / retrato.h).toBeCloseTo(0.8, 6)
    const perto = enquadramento(caixa, { proporcao: 1, margem: 0.1, ajuste: { zoom: 2, dx: 0.1, dy: 0 } })
    expect(perto.w).toBeCloseTo(q.w / 2, 6)
    expect(perto.x + perto.w / 2).toBeCloseTo(220 + 0.1 * perto.w, 6)
  })
  it("a saída tem no máximo 2.000 px e não amplia além do recorte", () => {
    expect(tamanhoDaSaida({ x: 0, y: 0, w: 3000, h: 3000 }, 1)).toEqual({ largura: 2000, altura: 2000 })
    expect(tamanhoDaSaida({ x: 0, y: 0, w: 900, h: 1125 }, 0.8)).toEqual({ largura: 900, altura: 1125 })
    expect(tamanhoDaSaida({ x: 0, y: 0, w: 4000, h: 3000 }, 4 / 3)).toEqual({ largura: 2000, altura: 1500 })
  })
  it("a referência dá a proporção comum mais próxima, a cor do fundo e a margem", () => {
    const ref = foto(500, 400, [245, 244, 242], { x0: 0.2, y0: 0.15, x1: 0.8, y1: 0.85, cor: [30, 30, 30] })
    const p = parametrosDaReferencia(ref)
    expect(p.proporcao).toBe(5 / 4)
    expect(Math.abs(p.fundo.r - 245)).toBeLessThanOrEqual(2)
    expect(p.margem).toBeCloseTo(0.15, 2)
  })
})

describe("poc imagens: recorte e composição (B)", () => {
  it("entrada do modelo: NCHW normalizada", () => {
    const img = { largura: 2, altura: 1, dados: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]) }
    const t = entradaDoModelo(img)
    expect(t.length).toBe(6)
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 5) // R do primeiro ponto
    expect(t[3]).toBeCloseTo((1 - 0.456) / 0.224, 5) // G do segundo ponto
  })
  it("a máscara no quadro: a foto inteira dá a mesma máscara; fora da foto, 0", () => {
    const m = new Float32Array(16 * 16)
    for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) m[y * 16 + x] = 1
    const igual = mascaraNoQuadro(m, 16, 16, { largura: 64, altura: 64 }, { x: 0, y: 0, w: 64, h: 64 }, 16, 16)
    expect(Array.from(igual)).toEqual(Array.from(m))
    const fora = mascaraNoQuadro(m, 16, 16, { largura: 64, altura: 64 }, { x: -64, y: 0, w: 64, h: 64 }, 16, 16)
    expect(fora.every((v) => v === 0)).toBe(true)
  })
  it("compor: onde alfa = 1, o objeto sai intacto; onde 0, o fundo (com a sombra só nele)", () => {
    const objeto = { largura: 3, altura: 1, dados: new Uint8ClampedArray([10, 20, 30, 255, 10, 20, 30, 255, 10, 20, 30, 255]) }
    const alfa = new Float32Array([1, 0, 0.5])
    const sombra = new Float32Array([1, 1, 0])
    const out = compor(objeto, alfa, { r: 200, g: 200, b: 200 }, { sombra, opacidade: 0.25 })
    expect(Array.from(out.dados.slice(0, 3))).toEqual([10, 20, 30])
    expect(Array.from(out.dados.slice(4, 7))).toEqual([150, 150, 150])
    expect(Array.from(out.dados.slice(8, 11))).toEqual([105, 110, 115])
  })
  it("a sombra fica abaixo do objeto", () => {
    const w = 60, h = 60
    const alfa = new Float32Array(w * h)
    for (let y = 20; y < 40; y++) for (let x = 20; x < 40; x++) alfa[y * w + x] = 1
    const s = sombraDaMascara(alfa, w, h, { deslocamento: 0.1, raio: 0.05 })
    const soma = (y0: number, y1: number) => { let t = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) t += s[y * w + x]!; return t }
    expect(soma(40, 52)).toBeGreaterThan(soma(8, 20) * 3)
  })
})

describe("poc imagens: fotos com fundo escuro ou com textura (as do catálogo)", () => {
  it("fundo claro e liso: branco pelo fundo e o fundo levado ao alvo", () => {
    const img = foto(300, 200, [236, 230, 222])
    const a = ajusteDeCor(img, corDoFundo(img))
    expect(a.modo).toBe("fundo claro")
    expect(a.ganhos.b).toBeGreaterThan(1)
  })
  it("fundo escuro: conservador, sem mexer no branco e clareando pela peça, com ganho de no máximo 1,6", () => {
    const img = foto(300, 200, [95, 80, 70], { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7, cor: [120, 150, 190] })
    const a = ajusteDeCor(img, corDoFundo(img))
    expect(a.modo).toBe("conservador")
    expect(a.ganhos).toEqual({ r: 1, g: 1, b: 1 })
    const p98 = percentilDaLuminancia(img, null, 0.98)
    expect(a.lut[p98]! / p98).toBeLessThanOrEqual(1.6 + 0.01)
    // Nada fica mais escuro, e o fundo escuro não vira branco (o problema do modo "fundo claro" aqui).
    for (let v = 0; v < 256; v++) expect(a.lut[v]!).toBeGreaterThanOrEqual(v)
    expect(a.lut[90]!).toBeLessThan(160)
  })
  it("em A (preservarFoto), um fundo mais claro que a peça não estoura: o percentil 99 da foto fica em até 250", () => {
    const img = foto(300, 200, [205, 200, 195], { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7, cor: [90, 110, 140] })
    const fundo = { ...corDoFundo(img), dispersao: 20 } // fundo com textura: modo conservador
    const soPelaPeca = ajusteDeCor(img, fundo, { mascara: mascaraPorDiferenca(img, corDoFundo(img)) })
    const a = ajusteDeCor(img, fundo, { mascara: mascaraPorDiferenca(img, corDoFundo(img)), preservarFoto: true })
    const p99 = percentilDaLuminancia(img, null, 0.99)
    expect(soPelaPeca.lut[p99]!).toBeGreaterThan(250) // clarear só pela peça estouraria o fundo
    expect(a.lut[p99]!).toBeLessThanOrEqual(251)
    for (let v = 0; v < 256; v++) expect(a.lut[v]!).toBeGreaterThanOrEqual(v)
  })
  it("o percentil usa só a peça quando há máscara", () => {
    const img = foto(100, 100, [20, 20, 20], { x0: 0.4, y0: 0.4, x1: 0.6, y1: 0.6, cor: [200, 200, 200] })
    const m = new Float32Array(100 * 100)
    for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) m[y * 100 + x] = 1
    expect(Math.abs(percentilDaLuminancia(img, m, 0.5) - 200)).toBeLessThanOrEqual(4)
    expect(percentilDaLuminancia(img, null, 0.5)).toBeLessThan(30)
  })
  it("caixa plausível: nem um ponto, nem a foto inteira", () => {
    expect(caixaPlausivel({ x0: 0, y0: 0, x1: 19, y1: 19 }, 1848, 4000)).toBe(false)
    expect(caixaPlausivel({ x0: 0, y0: 0, x1: 1848, y1: 4000 }, 1848, 4000)).toBe(false)
    expect(caixaPlausivel({ x0: 400, y0: 1000, x1: 1400, y1: 3000 }, 1848, 4000)).toBe(true)
    expect(caixaPlausivel(null, 10, 10)).toBe(false)
  })
  it("o quadro de A fica dentro da foto: deslocado e, se preciso, reduzido na mesma proporção", () => {
    const q = dentroDaFoto({ x: -100, y: 50, w: 400, h: 400 }, 1000, 800)
    expect(q).toEqual({ x: 0, y: 50, w: 400, h: 400 })
    const grande = dentroDaFoto({ x: -500, y: -500, w: 5000, h: 5000 }, 1848, 4000)
    expect(grande.w).toBeCloseTo(1848, 6)
    expect(grande.h).toBeCloseTo(1848, 6)
    expect(grande.x).toBe(0)
    expect(grande.y).toBeGreaterThanOrEqual(0)
    expect(grande.y + grande.h).toBeLessThanOrEqual(4000)
  })
})
