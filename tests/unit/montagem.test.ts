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
  optionIdsAtuais: [] as string[],
  /** Falha de leitura simulada: "embalagens", "produto" ou "opcao". */
  falha: null as null | "embalagens" | "produto" | "opcao",
  produtoExiste: true,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => ({
    user: { id: "admin" },
    supabase: {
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
              data: tabela === "options" ? { type: banco.tipoDaOpcao } : tabela === "products" ? (banco.produtoExiste ? { option_ids: banco.optionIdsAtuais } : null) : null,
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
    semSegunda.colors.secondaryEnabled = true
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
    banco.optionIdsAtuais = []
    banco.falha = null
    banco.produtoExiste = true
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
    expect((await updateOptionProducts("e1", ["p1"])).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("salvar um produto preserva os vínculos e o option_ids das embalagens, e não cria vínculo novo com elas", async () => {
    banco.embalagens = ["emb1", "emb2"]
    banco.optionIdsAtuais = ["cor1", "emb1"]
    const r = await updateProduct("prod1", form({
      name: "Caneta", basePrice: "12", productionDaysMin: "3", productionDaysMax: "5", categoryId: "cat1",
      optionIds: ["cor1", "extra1", "emb2"], // emb2 viria de um formulário antigo
    }))
    expect(r.success).toBe(true)
    const update = banco.chamadas.find((c) => c[0] === "update" && c[1] === "products") as [string, string, { option_ids: string[] }]
    expect(update[2].option_ids).toEqual(["cor1", "extra1", "emb1"])
    expect(banco.chamadas).toContainEqual(["not", "product_options", "option_id", "in", "(emb1,emb2)"])
    const insert = banco.chamadas.find((c) => c[0] === "insert" && c[1] === "product_options") as [string, string, { option_id: string }[]]
    expect(insert[2].map((l) => l.option_id)).toEqual(["cor1", "extra1"])
  })

  // Regressão pedida na revisão do #66: uma falha de leitura nunca vira "nenhuma
  // embalagem" ou "nenhum vínculo", e nada é gravado (nem imagem, nem vínculo).
  describe("falha de leitura não apaga vínculos", () => {
    const produto = () => form({
      name: "Caneta", basePrice: "12", productionDaysMin: "3", productionDaysMax: "5", categoryId: "cat1", optionIds: ["cor1"],
    })
    const silenciar = () => vi.spyOn(console, "error").mockImplementation(() => {})

    it("salvar produto: a leitura das embalagens falha → recusa, nada gravado", async () => {
      silenciar()
      banco.embalagens = ["emb1"]
      banco.falha = "embalagens"
      const r = await updateProduct("prod1", produto())
      expect(r).toMatchObject({ success: false, error: expect.stringMatching(/Nada foi alterado/) })
      expect(banco.chamadas).toEqual([])
    })

    it("salvar produto: a leitura do produto atual falha → recusa, nada gravado", async () => {
      silenciar()
      banco.embalagens = ["emb1"]
      banco.optionIdsAtuais = ["cor1", "emb1"]
      banco.falha = "produto"
      expect((await updateProduct("prod1", produto())).success).toBe(false)
      expect(banco.chamadas).toEqual([])
    })

    it("salvar produto que não existe mais → recusa, nada gravado", async () => {
      banco.produtoExiste = false
      expect((await updateProduct("prod1", produto())).success).toBe(false)
      expect(banco.chamadas).toEqual([])
    })

    it("criar produto: a leitura das embalagens falha → recusa, nada criado", async () => {
      silenciar()
      banco.falha = "embalagens"
      expect((await createProduct(produto())).success).toBe(false)
      expect(banco.chamadas).toEqual([])
    })

    it("vínculos de uma opção: a leitura do tipo falha → recusa, nenhum vínculo apagado", async () => {
      banco.tipoDaOpcao = "packaging"
      banco.falha = "opcao"
      expect((await updateOptionProducts("e1", ["p1"])).success).toBe(false)
      expect(banco.chamadas).toEqual([])
    })
  })
})
