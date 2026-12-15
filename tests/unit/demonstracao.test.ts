// Modo demonstração (portfólio, 2026-12-15): as travas centrais. A compra e a
// simulação estão em checkout.test.ts; a trava do banco, em supabase/tests/demonstracao.sql.
import { afterEach, describe, expect, it, vi } from "vitest"
import { emDemonstracao } from "@/lib/demonstracao"
import { PIX_EM_DEMONSTRACAO, conferirConfiguracaoPix } from "@/lib/pix"
import { buildWhatsAppUrl, customerWhatsAppUrl, storeWhatsAppUrl, whatsappUrl } from "@/lib/whatsapp"

const supabase = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: supabase }) }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const { signup } = await import("@/app/(public)/minha-conta/actions")

const PIX_VALIDO = { PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "Essencia e Arte", PIX_MERCHANT_CITY: "PAULINIA" }

afterEach(() => {
  vi.unstubAllEnvs()
  supabase.signUp.mockReset()
})

describe("emDemonstracao", () => {
  it("só o valor 1 liga o modo", () => {
    expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: "1" })).toBe(true)
    for (const v of [undefined, "", "0", "true", "sim", " 1"]) expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: v })).toBe(false)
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
