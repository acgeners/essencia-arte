import { cache } from "react"
import { createClient } from "@/lib/supabase/server"

export const getOrders = cache(async () => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("orders")
    .select(`
      id, code, status, customer_name, total, created_at,
      order_items (
        id,
        created_at,
        products (name)
      )
    `)
    .order("created_at", { ascending: false })
    // Itens na ordem da sacola: um pedido pode ter várias peças (COE-13)
    .order("created_at", { referencedTable: "order_items" })

  if (error) throw error
  return data
})

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const getOrderById = cache(async (id: string) => {
  // Endereço com id malformado ou de pedido inexistente: "não encontrado",
  // em vez de derrubar a página.
  if (!UUID_RE.test(id)) return null

  const supabase = await createClient()
  const { data: order, error } = await supabase
    .from("orders")
    .select(`
      *,
      order_items (
        *,
        products (name),
        primary_color:options!primary_color_id (name),
        secondary_color:options!secondary_color_id (name),
        glitter:options!glitter_id (name),
        tassel_color:options!tassel_color_id (name),
        packaging:options!packaging_id (name),
        shipping:options!shipping_id (name),
        order_item_extras (
          price,
          extra:options!extra_option_id (name)
        )
      )
    `)
    .eq("id", id)
    .order("created_at", { referencedTable: "order_items" })
    .maybeSingle()

  if (error) throw error
  return order
})
