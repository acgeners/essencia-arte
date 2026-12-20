import { createClient } from "@/lib/supabase/server"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { getPadroesDoPainel } from "./padroes"

/** Um produto da categoria, para criar o padrão a partir dele (onda 4). */
export type ProdutoDaCategoria = { id: string; name: string; versao: number; campos: number; situacao: string; segue: boolean }

export async function getAdminCategoriesList() {
  const supabase = await createClient()
  const [{ data, error }, produtos, { padroes, seguidores }] = await Promise.all([
    supabase.from("categories").select("*, products!products_category_id_fkey(id)").order("name"),
    supabase.from("products").select("id, name, category_id, personalizacao, situacao").order("name"),
    getPadroesDoPainel(supabase),
  ])
  if (error) throw error
  if (produtos.error) throw produtos.error

  return data.map(cat => {
    const daCategoria: ProdutoDaCategoria[] = (produtos.data ?? [])
      .filter((p) => p.category_id === cat.id)
      .map((p) => {
        const c = p.personalizacao as unknown as Configuracao
        return { id: p.id, name: p.name, versao: c.versao, campos: c.campos.length, situacao: p.situacao, segue: seguidores.get(p.id) === cat.id }
      })
    const padrao = padroes.get(cat.id)
    return {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      productsCount: Array.isArray(cat.products) ? cat.products.length : 0,
      // Onda 4: o padrão de personalização (só da administração) e quem o segue.
      padrao: padrao ? { ...padrao, seguidores: daCategoria.filter((p) => p.segue).length } : null,
      produtos: daCategoria,
    }
  })
}
