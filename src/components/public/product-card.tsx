import Image from "next/image"
import Link from "next/link"
import { ShoppingBag } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { FavoriteButton } from "@/components/public/favorite-button"

export interface ProdutoDoCartao {
  id: string
  name: string
  basePrice: number
  images: string[] | null
  categorySlug: string | null
}

/**
 * O cartão de produto da loja (etapa 5, entrega 2): o mesmo no início, na busca, nos
 * favoritos e nos relacionados. Antes eram quatro versões diferentes.
 *
 * Sem elementos interativos aninhados: o link principal é o nome, esticado sobre o
 * cartão inteiro (o clique na foto também leva ao produto, e é um link de verdade, que
 * abre em outra aba). "Personalizar" e o favorito são irmãos dele, por cima. A foto fica
 * no quadrado, recortada no centro, como em qualquer vitrine; a página do produto mostra
 * cada foto inteira. Com mais de uma foto, um indicador sempre visível (e não setas que
 * só aparecem com o mouse).
 */
export function ProductCard({
  produto,
  categoriaNome,
  mostrarPersonalizar = true,
  mostrarFavorito = true,
  prioridade = false,
  sizes = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 300px",
}: {
  produto: ProdutoDoCartao
  categoriaNome?: string | null
  mostrarPersonalizar?: boolean
  mostrarFavorito?: boolean
  /** Primeira fileira: a foto carrega sem esperar a rolagem. */
  prioridade?: boolean
  sizes?: string
}) {
  const fotos = (produto.images ?? []).filter(Boolean)
  const capa = fotos[0]
  const personalizar = `/pedido/novo?${new URLSearchParams({ ...(produto.categorySlug ? { category: produto.categorySlug } : {}), product: produto.id })}`

  return (
    <article className="group relative flex h-full flex-col" data-testid="cartao-produto" data-categoria={produto.categorySlug ?? ""}>
      <div className="relative aspect-square overflow-hidden rounded-[var(--radius-xl)] bg-muted">
        {capa ? (
          <Image
            src={capa}
            alt=""
            fill
            sizes={sizes}
            loading={prioridade ? "eager" : "lazy"}
            className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <ShoppingBag className="h-10 w-10 text-muted-foreground/30" aria-hidden />
          </div>
        )}
        {fotos.length > 1 && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
            {fotos.length} fotos
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-1 flex-col gap-1 px-0.5">
        {categoriaNome && (
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{categoriaNome}</p>
        )}
        <h3 className="text-sm font-semibold leading-snug text-foreground">
          <Link
            href={`/produto/${produto.id}`}
            className="line-clamp-2 outline-none after:absolute after:inset-0 after:z-0 after:rounded-[var(--radius-xl)] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-2"
          >
            {produto.name}
          </Link>
        </h3>
        <p className="text-base font-bold text-foreground">{formatBRL(produto.basePrice)}</p>
        {mostrarPersonalizar && (
          <div className="mt-auto pt-2">
            <Link
              href={personalizar}
              className="relative z-10 flex h-10 items-center justify-center rounded-full bg-primary text-xs font-bold uppercase tracking-widest text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              Personalizar<span className="sr-only"> {produto.name}</span>
            </Link>
          </div>
        )}
      </div>

      {mostrarFavorito && <FavoriteButton productId={produto.id} nome={produto.name} className="absolute right-3 top-3 z-10" />}
    </article>
  )
}
