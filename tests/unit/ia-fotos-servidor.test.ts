// Edição de fotografias com IA: a geração no servidor (src/server/ia/fotos.ts), com
// o registro em memória e provedores falsos, e o cliente real da OpenAI contra um
// servidor falso no próprio computador (127.0.0.1). Nenhuma chamada sai daqui.
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { RESERVA_POR_GERACAO, custoDoUso, type ResumoDoMes } from "@/lib/ia/fotos/custos"
import { gerarVersao, lerCota, type EntradaDaGeracao } from "@/server/ia/fotos"
import { enderecoPermitido, marcarComoSimulada, provedorOpenAI, provedorSimulado, type Provedor, type RespostaDoProvedor } from "@/server/ia/provedores"
import { tipoPelosBytes } from "@/lib/catalogo/imagens"
import { metadadosNaImagem } from "@/lib/ia/fotos/procedencia"
import type { Conclusao, PedidoDeReserva, Registro, Reserva } from "@/server/ia/registro"

// Um WebP mínimo: o cabeçalho RIFF/WEBP e o início de um quadro VP8 (o código 9d 01 2a, a
// largura e a altura). Passa na conferência pelos bytes e na das dimensões.
function webpCom(largura: number, altura: number, ...blocos: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const vp8 = Buffer.from([...Buffer.from("VP8 "), 10, 0, 0, 0, 0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, largura & 0xff, (largura >> 8) & 0x3f, altura & 0xff, (altura >> 8) & 0x3f])
  const corpo = Buffer.concat([Buffer.from("WEBP"), vp8, ...blocos])
  const tamanho = Buffer.alloc(4)
  tamanho.writeUInt32LE(corpo.length)
  return new Uint8Array(Buffer.concat([Buffer.from("RIFF"), tamanho, corpo]))
}
const WEBP = webpCom(1024, 768)
const WEBP_COM_EXIF = webpCom(1024, 768, new Uint8Array([...Buffer.from("EXIF"), 2, 0, 0, 0, 1, 1]))
const WEBP_ACIMA_DO_LIMITE = webpCom(2001, 1000)
const WEBP_NO_LIMITE = webpCom(2000, 2000)
// Sem o início do quadro: as dimensões não são legíveis.
const WEBP_SEM_DIMENSOES = new Uint8Array([...Buffer.from("RIFF"), 14, 0, 0, 0, ...Buffer.from("WEBP"), ...Buffer.from("VP8 "), 2, 0, 0, 0, 7, 7])
// Um JPEG com APP1 Exif cujo tamanho passa do fim do arquivo: o servidor não o limpa, e a conferência o recusa.
const JPEG_CORTADO_COM_EXIF = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 200, ...Buffer.from("Exif"), 0, 0, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9])
// O JPEG do canvas do Safari (ImageIO), com o Exif técnico e o IPTC vazio (ver o teste do núcleo).
const JPEG_DO_SAFARI = new Uint8Array(readFileSync(join(process.cwd(), "tests/fixtures/imagens/imageio-canvas.jpg")))
const RESULTADO = new Uint8Array([...Buffer.from("RIFF"), 12, 0, 0, 0, ...Buffer.from("WEBP"), ...Buffer.from("VP8 "), 2, 0, 0, 0, 9, 9])
const USO = { input_tokens: 1855, input_tokens_details: { text_tokens: 373, image_tokens: 1482 }, output_tokens: 1756, total_tokens: 3611 }
const CHAVE = "1a000000-0000-4000-8000-00000000c4a1"
const CONTA = "1a000000-0000-4000-8000-0000000001a1"

function registroEmMemoria(reserva: Reserva | Error = { ok: true, id: 7 }) {
  const r = {
    reservas: [] as PedidoDeReserva[],
    conclusoes: [] as Conclusao[],
    resumoAtual: { geracoes: 4, comprometido: 0.26, em_andamento: false, revisao_pendente: false } as ResumoDoMes,
    falharConclusao: false,
    registro: null as unknown as Registro,
  }
  r.registro = {
    async reservar(p) {
      r.reservas.push(p)
      if (reserva instanceof Error) throw reserva
      return reserva
    },
    async concluir(c) {
      if (r.falharConclusao) throw new Error("sem banco")
      r.conclusoes.push(c)
      return true
    },
    async resumo() { return r.resumoAtual },
  }
  return r
}

function provedorFalso(resposta: RespostaDoProvedor): Provedor & { corpos: Record<string, unknown>[] } {
  const corpos: Record<string, unknown>[] = []
  return { nome: "openai", modelo: "gpt-image-2.6-sunburst", corpos, async editar(corpo) { corpos.push(corpo); return resposta } }
}
const sucesso = (): RespostaDoProvedor => ({ ok: true, requestId: "req_1", json: { data: [{ b64_json: Buffer.from(RESULTADO).toString("base64") }], usage: USO } })
const entrada = (extra: Partial<EntradaDaGeracao> = {}): EntradaDaGeracao => ({
  foto: new File([WEBP], "foto.webp", { type: "image/webp" }), modo: "estudio", paleta: "offwhite", instrucoes: null, chave: CHAVE, produto: null, ...extra,
})
const ligada = { estado: "simulado", exemplos: null } as const

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}) })

describe("geração: tudo conferido antes da reserva (um pedido inválido não gasta nada)", () => {
  it("desligada: recusa sem reservar nem chamar o provedor", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    expect(await gerarVersao(entrada(), { configuracao: { estado: "desligada", motivo: "x" }, registro: r.registro, provedor: p, conta: CONTA })).toMatchObject({ ok: false, motivo: "desligada" })
    expect(r.reservas).toEqual([])
    expect(p.corpos).toEqual([])
  })
  it.each([
    ["modo desconhecido", { modo: "outro" }, "entrada"],
    ["estúdio sem paleta", { paleta: null }, "entrada"],
    ["aprimorar com paleta", { modo: "aprimorar", paleta: "rosa" }, "entrada"],
    ["chave que não é uuid", { chave: "abc" }, "entrada"],
    ["produto que não é uuid", { produto: "1; drop table" }, "entrada"],
    ["sem foto", { foto: "texto" }, "entrada"],
    ["instruções com 501 caracteres", { instrucoes: "a".repeat(501) }, "instrucoes"],
    ["foto que não é imagem", { foto: new File([new Uint8Array([1, 2, 3])], "x.webp") }, "foto"],
    ["foto com EXIF", { foto: new File([WEBP_COM_EXIF], "x.webp") }, "foto"],
    ["JPEG com EXIF numa estrutura que o servidor não limpa", { foto: new File([JPEG_CORTADO_COM_EXIF], "x.jpg") }, "foto"],
    ["foto acima de 2.000 px no lado maior", { foto: new File([WEBP_ACIMA_DO_LIMITE], "x.webp") }, "foto"],
    ["foto sem dimensões legíveis", { foto: new File([WEBP_SEM_DIMENSOES], "x.webp") }, "foto"],
  ] as const)("%s: recusa (%s) sem reservar", async (_nome, extra, motivo) => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    const resposta = await gerarVersao(entrada(extra as Partial<EntradaDaGeracao>), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: expect.stringMatching(motivo), contaNaCota: false })
    expect(r.reservas).toEqual([])
    expect(p.corpos).toEqual([])
  })
  it("o lado máximo, de que a reserva depende: 2.000 px passa; 2.001, recusado com o motivo", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    expect(await gerarVersao(entrada({ foto: new File([WEBP_NO_LIMITE], "x.webp") }), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })).toMatchObject({ ok: true })
    const acima = await gerarVersao(entrada({ foto: new File([WEBP_ACIMA_DO_LIMITE], "x.webp") }), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(JSON.stringify(acima)).toContain("passa de 2.000 px no lado maior")
    expect(r.reservas).toHaveLength(1)
    expect(p.corpos).toHaveLength(1)
  })
  it("reserva recusada pelo banco (em andamento): nada é enviado, e a cota volta junto", async () => {
    const r = registroEmMemoria({ ok: false, motivo: "em_andamento" })
    const p = provedorFalso(sucesso())
    const resposta = await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: "em_andamento", contaNaCota: false, cota: { disponiveis: 36 } })
    expect(p.corpos).toEqual([])
  })
  it("banco sem resposta na reserva: nada é enviado", async () => {
    const r = registroEmMemoria(new Error("ia_reservar: 08006"))
    const p = provedorFalso(sucesso())
    expect(await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })).toMatchObject({ ok: false, motivo: "registro" })
    expect(p.corpos).toEqual([])
  })
})

describe("geração: a foto do Safari", () => {
  it("o JPEG do Safari (Exif técnico e IPTC vazio) é aceito: o servidor tira os dois segmentos, e a foto vai ao provedor sem metadados", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    const resposta = await gerarVersao(entrada({ foto: new File([JPEG_DO_SAFARI], "foto.jpg", { type: "image/jpeg" }) }), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(resposta).toMatchObject({ ok: true })
    const url = String((p.corpos[0]?.images as { image_url: string }[] | undefined)?.[0]?.image_url)
    expect(url.startsWith("data:image/jpeg;base64,")).toBe(true)
    const enviada = new Uint8Array(Buffer.from(url.slice("data:image/jpeg;base64,".length), "base64"))
    expect(metadadosNaImagem(enviada)).toEqual([])
    expect(enviada.length).toBe(JPEG_DO_SAFARI.length - 136)
    expect(r.reservas).toHaveLength(1)
  })
})

describe("geração: o envio, a conclusão e a resposta", () => {
  it("sucesso: a reserva leva o estilo, a reserva de US$ 0,12 e só se houve instruções; a conclusão, o custo efetivo e a impressão digital do resultado", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    const resposta = await gerarVersao(entrada({ modo: "decorativo", paleta: "lavanda", instrucoes: " Tema de Natal ", produto: "1A000000-0000-4000-8000-0000000000AA" }), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(resposta).toMatchObject({ ok: true, imagem: { base64: Buffer.from(RESULTADO).toString("base64"), tipo: "image/webp" }, cota: { disponiveis: 36 } })
    expect(r.reservas).toEqual([expect.objectContaining({
      conta: CONTA, produto: "1a000000-0000-4000-8000-0000000000aa", chave: CHAVE, modo: "decorativo", paleta: "lavanda", comInstrucoes: true,
      reserva: RESERVA_POR_GERACAO, limiteDolares: 3, limiteGeracoes: 40, presetsVersao: "2026-12-28",
    })])
    expect(JSON.stringify(r.reservas)).not.toContain("Natal")
    expect(String(p.corpos[0]?.prompt)).toContain("Tema de Natal")
    expect(r.conclusoes).toEqual([{
      id: 7, conta: CONTA, estado: "concluida", custoReal: custoDoUso(USO), uso: USO, pedido: "req_1", erro: null,
      sha256: createHash("sha256").update(RESULTADO).digest("hex"),
    }])
  })
  it("credencial recusada (401): sem cobrança, indisponível, não conta na cota", async () => {
    const r = registroEmMemoria()
    const resposta = await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: provedorFalso({ ok: false, status: 401, codigoDeRede: null, codigo: "invalid_api_key", requestId: null }), conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: "indisponivel", contaNaCota: false })
    expect(r.conclusoes[0]).toMatchObject({ estado: "sem_cobranca", erro: "invalid_api_key", custoReal: null, sha256: null })
  })
  it("recusa do provedor com instruções: recusada, conta na cota, e a mensagem sugere rever o texto", async () => {
    const r = registroEmMemoria()
    const resposta = await gerarVersao(entrada({ instrucoes: "algo" }), { configuracao: ligada, registro: r.registro, provedor: provedorFalso({ ok: false, status: 400, codigoDeRede: null, codigo: "moderation_blocked", requestId: "req_2" }), conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: "recusada", contaNaCota: true, mensagem: expect.stringMatching(/reformule ou apague/) })
    expect(r.conclusoes[0]).toMatchObject({ estado: "recusada", erro: "moderation_blocked", pedido: "req_2" })
  })
  it("sem resposta (tempo esgotado): incerta, conta na cota pelo pior caso", async () => {
    const r = registroEmMemoria()
    const resposta = await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: provedorFalso({ ok: false, status: null, codigoDeRede: "TEMPO_ESGOTADO", codigo: "TEMPO_ESGOTADO", requestId: null }), conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: "incerta", contaNaCota: true })
    expect(r.conclusoes[0]).toMatchObject({ estado: "incerta" })
  })
  it("respondeu sem imagem válida: recusada (pode ter sido cobrada)", async () => {
    const r = registroEmMemoria()
    const resposta = await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: provedorFalso({ ok: true, requestId: null, json: { data: [{ b64_json: Buffer.from("texto").toString("base64") }] } }), conta: CONTA })
    expect(resposta).toMatchObject({ ok: false, motivo: "recusada" })
    expect(r.conclusoes[0]).toMatchObject({ estado: "recusada", erro: "sem_imagem" })
  })
  it("banco sem resposta na conclusão: o resultado chega mesmo assim (a reserva expira pelo pior caso)", async () => {
    const r = registroEmMemoria()
    r.falharConclusao = true
    expect(await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: provedorFalso(sucesso()), conta: CONTA })).toMatchObject({ ok: true })
  })
  it("o uso gravado tem só números (nada de texto de fora)", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso({ ok: true, requestId: null, json: { data: [{ b64_json: Buffer.from(RESULTADO).toString("base64") }], usage: { ...USO, output_tokens: "<script>", extra: "x" } } })
    await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })
    expect(r.conclusoes[0]?.uso).toEqual({ input_tokens: 1855, total_tokens: 3611, input_tokens_details: { text_tokens: 373, image_tokens: 1482 } })
    // Sem a saída válida, o custo efetivo não é calculado: vale a reserva.
    expect(r.conclusoes[0]?.custoReal).toBeNull()
  })
  it("concluída sem o uso, ou com o uso incoerente: custo efetivo nulo (vale a reserva), e o resultado chega", async () => {
    for (const usage of [undefined, {}, { ...USO, total_tokens: 1 }, { ...USO, output_tokens: 0 }]) {
      const r = registroEmMemoria()
      const p = provedorFalso({ ok: true, requestId: "req_3", json: { data: [{ b64_json: Buffer.from(RESULTADO).toString("base64") }], usage } })
      expect(await gerarVersao(entrada(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA })).toMatchObject({ ok: true })
      expect(r.conclusoes[0]).toMatchObject({ estado: "concluida", custoReal: null })
    }
  })
  it("a cota: desligada, sem consulta; ligada, o número do mês e se é o simulado", async () => {
    const r = registroEmMemoria()
    expect(await lerCota({ configuracao: { estado: "desligada", motivo: "x" }, registro: r.registro })).toEqual({ ok: true, disponivel: false, simulado: false, cota: null })
    expect(await lerCota({ configuracao: ligada, registro: r.registro })).toMatchObject({ ok: true, disponivel: true, simulado: true, cota: { disponiveis: 36, limite: 40 } })
  })
})

describe("o provedor simulado: sem rede", () => {
  const b64 = (r: RespostaDoProvedor) => (r as { json: { data: { b64_json: string }[] } }).json.data[0]?.b64_json ?? ""
  const pedido = (b: Uint8Array) => ({ images: [{ image_url: `data:image/webp;base64,${Buffer.from(b).toString("base64")}` }] })
  it("devolve a própria foto, com um uso plausível e uma marca própria em cada geração (bytes diferentes, a mesma imagem)", async () => {
    const s = provedorSimulado({ exemplos: null })
    const r1 = await s.editar(pedido(WEBP), { produto: null, modo: "estudio", paleta: "offwhite" })
    const r2 = await s.editar(pedido(WEBP), { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r1).toMatchObject({ ok: true, json: { usage: { output_tokens: 1756 } } })
    const a = new Uint8Array(Buffer.from(b64(r1), "base64"))
    expect(b64(r1)).not.toBe(b64(r2))
    expect(tipoPelosBytes(a)).toBe("image/webp")
    expect(Buffer.from(a.subarray(0, WEBP.length)).subarray(8).equals(Buffer.from(WEBP).subarray(8))).toBe(true)
    expect(new DataView(a.buffer).getUint32(4, true)).toBe(a.length - 8)
  })
  it("a marca no JPEG é um comentário logo depois do início; outros formatos passam como vieram", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0xff, 0xd9])
    const m = marcarComoSimulada(jpeg)
    expect([...m.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xfe])
    expect([...m.subarray(m.length - 6)]).toEqual([0xff, 0xe0, 0, 2, 0xff, 0xd9])
    const outro = new Uint8Array([1, 2, 3])
    expect(marcarComoSimulada(outro)).toBe(outro)
  })
  it("com a pasta de exemplos, o resultado guardado para o produto, o modo e a paleta (só o nome do arquivo vale)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ia-exemplos-"))
    writeFileSync(join(dir, "angel-estudio.webp"), RESULTADO)
    writeFileSync(join(dir, "indice.json"), JSON.stringify({ p1: { "estudio:offwhite": "angel-estudio.webp", "decorativo:rosa": "../../etc/passwd" } }))
    const s = provedorSimulado({ exemplos: dir })
    const guardado = new Uint8Array(Buffer.from(b64(await s.editar(pedido(WEBP), { produto: "p1", modo: "estudio", paleta: "offwhite" })), "base64"))
    expect(Buffer.from(guardado.subarray(8, RESULTADO.length)).equals(Buffer.from(RESULTADO).subarray(8))).toBe(true)
    const fora = new Uint8Array(Buffer.from(b64(await s.editar(pedido(WEBP), { produto: "p1", modo: "decorativo", paleta: "rosa" })), "base64"))
    expect(Buffer.from(fora.subarray(8, WEBP.length)).equals(Buffer.from(WEBP).subarray(8))).toBe(true)
  })
})

describe("o cliente da OpenAI contra um servidor falso (127.0.0.1)", () => {
  let servidor: Server
  let base = ""
  const pedidos: { url: string; autorizacao: string; corpo: Record<string, unknown> }[] = []
  let proxima: (res: import("node:http").ServerResponse) => void = () => {}
  beforeAll(async () => {
    servidor = createServer((req, res) => {
      let dados = ""
      req.on("data", (d) => (dados += d))
      req.on("end", () => {
        pedidos.push({ url: req.url ?? "", autorizacao: String(req.headers.authorization), corpo: dados ? JSON.parse(dados) : {} })
        proxima(res)
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok))
    const a = servidor.address()
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`
  })
  afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())))
  beforeEach(() => { pedidos.length = 0 })
  const chave = "sk-" + "t".repeat(40)

  it("o endereço: só a OpenAI ou 127.0.0.1 nos testes", () => {
    expect(enderecoPermitido()).toBe("https://api.openai.com/v1")
    expect(() => enderecoPermitido("https://outro.exemplo/v1")).toThrow(/não permitido/)
    expect(() => enderecoPermitido("http://localhost:1/v1")).toThrow(/não permitido/)
  })
  it("o endereço real só no Production da Vercel: fora dele, o cliente nem é montado (só se monta; nada é enviado)", () => {
    // O vitest roda com NODE_ENV=test: o endereço real é recusado antes de qualquer envio.
    expect(() => provedorOpenAI({ chave, modelo: "m" })).toThrow(/Production da Vercel/)
    for (const env of [{ NODE_ENV: "development" }, { NODE_ENV: "development", VERCEL_ENV: "production" }, { NODE_ENV: "production" }, { NODE_ENV: "production", VERCEL_ENV: "preview" }]) {
      expect(() => provedorOpenAI({ chave, modelo: "m", env }), JSON.stringify(env)).toThrow(/Production da Vercel/)
      expect(() => provedorOpenAI({ chave, modelo: "m", base: "https://api.openai.com/v1", env }), JSON.stringify(env)).toThrow(/Production da Vercel/)
    }
    // No Production da Vercel, o cliente se monta (o teste não chama editar).
    expect(provedorOpenAI({ chave, modelo: "m", env: { NODE_ENV: "production", VERCEL_ENV: "production" } }).nome).toBe("openai")
    // O servidor falso dos testes continua aceito em qualquer ambiente.
    expect(provedorOpenAI({ chave, modelo: "m", base }).nome).toBe("openai")
  })
  it("sucesso: POST em /images/edits com a chave no cabeçalho, o corpo em JSON e o id do pedido", async () => {
    proxima = (res) => { res.writeHead(200, { "content-type": "application/json", "x-request-id": "req_abc" }); res.end(JSON.stringify({ data: [{ b64_json: "AQID" }], usage: USO })) }
    const r = await provedorOpenAI({ chave, modelo: "m", base }).editar({ model: "m", prompt: "p" }, { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r).toEqual({ ok: true, requestId: "req_abc", json: { data: [{ b64_json: "AQID" }], usage: USO } })
    expect(pedidos).toEqual([{ url: "/images/edits", autorizacao: `Bearer ${chave}`, corpo: { model: "m", prompt: "p" } }])
  })
  it("credencial recusada: o código do erro, sem nada da chave que o provedor repete", async () => {
    proxima = (res) => { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: `invalid ${chave}`, message: `Incorrect API key provided: ${chave}` } })) }
    const r = await provedorOpenAI({ chave, modelo: "m", base }).editar({}, { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r).toMatchObject({ ok: false, status: 401 })
    expect(JSON.stringify(r)).not.toContain("tttt")
  })
  it("redirecionamento: não é seguido (a chave não vai a outro lugar)", async () => {
    proxima = (res) => { res.writeHead(307, { location: `${base}/outro` }); res.end() }
    const r = await provedorOpenAI({ chave, modelo: "m", base }).editar({}, { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r.ok).toBe(false)
    expect(pedidos.map((p) => p.url)).toEqual(["/images/edits"])
  })
  it("tempo esgotado: TEMPO_ESGOTADO (vira incerta)", async () => {
    proxima = (res) => { setTimeout(() => { res.writeHead(200); res.end("{}") }, 300) }
    const r = await provedorOpenAI({ chave, modelo: "m", base, tempoLimiteMs: 50 }).editar({}, { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r).toMatchObject({ ok: false, status: null, codigoDeRede: "TEMPO_ESGOTADO" })
  })
  it("conexão recusada: ECONNREFUSED (o pedido não saiu: sem cobrança)", async () => {
    const fechado = await new Promise<number>((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const a = s.address(); s.close(() => ok(typeof a === "object" && a ? a.port : 1)) }) })
    const r = await provedorOpenAI({ chave, modelo: "m", base: `http://127.0.0.1:${fechado}` }).editar({}, { produto: null, modo: "estudio", paleta: "offwhite" })
    expect(r).toMatchObject({ ok: false, status: null, codigoDeRede: "ECONNREFUSED" })
  })
})
