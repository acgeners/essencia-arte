"use client"

import Link from "next/link"
import { Heart } from "lucide-react"
import { useFavoritos } from "@/lib/favoritos"
import { ProductCard, type ProdutoDoCartao } from "@/components/public/product-card"

interface Props {
  products: ProdutoDoCartao[]
  /** Nome de cada categoria pelo slug (o cartão mostra o nome, e não o slug). */
  categorias: Record<string, string>
}

/**
 * Favoritos (etapa 5, entrega 2): o mesmo cartão da vitrine, que leva ao produto; o
 * "Personalizar" abre a montagem já no produto (antes, recomeçava do zero) e o coração
 * tira dos favoritos.
 */
export function FavoritesGrid({ products, categorias }: Props) {
  // null até a hidratação: os favoritos só existem no navegador.
  const favorites = useFavoritos()
  if (favorites === null) return null

  const favoriteProducts = products.filter((p) => favorites.includes(p.id))

  if (favoriteProducts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-6 py-24 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary/10">
          <Heart className="h-10 w-10 text-primary/40" aria-hidden />
        </div>
        <div>
          <h2 className="font-display text-xl font-semibold text-foreground">
            Nenhum favorito ainda
          </h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Toque no coração de um produto para guardá-lo aqui.
          </p>
        </div>
        <Link
          href="/#catalogo"
          className="mt-2 rounded-[var(--radius-xl)] bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-md transition-all hover:bg-primary-hover hover:shadow-lg"
        >
          Ver produtos
        </Link>
      </div>
    )
  }

  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
      {favoriteProducts.map((product) => (
        <li key={product.id}>
          <ProductCard produto={product} categoriaNome={product.categorySlug ? categorias[product.categorySlug] : null} />
        </li>
      ))}
    </ul>
  )
}
