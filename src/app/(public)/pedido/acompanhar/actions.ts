"use server"

import { createClient } from "@/lib/supabase/server"
import { prazoDePagamento } from "@/lib/pedidos/prazo"

export interface TrackedOrder {
  code: string
  status: string
  createdAt: string | null
  productName: string
  /** Só aguardando pagamento: até quando pagar a entrada (ISO, do servidor; item 39a). */
  pagarAte: string | null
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
  }
}
