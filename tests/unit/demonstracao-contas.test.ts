// SEC-19 (contas existentes na demonstração) e RV-41 (acompanhamento só com
// dados fictícios). A trava do banco para cadastro e endereços está em
// supabase/tests/contas.sql; o navegador, em tests/e2e/demonstracao.mjs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CONTA_EM_DEMONSTRACAO, ENTRADA_EM_DEMONSTRACAO } from "@/lib/demonstracao"
import { PEDIDOS_DE_EXEMPLO, pedidoDeDemonstracao } from "@/lib/acompanhamento-demonstracao"

const s = vi.hoisted(() => ({
  usuario: null as null | { id: string; email: string; app_metadata: Record<string, unknown> },
  chamadas: [] as string[],
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: s.usuario } }),
      updateUser: async () => (s.chamadas.push("auth.updateUser"), { error: null }),
      signInWithPassword: async () => (s.chamadas.push("auth.signIn"), { data: { user: s.usuario }, error: null }),
      signOut: async (o: unknown) => (s.chamadas.push(`auth.signOut:${JSON.stringify(o)}`), { error: null }),
    },
    from: (t: string) => {
      s.chamadas.push(`from:${t}`)
      const q = {
        update: () => q, insert: () => q, delete: () => q, select: () => q, eq: () => q, neq: () => q, order: () => q,
        single: async () => ({ data: {}, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      }
      return q
    },
    rpc: async (nome: string) => {
      s.chamadas.push(`rpc:${nome}`)
      return { data: [{ code: "PED-REAL2345", status: "in_production", created_at: "2026-12-01T12:00:00Z", product_name: "Real" }], error: null }
    },
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    s.chamadas.push("admin")
    return { rpc: async () => ({ data: [], error: null }) }
  },
}))
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => s.chamadas.push("redirect")) }))

const conta = await import("@/app/(public)/minha-conta/actions")
const { login } = await import("@/app/(auth)/login/actions")
const { trackOrder } = await import("@/app/(public)/pedido/acompanhar/actions")

const CLIENTE = { id: "a1a1a1a1-0000-4000-8000-00000000c0a1", email: "cliente@teste.invalid", app_metadata: {} }
const ADMIN = { id: "c3c3c3c3-0000-4000-8000-00000000c0c3", email: "admin@teste.invalid", app_metadata: { role: "admin" } }
const form = (campos: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(campos)) f.set(k, v)
  return f
}
const endereco = { zip_code: "13140735", street: "Rua", number: "1", district: "Centro", city: "Paulinia", state: "SP" }
const senha = { current_password: "atual-123", new_password: "nova-1234", confirm_password: "nova-1234" }
const ID = "11111111-1111-4111-8111-111111111111"

beforeEach(() => {
  s.chamadas = []
})
afterEach(() => vi.unstubAllEnvs())

describe("SEC-19: na demonstração, contas que não são de administração não alteram nada", () => {
  it("perfil, senha e endereços: recusados antes de tocar no Auth ou no banco", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    s.usuario = CLIENTE
    const respostas = [
      await conta.updateProfile(form({ name: "Outro nome" })),
      await conta.updatePassword(form(senha)),
      await conta.createAddress(form(endereco)),
      await conta.updateAddress(ID, form(endereco)),
      await conta.deleteAddress(ID),
      await conta.setDefaultAddress(ID),
    ]
    for (const r of respostas) expect(r).toEqual({ error: CONTA_EM_DEMONSTRACAO })
    expect(s.chamadas).toEqual([])
  })

  it("a administração continua alterando o próprio perfil na demonstração", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    s.usuario = ADMIN
    expect(await conta.updateProfile(form({ name: "Admin" }))).toEqual({ success: true })
    expect(s.chamadas).toEqual(["auth.updateUser", "from:customers"])
  })

  it("fora da demonstração, o cliente altera como antes", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "")
    s.usuario = CLIENTE
    expect(await conta.updateProfile(form({ name: "Cliente" }))).toEqual({ success: true })
  })

  it("entrar: na demonstração, a sessão de quem não é administração é desfeita (só esta sessão)", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    s.usuario = CLIENTE
    expect(await login(form({ email: CLIENTE.email, password: "x" }))).toEqual({ error: ENTRADA_EM_DEMONSTRACAO })
    expect(s.chamadas).toEqual(["auth.signIn", 'auth.signOut:{"scope":"local"}'])
  })

  it("entrar: a administração entra na demonstração; fora dela, qualquer conta", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    s.usuario = ADMIN
    await login(form({ email: ADMIN.email, password: "x" }))
    expect(s.chamadas).toEqual(["auth.signIn", "redirect"])
    s.chamadas = []
    vi.stubEnv("MODO_DEMONSTRACAO", "")
    s.usuario = CLIENTE
    await login(form({ email: CLIENTE.email, password: "x" }))
    expect(s.chamadas).toEqual(["auth.signIn", "redirect"])
  })
})

describe("RV-41: acompanhamento na demonstração só com dados fictícios, sem banco", () => {
  const agora = new Date("2026-12-15T15:00:00Z")

  it("cada código de exemplo mostra o seu estágio; nenhum consulta o banco", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    for (const e of PEDIDOS_DE_EXEMPLO) {
      const r = await trackOrder(e.codigo.toLowerCase())
      expect(r).toMatchObject({ code: e.codigo, status: e.status, demonstracao: "exemplo" })
    }
    expect(s.chamadas).toEqual([])
  })

  it("código de compra simulada: aguardando pagamento, marcado como simulação; código real ou desconhecido: nada", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    expect(await trackOrder("DEMO-ABCD2345")).toMatchObject({ status: "pending_payment", demonstracao: "simulacao" })
    expect(await trackOrder("PED-REAL2345")).toBeNull()
    expect(await trackOrder("DEMO-XYZ")).toBeNull()
    expect(s.chamadas).toEqual([])
  })

  it("fora da demonstração, o acompanhamento consulta o banco como antes", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "")
    expect(await trackOrder("PED-REAL2345")).toMatchObject({ code: "PED-REAL2345", status: "in_production" })
    expect(s.chamadas).toContain("rpc:track_order")
  })

  it("datas relativas à consulta, prazo de pagamento de 48 h e entrada parcial no exemplo", () => {
    const pagamento = pedidoDeDemonstracao("DEMO-PAGAMENTO", agora)!
    expect(new Date(pagamento.pagarAte!).getTime() - new Date(pagamento.createdAt!).getTime()).toBe(48 * 3_600_000)
    expect(pedidoDeDemonstracao("DEMO-PARCIAL", agora)?.pagamento).toBe("parcial")
    expect(pedidoDeDemonstracao("DEMO-ENTREGUE", agora)?.pagarAte).toBeNull()
  })
})
