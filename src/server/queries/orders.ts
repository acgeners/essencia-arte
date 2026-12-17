import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import { ORDER_STATUS, ORDER_STATUS_GROUPS, type OrderStatus } from "@/lib/constants"
import { FILTRO_A_REVISAR, corteARevisar } from "@/lib/pedidos/prazo"
import { emDemonstracao } from "@/lib/demonstracao"

/** `agora`: o horário do servidor, para o filtro "a revisar" (item 39a). */
export type OrderFilters = { q?: string; status?: string; agora?: Date }

/**
 * Texto da busca, sem os caracteres que a sintaxe de filtros do PostgREST
 * interpreta (vírgula, parênteses, aspas, curingas): só letras, números,
 * espaço, @, ponto e hífen, até 60 caracteres.
 */
export function cleanOrderSearch(q: string | undefined): string {
  return (q ?? "").replace(/[^\p{L}\p{N}\s@.\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60)
}

export const getOrders = cache(async (filters: OrderFilters = {}) => {
  const supabase = await createClient()
  let query = supabase
    .from("orders")
    .select(`
      id, code, status, customer_name, total, created_at,
      order_items (
        id,
        created_at,
        nome_contratado:personalizacao->produto->>nome,
        products (name)
      )
    `)
    .order("created_at", { ascending: false })
    // Itens na ordem da sacola: um pedido pode ter várias peças (COE-13)
    .order("created_at", { referencedTable: "order_items" })

  // Busca por código, nome ou telefone do cliente (UI-4)
  const q = cleanOrderSearch(filters.q)
  if (q) {
    const like = `"%${q}%"`
    query = query.or(`code.ilike.${like},customer_name.ilike.${like},customer_phone.ilike.${like}`)
  }

  // Filtro por status, por grupo de status ou "a revisar" (aguardando pagamento
  // passado o prazo; o mesmo limite de situacaoDoPrazo, item 39a)
  const status = filters.status
  if (status === FILTRO_A_REVISAR) {
    query = query.eq("status", "pending_payment").lt("created_at", corteARevisar(filters.agora ?? new Date()))
  } else if (status && status in ORDER_STATUS_GROUPS) {
    query = query.in("status", [...ORDER_STATUS_GROUPS[status as keyof typeof ORDER_STATUS_GROUPS].statuses])
  } else if (status && status in ORDER_STATUS) {
    query = query.eq("status", status)
  }

  const { data, error } = await query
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
  // Modo demonstração: o PIX gravado num pedido antigo não sai do servidor (nem
  // para o painel): nada pagável chega ao navegador.
  if (order && emDemonstracao()) return { ...order, pix_copia_e_cola: null }
  return order
})

/**
 * Próximos status permitidos a partir de um status (item 37), lidos da matriz
 * do banco: a mesma que o gatilho orders_status_guard confere, então o painel
 * nunca oferece um botão que o banco recusaria. Na ordem de ORDER_STATUS
 * (avançar antes de cancelar). null se não deu para ler (só o admin lê).
 */
export const getNextStatuses = cache(async (status: string): Promise<OrderStatus[] | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("order_status_transitions")
    .select("to_status")
    .eq("from_status", status)

  if (error) {
    console.error("Erro ao ler as transições de status:", error)
    return null
  }
  const ordem = Object.keys(ORDER_STATUS)
  return (data ?? [])
    .map((row) => row.to_status)
    .filter((s): s is OrderStatus => Object.hasOwn(ORDER_STATUS, s))
    .sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b))
})

/** Nomes das opções (materiais) pelo id; as que não existem mais ficam de fora. */
export async function getNomesDasOpcoes(ids: string[]): Promise<Record<string, string>> {
  const unicos = [...new Set(ids)].filter((id) => UUID_RE.test(id))
  if (unicos.length === 0) return {}
  const supabase = await createClient()
  const { data, error } = await supabase.from("options").select("id, name").in("id", unicos)
  if (error) throw error
  return Object.fromEntries((data ?? []).map((o) => [o.id, o.name]))
}
