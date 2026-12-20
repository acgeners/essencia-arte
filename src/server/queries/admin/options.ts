import { createClient } from "@/lib/supabase/server"
import { montarUsos, type UsosDasOpcoes } from "@/lib/catalogo/usos"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"
import { inventario } from "./personalizacao"

export async function getAdminOptions() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("options")
    .select("*, product_options(product_id), inventory(quantity)")
    .order("type")
    .order("name")

  if (error) throw error
  return data
}

export async function getBasicProducts() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("products")
    .select("id, name")
    .order("name")

  if (error) throw error
  return data
}

/**
 * Onde cada opção é usada (bloco F, F3; dados estruturados desde a onda 1b): pelos
 * vínculos e pelo índice de referências do banco, com a categoria de cada produto
 * e o que muda na loja se a opção for desativada (src/lib/catalogo/usos.ts).
 */
export async function getUsosDasOpcoes(): Promise<UsosDasOpcoes> {
  const supabase = await createClient()
  const [refs, produtos, vinculos, opcoes] = await Promise.all([
    supabase.from("personalizacao_referencias").select("produto, opcao, uso, campo"),
    supabase.from("products").select("id, name, personalizacao, situacao, categories!products_category_id_fkey(name)"),
    supabase.from("product_options").select("product_id, option_id"),
    supabase.from("options").select("id, name, type, price, is_tangible, is_active, cor_hex, inventory(quantity)"),
  ])
  for (const r of [refs, produtos, vinculos, opcoes]) if (r.error) throw r.error

  return montarUsos({
    refs: (refs.data ?? []).map((r) => ({ produto: r.produto as string, opcao: r.opcao as string, uso: r.uso as string, campo: r.campo as string })),
    produtos: (produtos.data ?? []).map((p) => {
      const cat = p.categories as { name: string } | { name: string }[] | null
      return { id: p.id, name: p.name, personalizacao: p.personalizacao, situacao: p.situacao, categoria: (Array.isArray(cat) ? cat[0]?.name : cat?.name) ?? null }
    }),
    vinculos: (vinculos.data ?? []).map((v) => ({ product_id: v.product_id as string, option_id: v.option_id as string })),
    opcoes: (opcoes.data ?? []).map((o) => ({ ...o, inventory: inventario(o.inventory) })) as OpcaoDoPainel[],
  })
}
