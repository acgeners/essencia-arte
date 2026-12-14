// updateOrderStatus (item 37) e cancelarPedido (item 39c-1) com o banco
// simulado: o que as actions mandam ao banco e como traduzem as respostas. As regras em si (matriz, estoque, corridas)
// são testadas no banco local: supabase/tests/pedidos.sql e tests/concorrencia.
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  admin: true,
  respostaUpdate: { data: [] as unknown[] | null, error: null as { code: string; message: string } | null },
  updateLanca: false,
  statusAtual: null as { status: string } | null,
  erroLeitura: null as { code: string; message: string } | null,
  respostaRpc: { data: null as unknown, error: null as { code: string; message: string; details?: string; hint?: string } | null },
  rpcLanca: false,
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
            rpc(nome: string, args: unknown) {
              banco.chamadas.push(["rpc", nome, args])
              if (banco.rpcLanca) return Promise.reject(new TypeError("fetch failed"))
              return Promise.resolve(banco.respostaRpc)
            },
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

const { cancelarPedido, updateOrderStatus } = await import("@/app/(admin)/admin/pedidos/actions")
const ID = "00000000-0000-4000-8000-0000000000aa"

beforeEach(() => {
  banco.admin = true
  banco.respostaUpdate = { data: [{ status: "in_production" }], error: null }
  banco.updateLanca = false
  banco.statusAtual = null
  banco.erroLeitura = null
  banco.respostaRpc = { data: null, error: null }
  banco.rpcLanca = false
  banco.chamadas = []
})

describe("updateOrderStatus", () => {
  it("quem não é admin não chega ao banco", async () => {
    banco.admin = false
    expect(await updateOrderStatus(ID, "payment_confirmed", "in_production")).toMatchObject({ success: false })
    expect(banco.chamadas).toEqual([])
  })

  it("status desconhecido é recusado antes do banco", async () => {
    expect((await updateOrderStatus(ID, "pending_payment", "pago")).success).toBe(false)
    expect((await updateOrderStatus(ID, "xyz", "cancelled")).success).toBe(false)
    expect(banco.chamadas).toEqual([])
  })

  it("muda só se o pedido ainda estiver no status que a tela mostrava; o resto fica com o banco", async () => {
    expect(await updateOrderStatus(ID, "payment_confirmed", "in_production")).toEqual({ success: true })
    expect(banco.chamadas).toEqual([
      ["update", "orders", { status: "in_production" }], // sem updated_at: o gatilho cuida
      ["eq", "id", ID],
      ["eq", "status", "payment_confirmed"],
      ["select", "status"],
    ])
  })

  it("pago e entregue não passam por aqui (item 39c-2b: só pelo livro): recusados antes do banco", async () => {
    for (const [de, para] of [["pending_payment", "payment_confirmed"], ["shipped", "delivered"]] as const) {
      const res = await updateOrderStatus(ID, de, para)
      expect(res.success === false && res.error).toContain("botão do pedido")
    }
    expect(banco.chamadas).toEqual([])
  })

  it("cancelar não passa por aqui (item 39c-1): recusado antes do banco", async () => {
    for (const de of ["pending_payment", "payment_confirmed", "in_production", "ready"]) {
      const res = await updateOrderStatus(ID, de, "cancelled")
      expect(res).toMatchObject({ success: false })
      expect(res.success === false && res.error).toContain("Cancelar pedido")
    }
    expect(banco.chamadas).toEqual([])
  })

  it("status mudou depois que a página abriu: nada muda e a mensagem diz o status atual", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.statusAtual = { status: "cancelled" }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false, conflict: true, currentStatus: "cancelled" })
    expect(res.success === false && res.error).toContain('já está como "Cancelado"')
    expect(res.success === false && res.error).toContain("não alterou nada")
  })

  it("pedido inexistente", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.statusAtual = null
    expect(await updateOrderStatus(ID, "payment_confirmed", "in_production")).toEqual({ success: false, error: "Pedido não encontrado." })
  })

  it("transição recusada pelo banco (23514): mensagem com os dois status", async () => {
    banco.respostaUpdate = { data: null, error: { code: "23514", message: "Transição de status não permitida" } }
    const res = await updateOrderStatus(ID, "shipped", "in_production")
    expect(res.success === false && res.error).toBe(
      'Essa mudança não é permitida: de "Enviado" para "Em produção". O banco recusou; esta ação não alterou nada.'
    )
  })

  it("outro erro do banco (com código): recusa confirmada, sem detalhes internos", async () => {
    banco.respostaUpdate = { data: null, error: { code: "57014", message: "canceling statement due to timeout" } }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false })
    expect(res.success === false && res.error).toContain("não alterou nada")
    expect(res.success === false && res.error).not.toContain("timeout")
  })

  it("erro do PostgREST (PGRST...): também é recusa confirmada", async () => {
    banco.respostaUpdate = { data: null, error: { code: "PGRST301", message: "JWT expired" } }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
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
    banco.statusAtual = { status: "in_production" }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "in_production" })
    if (!res.success) {
      naoAfirma(res.error)
      expect(res.error).toContain('está como "Em produção"')
    }
  })

  it("o status ainda é o antigo: também incerto (a gravação pode estar em andamento)", async () => {
    banco.respostaUpdate = semResposta
    banco.statusAtual = { status: "payment_confirmed" }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "payment_confirmed" })
    if (!res.success) naoAfirma(res.error)
  })

  it("exceção na chamada: mesmo tratamento", async () => {
    banco.updateLanca = true
    banco.statusAtual = { status: "shipped" }
    const res = await updateOrderStatus(ID, "ready", "shipped")
    expect(res).toMatchObject({ success: false, uncertain: true, currentStatus: "shipped" })
    if (!res.success) naoAfirma(res.error)
  })

  it("nem a releitura funciona: não afirma nada, pede para conferir", async () => {
    banco.respostaUpdate = semResposta
    banco.erroLeitura = { code: "", message: "fetch failed" }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false, uncertain: true })
    if (!res.success) naoAfirma(res.error)
  })

  it("nenhuma linha atualizada mas a releitura falha: esta ação não alterou nada (garantido), sem dizer o status", async () => {
    banco.respostaUpdate = { data: [], error: null }
    banco.erroLeitura = { code: "", message: "fetch failed" }
    const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
    expect(res).toMatchObject({ success: false, conflict: true })
    expect(res.success === false && res.uncertain).toBeFalsy()
    expect(res.success === false && res.error).toContain("não alterou nada")
  })

  it("recusa do banco: garantido que esta ação não alterou nada", async () => {
    banco.respostaUpdate = { data: null, error: { code: "23514", message: "x" } }
    const res = await updateOrderStatus(ID, "shipped", "in_production")
    expect(res.success === false && res.error).toContain("esta ação não alterou nada")
    expect(res.success === false && res.uncertain).toBeFalsy()
  })
})

describe("cancelarPedido (item 39c-1)", () => {
  const A = "11111111-1111-4111-8111-111111111111"
  const devolucao = { modo: "decisao", materiais: { [A]: 2 }, nao_devolvidos: {}, em: "2026-12-14T15:00:00Z" }

  it("quem não é admin não chega ao banco", async () => {
    banco.admin = false
    expect(await cancelarPedido(ID, "ready", { [A]: 1 })).toMatchObject({ success: false })
    expect(banco.chamadas).toEqual([])
  })

  it("pedido, status ou decisão inválidos são recusados antes do banco", async () => {
    expect((await cancelarPedido("x", "ready", null)).success).toBe(false)
    expect((await cancelarPedido(ID, "pago", null)).success).toBe(false)
    const ruins: Record<string, number>[] = [{ [A]: -1 }, { [A]: 1.5 }, { [A]: Number.NaN }, { "nao-e-uuid": 1 }, { [A]: "1" as unknown as number }]
    for (const ruim of ruins) {
      const res = await cancelarPedido(ID, "ready", ruim)
      expect(res.success === false && res.error).toContain("de 0 até o reservado")
    }
    expect(banco.chamadas).toEqual([])
  })

  it("manda pedido, status da tela e decisão à função do banco; devolve o registro", async () => {
    banco.respostaRpc = { data: devolucao, error: null }
    expect(await cancelarPedido(ID, "ready", { [A]: 2 })).toEqual({ success: true, devolucao })
    expect(banco.chamadas).toEqual([["rpc", "cancelar_pedido", { p_pedido: ID, p_status_esperado: "ready", p_devolver: { [A]: 2 } }]])
  })

  it("antes da produção vai sem decisão (null)", async () => {
    banco.respostaRpc = { data: { ...devolucao, modo: "integral" }, error: null }
    expect((await cancelarPedido(ID, "pending_payment", null)).success).toBe(true)
    expect(banco.chamadas[0]).toEqual(["rpc", "cancelar_pedido", { p_pedido: ID, p_status_esperado: "pending_payment", p_devolver: null }])
  })

  it("status mudou (EA007): conflito com o status atual; nada cancelado nem devolvido", async () => {
    banco.respostaRpc = { data: null, error: { code: "EA007", message: "status mudou", details: "cancelled" } }
    const res = await cancelarPedido(ID, "ready", { [A]: 2 })
    expect(res).toMatchObject({ success: false, conflict: true, currentStatus: "cancelled" })
    expect(res.success === false && res.error).toContain('já está como "Cancelado"')
    expect(res.success === false && res.error).toContain("Nada foi cancelado nem devolvido")
  })

  it("decisão recusada (22023): mensagem pelo motivo; motivo desconhecido não vaza", async () => {
    banco.respostaRpc = { data: null, error: { code: "22023", message: "x", hint: "decisao_incompleta" } }
    let res = await cancelarPedido(ID, "ready", {})
    expect(res.success === false && res.error).toContain("Falta decidir algum material")
    expect(res.success === false && res.error).toContain("Nada foi alterado")
    for (const hint of ["toString", "__proto__", "outro"]) {
      banco.respostaRpc = { data: null, error: { code: "22023", message: "x", hint } }
      res = await cancelarPedido(ID, "ready", {})
      expect(res.success === false && res.error).toBe("Decisão de devolução inválida. Nada foi alterado.")
    }
  })

  it("23514, 42501 e P0002", async () => {
    banco.respostaRpc = { data: null, error: { code: "23514", message: "x" } }
    expect((await cancelarPedido(ID, "shipped", null)).success === false).toBe(true)
    banco.respostaRpc = { data: null, error: { code: "42501", message: "x" } }
    expect(await cancelarPedido(ID, "ready", { [A]: 0 })).toEqual({ success: false, error: "Acesso restrito a administradores." })
    banco.respostaRpc = { data: null, error: { code: "P0002", message: "x" } }
    expect(await cancelarPedido(ID, "ready", { [A]: 0 })).toEqual({ success: false, error: "Pedido não encontrado." })
  })

  it("resposta perdida (erro sem código ou exceção): incerto, informa o status lido", async () => {
    banco.respostaRpc = { data: null, error: { code: "", message: "fetch failed" } }
    banco.statusAtual = { status: "cancelled" }
    expect(await cancelarPedido(ID, "ready", { [A]: 2 })).toMatchObject({ success: false, uncertain: true, currentStatus: "cancelled" })
    banco.rpcLanca = true
    expect(await cancelarPedido(ID, "ready", { [A]: 2 })).toMatchObject({ success: false, uncertain: true, currentStatus: "cancelled" })
  })
})

describe("erro com código não garante sempre que nada foi gravado (regra do item 38)", () => {
  // Conexão perdida ou servidor parando no meio: pode ter sido no COMMIT.
  const incertos = ["08006", "08003", "57P01", "57P02", "58000", "XX000", "PGRST001", "PGRSTX00"]
  // Erro dentro do comando, trava, tempo de comando, fila, requisição recusada antes: desfeito.
  const recusas = ["40P01", "40001", "55P03", "57014", "53300", "PGRST000", "PGRST002", "PGRST301"]
  const A = "11111111-1111-4111-8111-111111111111"

  it("podeTerGravado separa os dois grupos (e sem código é sempre incerto)", async () => {
    const { podeTerGravado } = await import("@/lib/supabase/erros")
    for (const code of incertos) expect(podeTerGravado({ code }), code).toBe(true)
    for (const code of recusas) expect(podeTerGravado({ code }), code).toBe(false)
    for (const code of ["", undefined, 42, "TypeError"]) expect(podeTerGravado({ code }), String(code)).toBe(true)
  })

  it("updateOrderStatus: conexão perdida no meio é incerto, nunca 'não alterou nada'", async () => {
    for (const code of incertos) {
      banco.respostaUpdate = { data: null, error: { code, message: "x" } }
      banco.statusAtual = { status: "in_production" }
      const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
      expect(res, code).toMatchObject({ success: false, uncertain: true, currentStatus: "in_production" })
      expect(res.success === false && res.error, code).not.toContain("não alterou nada")
    }
  })

  it("updateOrderStatus: as recusas que desfazem a transação continuam 'não alterou nada'", async () => {
    for (const code of recusas) {
      banco.respostaUpdate = { data: null, error: { code, message: "x" } }
      const res = await updateOrderStatus(ID, "payment_confirmed", "in_production")
      expect(res.success === false && res.error, code).toContain("não alterou nada")
      expect(res.success === false && res.uncertain, code).toBeFalsy()
    }
  })

  it("cancelarPedido: conexão perdida no meio é incerto; trava esgotada (55P03) é recusa", async () => {
    for (const code of incertos) {
      banco.respostaRpc = { data: null, error: { code, message: "x" } }
      banco.statusAtual = { status: "cancelled" }
      const res = await cancelarPedido(ID, "ready", { [A]: 1 })
      expect(res, code).toMatchObject({ success: false, uncertain: true, currentStatus: "cancelled" })
      expect(res.success === false && res.error, code).not.toMatch(/nada foi alterado/i)
    }
    for (const code of recusas) {
      banco.respostaRpc = { data: null, error: { code, message: "x" } }
      const res = await cancelarPedido(ID, "ready", { [A]: 1 })
      expect(res.success === false && res.error, code).toContain("nada foi alterado")
      expect(res.success === false && res.uncertain, code).toBeFalsy()
    }
  })
})
