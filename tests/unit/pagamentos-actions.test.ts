// Ações do livro financeiro (item 39c-2a) com o banco simulado: o que mandam ao
// banco e como traduzem as respostas, inclusive a resposta perdida, resolvida
// pela chave do envio. As regras em si estão em supabase/tests/financeiro.sql.
import { beforeEach, describe, expect, it, vi } from "vitest"

const banco = vi.hoisted(() => ({
  admin: true,
  resposta: { data: null as unknown, error: null as { code: string; message: string; hint?: string; details?: string } | null },
  lanca: false,
  pelaChave: null as unknown,
  statusDoPedido: null as unknown,
  confirmacao: null as unknown,
  chamadas: [] as unknown[][],
  /** HIG-19: número de lançamentos do pedido no banco e se a chave do envio já foi gravada. */
  versao: 0,
  chaveGravada: false,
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
              let ultima = ""
              const q = {
                select: () => q,
                eq: (coluna: string, valor: unknown) => {
                  banco.chamadas.push(["le", tabela, coluna, valor])
                  ultima = coluna
                  return q
                },
                // contagens (select com { count, head }): a versão do livro e a chave do envio
                then: (ok: (r: unknown) => unknown, falha?: (e: unknown) => unknown) =>
                  Promise.resolve({
                    data: null,
                    error: null,
                    count: ultima === "order_id" ? banco.versao : ultima === "chave" ? (banco.chaveGravada ? 1 : 0) : 0,
                  }).then(ok, falha),
                maybeSingle: () =>
                  Promise.resolve({
                    data: tabela === "orders" ? banco.statusDoPedido : tabela === "confirmacoes_do_pedido" ? banco.confirmacao : banco.pelaChave,
                    error: null,
                  }),
              }
              return q
            },
          },
        }
      : null
  ),
}))

const { anularMovimento, aplicarValor, confirmarEntrega, confirmarPagamento, registrarRecebimento, registrarSaida } = await import(
  "@/app/(admin)/admin/pagamentos/actions"
)
/** Só as chamadas de função do banco (sem as leituras da versão do livro, HIG-19). */
const rpcs = () => banco.chamadas.filter((c) => c[0] === "rpc")
const P = "00000000-0000-4000-8000-0000000000aa"
const K = "00000000-0000-4000-8000-0000000000bb"
const M = "00000000-0000-4000-8000-0000000000cc"
const rec = (o: Partial<Parameters<typeof registrarRecebimento>[0]> = {}) =>
  registrarRecebimento({ pedido: P, valorCentavos: 2550, data: "2026-12-14", meio: "pix", idTransacao: null, observacao: null, chave: K, versaoLivro: 0, ...o })

beforeEach(() => {
  banco.admin = true
  banco.resposta = { data: { id: M, tipo: "recebimento", repetido: false }, error: null }
  banco.lanca = false
  banco.pelaChave = null
  banco.statusDoPedido = null
  banco.confirmacao = null
  banco.chamadas = []
  banco.versao = 0
  banco.chaveGravada = false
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
    expect(rpcs()[0]).toEqual(["rpc", "registrar_recebimento", {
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
    const base = { pedido: P, valorCentavos: 500, data: "2026-12-14", meio: "devolucao_pix" as const, idTransacao: null, observacao: null, chave: K, versaoLivro: 0 }
    expect((await registrarSaida({ ...base, motivo: "outro" as never, devolve: M })).success).toBe(false)
    expect((await registrarSaida({ ...base, motivo: "reembolso", devolve: "x" })).success).toBe(false)
    expect(banco.chamadas).toEqual([])
    await registrarSaida({ ...base, motivo: "reembolso", devolve: M, confirmoInconsistencia: true })
    expect(rpcs()[0]).toMatchObject(["rpc", "registrar_saida", { p_motivo: "reembolso", p_devolve: M, p_confirmo_inconsistencia: true, p_confirmo_repetido: false }])
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "saida_maior_que_liquido", details: "0.00" } }
    expect(await registrarSaida({ ...base, motivo: "reembolso", devolve: M })).toMatchObject({ confirmavel: true, motivo: "saida_maior_que_liquido" })
  })

  it("anulação: motivo obrigatório antes do banco; anulação inconsistente pede confirmação", async () => {
    expect((await anularMovimento({ pedido: P, movimento: M, motivo: "ops", chave: K, versaoLivro: 0 })).success).toBe(false)
    expect(banco.chamadas).toEqual([])
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "anulacao_inconsistente" } }
    expect(await anularMovimento({ pedido: P, movimento: M, motivo: "valor errado", chave: K, versaoLivro: 0 })).toMatchObject({ confirmavel: true })
    expect(rpcs()[0]).toEqual(["rpc", "anular_movimento", { p_movimento: M, p_motivo: "valor errado", p_chave: K, p_confirmo_inconsistencia: false }])
  })
})

describe("confirmarPagamento e confirmarEntrega (39c-2b)", () => {
  const rec = { valorCentavos: 500, data: "2026-12-14", meio: "pix" as const, idTransacao: null, observacao: null }
  it("manda o recebimento informado (nunca presumido) e a chave; sem recebimento, manda nada", async () => {
    banco.resposta = { data: { status: "payment_confirmed", repetido: false }, error: null }
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: rec, chave: K, versaoLivro: 0 })).toMatchObject({ success: true, status: "payment_confirmed" })
    expect(rpcs()[0]).toEqual(["rpc", "confirmar_pagamento", {
      p_pedido: P, p_status_esperado: "pending_payment", p_recebimento: { valor: 5, data: "2026-12-14", meio: "pix", id_transacao: null, observacao: null },
      p_chave: K, p_confirmo_repetido: false,
    }])
    await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 0 })
    expect(rpcs()[1]).toMatchObject(["rpc", "confirmar_pagamento", { p_recebimento: undefined }])
  })
  it("recebimento inválido não chega ao banco", async () => {
    for (const r of [{ ...rec, valorCentavos: 0 }, { ...rec, data: "ontem" }, { ...rec, meio: "devolucao_pix" as never }]) {
      expect((await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: r, chave: K, versaoLivro: 0 })).success).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })
  it("entrada insuficiente e restante pendente: a falta na mensagem; nada gravado", async () => {
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "entrada_insuficiente", details: "2.00" } }
    const r = await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 0 })
    expect(r).toMatchObject({ success: false, motivo: "entrada_insuficiente", detalhe: "2.00", confirmavel: false })
    expect(r.success === false && r.error).toMatch(/Faltam R\$\u00a02,00/)
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "restante_pendente", details: "5.00" } }
    expect(await confirmarEntrega({ pedido: P, statusEsperado: "shipped", recebimento: null, chave: K, versaoLivro: 0 })).toMatchObject({ motivo: "restante_pendente" })
  })
  it("tela desatualizada (EA007): conflito com o status atual", async () => {
    banco.resposta = { data: null, error: { code: "EA007", message: "x", details: "cancelled" } }
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: rec, chave: K, versaoLivro: 0 })).toMatchObject({ conflict: true, currentStatus: "cancelled" })
  })
  it("resposta perdida: só a confirmação desta chave, deste pedido e desta operação prova; um recebimento com a chave não prova", async () => {
    banco.lanca = true
    banco.statusDoPedido = { status: "payment_confirmed" }
    banco.pelaChave = { id: M } // recebimento com a chave (pode ter sido registrado à parte)
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: rec, chave: K, versaoLivro: 0 })).toMatchObject({
      success: false, uncertain: true, currentStatus: "payment_confirmed",
    })
    banco.confirmacao = { order_id: P, tipo: "pagamento", status_anterior: "pending_payment", saldo_declarado: null }
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 0 })).toMatchObject({ success: true, repetido: true })
    expect(banco.chamadas.some((c) => c[0] === "le" && c[1] === "confirmacoes_do_pedido" && c[3] === K)).toBe(true)
    banco.confirmacao = { order_id: P, tipo: "entrega", status_anterior: "shipped", saldo_declarado: null } // outra operação
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 0 })).toMatchObject({ uncertain: true })
    banco.confirmacao = { order_id: "00000000-0000-4000-8000-0000000000ff", tipo: "pagamento", status_anterior: "pending_payment", saldo_declarado: null } // outro pedido
    expect(await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 0 })).toMatchObject({ uncertain: true })
  })
  it("entrega com saldo: exige a justificativa (antes do banco) e a manda junto", async () => {
    expect(await confirmarEntrega({ pedido: P, statusEsperado: "shipped", recebimento: null, chave: K, versaoLivro: 0, confirmoSaldo: true, declaracao: "curta" })).toMatchObject({ success: false })
    expect(banco.chamadas).toEqual([])
    banco.resposta = { data: { status: "delivered", saldo: 5 }, error: null }
    expect(await confirmarEntrega({ pedido: P, statusEsperado: "shipped", recebimento: null, chave: K, versaoLivro: 0, confirmoSaldo: true, declaracao: "cliente pagará o restante na semana que vem" })).toMatchObject({ success: true, saldo: 5 })
    expect(rpcs()[0]).toMatchObject(["rpc", "confirmar_entrega", { p_confirmo_saldo: true, p_confirmo_repetido: false, p_declaracao: "cliente pagará o restante na semana que vem" }])
  })
})

describe("aplicarValor (39c-2b)", () => {
  const D = "00000000-0000-4000-8000-0000000000dd"
  const consent = { meio: "whatsapp" as const, data: "2026-12-14", descricao: "cliente pediu pelo WhatsApp", clienteConcordou: true }
  it("sem consentimento completo, no próprio pedido ou com valor inválido: não chega ao banco", async () => {
    for (const e of [
      { consentimento: { ...consent, clienteConcordou: false } },
      { consentimento: { ...consent, descricao: "curta" } },
      { consentimento: { ...consent, meio: "pombo" as never } },
      { destino: P },
      { valorCentavos: 0 },
    ]) {
      expect((await aplicarValor({ origem: P, destino: D, valorCentavos: 500, consentimento: consent, chave: K, versaoLivro: 0, ...e })).success, JSON.stringify(e)).toBe(false)
    }
    expect(banco.chamadas).toEqual([])
  })
  it("manda consentimento e confirmação de titulares; devolve o lado de saída", async () => {
    banco.resposta = { data: { saida: { id: M }, entrada: { id: K }, repetido: false }, error: null }
    expect(await aplicarValor({ origem: P, destino: D, valorCentavos: 500, consentimento: consent, chave: K, versaoLivro: 0, confirmoTitularesDiferentes: true })).toMatchObject({
      success: true, repetido: false, movimento: { id: M },
    })
    expect(rpcs()[0]).toEqual(["rpc", "aplicar_valor", {
      p_origem: P, p_destino: D, p_valor: 5,
      p_consentimento: { meio: "whatsapp", data: "2026-12-14", descricao: "cliente pediu pelo WhatsApp", cliente_concordou: true },
      p_chave: K, p_confirmo_titulares_diferentes: true,
    }])
  })
  it("recusas com o limite na mensagem", async () => {
    banco.resposta = { data: null, error: { code: "22023", message: "x", hint: "valor_acima_do_disponivel", details: "3.00" } }
    const r = await aplicarValor({ origem: P, destino: D, valorCentavos: 500, consentimento: consent, chave: K, versaoLivro: 0 })
    expect(r.success === false && r.error).toMatch(/até R\$\u00a03,00/)
  })
})

describe("HIG-19: nada é gravado com base num livro desatualizado", () => {
  it("o livro mudou desde que a tela abriu: recusa sem chamar a função, com a mensagem para conferir", async () => {
    banco.versao = 2 // a tela mostrou 1 lançamento; no banco já há 2
    for (const r of [
      await rec({ versaoLivro: 1 }),
      await confirmarPagamento({ pedido: P, statusEsperado: "pending_payment", recebimento: null, chave: K, versaoLivro: 1 }),
      await anularMovimento({ pedido: P, movimento: M, motivo: "valor errado", chave: K, versaoLivro: 1 }),
    ]) {
      expect(r).toMatchObject({ success: false, desatualizado: true })
      expect(r.success === false && r.error).toMatch(/mudaram depois que a tela foi aberta/)
    }
    expect(rpcs()).toEqual([])
  })

  it("a mesma versão: segue para o banco", async () => {
    banco.versao = 3
    expect(await rec({ versaoLivro: 3 })).toMatchObject({ success: true })
    expect(rpcs()).toHaveLength(1)
  })

  it("repetição de um envio já gravado (resposta perdida): a versão mudou por causa dele, e a mesma chave passa", async () => {
    banco.versao = 4
    banco.chaveGravada = true
    banco.resposta = { data: { id: M, tipo: "recebimento", repetido: true }, error: null }
    expect(await rec({ versaoLivro: 3 })).toMatchObject({ success: true, repetido: true })
    expect(rpcs()).toHaveLength(1)
  })

  it("versão inválida: recusa sem chamar a função", async () => {
    expect(await rec({ versaoLivro: -1 })).toMatchObject({ success: false, desatualizado: true })
    expect(await rec({ versaoLivro: 1.5 })).toMatchObject({ success: false, desatualizado: true })
    expect(rpcs()).toEqual([])
  })
})
