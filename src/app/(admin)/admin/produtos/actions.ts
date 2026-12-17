"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { lerPreco } from "@/lib/catalogo/preco"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { createAdminClient } from "@/lib/supabase/admin"
import type { Json } from "@/types/database"
import { configuracaoVazia, diferenca } from "@/lib/montagem/editor"
import { PRODUTO_ALTERADO_EM_OUTRA_TELA, versaoLida } from "@/server/catalogo/produto-atual"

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
 * Tipos de opção que o formulário de produto mostra e edita: só as formas de envio.
 * Desde o F3, cores, glitters, cores do tassel, adicionais e materiais se marcam na
 * Personalização do produto, cada tipo num lugar só. Os vínculos dos demais tipos
 * (inclusive embalagens, fora da loja: COE-34, OPS-9) o banco preserva (salvar_produto).
 */
const TIPOS_DO_FORMULARIO = ["shipping"]

type DadosDoProduto = {
  name: string
  base_price: number
  production_days_min: number
  production_days_max: number
  category_id: string
  images: string[]
  /** Diferença dos vínculos de envio (o banco a aplica sobre os de agora). */
  vinculos_adicionar: string[]
  vinculos_remover: string[]
  /** Só no produto novo (D3: vazia). Na edição, o banco mantém a atual e sobe a versão. */
  personalizacao?: Json
}

/** Campos do formulário, validados como antes (COE-36: preço lido do mesmo jeito que na tela). */
type DoFormulario = Omit<DadosDoProduto, "images" | "personalizacao" | "vinculos_adicionar" | "vinculos_remover"> & { vinculos: string[] }

function lerFormulario(formData: FormData): { ok: true; dados: DoFormulario } | { ok: false; erro: string } {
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
 *
 * F3 (migration 20261223000000): os vínculos vão como diferença, aplicada no
 * banco; na edição, a versão que a tela leu vai junto (EA009 se outra tela gravou
 * depois) e o banco sobe a versão da configuração (src/server/catalogo/produto-atual.ts).
 */
async function salvar(
  supabase: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"],
  id: string | null,
  dados: DadosDoProduto,
  versaoEsperada?: number
) {
  return supabase.rpc("salvar_produto", {
    p_produto: id as string,
    p_dados: dados,
    p_tipos_editados: TIPOS_DO_FORMULARIO,
    ...(versaoEsperada !== undefined ? { p_versao_esperada: versaoEsperada } : {}),
  })
}

export async function createProduct(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro }

  const images = await enviarImagens(formData.getAll("imageFiles") as File[])
  const { vinculos, ...dados } = lido.dados
  // D3: produto novo começa sem personalização (o editor oferece copiar de outro).
  const { data, error } = await salvar(admin.supabase, null, {
    ...dados, images, personalizacao: configuracaoVazia() as unknown as Json, vinculos_adicionar: vinculos, vinculos_remover: [],
  })
  if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true, id: typeof data === "string" ? data : null }
}

export async function updateProduct(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro }

  const versao = versaoLida(formData.get("versaoPersonalizacao"))
  if (versao === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }

  // Vínculos de envio como diferença: o banco a aplica sobre os de agora.
  const { vinculos, ...dados } = lido.dados
  const { adicionar, remover } = diferenca((formData.getAll("vinculosAntes") as string[]).filter(Boolean), vinculos)
  const existentes = (formData.getAll("existingImageUrls") as string[]).filter(Boolean)
  const images = [...existentes, ...(await enviarImagens(formData.getAll("imageFiles") as File[]))]
  const { error } = await salvar(admin.supabase, id, { ...dados, images, vinculos_adicionar: adicionar, vinculos_remover: remover }, versao)
  if (error) {
    if (error.code === "EA009") return { success: false, error: PRODUTO_ALTERADO_EM_OUTRA_TELA }
    return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }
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
