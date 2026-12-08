import type { WizardState } from "@/stores/wizard-store"
import type { PriceCalculation } from "@/types/domain"
import { DEFAULT_DEPOSIT_RATE, PERSONALIZATION_FEE } from "@/lib/constants"
import type { FullCatalog } from "@/server/queries/catalog"
import { correiosPrice, isCorreiosOption } from "@/lib/pricing/freight"



/**
 * Calcula o preço total do pedido baseado no estado do wizard.
 * Função pura — roda no client para feedback instantâneo.
 * Revalidada no servidor ao confirmar.
 */
export function calculatePrice(state: WizardState, catalog: FullCatalog): PriceCalculation {
  const breakdown: Array<{ label: string; value: number }> = []

  // 1. Preço base do modelo
  const model = catalog.products.find((m) => m.id === state.productId)
  const basePrice = model?.basePrice ?? 0
  if (model) {
    breakdown.push({ label: `${model.name}`, value: basePrice })
  }

  // 2. Personalização (nome)
  let personalizationFee = 0
  if (state.personalization.enabled && state.personalization.name.length > 0) {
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

  // 6. Frete
  let shippingFee = 0
  if (state.delivery.shippingOptionId) {
    const ship = catalog.shippingOptions.find(
      (s) => s.id === state.delivery.shippingOptionId
    )
    if (ship) {
      // PAC/SEDEX: recalculado pela tabela a partir do CEP e da UF, nunca o valor
      // de frete que veio do navegador (shippingQuote). A regra vem da opção
      // escolhida, e não de delivery.type, que também vem do navegador.
      // Sem CEP/UF válidos fica 0 aqui; o servidor recusa o pedido nesse caso.
      shippingFee = isCorreiosOption(ship.name)
        ? correiosPrice(ship.name, state.delivery.cep, state.delivery.address?.state) ?? 0
        : ship.price ?? 0
      breakdown.push({
        label: `Frete: ${ship.name}`,
        value: shippingFee,
      })
    }
  }

  const subtotal = basePrice + personalizationFee + extrasTotal
  const total = subtotal + shippingFee
  const deposit = Math.ceil(total * DEFAULT_DEPOSIT_RATE * 100) / 100
  const balance = Math.round((total - deposit) * 100) / 100

  return {
    subtotal,
    shippingFee,
    total,
    deposit,
    balance,
    breakdown,
  }
}
