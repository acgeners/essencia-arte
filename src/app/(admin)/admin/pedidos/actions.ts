"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"

const isStatus = (s: unknown): s is OrderStatus => typeof s === "string" && Object.hasOwn(ORDER_STATUS, s)
const rotulo = (s: string) => (isStatus(s) ? ORDER_STATUS[s] : s)

export type UpdateOrderStatusResult =
  | { success: true }
  | { success: false; error: string; conflict?: boolean; uncertain?: boolean; currentStatus?: string }

type Admin = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>

const INCERTO =
  "Não foi possível confirmar se a mudança foi feita (falha de comunicação com o banco). Recarregue a página e confira o status antes de tentar de novo."

/**
 * Muda o status de um pedido (item 37). As regras ficam no banco: o gatilho
 * orders_status_guard confere a transição e, ao cancelar, devolve o estoque na
 * mesma transação, uma vez só. Aqui se garante a intenção: a mudança só vale se
 * o pedido ainda estiver no status que a tela mostrava (fromStatus). Se ele
 * mudou nesse meio tempo (outra aba, outra pessoa), nada é alterado, mesmo que a
 * transição fosse permitida a partir do status novo.
 *
 * Falhas: um erro com código do banco é uma recusa confirmada (o comando foi
 * desfeito por inteiro). Um erro sem código (rede, tempo esgotado) ou uma
 * exceção deixa o resultado incerto: o banco pode ter gravado antes de a
 * resposta se perder. Nesse caso o status real é relido antes de responder.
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

  let resposta
  try {
    resposta = await admin.supabase
      .from("orders")
      .update({ status: toStatus })
      .eq("id", orderId)
      .eq("status", fromStatus)
      .select("status")
  } catch (error: unknown) {
    console.error("Exceção ao atualizar status:", error)
    return conferirResultado(admin, orderId, fromStatus, toStatus)
  }
  const { data, error } = resposta

  if (error) {
    if (!recusaDoBanco(error.code)) {
      console.error("Erro sem resposta do banco ao atualizar status:", error)
      return conferirResultado(admin, orderId, fromStatus, toStatus)
    }
    if (error.code === "23514") {
      return {
        success: false,
        error: `Essa mudança não é permitida: de "${rotulo(fromStatus)}" para "${rotulo(toStatus)}". Nada foi alterado.`,
      }
    }
    console.error("Erro ao atualizar status:", error)
    return { success: false, error: "O banco recusou a mudança. Nada foi alterado: tente de novo." }
  }

  revalidar(orderId)
  if (data && data.length > 0) return { success: true }

  // Nenhuma linha: o pedido não existe ou já não está no status da tela.
  const atual = await lerStatus(admin, orderId)
  if (atual === undefined) return { success: false, uncertain: true, error: INCERTO }
  if (atual === null) return { success: false, error: "Pedido não encontrado." }
  return {
    success: false,
    conflict: true,
    currentStatus: atual,
    error: `Este pedido já está como "${rotulo(atual)}": ele mudou depois que a página foi aberta. Nada foi alterado; confira o pedido antes de agir.`,
  }
}

/** Códigos de erro que vêm do banco ou do PostgREST: o comando foi recusado e desfeito. */
function recusaDoBanco(code: string | undefined): boolean {
  return !!code && (/^[0-9A-Z]{5}$/.test(code) || code.startsWith("PGRST"))
}

/** Status atual do pedido; null se não existe; undefined se não deu para ler. */
async function lerStatus(admin: Admin, orderId: string): Promise<string | null | undefined> {
  try {
    const { data, error } = await admin.supabase.from("orders").select("status").eq("id", orderId).maybeSingle()
    if (error) return undefined
    return data?.status ?? null
  } catch {
    return undefined
  }
}

/** Resultado incerto: relê o status real e responde pelo que de fato aconteceu. */
async function conferirResultado(
  admin: Admin,
  orderId: string,
  fromStatus: OrderStatus,
  toStatus: OrderStatus
): Promise<UpdateOrderStatusResult> {
  revalidar(orderId)
  const atual = await lerStatus(admin, orderId)
  if (atual === toStatus) return { success: true }
  if (atual === fromStatus) {
    return { success: false, error: "A mudança não foi feita (falha de comunicação com o banco). Tente de novo." }
  }
  if (atual === undefined) return { success: false, uncertain: true, error: INCERTO }
  if (atual === null) return { success: false, error: "Pedido não encontrado." }
  return {
    success: false,
    conflict: true,
    currentStatus: atual,
    error: `Este pedido está como "${rotulo(atual)}". Nada foi alterado por esta ação; confira o pedido antes de agir.`,
  }
}

function revalidar(orderId: string) {
  try {
    revalidatePath("/admin/pedidos")
    revalidatePath(`/admin/pedidos/${orderId}`)
  } catch (error: unknown) {
    // Não muda o resultado da operação: a tela recarrega de qualquer forma.
    console.error("Erro ao revalidar as páginas de pedidos:", error)
  }
}
