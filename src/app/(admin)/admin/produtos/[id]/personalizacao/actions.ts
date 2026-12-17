"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { problemasDaConfiguracao, TIPOS_BIBLIOTECA, ehUuid, type Configuracao } from "@/lib/montagem/configuracao"
import { explicarProblemas, mesclarVinculos, opcoesEmCondicoes, paraGravar, type Apontamento } from "@/lib/montagem/editor"
import type { Json } from "@/types/database"
import { lerProdutoAtual, PRODUTO_ALTERADO_EM_OUTRA_TELA, versaoLida } from "@/server/catalogo/produto-atual"

export type EnvioDaPersonalizacao = {
  produtoId: string
  /** A versão da configuração que o editor leu. */
  versaoCarregada: number
  configuracao: Configuracao
  /** Vínculos da biblioteca como o editor os leu e como estão no rascunho. */
  vinculosAntes: string[]
  vinculosDepois: string[]
}

export type ResultadoDaGravacao =
  | { ok: true; versao: number }
  | { ok: false; erro: string; conflito?: boolean; problemas?: Apontamento[] }

const listaDeIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 1000 && v.every(ehUuid)

/**
 * Grava a personalização de um produto e os vínculos das opções da biblioteca,
 * numa transação (salvar_produto), só se ninguém gravou o produto depois que o
 * editor o abriu (EA009). Os demais dados do produto vão como estão no banco.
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

  const atual = await lerProdutoAtual(supabase, envio.produtoId)
  if (!atual.ok) return { ok: false, erro: atual.erro }
  if (atual.produto.personalizacao?.versao !== versao) return { ok: false, erro: PRODUTO_ALTERADO_EM_OUTRA_TELA, conflito: true }

  // A mesma validação do banco, com as mensagens no campo (o banco confere de novo).
  const { data: opcoes, error: erroOpcoes } = await supabase.from("options").select("id, type, name")
  if (erroOpcoes || !opcoes) return { ok: false, erro: "Não foi possível conferir as opções agora. Nada foi alterado; tente de novo em instantes." }
  const tipos = new Map(opcoes.map((o) => [o.id, o.type as string]))
  const config = paraGravar(envio.configuracao, versao + 1)
  const codigos = problemasDaConfiguracao(config, tipos)
  if (codigos.length > 0) {
    return { ok: false, erro: "Corrija os pontos indicados antes de salvar. Nada foi alterado.", problemas: explicarProblemas(codigos, config) }
  }

  // Vínculos: só os tipos da biblioteca, como diferença sobre os atuais.
  const daBiblioteca = (id: string) => (TIPOS_BIBLIOTECA as readonly string[]).includes(tipos.get(id) ?? "")
  const vinculos = mesclarVinculos(
    atual.produto.vinculos.filter((v) => daBiblioteca(v.id)).map((v) => v.id),
    envio.vinculosAntes.filter(daBiblioteca),
    envio.vinculosDepois.filter(daBiblioteca)
  )
  const faltam = [...opcoesEmCondicoes(config).keys()].filter((id) => !vinculos.includes(id))
  if (faltam.length > 0) {
    const nomes = faltam.map((id) => `"${opcoes.find((o) => o.id === id)?.name ?? "?"}"`).join(", ")
    return { ok: false, erro: `Uma condição cita ${nomes}, que este produto não oferece mais (foi desmarcada em outra tela). Recarregue a página. Nada foi alterado.` }
  }

  const p = atual.produto
  const { error } = await supabase.rpc("salvar_produto", {
    p_produto: envio.produtoId,
    p_dados: {
      name: p.name,
      base_price: p.base_price,
      production_days_min: p.production_days_min,
      production_days_max: p.production_days_max,
      category_id: p.category_id,
      images: p.images,
      vinculos,
      personalizacao: config as unknown as Json,
    },
    p_tipos_editados: [...TIPOS_BIBLIOTECA],
    p_versao_esperada: versao,
  })
  if (error) {
    if (error.code === "EA009") return { ok: false, erro: PRODUTO_ALTERADO_EM_OUTRA_TELA, conflito: true }
    return { ok: false, erro: mensagemDoCatalogo(error, "salvar_produto") }
  }

  revalidatePath("/")
  revalidatePath("/pedido/novo")
  revalidatePath("/admin/produtos")
  revalidatePath(`/admin/produtos/${envio.produtoId}/personalizacao`)
  return { ok: true, versao: versao + 1 }
}
