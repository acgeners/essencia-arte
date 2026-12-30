import { getAdminProducts, getAdminCategories } from "@/server/queries/admin/products"
import { getPadroesDoPainel } from "@/server/queries/admin/padroes"
import { ProductsList, type Product } from "./products-list"
import { ehSituacao } from "@/lib/catalogo/situacao"
import { ferramentaDasDescricoesLigada, ferramentaDasFotosLigada } from "@/server/ia/configuracao"

/**
 * A edição de fotografias com IA (o editor é aberto a partir do formulário desta
 * página) gera na rota /api/admin/ia/fotos, que tem o próprio maxDuration; as Server
 * Actions da página (salvar o produto) seguem o padrão.
 */
export const metadata = {
  title: "Gerenciar Produtos | Admin",
}

type PageProps = { searchParams: Promise<{ situacao?: string | string[] }> }

export default async function AdminProductsPage({ searchParams }: PageProps) {
  const [products, categories, { padroes, seguidores }, { situacao }] = await Promise.all([getAdminProducts(), getAdminCategories(), getPadroesDoPainel(), searchParams])
  // Onda 4: quem segue o padrão da categoria e quem tem personalização própria numa categoria com padrão.
  const comHeranca = products.map((p) => ({
    ...p,
    heranca: seguidores.has(p.id) ? ("padrao" as const) : p.category_id && padroes.has(p.category_id) ? ("propria" as const) : null,
  }))
  const categoriasComPadrao = categories.map((c) => ({ ...c, padrao: padroes.get(c.id) ?? null }))
  // Onda 3: a aba aberta pelo endereço (?situacao=); por padrão, a dos publicados.
  const aba = typeof situacao === "string" && ehSituacao(situacao) ? situacao : "publicado"

  return (
    <div className="mx-auto max-w-7xl p-0 sm:p-6">
      <ProductsList 
        products={comHeranca as Product[]}
        categories={categoriasComPadrao}
        situacaoInicial={aba}
        iaFotos={ferramentaDasFotosLigada()}
        iaDescricoes={ferramentaDasDescricoesLigada()}
      />
    </div>
  )
}
