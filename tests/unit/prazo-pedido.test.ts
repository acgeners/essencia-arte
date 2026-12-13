// Item 39a: regras do prazo de pagamento (uma fonte só), mensagens prontas e a
// contagem do painel inicial. O "agora" é sempre passado (vem do servidor).
import { describe, expect, it } from "vitest"
import {
  CANCELAMENTO_ELEGIVEL_HORAS,
  PRAZO_PAGAMENTO_HORAS,
  cancelavelDesde,
  corteARevisar,
  prazoDePagamento,
  situacaoDoPrazo,
  tempoDecorrido,
  tempoRestante,
} from "@/lib/pedidos/prazo"
import { mensagemCancelamentoNaoPago, mensagemLembrete } from "@/lib/pedidos/mensagens"
import { revisaoDePagamentos, type StatsOrder } from "@/lib/admin-stats"

const H = 3_600_000
const CRIADO = "2026-12-13T14:17:37.994Z" // 11:17 em São Paulo
const t = (ms: number) => new Date(Date.parse(CRIADO) + ms)

describe("regras do prazo (aprovadas em 2026-12-13)", () => {
  it("48 h para pagar; com 72 h, elegível para cancelamento", () => {
    expect(PRAZO_PAGAMENTO_HORAS).toBe(48)
    expect(CANCELAMENTO_ELEGIVEL_HORAS).toBe(72)
    expect(prazoDePagamento(CRIADO).toISOString()).toBe("2026-12-15T14:17:37.994Z")
    expect(cancelavelDesde(CRIADO).toISOString()).toBe("2026-12-16T14:17:37.994Z")
  })

  it("limites exatos: até 48 h no prazo; de 48 h a 72 h a revisar; a partir de 72 h pode cancelar", () => {
    expect(situacaoDoPrazo(CRIADO, t(48 * H - 1))).toBe("no_prazo")
    expect(situacaoDoPrazo(CRIADO, t(48 * H))).toBe("a_revisar")
    expect(situacaoDoPrazo(CRIADO, t(72 * H - 1))).toBe("a_revisar")
    expect(situacaoDoPrazo(CRIADO, t(72 * H))).toBe("pode_cancelar")
    expect(situacaoDoPrazo(CRIADO, t(-5 * H))).toBe("no_prazo") // relógio adiantado no banco: nunca "a revisar"
  })

  it("o corte da consulta no banco decide igual a situacaoDoPrazo, inclusive com microssegundos", () => {
    // O banco compara em microssegundos (created_at < corte); o JavaScript usa o valor truncado em ms.
    const agora = new Date("2026-12-20T10:00:00.000Z")
    const corteUs = BigInt(Date.parse(corteARevisar(agora))) * 1000n
    const limiteMs = agora.getTime() - 48 * H
    for (const deltaMs of [-2, -1, 0, 1, 2]) {
      for (const us of [0n, 1n, 500n, 999n]) {
        const criadoUs = BigInt(limiteMs + deltaMs) * 1000n + us
        const peloBanco = criadoUs < corteUs
        const truncado = new Date(Number(criadoUs / 1000n)).toISOString()
        const peloApp = situacaoDoPrazo(truncado, agora) !== "no_prazo"
        expect([deltaMs, us, peloBanco]).toEqual([deltaMs, us, peloApp])
      }
    }
  })

  it("tempo decorrido e restante, com o relógio do servidor", () => {
    expect(tempoDecorrido(CRIADO, t(30 * 60_000))).toBe("há 30 min")
    expect(tempoDecorrido(CRIADO, t(50 * H))).toBe("há 50 h")
    expect(tempoDecorrido(CRIADO, t(120 * H))).toBe("há 5 dias")
    expect(tempoRestante(prazoDePagamento(CRIADO), t(28 * H))).toBe("faltam 20 h")
    expect(tempoRestante(prazoDePagamento(CRIADO), t(48 * H - 10 * 60_000))).toBe("faltam 10 min")
    expect(tempoRestante(prazoDePagamento(CRIADO), t(48 * H))).toBeNull()
  })
})

describe("mensagens prontas (o painel só abre o WhatsApp; a administradora envia)", () => {
  const base = { nome: "Maria Souza", codigo: "PED-ZLQBKMT7", entrada: 6.75, pagarAte: prazoDePagamento(CRIADO), pix: "00020101021226…6304C6A2" }
  const proibidas = [/expir/i, /automaticamente/i, /será cancelad/i, /vai ser cancelad/i]

  it("lembrete no prazo: primeiro nome, código, entrada, prazo no horário de Brasília e o PIX", () => {
    const m = mensagemLembrete({ ...base, vencido: false })
    expect(m).toContain("Olá, Maria!")
    expect(m).toContain("*PED-ZLQBKMT7*")
    expect(m.replace(/ /g, " ")).toContain("R$ 6,75")
    expect(m).toContain("O prazo para pagar é até 15/12/2026 às 11:17")
    expect(m).toContain(base.pix)
    expect(m).toContain("comprovante")
    for (const p of proibidas) expect(m).not.toMatch(p)
  })

  it("lembrete depois do prazo: fala do prazo combinado, sem ameaçar cancelamento", () => {
    const m = mensagemLembrete({ ...base, vencido: true, pix: null })
    expect(m).toContain("O prazo combinado era até 15/12/2026 às 11:17")
    expect(m).toContain("envio o PIX")
    for (const p of proibidas) expect(m).not.toMatch(p)
  })

  it("aviso de cancelamento de pedido não pago: pede para não usar mais o PIX (PIX estático não expira)", () => {
    const m = mensagemCancelamentoNaoPago({ nome: "Maria Souza", codigo: "PED-ZLQBKMT7" })
    expect(m).toContain("*PED-ZLQBKMT7*")
    expect(m).toContain("não use mais o PIX deste pedido")
    expect(m).toContain("comprovante")
    for (const p of proibidas) expect(m).not.toMatch(p)
  })
})

describe("contagem do painel inicial", () => {
  const pedido = (status: StatsOrder["status"], horas: number): StatsOrder => ({
    id: `${status}-${horas}`, code: "PED-X", status, customerName: "X", total: 10, deposit: 5, balance: 5,
    createdAt: new Date(Date.parse("2026-12-20T10:00:00.000Z") - horas * H).toISOString(), items: [],
  })
  it("conta só os que aguardam pagamento: a revisar (48 h+) e, desses, os que podem ser cancelados (72 h+)", () => {
    const agora = new Date("2026-12-20T10:00:00.000Z")
    const r = revisaoDePagamentos(
      [pedido("pending_payment", 10), pedido("pending_payment", 48), pedido("pending_payment", 71), pedido("pending_payment", 72),
       pedido("payment_confirmed", 100), pedido("cancelled", 100)],
      agora
    )
    expect(r).toEqual({ aRevisar: 3, podeCancelar: 1 })
  })
})
