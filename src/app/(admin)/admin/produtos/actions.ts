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

/**
 * Tipos de opção que o formulário de produto mostra e edita. Os vínculos dos
 * demais (embalagens, fora da loja: COE-34, OPS-9) o banco preserva: nem cria nem
 * apaga (salvar_produto).
 */
const TIPOS_DO_FORMULARIO = ["color", "glitter", "tassel_color", "extra", "shipping"]

type DadosDoProduto = {
  name: string
  base_price: number
  production_days_min: number
  production_days_max: number
  category_id: string
  images: string[]
  vinculos: string[]
}

/** Campos do formulário, validados como antes (COE-36: preço lido do mesmo jeito que na tela). */
function lerFormulario(formData: FormData): { ok: true; dados: Omit<DadosDoProduto, "images"> } | { ok: false; erro: string } {
  const name = String(formData.get("name") ?? "")
  const preco = lerPreco(formData.get("basePrice"), { permiteZero: false })
  if (!preco.ok) return { ok: false, erro: preco.erro }
  const productionDaysMin = parseInt(String(formData.get("productionDaysMin") ?? "3"), 10)
  const productionDaysMax = parseInt(String(formData.get("productionDaysMax") ?? "5"), 10)
  const categoryId = String(formData.get("categoryId") ?? "")
  if (
    !name ||
    isNaN(productionDaysMin) ||
    isNaN(productionDaysMax) ||
    productionDaysMin <= 0 ||
    productionDaysMax < productionDaysMin ||
    !categoryId
  ) {
    return { ok: false, erro: "Preencha nome, preço, prazo válido e a categoria." }
  }
  return {
    ok: true,
    dados: {
      name,
      base_price: preco.valor,
      production_days_min: productionDaysMin,
      production_days_max: productionDaysMax,
      category_id: categoryId,
      vinculos: (formData.getAll("optionIds") as string[]).filter(Boolean),
    },
  }
}

async function enviarImagens(files: File[]): Promise<string[]> {
  const urls: string[] = []
  for (const file of files) {
    if (file && file.size > 0) {
      const url = await uploadProductImage(file)
      if (url) urls.push(url)
    }
  }
  return urls
}

/**
 * Bloco F (§17.1): produto e vínculos numa transação só (salvar_produto), em vez
 * das três gravações separadas de antes (A5). Uma leitura da loja nunca vê o
 * produto pela metade, e uma falha não deixa vínculos incompletos.
 */
async function salvar(supabase: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"], id: string | null, dados: DadosDoProduto) {
  return supabase.rpc("salvar_produto", {
    p_produto: id as string,
    p_dados: dados,
    p_tipos_editados: TIPOS_DO_FORMULARIO,
  })
}

export async function createProduct(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro }

  const images = await enviarImagens(formData.getAll("imageFiles") as File[])
  const { error } = await salvar(admin.supabase, null, { ...lido.dados, images })
  if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true }
}

export async function updateProduct(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro }

  const existentes = (formData.getAll("existingImageUrls") as string[]).filter(Boolean)
  const images = [...existentes, ...(await enviarImagens(formData.getAll("imageFiles") as File[]))]
  const { error } = await salvar(admin.supabase, id, { ...lido.dados, images })
  if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }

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
