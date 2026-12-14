// Ações do livro financeiro (item 39c-2a) com o banco simulado: o que mandam ao
// banco e como traduzem as respostas, inclusive a resposta perdida, resolvida
// pela chave do envio. As regras em si estão em supabase/tests/financeiro.sql.
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  admin: true,
  resposta: { data: null as unknown, error: null as { code: string; message: string; hint?: string; details?: string } | null },
  lanca: false,
  pelaChave: null as unknown,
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
              if (banco.lanca) return Promise.reject(new TypeError("fetch failed"))
              return Promise.resolve(banco.resposta)
            },
            from(tabela: string) {
              const q = {
                select: () => q,
                eq: (coluna: string, valor: unknown) => {
                  banco.chamadas.push(["le", tabela, coluna, valor])
                  return q
                },
                maybeSingle: () => Promise.resolve({ data: banco.pelaChave, error: null }),
              }
              return q
            },
          },
        }
      : null
  ),
}))

const { anularMovimento, registrarRecebimento, registrarSaida } = await import("@/app/(admin)/admin/pagamentos/actions")
const P = "00000000-0000-4000-8000-0000000000aa"
const K = "00000000-0000-4000-8000-0000000000bb"
const M = "00000000-0000-4000-8000-0000000000cc"
const rec = (o: Partial<Parameters<typeof registrarRecebimento>[0]> = {}) =>
  registrarRecebimento({ pedido: P, valorCentavos: 2550, data: "2026-12-14", meio: "pix", idTransacao: null, observacao: null, chave: K, ...o })

beforeEach(() => {
  banco.admin = true
  banco.resposta = { data: { id: M, tipo: "recebimento", repetido: false }, error: null }
  banco.lanca = false
  banco.pelaChave = null
  banco.chamadas = []
})

describe("registrarRecebimento", () => {
  it("quem não é admin, e entrada inválida, não chegam ao banco", async () => {
    banco.admin = false
    expect((await rec()).success).toBe(false)
    banco.admin = true
    for (const o of [{ pedido: "x" }, { chave: "x" }, { valorCentavos: 0 }, { valorCentavos: 1.5 }, { data: "14/12/2026" }, { meio: "cheque" as never }]) {
      expect((await rec(o)).success, JSON.stringify(o)).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })

  it("manda o valor em reais, a data, o meio, a chave e a confirmação; devolve o lançamento", async () => {
    expect(await rec({ idTransacao: " E1 ", observacao: "  ", confirmoRepetido: true })).toMatchObject({ success: true, repetido: false })
    expect(banco.chamadas[0]).toEqual(["rpc", "registrar_recebimento", {
      p_pedido: P, p_valor: 25.5, p_data: "2026-12-14", p_meio: "pix", p_id_transacao: "E1", p_observacao: undefined, p_chave: K, p_confirmo_repetido: true,
    }])
  })

  it("mesma chave já gravada: sucesso marcado como repetido", async () => {
    banco.resposta = { data: { id: M, repetido: true }, error: null }
    expect(await rec()).toMatchObject({ success: true, repetido: true })
  })

  it("recusa por motivo: mensagem da loja; fatos que pedem confirmação vêm marcados", async () => {
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "lancamento_igual" } }
    expect(await rec()).toMatchObject({ success: false, motivo: "lancamento_igual", confirmavel: true })
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "transacao_ja_registrada", details: "PED-OUTRO" } }
    const r = await rec()
    expect(r).toMatchObject({ success: false, confirmavel: false })
    expect(r.success === false && r.error).toMatch(/PED-OUTRO/)
  })

  it("42501, P0002 e trava esgotada (55P03): recusas sem gravar", async () => {
    banco.resposta = { data: null, error: { code: "42501", message: "x" } }
    expect(await rec()).toEqual({ success: false, error: "Acesso restrito a administradores." })
    banco.resposta = { data: null, error: { code: "P0002", message: "x" } }
    expect((await rec()).success).toBe(false)
    banco.resposta = { data: null, error: { code: "55P03", message: "x" } }
    const r = await rec()
    expect(r.success === false && !r.uncertain && r.error).toMatch(/Nada foi gravado/)
  })
})

describe("resposta perdida: resolvida pela chave do envio", () => {
  for (const [nome, preparar] of [
    ["exceção na chamada", () => void (banco.lanca = true)],
    ["erro sem código", () => void (banco.resposta = { data: null, error: { code: "", message: "fetch failed" } })],
    ["conexão perdida no meio (08006)", () => void (banco.resposta = { data: null, error: { code: "08006", message: "x" } })],
  ] as const) {
    it(`${nome}: achou pela chave → gravado; não achou → incerto (reenviar com a mesma chave)`, async () => {
      preparar()
      banco.pelaChave = { id: M, tipo: "recebimento" }
      expect(await rec()).toMatchObject({ success: true, repetido: true, movimento: { id: M } })
      expect(banco.chamadas.at(-1)).toEqual(["le", "movimentos_do_pedido", "chave", K])
      banco.pelaChave = null
      expect(await rec()).toMatchObject({ success: false, uncertain: true })
    })
  }
})

describe("registrarSaida e anularMovimento", () => {
  it("saída: motivo e devolução conferidos antes do banco; confirmações mandadas", async () => {
    const base = { pedido: P, valorCentavos: 500, data: "2026-12-14", meio: "devolucao_pix" as const, idTransacao: null, observacao: null, chave: K }
    expect((await registrarSaida({ ...base, motivo: "outro" as never, devolve: M })).success).toBe(false)
    expect((await registrarSaida({ ...base, motivo: "reembolso", devolve: "x" })).success).toBe(false)
    expect(banco.chamadas).toEqual([])
    await registrarSaida({ ...base, motivo: "reembolso", devolve: M, confirmoInconsistencia: true })
    expect(banco.chamadas[0]).toMatchObject(["rpc", "registrar_saida", { p_motivo: "reembolso", p_devolve: M, p_confirmo_inconsistencia: true, p_confirmo_repetido: false }])
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "saida_maior_que_liquido", details: "0.00" } }
    expect(await registrarSaida({ ...base, motivo: "reembolso", devolve: M })).toMatchObject({ confirmavel: true, motivo: "saida_maior_que_liquido" })
  })

  it("anulação: motivo obrigatório antes do banco; anulação inconsistente pede confirmação", async () => {
    expect((await anularMovimento({ pedido: P, movimento: M, motivo: "ops", chave: K })).success).toBe(false)
    expect(banco.chamadas).toEqual([])
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "anulacao_inconsistente" } }
    expect(await anularMovimento({ pedido: P, movimento: M, motivo: "valor errado", chave: K })).toMatchObject({ confirmavel: true })
    expect(banco.chamadas[0]).toEqual(["rpc", "anular_movimento", { p_movimento: M, p_motivo: "valor errado", p_chave: K, p_confirmo_inconsistencia: false }])
  })
})
