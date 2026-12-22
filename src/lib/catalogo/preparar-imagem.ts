/**
 * Preparação da foto no navegador, antes do envio (2026-12-22; camada 1 de
 * src/lib/catalogo/imagens.ts): o lado maior vai a até LADO_MAXIMO px (sem
 * ampliar), e a imagem é gravada de novo em WebP (ou JPEG, com fundo branco no
 * lugar da transparência, onde o navegador não grava WebP). Gravar de novo tira
 * os metadados da câmera. Se o arquivo passar de IMAGEM_ALVO_BYTES, a qualidade
 * e depois o tamanho baixam aos poucos. Só no navegador (canvas).
 */
import { IMAGEM_ALVO_BYTES, IMAGEM_MAXIMA_BYTES, LADO_MAXIMO, dimensoesReduzidas } from "./imagens"

export type ImagemPreparada = { ok: true; file: File; largura: number; altura: number } | { ok: false; erro: string }

const QUALIDADES = [0.86, 0.78, 0.7]

function canvasCom(largura: number, altura: number): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = largura
  c.height = altura
  return c
}

function gravar(c: HTMLCanvasElement, tipo: string, qualidade: number): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, tipo, qualidade))
}

/** Desenha a imagem nas dimensões dadas; com fundo branco, para JPEG (sem transparência). */
function desenhar(img: ImageBitmap, largura: number, altura: number, fundoBranco: boolean): HTMLCanvasElement {
  const c = canvasCom(largura, altura)
  const ctx = c.getContext("2d")
  if (!ctx) throw new Error("sem canvas")
  if (fundoBranco) {
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, largura, altura)
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, 0, 0, largura, altura)
  return c
}

async function codificar(img: ImageBitmap, largura: number, altura: number): Promise<Blob | null> {
  // WebP primeiro; o navegador que não grava WebP devolve PNG, e aí vai JPEG.
  let tela = desenhar(img, largura, altura, false)
  let tipo = "image/webp"
  let ultimo: Blob | null = null
  for (const q of QUALIDADES) {
    const b = await gravar(tela, tipo, q)
    if (!b) return null
    if (b.type !== tipo) {
      tipo = "image/jpeg"
      tela = desenhar(img, largura, altura, true)
      const j = await gravar(tela, tipo, q)
      if (!j) return null
      ultimo = j
    } else {
      ultimo = b
    }
    if (ultimo.size <= IMAGEM_ALVO_BYTES) return ultimo
  }
  return ultimo
}

const nomeBase = (nome: string) => (nome.replace(/\.[^./\\]*$/, "").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "imagem").slice(0, 60)

export async function prepararImagem(file: File): Promise<ImagemPreparada> {
  const rotulo = `"${file.name.slice(0, 80)}"`
  let img: ImageBitmap
  try {
    img = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    return { ok: false, erro: `Não deu para abrir a imagem ${rotulo}. Use JPG, PNG ou WEBP.` }
  }
  try {
    let { largura, altura } = dimensoesReduzidas(img.width, img.height, LADO_MAXIMO)
    // Ainda grande depois das qualidades: o lado diminui (até 3 vezes, 80% de cada vez).
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const blob = await codificar(img, largura, altura)
      if (!blob) return { ok: false, erro: `Não deu para preparar a imagem ${rotulo}. Tente outra.` }
      if (blob.size <= IMAGEM_ALVO_BYTES || (tentativa === 3 && blob.size <= IMAGEM_MAXIMA_BYTES)) {
        const ext = blob.type === "image/webp" ? "webp" : "jpg"
        return { ok: true, file: new File([blob], `${nomeBase(file.name)}.${ext}`, { type: blob.type }), largura, altura }
      }
      largura = Math.max(1, Math.round(largura * 0.8))
      altura = Math.max(1, Math.round(altura * 0.8))
    }
    return { ok: false, erro: `A imagem ${rotulo} continuou grande demais depois de reduzida. Tente outra.` }
  } finally {
    img.close()
  }
}
