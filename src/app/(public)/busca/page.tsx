import Link from "next/link"
import { Package, Search } from "lucide-react"
import { getCategories, searchProducts } from "@/server/queries/catalog"
import { ProductCard } from "@/components/public/product-card"

export const metadata = {
  title: "Busca",
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  const query = (q ?? "").trim()
  const [products, categorias] = await Promise.all([query ? searchProducts(query) : Promise.resolve([]), getCategories()])
  const nomeDa = new Map(categorias.map((c) => [c.slug, c.name]))

  return (
    <div className="mx-auto min-h-[60vh] max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Busca</h1>
      <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Search className="h-4 w-4" />
        {query ? (
          <span>
            {products.length} resultado{products.length === 1 ? "" : "s"} para{" "}
            <strong className="text-foreground">&ldquo;{query}&rdquo;</strong>
          </span>
        ) : (
          <span>Digite algo na busca para encontrar produtos.</span>
        )}
      </div>

      {query && products.length === 0 && (
        <div className="mt-16 flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
            <Package className="h-7 w-7 text-muted-foreground" />
          </div>
          <p className="font-display text-lg font-semibold text-foreground">
            Nenhum produto encontrado
          </p>
          <p className="text-sm text-muted-foreground">
            Tente outro termo ou veja todas as coleções.
          </p>
          <Link
            href="/#catalogo"
            className="mt-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
          >
            Ver coleções
          </Link>
        </div>
      )}

      {products.length > 0 && (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
          {products.map((product) => (
            <li key={product.id}>
              <ProductCard produto={product} categoriaNome={nomeDa.get(product.categorySlug)} sizes="(max-width: 1024px) 50vw, 300px" />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
