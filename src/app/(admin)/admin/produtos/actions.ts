"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { lerPreco } from "@/lib/catalogo/preco"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { createAdminClient } from "@/lib/supabase/admin"

async function uploadProductImage(file: File): Promise<string | null> {
  const adminSupabase = createAdminClient()
  const ext = file.name.split(".").pop() ?? "jpg"
  const path = `products/${Date.now()}.${ext}`
  const { error } = await adminSupabase.storage
    .from("essencia_arte")
    .upload(path, file, { upsert: true })
  if (error) {
    console.error("Erro ao fazer upload da imagem:", error)
    return null
  }
  const { data } = adminSupabase.storage.from("essencia_arte").getPublicUrl(path)
  return data.publicUrl
}

type Banco = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"]

/**
 * COE-34: opções fora da loja (embalagens, OPS-9) não aparecem no formulário.
 * Separa as escolhidas que o formulário mostra (visíveis) das ocultas, cujos
 * vínculos existentes o servidor preserva.
 */
async function separarOcultas(supabase: Banco, optionIds: string[]) {
  const { data } = await supabase.from("options").select("id").eq("type", "packaging")
  const ocultas = new Set((data ?? []).map((o: { id: string }) => o.id))
  return { ocultas, visiveis: optionIds.filter((o) => !ocultas.has(o)) }
}

export async function createProduct(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = formData.get("name") as string
  // COE-36: preço lido do mesmo jeito que na tela; nulo, vazio, negativo, zero e "12abc" são recusados.
  const preco = lerPreco(formData.get("basePrice"), { permiteZero: false })
  if (!preco.ok) return { success: false, error: preco.erro }
  const basePrice = preco.valor
  const productionDaysMin = parseInt(String(formData.get("productionDaysMin") ?? "3"), 10)
  const productionDaysMax = parseInt(String(formData.get("productionDaysMax") ?? "5"), 10)
  const categoryId = String(formData.get("categoryId") ?? "")
  const optionIds = formData.getAll("optionIds") as string[]
  const imageFiles = formData.getAll("imageFiles") as File[]

  if (
    !name ||
    isNaN(productionDaysMin) ||
    isNaN(productionDaysMax) ||
    productionDaysMin <= 0 ||
    productionDaysMax < productionDaysMin ||
    !categoryId
  ) {
    return { success: false, error: "Preencha nome, preço, prazo válido e a categoria." }
  }

  const images: string[] = []
  for (const file of imageFiles) {
    if (file && file.size > 0) {
      const url = await uploadProductImage(file)
      if (url) images.push(url)
    }
  }

  const { supabase } = admin

  // COE-34: produto novo não ganha vínculo com embalagem (fora da loja).
  const { visiveis } = await separarOcultas(supabase, optionIds)

  // 1. Criar o produto
  const { data: product, error: productError } = await supabase
    .from("products")
    .insert({
      name,
      base_price: basePrice,
      production_days_min: productionDaysMin,
      production_days_max: productionDaysMax,
      category_id: categoryId,
      images,
      option_ids: visiveis,
    })
    .select()
    .single()

  if (productError || !product) {
    return { success: false, error: mensagemDoCatalogo(productError, "salvar_produto") }
  }

  // 2. Criar vínculos de opções (junction table). A categoria é só
  //    products.category_id (COE-6), sem tabela de vínculos.
  if (visiveis.length > 0) {
    const optionLinks = visiveis.map(optId => ({
      product_id: product.id,
      option_id: optId
    }))
    await supabase.from("product_options").insert(optionLinks)
  }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true }
}

export async function updateProduct(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = formData.get("name") as string
  // COE-36: preço lido do mesmo jeito que na tela; nulo, vazio, negativo, zero e "12abc" são recusados.
  const preco = lerPreco(formData.get("basePrice"), { permiteZero: false })
  if (!preco.ok) return { success: false, error: preco.erro }
  const basePrice = preco.valor
  const productionDaysMin = parseInt(String(formData.get("productionDaysMin") ?? "3"), 10)
  const productionDaysMax = parseInt(String(formData.get("productionDaysMax") ?? "5"), 10)
  const categoryId = String(formData.get("categoryId") ?? "")
  const optionIds = formData.getAll("optionIds") as string[]
  const imageFiles = formData.getAll("imageFiles") as File[]
  const existingImageUrls = (formData.getAll("existingImageUrls") as string[]).filter(Boolean)

  if (
    !name ||
    isNaN(productionDaysMin) ||
    isNaN(productionDaysMax) ||
    productionDaysMin <= 0 ||
    productionDaysMax < productionDaysMin ||
    !categoryId
  ) {
    return { success: false, error: "Preencha nome, preço, prazo válido e a categoria." }
  }

  const images: string[] = [...existingImageUrls]
  for (const file of imageFiles) {
    if (file && file.size > 0) {
      const url = await uploadProductImage(file)
      if (url) images.push(url)
    }
  }

  const { supabase } = admin

  // COE-34: embalagens ficam fora do formulário e preservadas no produto.
  const { ocultas, visiveis } = await separarOcultas(supabase, optionIds)
  const { data: atual } = await supabase.from("products").select("option_ids").eq("id", id).maybeSingle()
  const preservadas = ((atual?.option_ids ?? []) as string[]).filter((o) => ocultas.has(o))

  // 1. Atualizar produto
  const { error: updateError } = await supabase
    .from("products")
    .update({
      name,
      base_price: basePrice,
      production_days_min: productionDaysMin,
      production_days_max: productionDaysMax,
      category_id: categoryId,
      images,
      option_ids: [...visiveis, ...preservadas],
    })
    .eq("id", id)

  if (updateError) {
    return { success: false, error: mensagemDoCatalogo(updateError, "salvar_produto") }
  }

  // 2. Atualizar opções (limpar e reinserir). A categoria é só
  //    products.category_id (COE-6), sem tabela de vínculos. COE-34: os vínculos
  //    das embalagens (fora da loja, fora do formulário) são preservados: só os
  //    das opções que o formulário mostra são regravados.
  if (ocultas.size > 0) {
    await supabase.from("product_options").delete().eq("product_id", id).not("option_id", "in", `(${[...ocultas].join(",")})`)
  } else {
    await supabase.from("product_options").delete().eq("product_id", id)
  }
  if (visiveis.length > 0) {
    const optionLinks = visiveis.map(optId => ({
      product_id: id,
      option_id: optId
    }))
    await supabase.from("product_options").insert(optionLinks)
  }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true }
}

export async function createCategory(name: string) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")

  const { supabase } = admin
  const { data, error } = await supabase
    .from("categories")
    .insert({ name, slug })
    .select("id, name")
    .single()

  if (error) {
    return { success: false as const, error: mensagemDoCatalogo(error, "salvar_categoria") }
  }

  revalidatePath("/admin/produtos")
  return { success: true as const, category: data }
}

export async function deleteProduct(id: string) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const { supabase } = admin
  const { error } = await supabase.from("products").delete().eq("id", id)

  if (error) {
    // COE-32: produto com pedido não sai (o banco recusa); a mensagem explica por quê.
    return { success: false, error: mensagemDoCatalogo(error, "excluir_produto") }
  }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true }
}
