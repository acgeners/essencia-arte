// Sugestão de descrição por IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1): os dados que
// vão ao modelo, o pedido, a leitura da resposta, os custos, os avisos, a configuração,
// o cliente contra um servidor falso (127.0.0.1) e o fluxo com o registro em memória.
// Nenhum teste chama a OpenAI: o cliente nem se monta com o endereço real fora do
// Production da Vercel.
import { createHash } from "node:crypto"
import { createServer, type Server } from "node:http"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { DESCRICAO_MAXIMA } from "@/lib/catalogo/produto"
import { cotaDoMes, type ResumoDoMes } from "@/lib/ia/fotos/custos"
import { avisosDaSugestao } from "@/lib/ia/descricao/avisos"
import { BYTES_MAXIMOS_DO_PEDIDO, COTA_DAS_SUGESTOES, PRECOS_TEXTO, RESERVA_DA_SUGESTAO, custoDoUso, piorCasoDaSugestao } from "@/lib/ia/descricao/custos"
import { FATOS_DA_LOJA, montarDados, type EntradaDosDados, type OpcaoDaBiblioteca } from "@/lib/ia/descricao/dados"
import { CHAVES_DO_PEDIDO, INSTRUCOES_DO_MODELO, INSTRUCOES_VERSAO, MODELO_TEXTO, SAIDA_MAXIMA, corpoDoPedido, lerResposta } from "@/lib/ia/descricao/pedido"
import { textoDaCota } from "@/lib/ia/descricao/mensagens"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { CHAMADAS_REAIS, CHAMADAS_REAIS_DESCRICOES, lerConfiguracaoDasDescricoes, lerConfiguracaoDasFotos } from "@/server/ia/configuracao"
import { gerarSugestao, lerCotaDasSugestoes, previaDosDados, type FonteDosDados } from "@/server/ia/descricao"
import type { RespostaDoProvedor } from "@/server/ia/provedores"
import type { Conclusao, PedidoDeReserva, Registro, Reserva } from "@/server/ia/registro"
import { provedorTextoOpenAI, provedorTextoSimulado, textoSimulado, type ProvedorDeTexto } from "@/server/ia/texto"

const CHAVE = "1d000000-0000-4000-8000-00000000c4d1"
const CONTA = "1d000000-0000-4000-8000-0000000001d1"
const PRODUTO = "1d000000-0000-4000-8000-0000000000a1"
const CATEGORIA = "1d000000-0000-4000-8000-0000000000c1"

// Uma personalização como a das canetas: cor, glitter opcional, nome, tassel com a cor
// dele condicionada, um campo inativo e os adicionais. Com preços, que não vão ao modelo.
const CONFIG = {
  formato: 1,
  versao: 3,
  campos: [
    { id: "c1", tipo: "escolha", rotulo: "Cor da caneta", ativo: true, origem: { biblioteca: "color" }, min: 1, max: 1 },
    { id: "c2", tipo: "escolha", rotulo: "Glitter", ativo: true, origem: { biblioteca: "glitter" }, min: 0, max: 1 },
    { id: "c3", tipo: "texto", rotulo: "Nome", ajuda: "O nome que vai na caneta", ativo: true, obrigatorio: true, limite: 12, preco: 3.5 },
    { id: "c4", tipo: "escolha", rotulo: "Tassel", ativo: true, origem: { lista: [{ id: "t1", rotulo: "Com tassel", ativo: true, preco: 4 }, { id: "t2", rotulo: "Sem tassel", ativo: true }] }, min: 1, max: 1 },
    { id: "c5", tipo: "escolha", rotulo: "Cor do tassel", ativo: true, origem: { biblioteca: "tassel_color" }, min: 1, max: 1, condicao: { campo: "c4", operador: "inclui", escolhas: ["t1"] } },
    { id: "c6", tipo: "texto", rotulo: "Campo antigo", ativo: false, obrigatorio: false, limite: 10, preco: 0 },
    { id: "c7", tipo: "escolha", rotulo: "Adicionais", ativo: true, origem: { biblioteca: "extra" }, min: 0, max: 3 },
  ],
} as unknown as Configuracao

const OPCOES: OpcaoDaBiblioteca[] = [
  { id: "o1", nome: "Rosa", tipo: "color", ativa: true, disponivel: false },
  { id: "o2", nome: "Azul", tipo: "color", ativa: true, disponivel: true },
  { id: "o3", nome: "Verde", tipo: "color", ativa: true, disponivel: true },
  { id: "o4", nome: "Lilás", tipo: "color", ativa: true, disponivel: true },
  { id: "o5", nome: "Preto", tipo: "color", ativa: false, disponivel: true },
  { id: "o6", nome: "Amarelo", tipo: "color", ativa: true, disponivel: true },
  { id: "o7", nome: "Dourado", tipo: "glitter", ativa: true, disponivel: true },
  { id: "o8", nome: "Branco", tipo: "tassel_color", ativa: true, disponivel: true },
  { id: "o9", nome: "Chaveirinho", tipo: "extra", ativa: true, disponivel: true },
]
const VINCULOS = ["o1", "o2", "o3", "o4", "o5", "o7", "o8", "o9"] // o6 (Amarelo) não está vinculada

const entradaDosDados = (extra: Partial<EntradaDosDados> = {}): EntradaDosDados => ({
  nome: "Caneta Avião", categoria: "Canetas", descricaoAtual: null, personalizacao: CONFIG, opcoes: OPCOES, vinculos: new Set(VINCULOS), instrucoes: null, ...extra,
})

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}) })

describe("os dados enviados: o produto base, a personalização, os adicionais e as condições", () => {
  const { texto, resumo } = montarDados(entradaDosDados())
  it("o produto base, os fatos gerais da loja e a descrição atual (ou nenhuma)", () => {
    expect(texto).toContain("PRODUTO BASE\n- Nome: Caneta Avião\n- Categoria: Canetas\n- Descrição atual: nenhuma")
    for (const f of FATOS_DA_LOJA) expect(texto).toContain(f)
    expect(montarDados(entradaDosDados({ descricaoAtual: "Caneta de resina." })).texto).toContain("- Descrição atual, escrita pela administração:\nCaneta de resina.")
  })
  it("a personalização como escolha do cliente, com o obrigatório, o opcional e o limite do texto", () => {
    expect(texto).toContain("PERSONALIZAÇÃO (o cliente escolhe; nada disto vem incluído por padrão)")
    expect(texto).toContain("- “Cor da caneta”: escolha obrigatória, 1 escolha (cores)")
    expect(texto).toContain("- “Glitter”: escolha opcional, até 1 (glitter)")
    expect(texto).toContain("- “Nome”: texto obrigatório, até 12 caracteres; orientação ao cliente: “O nome que vai na caneta”.")
  })
  it("os exemplos: só opções ativas e vinculadas, as com estoque primeiro, no máximo 3, sem contagem", () => {
    expect(texto).toContain("exemplos de opções, não todas: Azul, Verde, Lilás")
    expect(texto).not.toMatch(/Preto|Amarelo/)
  })
  it("o que depende de outra escolha e os adicionais, à parte", () => {
    expect(texto).toContain("- “Cor do tassel”: escolha obrigatória, 1 escolha (cores de tassel); exemplos de opções, não todas: Branco; só aparece quando “Tassel” inclui “Com tassel”.")
    expect(texto).toContain("ADICIONAIS OPCIONAIS (o cliente pode acrescentar; não vêm com o produto)\n- “Adicionais”: escolha opcional, até 3 (adicionais); exemplos de opções, não todas: Chaveirinho.")
    expect(resumo).toEqual({ campos: 5, adicionais: 1, descricaoAtual: false, instrucoes: false, personalizacao: true })
  })
  it("fica de fora: campos inativos, preços e acréscimos, estoque e ids", () => {
    expect(texto).not.toContain("Campo antigo")
    expect(texto).not.toMatch(/R\$|3[.,]5|\bpre[çc]o|estoque|\bo[0-9]\b|\bc[0-9]\b/i)
  })
  it("as instruções, delimitadas como dados da administração; sem personalização, o aviso", () => {
    const d = montarDados(entradaDosDados({ instrucoes: "Tom delicado. A peça é de resina." }))
    expect(d.texto).toContain("INSTRUÇÕES DA ADMINISTRAÇÃO (podem trazer fatos da peça e orientações de tom, estilo e extensão)\n<<<\nTom delicado. A peça é de resina.\n>>>")
    expect(montarDados(entradaDosDados({ personalizacao: null })).texto).toContain("PERSONALIZAÇÃO: nenhuma configurada")
  })
})

describe("os dados enviados: só a personalização que a loja aplica (a regra do motor da loja)", () => {
  const config = (campos: unknown[]) => ({ formato: 1, versao: 1, campos }) as unknown as Configuracao
  it("um campo de escolha sem nenhuma opção oferecida (nada vinculado, ou só inativas) fica fora, obrigatório ou não", () => {
    const d = montarDados(entradaDosDados({ personalizacao: config([
      { id: "a", tipo: "escolha", rotulo: "Glitter", ativo: true, origem: { biblioteca: "glitter" }, min: 0, max: 1 },
      { id: "b", tipo: "escolha", rotulo: "Material", ativo: true, origem: { biblioteca: "material" }, min: 1, max: 1 },
      { id: "c", tipo: "texto", rotulo: "Nome", ativo: true, obrigatorio: true, limite: 10, preco: 0 },
    ]), vinculos: new Set(["o1"]) }))
    expect(d.texto).not.toMatch(/Glitter|Material/)
    expect(d.texto).toContain("“Nome”")
    expect(d.resumo.campos).toBe(1)
  })
  it("na lista própria: o item com material inativo some, o sem rótulo usa o nome do material, e os condicionados ficam por último nos exemplos", () => {
    const d = montarDados(entradaDosDados({ personalizacao: config([
      { id: "l", tipo: "escolha", rotulo: "Formato", ativo: true, min: 1, max: 1, origem: { lista: [
        { id: "i1", rotulo: "Coração", ativo: true, condicao: { campo: "x", operador: "preenchido" } },
        { id: "i2", rotulo: "Estrela", ativo: true, material: "o5" },
        { id: "i3", ativo: true, material: "o7" },
        { id: "i4", rotulo: "Lua", ativo: true },
      ] } },
    ]) }))
    expect(d.texto).toContain("exemplos de opções, não todas: Dourado, Lua, Coração")
    expect(d.texto).not.toContain("Estrela")
  })
  it("uma lista sem nenhum item oferecido fica fora", () => {
    const d = montarDados(entradaDosDados({ personalizacao: config([
      { id: "l", tipo: "escolha", rotulo: "Formato", ativo: true, min: 0, max: 1, origem: { lista: [{ id: "i1", rotulo: "Velho", ativo: false }, { id: "i2", rotulo: "Inativo", ativo: true, material: "o5" }] } },
    ]) }))
    expect(d.texto).toContain("PERSONALIZAÇÃO: nenhuma configurada")
  })
})

describe("o pedido ao provedor", () => {
  const corpo = corpoDoPedido("DADOS")
  it("só as chaves previstas, com store: false, o raciocínio baixo, o teto de saída e a saída estruturada", () => {
    expect(Object.keys(corpo).sort()).toEqual([...CHAVES_DO_PEDIDO].sort())
    expect(corpo).toMatchObject({ model: MODELO_TEXTO, input: "DADOS", store: false, reasoning: { effort: "low" }, max_output_tokens: SAIDA_MAXIMA })
    expect(corpo.text.format).toMatchObject({ type: "json_schema", strict: true, schema: { required: ["descricao", "faltou"], additionalProperties: false } })
  })
  it("as instruções do modelo: a fidelidade, a distinção das escolhas, o que não citar e as diretrizes da Ana", () => {
    for (const trecho of [
      "Não invente características, materiais, dimensões",
      "ocasiões de uso, públicos nem opções",
      "nunca o apresente como incluído no produto",
      "Os adicionais são opcionais",
      "O que depende de outra escolha nunca aparece como sempre disponível",
      "Não cite preço, valores, acréscimos, prazo, frete, entrega, promoção, desconto, estoque nem garantia",
      "acolhedora, profissional e natural",
      "nunca encha o texto",
      "A primeira frase diz o que é o produto e funciona sozinha",
      "sem repetir as mesmas fórmulas entre produtos",
      "No máximo 900 caracteres",
      "exceto no que contrariar as regras de fidelidade",
    ]) expect(INSTRUCOES_DO_MODELO).toContain(trecho)
  })
  it("o refinamento de 2026-12-31: apresentar o produto sem explicar o formulário, e o que faltou com critério", () => {
    expect(INSTRUCOES_VERSAO).toBe("2026-12-31")
    for (const trecho of [
      "A descrição não repete nem explica o formulário",
      "Transforme as escolhas em características da peça",
      "Não use termos de formulário",
      "Uma quantidade só entra quando descreve a peça",
      "Um texto que serviria igual para qualquer produto da loja não serve",
      "fatos da peça que só a loja sabe",
      "Não liste o que a página já mostra",
      "Fica vazio só quando os dados já trazem os fatos principais da peça",
    ]) expect(INSTRUCOES_DO_MODELO).toContain(trecho)
    // A saída da validação de 2026-12-31 veio com "faltou" vazio: a saída fácil sai das instruções.
    expect(INSTRUCOES_DO_MODELO).not.toContain("vazio se nada faltar")
    // As instruções continuam pequenas diante do limite do pedido (sobram mais de 10 KB para os dados).
    expect(Buffer.byteLength(INSTRUCOES_DO_MODELO, "utf8")).toBeLessThan(BYTES_MAXIMOS_DO_PEDIDO - 10_240)
  })
})

describe("a leitura da resposta (tolerante)", () => {
  const mensagem = (texto: string) => ({ type: "message", role: "assistant", content: [{ type: "output_text", text: texto }] })
  const ok = JSON.stringify({ descricao: "  Caneta artesanal.  \n\n\n\nVocê escolhe a cor. ", faltou: ["O material", " O tamanho ", 3, "a", "b"] })
  it("o texto da mensagem, normalizado, e até 3 itens de \"faltou\"", () => {
    expect(lerResposta({ status: "completed", output: [{ type: "reasoning" }, mensagem(ok)], usage: { input_tokens: 1 } }))
      .toEqual({ ok: true, descricao: "Caneta artesanal.\n\nVocê escolhe a cor.", faltou: ["O material", "O tamanho", "a"], uso: { input_tokens: 1 } })
  })
  it("um item de mensagem a mais (o relato do gpt-6-luna) não atrapalha: vale o primeiro no formato", () => {
    expect(lerResposta({ output: [mensagem("não é JSON"), mensagem(ok), mensagem(JSON.stringify({ descricao: "outra", faltou: [] }))] })).toMatchObject({ ok: true, descricao: "Caneta artesanal.\n\nVocê escolhe a cor." })
  })
  it("sem texto utilizável: incompleta, recusa ou nada", () => {
    expect(lerResposta({ status: "incomplete", output: [] })).toMatchObject({ ok: false, motivo: "incompleta" })
    expect(lerResposta({ output: [{ type: "message", content: [{ type: "refusal", refusal: "não" }] }] })).toMatchObject({ ok: false, motivo: "recusa" })
    expect(lerResposta({ output: [mensagem(JSON.stringify({ descricao: "", faltou: [] }))] })).toMatchObject({ ok: false, motivo: "sem_texto" })
    expect(lerResposta(null)).toMatchObject({ ok: false, motivo: "sem_texto" })
  })
})

describe("custos e cota", () => {
  it("o custo pelo uso (a saída já inclui o raciocínio); sem uso confiável, null (vale a reserva)", () => {
    expect(custoDoUso({ input_tokens: 1500, output_tokens: 600, total_tokens: 2100 })).toBeCloseTo((1500 * 0.1 + 600 * 0.5) / 1e6, 12)
    expect(custoDoUso({ input_tokens: 1500, output_tokens: 600, total_tokens: 9 })).toBeNull()
    expect(custoDoUso({ input_tokens: 0, output_tokens: 600 })).toBeNull()
    expect(custoDoUso(null)).toBeNull()
  })
  it("a reserva cobre o pior caso (o pedido máximo contado como um token por byte e o teto de saída)", () => {
    expect(PRECOS_TEXTO).toEqual({ entrada: 0.1, saida: 0.5 })
    expect(piorCasoDaSugestao()).toBeLessThanOrEqual(RESERVA_DA_SUGESTAO)
  })
  it("a cota: 100 sugestões e US$ 0,50, no texto da tela", () => {
    const resumo: ResumoDoMes = { geracoes: 1, comprometido: 0.0006, em_andamento: false, revisao_pendente: false }
    const c = cotaDoMes(resumo, COTA_DAS_SUGESTOES, RESERVA_DA_SUGESTAO)
    expect(c).toMatchObject({ usadas: 1, limite: 100, disponiveis: 99, motivo: null })
    expect(textoDaCota(c).usadas).toBe("1 de 100 sugestões utilizadas")
    expect(cotaDoMes({ ...resumo, comprometido: 0.498 }, COTA_DAS_SUGESTOES, RESERVA_DA_SUGESTAO).motivo).toBe("dolares")
  })
})

describe("os avisos (só avisam)", () => {
  const dados = montarDados(entradaDosDados()).texto
  it("um texto fiel não tem avisos", () => {
    expect(avisosDaSugestao("A Caneta Avião é artesanal. Você escolhe a cor e um nome de até 12 caracteres.", dados)).toEqual([])
  })
  it("o número que não está nos dados, os termos de preço, prazo, frete, promoção, garantia e estoque, e o exagero", () => {
    const ids = avisosDaSugestao("Mede 15 cm, custa R$ 30 com frete grátis, entrega em 5 dias úteis, em promoção, com garantia, enquanto durar o estoque. A melhor caneta, perfeita!", dados).map((a) => a.id)
    expect(ids).toEqual(["numero", "preco", "prazo", "frete", "promocao", "garantia", "estoque", "exagero"])
    expect(avisosDaSugestao("Mede 15 cm.", dados)[0]?.texto).toBe("O número “15” não está nos dados enviados: confira.")
  })
  it("o número informado nas instruções não gera aviso; o texto acima do limite do campo, sim", () => {
    const comMedida = montarDados(entradaDosDados({ instrucoes: "A peça mede 14 cm." })).texto
    expect(avisosDaSugestao("A caneta mede cerca de 14 cm.", comMedida)).toEqual([])
    expect(avisosDaSugestao("a".repeat(DESCRICAO_MAXIMA + 1), dados).map((a) => a.id)).toEqual(["tamanho"])
  })
})

describe("configuração: interruptor, chave e trava próprios, e o provedor real só no Production da Vercel", () => {
  const chave = "sk-" + "t".repeat(40)
  const producao = { IA_DESCRICOES: "openai", OPENAI_API_KEY_TEXTO: chave, NODE_ENV: "production", VERCEL_ENV: "production" }
  it("a trava das descrições está liberada nesta versão (o revert deste commit a fecha), e a das fotos não muda", () => {
    expect(CHAMADAS_REAIS_DESCRICOES.liberadas).toBe(true)
    expect(CHAMADAS_REAIS.liberadas).toBe(true)
    // Com a trava desta versão, só o Production da Vercel liga o provedor real.
    expect(lerConfiguracaoDasDescricoes(producao)).toEqual({ estado: "openai", chave })
    for (const fora of [{ NODE_ENV: "development" }, { NODE_ENV: "test" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }]) {
      expect(lerConfiguracaoDasDescricoes({ ...producao, ...fora }), JSON.stringify(fora)).toMatchObject({ estado: "desligada" })
    }
    // Com a trava fechada (o estado depois de um revert), nada liga.
    expect(lerConfiguracaoDasDescricoes(producao, { liberadas: false })).toMatchObject({ estado: "desligada", motivo: "chamadas reais bloqueadas no código" })
  })
  it("com a trava liberada (simulação): só no Production, só com a chave de texto no formato", () => {
    expect(lerConfiguracaoDasDescricoes(producao, { liberadas: true })).toEqual({ estado: "openai", chave })
    for (const fora of [{ NODE_ENV: "development" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }, { NODE_ENV: "test" }]) {
      expect(lerConfiguracaoDasDescricoes({ ...producao, ...fora }, { liberadas: true }), JSON.stringify(fora)).toMatchObject({ estado: "desligada" })
    }
    expect(lerConfiguracaoDasDescricoes({ ...producao, OPENAI_API_KEY_TEXTO: "" }, { liberadas: true })).toMatchObject({ estado: "desligada" })
  })
  it("a chave e o interruptor das fotos não ligam a descrição, e vice-versa", () => {
    const fotos = { IA_FOTOS: "openai", OPENAI_API_KEY: chave, NODE_ENV: "production", VERCEL_ENV: "production" }
    expect(lerConfiguracaoDasDescricoes(fotos, { liberadas: true })).toMatchObject({ estado: "desligada", motivo: "IA_DESCRICOES não está ligada" })
    expect(lerConfiguracaoDasDescricoes({ ...fotos, IA_DESCRICOES: "openai" }, { liberadas: true })).toMatchObject({ estado: "desligada", motivo: "a chave da OpenAI está ausente ou fora do formato" })
    expect(lerConfiguracaoDasFotos(producao, { liberadas: true })).toMatchObject({ estado: "desligada", motivo: "IA_FOTOS não está ligada" })
  })
  it("o simulado: só em desenvolvimento e testes", () => {
    expect(lerConfiguracaoDasDescricoes({ IA_DESCRICOES: "simulado", NODE_ENV: "development" })).toEqual({ estado: "simulado" })
    expect(lerConfiguracaoDasDescricoes({ IA_DESCRICOES: "simulado", NODE_ENV: "production" })).toMatchObject({ estado: "desligada" })
    expect(lerConfiguracaoDasDescricoes({ IA_DESCRICOES: "simulado", VERCEL_ENV: "production" })).toMatchObject({ estado: "desligada" })
  })
})

describe("o cliente de texto contra um servidor falso (127.0.0.1)", () => {
  let servidor: Server
  let base = ""
  const pedidos: { url: string; autorizacao: string; corpo: Record<string, unknown> }[] = []
  let proxima: (res: import("node:http").ServerResponse) => void = () => {}
  const chave = "sk-" + "x".repeat(40)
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

  it("o endereço real só no Production da Vercel: fora dele, o cliente nem se monta", () => {
    expect(() => provedorTextoOpenAI({ chave, modelo: "m" })).toThrow(/Production da Vercel/)
    expect(provedorTextoOpenAI({ chave, modelo: "m", env: { NODE_ENV: "production", VERCEL_ENV: "production" } }).nome).toBe("openai")
  })
  it("sucesso: POST em /responses com a chave no cabeçalho e o corpo em JSON", async () => {
    proxima = (res) => { res.writeHead(200, { "content-type": "application/json", "x-request-id": "req_t1" }); res.end(JSON.stringify({ status: "completed", output: [] })) }
    const r = await provedorTextoOpenAI({ chave, modelo: "m", base }).responder({ model: "m", input: "x" }, entradaDosDados())
    expect(r).toEqual({ ok: true, requestId: "req_t1", json: { status: "completed", output: [] } })
    expect(pedidos).toEqual([{ url: "/responses", autorizacao: `Bearer ${chave}`, corpo: { model: "m", input: "x" } }])
  })
  it("credencial recusada: o código do erro, sem nada da chave", async () => {
    proxima = (res) => { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: `invalid ${chave}` } })) }
    const r = await provedorTextoOpenAI({ chave, modelo: "m", base }).responder({}, entradaDosDados())
    expect(r).toMatchObject({ ok: false, status: 401 })
    expect(JSON.stringify(r)).not.toContain("xxxx")
  })
  it("tempo esgotado: TEMPO_ESGOTADO", async () => {
    proxima = (res) => { setTimeout(() => { res.writeHead(200); res.end("{}") }, 300) }
    const r = await provedorTextoOpenAI({ chave, modelo: "m", base, tempoLimiteMs: 50 }).responder({}, entradaDosDados())
    expect(r).toMatchObject({ ok: false, status: null, codigoDeRede: "TEMPO_ESGOTADO" })
  })
})

// --- O fluxo, com o registro e a fonte em memória ------------------------------------------------

function registroEmMemoria(reserva: Reserva | Error = { ok: true, id: 11 }) {
  const r = {
    reservas: [] as PedidoDeReserva[],
    conclusoes: [] as Conclusao[],
    resumoAtual: { geracoes: 2, comprometido: 0.0012, em_andamento: false, revisao_pendente: false } as ResumoDoMes,
    registro: null as unknown as Registro,
  }
  r.registro = {
    async reservar(p) { r.reservas.push(p); if (reserva instanceof Error) throw reserva; return reserva },
    async concluir(c) { r.conclusoes.push(c); return true },
    async resumo() { return r.resumoAtual },
  }
  return r
}

function fonteEmMemoria({ falhar = false, padrao = null as { config: Configuracao; vinculos: string[] } | null } = {}) {
  const lidas: string[] = []
  const fonte: FonteDosDados = {
    async personalizacaoDoProduto(id) { lidas.push(`produto:${id}`); if (falhar) throw new Error("sem banco"); return id === PRODUTO ? { config: CONFIG, vinculos: VINCULOS } : null },
    async categoria(id) { lidas.push(`categoria:${id}`); if (falhar) throw new Error("sem banco"); return id === CATEGORIA ? { nome: "Canetas", padrao } : null },
    async opcoes() { lidas.push("opcoes"); return OPCOES },
  }
  return { fonte, lidas }
}

function provedorFalso(resposta: RespostaDoProvedor): ProvedorDeTexto & { corpos: Record<string, unknown>[] } {
  const corpos: Record<string, unknown>[] = []
  return { nome: "openai", modelo: MODELO_TEXTO, corpos, async responder(corpo) { corpos.push(corpo); return resposta } }
}
const USO = { input_tokens: 1400, output_tokens: 520, total_tokens: 1920, output_tokens_details: { reasoning_tokens: 180 }, extra: "texto de fora" }
const TEXTO = "A Caneta Avião é uma peça artesanal.\n\nVocê escolhe a cor e o nome."
const sucesso = (): RespostaDoProvedor => ({ ok: true, requestId: "req_9", json: { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ descricao: TEXTO, faltou: ["O material"] }) }] }], usage: USO } })
const pedido = (extra: Record<string, unknown> = {}) => ({ chave: CHAVE, produto: PRODUTO, nome: "Caneta Avião", categoria: CATEGORIA, descricao: "", instrucoes: "", modo: null, ...extra })
const ligada = { estado: "simulado" } as const

describe("sugestão: tudo conferido antes da reserva (um pedido inválido não gasta nada)", () => {
  it("desligada, sem chave, sem nome, ids inválidos, instruções longas ou dados demais: recusa sem reservar nem enviar", async () => {
    const r = registroEmMemoria()
    const { fonte } = fonteEmMemoria()
    const p = provedorFalso(sucesso())
    const casos: [Record<string, unknown>, string][] = [
      [pedido({ chave: "x" }), "entrada"],
      [pedido({ nome: "   " }), "entrada"],
      [pedido({ produto: "1" }), "entrada"],
      [pedido({ modo: "outro" }), "entrada"],
      [pedido({ instrucoes: "a".repeat(501) }), "instrucoes"],
      [pedido({ descricao: "a".repeat(DESCRICAO_MAXIMA + 1) }), "grande"],
      [pedido({ produto: "1d000000-0000-4000-8000-0000000000ff" }), "entrada"],
    ]
    for (const [e, motivo] of casos) {
      expect(await gerarSugestao(e, { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA, fonte }), JSON.stringify(e).slice(0, 80)).toMatchObject({ ok: false, motivo, contaNaCota: false })
    }
    expect(await gerarSugestao(pedido(), { configuracao: { estado: "desligada", motivo: "x" }, registro: r.registro, provedor: p, conta: CONTA, fonte })).toMatchObject({ ok: false, motivo: "desligada" })
    expect(r.reservas).toEqual([])
    expect(p.corpos).toEqual([])
  })
  it("a leitura dos dados falhou: recusa, sem reservar", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    expect(await gerarSugestao(pedido(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA, fonte: fonteEmMemoria({ falhar: true }).fonte })).toMatchObject({ ok: false, motivo: "dados" })
    expect(r.reservas).toEqual([])
  })
})

describe("sugestão: a reserva, o envio, a conclusão e a resposta", () => {
  it("sucesso: a reserva da ferramenta (sem modo nem paleta), o pedido com os dados, a conclusão com o custo e a impressão digital do texto", async () => {
    const r = registroEmMemoria()
    const p = provedorFalso(sucesso())
    const res = await gerarSugestao(pedido({ instrucoes: "Tom delicado." }), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA, fonte: fonteEmMemoria().fonte })
    expect(r.reservas).toEqual([{ conta: CONTA, produto: PRODUTO, chave: CHAVE, modelo: MODELO_TEXTO, modo: null, paleta: null, presetsVersao: INSTRUCOES_VERSAO, comInstrucoes: true, reserva: RESERVA_DA_SUGESTAO, limiteDolares: 0.5, limiteGeracoes: 100 }])
    expect(JSON.stringify(r.reservas)).not.toContain("delicado")
    expect(p.corpos).toHaveLength(1)
    expect(p.corpos[0]?.input).toContain("Tom delicado.")
    expect(p.corpos[0]?.store).toBe(false)
    expect(r.conclusoes).toEqual([{ id: 11, conta: CONTA, estado: "concluida", custoReal: custoDoUso(USO), uso: { input_tokens: 1400, output_tokens: 520, total_tokens: 1920, output_tokens_details: { reasoning_tokens: 180 } }, pedido: "req_9", erro: null, sha256: createHash("sha256").update(TEXTO, "utf8").digest("hex") }])
    expect(JSON.stringify(r.conclusoes)).not.toMatch(/delicado|Caneta Avião é/)
    expect(res).toMatchObject({ ok: true, descricao: TEXTO, faltou: ["O material"], avisos: [], cota: { usadas: 2, limite: 100 } })
    expect(res.ok && res.dados).toContain("- Nome: Caneta Avião")
  })
  it("a reserva recusada (em andamento, cota, revisão): nada é enviado", async () => {
    for (const motivo of ["em_andamento", "cota_geracoes", "cota_dolares", "revisao", "repetida"] as const) {
      const r = registroEmMemoria({ ok: false, motivo })
      const p = provedorFalso(sucesso())
      expect(await gerarSugestao(pedido(), { configuracao: ligada, registro: r.registro, provedor: p, conta: CONTA, fonte: fonteEmMemoria().fonte })).toMatchObject({ ok: false, motivo })
      expect(p.corpos).toEqual([])
    }
  })
  it("as falhas do provedor: credencial recusada (sem cobrança), recusa, sem resposta e resposta sem texto", async () => {
    const casos: [RespostaDoProvedor, string, string, boolean][] = [
      [{ ok: false, status: 401, codigoDeRede: null, codigo: "invalid_api_key", requestId: null }, "sem_cobranca", "indisponivel", false],
      [{ ok: false, status: 429, codigoDeRede: null, codigo: "project_spend_limit_exceeded", requestId: "r" }, "recusada", "recusada", true],
      [{ ok: false, status: null, codigoDeRede: "TEMPO_ESGOTADO", codigo: "TEMPO_ESGOTADO", requestId: null }, "incerta", "incerta", true],
      [{ ok: true, requestId: "r", json: { status: "incomplete", output: [] } }, "recusada", "incompleta", true],
      [{ ok: true, requestId: "r", json: { output: [{ type: "message", content: [{ type: "refusal", refusal: "não" }] }] } }, "recusada", "recusada", true],
    ]
    for (const [resposta, estado, motivo, contaNaCota] of casos) {
      const r = registroEmMemoria()
      const res = await gerarSugestao(pedido(), { configuracao: ligada, registro: r.registro, provedor: provedorFalso(resposta), conta: CONTA, fonte: fonteEmMemoria().fonte })
      expect(res, motivo).toMatchObject({ ok: false, motivo, contaNaCota })
      expect(r.conclusoes, motivo).toEqual([expect.objectContaining({ estado, custoReal: null, sha256: null })])
    }
  })
})

describe("sugestão: de onde vêm os dados", () => {
  it("o produto salvo: a personalização do banco, a categoria do formulário", async () => {
    const { fonte, lidas } = fonteEmMemoria()
    const r = await previaDosDados(pedido(), { configuracao: ligada, fonte })
    expect(r).toMatchObject({ ok: true, resumo: { campos: 5, adicionais: 1 } })
    expect(lidas).toEqual([`categoria:${CATEGORIA}`, `produto:${PRODUTO}`, "opcoes"])
  })
  it("o produto novo: o padrão da categoria quando segue ou copia; com \"vazio\", nenhuma personalização", async () => {
    const { fonte } = fonteEmMemoria({ padrao: { config: CONFIG, vinculos: VINCULOS } })
    const segue = await previaDosDados(pedido({ produto: null, modo: "seguir" }), { configuracao: ligada, fonte })
    const vazio = await previaDosDados(pedido({ produto: null, modo: "vazio" }), { configuracao: ligada, fonte })
    expect(segue.ok && segue.dados).toContain("“Cor da caneta”")
    expect(vazio.ok && vazio.dados).toContain("PERSONALIZAÇÃO: nenhuma configurada")
  })
  it("a prévia não reserva nem envia; desligada, recusa", async () => {
    const r = registroEmMemoria()
    await previaDosDados(pedido(), { configuracao: ligada, fonte: fonteEmMemoria().fonte })
    expect(r.reservas).toEqual([])
    expect(await previaDosDados(pedido(), { configuracao: { estado: "desligada", motivo: "x" }, fonte: fonteEmMemoria().fonte })).toMatchObject({ ok: false, motivo: "desligada" })
  })
  it("a cota da tela: a da ferramenta (100), com o simulado indicado", async () => {
    const r = registroEmMemoria()
    expect(await lerCotaDasSugestoes({ configuracao: ligada, registro: r.registro })).toMatchObject({ ok: true, disponivel: true, simulado: true, cota: { limite: 100, usadas: 2 } })
    expect(await lerCotaDasSugestoes({ configuracao: { estado: "desligada", motivo: "x" }, registro: r.registro })).toEqual({ ok: true, disponivel: false, simulado: false, cota: null })
  })
})

describe("o provedor simulado: sem rede, no formato da API de respostas", () => {
  it("devolve um texto pelos dados, sem preço nem prazo, que passa nos avisos e na leitura", async () => {
    const d = entradaDosDados()
    const r = await provedorTextoSimulado({ atrasoMs: 0 }).responder({}, d)
    const lida = r.ok ? lerResposta(r.json) : null
    expect(lida).toMatchObject({ ok: true })
    if (lida?.ok) {
      expect(lida.descricao).toContain("Caneta Avião")
      expect(avisosDaSugestao(lida.descricao, montarDados(d).texto)).toEqual([])
    }
  })
  it("só cita os campos que o produto oferece (a mesma regra dos dados)", () => {
    const semGlitter = textoSimulado(entradaDosDados({ vinculos: new Set(["o1", "o2", "o8", "o9"]) }), 0).descricao
    expect(semGlitter).not.toMatch(/glitter/i)
    expect(semGlitter).toMatch(/cor da caneta/i)
  })
  it("varia o texto de um pedido para o outro (\"Gerar outra\")", () => {
    expect(textoSimulado(entradaDosDados(), 0).descricao).not.toBe(textoSimulado(entradaDosDados(), 1).descricao)
  })
})
