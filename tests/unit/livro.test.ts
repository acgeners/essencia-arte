// Item 39c-2a: regras da tela do livro financeiro (quem decide e grava é o banco:
// supabase/tests/financeiro.sql), o rascunho com a chave do envio e o lembrete
// com entrada parcial.
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  CONFIRMAVEIS,
  FORMATO_ID_PIX,
  SITUACOES_PENDENTES,
  diaEmSaoPaulo,
  lerLancamento,
  lerValor,
  mensagemDoMotivo,
  pareceTxid,
  disponivelParaAplicar,
  resumoDaConciliacao,
  MEIOS_RECEBIMENTO,
  MEIOS_SAIDA,
  type LinhaConciliacao,
  type Movimento,
} from "@/lib/pagamentos/livro"
import { apagarRascunho, guardarRascunho, lerRascunho, rascunhosIncertos } from "@/lib/pagamentos/rascunho"
import { mensagemLembrete } from "@/lib/pedidos/mensagens"

const PEDIDO = { codigo: "PED-ABCD2345", txid: "PEDABCD2345" }
const E2E = "E12345678202612141200AbCdEf12345"
const CTX = { meios: MEIOS_RECEBIMENTO, hoje: "2026-12-14", pedido: PEDIDO }

describe("lerValor (reais digitados → centavos)", () => {
  it("formatos brasileiros e com ponto decimal", () => {
    expect(lerValor("25")).toBe(2500)
    expect(lerValor("25,5")).toBe(2550)
    expect(lerValor("25,50")).toBe(2550)
    expect(lerValor("1.234,56")).toBe(123456)
    expect(lerValor("R$ 12,00")).toBe(1200)
    expect(lerValor("12.50")).toBe(1250)
  })
  it("zero, negativo, 3 casas, texto e vazio: nulo", () => {
    for (const t of ["0", "0,00", "-5", "1,234", "abc", "", "1.2.3", "123456789,00"]) expect(lerValor(t), t).toBeNull()
  })
})

describe("txid do pedido × identificador da transação", () => {
  it("o código do pedido, o txid e qualquer PED-xxxxxxxx parecem txid; o E2E não", () => {
    expect(pareceTxid("PED-ABCD2345", PEDIDO)).toBe(true)
    expect(pareceTxid("pedabcd2345", PEDIDO)).toBe(true)
    expect(pareceTxid("PEDZZZZ9999", PEDIDO)).toBe(true)
    expect(pareceTxid(E2E, PEDIDO)).toBe(false)
  })
  it("formato do identificador do PIX: 32 caracteres, letra, 20 números, 11 letras ou números", () => {
    expect(FORMATO_ID_PIX.test(E2E)).toBe(true)
    expect(FORMATO_ID_PIX.test("D12345678202612141200xxxxxxxxxx1")).toBe(true)
    expect(FORMATO_ID_PIX.test("E123")).toBe(false)
    expect(FORMATO_ID_PIX.test(E2E + "1")).toBe(false)
  })
})

describe("lerLancamento: nada vem preenchido", () => {
  const vazio = { valor: "", data: "", meio: "", idTransacao: "", observacao: "" }
  it("vazio: valor, data e meio pendentes", () => {
    const r = lerLancamento(vazio, CTX)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.erros).sort()).toEqual(["data", "meio", "valor"])
  })
  it("data futura, meio fora da lista, 'outro' sem descrição", () => {
    const r = lerLancamento({ ...vazio, valor: "5", data: "2026-12-15", meio: "outro" }, CTX)
    expect(!r.ok && r.erros.data && r.erros.observacao).toBeTruthy()
    expect(lerLancamento({ ...vazio, valor: "5", data: "2026-12-14", meio: "devolucao_pix" }, CTX).ok).toBe(false)
    expect(lerLancamento({ ...vazio, valor: "5", data: "2026-12-14", meio: "devolucao_pix" }, { ...CTX, meios: MEIOS_SAIDA }).ok).toBe(true)
  })
  it("txid no lugar do identificador; PIX fora do formato; dinheiro com identificador livre", () => {
    const base = { ...vazio, valor: "5", data: "2026-12-14", meio: "pix" }
    const a = lerLancamento({ ...base, idTransacao: "PEDABCD2345" }, CTX)
    expect(!a.ok && a.erros.idTransacao).toMatch(/código do pedido/)
    const b = lerLancamento({ ...base, idTransacao: "123" }, CTX)
    expect(!b.ok && b.erros.idTransacao).toMatch(/32 caracteres/)
    expect(lerLancamento({ ...base, meio: "dinheiro", idTransacao: "recibo 42" }, CTX)).toMatchObject({ ok: true, idTransacao: "recibo 42" })
  })
  it("completo: valor em centavos, identificador e observação aparados", () => {
    expect(lerLancamento({ valor: "2,50", data: "2026-12-14", meio: "pix", idTransacao: ` ${E2E} `, observacao: "  " }, CTX)).toEqual({
      ok: true, valorCentavos: 250, data: "2026-12-14", meio: "pix", idTransacao: E2E, observacao: null,
    })
  })
})

describe("mensagens e confirmações", () => {
  it("motivo conhecido, com o pedido onde a transação está; desconhecido e chaves do protótipo: genérico", () => {
    expect(mensagemDoMotivo("transacao_ja_registrada", "PED-X")).toMatch(/\(pedido PED-X\)\.$/)
    expect(mensagemDoMotivo("ja_anulado")).toMatch(/já foi anulado/)
    for (const m of ["toString", "__proto__", "outro", null]) expect(mensagemDoMotivo(m)).toBe("O banco recusou o lançamento.")
  })
  it("só fatos são confirmáveis (lançamento igual, saídas maiores que os recebimentos)", () => {
    expect([...CONFIRMAVEIS].sort()).toEqual(["anulacao_inconsistente", "lancamento_igual", "saida_maior_que_liquido"])
  })
  it("pendências: a devolver, excedente, entrada parcial, inconsistente, sem lançamento; não 'quitado' nem 'anterior ao registro'", () => {
    for (const s of ["a_devolver", "excedente", "entrada_parcial", "inconsistente", "confirmado_sem_lancamento"]) {
      expect(SITUACOES_PENDENTES).toContain(s)
    }
    for (const s of ["quitado", "anterior_ao_registro", "sem_lancamento", "restante_a_receber"]) expect(SITUACOES_PENDENTES).not.toContain(s)
  })
  it("dia em São Paulo, pelo horário do servidor", () => {
    expect(diaEmSaoPaulo(new Date("2026-12-15T02:00:00Z"))).toBe("2026-12-14")
    expect(diaEmSaoPaulo(new Date("2026-12-15T03:00:00Z"))).toBe("2026-12-15")
  })
})

const mov = (m: Partial<Movimento> & Pick<Movimento, "id" | "tipo">): Movimento => ({
  order_id: "p", motivo: null, valor: null, data_no_banco: "2026-12-14", meio: null, id_transacao: null, devolve_id: null,
  anula_id: null, observacao: null, registrado_em: "2026-12-14T12:00:00Z", ...m,
})

describe("disponível para aplicar em outro pedido (39c-2b)", () => {
  it("cancelado: todo o líquido; ativo: só o excedente; nada negativo", () => {
    expect(disponivelParaAplicar({ status: "cancelled", liquido: 5, total: 10 })).toBe(5)
    expect(disponivelParaAplicar({ status: "pending_payment", liquido: 12, total: 10 })).toBe(2)
    expect(disponivelParaAplicar({ status: "delivered", liquido: 10, total: 10 })).toBe(0)
    expect(disponivelParaAplicar({ status: "cancelled", liquido: -1, total: 10 })).toBe(0)
  })
})

describe("resumoDaConciliacao: só movimentos externos e não anulados", () => {
  const linha = (m: Partial<LinhaConciliacao> & Pick<LinhaConciliacao, "id" | "tipo">): LinhaConciliacao => ({ ...mov(m), codigo: "PED-1", anulado: false, ...m })
  it("totais por dia e por meio; anulados fora dos totais; contagem sem identificador", () => {
    const r = resumoDaConciliacao([
      linha({ id: "1", tipo: "recebimento", valor: 5, meio: "pix", data_no_banco: "2026-12-13", id_transacao: E2E }),
      linha({ id: "2", tipo: "recebimento", valor: 2.5, meio: "dinheiro", data_no_banco: "2026-12-14" }),
      linha({ id: "3", tipo: "saida", motivo: "reembolso", valor: 1, meio: "pix", data_no_banco: "2026-12-14" }),
      linha({ id: "4", tipo: "recebimento", valor: 100, meio: "pix", data_no_banco: "2026-12-14", anulado: true }),
    ])
    expect(r).toMatchObject({ entradas: 750, saidas: 100, semIdentificador: 2, anulados: 1 })
    expect(r.porDia).toEqual([{ dia: "2026-12-13", entradas: 500, saidas: 0 }, { dia: "2026-12-14", entradas: 250, saidas: 100 }])
    expect(r.porMeio).toEqual([{ meio: "dinheiro", entradas: 250, saidas: 0 }, { meio: "pix", entradas: 500, saidas: 100 }])
  })
})

describe("rascunho com a chave do envio", () => {
  const armazenamentoFalso = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
  }
  const P = "11111111-1111-4111-8111-111111111111"
  const K = "22222222-2222-4222-8222-222222222222"
  it("guarda, relê (mesma chave depois de recarregar) e apaga", () => {
    const a = armazenamentoFalso()
    expect(guardarRascunho({ chave: K, pedido: P, tipo: "recebimento", campos: { valor: "5" }, estado: "incerto" }, a)).toBe(true)
    expect(lerRascunho(P, "recebimento", a)).toMatchObject({ chave: K, estado: "incerto", campos: { valor: "5" } })
    expect(rascunhosIncertos(P, ["recebimento", "saida"], a).map((r) => r.tipo)).toEqual(["recebimento"])
    apagarRascunho(P, "recebimento", a)
    expect(lerRascunho(P, "recebimento", a)).toBeNull()
  })
  it("conteúdo inválido ou de outro pedido: ignorado; sem armazenamento: não quebra", () => {
    const a = armazenamentoFalso()
    a.m.set(`essencia:livro:${P}:saida`, "{quebrado")
    expect(lerRascunho(P, "saida", a)).toBeNull()
    a.m.set(`essencia:livro:${P}:recebimento`, JSON.stringify({ chave: K, pedido: "outro", tipo: "recebimento", campos: {}, estado: "editando" }))
    expect(lerRascunho(P, "recebimento", a)).toBeNull()
    expect(guardarRascunho({ chave: K, pedido: P, tipo: "saida", campos: {}, estado: "editando" }, null)).toBe(false)
    expect(lerRascunho(P, "saida", null)).toBeNull()
  })

  // HIG-23: cada gravação no localStorage dispara "storage" nas outras abas. Se ler
  // os rascunhos gravasse algo (a sondagem) e o aviso reagisse a qualquer chave,
  // duas abas de pedido se provocariam sem fim e travariam o navegador.
  describe("duas abas abertas não se provocam (HIG-23)", () => {
    const janela = () => {
      const alvo = new EventTarget()
      const m = new Map<string, string>()
      let gravacoes = 0
      const localStorage = {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void (gravacoes++, m.set(k, v)),
        removeItem: (k: string) => void (gravacoes++, m.delete(k)),
      }
      return Object.assign(alvo, { localStorage, gravacoes: () => gravacoes })
    }
    const doOutraAba = (key: string | null) => Object.assign(new Event("storage"), { key })

    afterEach(() => {
      vi.unstubAllGlobals()
      vi.resetModules()
    })

    it("ler os rascunhos não grava nada depois da primeira sondagem", async () => {
      const w = janela()
      vi.stubGlobal("window", w)
      vi.resetModules()
      const r = await import("@/lib/pagamentos/rascunho")
      for (let i = 0; i < 5; i++) r.rascunhosIncertos(P, ["recebimento", "saida", "confirmar_pagamento"])
      expect(w.gravacoes()).toBe(2) // uma sondagem: grava e apaga a chave de teste, uma vez
    })

    it("o aviso reage só a rascunhos (e à limpeza geral), nunca à sondagem nem a outras chaves", async () => {
      const w = janela()
      vi.stubGlobal("window", w)
      vi.resetModules()
      const r = await import("@/lib/pagamentos/rascunho")
      expect([null, "essencia:livro:teste", `essencia:livro:${P}:recebimento`, "essencia-arte-cart"].map(r.mudouRascunho)).toEqual([true, false, true, false])
      const aviso = vi.fn()
      const sair = r.assinarRascunhos(aviso)
      w.dispatchEvent(doOutraAba("essencia:livro:teste"))
      w.dispatchEvent(doOutraAba("essencia-arte-cart"))
      expect(aviso).not.toHaveBeenCalled()
      w.dispatchEvent(doOutraAba(`essencia:livro:${P}:saida`))
      w.dispatchEvent(doOutraAba(null))
      expect(aviso).toHaveBeenCalledTimes(2)
      sair()
      w.dispatchEvent(doOutraAba(`essencia:livro:${P}:saida`))
      expect(aviso).toHaveBeenCalledTimes(2)
    })
  })
})

describe("lembrete com entrada parcial (não pedir a entrada inteira de novo)", () => {
  const base = { nome: "Maria Silva", codigo: "PED-ABCD2345", entrada: 50, pagarAte: new Date("2026-12-16T15:00:00Z"), vencido: false, pix: "PIX-DA-ENTRADA-INTEIRA" }
  it("diz o recebido e o que falta, com o PIX só do que falta", () => {
    const m = mensagemLembrete({ ...base, complemento: { recebido: 30, falta: 20, pix: "PIX-DO-QUE-FALTA" } })
    expect(m).toContain("Recebemos *R$ 30,00*")
    expect(m).toContain("faltam *R$ 20,00*")
    expect(m).toContain("Não é preciso pagar a entrada inteira de novo")
    expect(m).toContain("PIX-DO-QUE-FALTA")
    expect(m).not.toContain("PIX-DA-ENTRADA-INTEIRA")
  })
  it("sem PIX do complemento: pede para avisar; sem complemento: o lembrete de sempre", () => {
    expect(mensagemLembrete({ ...base, complemento: { recebido: 30, falta: 20, pix: null } })).toMatch(/me avise que envio o PIX do valor que falta/)
    expect(mensagemLembrete(base)).toContain("PIX-DA-ENTRADA-INTEIRA")
  })
})
