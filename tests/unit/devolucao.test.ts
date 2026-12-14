// Item 39c-1: regras da tela para a devolução de materiais no cancelamento. Quem
// decide e grava é o banco (supabase/tests/devolucao.sql); aqui, só a montagem
// do pedido de cancelamento e o resumo do resultado.
import { describe, expect, it } from "vitest"
import { lerDecisao, resumoDaDevolucao, tipoDeDevolucao, type MaterialReservado } from "@/lib/pedidos/devolucao"

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const C = "33333333-3333-4333-8333-333333333333"
const materiais: MaterialReservado[] = [
  { id: A, nome: "Fita rosa", reservado: 3, removido: false },
  { id: B, nome: "Caixa P", reservado: 1, removido: false },
]

describe("tipoDeDevolucao", () => {
  it("em produção ou pronto, com materiais: decisão", () => {
    expect(tipoDeDevolucao("in_production", materiais)).toBe("decisao")
    expect(tipoDeDevolucao("ready", materiais)).toBe("decisao")
  })
  it("antes da produção: integral", () => {
    expect(tipoDeDevolucao("pending_payment", materiais)).toBe("integral")
    expect(tipoDeDevolucao("payment_confirmed", materiais)).toBe("integral")
  })
  it("sem materiais e pedido antigo (sem registro) não pedem decisão em nenhum status", () => {
    for (const s of ["pending_payment", "in_production", "ready"]) {
      expect(tipoDeDevolucao(s, [])).toBe("sem_materiais")
      expect(tipoDeDevolucao(s, null)).toBe("sem_registro")
    }
  })
})

describe("lerDecisao", () => {
  it("nada vem preenchido: o campo vazio é pendente, nunca 0", () => {
    expect(lerDecisao(materiais, {})).toEqual({ completa: false, pendentes: [A, B] })
    expect(lerDecisao(materiais, { [A]: "", [B]: "  " })).toEqual({ completa: false, pendentes: [A, B] })
  })
  it("zeros informados são decisão completa", () => {
    expect(lerDecisao(materiais, { [A]: "0", [B]: "0" })).toEqual({ completa: true, devolver: { [A]: 0, [B]: 0 } })
  })
  it("aceita de 0 até o reservado; acima, negativo, fração ou texto ficam pendentes", () => {
    expect(lerDecisao(materiais, { [A]: "3", [B]: "1" })).toEqual({ completa: true, devolver: { [A]: 3, [B]: 1 } })
    for (const ruim of ["4", "-1", "1.5", "1e1", "abc", "99999999999"]) {
      expect(lerDecisao(materiais, { [A]: ruim, [B]: "0" })).toEqual({ completa: false, pendentes: [A] })
    }
  })
  it("material removido do catálogo vai sempre com 0, sem campo", () => {
    const comRemovido = [...materiais, { id: C, nome: "Material removido do catálogo", reservado: 2, removido: true }]
    expect(lerDecisao(comRemovido, { [A]: "1", [B]: "0", [C]: "2" })).toEqual({
      completa: true,
      devolver: { [A]: 1, [B]: 0, [C]: 0 },
    })
  })
})

describe("resumoDaDevolucao", () => {
  const nomes = { [A]: "Fita rosa", [B]: "Caixa P" }
  const em = "2026-12-14T15:00:00Z"
  it("decisão: lista só o que voltou", () => {
    expect(resumoDaDevolucao({ modo: "decisao", materiais: { [A]: 2, [B]: 0 }, nao_devolvidos: {}, em }, nomes)).toBe(
      "Voltou ao estoque: 2 de Fita rosa."
    )
    expect(resumoDaDevolucao({ modo: "decisao", materiais: { [A]: 0, [B]: 0 }, nao_devolvidos: {}, em }, nomes)).toBe(
      "Nenhum material voltou ao estoque."
    )
  })
  it("integral com material removido do catálogo", () => {
    expect(
      resumoDaDevolucao({ modo: "integral", materiais: { [A]: 3 }, nao_devolvidos: { [C]: 2 }, em }, nomes)
    ).toBe("Voltou ao estoque: 3 de Fita rosa. Sem estoque para onde voltar (removido do catálogo): 2 de material removido do catálogo.")
  })
  it("sem materiais e sem registro", () => {
    expect(resumoDaDevolucao({ modo: "sem_materiais", materiais: {}, nao_devolvidos: {}, em }, nomes)).toBe(
      "O pedido não tinha materiais reservados."
    )
    expect(resumoDaDevolucao({ modo: "sem_registro", materiais: {}, nao_devolvidos: {}, em }, nomes)).toMatch(
      /^Pedido antigo, sem registro da reserva: nada voltou/
    )
  })
})
