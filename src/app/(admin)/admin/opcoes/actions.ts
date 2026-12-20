"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { lerPreco } from "@/lib/catalogo/preco"
import { ehUuid } from "@/lib/montagem/configuracao"
import { diferenca } from "@/lib/montagem/editor"

/**
 * Tipos que o painel cadastra. "packaging" fica de fora enquanto a embalagem estiver
 * fora da loja (COE-34). "material" (bloco F, F3): o que dá o estoque das opções de
 * uma lista própria na personalização.
 */
const TIPOS = new Set(["color", "glitter", "tassel_color", "extra", "material", "shipping"])
/** Tipos com amostra de cor (options.cor_hex). */
const TIPOS_COM_COR = new Set(["color", "tassel_color"])

/**
 * Cor da amostra: "#RRGGBB" (maiúsculas, como o banco exige). Obrigatória nas cores
 * e cores do tassel desde o F4a (o banco também exige: options_cor_obrigatoria);
 * a loja não tira mais a cor do nome (fim do COLOR_MAP).
 */
function lerCor(v: FormDataEntryValue | null): { ok: true; valor: string } | { ok: false } {
  const t = typeof v === "string" ? v.trim() : ""
  return /^#[0-9a-fA-F]{6}$/.test(t) ? { ok: true, valor: t.toUpperCase() } : { ok: false }
}
const COR_INVALIDA = "Escolha a cor da amostra (no seletor ou no formato #RRGGBB). Nada foi alterado."
const NOME_INVALIDO = "Dê um nome à opção (até 60 caracteres, numa linha). Nada foi alterado."
const nomeValido = (n: string) => n.length >= 1 && [...n].length <= 60 && !/[\u0000-\u001f\u007f-\u009f]/.test(n)

export async function createOption(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = String(formData.get("name") ?? "").trim()
  const type = formData.get("type") as string
  const isTangible = formData.get("isTangible") === "on"

  if (!name || !type) {
    return { success: false, error: "Nome e Tipo são obrigatórios." }
  }
  if (!nomeValido(name)) return { success: false, error: NOME_INVALIDO }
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
  const cor = TIPOS_COM_COR.has(type) ? lerCor(formData.get("corHex")) : { ok: true as const, valor: null }
  if (!cor.ok) return { success: false, error: COR_INVALIDA }

  const { supabase } = admin
  
  // 1. Criar a opção
  const { data: option, error: optionError } = await supabase
    .from("options")
    .insert({
      name,
      type,
      price,
      is_tangible: isTangible,
      is_active: true,
      cor_hex: cor.valor,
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

/**
 * Os produtos de uma opção. F3 (migration 20261223000000): vai só a diferença em
 * relação ao que a tela leu (`antes`), e o banco a aplica sobre os vínculos de
 * agora: uma tela aberta há tempo não desfaz o que outra gravou depois.
 */
export async function updateOptionProducts(optionId: string, antes: string[], depois: string[]) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 1000 && v.every(ehUuid)
  if (!ids(antes) || !ids(depois)) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }

  const { supabase } = admin

  // COE-34: os vínculos das embalagens ficam como estão (fora da loja, preservados).
  // Sem conferir o tipo, nada é alterado (a falha nunca vira "não é embalagem").
  const { data: opcao, error: opcaoError } = await supabase.from("options").select("type").eq("id", optionId).maybeSingle()
  if (opcaoError) return { success: false, error: "Não foi possível conferir a opção agora. Nada foi alterado; tente de novo em instantes." }
  if (!opcao) return { success: false, error: "Opção não encontrada (pode ter sido excluída). Nada foi alterado." }
  if (opcao.type === "packaging") {
    return { success: false, error: "A embalagem está fora da loja (OPS-9): os vínculos ficam guardados como estão. Nada foi alterado." }
  }

  // Bloco F: numa transação só, como diferença aplicada no banco.
  const { adicionar, remover } = diferenca(antes, depois)
  if (adicionar.length === 0 && remover.length === 0) return { success: true }
  const { error } = await supabase.rpc("alterar_vinculos_da_opcao", { p_opcao: optionId, p_adicionar: adicionar, p_remover: remover })
  if (error) return { success: false, error: mensagemDoCatalogo(error, "vincular_opcoes") }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/opcoes")
  return { success: true }
}

/**
 * Bloco F, F3 (A6): edita nome, preço e cor da amostra de uma opção. Tipo e "físico"
 * não mudam depois de criada (o banco recusa: EA011). A loja e o preço das peças
 * passam a usar os valores novos; os pedidos guardam o que foi contratado.
 */
export async function updateOption(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const name = String(formData.get("name") ?? "").trim()
  if (!nomeValido(name)) return { success: false, error: NOME_INVALIDO }
  const preco = lerPreco(formData.get("price"), { permiteZero: true, vazioVale: 0 })
  if (!preco.ok) return { success: false, error: preco.erro }

  const { supabase } = admin
  const { data: opcao, error: erroLeitura } = await supabase.from("options").select("type").eq("id", id).maybeSingle()
  if (erroLeitura) return { success: false, error: "Não foi possível ler a opção agora. Nada foi alterado; tente de novo em instantes." }
  if (!opcao) return { success: false, error: "Opção não encontrada (pode ter sido excluída). Nada foi alterado." }
  const cor = TIPOS_COM_COR.has(opcao.type) ? lerCor(formData.get("corHex")) : { ok: true as const, valor: null }
  if (!cor.ok) return { success: false, error: COR_INVALIDA }

  const { error } = await supabase
    .from("options")
    .update({ name, price: preco.valor, ...(TIPOS_COM_COR.has(opcao.type) ? { cor_hex: cor.valor } : {}) })
    .eq("id", id)
  if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_opcao") }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/opcoes")
  revalidatePath("/admin/produtos")
  return { success: true }
}
