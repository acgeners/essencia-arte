// Montagem coerente (COE-35, COE-39), mensagem de prazo (COE-38), previsão de
// entrega (HIG-25) e a embalagem fora da loja no painel (COE-34).
// O fluxo da montagem no navegador está em tests/e2e/montagem.mjs.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ESCOLHA_INCOMPLETA, escolhasIncompletas, opcaoDisponivel } from "@/lib/montagem/regras"
import { problemaDaPeca } from "@/lib/checkout/servidor"
import { estimateDelivery } from "@/lib/pricing/deadlines"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import { buildWhatsAppUrl } from "@/lib/whatsapp"
import { ID, catalogo, peca } from "../fixtures/catalogo"

const banco = vi.hoisted(() => ({
  chamadas: [] as unknown[][],
  tipoDaOpcao: "extra",
  embalagens: [] as string[],
  /** Falha de leitura simulada: "embalagens", "produto" ou "opcao". */
  falha: null as null | "embalagens" | "produto" | "opcao",
  produtoExiste: true,
  /** O produto como está no banco (F3: a gravação confere a versão e mescla os vínculos). */
  versaoAtual: 3,
  vinculosAtuais: [] as { option_id: string; options: { type: string } }[],
  /** Erro devolvido pelas funções do banco (salvar_produto, vincular_opcao). */
  erroRpc: null as null | { code: string; message: string; details?: string; hint?: string },
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
// Onda 3: a limpeza das imagens roda em after(), que só existe dentro de uma requisição.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => ({
    user: { id: "admin" },
    supabase: {
      rpc: async (funcao: string, args: unknown) => {
        banco.chamadas.push(["rpc", funcao, args])
        return banco.erroRpc ? { data: null, error: banco.erroRpc } : { data: "id-do-produto", error: null }
      },
      from(tabela: string) {
        const filtros: [string, unknown][] = []
        const q = {
          select: () => q,
          update: (v: unknown) => (banco.chamadas.push(["update", tabela, v]), q),
          insert: (v: unknown) => (banco.chamadas.push(["insert", tabela, v]), q),
          delete: () => (banco.chamadas.push(["delete", tabela]), q),
          eq: (c: string, v: unknown) => (filtros.push([c, v]), q),
          not: (c: string, op: string, v: unknown) => (banco.chamadas.push(["not", tabela, c, op, v]), q),
          maybeSingle: async () => {
            if ((tabela === "products" && banco.falha === "produto") || (tabela === "options" && banco.falha === "opcao")) {
              return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }
            }
            return {
              data: tabela === "options"
                ? { type: banco.tipoDaOpcao }
                : tabela === "products"
                  ? banco.produtoExiste
                    ? {
                        name: "Caneta", base_price: 12, production_days_min: 3, production_days_max: 5,
                        category_id: "cat1", images: [], personalizacao: { formato: 1, versao: banco.versaoAtual, campos: [] },
                        product_options: banco.vinculosAtuais,
                      }
                    : null
                  : null,
              error: null,
            }
          },
          single: async () => ({ data: { id: "novo" }, error: null }),
          then: (ok: (r: unknown) => unknown) => {
            const embalagens = tabela === "options" && filtros.some(([c, v]) => c === "type" && v === "packaging")
            if (embalagens && banco.falha === "embalagens") {
              return Promise.resolve({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }).then(ok)
            }
            return Promise.resolve({ data: embalagens ? banco.embalagens.map((id) => ({ id })) : [], error: null }).then(ok)
          },
        }
        return q
      },
    },
  })),
}))

const { createOption, updateOptionProducts } = await import("@/app/(admin)/admin/opcoes/actions")
const uid = (n: number) => `cccccccc-1111-4000-8000-${String(n).padStart(12, "0")}`
const [O1, E1, P1, P2, P3] = [uid(1), uid(2), uid(11), uid(12), uid(13)]
const { createProduct, updateProduct } = await import("@/app/(admin)/admin/produtos/actions")

describe("COE-35: disponibilidade igual à do banco, para todo tipo de opção", () => {
  it("física sem linha de estoque ou com zero: esgotada; com estoque ou não física: disponível", () => {
    expect(opcaoDisponivel({ is_tangible: true, inventory: null })).toBe(false)
    expect(opcaoDisponivel({ is_tangible: true, inventory: { quantity: 0 } })).toBe(false)
    expect(opcaoDisponivel({ is_tangible: true, inventory: { quantity: null } })).toBe(false)
    expect(opcaoDisponivel({ is_tangible: true, inventory: { quantity: 3 } })).toBe(true)
    expect(opcaoDisponivel({ is_tangible: false, inventory: null })).toBe(true)
    expect(opcaoDisponivel({})).toBe(true)
  })
})

describe("COE-39: escolha ligada tem de ser feita, na tela e no servidor", () => {
  it("2 cores sem a 2ª cor e glitter sem glitter aparecem como incompletos", () => {
    expect(escolhasIncompletas({ colors: { primaryId: "a", secondaryEnabled: true, secondaryId: null } }).map((p) => p.campo)).toEqual(["segunda_cor"])
    expect(escolhasIncompletas({ glitter: { enabled: true, glitterId: null } }).map((p) => p.campo)).toEqual(["glitter"])
    expect(escolhasIncompletas({ colors: { secondaryEnabled: true, secondaryId: "b" }, glitter: { enabled: true, glitterId: "g" } })).toEqual([])
    expect(escolhasIncompletas({ colors: { secondaryEnabled: false }, glitter: { enabled: false } })).toEqual([])
  })

  it("o servidor recusa a peça incompleta (sacola antiga ou alterada) e aceita a completa", () => {
    const semSegunda = peca()
    ;(semSegunda.colors as { secondaryEnabled: boolean }).secondaryEnabled = true
    expect(problemaDaPeca(semSegunda, catalogo)).toBe(ESCOLHA_INCOMPLETA)
    const semGlitter = peca({ tasselColorId: ID.tasselBranco }) // glitter ligado pela cor do tassel, sem o glitter
    expect(problemaDaPeca(semGlitter, catalogo)).toBe(ESCOLHA_INCOMPLETA)
    expect(problemaDaPeca(peca({ secondaryId: ID.corAzul, glitterId: ID.glitterPrata }), catalogo)).toBeNull()
  })
})

describe("COE-38: a mensagem \"em produção\" não promete prazo fixo", () => {
  it("nenhum número de dias; remete ao prazo informado na compra", () => {
    const texto = decodeURIComponent(buildWhatsAppUrl("(11) 98765-4321", "in_production", "Cliente", "PED-TESTE234").split("text=")[1] ?? "")
    expect(texto).toMatch(/prazo informado na compra/)
    expect(texto).not.toMatch(/\d+\s*[–-]\s*\d+\s*dias|\d+\s*dias/)
  })

  it("todo status tem mensagem com o nome e o código", () => {
    for (const status of Object.keys(ORDER_STATUS) as OrderStatus[]) {
      const texto = decodeURIComponent(buildWhatsAppUrl("(11) 98765-4321", status, "Cliente", "PED-TESTE234").split("text=")[1] ?? "")
      expect(texto, status).toMatch(/Cliente/)
      expect(texto, status).toMatch(/PED-TESTE234/)
    }
  })
})

describe("HIG-25: previsão de entrega (estimateDelivery)", () => {
  const sexta = new Date("2026-12-18T12:00:00-03:00")
  const base = { cep: "", address: null } as const
  it("retirada: pronto em até o máximo de produção, em dias úteis", () => {
    expect(estimateDelivery({ min: 3, max: 5 }, { ...base, type: "pickup", shippingOptionId: "r", shippingQuote: null }, sexta).deliveryLabel)
      .toBe("Pronto para retirar em até 5 dias úteis")
  })
  it("transportadora: a combinar", () => {
    expect(estimateDelivery({ min: 3, max: 5 }, { ...base, type: "transportadora", shippingOptionId: "t", shippingQuote: null }, sexta))
      .toEqual({ shippingLabel: "A combinar", deliveryLabel: "A combinar pelo WhatsApp" })
  })
  it("Correios: produção máxima + prazo máximo do envio, pulando fins de semana", () => {
    const quote = { optionId: "pac", name: "PAC", price: 20, minDays: 4, maxDays: 8 }
    const r = estimateDelivery({ min: 3, max: 5 }, { ...base, type: "correios", shippingOptionId: "pac", shippingQuote: quote }, sexta)
    expect(r.shippingLabel).toBe("PAC: 4 a 8 dias úteis")
    // 13 dias úteis depois de sexta, 18/12/2026: 06/01/2027. O cálculo não tem
    // calendário de feriados: 25/12 e 01/01 contam como dias úteis (comportamento atual).
    expect(r.deliveryLabel).toBe("Até 06/01/2027")
  })
  it("Correios sem cotação da opção escolhida: pede para escolher a entrega", () => {
    const quote = { optionId: "outra", name: "SEDEX", price: 30, minDays: 1, maxDays: 3 }
    expect(estimateDelivery({ min: 3, max: 5 }, { ...base, type: "correios", shippingOptionId: "pac", shippingQuote: quote }, sexta).deliveryLabel)
      .toBe("Escolha a entrega")
  })
})

describe("COE-34: embalagem fora da loja no painel, com os dados preservados", () => {
  beforeEach(() => {
    banco.chamadas = []
    banco.tipoDaOpcao = "extra"
    banco.embalagens = []
    banco.falha = null
    banco.produtoExiste = true
    banco.versaoAtual = 3
    banco.vinculosAtuais = []
    banco.erroRpc = null
  })
  const form = (campos: Record<string, string | string[]>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(campos)) for (const x of [v].flat()) f.append(k, x)
    return f
  }

  it("não cadastra embalagem nova nem tipo desconhecido", async () => {
    expect((await createOption(form({ name: "Caixa", type: "packaging" }))).success).toBe(false)
    expect((await createOption(form({ name: "X", type: "outro" }))).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("não muda os vínculos de uma embalagem", async () => {
    banco.tipoDaOpcao = "packaging"
    expect((await updateOptionProducts(E1, [], [P1])).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  // Bloco F (§17.1): produto e vínculos numa transação só, no banco (salvar_produto).
  // A preservação das embalagens (COE-34) passou para o banco: os vínculos de tipos
  // que o formulário não edita não são criados nem apagados (supabase/tests/personalizacao.sql).
  // F3 (migration 20261223000000): a versão lida vai junto; o banco sobe a versão.
  // Onda 1b (item 4): o formulário não edita vínculo nenhum (a entrega por produto
  // não tem efeito, COE-13); mesmo que cheguem campos de vínculo, nada vai ao banco.
  const produto = (extra: Record<string, string | string[]> = {}) => form({
    name: "Caneta", basePrice: "12", productionDaysMin: "3", productionDaysMax: "5", categoryId: "cat1",
    optionIds: ["envio2"], vinculosAntes: ["envio1"], versaoPersonalizacao: "3", ...extra,
  })
  const silenciar = () => vi.spyOn(console, "error").mockImplementation(() => {})
  type ArgsSalvar = { p_produto: string; p_dados: Record<string, unknown>; p_tipos_editados: string[]; p_versao_esperada?: number }

  it("salvar produto: uma chamada a salvar_produto, sem vínculo nenhum (nem de envio), com a versão lida; sem ler o produto nem mandar a configuração", async () => {
    const r = await updateProduct("prod1", produto())
    expect(r.success).toBe(true)
    expect(banco.chamadas).toHaveLength(1)
    const [tipo, funcao, args] = banco.chamadas[0] as [string, string, ArgsSalvar]
    expect([tipo, funcao, args.p_produto]).toEqual(["rpc", "salvar_produto", "prod1"])
    expect(args.p_tipos_editados).toEqual([])
    expect(args.p_versao_esperada).toBe(3)
    expect(args.p_dados).toEqual({
      name: "Caneta", base_price: 12, production_days_min: 3, production_days_max: 5, category_id: "cat1", images: [],
      // A descrição vai sempre (2026-12-22): o campo vazio limpa a descrição.
      descricao: "",
    })
  })

  it("salvar produto: sem a versão lida → recusa antes do banco; outra tela gravou depois → o banco recusa (EA009) e a mensagem diz", async () => {
    expect(await updateProduct("prod1", produto({ versaoPersonalizacao: "" }))).toMatchObject({ success: false, error: expect.stringMatching(/Recarregue/) })
    expect(banco.chamadas).toEqual([])
    silenciar()
    banco.erroRpc = { code: "EA009", message: "alterado em outra tela" }
    expect(await updateProduct("prod1", produto())).toMatchObject({ success: false, error: expect.stringMatching(/outra tela.*Nada foi gravado/) })
  })

  it("criar produto: sem id, sem personalização (D3), sem vínculo nenhum, sem versão esperada; devolve o id", async () => {
    const r = await createProduct(produto())
    expect(r).toMatchObject({ success: true, id: "id-do-produto" })
    expect(banco.chamadas).toHaveLength(1)
    const args = (banco.chamadas[0] as [string, string, ArgsSalvar])[2]
    expect(args.p_produto).toBeNull()
    expect(args.p_dados).toMatchObject({ personalizacao: { formato: 1, versao: 1, campos: [] } })
    expect(Object.keys(args.p_dados).filter((k) => k.startsWith("vinculos"))).toEqual([])
    expect(args.p_tipos_editados).toEqual([])
    expect("p_versao_esperada" in args).toBe(false)
  })

  it("formulário inválido (preço zero) → recusa antes do banco", async () => {
    const f = produto()
    f.set("basePrice", "0")
    expect((await updateProduct("prod1", f)).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("onda 1b: nome só com espaços, prazo decimal ou sem categoria → recusa antes do banco, com a mensagem de cada campo", async () => {
    const r = await createProduct(produto({ name: "   ", productionDaysMin: "3.5", categoryId: "" }))
    expect(r).toMatchObject({
      success: false,
      erros: { nome: expect.stringMatching(/nome/), prazoMinimo: expect.stringMatching(/inteiro/), categoria: expect.stringMatching(/categoria/) },
      error: expect.stringMatching(/Nada foi alterado\.$/),
    })
    expect(banco.chamadas).toEqual([])
    // O nome vai sem os espaços das pontas.
    expect((await createProduct(produto({ name: "  Caneta  " }))).success).toBe(true)
    expect((banco.chamadas[0] as [string, string, ArgsSalvar])[2].p_dados.name).toBe("Caneta")
  })

  it("recusa do banco → mensagem clara; nenhuma outra gravação", async () => {
    silenciar()
    banco.erroRpc = { code: "23503", message: 'violates foreign key constraint "personalizacao_referencias_vinculo_fkey"' }
    expect(await updateProduct("prod1", produto())).toMatchObject({ success: false, error: expect.stringMatching(/usada na personalização/) })
    expect(banco.chamadas.every((c) => c[0] === "rpc")).toBe(true)
  })

  it("vínculos de uma opção: só a diferença em relação ao que a tela leu, numa chamada a alterar_vinculos_da_opcao", async () => {
    expect((await updateOptionProducts(O1, [P1, P2], [P2, P3])).success).toBe(true)
    expect(banco.chamadas).toEqual([["rpc", "alterar_vinculos_da_opcao", { p_opcao: O1, p_adicionar: [P3], p_remover: [P1] }]])
    banco.chamadas = []
    expect((await updateOptionProducts(O1, [P1], [P1])).success).toBe(true) // nada mudou: nada vai ao banco
    expect(banco.chamadas).toEqual([])
    expect((await updateOptionProducts(O1, ["x"], [])).success).toBe(false) // ids malformados
  })

  it("vínculos de uma opção: a leitura do tipo falha → recusa, nenhum vínculo apagado", async () => {
    banco.tipoDaOpcao = "packaging"
    banco.falha = "opcao"
    expect((await updateOptionProducts(E1, [P1], [])).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })
})
