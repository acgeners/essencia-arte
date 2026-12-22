import { opcaoDisponivel } from "@/lib/montagem/regras"
import { padraoDaBusca } from "@/lib/catalogo/busca"
import { TIPOS_BIBLIOTECA } from "@/lib/montagem/configuracao"
import type { OpcaoDoCatalogo } from "@/lib/montagem/motor"
import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import type { ShippingOption } from "@/lib/delivery"

type ProductOptionLink = { product_id: string | null }

/**
 * Onda 3 (docs/MELHORIAS-PAINEL.md §8): a loja só mostra e vende o publicado. A
 * política do banco já esconde o resto do visitante e do cliente; o filtro aqui é
 * para a sessão da administração (a política dela se soma à pública e lê tudo),
 * que navega pela mesma loja.
 */
export const NA_LOJA = "publicado"

type CatalogOptionRow = {
  id: string
  name: string
  price: number | null
  type?: string | null
  cor_hex?: string | null
  product_options?: ProductOptionLink[] | null
  is_tangible?: boolean | null
  // inventory.option_id é UNIQUE: o PostgREST devolve um objeto (ou null), não uma lista.
  inventory?: { quantity: number | null } | null
}

type CatalogProductRow = {
  id: string
  name: string
  base_price: number
  production_days_min?: number | null
  production_days_max?: number | null
  images?: string[] | null
  personalizacao?: unknown
  descricao?: string | null
  categories?: { slug: string | null } | null
}

/**
 * Categorias da loja que têm produtos (menu do cabeçalho). Categorias vazias
 * ficavam no menu e levavam a uma lista sem nada (achado no COE-6).
 * Cacheado por request via React cache().
 */
export const getCategories = cache(async () => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("categories")
    .select("id, slug, name, products!products_category_id_fkey (id, situacao)")
    .order("name")

  if (error) throw error
  return (data ?? [])
    .filter((c) => (c.products ?? []).some((p) => p.situacao === NA_LOJA))
    .map(({ id, slug, name }) => ({ id, slug, name }))
})

/**
 * Busca todos os produtos de uma categoria.
 */
export const getProductsByCategory = cache(async (categorySlug: string) => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("products")
    .select("id, name, base_price, category_id, categories!products_category_id_fkey!inner(slug)")
    .eq("categories!products_category_id_fkey.slug", categorySlug)
    .eq("situacao", NA_LOJA)
    .order("name")

  if (error) throw error
  return data
})

/**
 * Busca produtos por nome (para a busca do header).
 */
export const searchProducts = cache(async (query: string) => {
  // COE-40: o termo é texto; %, _ e * não viram curingas.
  const padrao = padraoDaBusca(query)
  if (!padrao) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("products")
    .select("id, name, base_price, images, categories!products_category_id_fkey(slug)")
    .ilike("name", padrao)
    .eq("situacao", NA_LOJA)
    .order("name")

  if (error) throw error
  return ((data ?? []) as CatalogProductRow[]).map((p) => ({
    id: p.id,
    name: p.name,
    basePrice: p.base_price,
    images: p.images ?? [],
    categorySlug: p.categories?.slug ?? "",
  }))
})

/**
 * Busca todas as opções ativas de um determinado tipo.
 */
export const getOptionsByType = cache(async (type: string) => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("options")
    .select("id, name, price, is_tangible, is_active")
    .eq("type", type)
    .eq("is_active", true)
    .order("name")

  if (error) throw error
  return data
})

/**
 * Lê todo o catálogo de uma vez (para o wizard e para a validação da compra).
 * Retorna categorias, produtos (com a configuração da personalização), a
 * biblioteca de opções ativas (com estoque, cor e vínculos) e as formas de envio.
 * As embalagens ficam de fora: estão fora da loja (COE-34, OPS-9).
 *
 * Bloco F (docs/PROPOSTA-PERSONALIZACAO.md §4.1): a versão do catálogo é lida
 * ANTES das demais consultas. Qualquer mudança gravada depois disso, inclusive
 * durante a leitura, muda a versão, e a criação do pedido a recusa (EA010). Sem a
 * versão (leitura falhou), fica null e o pedido segue como antes do bloco F.
 *
 * Sem cache: o checkout relê depois de um EA010. Para a página, getFullCatalog.
 */
export async function lerCatalogo() {
  const supabase = await createClient()

  const versaoRes = await supabase.from("catalogo_versao").select("versao").maybeSingle()
  const versaoCatalogo = !versaoRes.error && versaoRes.data ? Number(versaoRes.data.versao) : null

  const [categoriesRes, productsRes, opcoesRes, shippingRes] = await Promise.all([
    supabase.from("categories").select("id, slug, name").order("name"),
    supabase
      .from("products")
      .select("id, name, base_price, production_days_min, production_days_max, category_id, images, personalizacao, descricao, categories!products_category_id_fkey(slug)")
      .eq("situacao", NA_LOJA)
      .order("name"),
    // A biblioteca de opções que a personalização usa (bloco F), só as ativas,
    // com o estoque (COE-35), a cor da amostra e os produtos vinculados.
    supabase
      .from("options")
      .select("id, name, price, type, is_tangible, cor_hex, inventory(quantity), product_options(product_id)")
      .in("type", [...TIPOS_BIBLIOTECA])
      .eq("is_active", true)
      .order("name"),
    supabase.from("options").select("id, name, price, product_options(product_id)").eq("type", "shipping").eq("is_active", true).order("name"),
  ])

  // Só os vínculos dos produtos da loja (na sessão da administração, a política
  // deixaria passar os de rascunhos e arquivados).
  const naLoja = new Set(((productsRes.data ?? []) as CatalogProductRow[]).map((p) => p.id))
  const vinculados = (opt: CatalogOptionRow) =>
    Array.isArray(opt.product_options) ? opt.product_options.map((po) => po.product_id).filter((x): x is string => !!x && naLoja.has(x)) : []

  // T4: sem a regra implícita de antes (opção sem vínculo valia para todos os
  // produtos). Sem vínculo, a opção não aparece em nenhum produto.
  const opcoes: OpcaoDoCatalogo[] = ((opcoesRes.data ?? []) as CatalogOptionRow[]).map((o) => ({
    id: o.id,
    name: o.name,
    price: o.price ?? 0,
    type: o.type ?? "",
    isTangible: !!o.is_tangible,
    // COE-35: a mesma regra da criação do pedido no banco.
    inStock: opcaoDisponivel(o),
    corHex: o.cor_hex ?? null,
    allowedProducts: vinculados(o),
  }))

  const products = ((productsRes.data ?? []) as CatalogProductRow[]).map((p) => ({
    id: p.id,
    name: p.name,
    basePrice: p.base_price,
    productionDaysMin: p.production_days_min ?? 3,
    productionDaysMax: p.production_days_max ?? 5,
    images: p.images ?? [],
    categorySlug: p.categories?.slug ?? "",
    /** A configuração da personalização (validada no banco; o motor confere o formato). */
    personalizacao: p.personalizacao ?? null,
    /** Texto simples (vazio: sem descrição). */
    descricao: p.descricao ?? "",
  }))

  return {
    versaoCatalogo,
    // Só categorias com produtos: o wizard não oferece uma categoria vazia (COE-6)
    categories: (categoriesRes.data ?? []).filter((c) => products.some((p) => p.categorySlug === c.slug)),
    products,
    opcoes,
    shippingOptions: ((shippingRes.data ?? []) as CatalogOptionRow[]).map((opt) => ({
      id: opt.id,
      name: opt.name,
      price: opt.price ?? 0,
      allowedProducts: vinculados(opt),
    })),
  }
}

/** O catálogo, uma vez por requisição (React cache). */
export const getFullCatalog = cache(lerCatalogo)

/**
 * Formas de envio ativas, para a entrega da sacola (COE-13). A sacola aparece
 * em todas as páginas, então não carrega o catálogo inteiro.
 */
export const getShippingOptions = cache(async (): Promise<ShippingOption[]> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from("options")
    .select("id, name, price")
    .eq("type", "shipping")
    .eq("is_active", true)
    .order("name")
  return (data ?? []).map((o) => ({ id: o.id, name: o.name, price: o.price ?? 0 }))
})

/** Tipo retornado pelo getFullCatalog */
export type FullCatalog = Awaited<ReturnType<typeof lerCatalogo>>
