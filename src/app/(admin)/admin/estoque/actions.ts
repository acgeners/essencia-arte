"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const QUANTIDADE_MAXIMA = 1_000_000
const quantidadeValida = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= QUANTIDADE_MAXIMA

export type ResultadoEstoque =
  | { success: true }
  | { success: false; error: string; conflito?: boolean; atual?: number | null }

/**
 * Ajuste do estoque de um item físico (COE-37). A tela envia a quantidade nova
 * E a quantidade em que a contagem se baseou (`esperado`). A gravação é
 * condicional e atômica no banco (`UPDATE ... WHERE quantity = esperado`): se
 * um pedido reservou ou devolveu material nesse meio-tempo, nada é gravado e a
 * resposta traz a quantidade atual. Antes, o valor digitado sobrescrevia a
 * reserva, e o estoque ficava maior que o real.
 *
 * Item físico sem linha de estoque (`temLinha: false`): a linha é criada só se
 * ainda não existir; se outra gravação chegou antes, também recusa.
 */
export async function updateInventory(e: {
  optionId: string
  quantidade: number
  esperado: number
  temLinha: boolean
}): Promise<ResultadoEstoque> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  if (!UUID.test(String(e?.optionId ?? ""))) return { success: false, error: "Item inválido. Recarregue a página." }
  if (!quantidadeValida(e.quantidade)) {
    return { success: false, error: "Quantidade inválida: use um número inteiro de 0 a 1.000.000. Nada foi alterado." }
  }
  if (!quantidadeValida(e.esperado) || typeof e.temLinha !== "boolean") {
    return { success: false, error: "A tela está desatualizada. Recarregue a página. Nada foi alterado." }
  }

  const { supabase } = admin
  const agora = new Date().toISOString()

  if (e.temLinha) {
    const { data, error } = await supabase
      .from("inventory")
      .update({ quantity: e.quantidade, updated_at: agora })
      .eq("option_id", e.optionId)
      .eq("quantity", e.esperado)
      .select("quantity")
    if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_estoque") }
    if ((data ?? []).length === 1) return concluido()
  } else {
    const { error } = await supabase.from("inventory").insert({ option_id: e.optionId, quantity: e.quantidade, updated_at: agora })
    if (!error) return concluido()
    if (error.code !== "23505") return { success: false, error: mensagemDoCatalogo(error, "salvar_estoque") }
  }

  // Não gravou: o estoque mudou desde que a tela abriu (ou o item saiu).
  const { data: atual } = await supabase.from("inventory").select("quantity").eq("option_id", e.optionId).maybeSingle()
  const quantidade = typeof atual?.quantity === "number" ? atual.quantity : null
  return {
    success: false,
    conflito: true,
    atual: quantidade,
    error:
      quantidade === null
        ? "Este item não tem mais estoque cadastrado (pode ter sido removido). Recarregue a página. Nada foi alterado."
        : `O estoque mudou desde que a tela abriu (reserva ou devolução de pedido, ou outra aba): agora são ${quantidade}. Nada foi alterado. Confira a contagem e salve de novo.`,
  }
}

function concluido(): ResultadoEstoque {
  revalidatePath("/")
  revalidatePath("/admin/estoque")
  revalidatePath("/pedido/novo")
  return { success: true }
}
