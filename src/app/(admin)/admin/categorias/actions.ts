"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { CATEGORIA_COM_PRODUTOS, PADRAO_EM_OUTRA_TELA, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { PRODUTO_ALTERADO_EM_OUTRA_TELA, versaoLida } from "@/server/catalogo/produto-atual"
import { podeTerGravado } from "@/lib/supabase/erros"
import { ehUuid } from "@/lib/montagem/configuracao"

const INCERTO = "Não deu para confirmar a gravação. Recarregue a página para ver a situação atual antes de tentar de novo."
const PADRAO_MUDOU_ANTES_DE_EXCLUIR =
  "O padrão de personalização desta categoria mudou em outra tela (ou aba) depois que você abriu esta. Recarregue a página e confira antes de excluir. Nada foi alterado."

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

/**
 * Onda 4: `versaoDoPadrao` é a versão do padrão de personalização que a confirmação
 * mostrou (null: a tela não mostrou padrão). A exclusão da categoria e do padrão é
 * atômica (excluir_categoria): se outra tela criou, mudou ou removeu o padrão
 * depois, nada sai (EA009), e a mensagem pede para recarregar.
 */
export async function deleteCategory(id: string, versaoDoPadrao: number | null = null) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!ehUuid(id) || (versaoDoPadrao !== null && versaoLida(versaoDoPadrao) === null)) {
    return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }
  }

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

  let resposta
  try {
    resposta = await supabase.rpc("excluir_categoria", { p_categoria: id, p_versao_padrao: versaoDoPadrao as number })
  } catch {
    return { success: false, error: INCERTO }
  }
  const { error } = resposta
  if (error) {
    if (podeTerGravado(error)) return { success: false, error: INCERTO }
    if (error.code === "EA009") return { success: false, error: PADRAO_MUDOU_ANTES_DE_EXCLUIR }
    return { success: false, error: mensagemDoCatalogo(error, "excluir_categoria") }
  }

  revalidatePath("/")
  revalidatePath("/admin/categorias")
  return { success: true }
}

// ---------------------------------------------------------------------------
// Onda 4: o padrão de personalização da categoria
// ---------------------------------------------------------------------------


function revalidarPadrao() {
  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/categorias")
  revalidatePath("/admin/produtos")
  revalidatePath("/admin/opcoes")
}

/**
 * Cria o padrão da categoria do produto com os campos dele (os mesmos ids) e as
 * opções da personalização dele. `seguir` é a escolha explícita da tela: o produto
 * passa a seguir o padrão (a personalização dele não muda agora) ou continua
 * independente. Outra tela mudou o produto ou já criou o padrão: EA009.
 */
export async function criarPadraoDoProduto(produtoId: string, versao: unknown, seguir: unknown) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const v = versaoLida(versao)
  if (!ehUuid(produtoId) || v === null || typeof seguir !== "boolean") {
    return { success: false, error: "Escolha o produto e se ele passa a seguir o padrão. Nada foi alterado." }
  }
  let resposta
  try {
    resposta = await admin.supabase.rpc("criar_padrao_do_produto", { p_produto: produtoId, p_versao_produto: v, p_seguir: seguir })
  } catch {
    return { success: false, error: INCERTO }
  }
  const { error } = resposta
  if (error) {
    if (podeTerGravado(error)) return { success: false, error: INCERTO }
    if (error.code === "EA009") return { success: false, error: error.hint === "padrao_alterado" ? PADRAO_EM_OUTRA_TELA : PRODUTO_ALTERADO_EM_OUTRA_TELA }
    return { success: false, error: mensagemDoCatalogo(error, "salvar_padrao") }
  }
  revalidarPadrao()
  return { success: true }
}

/**
 * Remove o padrão: os produtos que o seguiam ficam independentes, com a
 * personalização e as opções que têm (a loja não muda). Com a versão que a tela
 * mostrou (EA009 se outra tela mudou ou removeu o padrão).
 */
export async function removerPadrao(categoriaId: string, versao: unknown) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const v = versaoLida(versao)
  if (!ehUuid(categoriaId) || v === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }
  let resposta
  try {
    resposta = await admin.supabase.rpc("remover_padrao", { p_categoria: categoriaId, p_versao_padrao: v })
  } catch {
    return { success: false, error: INCERTO }
  }
  const { data, error } = resposta
  if (error) {
    if (podeTerGravado(error)) return { success: false, error: INCERTO }
    if (error.code === "EA009") return { success: false, error: PADRAO_EM_OUTRA_TELA }
    return { success: false, error: mensagemDoCatalogo(error, "salvar_padrao") }
  }
  revalidarPadrao()
  return { success: true, liberados: typeof data === "number" ? data : 0 }
}
