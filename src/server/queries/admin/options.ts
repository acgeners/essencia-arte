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
  const [{ data, error }, seguidores, categorias] = await Promise.all([
    supabase.from("products").select("id, name").order("name"),
    // Onda 4: quem segue o padrão (o vínculo da personalização dele muda só pelo padrão).
    supabase.from("padrao_seguidores").select("produto, categoria"),
    supabase.from("categories").select("id, name"),
  ])
  if (error) throw error
  if (seguidores.error) throw seguidores.error
  if (categorias.error) throw categorias.error
  const nomeDa = new Map(categorias.data.map((c) => [c.id, c.name]))
  const segue = new Map(seguidores.data.map((s) => [s.produto, { categoria: s.categoria, nome: nomeDa.get(s.categoria) ?? "categoria" }]))
  return data.map((p) => ({ ...p, padrao: segue.get(p.id) ?? null }))
}

/**
 * Onde cada opção é usada (bloco F, F3; dados estruturados desde a onda 1b): pelos
 * vínculos e pelo índice de referências do banco, com a categoria de cada produto
 * e o que muda na loja se a opção for desativada (src/lib/catalogo/usos.ts).
 */
export async function getUsosDasOpcoes(): Promise<UsosDasOpcoes> {
  const supabase = await createClient()
  const [refs, produtos, vinculos, opcoes, padroes, padraoOpcoes, padraoRefs] = await Promise.all([
    supabase.from("personalizacao_referencias").select("produto, opcao, uso, campo"),
    supabase.from("products").select("id, name, personalizacao, situacao, categories!products_category_id_fkey(name)"),
    supabase.from("product_options").select("product_id, option_id"),
    supabase.from("options").select("id, name, type, price, is_tangible, is_active, cor_hex, inventory(quantity)"),
    // Onda 4: os padrões das categorias também usam opções (e as protegem).
    supabase.from("padroes_personalizacao").select("categoria, personalizacao, categories(name)"),
    supabase.from("padrao_opcoes").select("categoria, opcao"),
    supabase.from("padrao_referencias").select("categoria, opcao, uso, campo"),
  ])
  for (const r of [refs, produtos, vinculos, opcoes, padroes, padraoOpcoes, padraoRefs]) if (r.error) throw r.error

  return montarUsos({
    refs: (refs.data ?? []).map((r) => ({ produto: r.produto as string, opcao: r.opcao as string, uso: r.uso as string, campo: r.campo as string })),
    produtos: (produtos.data ?? []).map((p) => {
      const cat = p.categories as { name: string } | { name: string }[] | null
      return { id: p.id, name: p.name, personalizacao: p.personalizacao, situacao: p.situacao, categoria: (Array.isArray(cat) ? cat[0]?.name : cat?.name) ?? null }
    }),
    vinculos: (vinculos.data ?? []).map((v) => ({ product_id: v.product_id as string, option_id: v.option_id as string })),
    opcoes: (opcoes.data ?? []).map((o) => ({ ...o, inventory: inventario(o.inventory) })) as OpcaoDoPainel[],
    padroes: (padroes.data ?? []).map((p) => {
      const c = p.categories as { name: string } | { name: string }[] | null
      return {
        categoria: p.categoria,
        nome: (Array.isArray(c) ? c[0]?.name : c?.name) ?? "categoria",
        personalizacao: p.personalizacao,
        vinculos: (padraoOpcoes.data ?? []).filter((v) => v.categoria === p.categoria).map((v) => v.opcao),
        refs: (padraoRefs.data ?? []).filter((r) => r.categoria === p.categoria).map((r) => ({ opcao: r.opcao, uso: r.uso, campo: r.campo })),
      }
    }),
  })
}
