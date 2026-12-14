// Acompanhamento público (item 39c-2b): o que o livro financeiro registrou, sem
// valores; falha ou resposta incompleta = "não verificado", nunca "sem pagamento".
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  pedido: { code: "PED-ABCD2345", status: "pending_payment", created_at: "2026-12-14T12:00:00Z", product_name: "Caneta" } as Record<string, unknown> | null,
  livro: { data: [] as unknown[] | null, error: null as { code: string } | null },
  lanca: false,
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: async () => ({ data: banco.pedido ? [banco.pedido] : [], error: null }) }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => {
      if (banco.lanca) throw new TypeError("fetch failed")
      return banco.livro
    },
  }),
}))

const { trackOrder } = await import("@/app/(public)/pedido/acompanhar/actions")

beforeEach(() => {
  banco.pedido = { code: "PED-ABCD2345", status: "pending_payment", created_at: "2026-12-14T12:00:00Z", product_name: "Caneta" }
  banco.livro = { data: [], error: null }
  banco.lanca = false
})

describe("trackOrder e o livro financeiro", () => {
  it("sem pagamento registrado: pede a entrada; parcial e recebido: avisos sem valores", async () => {
    banco.livro = { data: [{ codigo: "PED-ABCD2345", recebido: 0, falta_entrada: 5 }], error: null }
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBeNull()
    banco.livro = { data: [{ codigo: "PED-ABCD2345", recebido: 2, falta_entrada: 3 }], error: null }
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBe("parcial")
    banco.livro = { data: [{ codigo: "PED-ABCD2345", recebido: 5, falta_entrada: 0 }], error: null }
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBe("recebido")
  })
  it("erro, exceção ou pedido fora da resposta: não verificado (nunca \"sem pagamento\")", async () => {
    banco.livro = { data: null, error: { code: "PGRST202" } }
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBe("indisponivel")
    banco.livro = { data: [], error: null }
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBe("indisponivel")
    banco.lanca = true
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBe("indisponivel")
  })
  it("pedido que não aguarda pagamento: nem consulta o livro", async () => {
    banco.pedido = { ...banco.pedido!, status: "payment_confirmed" }
    banco.lanca = true
    expect((await trackOrder("PED-ABCD2345"))?.pagamento).toBeNull()
  })
})
