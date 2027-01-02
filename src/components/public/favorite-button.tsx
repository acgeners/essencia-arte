"use client"

import { Heart } from "lucide-react"
import { cn } from "@/lib/utils"
import { alternarFavorito, useFavoritos } from "@/lib/favoritos"

interface Props {
  productId: string
  /** Nome do produto, para o nome acessível ("Adicionar Caneta Angel aos favoritos"). */
  nome?: string
  className?: string
}

export function FavoriteButton({ productId, nome, className }: Props) {
  // Até a hidratação, desmarcado (como o HTML do servidor).
  const isFavorite = useFavoritos()?.includes(productId) ?? false

  function handleClick(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    alternarFavorito(productId)
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur-sm transition-all hover:scale-110 hover:bg-white",
        className
      )}
      title={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      aria-label={nome ? (isFavorite ? `Remover ${nome} dos favoritos` : `Adicionar ${nome} aos favoritos`) : undefined}
      aria-pressed={isFavorite}
    >
      <Heart
        aria-hidden
        className={cn(
          "h-4 w-4 transition-colors",
          isFavorite ? "fill-primary text-primary" : "text-muted-foreground"
        )}
      />
    </button>
  )
}
