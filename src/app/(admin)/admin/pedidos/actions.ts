"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import type { Devolucao } from "@/lib/pedidos/devolucao"
import { podeTerGravado } from "@/lib/supabase/erros"

const isStatus = (s: unknown): s is OrderStatus => typeof s === "string" && Object.hasOwn(ORDER_STATUS, s)
const rotulo = (s: string) => (isStatus(s) ? ORDER_STATUS[s] : s)

export type UpdateOrderStatusResult =
  | { success: true }
  | { success: false; error: string; conflict?: boolean; uncertain?: boolean; currentStatus?: string }

type Admin = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>

const INCERTO =
  "Não foi possível confirmar se a mudança foi feita (falha de comunicação com o banco), nem ler o status atual. Recarregue a página e confira o pedido antes de tentar de novo."

/**
 * Muda o status de um pedido (item 37). As regras ficam no banco: o gatilho
 * orders_status_guard confere a transição. Cancelar não passa por aqui, e sim por
 * cancelarPedido (item 39c-1). Aqui se garante a intenção: a mudança só vale se
 * o pedido ainda estiver no status que a tela mostrava (fromStatus). Se ele
 * mudou nesse meio tempo (outra aba, outra pessoa), nada é alterado, mesmo que a
 * transição fosse permitida a partir do status novo.
 *
 * O que cada resposta garante:
 *   - recusa do banco (erro com código que garante a transação desfeita) ou
 *     nenhuma linha atualizada: esta ação não alterou nada (o comando foi
 *     desfeito ou não achou o pedido no status esperado);
 *   - falha de comunicação (erro sem código, conexão perdida ou servidor
 *     parando, que podem ter acontecido no COMMIT; ver podeTerGravado) ou
 *     exceção: o resultado é incerto.
 *     O banco pode ter gravado antes de a resposta se perder, ou ainda estar
 *     gravando. O status é relido só para informar o que se vê agora, sem
 *     afirmar que foi (ou não foi) esta ação que o produziu.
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
  // Cancelar tem caminho próprio (cancelarPedido, item 39c-1): a decisão sobre os
  // materiais vai junto. O banco também exige a decisão em produção ou pronto.
  if (toStatus === "cancelled") {
    return { success: false, error: "Para cancelar, use o botão Cancelar pedido. Nada foi alterado." }
  }
  // Pagamento e entrega se confirmam pelo livro financeiro (item 39c-2b), com o
  // recebimento registrado; o banco também recusa o UPDATE direto.
  if (toStatus === "payment_confirmed" || toStatus === "delivered") {
    return { success: false, error: "Para confirmar pagamento ou entrega, use o botão do pedido (registra o recebimento). Nada foi alterado." }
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
    return conferirResultado(admin, orderId)
  }
  const { data, error } = resposta

  if (error) {
    if (podeTerGravado(error)) {
      console.error("Erro sem garantia de que nada foi gravado ao atualizar status:", error.code, error.message)
      return conferirResultado(admin, orderId)
    }
    if (error.code === "23514") {
      return {
        success: false,
        error: `Essa mudança não é permitida: de "${rotulo(fromStatus)}" para "${rotulo(toStatus)}". O banco recusou; esta ação não alterou nada.`,
      }
    }
    console.error("Erro ao atualizar status:", error)
    return { success: false, error: "O banco recusou a mudança; esta ação não alterou nada. Tente de novo." }
  }

  revalidar(orderId)
  if (data && data.length > 0) return { success: true }

  // Nenhuma linha: o pedido não existe ou já não está no status da tela. Esta
  // ação certamente não alterou nada; a releitura só diz como ele está.
  const atual = await lerStatus(admin, orderId)
  if (atual === undefined) {
    return {
      success: false,
      conflict: true,
      error: "O pedido não estava mais no status mostrado na tela; esta ação não alterou nada. Recarregue a página para ver como ele está.",
    }
  }
  if (atual === null) return { success: false, error: "Pedido não encontrado." }
  return {
    success: false,
    conflict: true,
    currentStatus: atual,
    error: `Este pedido já está como "${rotulo(atual)}": ele mudou depois que a página foi aberta. Esta ação não alterou nada; confira o pedido antes de agir.`,
  }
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

/**
 * Resultado incerto: não afirma sucesso nem "nada mudou". Relê o status só para
 * informar o que se vê agora.
 */
async function conferirResultado(admin: Admin, orderId: string): Promise<Exclude<UpdateOrderStatusResult, { success: true }>> {
  revalidar(orderId)
  const atual = await lerStatus(admin, orderId)
  if (atual === undefined) return { success: false, uncertain: true, error: INCERTO }
  if (atual === null) {
    return { success: false, uncertain: true, error: "Não foi possível confirmar a mudança, e o pedido não foi encontrado. Recarregue a página." }
  }
  return {
    success: false,
    uncertain: true,
    currentStatus: atual,
    error: `Não foi possível confirmar se esta mudança foi feita (falha de comunicação com o banco). Neste momento o pedido está como "${rotulo(atual)}". Recarregue em alguns instantes e confira antes de agir de novo.`,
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

/* ===== Cancelamento com devolução de materiais (item 39c-1) ===== */

export type CancelarPedidoResult = { success: true; devolucao: Devolucao } | Exclude<UpdateOrderStatusResult, { success: true }>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MENSAGEM_DA_DECISAO = {
  decisao_obrigatoria: "Informe quanto de cada material volta ao estoque (de 0 até o reservado).",
  decisao_incompleta: "Falta decidir algum material: informe quanto de cada um volta ao estoque.",
  material_nao_reservado: "A decisão tem um material que este pedido não reservou. Recarregue a página.",
  quantidade_invalida: "Quantidade fora do permitido: use um número inteiro de 0 até o reservado.",
  material_removido: "Um material foi removido do catálogo e não tem para onde voltar: informe 0 para ele.",
  decisao_indevida: "Este cancelamento devolve tudo automaticamente, sem decisão. Recarregue a página.",
} as const

/**
 * Cancela o pedido pela função do banco (item 39c-1), que confere o status que a
 * tela mostrava e, para pedido em produção ou pronto, a decisão de quanto de cada
 * material volta ao estoque. Cancelamento, devolução e registro acontecem juntos
 * no banco, ou nada acontece. `devolver`: só para em produção ou pronto com
 * materiais reservados; nos outros casos, null (a devolução é integral, ou não
 * há o que devolver).
 */
export async function cancelarPedido(
  orderId: string,
  statusEsperado: string,
  devolver: Record<string, number> | null
): Promise<CancelarPedidoResult> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!UUID_RE.test(orderId) || !isStatus(statusEsperado)) {
    return { success: false, error: "Pedido ou status inválido. Nada foi alterado." }
  }
  if (
    devolver !== null &&
    (typeof devolver !== "object" ||
      Object.entries(devolver).some(([k, v]) => !UUID_RE.test(k) || !Number.isSafeInteger(v) || v < 0))
  ) {
    return { success: false, error: MENSAGEM_DA_DECISAO.quantidade_invalida }
  }

  let resposta
  try {
    resposta = await admin.supabase.rpc("cancelar_pedido", {
      p_pedido: orderId,
      p_status_esperado: statusEsperado,
      p_devolver: devolver,
    })
  } catch (error: unknown) {
    console.error("Exceção ao cancelar pedido:", error instanceof Error ? error.message : "erro")
    return conferirResultado(admin, orderId)
  }
  const { data, error } = resposta
  if (error) {
    if (podeTerGravado(error)) {
      console.error("Erro sem garantia de que nada foi gravado ao cancelar pedido:", error.code, error.message)
      return conferirResultado(admin, orderId)
    }
    if (error.code === "EA007") {
      const atual = error.details ?? ""
      return {
        success: false,
        conflict: true,
        currentStatus: atual,
        error: `Este pedido já está como "${rotulo(atual)}": ele mudou depois que a página foi aberta. Nada foi cancelado nem devolvido ao estoque; confira o pedido antes de agir.`,
      }
    }
    if (error.code === "22023") {
      const dica = (error.hint ?? "") as keyof typeof MENSAGEM_DA_DECISAO
      return { success: false, error: `${Object.hasOwn(MENSAGEM_DA_DECISAO, dica) ? MENSAGEM_DA_DECISAO[dica] : "Decisão de devolução inválida."} Nada foi alterado.` }
    }
    if (error.code === "23514") {
      return { success: false, error: "Este pedido não pode ser cancelado no status atual. O banco recusou; nada foi alterado." }
    }
    if (error.code === "42501") return NAO_AUTORIZADO
    if (error.code === "P0002") return { success: false, error: "Pedido não encontrado." }
    console.error("Erro ao cancelar pedido:", error.code, error.message)
    return { success: false, error: "O banco recusou o cancelamento; nada foi alterado. Tente de novo." }
  }

  revalidar(orderId)
  return { success: true, devolucao: data as unknown as Devolucao }
}
