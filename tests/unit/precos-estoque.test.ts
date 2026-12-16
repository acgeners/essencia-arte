// COE-36 (preços válidos) e COE-37 (ajuste de estoque condicional).
// A regra do banco está em supabase/tests/catalogo.sql; a corrida reserva ×
// ajuste, em tests/concorrencia/catalogo.mjs; o painel, em tests/e2e/painel-catalogo.mjs.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PRECO_INVALIDO, lerPreco } from "@/lib/catalogo/preco"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"

const banco = vi.hoisted(() => ({
  chamadas: [] as unknown[][],
  linhasAtualizadas: 1,
  atual: 9 as number | null,
  erroInsercao: null as null | { code: string },
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => ({
    user: { id: "admin" },
    supabase: {
      from(tabela: string) {
        const q = {
          update: (v: unknown) => (banco.chamadas.push(["update", tabela, v]), q),
          insert: (v: unknown) => {
            banco.chamadas.push(["insert", tabela, v])
            return Promise.resolve({ error: banco.erroInsercao })
          },
          eq: (c: string, v: unknown) => (banco.chamadas.push(["eq", c, v]), q),
          select: () => q,
          maybeSingle: () => Promise.resolve({ data: banco.atual === null ? null : { quantity: banco.atual }, error: null }),
          then: (ok: (r: unknown) => unknown) =>
            Promise.resolve({ data: Array.from({ length: banco.linhasAtualizadas }, () => ({ quantity: 25 })), error: null }).then(ok),
        }
        return q
      },
    },
  })),
}))

const { updateInventory } = await import("@/app/(admin)/admin/estoque/actions")
const { createProduct } = await import("@/app/(admin)/admin/produtos/actions")
const { createOption } = await import("@/app/(admin)/admin/opcoes/actions")

describe("COE-36: lerPreco, igual na tela e no servidor", () => {
  const produto = (v: unknown) => lerPreco(v, { permiteZero: false })
  const opcao = (v: unknown) => lerPreco(v, { permiteZero: true, vazioVale: 0 })

  it("aceita vírgula ou ponto, até 2 casas, e converte sem erro de arredondamento", () => {
    expect(produto("12")).toEqual({ ok: true, valor: 12 })
    expect(produto("12,5")).toEqual({ ok: true, valor: 12.5 })
    expect(produto(" 0.10 ")).toEqual({ ok: true, valor: 0.1 })
    expect(produto("99999,99")).toEqual({ ok: true, valor: 99999.99 })
    expect(produto(45)).toEqual({ ok: true, valor: 45 })
  })

  it("recusa nulo, vazio, NaN, infinito, negativo, zero no produto, expoente, milhar, sobra de texto e acima do máximo", () => {
    for (const v of [null, undefined, "", "   ", NaN, Infinity, -1, "-1", "0", "0,00", "1e3", "1.234,56", "12abc", "12,345", "100000", {}, true]) {
      expect(produto(v).ok, String(v)).toBe(false)
    }
    expect(produto("12abc")).toEqual({ ok: false, erro: PRECO_INVALIDO })
  })

  it("opção: vazio vale zero (grátis); zero aceito; negativo e texto, não", () => {
    expect(opcao("")).toEqual({ ok: true, valor: 0 })
    expect(opcao(null)).toEqual({ ok: true, valor: 0 })
    expect(opcao("0")).toEqual({ ok: true, valor: 0 })
    expect(opcao("2,50")).toEqual({ ok: true, valor: 2.5 })
    expect(opcao("-0,01").ok).toBe(false)
    expect(opcao("abc").ok).toBe(false)
  })

  it("a recusa do banco (23514) pela regra de preço vira mensagem de preço, não de prazo", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const erro = { code: "23514", message: 'new row for relation "products" violates check constraint "products_base_price_valido"' }
    expect(mensagemDoCatalogo(erro, "salvar_produto")).toMatch(/Preço inválido/)
    expect(mensagemDoCatalogo({ code: "23514", message: "prazo" }, "salvar_produto")).toMatch(/Prazo inválido/)
  })
})

describe("COE-36: as ações do painel recusam antes de chegar ao banco", () => {
  beforeEach(() => (banco.chamadas = []))
  const form = (campos: Record<string, string>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(campos)) f.append(k, v)
    return f
  }

  it("produto com preço inválido, zero ou vazio: recusado, nada gravado", async () => {
    for (const basePrice of ["12abc", "-5", "0", ""]) {
      const r = await createProduct(form({ name: "X", basePrice, productionDaysMin: "3", productionDaysMax: "5", categoryId: "c" }))
      expect(r.success, basePrice).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })

  it("opção com preço negativo ou texto: recusada, nada gravado (antes virava zero)", async () => {
    for (const price of ["-1", "abc"]) {
      const r = await createOption(form({ name: "Y", type: "extra", price }))
      expect(r.success, price).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })
})

describe("COE-37: ajuste de estoque condicional", () => {
  const OPCAO = "11111111-1111-4111-8111-111111111111"
  beforeEach(() => {
    banco.chamadas = []
    banco.linhasAtualizadas = 1
    banco.atual = 9
    banco.erroInsercao = null
  })

  it("grava só onde a quantidade ainda é a esperada", async () => {
    expect(await updateInventory({ optionId: OPCAO, quantidade: 25, esperado: 10, temLinha: true })).toEqual({ success: true })
    expect(banco.chamadas).toContainEqual(["eq", "quantity", 10])
    expect(banco.chamadas).toContainEqual(["eq", "option_id", OPCAO])
  })

  it("a quantidade mudou (reserva): nada gravado, a resposta traz a atual", async () => {
    banco.linhasAtualizadas = 0
    const r = await updateInventory({ optionId: OPCAO, quantidade: 25, esperado: 10, temLinha: true })
    expect(r).toMatchObject({ success: false, conflito: true, atual: 9 })
    expect(r.success === false && r.error).toMatch(/mudou desde que a tela abriu.*agora são 9/)
  })

  it("item sem linha: cria só se ninguém criou antes (23505 vira conflito)", async () => {
    expect(await updateInventory({ optionId: OPCAO, quantidade: 3, esperado: 0, temLinha: false })).toEqual({ success: true })
    banco.erroInsercao = { code: "23505" }
    banco.atual = 2
    expect(await updateInventory({ optionId: OPCAO, quantidade: 3, esperado: 0, temLinha: false })).toMatchObject({ conflito: true, atual: 2 })
  })

  it("quantidade inválida, base inválida ou item inválido: recusa sem tocar no banco", async () => {
    for (const e of [
      { optionId: OPCAO, quantidade: -1, esperado: 0, temLinha: true },
      { optionId: OPCAO, quantidade: 1.5, esperado: 0, temLinha: true },
      { optionId: OPCAO, quantidade: NaN, esperado: 0, temLinha: true },
      { optionId: OPCAO, quantidade: 2_000_000, esperado: 0, temLinha: true },
      { optionId: OPCAO, quantidade: 1, esperado: -1, temLinha: true },
      { optionId: "x", quantidade: 1, esperado: 0, temLinha: true },
    ]) {
      expect((await updateInventory(e)).success).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })
})
