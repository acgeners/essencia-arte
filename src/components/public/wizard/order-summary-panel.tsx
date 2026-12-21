"use client"

import Image from "next/image"
import type { PriceCalculation } from "@/types/domain"
import { formatBRL } from "@/lib/format"
import { Separator } from "@/components/ui/separator"
import { Heart, Truck, Package } from "lucide-react"
import { useCatalog } from "@/components/public/wizard/catalog-context"
import { useWizardStore } from "@/stores/wizard-store"
import { avaliarPeca, linhasDoResumo } from "@/lib/montagem/peca"

interface OrderSummaryPanelProps {
  pricing: PriceCalculation
  productionLabel: string
}

/** Resumo da peça em montagem. Frete, entrega e entrada são da compra: na sacola (COE-13). */
export function OrderSummaryPanel({ pricing, productionLabel }: OrderSummaryPanelProps) {
  const state = useWizardStore()
  const catalog = useCatalog()
  const product = state.productId
    ? catalog.products.find((item) => item.id === state.productId)
    : null
  const productImage = product?.images?.[0] ?? null
  // Bloco F: as linhas vêm da configuração do produto (motor), com o preço de cada campo.
  const avaliacao = avaliarPeca(state, catalog)
  const rows: Array<{
    label: string
    detail?: string
    value: number
    included?: boolean
  }> = avaliacao.ok
    ? linhasDoResumo(avaliacao).map((l) => ({ label: l.rotulo, detail: l.detalhe, value: l.centavos / 100, included: l.centavos === 0 }))
    : []

  return (
    <div className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-soft">
      <h3 className="font-display text-lg font-semibold text-primary">
        Resumo do pedido
      </h3>

      {product ? (
        <div className="mt-4 rounded-[var(--radius-lg)] border border-border bg-muted/25 p-3">
          <div className="relative mx-auto aspect-square w-[85%] overflow-hidden rounded-[var(--radius-md)] bg-background">
            {productImage ? (
              <Image
                src={productImage}
                alt={product.name}
                fill
                sizes="(max-width: 1024px) 85vw, 320px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Package className="h-10 w-10 text-muted-foreground" />
              </div>
            )}
          </div>
          <div className="mt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Produto
            </p>
            <p className="mt-0.5 line-clamp-2 text-base font-bold leading-snug text-foreground">
              {product.name}
            </p>
            <p className="mt-1 text-sm font-semibold text-primary">
              {formatBRL(product.basePrice)}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          Selecione um modelo para ver o resumo
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-4 space-y-2.5">
          {rows.map((item, i) => (
            <div key={`${item.label}-${i}`} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="text-muted-foreground">{item.label}</p>
                {item.detail && (
                  <p className="truncate font-medium text-foreground">{item.detail}</p>
                )}
              </div>
              <div className="shrink-0 text-right">
                {item.value > 0 ? (
                  <span className="font-medium text-foreground">+ {formatBRL(item.value)}</span>
                ) : (
                  <span className="text-[11px] font-medium text-muted-foreground">Incluso</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {pricing.total > 0 && (
        <>
          <Separator className="my-4" />
          <div className="flex items-center justify-between pt-2">
            <span className="text-base font-semibold text-foreground">Valor da peça</span>
            <span data-testid="preco-montagem" className="text-xl font-bold text-primary">{formatBRL(pricing.total)}</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-[var(--radius-md)] border border-border bg-muted/30 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                <Package className="h-3 w-3" />
                Prazo de produção
              </div>
              <p className="mt-1 text-xs font-semibold text-foreground">{productionLabel}</p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-muted/30 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                <Truck className="h-3 w-3" />
                Entrega
              </div>
              <p className="mt-1 text-xs font-semibold text-foreground">Escolhida na sacola</p>
            </div>
          </div>

          <p className="mt-3 rounded-[var(--radius-md)] bg-primary/5 px-3 py-2.5 text-xs text-muted-foreground">
            Frete e entrada de 50% são calculados na sacola, ao finalizar a compra. Um frete só para todas as peças.
          </p>
        </>
      )}

      <div className="mt-4 text-center">
        <p className="text-[10px] text-muted-foreground">
          Feito com <Heart className="inline h-2.5 w-2.5 fill-primary text-primary" /> por Essência & Arte
        </p>
      </div>
    </div>
  )
}
