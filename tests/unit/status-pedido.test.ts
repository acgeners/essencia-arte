// updateOrderStatus (item 37) com o banco simulado: o que a action manda ao
// banco e como traduz as respostas. As regras em si (matriz, estoque, corridas)
// são testadas no banco local: supabase/tests/pedidos.sql e tests/concorrencia.
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  admin: true,
  respostaUpdate: { data: [] as unknown[] | null, error: null as { code: string; message: string } | null },
  updateLanca: false,
  statusAtual: null as { status: string } | null,
  erroLeitura: null as { code: string; message: string } | null,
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
                    if (banco.updateLanca) return Promise.reject(new TypeError("fetch failed"))
                    return Promise.resolve(banco.respostaUpdate)
                  }
                  return q
                },
                maybeSingle: () =>
                  Promise.resolve(banco.erroLeitura ? { data: null, error: banco.erroLeitura } : { data: banco.statusAtual, error: null }),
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
  banco.updateLanca = false
  banco.statusAtual = null
  banco.erroLeitura = null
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
    expect(res.success === false && res.error).toContain("não alterou nada")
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
      'Essa mudança não é permitida: de "Enviado" para "Cancelado". O banco recusou; esta ação não alterou nada.'
    )
  })

  it("outro erro do banco (com código): recusa confirmada, sem detalhes internos", async () => {
    banco.respostaUpdate = { data: null, error: { code: "57014", message: "canceling statement due to timeout" } }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false })
    expect(res.success === false && res.error).toContain("não alterou nada")
    expect(res.success === false && res.error).not.toContain("timeout")
  })

  it("erro do PostgREST (PGRST...): também é recusa confirmada", async () => {
    banco.respostaUpdate = { data: null, error: { code: "PGRST301", message: "JWT expired" } }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res.success === false && res.error).toContain("não alterou nada")
  })
})

describe("updateOrderStatus: resultado incerto (a resposta se perdeu)", () => {
  const semResposta = { data: null, error: { code: "", message: "TypeError: fetch failed" } }
  const naoAfirma = (erro: string) => {
    expect(erro).toContain("Não foi possível confirmar")
    expect(erro).not.toContain("não alterou nada")
    expect(erro).not.toMatch(/foi feita\./)
  }

  it("o status já é o pedido: informa o que se vê, sem afirmar que foi esta ação", async () => {
    banco.respostaUpdate = semResposta
    banco.statusAtual = { status: "payment_confirmed" }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "payment_confirmed" })
    if (!res.success) {
      naoAfirma(res.error)
      expect(res.error).toContain('está como "Pagamento confirmado"')
    }
  })

  it("o status ainda é o antigo: também incerto (a gravação pode estar em andamento)", async () => {
    banco.respostaUpdate = semResposta
    banco.statusAtual = { status: "pending_payment" }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "pending_payment" })
    if (!res.success) naoAfirma(res.error)
  })

  it("exceção na chamada: mesmo tratamento", async () => {
    banco.updateLanca = true
    banco.statusAtual = { status: "cancelled" }
    const res = await updateOrderStatus(ID, "ready", "cancelled")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "cancelled" })
    if (!res.success) naoAfirma(res.error)
  })

  it("nem a releitura funciona: não afirma nada, pede para conferir", async () => {
    banco.respostaUpdate = semResposta
    banco.erroLeitura = { code: "", message: "fetch failed" }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false, uncertain: true })
    if (!res.success) naoAfirma(res.error)
  })

  it("nenhuma linha atualizada mas a releitura falha: esta ação não alterou nada (garantido), sem dizer o status", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.erroLeitura = { code: "", message: "fetch failed" }
    const res = await updateOrderStatus(ID, "pending_payment", "payment_confirmed")
    expect(res).toMatchObject({ success: false, conflict: true })
    expect(res.success === false && res.uncertain).toBeFalsy()
    expect(res.success === false && res.error).toContain("não alterou nada")
  })

  it("recusa do banco: garantido que esta ação não alterou nada", async () => {
    banco.respostaUpdate = { data: null, error: { code: "23514", message: "x" } }
    const res = await updateOrderStatus(ID, "shipped", "cancelled")
    expect(res.success === false && res.error).toContain("esta ação não alterou nada")
    expect(res.success === false && res.uncertain).toBeFalsy()
  })
})
