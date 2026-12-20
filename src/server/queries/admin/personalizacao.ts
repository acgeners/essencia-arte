import { createClient } from "@/lib/supabase/server"
import type { Configuracao } from "@/lib/montagem/configuracao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"

export type ProdutoParaCopia = { id: string; name: string; personalizacao: Configuracao; vinculos: string[] }

/**
 * Onda 4: o padrão da categoria do produto e se ele o segue. Seguindo, a
 * personalização e os vínculos dela só mudam pelo padrão (o editor fica só para
 * leitura); sem seguir, o editor oferece adotar o padrão, com a prévia.
 */
export type Heranca = {
  categoria: { id: string; name: string } | null
  padrao: { config: Configuracao; vinculos: string[] } | null
  segue: boolean
}

export type DadosDoEditor = {
  /** Onda 3: a situação, para o aviso de rascunho ou arquivado no editor. */
  produto: { id: string; name: string; base_price: number; personalizacao: Configuracao; situacao: string }
  vinculos: string[]
  opcoes: OpcaoDoPainel[]
  outros: ProdutoParaCopia[]
  heranca: Heranca
}

export const inventario = (i: unknown): { quantity: number | null } | null =>
  (Array.isArray(i) ? (i[0] ?? null) : (i ?? null)) as { quantity: number | null } | null

/** Tudo o que o editor da personalização de um produto precisa (bloco F, F3). null: produto não existe. */
export async function getDadosDoEditor(produtoId: string): Promise<DadosDoEditor | null> {
  const supabase = await createClient()
  const [produtos, opcoes, vinculos] = await Promise.all([
    supabase.from("products").select("id, name, base_price, personalizacao, situacao, category_id, categories!products_category_id_fkey(id, name)").order("name"),
    supabase.from("options").select("id, name, type, price, is_tangible, is_active, cor_hex, inventory(quantity)").order("type").order("name"),
    supabase.from("product_options").select("product_id, option_id"),
  ])
  if (produtos.error) throw produtos.error
  if (opcoes.error) throw opcoes.error
  if (vinculos.error) throw vinculos.error

  const produto = produtos.data.find((p) => p.id === produtoId)
  if (!produto) return null
  const vinculosDe = (id: string) => vinculos.data.filter((v) => v.product_id === id).map((v) => v.option_id as string)

  // Onda 4: o padrão da categoria (as tabelas são só da administração).
  const cat = produto.categories as { id: string; name: string } | { id: string; name: string }[] | null
  const categoria = (Array.isArray(cat) ? cat[0] : cat) ?? null
  let heranca: Heranca = { categoria, padrao: null, segue: false }
  if (produto.category_id) {
    const [padrao, opcoesDoPadrao, seguidor] = await Promise.all([
      supabase.from("padroes_personalizacao").select("personalizacao").eq("categoria", produto.category_id).maybeSingle(),
      supabase.from("padrao_opcoes").select("opcao").eq("categoria", produto.category_id),
      supabase.from("padrao_seguidores").select("produto").eq("produto", produto.id).maybeSingle(),
    ])
    for (const r of [padrao, opcoesDoPadrao, seguidor]) if (r.error) throw r.error
    heranca = {
      categoria,
      padrao: padrao.data ? { config: padrao.data.personalizacao as unknown as Configuracao, vinculos: (opcoesDoPadrao.data ?? []).map((v) => v.opcao) } : null,
      segue: !!seguidor.data,
    }
  }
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
    heranca,
  }
}
