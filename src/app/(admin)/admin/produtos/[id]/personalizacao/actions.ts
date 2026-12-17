"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { problemasDaConfiguracao, TIPOS_BIBLIOTECA, ehUuid, type Configuracao } from "@/lib/montagem/configuracao"
import { diferenca, explicarProblemas, paraGravar, type Apontamento } from "@/lib/montagem/editor"
import type { Json } from "@/types/database"
import { PRODUTO_ALTERADO_EM_OUTRA_TELA, versaoLida } from "@/server/catalogo/produto-atual"

export type EnvioDaPersonalizacao = {
  produtoId: string
  /** A versão da configuração que o editor leu. */
  versaoCarregada: number
  configuracao: Configuracao
  /** Vínculos como o editor os leu e como estão no rascunho (vai só a diferença). */
  vinculosAntes: string[]
  vinculosDepois: string[]
}

export type ResultadoDaGravacao =
  /** Gravado; `gravado` é o produto como ficou no banco (null: a releitura falhou, recarregue). */
  | { ok: true; versao: number; gravado: { configuracao: Configuracao; vinculos: string[] } | null }
  | { ok: false; erro: string; conflito?: boolean; problemas?: Apontamento[] }

const listaDeIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 1000 && v.every(ehUuid)

const CONDICAO_SEM_VINCULO =
  "Uma condição cita uma opção que este produto não oferece mais (foi desmarcada em outra tela). Recarregue a página. Nada foi alterado."

/**
 * Grava a personalização de um produto e a diferença dos vínculos das opções da
 * biblioteca, numa transação (salvar_produto), só se ninguém gravou o produto
 * depois que o editor o abriu (EA009). Os demais dados do produto não vão: o
 * banco os mantém. A diferença é aplicada no banco sobre os vínculos de agora.
 */
export async function salvarPersonalizacao(envio: EnvioDaPersonalizacao): Promise<ResultadoDaGravacao> {
  const admin = await requireAdmin()
  if (!admin) return { ok: false, erro: NAO_AUTORIZADO.error }
  const versao = versaoLida(envio?.versaoCarregada)
  const configuracao = envio?.configuracao as unknown
  if (
    !envio || !ehUuid(envio.produtoId) || versao === null || !listaDeIds(envio.vinculosAntes) || !listaDeIds(envio.vinculosDepois) ||
    typeof configuracao !== "object" || configuracao === null || !Array.isArray((configuracao as { campos?: unknown }).campos)
  ) {
    return { ok: false, erro: "Os dados enviados estão incompletos. Recarregue a página e tente de novo. Nada foi alterado." }
  }
  const { supabase } = admin

  // A mesma validação do banco, com as mensagens no campo (o banco confere de novo).
  const { data: opcoes, error: erroOpcoes } = await supabase.from("options").select("id, type")
  if (erroOpcoes || !opcoes) return { ok: false, erro: "Não foi possível conferir as opções agora. Nada foi alterado; tente de novo em instantes." }
  const tipos = new Map(opcoes.map((o) => [o.id, o.type as string]))
  const config = paraGravar(envio.configuracao, versao + 1)
  const codigos = problemasDaConfiguracao(config, tipos)
  if (codigos.length > 0) {
    return { ok: false, erro: "Corrija os pontos indicados antes de salvar. Nada foi alterado.", problemas: explicarProblemas(codigos, config) }
  }

  // Só os tipos da biblioteca; só a diferença (o banco a aplica sobre os vínculos de agora).
  const daBiblioteca = (id: string) => (TIPOS_BIBLIOTECA as readonly string[]).includes(tipos.get(id) ?? "")
  const { adicionar, remover } = diferenca(envio.vinculosAntes.filter(daBiblioteca), envio.vinculosDepois.filter(daBiblioteca))

  const { error } = await supabase.rpc("salvar_produto", {
    p_produto: envio.produtoId,
    p_dados: { personalizacao: config as unknown as Json, vinculos_adicionar: adicionar, vinculos_remover: remover },
    p_tipos_editados: [...TIPOS_BIBLIOTECA],
    p_versao_esperada: versao,
  })
  if (error) {
    if (error.code === "EA009") return { ok: false, erro: PRODUTO_ALTERADO_EM_OUTRA_TELA, conflito: true }
    if (error.code === "23503" && /personalizacao_referencias/.test(`${error.message} ${error.details ?? ""}`)) {
      console.error("salvarPersonalizacao: 23503")
      return { ok: false, erro: CONDICAO_SEM_VINCULO, conflito: true }
    }
    return { ok: false, erro: mensagemDoCatalogo(error, "salvar_produto") }
  }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/produtos")

  // O produto como ficou: o editor passa a partir dele (com o que outras telas gravaram).
  const { data: lido } = await supabase.from("products").select("personalizacao, product_options(option_id)").eq("id", envio.produtoId).maybeSingle()
  const gravado = lido
    ? {
        configuracao: lido.personalizacao as unknown as Configuracao,
        vinculos: ((lido.product_options ?? []) as { option_id: string }[]).map((v) => v.option_id),
      }
    : null
  return { ok: true, versao: versao + 1, gravado }
}
