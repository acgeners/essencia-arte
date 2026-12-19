"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDosErros, validarProduto, type CampoDoProduto, type DadosDoProdutoValidos } from "@/lib/catalogo/produto"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { createAdminClient } from "@/lib/supabase/admin"
import type { Json } from "@/types/database"
import { configuracaoVazia } from "@/lib/montagem/editor"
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
 * O formulário do produto não edita vínculo nenhum (onda 1b, item 4).
 *   - Cores, glitters, cores do tassel, adicionais e materiais se marcam na
 *     Personalização (F3).
 *   - A entrega por produto não tem efeito na loja (COE-13): a seção virou uma nota,
 *     e os vínculos de entrega já gravados ficam como estão.
 * Sem tipos editados e sem diferença, salvar_produto não cria nem apaga vínculo.
 */
const TIPOS_DO_FORMULARIO: string[] = []

type DadosDoProduto = DadosDoProdutoValidos & {
  images: string[]
  /** Só no produto novo (D3: vazia). Na edição, o banco mantém a atual e sobe a versão. */
  personalizacao?: Json
}

/** Os campos obrigatórios, validados como na tela (src/lib/catalogo/produto.ts). */
function lerFormulario(formData: FormData):
  | { ok: true; dados: DadosDoProdutoValidos }
  | { ok: false; erro: string; erros: Partial<Record<CampoDoProduto, string>> } {
  const lido = validarProduto({
    nome: formData.get("name"),
    preco: formData.get("basePrice"),
    prazoMinimo: formData.get("productionDaysMin"),
    prazoMaximo: formData.get("productionDaysMax"),
    categoria: formData.get("categoryId"),
  })
  return lido.ok ? lido : { ok: false, erro: mensagemDosErros(lido.erros), erros: lido.erros }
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
 * F3 (migration 20261223000000): na edição, a versão que a tela leu vai junto
 * (EA009 se outra tela gravou depois) e o banco sobe a versão da configuração
 * (src/server/catalogo/produto-atual.ts). Desde a onda 1b, o formulário não manda
 * vínculo nenhum.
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
  if (!lido.ok) return { success: false, error: lido.erro, erros: lido.erros }

  const images = await enviarImagens(formData.getAll("imageFiles") as File[])
  // D3: produto novo começa sem personalização (o editor oferece copiar de outro).
  const { data, error } = await salvar(admin.supabase, null, {
    ...lido.dados, images, personalizacao: configuracaoVazia() as unknown as Json,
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
  if (!lido.ok) return { success: false, error: lido.erro, erros: lido.erros }

  const versao = versaoLida(formData.get("versaoPersonalizacao"))
  if (versao === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }

  const existentes = (formData.getAll("existingImageUrls") as string[]).filter(Boolean)
  const images = [...existentes, ...(await enviarImagens(formData.getAll("imageFiles") as File[]))]
  const { error } = await salvar(admin.supabase, id, { ...lido.dados, images }, versao)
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
