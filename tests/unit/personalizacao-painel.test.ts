// Bloco F, F3: gravações do painel. A gravação do editor da personalização
// (salvarPersonalizacao) e a edição de opções da biblioteca (updateOption, tipo Material).
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Configuracao } from "@/lib/montagem/configuracao"

const u = (n: number) => `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`
const PRODUTO = u(1), COR_A = u(11), COR_B = u(12), COR_C = u(13), ENVIO = u(21), FITA = u(31)

const banco = vi.hoisted(() => ({
  admin: true,
  chamadas: [] as unknown[][],
  versao: 3,
  vinculos: [] as { option_id: string; options: { type: string } }[],
  opcoes: [] as { id: string; type: string; name: string }[],
  tipoDaOpcao: "color",
  erroRpc: null as null | { code: string; message: string; hint?: string },
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => banco.admin ? {
    user: { id: "admin" },
    supabase: {
      rpc: async (funcao: string, args: unknown) => {
        banco.chamadas.push(["rpc", funcao, args])
        return banco.erroRpc ? { data: null, error: banco.erroRpc } : { data: PRODUTO, error: null }
      },
      from(tabela: string) {
        const q = {
          select: () => q,
          update: (v: unknown) => (banco.chamadas.push(["update", tabela, v]), q),
          insert: (v: unknown) => (banco.chamadas.push(["insert", tabela, v]), q),
          eq: () => q,
          maybeSingle: async () => ({
            data: tabela === "products"
              ? { name: "Caneta", base_price: 12, production_days_min: 3, production_days_max: 5, category_id: "cat1", images: ["a.jpg"],
                  personalizacao: { formato: 1, versao: banco.versao, campos: [] }, product_options: banco.vinculos }
              : { type: banco.tipoDaOpcao },
            error: null,
          }),
          single: async () => ({ data: { id: "nova" }, error: null }),
          then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: tabela === "options" ? banco.opcoes : [], error: null }).then(ok),
        }
        return q
      },
    },
  } : null),
}))

const { salvarPersonalizacao } = await import("@/app/(admin)/admin/produtos/[id]/personalizacao/actions")
const { updateOption, createOption } = await import("@/app/(admin)/admin/opcoes/actions")

/** Cores (biblioteca) e Frase, só com a cor A. */
const config = (): Configuracao => ({
  formato: 1,
  versao: 3,
  campos: [
    { id: u(101), tipo: "escolha", rotulo: "  Cores ", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true },
    { id: u(102), tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 20, preco: 2, ativo: true,
      condicao: { campo: u(101), operador: "inclui", escolhas: [COR_A] } },
  ],
})
type Args = { p_produto: string; p_dados: Record<string, unknown> & { personalizacao: Configuracao }; p_tipos_editados: string[]; p_versao_esperada: number }

describe("F3: gravação do editor da personalização", () => {
  beforeEach(() => {
    banco.admin = true
    banco.chamadas = []
    banco.versao = 4 // como fica no banco depois da gravação (a releitura devolve)
    banco.erroRpc = null
    banco.opcoes = [
      { id: COR_A, type: "color", name: "Rosa" }, { id: COR_B, type: "color", name: "Azul" }, { id: COR_C, type: "color", name: "Verde" },
      { id: ENVIO, type: "shipping", name: "Retirada" }, { id: FITA, type: "material", name: "Fita" },
    ]
    // Como o banco ficou depois da gravação: A e C (C gravado por outra tela) e o envio.
    banco.vinculos = [COR_A, COR_C].map((id) => ({ option_id: id, options: { type: "color" } })).concat({ option_id: ENVIO, options: { type: "shipping" } })
  })
  const envio = (over: Partial<Parameters<typeof salvarPersonalizacao>[0]> = {}) => ({
    produtoId: PRODUTO, versaoCarregada: 3, configuracao: config(), vinculosAntes: [COR_A, COR_B, ENVIO], vinculosDepois: [COR_A, ENVIO], ...over,
  })

  it("uma chamada a salvar_produto: só a configuração limpa (versão + 1) e a diferença dos vínculos da biblioteca, com a versão esperada; nada lido antes", async () => {
    const r = await salvarPersonalizacao(envio())
    expect(r.ok).toBe(true)
    expect(banco.chamadas).toHaveLength(1)
    const [, funcao, args] = banco.chamadas[0] as [string, string, Args]
    expect(funcao).toBe("salvar_produto")
    expect(args.p_versao_esperada).toBe(3)
    expect(args.p_tipos_editados).toEqual(["color", "glitter", "tassel_color", "extra", "material"])
    // Nem nome, nem preço, nem imagens: o banco mantém. B saiu (o editor desmarcou); o envio não é desta tela.
    expect(Object.keys(args.p_dados).sort()).toEqual(["personalizacao", "vinculos_adicionar", "vinculos_remover"])
    expect(args.p_dados).toMatchObject({ vinculos_adicionar: [], vinculos_remover: [COR_B] })
    expect(args.p_dados.personalizacao.versao).toBe(4)
    expect(args.p_dados.personalizacao.campos[0]!.rotulo).toBe("Cores")
  })

  it("devolve o produto como ficou no banco (com o que outras telas gravaram), para o editor seguir dele sem remontar", async () => {
    const r = await salvarPersonalizacao(envio())
    expect(r).toEqual({ ok: true, versao: 4, gravado: { configuracao: { formato: 1, versao: 4, campos: [] }, vinculos: [COR_A, COR_C, ENVIO] } })
  })

  it("outra tela gravou o produto depois que o editor o abriu → o banco recusa (EA009) e a resposta é de conflito", async () => {
    banco.erroRpc = { code: "EA009", message: "alterado" }
    expect(await salvarPersonalizacao(envio())).toMatchObject({ ok: false, conflito: true, erro: expect.stringMatching(/outra tela/) })
  })

  it("condição cita uma opção que outra tela desvinculou → o banco recusa (chave do índice) e a resposta é de conflito", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    banco.erroRpc = { code: "23503", message: 'violates foreign key constraint "personalizacao_referencias_vinculo_fkey"' }
    expect(await salvarPersonalizacao(envio())).toMatchObject({ ok: false, conflito: true, erro: expect.stringMatching(/não oferece mais/) })
  })

  it("configuração inválida → mensagens no campo, nada gravado", async () => {
    const c = config()
    c.campos[1] = { ...c.campos[1]!, rotulo: "", condicao: { campo: u(101), operador: "inclui", escolhas: [] } }
    const r = await salvarPersonalizacao(envio({ configuracao: c }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.problemas).toEqual(expect.arrayContaining([
      { campo: u(102), escolha: null, mensagem: "Dê um nome ao campo: de 1 a 60 caracteres, numa linha." },
      { campo: u(102), escolha: null, mensagem: "Marque pelo menos uma opção na condição." },
    ]))
    expect(banco.chamadas).toEqual([])
  })

  it("sem ser administração, ou com dados malformados → recusa sem tocar no banco", async () => {
    banco.admin = false
    expect(await salvarPersonalizacao(envio())).toMatchObject({ ok: false, erro: expect.stringMatching(/administradores/) })
    banco.admin = true
    expect((await salvarPersonalizacao(envio({ produtoId: "x" }))).ok).toBe(false)
    expect((await salvarPersonalizacao(envio({ vinculosDepois: ["nao-e-id"] }))).ok).toBe(false)
    expect((await salvarPersonalizacao(envio({ versaoCarregada: 0 }))).ok).toBe(false)
    expect((await salvarPersonalizacao(envio({ configuracao: null as unknown as Configuracao }))).ok).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("configuração malformada vinda do navegador (campo nulo, rótulo que não é texto) → problemas apontados, sem erro do servidor", async () => {
    const ruim = { formato: 1, versao: 3, campos: [null, { ...config().campos[0]!, rotulo: 7 }] } as unknown as Configuracao
    const r = await salvarPersonalizacao(envio({ configuracao: ruim }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.problemas?.length).toBeGreaterThan(0)
    expect(banco.chamadas).toEqual([])
  })
})

describe("F3: biblioteca de opções (nome, preço, cor; tipo Material)", () => {
  beforeEach(() => {
    banco.admin = true
    banco.chamadas = []
    banco.tipoDaOpcao = "color"
  })
  const form = (campos: Record<string, string>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(campos)) f.append(k, v)
    return f
  }

  it("edita nome, preço e cor (maiúsculas, como o banco exige); tipo e físico não vão", async () => {
    expect((await updateOption(COR_A, form({ name: " Rosa claro ", price: "1,50", corHex: "#ffaacc", type: "glitter", isTangible: "on" }))).success).toBe(true)
    expect(banco.chamadas).toEqual([["update", "options", { name: "Rosa claro", price: 1.5, cor_hex: "#FFAACC" }]])
  })

  it("cor só nos tipos com amostra; cor inválida, nome vazio ou preço inválido → recusa, nada gravado", async () => {
    banco.tipoDaOpcao = "extra"
    expect((await updateOption(COR_A, form({ name: "Pompom", price: "3", corHex: "#FFFFFF" }))).success).toBe(true)
    expect(banco.chamadas).toEqual([["update", "options", { name: "Pompom", price: 3 }]])
    banco.chamadas = []
    banco.tipoDaOpcao = "color"
    expect((await updateOption(COR_A, form({ name: "Rosa", price: "0", corHex: "rosa" }))).success).toBe(false)
    expect((await updateOption(COR_A, form({ name: "  ", price: "0" }))).success).toBe(false)
    expect((await updateOption(COR_A, form({ name: "Rosa", price: "-1" }))).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("cadastra o tipo Material (para as listas) e a cor de uma cor nova", async () => {
    expect((await createOption(form({ name: "Fita de cetim", type: "material", price: "0", isTangible: "on" }))).success).toBe(true)
    expect(banco.chamadas[0]).toEqual(["insert", "options", { name: "Fita de cetim", type: "material", price: 0, is_tangible: true, is_active: true, cor_hex: null }])
    banco.chamadas = []
    expect((await createOption(form({ name: "Lilás", type: "color", price: "0", corHex: "#c8a2c8" }))).success).toBe(true)
    expect(banco.chamadas[0]).toEqual(["insert", "options", { name: "Lilás", type: "color", price: 0, is_tangible: false, is_active: true, cor_hex: "#C8A2C8" }])
  })
})
