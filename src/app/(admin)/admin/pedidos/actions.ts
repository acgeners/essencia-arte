"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"

const isStatus = (s: unknown): s is OrderStatus => typeof s === "string" && Object.hasOwn(ORDER_STATUS, s)

export type UpdateOrderStatusResult =
  | { success: true }
  | { success: false; error: string; conflict?: boolean; currentStatus?: string }

/**
 * Muda o status de um pedido (item 37). As regras ficam no banco: o gatilho
 * orders_status_guard confere a transição e, ao cancelar, devolve o estoque na
 * mesma transação, uma vez só. Aqui se garante a intenção: a mudança só vale se
 * o pedido ainda estiver no status que a tela mostrava (fromStatus). Se ele
 * mudou nesse meio tempo (outra aba, outra pessoa), nada é alterado, mesmo que a
 * transição fosse permitida a partir do status novo.
 */
export async function updateOrderStatus(
  orderId: string,
  fromStatus: string,
  toStatus: string
): Promise<UpdateOrderStatusResult> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!isStatus(fromStatus) || !isStatus(toStatus)) {
    return { success: false, error: "Status inválido. Nada foi alterado." }
  }

  try {
    const { supabase } = admin
    const { data, error } = await supabase
      .from("orders")
      .update({ status: toStatus })
      .eq("id", orderId)
      .eq("status", fromStatus)
      .select("status")

    if (error) {
      if (error.code === "23514") {
        return {
          success: false,
          error: `Essa mudança não é permitida: de "${ORDER_STATUS[fromStatus]}" para "${ORDER_STATUS[toStatus]}". Nada foi alterado.`,
        }
      }
      console.error("Erro ao atualizar status:", error)
      return { success: false, error: "Falha ao atualizar o status. Nada foi alterado: tente de novo." }
    }

    revalidatePath("/admin/pedidos")
    revalidatePath(`/admin/pedidos/${orderId}`)

    if (!data || data.length === 0) {
      // Nenhuma linha: o pedido não existe ou já não está no status da tela.
      const { data: atual } = await supabase.from("orders").select("status").eq("id", orderId).maybeSingle()
      if (!atual) return { success: false, error: "Pedido não encontrado." }
      const label = isStatus(atual.status) ? ORDER_STATUS[atual.status] : atual.status
      return {
        success: false,
        conflict: true,
        currentStatus: atual.status,
        error: `Este pedido já está como "${label}": ele mudou depois que a página foi aberta. Nada foi alterado; confira o pedido antes de agir.`,
      }
    }

    return { success: true }
  } catch (error: unknown) {
    console.error("Exception:", error)
    return { success: false, error: "Erro interno. Nada foi alterado: tente de novo." }
  }
}
