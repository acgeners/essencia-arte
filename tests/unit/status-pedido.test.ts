// updateOrderStatus (item 37) com o banco simulado: o que a action manda ao
// banco e como traduz as respostas. As regras em si (matriz, estoque, corridas)
// são testadas no banco local: supabase/tests/pedidos.sql e tests/concorrencia.
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  admin: true,
  respostaUpdate: { data: [] as unknown[] | null, error: null as { code: string; message: string } | null },
  statusAtual: null as { status: string } | null,
  chamadas: [] as unknown[][],
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () =>
    banco.admin
      ? {
          user: { id: "admin" },
          supabase: {
            from(tabela: string) {
              let modo = "select"
              const q = {
                update(valores: unknown) {
                  modo = "update"
                  banco.chamadas.push(["update", tabela, valores])
                  return q
                },
                eq(coluna: string, valor: unknown) {
                  banco.chamadas.push(["eq", coluna, valor])
                  return q
                },
                select(colunas: string): unknown {
                  if (modo === "update") {
                    banco.chamadas.push(["select", colunas])
                    return Promise.resolve(banco.respostaUpdate)
                  }
                  return q
                },
                maybeSingle: () => Promise.resolve({ data: banco.statusAtual }),
              }
              return q
            },
          },
        }
      : null
  ),
}))

const { updateOrderStatus } = await import("@/app/(admin)/admin/pedidos/actions")
const ID = "00000000-0000-4000-8000-0000000000aa"

beforeEach(() => {
  banco.admin = true
  banco.respostaUpdate = { data: [{ status: "payment_confirmed" }], error: null }
  banco.statusAtual = null
  banco.chamadas = []
})

describe("updateOrderStatus", () => {
  it("quem não é admin não chega ao banco", async () => {
    banco.admin = false
    expect(await updateOrderStatus(ID, "pending_payment", "payment_confirmed")).toMatchObject({ success: false })
    expect(banco.chamadas).toEqual([])
  })

  it("status desconhecido é recusado antes do banco", async () => {
    expect((await updateOrderStatus(ID, "pending_payment", "pago")).success).toBe(false)
    expect((await updateOrderStatus(ID, "xyz", "cancelled")).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("muda só se o pedido ainda estiver no status que a tela mostrava; o resto fica com o banco", async () => {
    expect(await updateOrderStatus(ID, "pending_payment", "payment_confirmed")).toEqual({ success: true })
    expect(banco.chamadas).toEqual([
      ["update", "orders", { status: "payment_confirmed" }], // sem updated_at: o gatilho cuida
      ["eq", "id", ID],
      ["eq", "status", "pending_payment"],
      ["select", "status"],
    ])
  })

  it("cancelar usa o mesmo caminho (o gatilho devolve o estoque)", async () => {
    banco.respostaUpdate = { data: [{ status: "cancelled" }], error: null }
    expect(await updateOrderStatus(ID, "ready", "cancelled")).toEqual({ success: true })
    expect(banco.chamadas[0]).toEqual(["update", "orders", { status: "cancelled" }])
  })

  it("status mudou depois que a página abriu: nada muda e a mensagem diz o status atual", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.statusAtual = { status: "cancelled" }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false, conflict: true, currentStatus: "cancelled" })
    expect(res.success === false && res.error).toContain('já está como "Cancelado"')
    expect(res.success === false && res.error).toContain("Nada foi alterado")
  })

  it("pedido inexistente", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.statusAtual = null
    expect(await updateOrderStatus(ID, "pending_payment", "cancelled")).toEqual({ success: false, error: "Pedido não encontrado." })
  })

  it("transição recusada pelo banco (23514): mensagem com os dois status", async () => {
    banco.respostaUpdate = { data: null, error: { code: "23514", message: "Transição de status não permitida" } }
    const res = await updateOrderStatus(ID, "shipped", "cancelled")
    expect(res.success === false && res.error).toBe(
      'Essa mudança não é permitida: de "Enviado" para "Cancelado". Nada foi alterado.'
    )
  })

  it("outro erro do banco: mensagem genérica, sem detalhes internos", async () => {
    banco.respostaUpdate = { data: null, error: { code: "57014", message: "canceling statement due to timeout" } }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false })
    expect(res.success === false && res.error).toContain("Nada foi alterado")
    expect(res.success === false && res.error).not.toContain("timeout")
  })
})
