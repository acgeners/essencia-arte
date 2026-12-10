// Bugs conhecidos, ainda não corrigidos (DIAGNOSTICO-E-PLANO.md). Cada teste
// confirma o comportamento ERRADO de hoje, exatamente, e leva o ID da pendência.
// Não entram em `pnpm test` (não são funcionalidade validada); rodam à parte
// com `pnpm bugs:abertos`. Um resultado "passed" aqui quer dizer "o bug continua
// aberto, exatamente como descrito", e não que algo foi aprovado.
//
// Se um destes falhar, o comportamento mudou:
//   - se foi a correção, mova o teste para tests/unit com o comportamento certo;
//   - se não, é uma regressão a investigar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { calculatePrice } from "@/lib/pricing/calculate"
import { generatePixPayload } from "@/lib/pix"
import { catalogo, peca, retirada } from "../fixtures/catalogo"
import { crcReferencia, tlv, valido } from "../fixtures/pix"

const banco = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock("@/server/queries/catalog", () => ({ getFullCatalog: vi.fn(async () => catalogo) }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } })),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: banco.rpc,
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { code: "PED-TESTE234" } }) }) }) }),
  }),
}))
const { createCartOrderAction, createPixPayload } = await import("@/app/(public)/pedido/confirmacao/actions")

const cliente = { name: "Cliente Teste", phone: "19999999999", email: "", notes: "" }
const pix = { key: "+5519999999999", merchantName: "Essencia e Arte", merchantCity: "PAULINIA", amount: 18.45 }

beforeEach(() => {
  banco.rpc.mockReset()
  banco.rpc.mockResolvedValue({ data: "00000000-0000-4000-8000-0000000000aa", error: null })
})
afterEach(() => vi.unstubAllEnvs())

describe("COE-22: PIX montado e configurado sem validação", () => {
  it("[BUG ABERTO COE-22] hoje: nome com acento sai com tamanho em caracteres e CRC que não confere nos bytes", () => {
    const p = generatePixPayload({ ...pix, merchantName: "Essência e Arte" })
    expect(p).toContain("5915Essência e Arte") // 15 caracteres, mas 16 bytes em UTF-8
    expect(crcReferencia(p.slice(0, -4))).not.toBe(p.slice(-4))
    expect(valido(p)).toBe(false)
  })

  it("[BUG ABERTO COE-22] hoje: cidade com acento sai inválida do mesmo jeito", () => {
    const p = generatePixPayload({ ...pix, merchantCity: "Paulínia" })
    expect(p).toContain("6008PAULÍNIA")
    expect(valido(p)).toBe(false)
  })

  it("[BUG ABERTO COE-22] hoje: chave de celular sem +55 é aceita e vai para o QR", async () => {
    vi.stubEnv("PIX_KEY", "19999999999")
    const { payload } = await createPixPayload(10)
    expect(payload).not.toBeNull()
    expect(tlv(tlv(payload!)["26"]!)["01"]).toBe("19999999999")
  })
})

describe("COE-23: taxa de personalização", () => {
  it("[BUG ABERTO COE-23] hoje: nome só com espaços cobra a taxa (R$ 12 + R$ 2)", () => {
    expect(calculatePrice(peca({ nome: "   " }), catalogo).subtotal).toBe(14)
  })
})

describe("COE-24: cor principal", () => {
  it("[BUG ABERTO COE-24] hoje: o servidor aceita e grava peça sem cor principal", async () => {
    const res = await createCartOrderAction({ items: [peca({ primaryId: null })], delivery: retirada }, cliente)
    expect(res.success).toBe(true)
    expect(banco.rpc.mock.calls[0]![1].p_items[0].primary_color_id).toBeNull()
  })
})
