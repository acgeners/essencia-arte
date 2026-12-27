import { describe, expect, it } from "vitest"
import {
  CHAVES_DO_PEDIDO, LIMITES, MODELO, PRECOS, SAIDA_1024, TEXTO_GENERICO, TEXTO_ORIGINAL, VARIANTES,
  classificarFalha, contaComoChamada, corpoDoPedido, custoContabilizado, custoDoUso, estimativaConservadora,
  formatoDeChave, jaGerada, lerResposta, metadadosNaImagem, passouDaEstimativa, podeChamar, situacao, temMedida,
  tipoDaImagem,
} from "../../poc/imagens-ia/nucleo.mjs"
import { enderecoPermitido, mensagem } from "../../poc/imagens-ia/provedores.mjs"

// Prova de conceito da edição generativa (poc/imagens-ia): contas do teto, montagem do
// pedido e verificação de metadados. Nenhum teste usa a rede.

const bytes = (...partes: Array<number[] | string>) =>
  new Uint8Array(partes.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)))
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]

type Chamada = { estado: string; custoEstimado?: number; custoReal?: number | null; foto?: number; variante?: string; uso?: unknown }

describe("poc imagens-ia: textos e parâmetros", () => {
  it("o texto original é o do teste no ChatGPT, e o genérico só troca a lista do que preservar", () => {
    expect(TEXTO_ORIGINAL).toContain("corrente e pompom")
    expect(TEXTO_GENERICO).not.toContain("pompom")
    expect(TEXTO_GENERICO).toContain("transparências e acessórios")
    expect(TEXTO_GENERICO.replace(/Preserve exatamente[^.]*\./, "")).toBe(TEXTO_ORIGINAL.replace(/Preserve exatamente[^.]*\./, ""))
  })

  it("as variantes são uma lista fechada, com o modelo de edição precisa", () => {
    expect(MODELO).toBe("gpt-image-2.6-sunburst")
    expect(Object.keys(VARIANTES)).toEqual(["padrao", "complexidade-baixa", "1536x1536"])
    expect(VARIANTES.padrao).toEqual({ size: "1024x1024", quality: "high" })
    expect(LIMITES).toEqual({ chamadas: 13, dolares: 3 })
  })
})

describe("poc imagens-ia: custos", () => {
  it("custo pelo uso: texto, imagem de entrada e saída, cada um no seu preço", () => {
    const c = custoDoUso({ input_tokens: 1300, input_tokens_details: { text_tokens: 300, image_tokens: 1000 }, output_tokens: 1756 })
    expect(c).toBeCloseTo((300 * PRECOS.textoEntrada + 1000 * PRECOS.imagemEntrada + 1756 * PRECOS.imagemSaida) / 1e6, 10)
    expect(custoDoUso(null)).toBeNull()
  })

  it("sem o detalhe da entrada, tudo é cobrado como imagem (o preço mais alto)", () => {
    expect(custoDoUso({ input_tokens: 2000, output_tokens: 0 })).toBeCloseTo((2000 * PRECOS.imagemEntrada) / 1e6, 10)
  })

  it("estimativa sem medidas: saída publicada x2, foto de 10 mil tokens, texto de mil", () => {
    const e = estimativaConservadora("padrao")
    expect(e.tokens).toEqual({ saida: 2 * SAIDA_1024.high, imagemEntrada: 10_000, textoEntrada: 1_000 })
    expect(e.dolares).toBeCloseTo(0.19036, 5)
  })

  it("o quadrado de 1536 escala pela área antes da margem", () => {
    expect(estimativaConservadora("1536x1536").tokens.saida).toBe(Math.ceil(SAIDA_1024.high * 2.25 * 2))
  })

  it("com medidas maiores que as premissas, a estimativa sobe (1,5 vez o maior medido)", () => {
    const uso = { input_tokens: 30_300, input_tokens_details: { text_tokens: 300, image_tokens: 30_000 }, output_tokens: 5_000 }
    const e = estimativaConservadora("padrao", [{ uso }])
    expect(e.tokens).toEqual({ saida: 7_500, imagemEntrada: 45_000, textoEntrada: 1_000 })
  })

  it("o plano inteiro cabe no teto mesmo no pior caso: 12 chamadas de 1024 e uma de 1536", () => {
    const total = 12 * estimativaConservadora("padrao").dolares + estimativaConservadora("1536x1536").dolares
    expect(total).toBeLessThan(LIMITES.dolares)
  })
})

describe("poc imagens-ia: teto", () => {
  const concluida = (custo: number): Chamada => ({ estado: "concluida", custoEstimado: 0.19, custoReal: custo })

  it("concluída pesa o custo real; incerta, recusada e interrompida pesam o pior caso", () => {
    expect(custoContabilizado(concluida(0.06))).toBe(0.06)
    for (const estado of ["incerta", "recusada", "reservada", "concluida_sem_uso"]) {
      expect(custoContabilizado({ estado, custoEstimado: 0.19 })).toBe(0.19)
    }
    expect(custoContabilizado({ estado: "concluida", custoEstimado: 0.19, custoReal: null })).toBe(0.19)
  })

  it("credencial recusada e pedido não enviado não pesam nem contam como chamada", () => {
    for (const estado of ["sem_cobranca", "nao_enviada"]) {
      expect(custoContabilizado({ estado, custoEstimado: 0.19 })).toBe(0)
      expect(contaComoChamada({ estado })).toBe(false)
    }
  })

  it("a situação separa o custo real do pior caso pendente", () => {
    const s = situacao([concluida(0.06), { estado: "incerta", custoEstimado: 0.19 }, { estado: "sem_cobranca", custoEstimado: 0.19 }])
    expect(s.chamadas).toBe(2)
    expect(s.custoReal).toBeCloseTo(0.06, 10)
    expect(s.piorCasoPendente).toBeCloseTo(0.19, 10)
    expect(s.restante).toBeCloseTo(3 - 0.25, 10)
  })

  it("a próxima só sai se o comprometido mais a estimativa dela couber no teto", () => {
    const quase = [concluida(2.7)]
    expect(podeChamar(quase, 0.29).ok).toBe(true)
    expect(podeChamar(quase, 0.31).ok).toBe(false)
    expect(podeChamar([{ estado: "incerta", custoEstimado: 2.9 }], 0.19).ok).toBe(false)
  })

  it("para na 13ª chamada, mesmo com dinheiro sobrando", () => {
    const treze = Array.from({ length: 13 }, () => concluida(0.01))
    const r = podeChamar(treze, 0.19)
    expect(r.ok).toBe(false)
    expect(r.motivo).toContain("13 chamadas")
  })

  it("repetição da mesma foto na mesma variante é detectada (só vai com --nova)", () => {
    const cs = [{ foto: 1, variante: "padrao", estado: "concluida" }, { foto: 2, variante: "padrao", estado: "sem_cobranca" }]
    expect(jaGerada(cs, 1, "padrao")).toBe(true)
    expect(jaGerada(cs, 1, "complexidade-baixa")).toBe(false)
    expect(jaGerada(cs, 2, "padrao")).toBe(false)
  })
})

describe("poc imagens-ia: falhas", () => {
  it("conexão não feita: não enviada; 401 e 403: sem cobrança; outro erro HTTP: recusada; sem resposta: incerta", () => {
    expect(classificarFalha({ codigoDeRede: "ECONNREFUSED" })).toBe("nao_enviada")
    expect(classificarFalha({ codigoDeRede: "ENOTFOUND" })).toBe("nao_enviada")
    expect(classificarFalha({ status: 401 })).toBe("sem_cobranca")
    expect(classificarFalha({ status: 403 })).toBe("sem_cobranca")
    expect(classificarFalha({ status: 400 })).toBe("recusada")
    expect(classificarFalha({ status: 429 })).toBe("recusada")
    expect(classificarFalha({ status: 500 })).toBe("recusada")
    expect(classificarFalha({ codigoDeRede: "TEMPO_ESGOTADO" })).toBe("incerta")
    expect(classificarFalha({ codigoDeRede: "UND_ERR_SOCKET" })).toBe("incerta")
    expect(classificarFalha({})).toBe("incerta")
  })

  it("a mensagem de erro perde o pedaço da chave e fica curta", () => {
    expect(mensagem("Incorrect API key provided: sk-proj-abc*****wxyz. You can find...")).toBe("Incorrect API key provided: sk-…. You can find...")
    expect(mensagem("x".repeat(500))).toHaveLength(300)
  })

  it("o endereço do provedor é a OpenAI ou o próprio computador; nada mais", () => {
    expect(enderecoPermitido(undefined)).toBe("https://api.openai.com/v1")
    expect(enderecoPermitido("http://127.0.0.1:4010/v1")).toBe("http://127.0.0.1:4010/v1")
    expect(() => enderecoPermitido("https://example.com/v1")).toThrow(/não permitido/)
    expect(() => enderecoPermitido("http://localhost:4010/v1")).toThrow(/não permitido/)
    expect(() => enderecoPermitido("https://api.openai.com.evil.test/v1")).toThrow(/não permitido/)
  })
})

describe("poc imagens-ia: pedido e resposta", () => {
  const foto = bytes("RIFF", le32(4), "WEBP")

  it("o pedido tem só as chaves previstas, store false e a foto como data URL (sem nome de arquivo)", () => {
    const c = corpoDoPedido({ imagem: foto, tipo: "image/webp", variante: "padrao", texto: "original" })
    expect(Object.keys(c).every((k) => CHAVES_DO_PEDIDO.includes(k))).toBe(true)
    expect(c).toMatchObject({ model: MODELO, prompt: TEXTO_ORIGINAL, size: "1024x1024", quality: "high", output_format: "png", n: 1, store: false })
    expect(c).not.toHaveProperty("complexity")
    expect(c.images).toEqual([{ image_url: `data:image/webp;base64,${Buffer.from(foto).toString("base64")}` }])
  })

  it("a complexidade só aparece na variante dela; o texto genérico é o padrão das outras peças", () => {
    const c = corpoDoPedido({ imagem: foto, tipo: "image/webp", variante: "complexidade-baixa", texto: "generico" })
    expect(c.complexity).toBe("low")
    expect(c.prompt).toBe(TEXTO_GENERICO)
  })

  it("variante, texto ou tipo desconhecidos são recusados", () => {
    expect(() => corpoDoPedido({ imagem: foto, tipo: "image/webp", variante: "max", texto: "original" })).toThrow()
    expect(() => corpoDoPedido({ imagem: foto, tipo: "image/webp", variante: "padrao", texto: "outro" })).toThrow()
    expect(() => corpoDoPedido({ imagem: foto, tipo: "image/gif", variante: "padrao", texto: "original" })).toThrow()
  })

  it("a resposta precisa trazer a imagem", () => {
    expect(lerResposta({ data: [{ b64_json: "AAA" }], usage: { output_tokens: 1 } })).toMatchObject({ b64: "AAA", uso: { output_tokens: 1 } })
    expect(() => lerResposta({ data: [] })).toThrow(/b64_json/)
  })
})

describe("poc imagens-ia: metadados", () => {
  it("JPEG: acha EXIF, XMP e comentário; sem eles, nada", () => {
    const seg = (m: number, conteudo: string) => [0xff, m, 0, conteudo.length + 2, ...[...conteudo].map((c) => c.charCodeAt(0))]
    const jpeg = (...segs: number[][]) => new Uint8Array([0xff, 0xd8, ...segs.flat(), 0xff, 0xda, 0, 2])
    expect(tipoDaImagem(jpeg())).toBe("image/jpeg")
    expect(metadadosNaImagem(jpeg(seg(0xe1, "Exif\0\0MM"), seg(0xfe, "oi")))).toEqual(["exif", "comentario"])
    expect(metadadosNaImagem(jpeg(seg(0xe1, "http://ns.adobe.com/xap/1.0/")))).toEqual(["xmp"])
    expect(metadadosNaImagem(jpeg(seg(0xe0, "JFIF\0")))).toEqual([])
  })

  it("WebP: acha os blocos EXIF e XMP", () => {
    const bloco = (id: string, n: number) => [...[...id].map((c) => c.charCodeAt(0)), ...le32(n), ...new Array(n + (n % 2)).fill(0)]
    const webp = (...blocos: number[][]) => new Uint8Array([...bytes("RIFF", le32(0), "WEBP"), ...blocos.flat()])
    expect(metadadosNaImagem(webp(bloco("VP8 ", 10)))).toEqual([])
    expect(metadadosNaImagem(webp(bloco("VP8 ", 10), bloco("EXIF", 7), bloco("XMP ", 4)))).toEqual(["exif", "xmp"])
  })

  it("PNG: acha textos, EXIF e data", () => {
    const bloco = (id: string, n: number) => [...be32(n), ...[...id].map((c) => c.charCodeAt(0)), ...new Array(n + 4).fill(0)]
    const png = (...blocos: number[][]) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...blocos.flat()])
    expect(metadadosNaImagem(png(bloco("IHDR", 13), bloco("IDAT", 5)))).toEqual([])
    expect(metadadosNaImagem(png(bloco("IHDR", 13), bloco("tEXt", 6), bloco("eXIf", 8), bloco("tIME", 7)))).toEqual(["texto", "exif", "data"])
  })
})

describe("poc imagens-ia: controles da rodada real", () => {
  it("a primeira chamada medida de cada variante libera as seguintes daquela variante, e só dela", () => {
    const medida = { variante: "padrao", estado: "concluida", uso: { input_tokens: 10, output_tokens: 10 } }
    expect(temMedida([], "padrao")).toBe(false)
    expect(temMedida([{ variante: "padrao", estado: "incerta" }, { variante: "padrao", estado: "concluida_sem_uso" }], "padrao")).toBe(false)
    expect(temMedida([medida], "padrao")).toBe(true)
    expect(temMedida([medida], "1536x1536")).toBe(false)
  })

  it("o custo real acima do reservado é apontado; igual ou abaixo, não", () => {
    expect(passouDaEstimativa({ estado: "concluida", custoEstimado: 0.19, custoReal: 0.2 })).toBe(true)
    expect(passouDaEstimativa({ estado: "concluida", custoEstimado: 0.19, custoReal: 0.19 })).toBe(false)
    expect(passouDaEstimativa({ estado: "concluida", custoEstimado: 0.19, custoReal: 0.07 })).toBe(false)
    expect(passouDaEstimativa({ estado: "incerta", custoEstimado: 0.19 })).toBe(false)
    expect(passouDaEstimativa({ estado: "concluida", custoEstimado: 0.19, custoReal: null })).toBe(false)
  })

  it("o formato da chave: sk- e o resto sem espaços nem aspas", () => {
    expect(formatoDeChave("sk-proj-" + "a".repeat(40))).toBe(true)
    expect(formatoDeChave("sk-test-chave-de-teste-Zq9x")).toBe(true)
    expect(formatoDeChave(undefined)).toBe(false)
    expect(formatoDeChave("")).toBe(false)
    expect(formatoDeChave("sk-curta")).toBe(false)
    expect(formatoDeChave(`"sk-proj-${"a".repeat(40)}"`)).toBe(false)
    expect(formatoDeChave(`sk-proj-${"a".repeat(40)} `)).toBe(false)
    expect(formatoDeChave(`sk-proj-${"a".repeat(20)} ${"b".repeat(20)}`)).toBe(false)
  })
})
