"use client"

import { Heart } from "lucide-react"
import { cn } from "@/lib/utils"
import { alternarFavorito, useFavoritos } from "@/lib/favoritos"

interface Props {
  productId: string
  className?: string
}

export function FavoriteButton({ productId, className }: Props) {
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
        "flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur-sm transition-all hover:scale-110 hover:bg-white",
        className
      )}
      title={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
    >
      <Heart
        className={cn(
          "h-4 w-4 transition-colors",
          isFavorite ? "fill-primary text-primary" : "text-muted-foreground"
        )}
      />
    </button>
  )
}
