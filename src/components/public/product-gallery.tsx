"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { Dialog } from "@base-ui/react/dialog"
import { ChevronLeft, ChevronRight, Maximize2, ShoppingBag, X } from "lucide-react"
import { cn } from "@/lib/utils"

interface Props {
  productName: string
  images: string[] | null
}

/**
 * Fotos da página do produto (etapa 5, entrega 2). A foto principal aparece inteira
 * (object-contain), e não recortada no quadrado como nos cartões: com fotos verticais
 * ou horizontais, o recorte escondia até metade da peça, e nenhuma tela mostrava a foto
 * toda. Um toque ou clique amplia a foto em tela cheia (setas, teclado e deslizar); no
 * toque, deslizar a foto principal também troca de foto.
 */
export function ProductGallery({ productName, images }: Props) {
  const fotos: string[] = images?.filter((src): src is string => Boolean(src)) ?? []
  const [index, setIndex] = useState(0)
  const [ampliada, setAmpliada] = useState(false)
  const toque = useRef<{ x: number; y: number } | null>(null)
  const deslizou = useRef(false)

  const atual = fotos[index]
  const total = fotos.length
  const irPara = (i: number) => setIndex(((i % total) + total) % total)

  // Com a foto ampliada, as setas do teclado trocam de foto (onde quer que esteja o foco).
  useEffect(() => {
    if (!ampliada || total < 2) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
      e.preventDefault()
      setIndex((i) => (((i + (e.key === "ArrowRight" ? 1 : -1)) % total) + total) % total)
    }
    // Na captura: o Base UI interrompe a propagação das teclas dentro da janela.
    window.addEventListener("keydown", aoTeclar, true)
    return () => window.removeEventListener("keydown", aoTeclar, true)
  }, [ampliada, total])

  if (total === 0 || !atual) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-[var(--radius-xl)] bg-muted">
        <ShoppingBag className="h-20 w-20 text-muted-foreground/20" aria-hidden />
      </div>
    )
  }

  // Deslizar no toque (e não com o mouse): mais de 40 px na horizontal troca a foto.
  const aoTocar = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return
    toque.current = { x: e.clientX, y: e.clientY }
    deslizou.current = false
  }
  const aoSoltar = (e: React.PointerEvent) => {
    const inicio = toque.current
    toque.current = null
    if (!inicio || total < 2) return
    const dx = e.clientX - inicio.x
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - inicio.y)) {
      deslizou.current = true
      irPara(index + (dx < 0 ? 1 : -1))
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* O contador ("1/3") fica fora do botão (etapa 5, entrega 4): dentro dele, era texto
          visível que não estava no nome acessível (WCAG 2.5.3; o axe acusou na produção,
          nos produtos com mais de uma foto). O nome já diz "foto 1 de 3". */}
      <div className="relative">
      <button
        type="button"
        onClick={() => {
          // Um deslize no toque troca a foto; não conta como toque para ampliar.
          if (deslizou.current) {
            deslizou.current = false
            return
          }
          setAmpliada(true)
        }}
        onPointerDown={aoTocar}
        onPointerUp={aoSoltar}
        className="group relative block aspect-square w-full cursor-zoom-in touch-pan-y overflow-hidden rounded-[var(--radius-xl)] bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label={total > 1 ? `Ampliar a foto ${index + 1} de ${total} de ${productName}` : `Ampliar a foto de ${productName}`}
        data-testid="foto-principal"
      >
        <Image src={atual} alt="" fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-contain" preload />
        <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white">
          <Maximize2 className="h-3.5 w-3.5" aria-hidden />
          Ampliar
        </span>
      </button>
        {total > 1 && (
          <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white" aria-hidden>
            {index + 1}/{total}
          </span>
        )}
      </div>

      {total > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Fotos de ${productName}`}>
          {fotos.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-pressed={i === index}
              className={cn(
                "relative h-16 w-16 overflow-hidden rounded-[var(--radius-md)] bg-muted transition-all sm:h-20 sm:w-20",
                i === index ? "ring-2 ring-primary ring-offset-2" : "opacity-70 hover:opacity-100"
              )}
              aria-label={`Ver a foto ${i + 1} de ${total}`}
            >
              <Image src={src} alt="" fill sizes="80px" className="object-cover" />
            </button>
          ))}
        </div>
      )}

      <Dialog.Root open={ampliada} onOpenChange={setAmpliada}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/90 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup
            aria-modal="true"
            data-testid="ampliacao"
            className="fixed inset-0 z-50 flex flex-col bg-black/95 outline-none transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
              <Dialog.Title className="text-sm font-medium">
                {productName}
                {total > 1 && <span className="ml-2 text-white/70">{index + 1} de {total}</span>}
              </Dialog.Title>
              <Dialog.Close
                className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Fechar a foto ampliada"
              >
                <X className="h-6 w-6" aria-hidden />
              </Dialog.Close>
            </div>
            <div className="relative flex-1 touch-pan-y" onPointerDown={aoTocar} onPointerUp={aoSoltar}>
              <Image src={atual} alt={`${productName}, foto ${index + 1} de ${total}`} fill sizes="100vw" className="object-contain" />
            </div>
            {total > 1 && (
              <div className="flex items-center justify-center gap-6 px-4 py-4">
                <button
                  type="button"
                  onClick={() => irPara(index - 1)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label="Foto anterior"
                >
                  <ChevronLeft className="h-6 w-6" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => irPara(index + 1)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label="Próxima foto"
                >
                  <ChevronRight className="h-6 w-6" aria-hidden />
                </button>
              </div>
            )}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
