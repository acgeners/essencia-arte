import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import type { OrderStatus } from "@/lib/constants"
import type { StatsOrder } from "@/lib/admin-stats"

type Row = {
  id: string
  code: string
  status: string
  customer_name: string
  total: number
  deposit: number
  balance: number
  created_at: string | null
  order_items:
    | {
        products: { categories: { name: string | null } | null } | null
        shipping: { name: string | null } | null
      }[]
    | null
}

/**
 * Pedidos para os números do painel (Fase 3B), com categoria e forma de envio
 * de cada peça. Sem `since`, todos. Só o admin lê todos os pedidos (RLS, S1/S2);
 * as páginas do painel já exigem admin.
 */
export const getStatsOrders = cache(async (since?: string): Promise<StatsOrder[]> => {
  const supabase = await createClient()
  let query = supabase
    .from("orders")
    .select(`
      id, code, status, customer_name, total, deposit, balance, created_at,
      order_items (
        products (categories!products_category_id_fkey (name)),
        shipping:options!shipping_id (name)
      )
    `)
    .order("created_at", { ascending: false })
  if (since) query = query.gte("created_at", since)

  const { data, error } = await query
  if (error) throw error

  return ((data ?? []) as unknown as Row[]).map((o) => ({
    id: o.id,
    code: o.code,
    status: o.status as OrderStatus,
    customerName: o.customer_name,
    total: Number(o.total ?? 0),
    deposit: Number(o.deposit ?? 0),
    balance: Number(o.balance ?? 0),
    createdAt: o.created_at ?? new Date(0).toISOString(),
    items: (o.order_items ?? []).map((i) => ({
      categoryName: i.products?.categories?.name ?? null,
      shippingName: i.shipping?.name ?? null,
    })),
  }))
})
