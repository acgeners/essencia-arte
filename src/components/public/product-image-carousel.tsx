"use client"

import { useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react"
import { cn } from "@/lib/utils"
import { FavoriteButton } from "@/components/public/favorite-button"

interface ProductImageCarouselProps {
  productId: string
  productName: string
  images: string[] | null
  /** Primeira fileira da vitrine: a 1ª foto carrega sem esperar a rolagem. */
  eager?: boolean
}

export function ProductImageCarousel({
  productId,
  productName,
  images,
  eager = false,
}: ProductImageCarouselProps) {
  const validImages = images?.filter(Boolean) ?? []
  const [index, setIndex] = useState(0)
  // Fotos já vistas + a próxima: as demais só baixam quando a pessoa avança
  // (antes, todas as fotos de todos os produtos carregavam ao abrir a página).
  const [loadedUpTo, setLoadedUpTo] = useState(1)
  const isFirst = index === 0
  const isLast = index === validImages.length - 1
  const hasMultipleImages = validImages.length > 1

  const router = useRouter()

  function handleImageClick() {
    router.push(`/produto/${productId}`)
  }

  function handlePrevious(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    setIndex(index - 1)
  }

  function handleNext(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    setIndex(index + 1)
    setLoadedUpTo((current) => Math.max(current, index + 2))
  }

  return (
    <div className="relative aspect-square">
      {/* Image container — overflow-hidden only here so arrows can overflow */}
      <div className="absolute inset-0 overflow-hidden rounded-[var(--radius-xl)] bg-muted">
        <button
          type="button"
          onClick={handleImageClick}
          className="absolute inset-0 z-0 h-full w-full"
          aria-label={`Ver detalhes de ${productName}`}
        >
          {validImages.length > 0 ? (
            validImages.map((src, i) => i > loadedUpTo ? null : (
              <Image
                key={src}
                src={src}
                alt={productName}
                fill
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 20vw"
                className={cn(
                  "object-cover transition-opacity duration-300 group-hover:scale-105",
                  i === index ? "opacity-100" : "opacity-0"
                )}
                // NAV-1: antes era priority na 1ª foto de todo produto, o que
                // pré-carregava dezenas de imagens e atrasava a principal.
                loading={eager && i === 0 ? "eager" : "lazy"}
              />
            ))
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <ShoppingBag className="h-16 w-16 text-muted-foreground/15" />
            </div>
          )}
        </button>

        {hasMultipleImages && (
          <>
            {!isFirst && (
              <button
                type="button"
                onClick={handlePrevious}
                className="absolute left-0 top-1/2 z-10 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-foreground opacity-0 shadow-md transition-all duration-200 hover:bg-white hover:shadow-lg focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100"
                aria-label={`Imagem anterior de ${productName}`}
              >
                <ChevronLeft className="h-4 w-4 translate-x-1" strokeWidth={2.5} />
              </button>
            )}
            {!isLast && (
              <button
                type="button"
                onClick={handleNext}
                className="absolute right-0 top-1/2 z-10 flex h-10 w-10 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-foreground opacity-0 shadow-md transition-all duration-200 hover:bg-white hover:shadow-lg focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100"
                aria-label={`Próxima imagem de ${productName}`}
              >
                <ChevronRight className="h-4 w-4 -translate-x-1" strokeWidth={2.5} />
              </button>
            )}
          </>
        )}

        {hasMultipleImages && (
          <div className="absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/20 px-2 py-1 opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
            {validImages.map((image, imageIndex) => (
              <button
                key={`${image}-${imageIndex}`}
                type="button"
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setIndex(imageIndex)
                }}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  imageIndex === index ? "w-4 bg-white" : "w-1.5 bg-white/60"
                )}
                aria-label={`Ver imagem ${imageIndex + 1} de ${productName}`}
              />
            ))}
          </div>
        )}

        <FavoriteButton productId={productId} className="absolute right-2.5 top-2.5 z-20" />
      </div>
    </div>
  )
}
