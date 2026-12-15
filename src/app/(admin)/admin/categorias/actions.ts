"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { CATEGORIA_COM_PRODUTOS, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"

function generateSlug(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove acentos
    .replace(/[^\w\s-]/g, "") // remove caracteres especiais
    .replace(/[\s_-]+/g, "-") // troca espaços por hífen
    .replace(/^-+|-+$/g, "") // remove hífens no começo e fim
}

export async function createCategory(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = formData.get("name") as string

  if (!name) {
    return { success: false, error: "O nome da categoria é obrigatório." }
  }

  const slug = generateSlug(name)
  const { supabase } = admin
  
  const { error } = await supabase.from("categories").insert({
    name,
    slug,
  })

  if (error) {
    return { success: false, error: mensagemDoCatalogo(error, "salvar_categoria") }
  }

  revalidatePath("/")
  revalidatePath("/admin/categorias")
  return { success: true }
}

export async function updateCategory(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = formData.get("name") as string

  if (!name) {
    return { success: false, error: "O nome da categoria é obrigatório." }
  }

  const slug = generateSlug(name)
  const { supabase } = admin
  
  const { error } = await supabase
    .from("categories")
    .update({ name, slug })
    .eq("id", id)

  if (error) {
    return { success: false, error: mensagemDoCatalogo(error, "salvar_categoria") }
  }

  revalidatePath("/")
  revalidatePath("/admin/categorias")
  return { success: true }
}

export async function deleteCategory(id: string) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const { supabase } = admin
  // COE-31: categoria com produto não se exclui. Conferido aqui (mensagem clara,
  // mesmo com a lista desatualizada na tela) e garantido pelo banco (chave
  // estrangeira com RESTRICT, migration 20261219000000), inclusive se um produto
  // for incluído na categoria ao mesmo tempo.
  const { count, error: erroContagem } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id)
  if (erroContagem) return { success: false, error: mensagemDoCatalogo(erroContagem, "excluir_categoria") }
  if ((count ?? 0) > 0) return { success: false, error: CATEGORIA_COM_PRODUTOS }

  const { error } = await supabase.from("categories").delete().eq("id", id)
  if (error) {
    return { success: false, error: mensagemDoCatalogo(error, "excluir_categoria") }
  }

  revalidatePath("/")
  revalidatePath("/admin/categorias")
  return { success: true }
}
