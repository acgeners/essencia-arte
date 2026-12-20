import { createClient } from "@/lib/supabase/server"
import type { Configuracao } from "@/lib/montagem/configuracao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"

export type ProdutoParaCopia = { id: string; name: string; personalizacao: Configuracao; vinculos: string[] }

export type DadosDoEditor = {
  /** Onda 3: a situação, para o aviso de rascunho ou arquivado no editor. */
  produto: { id: string; name: string; base_price: number; personalizacao: Configuracao; situacao: string }
  vinculos: string[]
  opcoes: OpcaoDoPainel[]
  outros: ProdutoParaCopia[]
}

export const inventario = (i: unknown): { quantity: number | null } | null =>
  (Array.isArray(i) ? (i[0] ?? null) : (i ?? null)) as { quantity: number | null } | null

/** Tudo o que o editor da personalização de um produto precisa (bloco F, F3). null: produto não existe. */
export async function getDadosDoEditor(produtoId: string): Promise<DadosDoEditor | null> {
  const supabase = await createClient()
  const [produtos, opcoes, vinculos] = await Promise.all([
    supabase.from("products").select("id, name, base_price, personalizacao, situacao").order("name"),
    supabase.from("options").select("id, name, type, price, is_tangible, is_active, cor_hex, inventory(quantity)").order("type").order("name"),
    supabase.from("product_options").select("product_id, option_id"),
  ])
  if (produtos.error) throw produtos.error
  if (opcoes.error) throw opcoes.error
  if (vinculos.error) throw vinculos.error

  const produto = produtos.data.find((p) => p.id === produtoId)
  if (!produto) return null
  const vinculosDe = (id: string) => vinculos.data.filter((v) => v.product_id === id).map((v) => v.option_id as string)
  return {
    produto: {
      id: produto.id, name: produto.name, base_price: Number(produto.base_price),
      personalizacao: produto.personalizacao as unknown as Configuracao, situacao: produto.situacao,
    },
    vinculos: vinculosDe(produto.id),
    opcoes: opcoes.data.map((o) => ({ ...o, inventory: inventario(o.inventory) })) as OpcaoDoPainel[],
    outros: produtos.data
      .filter((p) => p.id !== produtoId)
      .map((p) => ({ id: p.id, name: p.name, personalizacao: p.personalizacao as unknown as Configuracao, vinculos: vinculosDe(p.id) })),
  }
}
