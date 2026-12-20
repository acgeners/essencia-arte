import { getAdminProducts, getAdminCategories } from "@/server/queries/admin/products"
import { ProductsList, type Product } from "./products-list"
import { ehSituacao } from "@/lib/catalogo/situacao"

export const metadata = {
  title: "Gerenciar Produtos | Admin",
}

type PageProps = { searchParams: Promise<{ situacao?: string | string[] }> }

export default async function AdminProductsPage({ searchParams }: PageProps) {
  const [products, categories, { situacao }] = await Promise.all([getAdminProducts(), getAdminCategories(), searchParams])
  // Onda 3: a aba aberta pelo endereço (?situacao=); por padrão, a dos publicados.
  const aba = typeof situacao === "string" && ehSituacao(situacao) ? situacao : "publicado"

  return (
    <div className="mx-auto max-w-7xl p-0 sm:p-6">
      <ProductsList 
        products={products as Product[]} 
        categories={categories} 
        situacaoInicial={aba}
      />
    </div>
  )
}
