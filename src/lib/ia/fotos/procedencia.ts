/**
 * O que a estrutura de uma imagem diz sobre ela, sem decodificar os pixels (as
 * funções da prova de conceito, poc/imagens-ia/nucleo.mjs). Puras.
 *
 *   - metadadosNaImagem: os metadados que identificariam alguém (EXIF, XMP, IPTC,
 *     comentários, textos do PNG). A foto só vai ao provedor sem nenhum: o preparo
 *     do navegador já os tira, e o servidor confere de novo;
 *   - semMetadadosNoJpeg: o JPEG sem esses segmentos, que o servidor retira antes da
 *     conferência (o do Safari sai do navegador com um Exif técnico);
 *   - dimensoesDaImagem: a largura e a altura pelo cabeçalho, para o servidor conferir
 *     o lado máximo de que a reserva depende;
 *   - procedenciaNaImagem: o manifesto C2PA que a OpenAI grava no resultado. Não
 *     valida a assinatura; diz se o manifesto está lá e se cita a OpenAI. É a
 *     segunda forma de reconhecer uma imagem gerada ao salvar o produto (a primeira
 *     é a impressão digital registrada na geração, §5.7, ponto 4).
 */
import { tipoPelosBytes } from "@/lib/catalogo/imagens"

/** O trecho como texto (em pedaços: um manifesto pode ter dezenas de KB). */
function ascii(b: Uint8Array, i: number, n: number): string {
  const fim = Math.min(b.length, i + Math.max(0, n))
  let s = ""
  for (let k = Math.max(0, i); k < fim; k += 0x8000) s += String.fromCharCode(...b.subarray(k, Math.min(fim, k + 0x8000)))
  return s
}
const u32be = (b: Uint8Array, i: number) => (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0
const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0)
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8)
const u24le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16)
const u32le = (b: Uint8Array, i: number) => ((b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16) | ((b[i + 3] ?? 0) << 24)) >>> 0

/** Percorre os blocos de um PNG (a partir da assinatura) ou de um WebP (RIFF). */
function blocos(b: Uint8Array): { id: string; inicio: number; tamanho: number }[] {
  const tipo = tipoPelosBytes(b)
  const lista: { id: string; inicio: number; tamanho: number }[] = []
  if (tipo === "image/png") {
    for (let i = 8; i + 8 <= b.length && lista.length < 10_000; ) {
      const tamanho = u32be(b, i)
      lista.push({ id: ascii(b, i + 4, 4), inicio: i + 8, tamanho })
      i += 12 + tamanho
    }
  } else if (tipo === "image/webp") {
    for (let i = 12; i + 8 <= b.length && lista.length < 10_000; ) {
      const tamanho = u32le(b, i + 4)
      lista.push({ id: ascii(b, i, 4), inicio: i + 8, tamanho })
      i += 8 + tamanho + (tamanho % 2)
    }
  } else if (tipo === "image/jpeg") {
    for (let i = 2; i + 4 <= b.length && b[i] === 0xff && lista.length < 10_000; ) {
      const m = b[i + 1] ?? 0
      if (m === 0xd9 || m === 0xda) break
      const tamanho = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)
      lista.push({ id: `APP${m.toString(16)}`, inicio: i + 4, tamanho: Math.max(0, tamanho - 2) })
      i += 2 + tamanho
    }
  }
  return lista
}

export function metadadosNaImagem(b: Uint8Array): string[] {
  const achados = new Set<string>()
  for (const k of blocos(b)) {
    if (k.id === "APPe1") achados.add(ascii(b, k.inicio, 4) === "Exif" ? "exif" : "xmp")
    else if (k.id === "APPed") achados.add("iptc")
    else if (k.id === "APPfe") achados.add("comentario")
    else if (k.id === "EXIF" || k.id === "eXIf") achados.add("exif")
    else if (k.id === "XMP ") achados.add("xmp")
    else if (k.id === "tEXt" || k.id === "iTXt" || k.id === "zTXt") achados.add("texto")
    else if (k.id === "tIME") achados.add("data")
  }
  return [...achados]
}

/** Os marcadores de quadro do JPEG (SOF0 a SOF15, menos DHT, JPG e DAC), que trazem as dimensões. */
const QUADROS_DO_JPEG = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

/**
 * A largura e a altura pelo cabeçalho, sem decodificar: o IHDR do PNG; o VP8X, o VP8 e o
 * VP8L do WebP; os quadros (SOF) do JPEG antes dos dados da imagem. Com mais de um
 * candidato, vale o maior de cada lado (a conta fica por cima). Sem nenhum legível ou com
 * um lado zerado, null: o servidor recusa.
 */
export function dimensoesDaImagem(b: Uint8Array): { largura: number; altura: number } | null {
  const tipo = tipoPelosBytes(b)
  const achadas: [number, number][] = []
  for (const k of blocos(b)) {
    const i = k.inicio
    if (tipo === "image/png" && k.id === "IHDR" && k.tamanho >= 8) achadas.push([u32be(b, i), u32be(b, i + 4)])
    else if (tipo === "image/webp" && k.id === "VP8X" && k.tamanho >= 10) achadas.push([1 + u24le(b, i + 4), 1 + u24le(b, i + 7)])
    else if (tipo === "image/webp" && k.id === "VP8 " && k.tamanho >= 10 && b[i + 3] === 0x9d && b[i + 4] === 0x01 && b[i + 5] === 0x2a)
      achadas.push([u16le(b, i + 6) & 0x3fff, u16le(b, i + 8) & 0x3fff])
    else if (tipo === "image/webp" && k.id === "VP8L" && k.tamanho >= 5 && b[i] === 0x2f) {
      const v = u32le(b, i + 1)
      achadas.push([(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1])
    } else if (tipo === "image/jpeg" && k.tamanho >= 5 && QUADROS_DO_JPEG.has(parseInt(k.id.slice(3), 16)))
      achadas.push([u16be(b, i + 3), u16be(b, i + 1)])
  }
  if (achadas.length === 0) return null
  const largura = Math.max(...achadas.map(([l]) => l))
  const altura = Math.max(...achadas.map(([, a]) => a))
  return largura > 0 && altura > 0 ? { largura, altura } : null
}

/** Os segmentos de metadados do JPEG: APP1 (Exif e XMP), APP13 (IPTC) e comentários. */
const SEGMENTOS_DE_METADADOS = new Set([0xe1, 0xed, 0xfe])

/**
 * O JPEG sem os segmentos de metadados, com todo o resto byte a byte (o perfil de cor,
 * APP2, as tabelas e os dados da imagem). O Safari, e todo navegador do iOS (todos usam
 * o WebKit), não grava WebP no canvas: o JPEG dele sai do ImageIO com um Exif técnico
 * (espaço de cor e dimensões) e um IPTC vazio, sem nada de quem fotografou, que a
 * conferência recusaria. Com uma estrutura inesperada antes dos dados da imagem, devolve
 * os bytes como vieram, e a conferência decide.
 */
export function semMetadadosNoJpeg(b: Uint8Array): Uint8Array {
  if (tipoPelosBytes(b) !== "image/jpeg") return b
  const partes: Uint8Array[] = [b.subarray(0, 2)]
  let retirados = 0
  for (let i = 2; ; ) {
    if (i + 4 > b.length || b[i] !== 0xff) return b
    const m = b[i + 1] ?? 0
    if (m === 0xda) {
      partes.push(b.subarray(i))
      break
    }
    // Fim, reinício ou preenchimento antes dos dados da imagem: inesperado.
    if (m === 0xd9 || m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) return b
    const tamanho = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)
    if (tamanho < 2 || i + 2 + tamanho > b.length) return b
    if (SEGMENTOS_DE_METADADOS.has(m)) retirados++
    else partes.push(b.subarray(i, i + 2 + tamanho))
    i += 2 + tamanho
  }
  if (retirados === 0) return b
  const saida = new Uint8Array(partes.reduce((n, p) => n + p.length, 0))
  let j = 0
  for (const p of partes) {
    saida.set(p, j)
    j += p.length
  }
  return saida
}

export function procedenciaNaImagem(b: Uint8Array): { c2pa: boolean; openai: boolean } {
  const manifestos = blocos(b).filter((k) => k.id === "caBX" || k.id === "C2PA" || (k.id === "APPeb" && ascii(b, k.inicio, k.tamanho).includes("c2pa")))
  return { c2pa: manifestos.length > 0, openai: manifestos.some((k) => ascii(b, k.inicio, k.tamanho).includes("OpenAI")) }
}
