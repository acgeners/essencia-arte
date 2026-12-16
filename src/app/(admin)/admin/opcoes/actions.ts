"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { lerPreco } from "@/lib/catalogo/preco"

/** Tipos que o painel cadastra. "packaging" fica de fora enquanto a embalagem estiver fora da loja (COE-34). */
const TIPOS = new Set(["color", "glitter", "tassel_color", "extra", "shipping"])

export async function createOption(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = formData.get("name") as string
  const type = formData.get("type") as string
  const isTangible = formData.get("isTangible") === "on"

  if (!name || !type) {
    return { success: false, error: "Nome e Tipo são obrigatórios." }
  }
  // COE-34: a embalagem está fora da loja (OPS-9); as já cadastradas ficam guardadas.
  if (type === "packaging") {
    return { success: false, error: "A embalagem está fora da loja (OPS-9): não é possível cadastrar novas agora. Nada foi alterado." }
  }
  if (!TIPOS.has(type)) return { success: false, error: "Tipo de opção inválido. Nada foi alterado." }
  // COE-36: antes, `parseFloat(...) || 0` aceitava negativo e transformava texto
  // inválido em zero sem avisar. O campo é opcional: vazio vale zero (grátis).
  const preco = lerPreco(formData.get("price"), { permiteZero: true, vazioVale: 0 })
  if (!preco.ok) return { success: false, error: preco.erro }
  const price = preco.valor

  const { supabase } = admin
  
  // 1. Criar a opção
  const { data: option, error: optionError } = await supabase
    .from("options")
    .insert({
      name,
      type,
      price,
      is_tangible: isTangible,
      is_active: true
    })
    .select()
    .single()

  if (optionError || !option) {
    return { success: false, error: mensagemDoCatalogo(optionError, "salvar_opcao") }
  }

  // 2. Se for tangível, inicializar o estoque com 0
  if (isTangible) {
    await supabase.from("inventory").insert({
      option_id: option.id,
      quantity: 0
    })
  }

  revalidatePath("/")
  revalidatePath("/admin/opcoes")
  return { success: true }
}

export async function toggleOptionActive(id: string, currentStatus: boolean) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const { supabase } = admin
  const { error } = await supabase
    .from("options")
    .update({ is_active: !currentStatus })
    .eq("id", id)

  if (error) {
    return { success: false, error: mensagemDoCatalogo(error, "salvar_opcao") }
  }

  revalidatePath("/")
  revalidatePath("/admin/opcoes")
  return { success: true }
}

export async function updateOptionProducts(optionId: string, productIds: string[]) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const { supabase } = admin

  // COE-34: os vínculos das embalagens ficam como estão (fora da loja, preservados).
  // Sem conferir o tipo, nada é alterado (a falha nunca vira "não é embalagem").
  const { data: opcao, error: opcaoError } = await supabase.from("options").select("type").eq("id", optionId).maybeSingle()
  if (opcaoError) return { success: false, error: "Não foi possível conferir a opção agora. Nada foi alterado; tente de novo em instantes." }
  if (!opcao) return { success: false, error: "Opção não encontrada (pode ter sido excluída). Nada foi alterado." }
  if (opcao.type === "packaging") {
    return { success: false, error: "A embalagem está fora da loja (OPS-9): os vínculos ficam guardados como estão. Nada foi alterado." }
  }

  // Excluir vínculos antigos
  const { error: limparError } = await supabase.from("product_options").delete().eq("option_id", optionId)
  if (limparError) return { success: false, error: mensagemDoCatalogo(limparError, "vincular_opcoes") }
  
  // Inserir novos vínculos se houver
  if (productIds.length > 0) {
    const inserts = productIds.map(pid => ({
      option_id: optionId,
      product_id: pid
    }))
    const { error } = await supabase.from("product_options").insert(inserts)
    if (error) {
      return { success: false, error: mensagemDoCatalogo(error, "vincular_opcoes") }
    }
  }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/opcoes")
  return { success: true }
}
