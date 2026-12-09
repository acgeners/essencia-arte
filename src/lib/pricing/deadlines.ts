import type { WizardState } from "@/stores/wizard-store"
import type { FullCatalog } from "@/server/queries/catalog"
import type { Delivery } from "@/lib/delivery"

/** Dias úteis de produção de uma peça. */
export interface ProductionDays {
  min: number
  max: number
}

const DEFAULT_PRODUCTION_MIN = 3
const DEFAULT_PRODUCTION_MAX = 5

function addBusinessDays(start: Date, days: number): Date {
  const d = new Date(start)
  let added = 0
  while (added < days) {
    d.setDate(d.getDate() + 1)
    const day = d.getDay()
    if (day !== 0 && day !== 6) added++
  }
  return d
}

function formatDateBR(d: Date): string {
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })
}

export function productionDays(
  state: Pick<WizardState, "productId">,
  catalog: FullCatalog
): ProductionDays {
  const product = state.productId
    ? catalog.products.find((item) => item.id === state.productId)
    : null
  return {
    min: product?.productionDaysMin ?? DEFAULT_PRODUCTION_MIN,
    max: product?.productionDaysMax ?? DEFAULT_PRODUCTION_MAX,
  }
}

export function productionLabel(days: ProductionDays): string {
  return `${days.min} a ${days.max} dias úteis`
}

/**
 * Prazo da compra: as peças são produzidas juntas e enviadas num pacote só
 * (COE-13), então vale a produção mais longa + o envio escolhido na sacola.
 */
export function estimateDelivery(
  production: ProductionDays,
  delivery: Delivery,
  now: Date = new Date()
): { shippingLabel: string; deliveryLabel: string } {
  if (delivery.type === "pickup") {
    return {
      shippingLabel: "Retirada no local",
      deliveryLabel: `Pronto para retirar em até ${production.max} dias úteis`,
    }
  }
  if (delivery.type === "transportadora") {
    return { shippingLabel: "A combinar", deliveryLabel: "A combinar pelo WhatsApp" }
  }
  const quote = delivery.shippingQuote
  if (delivery.type === "correios" && quote && quote.optionId === delivery.shippingOptionId) {
    return {
      shippingLabel: `${quote.name}: ${quote.minDays} a ${quote.maxDays} dias úteis`,
      deliveryLabel: `Até ${formatDateBR(addBusinessDays(now, production.max + quote.maxDays))}`,
    }
  }
  return { shippingLabel: "Escolha a entrega", deliveryLabel: "Escolha a entrega" }
}
