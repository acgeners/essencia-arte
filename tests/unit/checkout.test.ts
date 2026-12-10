// Server actions do checkout com o banco simulado: confere o que o servidor
// valida e o que ele mandaria gravar. Nenhum banco é chamado.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ID, catalogo, entregaCorreios, peca, retirada } from "../fixtures/catalogo"

const banco = vi.hoisted(() => ({
  rpc: vi.fn(),
  usuario: null as { id: string } | null,
}))

vi.mock("@/server/queries/catalog", () => ({ getFullCatalog: vi.fn(async () => catalogo) }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: banco.usuario } }) },
  })),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: banco.rpc,
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { code: "PED-TESTE234" } }) }) }) }),
  }),
}))

const { createCartOrderAction, createPixPayload } = await import("@/app/(public)/pedido/confirmacao/actions")

const cliente = { name: "Cliente Teste", phone: "(19) 99999-9999", email: "cliente@teste.invalid", notes: "" }

beforeEach(() => {
  banco.rpc.mockReset()
  banco.rpc.mockResolvedValue({ data: "00000000-0000-4000-8000-0000000000aa", error: null })
  banco.usuario = null
})

function chamadaAoBanco() {
  expect(banco.rpc).toHaveBeenCalledTimes(1)
  const [funcao, params] = banco.rpc.mock.calls[0]!
  expect(funcao).toBe("create_order_from_cart")
  return params
}

describe("createCartOrderAction: o servidor recalcula tudo", () => {
  it("sacola com 2 peças e PAC: valores do catálogo e um frete só", async () => {
    const res = await createCartOrderAction(
      { items: [peca({ nome: "Ana", extras: [ID.pompom] }), peca({ productId: ID.chaveiro })], delivery: entregaCorreios() },
      cliente
    )
    expect(res).toMatchObject({ success: true, code: "PED-TESTE234", total: 45.4, shippingFee: 12.9, deposit: 22.7 })
    const p = chamadaAoBanco()
    expect(p).toMatchObject({
      p_subtotal: 32.5, // (12 + 2 + 3) + 15,50
      p_shipping_cost: 12.9,
      p_total: 45.4,
      p_deposit: 22.7,
      p_balance: 22.7,
      p_shipping_id: ID.pac,
      p_customer_id: null,
    })
    expect(p.p_items).toHaveLength(2)
    expect(p.p_items[0]).toMatchObject({ product_id: ID.caneta, price: 17, personalization_name: "Ana", extras: [{ id: ID.pompom, price: 3 }] })
    expect(p.p_items[1]).toMatchObject({ product_id: ID.chaveiro, price: 15.5, personalization_name: null, extras: [] })
    expect(p.p_shipping_address).toEqual({
      zip_code: "13140735", street: "Rua das Flores", number: "12", complement: "", district: "Centro", city: "Paulínia", state: "SP",
    })
  })

  it("preço ou frete adulterados no navegador não chegam ao banco", async () => {
    const adulterada = { ...peca(), price: 0.01, subtotal: 0.01 } as ReturnType<typeof peca>
    const entrega = entregaCorreios({ shippingQuote: { optionId: ID.pac, name: "PAC", price: 0, minDays: 1, maxDays: 1 } })
    await createCartOrderAction({ items: [adulterada], delivery: entrega }, cliente)
    expect(chamadaAoBanco()).toMatchObject({ p_subtotal: 12, p_shipping_cost: 12.9, p_total: 24.9 })
  })

  it("retirada: sem frete e sem endereço", async () => {
    await createCartOrderAction({ items: [peca()], delivery: retirada }, cliente)
    expect(chamadaAoBanco()).toMatchObject({ p_shipping_cost: 0, p_total: 12, p_deposit: 6, p_shipping_address: null })
  })

  it("comprador logado: pedido ligado à conta dele (SEC-8)", async () => {
    banco.usuario = { id: "00000000-0000-4000-8000-0000000000cc" }
    await createCartOrderAction({ items: [peca()], delivery: retirada }, cliente)
    expect(chamadaAoBanco()).toMatchObject({ p_customer_id: "00000000-0000-4000-8000-0000000000cc" })
  })
})

describe("createCartOrderAction: o que é recusado antes do banco", () => {
  const casos: Array<[string, Parameters<typeof createCartOrderAction>[0], string]> = [
    ["sacola vazia", { items: [], delivery: retirada }, "Sua sacola está vazia."],
    ["produto inexistente", { items: [peca({ productId: "nao-existe" })], delivery: retirada }, "Produto não encontrado."],
    ["adicional inexistente ou inativo", { items: [peca({ extras: ["nao-existe"] })], delivery: retirada }, "não está mais disponível"],
    ["adicional de outro produto", { items: [peca({ extras: [ID.extraSoChaveiro] })], delivery: retirada }, "não está mais disponível"],
    ["cor de outro produto", { items: [peca({ primaryId: ID.corSoChaveiro })], delivery: retirada }, "não está mais disponível"],
    ["2ª cor de outro produto", { items: [peca({ secondaryId: ID.corSoChaveiro })], delivery: retirada }, "não está mais disponível"],
    ["glitter inexistente", { items: [peca({ glitterId: "nao-existe" })], delivery: retirada }, "não está mais disponível"],
    ["nome acima do limite", { items: [peca({ nome: "N".repeat(16) })], delivery: retirada }, "Nome da personalização longo demais."],
    ["mais de 20 peças", { items: Array.from({ length: 21 }, () => peca()), delivery: retirada }, "até 20 peças"],
    ["sem forma de entrega", { items: [peca()], delivery: { ...retirada, shippingOptionId: null } }, "Escolha a forma de entrega."],
    ["Correios sem número", { items: [peca()], delivery: entregaCorreios({ numero: "" }) }, "Informe o número"],
  ]
  it.each(casos)("%s", async (_nome, cart, erro) => {
    const res = await createCartOrderAction(cart, cliente)
    expect(res.success).toBe(false)
    expect(res.error).toContain(erro)
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ["sem nome", { ...cliente, name: "  " }, "Informe seu nome."],
    ["telefone curto", { ...cliente, phone: "123" }, "Telefone inválido."],
    ["observação enorme", { ...cliente, notes: "x".repeat(2001) }, "grandes demais"],
  ])("comprador: %s", async (_nome, dados, erro) => {
    const res = await createCartOrderAction({ items: [peca()], delivery: retirada }, dados)
    expect(res).toMatchObject({ success: false })
    expect(res.error).toContain(erro)
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  // O passo 3 do wizard exige a cor principal, mas o servidor não confere.
  it.fails("LACUNA conhecida: peça sem cor principal deveria ser recusada pelo servidor", async () => {
    const res = await createCartOrderAction({ items: [peca({ primaryId: null })], delivery: retirada }, cliente)
    expect(res.success).toBe(false)
  })
})

describe("createCartOrderAction: erros do banco", () => {
  it("estoque acabou no meio: mensagem própria e nada cobrado", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { message: "Extra fora de estoque: 123" } })
    const res = await createCartOrderAction({ items: [peca({ extras: [ID.pompom] })], delivery: retirada }, cliente)
    expect(res).toMatchObject({ success: false })
    expect(res.error).toContain("acabaram de esgotar")
  })

  it("outro erro do banco: mensagem genérica", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } })
    const res = await createCartOrderAction({ items: [peca()], delivery: retirada }, cliente)
    expect(res).toMatchObject({ success: false, error: expect.stringContaining("Nada foi gravado") })
  })
})

describe("createPixPayload", () => {
  it("sem PIX_KEY: sem QR (a tela manda combinar pelo WhatsApp)", async () => {
    vi.stubEnv("PIX_KEY", "")
    expect(await createPixPayload(10)).toEqual({ payload: null })
    vi.unstubAllEnvs()
  })

  it("valor inválido: sem QR", async () => {
    vi.stubEnv("PIX_KEY", "+5519999999999")
    expect(await createPixPayload(0)).toEqual({ payload: null })
    expect(await createPixPayload(Number.NaN)).toEqual({ payload: null })
    vi.unstubAllEnvs()
  })

  it("com chave: QR com o valor pedido", async () => {
    vi.stubEnv("PIX_KEY", "+5519999999999")
    vi.stubEnv("PIX_MERCHANT_NAME", "Loja Teste")
    vi.stubEnv("PIX_MERCHANT_CITY", "Paulinia")
    const { payload } = await createPixPayload(18.45)
    expect(payload).toContain("540518.45")
    expect(payload).toContain("5910Loja Teste")
    expect(payload).toContain("6008PAULINIA")
    vi.unstubAllEnvs()
  })

  // Em 08/12 a chave de celular sem +55 gerou um QR que o banco não encontrava.
  it.fails("LACUNA conhecida: chave de celular sem +55 deveria ser recusada", async () => {
    vi.stubEnv("PIX_KEY", "19999999999")
    try {
      expect(await createPixPayload(10)).toEqual({ payload: null })
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
