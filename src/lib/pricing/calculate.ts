import type { WizardState } from "@/stores/wizard-store"
import type { PriceCalculation } from "@/types/domain"
import { DEFAULT_DEPOSIT_RATE, PERSONALIZATION_FEE } from "@/lib/constants"
import type { FullCatalog } from "@/server/queries/catalog"
import { nomePersonalizado } from "@/lib/personalizacao"

/**
 * Preço de uma peça montada no wizard, sem frete: a entrega é escolhida uma
 * vez para a compra inteira, na sacola (COE-13; ver calculateOrderTotals).
 * Função pura: roda no navegador para exibir e no servidor, que recalcula
 * tudo ao fechar o pedido.
 */
export function calculatePrice(state: WizardState, catalog: FullCatalog): PriceCalculation {
  const breakdown: Array<{ label: string; value: number }> = []

  // 1. Preço base do modelo
  const model = catalog.products.find((m) => m.id === state.productId)
  const basePrice = model?.basePrice ?? 0
  if (model) {
    breakdown.push({ label: `${model.name}`, value: basePrice })
  }

  // 2. Personalização (nome). Só espaços não é nome (COE-23).
  let personalizationFee = 0
  if (nomePersonalizado(state)) {
    personalizationFee = PERSONALIZATION_FEE
    breakdown.push({ label: "Nome personalizado", value: personalizationFee })
  }

  // 3. Cores (sem custo adicional)
  if (state.colors.primaryId) {
    breakdown.push({ label: "Cor principal", value: 0 })
  }
  if (state.colors.secondaryEnabled && state.colors.secondaryId) {
    breakdown.push({ label: "2ª cor", value: 0 })
  }

  // 4. Glitter (sem custo adicional)
  if (state.glitter.enabled && state.glitter.glitterId) {
    breakdown.push({ label: "Glitter", value: 0 })
  }

  // 5. Adicionais
  let extrasTotal = 0
  for (const extraId of state.extras) {
    const extra = catalog.extras.find((e) => e.id === extraId)
    if (extra) {
      extrasTotal += extra.price
      breakdown.push({ label: extra.name, value: extra.price })
    }
  }

  const subtotal = basePrice + personalizationFee + extrasTotal
  return { ...calculateOrderTotals(subtotal, 0), breakdown }
}

/**
 * Totais da compra: soma das peças + um frete. A entrada (50%) é sobre o
 * total, arredondada para cima no centavo; o restante é pago na entrega.
 * A conta é feita em centavos inteiros: em reais, Math.ceil(total * 0,5 * 100)
 * cobrava 1 centavo a mais em ~2% dos totais (ex.: R$ 1,10 dava R$ 0,56).
 */
export function calculateOrderTotals(
  itemsSubtotal: number,
  shippingFee: number
): Omit<PriceCalculation, "breakdown"> {
  const subtotalCents = Math.round(itemsSubtotal * 100)
  const shippingCents = Math.round(shippingFee * 100)
  const totalCents = subtotalCents + shippingCents
  const depositCents = Math.ceil(totalCents * DEFAULT_DEPOSIT_RATE)
  return {
    subtotal: subtotalCents / 100,
    shippingFee: shippingCents / 100,
    total: totalCents / 100,
    deposit: depositCents / 100,
    balance: (totalCents - depositCents) / 100,
  }
}
