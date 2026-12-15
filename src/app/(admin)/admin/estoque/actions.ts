"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"

export async function updateInventory(optionId: string, newQuantity: number) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  if (newQuantity < 0) {
    return { success: false, error: "A quantidade não pode ser negativa." }
  }

  const { supabase } = admin
  
  // upsert: item físico sem linha de estoque ganha uma. Com update, o salvar
  // não gravava nada e ainda mostrava "Estoque atualizado!".
  const { error } = await supabase
    .from("inventory")
    .upsert(
      { option_id: optionId, quantity: newQuantity, updated_at: new Date().toISOString() },
      { onConflict: "option_id" }
    )

  if (error) {
    return { success: false, error: mensagemDoCatalogo(error, "salvar_estoque") }
  }

  revalidatePath("/")
  revalidatePath("/admin/estoque")
  revalidatePath("/pedido/novo")
  return { success: true }
}
