/**
 * RV-41: acompanhamento de pedido na loja de demonstração, só com dados
 * fictícios e sem consultar o banco. Na demonstração, `trackOrder` responde
 * daqui e nunca lê pedidos reais (decisão dos revisores, 2026-12-15).
 *
 * - Códigos de exemplo: um por estágio do pedido, listados na página de
 *   acompanhamento, para o visitante ver a tela real em cada situação.
 * - Código de uma compra simulada (DEMO- e 8 caracteres): a compra não foi
 *   gravada, então a resposta é a de um pedido recém-criado, marcada como
 *   simulação.
 * As datas são relativas ao momento da consulta. Nada disso existe no banco.
 */
import type { TrackedOrder } from "@/app/(public)/pedido/acompanhar/actions"
import { prazoDePagamento } from "@/lib/pedidos/prazo"

type Exemplo = {
  codigo: string
  rotulo: string
  status: string
  produto: string
  /** Há quantos dias o pedido fictício foi feito. */
  dias: number
  pagamento?: TrackedOrder["pagamento"]
}

export const PEDIDOS_DE_EXEMPLO: readonly Exemplo[] = [
  { codigo: "DEMO-PAGAMENTO", rotulo: "Aguardando o pagamento da entrada", status: "pending_payment", produto: "Caneta personalizada (exemplo)", dias: 0 },
  { codigo: "DEMO-PARCIAL", rotulo: "Entrada paga em parte", status: "pending_payment", produto: "Chaveiro personalizado (exemplo)", dias: 1, pagamento: "parcial" },
  { codigo: "DEMO-PAGO", rotulo: "Pagamento confirmado", status: "payment_confirmed", produto: "Letra com nome (exemplo)", dias: 2 },
  { codigo: "DEMO-PRODUCAO", rotulo: "Em produção", status: "in_production", produto: "Caneta personalizada (exemplo)", dias: 3 },
  { codigo: "DEMO-PRONTO", rotulo: "Pronto", status: "ready", produto: "Placa personalizada (exemplo)", dias: 6 },
  { codigo: "DEMO-ENVIADO", rotulo: "Enviado", status: "shipped", produto: "Chaveiro personalizado (exemplo)", dias: 8 },
  { codigo: "DEMO-ENTREGUE", rotulo: "Entregue", status: "delivered", produto: "Caneta personalizada (exemplo)", dias: 12 },
  { codigo: "DEMO-CANCELADO", rotulo: "Cancelado", status: "cancelled", produto: "Letra com nome (exemplo)", dias: 5 },
]

/** Código de uma compra simulada (mesmo alfabeto do código real, com DEMO-). */
const SIMULADO = /^DEMO-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/

const DIA = 86_400_000

/** O pedido fictício do código, ou null. Nunca consulta o banco. */
export function pedidoDeDemonstracao(codigo: string, agora: Date): TrackedOrder | null {
  const termo = codigo.trim().toUpperCase()
  const exemplo = PEDIDOS_DE_EXEMPLO.find((e) => e.codigo === termo)
  if (exemplo) {
    const criado = new Date(agora.getTime() - exemplo.dias * DIA - 3_600_000)
    return {
      code: exemplo.codigo,
      status: exemplo.status,
      createdAt: criado.toISOString(),
      productName: exemplo.produto,
      pagarAte: exemplo.status === "pending_payment" ? prazoDePagamento(criado.toISOString()).toISOString() : null,
      pagamento: exemplo.status === "pending_payment" ? (exemplo.pagamento ?? null) : null,
      demonstracao: "exemplo",
    }
  }
  if (SIMULADO.test(termo)) {
    return {
      code: termo,
      status: "pending_payment",
      createdAt: agora.toISOString(),
      productName: "Compra simulada (nada foi gravado)",
      pagarAte: prazoDePagamento(agora.toISOString()).toISOString(),
      pagamento: null,
      demonstracao: "simulacao",
    }
  }
  return null
}
