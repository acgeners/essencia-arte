// Envio confiável das imagens (2026-12-22; src/lib/catalogo/imagens.ts): o tipo
// pelos bytes, os limites e o envio no servidor, com o Storage simulado. A
// preparação no navegador e o formulário: tests/e2e/painel-imagens.mjs.
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  ENVIO_MAXIMO_BYTES, IMAGEM_MAXIMA_BYTES, IMAGENS_POR_ENVIO, conferirEnvio, conferirImagem, dimensoesReduzidas, tipoPelosBytes,
} from "@/lib/catalogo/imagens"

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]
const WEBP = [...Buffer.from("RIFF"), 0x24, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]
const GIF = [...Buffer.from("GIF89a"), 0, 0, 0, 0, 0, 0]
const TEXTO = [...Buffer.from("<svg xmlns=")]

const sim = vi.hoisted(() => ({ enviados: [] as { caminho: string; tipo: string }[], recusarNo: -1, lancarNo: -1 }))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: async (caminho: string, _f: File, o: { contentType: string }) => {
          const i = sim.enviados.length
          if (i === sim.lancarNo) throw new TypeError("fetch failed")
          if (i === sim.recusarNo) return { data: null, error: { message: "mime type not supported" } }
          sim.enviados.push({ caminho, tipo: o.contentType })
          return { data: { path: caminho }, error: null }
        },
        getPublicUrl: (caminho: string) => ({ data: { publicUrl: `https://exemplo.invalid/storage/v1/object/public/essencia_arte/${caminho}` } }),
      }),
    },
  }),
}))
const { enviarImagens } = await import("@/server/catalogo/imagens")
const arquivo = (nome: string, bytes: number[], tipoInformado = "image/jpeg") => new File([new Uint8Array(bytes)], nome, { type: tipoInformado })

beforeEach(() => {
  Object.assign(sim, { enviados: [], recusarNo: -1, lancarNo: -1 })
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("imagens: o tipo pelos bytes (o tipo e o nome do navegador não valem)", () => {
  it("JPEG, PNG e WebP reconhecidos; GIF, SVG e texto, não", () => {
    expect(tipoPelosBytes(new Uint8Array(JPEG))).toBe("image/jpeg")
    expect(tipoPelosBytes(new Uint8Array(PNG))).toBe("image/png")
    expect(tipoPelosBytes(new Uint8Array(WEBP))).toBe("image/webp")
    expect(tipoPelosBytes(new Uint8Array(GIF))).toBeNull()
    expect(tipoPelosBytes(new Uint8Array(TEXTO))).toBeNull()
    expect(tipoPelosBytes(new Uint8Array([0xff, 0xd8]))).toBeNull()
  })

  it("conferência: vazia, grande demais e outro formato recusados, com o nome na mensagem", () => {
    expect(conferirImagem("a.jpg", 0, new Uint8Array(JPEG))).toEqual({ ok: false, erro: 'A imagem "a.jpg" está vazia.' })
    expect(conferirImagem("a.jpg", IMAGEM_MAXIMA_BYTES + 1, new Uint8Array(JPEG))).toMatchObject({ ok: false, erro: expect.stringMatching(/limite é 3 MB/) })
    expect(conferirImagem("falsa.jpg", 100, new Uint8Array(TEXTO))).toEqual({ ok: false, erro: 'A imagem "falsa.jpg" não é JPG, PNG nem WEBP.' })
    expect(conferirImagem("foto.png", 100, new Uint8Array(WEBP))).toEqual({ ok: true, tipo: "image/webp" })
  })
})

describe("imagens: redução e limite por gravação", () => {
  it("lado maior até 2.000 px, sem ampliar (as dimensões das fotos atuais do catálogo)", () => {
    expect(dimensoesReduzidas(4000, 1848)).toEqual({ largura: 2000, altura: 924 })
    expect(dimensoesReduzidas(1848, 4000)).toEqual({ largura: 924, altura: 2000 })
    expect(dimensoesReduzidas(720, 1280)).toEqual({ largura: 720, altura: 1280 })
    expect(dimensoesReduzidas(851, 1843)).toEqual({ largura: 851, altura: 1843 })
  })

  it("o total das imagens novas e a quantidade numa gravação", () => {
    expect(conferirEnvio([])).toBeNull()
    expect(conferirEnvio([ENVIO_MAXIMO_BYTES])).toBeNull()
    expect(conferirEnvio([ENVIO_MAXIMO_BYTES, 1])).toMatch(/somam 3,5 MB; o limite é 3,5 MB por gravação/)
    expect(conferirEnvio(Array(IMAGENS_POR_ENVIO + 1).fill(10))).toMatch(/limite é 12 por gravação/)
  })
})

describe("imagens: o envio no servidor", () => {
  it("tudo conferido antes do primeiro envio: um arquivo inválido e nada vai ao Storage", async () => {
    const r = await enviarImagens([arquivo("boa.jpg", JPEG), arquivo("falsa.jpg", TEXTO)])
    expect(r).toEqual({ ok: false, erro: 'A imagem "falsa.jpg" não é JPG, PNG nem WEBP. Nada foi gravado.', orfas: [] })
    expect(sim.enviados).toEqual([])
  })

  it("enviadas com o tipo e a extensão dos bytes, não os informados", async () => {
    const r = await enviarImagens([arquivo("foto.jpg", PNG, "image/jpeg"), arquivo("x", WEBP, "")])
    expect(r.ok).toBe(true)
    expect(sim.enviados.map((e) => [e.caminho.replace(/[0-9a-f-]{36}/, "ID"), e.tipo])).toEqual([
      ["products/ID.png", "image/png"], ["products/ID.webp", "image/webp"],
    ])
  })

  it("recusa do Storage no meio: para (a terceira nem vai), com a mensagem; a enviada e a recusada voltam como órfãs certas", async () => {
    sim.recusarNo = 1
    const r = await enviarImagens([arquivo("1.jpg", JPEG), arquivo("2.jpg", JPEG), arquivo("3.jpg", JPEG)])
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.erro).toBe('A imagem "2.jpg" não foi enviada (o armazenamento recusou ou não respondeu). Nada foi gravado: tente de novo.')
      expect(r.orfas).toHaveLength(2)
      expect(r.orfas[0]).toBe(sim.enviados[0]?.caminho)
      expect(r.orfas[1]).toMatch(/^products\/[0-9a-f-]{36}\.jpg$/)
    }
    expect(sim.enviados).toHaveLength(1)
  })

  it("falha de comunicação no envio: o arquivo pode ter sido gravado sem resposta, então o caminho dele também vai para a limpeza", async () => {
    sim.lancarNo = 1
    const r = await enviarImagens([arquivo("1.jpg", JPEG), arquivo("2.jpg", JPEG)])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.orfas).toEqual([sim.enviados[0]?.caminho, expect.stringMatching(/^products\/[0-9a-f-]{36}\.jpg$/)])
  })
})
