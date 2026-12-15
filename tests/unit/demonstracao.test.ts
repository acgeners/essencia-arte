// Modo demonstração (portfólio, 2026-12-15): as travas centrais. A compra e a
// simulação estão em checkout.test.ts; a trava do banco, em supabase/tests/demonstracao.sql.
import { afterEach, describe, expect, it, vi } from "vitest"
import { emDemonstracao } from "@/lib/demonstracao"
import { PIX_EM_DEMONSTRACAO, conferirConfiguracaoPix } from "@/lib/pix"
import { buildWhatsAppUrl, customerWhatsAppUrl, storeWhatsAppUrl, whatsappUrl } from "@/lib/whatsapp"

const supabase = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn() }))
/** Pedido antigo, aguardando pagamento, com o PIX gravado (como o painel o lê). */
const pedidoGravado = vi.hoisted(() => ({
  id: "00000000-0000-4000-8000-000000000001",
  code: "PED-TESTE234",
  status: "pending_payment",
  pix_copia_e_cola: "00020101021226...6304ABCD",
  pix_txid: "PEDTESTE234",
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: supabase,
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ maybeSingle: async () => ({ data: { ...pedidoGravado }, error: null }) }) }) }),
    }),
  }),
}))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const { signup } = await import("@/app/(public)/minha-conta/actions")
const { getOrderById } = await import("@/server/queries/orders")

const PIX_VALIDO = { PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "Essencia e Arte", PIX_MERCHANT_CITY: "PAULINIA" }

afterEach(() => {
  vi.unstubAllEnvs()
  supabase.signUp.mockReset()
})

describe("emDemonstracao", () => {
  it("na dúvida, demonstração: só a ausência, \"\" ou \"0\" deixam a loja vender", () => {
    for (const v of [undefined, "", "0", " 0 ", "  "]) expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: v })).toBe(false)
    // Valor digitado errado nunca reabre as compras.
    for (const v of ["1", " 1", "true", "sim", "false", "on"]) expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: v })).toBe(true)
  })
  it("sem argumento, lê a variável do ambiente", () => {
    expect(emDemonstracao()).toBe(false)
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "1")
    expect(emDemonstracao()).toBe(true)
  })
})

describe("PIX: nenhum é gerado na demonstração", () => {
  it("com a chave válida, a configuração vale fora da demonstração", () => {
    expect(conferirConfiguracaoPix(PIX_VALIDO).ok).toBe(true)
  })
  it("na demonstração, a configuração falha de propósito, mesmo com a chave válida", () => {
    expect(conferirConfiguracaoPix({ ...PIX_VALIDO, NEXT_PUBLIC_MODO_DEMONSTRACAO: "1" })).toEqual({
      ok: false,
      problemas: [PIX_EM_DEMONSTRACAO],
      avisos: [],
    })
  })
})

describe("WhatsApp: nenhuma conversa é aberta na demonstração", () => {
  it("fora dela, os links abrem o WhatsApp", () => {
    expect(whatsappUrl("5511999999999", "oi")).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?/)
  })
  it("na demonstração, todos os links (loja, cliente e mensagens prontas) levam à página da demonstração", () => {
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "1")
    for (const url of [
      whatsappUrl("5511999999999", "oi"),
      storeWhatsAppUrl("Olá"),
      customerWhatsAppUrl("(11) 98765-4321", "Seu pedido"),
      buildWhatsAppUrl("(11) 98765-4321", "pending_payment", "Cliente", "PED-TESTE234"),
    ]) {
      expect(url).toBe("/demonstracao#whatsapp")
    }
  })
})

describe("cadastro: desativado na demonstração", () => {
  const form = () => {
    const f = new FormData()
    f.set("name", "Pessoa Real")
    f.set("email", "pessoa@example.com")
    f.set("password", "senha-segura")
    return f
  }
  it("na demonstração, recusa no servidor sem chamar o Auth", async () => {
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "1")
    expect(await signup(form())).toEqual({ error: expect.stringContaining("demonstração") })
    expect(supabase.signUp).not.toHaveBeenCalled()
  })
  it("fora dela, o cadastro segue para o Auth", async () => {
    supabase.signUp.mockResolvedValue({ error: null })
    supabase.signInWithPassword.mockResolvedValue({ error: null })
    await signup(form())
    expect(supabase.signUp).toHaveBeenCalledTimes(1)
  })
})

describe("painel: o PIX gravado não sai do servidor na demonstração", () => {
  it("fora da demonstração, o pedido vem com o PIX gravado", async () => {
    expect(await getOrderById("00000000-0000-4000-8000-000000000001")).toMatchObject({ pix_copia_e_cola: pedidoGravado.pix_copia_e_cola })
  })
  it("na demonstração, o PIX gravado vem vazio (o txid fica, para a conferência)", async () => {
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "1")
    const pedido = await getOrderById("00000000-0000-4000-8000-000000000002")
    expect(pedido).toMatchObject({ pix_copia_e_cola: null, pix_txid: "PEDTESTE234", code: "PED-TESTE234" })
    expect(JSON.stringify(pedido)).not.toContain("000201")
  })
})
