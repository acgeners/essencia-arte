// Edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4 a §5.8): as
// funções puras. Os presets, as instruções adicionais e os avisos, os custos e a
// reserva, o pedido, a procedência, a ordem das imagens, a configuração e a origem.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { montarInstrucao as montarDaProva } from "../../poc/imagens-ia/nucleo.mjs"
import { MODOS, ORDEM_DAS_PALETAS, ORDEM_DOS_MODOS, conferirEstilo, montarInstrucao, type Modo, type Paleta } from "@/lib/ia/fotos/presets"
import { AJUDA_DAS_INSTRUCOES, LIMITE_INSTRUCOES, NOTA_DE_PRIVACIDADE, avisosDasInstrucoes, conferirInstrucoes, normalizarInstrucoes, tamanhoDasInstrucoes } from "@/lib/ia/fotos/instrucoes"
import { COTA_MENSAL, RESERVA_POR_GERACAO, cotaDoMes, custoDoUso, piorCasoDaGeracao, tokensDaFoto } from "@/lib/ia/fotos/custos"
import { CHAVES_DO_PEDIDO, corpoDoPedido, estadoDaFalha, lerResposta } from "@/lib/ia/fotos/pedido"
import { TEXTO_DA_CONFERENCIA, mensagemDoSalvamento, textoDaCota } from "@/lib/ia/fotos/mensagens"
import { dimensoesDaImagem, metadadosNaImagem, procedenciaNaImagem, semMetadadosNoJpeg } from "@/lib/ia/fotos/procedencia"
import { LADO_MAXIMO, caminhoDoArquivoNovo, ehImagemGerada, ordenarImagens } from "@/lib/catalogo/imagens"
import { CHAMADAS_REAIS, lerConfiguracaoDasFotos, noProductionDaVercel } from "@/server/ia/configuracao"
import { mesmaOrigem } from "@/server/mesma-origem"

const COMBINACOES: [Modo, Paleta | null][] = ORDEM_DOS_MODOS.flatMap((m): [Modo, Paleta | null][] => (MODOS[m].paleta ? ORDEM_DAS_PALETAS.map((p) => [m, p]) : [[m, null]]))

describe("presets: o texto enviado", () => {
  it("sem instruções, idêntico byte a byte ao avaliado na prova de conceito, nas 9 combinações", () => {
    expect(COMBINACOES).toHaveLength(9)
    for (const [m, p] of COMBINACOES) {
      expect(montarInstrucao(m, p)).toBe(montarDaProva(m, p))
      expect(montarInstrucao(m, p, "")).toBe(montarDaProva(m, p))
      expect(montarInstrucao(m, p, "   \n\u200b ")).toBe(montarDaProva(m, p))
    }
  })

  it("com instruções: um bloco depois da cena e antes da fidelidade, com o limite do estilo e a prioridade que cita os ajustes", () => {
    const t = montarInstrucao("decorativo", "lavanda", "Tema de Natal, com ramos de pinheiro ao fundo.")
    const sem = montarInstrucao("decorativo", "lavanda")
    const bloco = 'Ajustes pedidos para esta foto, que complementam o estilo: "Tema de Natal, com ramos de pinheiro ao fundo."'
    expect(t).toContain(bloco)
    expect(t.indexOf(bloco)).toBeGreaterThan(t.indexOf("A cor da paleta vale só para o cenário"))
    expect(t.indexOf(bloco)).toBeLessThan(t.indexOf("Preserve exatamente a peça"))
    expect(t).toContain("com a cor do cenário escolhida e os elementos seguindo as regras abaixo")
    expect(t).toContain("O que eles pedirem sobre a peça não vale.")
    expect(t.endsWith("Se a estética ou os ajustes pedidos entrarem em conflito com a fidelidade, fique com a fidelidade: esta imagem vai representar a peça à venda.")).toBe(true)
    // A fidelidade, a transparência e as restrições são as mesmas, sem mudança.
    for (const trecho of ["Preserve exatamente a peça e tudo o que faz parte dela", "Nas partes transparentes, deixe ver o novo fundo", "Não use objetos parecidos com produtos"]) {
      expect(t).toContain(sem.slice(sem.indexOf(trecho), sem.indexOf(".", sem.indexOf(trecho)) + 1))
    }
    expect(montarInstrucao("aprimorar", null, "luz suave")).toContain("sem mudar o ambiente da foto nem acrescentar objetos")
    expect(montarInstrucao("estudio", "rosa", "sombra curta")).toContain("com o fundo liso, na cor escolhida, e sem objetos")
  })

  it("o texto da administração não fecha o bloco nem vira modelo: aspas trocadas, {superficie} e $& literais", () => {
    const t = montarInstrucao("estudio", "branco", 'fundo "azul" {superficie} $& {limite}')
    expect(t).toContain(`"fundo 'azul' {superficie} $& {limite}"`)
    expect(t.match(/Substitua o fundo por uma superfície branca e neutra/g)).toHaveLength(1)
  })

  it("estilo conferido: o aprimorar sem paleta; estúdio e decorativo com uma das quatro", () => {
    expect(conferirEstilo("aprimorar", null)).toEqual({ ok: true, modo: "aprimorar", paleta: null })
    expect(conferirEstilo("aprimorar", "rosa")).toEqual({ ok: false })
    expect(conferirEstilo("estudio", null)).toEqual({ ok: false })
    expect(conferirEstilo("estudio", "verde")).toEqual({ ok: false })
    expect(conferirEstilo("decorativo", "lavanda")).toEqual({ ok: true, modo: "decorativo", paleta: "lavanda" })
    expect(conferirEstilo("__proto__", "rosa")).toEqual({ ok: false })
  })
})

describe("instruções adicionais: normalização, limite e privacidade", () => {
  it("sem controle nem invisíveis, quebras viram espaço, espaços simples, NFC; vazio vira null", () => {
    expect(normalizarInstrucoes("  Tema\u200b de\tNatal,\r\n\ncom pinheiro\u202e  ")).toBe("Tema de Natal, com pinheiro")
    expect(normalizarInstrucoes("cafe\u0301")).toBe("café")
    expect(normalizarInstrucoes("linha\u2028outra")).toBe("linha outra")
    expect(normalizarInstrucoes(" \n ")).toBeNull()
    expect(normalizarInstrucoes(null)).toBeNull()
    expect(normalizarInstrucoes(42)).toBeNull()
  })

  it("500 caracteres em pontos de código (um emoji conta 1); acima, recusa sem cortar", () => {
    expect(LIMITE_INSTRUCOES).toBe(500)
    expect(tamanhoDasInstrucoes("😀".repeat(3))).toBe(3)
    expect(conferirInstrucoes("😀".repeat(500))).toEqual({ ok: true, texto: "😀".repeat(500) })
    expect(conferirInstrucoes("a".repeat(501))).toMatchObject({ ok: false, erro: expect.stringMatching(/501 caracteres; o limite é 500/) })
    expect(conferirInstrucoes(undefined)).toEqual({ ok: true, texto: null })
    expect(conferirInstrucoes({ texto: "x" })).toMatchObject({ ok: false })
  })

  it("a nota de privacidade: vão à OpenAI, a loja as mantém só na sessão, sem prometer a retenção do provedor, e sem dados pessoais ou sensíveis", () => {
    expect(NOTA_DE_PRIVACIDADE).toBe("As instruções são enviadas à OpenAI e mantidas pelo Essência & Arte apenas nesta sessão. Não inclua dados pessoais ou sensíveis.")
    expect(NOTA_DE_PRIVACIDADE).not.toMatch(/OpenAI não (guarda|armazena)|não são guardadas pela OpenAI|sem retenção/)
  })
  it("a ajuda é curta: uma frase por estilo; no Aprimorar, o cenário da foto não muda", () => {
    for (const m of ORDEM_DOS_MODOS) expect(AJUDA_DAS_INSTRUCOES[m].ajuda.split(". ").length).toBe(1)
    expect(AJUDA_DAS_INSTRUCOES.estudio.ajuda).toBe("Personalize o cenário, a iluminação e a composição sem alterar o produto.")
    expect(AJUDA_DAS_INSTRUCOES.aprimorar.ajuda).toContain("nem o cenário da foto")
  })
})

describe("instruções adicionais: os avisos (simples, sem bloquear)", () => {
  const ids = (t: string, m: Modo, p: string | null = "Lavanda") => avisosDasInstrucoes(normalizarInstrucoes(t), m, p).map((a) => a.id)
  it("cada aviso dispara no exemplo e não no texto parecido que não conflita", () => {
    expect(ids("Coloque flores secas ao fundo", "estudio")).toEqual(["elementos"])
    expect(ids("Sombra mais curta e suave", "estudio")).toEqual([])
    expect(ids("Troque o fundo por madeira", "aprimorar")).toEqual(["cenario"])
    expect(ids("Luz mais suave, sem reflexos", "aprimorar")).toEqual([])
    expect(ids("Fundo azul claro", "estudio")).toEqual(["cor"])
    expect(ids("Folhas verdes ao fundo", "decorativo")).toEqual([])
    expect(ids("Mude a cor da caneta", "decorativo")).toEqual(["peca"])
    expect(ids("Coloque a peça sobre linho", "decorativo")).toEqual([])
    expect(ids("Gire a peça de lado", "decorativo")).toEqual(["angulo"])
    expect(ids("Girassóis ao fundo", "decorativo")).toEqual([])
    expect(ids("Escreva Feliz Natal no fundo", "decorativo")).toEqual(["texto"])
    expect(ids("Luz quente de fim de tarde", "decorativo")).toEqual(["luz"])
    expect(ids("Luz natural de janela", "decorativo")).toEqual([])
  })
  it("o conflito com o estilo oferece a troca; a cor cita a paleta escolhida", () => {
    expect(avisosDasInstrucoes("flores ao fundo", "estudio", "Rosa suave")[0]).toMatchObject({ id: "elementos", trocarPara: "decorativo" })
    expect(avisosDasInstrucoes("fundo preto", "decorativo", "Rosa suave")[0]?.texto).toContain("(Rosa suave)")
    expect(avisosDasInstrucoes(null, "estudio", null)).toEqual([])
  })
})

describe("custos: a reserva cobre o pior caso estrito", () => {
  it("o custo efetivo pelo uso (as medidas da prova: US$ 0,0664 no decorativo)", () => {
    const uso = { input_tokens: 1855, input_tokens_details: { text_tokens: 373, image_tokens: 1482 }, output_tokens: 1756, total_tokens: 3611 }
    expect(custoDoUso(uso)).toBeCloseTo(0.066401, 6)
    expect(custoDoUso({ ...uso, total_tokens: undefined })).toBeCloseTo(0.066401, 6)
  })
  it("detalhe da entrada ausente, parcial ou incoerente: toda a entrada cobrada como imagem, pelo maior número que o uso indica", () => {
    const comoImagem = (entrada: number) => (entrada * 8 + 1756 * 30) / 1_000_000
    const base = { input_tokens: 1855, output_tokens: 1756 }
    expect(custoDoUso(base)).toBeCloseTo(comoImagem(1855), 9)
    expect(custoDoUso({ ...base, input_tokens_details: { text_tokens: 373 } })).toBeCloseTo(comoImagem(1855), 9)
    expect(custoDoUso({ ...base, input_tokens_details: { text_tokens: "373", image_tokens: 1482 } })).toBeCloseTo(comoImagem(1855), 9)
    expect(custoDoUso({ ...base, input_tokens_details: { text_tokens: 373, image_tokens: 100 } })).toBeCloseTo(comoImagem(1855), 9)
    expect(custoDoUso({ ...base, input_tokens_details: { text_tokens: 373, image_tokens: 3000 } })).toBeCloseTo(comoImagem(3373), 9)
    expect(custoDoUso({ ...base, input_tokens_details: { text_tokens: 373, image_tokens: 1482 } })!).toBeLessThan(custoDoUso(base)!)
  })
  it("sem como calcular com segurança, null: vale a reserva (o banco a soma nas concluídas sem custo efetivo)", () => {
    const usos: unknown[] = [
      null, undefined, "uso", {}, { input_tokens: 1855 }, { output_tokens: 1756 },
      { input_tokens: 1855, output_tokens: 0 }, { input_tokens: 0, output_tokens: 1756 }, { input_tokens: -5, output_tokens: 1756 },
      { input_tokens: 1855, output_tokens: Number.NaN }, { input_tokens: 1855.5, output_tokens: 1756 }, { input_tokens: "1855", output_tokens: 1756 },
      { input_tokens: 1855, output_tokens: 1756, total_tokens: 100 }, { input_tokens: 1855, output_tokens: 1756, total_tokens: "3611" },
    ]
    for (const uso of usos) expect(custoDoUso(uso as never), JSON.stringify(uso) ?? String(uso)).toBeNull()
  })

  it("o pior caso: o maior texto possível (instruções de 500 emojis), a foto de 2.000 px sem limite de blocos e a saída publicada", () => {
    const bytes = Math.max(...COMBINACOES.map(([m, p]) => new TextEncoder().encode(montarInstrucao(m, p, "😀".repeat(LIMITE_INSTRUCOES))).length))
    expect(bytes).toBeGreaterThan(3000)
    const pior = piorCasoDaGeracao({ bytesDoTexto: bytes, ladoMaximoDaFoto: LADO_MAXIMO })
    expect(tokensDaFoto(LADO_MAXIMO, LADO_MAXIMO)).toBe(3969)
    expect(pior).toBeGreaterThan(0.1) // a reserva anterior (US$ 0,10) não cobria este caso
    expect(RESERVA_POR_GERACAO).toBeGreaterThanOrEqual(pior)
    // Sem instruções (o caso comum), a folga é de uns 30% sobre o pior caso estrito.
    expect(RESERVA_POR_GERACAO / piorCasoDaGeracao({ bytesDoTexto: 1600, ladoMaximoDaFoto: LADO_MAXIMO })).toBeGreaterThan(1.25)
  })

  it("as 40 gerações típicas cabem nos US$ 3 com a reserva de US$ 0,12", () => {
    const tipico = 0.0664
    const depoisDe39 = cotaDoMes({ geracoes: 39, comprometido: 39 * tipico, em_andamento: false, revisao_pendente: false })
    expect(depoisDe39.disponiveis).toBe(1)
    expect(COTA_MENSAL).toEqual({ geracoes: 40, dolares: 3 })
  })

  it("a cota: um número só, o das gerações, que zera com o motivo quando os dólares não cobrem mais uma reserva", () => {
    const resumo = (geracoes: number, comprometido: number, revisao_pendente = false) => ({ geracoes, comprometido, em_andamento: false, revisao_pendente })
    expect(cotaDoMes(resumo(4, 0.26))).toMatchObject({ disponiveis: 36, limite: 40, usadas: 4, motivo: null })
    expect(cotaDoMes(resumo(40, 2.6))).toMatchObject({ disponiveis: 0, motivo: "geracoes" })
    expect(cotaDoMes(resumo(31, 2.9))).toMatchObject({ disponiveis: 0, motivo: "dolares" })
    expect(cotaDoMes(resumo(30, 2.88))).toMatchObject({ disponiveis: 10, motivo: null })
    expect(cotaDoMes(resumo(3, 0.2, true))).toMatchObject({ disponiveis: 0, motivo: "revisao" })
  })
})

describe("as mensagens da tela (revisão visual da Ana)", () => {
  const cota = (usadas: number, motivo: "geracoes" | "dolares" | "revisao" | null) => ({ usadas, limite: 40, disponiveis: motivo ? 0 : 40 - usadas, motivo, emAndamento: false })
  it("a cota mostra as gerações utilizadas no mês e, quando não dá para gerar, o porquê; nunca promete as restantes", () => {
    expect(textoDaCota(cota(0, null))).toEqual({ usadas: "0 de 40 gerações utilizadas", motivo: null })
    expect(textoDaCota(cota(15, null))).toEqual({ usadas: "15 de 40 gerações utilizadas", motivo: null })
    expect(textoDaCota(cota(32, "dolares"))).toEqual({ usadas: "32 de 40 gerações utilizadas", motivo: "limite de custo atingido" })
    expect(textoDaCota(cota(40, "geracoes")).motivo).toBe("cota do mês esgotada")
    expect(textoDaCota(cota(3, "revisao")).motivo).toBe("pausada para revisão")
    expect(JSON.stringify(textoDaCota(cota(15, null)))).not.toMatch(/restantes|disponíveis/)
  })
  it("salvar: guarda as alterações; só o publicado passa a mostrar a imagem na loja", () => {
    expect(mensagemDoSalvamento("publicado")).toMatch(/a loja passa a mostrar a imagem/)
    for (const s of ["rascunho", "arquivado", null] as const) {
      expect(mensagemDoSalvamento(s)).toMatch(/^Salve o produto para guardar as alterações\./)
      expect(mensagemDoSalvamento(s)).toMatch(/fora da loja/)
      expect(mensagemDoSalvamento(s)).not.toMatch(/loja passa a mostrar/)
    }
  })
  it("a conferência de cada versão cita a fidelidade e a ausência de elementos inventados, removidos ou reconstruídos", () => {
    expect(TEXTO_DA_CONFERENCIA).toMatch(/representa fielmente o produto original/)
    expect(TEXTO_DA_CONFERENCIA).toMatch(/sem elementos inventados, removidos ou reconstruídos/)
  })
  it("os presets testados continuam com a regra das partes cortadas (nas 11 gerações da prova e no texto de hoje)", () => {
    for (const [m, p] of COMBINACOES) expect(montarInstrucao(m, p)).toContain("Se ela estiver cortada na foto, mantenha o corte encostado na borda da imagem, sem inventar a parte que falta.")
  })
})

describe("o pedido ao provedor", () => {
  it("só as chaves permitidas, os parâmetros fixos, e o texto da administração só no prompt", () => {
    const corpo = corpoDoPedido({ imagem: new Uint8Array([1, 2, 3]), tipo: "image/webp", modo: "estudio", paleta: "rosa", instrucoes: "sombra curta" })
    expect(Object.keys(corpo).sort()).toEqual([...CHAVES_DO_PEDIDO].sort())
    expect(corpo).toMatchObject({ model: "gpt-image-2.6-sunburst", size: "1024x1024", quality: "high", output_format: "webp", output_compression: 90, n: 1, store: false })
    expect(corpo.images).toEqual([{ image_url: "data:image/webp;base64,AQID" }])
    const semPrompt = JSON.stringify({ ...corpo, prompt: "" })
    expect(corpo.prompt).toContain("sombra curta")
    expect(semPrompt).not.toContain("sombra curta")
  })
  it("a resposta: a imagem em base64 e o uso; sem imagem válida, null", () => {
    expect(lerResposta({ data: [{ b64_json: "AQID" }], usage: { output_tokens: 1 } })).toEqual({ b64: "AQID", uso: { output_tokens: 1 } })
    expect(lerResposta({ data: [] })).toBeNull()
    expect(lerResposta({ data: [{ b64_json: "não é base64" }] })).toBeNull()
  })
  it("o estado das falhas: credencial e conexão não feita, sem cobrança; erro do provedor, recusada; sem resposta, incerta", () => {
    expect(estadoDaFalha({ status: 401, codigoDeRede: null })).toBe("sem_cobranca")
    expect(estadoDaFalha({ status: 403, codigoDeRede: null })).toBe("sem_cobranca")
    expect(estadoDaFalha({ status: null, codigoDeRede: "ECONNREFUSED" })).toBe("sem_cobranca")
    expect(estadoDaFalha({ status: 400, codigoDeRede: null })).toBe("recusada")
    expect(estadoDaFalha({ status: null, codigoDeRede: "TEMPO_ESGOTADO" })).toBe("incerta")
  })
})

describe("procedência e metadados", () => {
  const webp = (blocos: [string, Uint8Array][]) => {
    const partes = blocos.flatMap(([id, d]) => {
      const len = new Uint8Array(4)
      new DataView(len.buffer).setUint32(0, d.length, true)
      return [new TextEncoder().encode(id), len, d, d.length % 2 ? new Uint8Array([0]) : new Uint8Array()]
    })
    const corpo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0))
    let i = 0
    for (const p of partes) { corpo.set(p, i); i += p.length }
    return new Uint8Array([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBP"), ...corpo])
  }
  const texto = (s: string) => new TextEncoder().encode(s)
  it("o manifesto C2PA da OpenAI no WebP é reconhecido; sem ele, não", () => {
    expect(procedenciaNaImagem(webp([["VP8 ", texto("xx")], ["C2PA", texto("jumb c2pa ... OpenAI ...")]]))).toEqual({ c2pa: true, openai: true })
    expect(procedenciaNaImagem(webp([["VP8 ", texto("xx")], ["C2PA", texto("jumb c2pa outro")]]))).toEqual({ c2pa: true, openai: false })
    expect(procedenciaNaImagem(webp([["VP8 ", texto("xx")]]))).toEqual({ c2pa: false, openai: false })
  })
  it("metadados que identificariam alguém são encontrados (a foto não vai ao provedor com eles)", () => {
    expect(metadadosNaImagem(webp([["VP8 ", texto("xx")], ["EXIF", texto("Exif")]]))).toEqual(["exif"])
    expect(metadadosNaImagem(webp([["VP8 ", texto("xx")]]))).toEqual([])
    const jpegComExif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 8, ...texto("Exif"), 0, 0, 0xff, 0xda])
    expect(metadadosNaImagem(jpegComExif)).toEqual(["exif"])
  })
  // O JPEG que o canvas do Safari grava: o codificador do WebKit é o CGImageDestination do
  // ImageIO, só com a qualidade. A amostra foi gerada no macOS pelo script ao lado dela (uma
  // elipse; nada de câmera): APP0, um APP1 Exif de 76 bytes (espaço de cor e dimensões) e um
  // APP13 de 56 (IPTC vazio).
  const IMAGEIO = new Uint8Array(readFileSync(join(process.cwd(), "tests/fixtures/imagens/imageio-canvas.jpg")))
  it("o JPEG do canvas do Safari traz um Exif técnico e um IPTC vazio; sem eles, o resto fica byte a byte", () => {
    expect(metadadosNaImagem(IMAGEIO)).toEqual(["exif", "iptc"])
    const limpo = semMetadadosNoJpeg(IMAGEIO)
    expect(metadadosNaImagem(limpo)).toEqual([])
    // Saem o APP1 (bytes 20 a 97) e o APP13 (98 a 155), com os marcadores; nada mais muda.
    expect(limpo.length).toBe(IMAGEIO.length - (2 + 76) - (2 + 56))
    expect(Buffer.from(limpo.subarray(0, 20)).equals(Buffer.from(IMAGEIO.subarray(0, 20)))).toBe(true)
    expect(Buffer.from(limpo.subarray(20)).equals(Buffer.from(IMAGEIO.subarray(156)))).toBe(true)
  })
  it("as dimensões pelo cabeçalho: o IHDR do PNG, o VP8, o VP8L e o VP8X do WebP e os quadros do JPEG; sem nenhum legível, null", () => {
    const u16le = (n: number) => [n & 0xff, (n >> 8) & 0xff]
    const u24le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]
    const u32be = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
    const vp8 = (l: number, a: number) => new Uint8Array([0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...u16le(l), ...u16le(a)])
    const vp8l = (l: number, a: number) => { const v = ((l - 1) | ((a - 1) << 14)) >>> 0; return new Uint8Array([0x2f, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]) }
    const vp8x = (l: number, a: number) => new Uint8Array([0x10, 0, 0, 0, ...u24le(l - 1), ...u24le(a - 1)])
    const png = (l: number, a: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32be(13), ...texto("IHDR"), ...u32be(l), ...u32be(a), 8, 2, 0, 0, 0, 0, 0, 0, 0])
    const jpeg = (marcador: number, l: number, a: number) =>
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, marcador, 0, 11, 8, a >> 8, a & 0xff, l >> 8, l & 0xff, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 9])
    expect(dimensoesDaImagem(webp([["VP8 ", vp8(2000, 1500)]]))).toEqual({ largura: 2000, altura: 1500 })
    expect(dimensoesDaImagem(webp([["VP8L", vp8l(1999, 7)]]))).toEqual({ largura: 1999, altura: 7 })
    // Com o VP8X e o quadro, vale o maior de cada lado (a conta fica por cima).
    expect(dimensoesDaImagem(webp([["VP8X", vp8x(2001, 5)], ["VP8 ", vp8(100, 6)]]))).toEqual({ largura: 2001, altura: 6 })
    expect(dimensoesDaImagem(png(2001, 2))).toEqual({ largura: 2001, altura: 2 })
    expect(dimensoesDaImagem(jpeg(0xc0, 2000, 3))).toEqual({ largura: 2000, altura: 3 })
    expect(dimensoesDaImagem(jpeg(0xc2, 10, 2001))).toEqual({ largura: 10, altura: 2001 })
    expect(dimensoesDaImagem(IMAGEIO)).toEqual({ largura: 400, altura: 300 })
    // Sem quadro legível, ou com um lado zerado: null (o servidor recusa).
    expect(dimensoesDaImagem(jpeg(0xc4, 10, 10))).toBeNull()
    expect(dimensoesDaImagem(jpeg(0xc0, 10, 0))).toBeNull()
    expect(dimensoesDaImagem(webp([["VP8 ", texto("xx")]]))).toBeNull()
    expect(dimensoesDaImagem(new Uint8Array([1, 2, 3]))).toBeNull()
  })
  it("sem metadados, com estrutura inesperada ou fora do JPEG, os bytes voltam como vieram (e a conferência decide)", () => {
    const semNada = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9])
    expect(semMetadadosNoJpeg(semNada)).toBe(semNada)
    const cortado = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 40, ...texto("Exif")])
    expect(semMetadadosNoJpeg(cortado)).toBe(cortado)
    expect(metadadosNaImagem(semMetadadosNoJpeg(cortado))).toEqual(["exif"])
    const comPreenchimento = new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xe1, 0, 8, ...texto("Exif"), 0, 0, 0xff, 0xda, 0, 2, 9])
    expect(semMetadadosNoJpeg(comPreenchimento)).toBe(comPreenchimento)
    const comentarioEXmp = new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0, 4, 0x6f, 0x69, 0xff, 0xe1, 0, 6, ...texto("http"), 0xff, 0xe2, 0, 3, 7, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9])
    expect([...semMetadadosNoJpeg(comentarioEXmp)]).toEqual([0xff, 0xd8, 0xff, 0xe2, 0, 3, 7, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9])
    const webpComExif = webp([["VP8 ", texto("xx")], ["EXIF", texto("Exif")]])
    expect(semMetadadosNoJpeg(webpComExif)).toBe(webpComExif)
  })
})

describe("imagens do produto: o prefixo das geradas e a ordem da tela", () => {
  it("o caminho ia- só quando o servidor reconhece a geração; o painel o reconhece pelo caminho salvo", () => {
    expect(caminhoDoArquivoNovo("image/webp", "abc")).toBe("products/abc.webp")
    expect(caminhoDoArquivoNovo("image/webp", "abc", true)).toBe("products/ia-abc.webp")
    expect(ehImagemGerada("https://x.supabase.co/storage/v1/object/public/essencia_arte/products/ia-abc.webp")).toBe(true)
    expect(ehImagemGerada("https://x.supabase.co/storage/v1/object/public/essencia_arte/products/abc.webp")).toBe(false)
    expect(ehImagemGerada("blob:http://localhost/123")).toBe(false)
  })
  it("a ordem da tela junta existentes e novas; sem ordem válida, a de antes (novas no fim)", () => {
    expect(ordenarImagens(["existente", "nova", "existente"], ["a", "b"], ["n1"])).toEqual(["a", "n1", "b"])
    expect(ordenarImagens(["nova", "existente"], ["a"], ["n1"])).toEqual(["n1", "a"])
    expect(ordenarImagens([], ["a", "b"], ["n1"])).toEqual(["a", "b", "n1"])
    expect(ordenarImagens(["existente", "existente", "existente"], ["a", "b"], ["n1"])).toEqual(["a", "b", "n1"])
    expect(ordenarImagens(["existente", "outra", "nova"], ["a", "b"], ["n1"])).toEqual(["a", "b", "n1"])
  })
})

describe("configuração: a chave sozinha não liga nada, e as chamadas reais estão travadas", () => {
  const chave = "sk-" + "a".repeat(40)
  it("a trava do código está liberada nesta versão (etapa 8): o revert deste commit a fecha de novo", () => {
    expect(CHAMADAS_REAIS.liberadas).toBe(true)
  })
  it("openai com a trava fechada: desligada, mesmo com a chave e no Production da Vercel", () => {
    const env = { IA_FOTOS: "openai", OPENAI_API_KEY: chave, NODE_ENV: "production", VERCEL_ENV: "production" }
    expect(lerConfiguracaoDasFotos(env, { liberadas: false })).toMatchObject({ estado: "desligada", motivo: "chamadas reais bloqueadas no código" })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "openai", OPENAI_API_KEY: chave }, { liberadas: false })).toMatchObject({ estado: "desligada" })
  })
  // O Production da Vercel: o único ambiente em que o provedor real pode ligar.
  const producao = { IA_FOTOS: "openai", OPENAI_API_KEY: chave, NODE_ENV: "production", VERCEL_ENV: "production" }
  it("com a trava liberada (simulação), no Production da Vercel: a chave em formato válido é exigida", () => {
    expect(lerConfiguracaoDasFotos(producao, { liberadas: true })).toEqual({ estado: "openai", chave })
    expect(lerConfiguracaoDasFotos({ ...producao, OPENAI_API_KEY: "outra" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
    expect(lerConfiguracaoDasFotos({ ...producao, OPENAI_API_KEY: "" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
  })
  it("a chave sem IA_FOTOS (o .env.local da prova): desligada, mesmo no Production da Vercel", () => {
    expect(lerConfiguracaoDasFotos({ ...producao, IA_FOTOS: undefined }, { liberadas: true })).toMatchObject({ estado: "desligada" })
    expect(lerConfiguracaoDasFotos({ ...producao, IA_FOTOS: "1" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
  })
  it("o simulado: só em desenvolvimento e testes; nunca num build de produção (prévia ou Production) nem no Production da Vercel", () => {
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", IA_FOTOS_EXEMPLOS: "/tmp/x", NODE_ENV: "development" })).toEqual({ estado: "simulado", exemplos: "/tmp/x" })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", NODE_ENV: "test" })).toEqual({ estado: "simulado", exemplos: null })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", NODE_ENV: "development", VERCEL_ENV: "development" })).toEqual({ estado: "simulado", exemplos: null })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", IA_FOTOS_EXEMPLOS: "/tmp/x", NODE_ENV: "production" })).toMatchObject({ estado: "desligada" })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", NODE_ENV: "production", VERCEL_ENV: "production" })).toMatchObject({ estado: "desligada" })
    expect(lerConfiguracaoDasFotos({ IA_FOTOS: "simulado", VERCEL_ENV: "production" })).toMatchObject({ estado: "desligada" })
  })
  it("as prévias da Vercel (banco de produção): sempre desligadas, mesmo com o simulado ou com a trava liberada e a chave", () => {
    for (const IA_FOTOS of ["simulado", "openai"]) {
      expect(lerConfiguracaoDasFotos({ IA_FOTOS, OPENAI_API_KEY: chave, VERCEL_ENV: "preview", NODE_ENV: "production" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
      expect(lerConfiguracaoDasFotos({ IA_FOTOS, OPENAI_API_KEY: chave, VERCEL_ENV: "preview" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
    }
  })
  it("requisito da etapa 8: o provedor real só no Production da Vercel, mesmo com a trava liberada e a chave", () => {
    expect(noProductionDaVercel(producao)).toBe(true)
    // Com a trava desta versão (liberada), só o Production da Vercel liga o provedor real.
    expect(lerConfiguracaoDasFotos(producao)).toEqual({ estado: "openai", chave })
    const fora: [string, Record<string, string | undefined>][] = [
      ["next dev sem VERCEL_ENV", { NODE_ENV: "development", VERCEL_ENV: undefined }],
      ["next dev com VERCEL_ENV=development", { NODE_ENV: "development", VERCEL_ENV: "development" }],
      ["next dev com VERCEL_ENV=production (um vercel env pull do Production)", { NODE_ENV: "development", VERCEL_ENV: "production" }],
      ["testes", { NODE_ENV: "test", VERCEL_ENV: undefined }],
      ["testes com VERCEL_ENV=production", { NODE_ENV: "test", VERCEL_ENV: "production" }],
      ["sem NODE_ENV nem VERCEL_ENV", { NODE_ENV: undefined, VERCEL_ENV: undefined }],
      ["next start local (build de produção sem VERCEL_ENV)", { NODE_ENV: "production", VERCEL_ENV: undefined }],
      ["prévia da Vercel", { NODE_ENV: "production", VERCEL_ENV: "preview" }],
      ["VERCEL_ENV fora do valor exato", { NODE_ENV: "production", VERCEL_ENV: "Production" }],
    ]
    for (const [nome, ambiente] of fora) {
      const env = { ...producao, ...ambiente }
      expect(noProductionDaVercel(env), nome).toBe(false)
      expect(lerConfiguracaoDasFotos(env, { liberadas: true }), nome).toMatchObject({ estado: "desligada" })
      expect(lerConfiguracaoDasFotos(env), `${nome} (a trava desta versão)`).toMatchObject({ estado: "desligada" })
    }
  })
})

describe("a mesma origem nas rotas que agem com a sessão", () => {
  const pedido = (h: Record<string, string>) => new Request("http://localhost:3200/api/admin/ia/fotos", { method: "POST", headers: h })
  it("aceita a própria origem; recusa sem Origin, de outro site ou malformada", () => {
    expect(mesmaOrigem(pedido({ origin: "http://localhost:3200", host: "localhost:3200" }))).toBe(true)
    expect(mesmaOrigem(pedido({ origin: "https://loja.exemplo", host: "x.vercel.app", "x-forwarded-host": "loja.exemplo" }))).toBe(true)
    expect(mesmaOrigem(pedido({ host: "localhost:3200" }))).toBe(false)
    expect(mesmaOrigem(pedido({ origin: "https://outro.site", host: "localhost:3200" }))).toBe(false)
    expect(mesmaOrigem(pedido({ origin: "nada", host: "localhost:3200" }))).toBe(false)
  })
})
