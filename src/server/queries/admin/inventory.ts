import { createClient } from "@/lib/supabase/server"
import { precisaRevisao, situacaoDoPrazo } from "@/lib/pedidos/prazo"

export async function getAdminInventory() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("options")
    .select("id, name, type, inventory(quantity)")
    .eq("is_tangible", true)
    .order("name")

  if (error) throw error
  
  // inventory.option_id é UNIQUE: o PostgREST devolve um objeto (ou null), não
  // uma lista. O código antigo esperava lista e mostrava 0 para tudo.
  return data.map(opt => ({
    id: opt.id,
    name: opt.name,
    type: opt.type,
    quantity: opt.inventory?.quantity ?? 0,
    // COE-37: sem linha, o ajuste cria a linha (só se ninguém criou antes).
    temLinha: opt.inventory != null,
  }))
}

export type ReservaNaoPaga = {
  optionId: string
  nome: string
  /** Unidades reservadas por pedidos aguardando pagamento (já descontadas do estoque). */
  reservado: number
  /** Dessas, as de pedidos que passaram do prazo ("a revisar", item 39a). */
  aRevisar: number
  pedidos: number
}

/**
 * Materiais reservados por pedidos que aguardam pagamento (item 39a), pelo
 * registro da baixa feito na criação (orders.estoque_reservado, item 37), com
 * a mesma regra de prazo da lista de pedidos. Pedidos sem esse registro
 * (anteriores ao item 37) não entram.
 */
export async function getReservasNaoPagas(agora: Date): Promise<ReservaNaoPaga[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("orders")
    .select("created_at, estoque_reservado")
    .eq("status", "pending_payment")
  if (error) throw error

  const porOpcao = new Map<string, { reservado: number; aRevisar: number; pedidos: number }>()
  for (const o of data ?? []) {
    const reserva = o.estoque_reservado as Record<string, number> | null
    if (!reserva || !o.created_at) continue
    const revisar = precisaRevisao(situacaoDoPrazo(o.created_at, agora))
    for (const [optionId, n] of Object.entries(reserva)) {
      const atual = porOpcao.get(optionId) ?? { reservado: 0, aRevisar: 0, pedidos: 0 }
      atual.reservado += Number(n)
      atual.pedidos += 1
      if (revisar) atual.aRevisar += Number(n)
      porOpcao.set(optionId, atual)
    }
  }
  if (porOpcao.size === 0) return []

  const { data: opcoes, error: erroOpcoes } = await supabase
    .from("options")
    .select("id, name")
    .in("id", [...porOpcao.keys()])
  if (erroOpcoes) throw erroOpcoes
  const nomes = new Map((opcoes ?? []).map((o) => [o.id, o.name]))
  return [...porOpcao.entries()]
    .map(([optionId, r]) => ({ optionId, nome: nomes.get(optionId) ?? "Opção removida", ...r }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
