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
// A API devolve no máximo 1000 linhas por consulta (max_rows): sem paginar, os
// totais seriam truncados sem aviso a partir do pedido 1001 (item 39c-2b).
const PAGINA = 1000

export const getStatsOrders = cache(async (since?: string): Promise<StatsOrder[]> => {
  const supabase = await createClient()
  const data: unknown[] = []
  for (let de = 0; ; de += PAGINA) {
    let query = supabase
      .from("orders")
      .select(`
        id, code, status, customer_name, total, deposit, balance, created_at,
        order_items (
          products (categories!products_category_id_fkey (name)),
          shipping:options!shipping_id (name)
        )
      `)
      // id desempata pedidos do mesmo instante: páginas estáveis, sem repetir nem pular.
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1)
    if (since) query = query.gte("created_at", since)
    const { data: pagina, error } = await query
    if (error) throw error
    data.push(...(pagina ?? []))
    if (!pagina || pagina.length < PAGINA) break
  }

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
