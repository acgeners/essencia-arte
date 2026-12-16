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

/** COE-34: sem conferir as embalagens, nada é gravado (nunca "nenhuma embalagem"). */
const LEITURA_DE_OPCOES_FALHOU =
  "Não foi possível conferir as opções do produto agora. Nada foi alterado; tente de novo em instantes."

type Separacao = { ok: true; ocultas: Set<string>; visiveis: string[] } | { ok: false; erro: string }

/**
 * COE-34: opções fora da loja (embalagens, OPS-9) não aparecem no formulário.
 * Separa as escolhidas que o formulário mostra (visíveis) das ocultas, cujos
 * vínculos existentes o servidor preserva. Se a leitura falhar, recusa: tratar
 * a falha como "nenhuma embalagem" apagaria os vínculos delas ao salvar.
 */
async function separarOcultas(supabase: Banco, optionIds: string[]): Promise<Separacao> {
  const { data, error } = await supabase.from("options").select("id").eq("type", "packaging")
  if (error || !Array.isArray(data)) {
    console.error("catálogo (embalagens):", typeof error?.code === "string" ? error.code : "sem resposta")
    return { ok: false, erro: LEITURA_DE_OPCOES_FALHOU }
  }
  const ocultas = new Set(data.map((o: { id: string }) => o.id))
  return { ok: true, ocultas, visiveis: optionIds.filter((o) => !ocultas.has(o)) }
}

/** Os vínculos visíveis são regravados em duas etapas, sem transação: se a segunda falhar, avisa. */
const VINCULOS_INCOMPLETOS =
  "O produto foi salvo, mas as opções dele podem ter ficado incompletas. Abra o produto, confira as opções e salve de novo."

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

  // COE-34: as leituras vêm antes de qualquer gravação (inclusive das imagens).
  const separacao = await separarOcultas(admin.supabase, optionIds)
  if (!separacao.ok) return { success: false, error: separacao.erro }
  const { visiveis } = separacao

  const images: string[] = []
  for (const file of imageFiles) {
    if (file && file.size > 0) {
      const url = await uploadProductImage(file)
      if (url) images.push(url)
    }
  }

  const { supabase } = admin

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
    const { error: vinculosError } = await supabase.from("product_options").insert(optionLinks)
    if (vinculosError) return { success: false, error: VINCULOS_INCOMPLETOS }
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

  // COE-34: as leituras vêm antes de qualquer gravação (inclusive das imagens).
  // Falha de leitura recusa: nunca vira "nenhuma embalagem" nem "nenhum vínculo".
  const separacao = await separarOcultas(admin.supabase, optionIds)
  if (!separacao.ok) return { success: false, error: separacao.erro }
  const { ocultas, visiveis } = separacao
  const { data: atual, error: atualError } = await admin.supabase.from("products").select("option_ids").eq("id", id).maybeSingle()
  if (atualError) {
    console.error("catálogo (produto atual):", typeof atualError.code === "string" ? atualError.code : "sem código")
    return { success: false, error: LEITURA_DE_OPCOES_FALHOU }
  }
  if (!atual) return { success: false, error: "Produto não encontrado (pode ter sido excluído). Nada foi alterado." }
  const preservadas = ((atual.option_ids ?? []) as string[]).filter((o) => ocultas.has(o))

  const images: string[] = [...existingImageUrls]
  for (const file of imageFiles) {
    if (file && file.size > 0) {
      const url = await uploadProductImage(file)
      if (url) images.push(url)
    }
  }

  const { supabase } = admin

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
  const { error: limparError } =
    ocultas.size > 0
      ? await supabase.from("product_options").delete().eq("product_id", id).not("option_id", "in", `(${[...ocultas].join(",")})`)
      : await supabase.from("product_options").delete().eq("product_id", id)
  if (limparError) return { success: false, error: VINCULOS_INCOMPLETOS }
  if (visiveis.length > 0) {
    const optionLinks = visiveis.map(optId => ({
      product_id: id,
      option_id: optId
    }))
    const { error: vinculosError } = await supabase.from("product_options").insert(optionLinks)
    if (vinculosError) return { success: false, error: VINCULOS_INCOMPLETOS }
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
