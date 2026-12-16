"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { prazoDePagamento } from "@/lib/pedidos/prazo"
import { emDemonstracao } from "@/lib/demonstracao"
import { pedidoDeDemonstracao } from "@/lib/acompanhamento-demonstracao"

export interface TrackedOrder {
  code: string
  status: string
  createdAt: string | null
  productName: string
  /** Só aguardando pagamento: até quando pagar a entrada (ISO, do servidor; item 39a). */
  pagarAte: string | null
  /**
   * Só aguardando pagamento: o que o livro financeiro já registrou (item 39c-2a).
   * "parcial": parte da entrada; "recebido": a entrada toda, falta confirmar. Sem
   * valores: o código do pedido basta para consultar.
   */
  pagamento: "parcial" | "recebido" | "indisponivel" | null
  /** Só na loja de demonstração (RV-41): pedido de exemplo ou compra simulada, fictícios. */
  demonstracao?: "exemplo" | "simulacao"
}

/**
 * Busca um pedido pelo código (lookup público: o código é o "segredo").
 * Usa a função track_order do banco, que devolve só código, status, data e
 * produto. A tabela orders não é mais legível por visitantes (Fase S / S2).
 * A busca é por igualdade exata, sem curingas.
 */
export async function trackOrder(code: string): Promise<TrackedOrder | null> {
  const term = code.trim().toUpperCase()
  if (!term) return null
  // RV-41: na demonstração, só pedidos fictícios, e o banco nunca é consultado.
  if (emDemonstracao()) return pedidoDeDemonstracao(term, new Date())

  const supabase = await createClient()
  const { data } = await supabase.rpc("track_order", { p_code: term })
  const order = data?.[0]
  if (!order) return null

  return {
    code: order.code,
    status: order.status,
    createdAt: order.created_at,
    productName: order.product_name ?? "Pedido personalizado",
    pagarAte:
      order.status === "pending_payment" && order.created_at ? prazoDePagamento(order.created_at).toISOString() : null,
    pagamento: order.status === "pending_payment" ? await pagamentoRegistrado(order.code) : null,
  }
}

/**
 * Se a leitura falhar, "indisponivel": a tela não pede a entrada (pode já haver
 * pagamento parcial ou aplicação de valor; item 39c-2b).
 */
async function pagamentoRegistrado(codigo: string): Promise<TrackedOrder["pagamento"]> {
  try {
    const { data, error } = await createAdminClient().rpc("entrada_recebida", { p_codigos: [codigo] })
    if (error) throw new Error(error.code)
    const r = data?.[0]
    // Fora da resposta: não verificado (nunca "sem pagamento").
    if (!r) return "indisponivel"
    if (Number(r.recebido) <= 0) return null
    return Number(r.falta_entrada) > 0 ? "parcial" : "recebido"
  } catch (e) {
    console.error("entrada_recebida (acompanhamento):", e instanceof Error ? e.message : "erro")
    return "indisponivel"
  }
}
