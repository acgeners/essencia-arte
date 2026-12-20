"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { OPCAO_EM_USO, PADRAO_EM_OUTRA_TELA, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { podeTerGravado } from "@/lib/supabase/erros"
import { problemasDaConfiguracao, TIPOS_BIBLIOTECA, ehUuid, type Configuracao } from "@/lib/montagem/configuracao"
import { diferenca, explicarProblemas, paraGravar } from "@/lib/montagem/editor"
import type { Json } from "@/types/database"
import { versaoLida } from "@/server/catalogo/produto-atual"
import { lerPadrao } from "@/server/queries/admin/padroes"
import type { ResultadoDaGravacao } from "@/app/(admin)/admin/produtos/[id]/personalizacao/actions"

export type EnvioDoPadrao = {
  categoriaId: string
  /** A versão do padrão que o editor leu; null: a categoria ainda não tinha padrão (cria). */
  versaoCarregada: number | null
  configuracao: Configuracao
  vinculosAntes: string[]
  vinculosDepois: string[]
}

const listaDeIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 1000 && v.every(ehUuid)
const INCERTO = "Não deu para confirmar a gravação. Recarregue a página para conferir o padrão antes de tentar de novo."
const CONDICAO_FORA_DO_PADRAO =
  "Uma condição cita uma opção que o padrão não oferece (desmarcada aqui ou em outra tela). Marque a opção ou ajuste a condição. Nada foi alterado."
const SEGUIDOR_INVALIDO =
  "Um produto que segue o padrão ficaria com a personalização inválida (por exemplo, um item repetido). Nada foi alterado. Recarregue a página; se continuar, torne esse produto independente antes."

/**
 * Grava o padrão de uma categoria (ou cria, se ela não tinha) e a diferença dos
 * vínculos das opções da biblioteca, e propaga para os produtos que o seguem
 * (rascunhos e arquivados também), numa transação só (salvar_padrao). Só se
 * ninguém gravou ou removeu o padrão depois que o editor o abriu (EA009).
 */
export async function salvarPadrao(envio: EnvioDoPadrao): Promise<ResultadoDaGravacao & { alterados?: number }> {
  const admin = await requireAdmin()
  if (!admin) return { ok: false, erro: NAO_AUTORIZADO.error }
  const versao = envio?.versaoCarregada === null ? null : versaoLida(envio?.versaoCarregada)
  const configuracao = envio?.configuracao as unknown
  if (
    !envio || !ehUuid(envio.categoriaId) || (envio.versaoCarregada !== null && versao === null) ||
    !listaDeIds(envio.vinculosAntes) || !listaDeIds(envio.vinculosDepois) ||
    typeof configuracao !== "object" || configuracao === null || !Array.isArray((configuracao as { campos?: unknown }).campos)
  ) {
    return { ok: false, erro: "Os dados enviados estão incompletos. Recarregue a página e tente de novo. Nada foi alterado." }
  }
  const { supabase } = admin

  const { data: opcoes, error: erroOpcoes } = await supabase.from("options").select("id, type")
  if (erroOpcoes || !opcoes) return { ok: false, erro: "Não foi possível conferir as opções agora. Nada foi alterado; tente de novo em instantes." }
  const tipos = new Map(opcoes.map((o) => [o.id, o.type as string]))
  const config = paraGravar(envio.configuracao, (versao ?? 0) + 1)
  const codigos = problemasDaConfiguracao(config, tipos)
  if (codigos.length > 0) {
    return { ok: false, erro: "Corrija os pontos indicados antes de salvar. Nada foi alterado.", problemas: explicarProblemas(codigos, config) }
  }
  const daBiblioteca = (id: string) => (TIPOS_BIBLIOTECA as readonly string[]).includes(tipos.get(id) ?? "")
  const { adicionar, remover } = diferenca(envio.vinculosAntes.filter(daBiblioteca), envio.vinculosDepois.filter(daBiblioteca))

  let resposta
  try {
    resposta = await supabase.rpc("salvar_padrao", {
      p_categoria: envio.categoriaId,
      p_personalizacao: config as unknown as Json,
      p_vinculos_adicionar: adicionar,
      p_vinculos_remover: remover,
      p_versao_esperada: versao as number,
    })
  } catch {
    return { ok: false, erro: INCERTO, conflito: true }
  }
  const { data, error } = resposta
  if (error) {
    if (podeTerGravado(error)) return { ok: false, erro: INCERTO, conflito: true }
    if (error.code === "EA009") return { ok: false, erro: PADRAO_EM_OUTRA_TELA, conflito: true }
    const texto = `${error.message} ${error.details ?? ""}`
    if (error.code === "23503" && /padrao_referencias_vinculo/.test(texto)) return { ok: false, erro: CONDICAO_FORA_DO_PADRAO, conflito: true }
    if (error.code === "23503" && /personalizacao_referencias|padrao_referencias/.test(texto)) return { ok: false, erro: OPCAO_EM_USO, conflito: true }
    if (error.code === "23514" && error.hint === "personalizacao_invalida") return { ok: false, erro: SEGUIDOR_INVALIDO }
    return { ok: false, erro: mensagemDoCatalogo(error, "salvar_padrao") }
  }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/produtos")
  revalidatePath("/admin/categorias")
  revalidatePath("/admin/opcoes")

  const resultado = data as { versao?: number; alterados?: number } | null
  const lido = await lerPadrao(supabase, envio.categoriaId).catch(() => null)
  return {
    ok: true,
    versao: resultado?.versao ?? config.versao,
    alterados: resultado?.alterados ?? 0,
    gravado: lido ? { configuracao: lido.config, vinculos: lido.vinculos } : null,
  }
}
