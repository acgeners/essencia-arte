import type { PriceCalculation } from "@/types/domain"
import { DEFAULT_DEPOSIT_RATE } from "@/lib/constants"
import type { FullCatalog } from "@/server/queries/catalog"
import { avaliarPeca } from "@/lib/montagem/peca"

/**
 * Preço de uma peça, sem frete: a entrega é escolhida uma vez para a compra
 * inteira, na sacola (COE-13; ver calculateOrderTotals). Bloco F: base + texto
 * preenchido + escolhas feitas, pela configuração do produto (motor), em centavos
 * inteiros; toda escolha cobra o próprio preço (C4). Função pura: roda no
 * navegador para exibir e no servidor, que recalcula tudo ao fechar o pedido.
 * Aceita peça nova (respostas) e de antes (campos fixos).
 */
export function calculatePrice(peca: unknown, catalog: Pick<FullCatalog, "products" | "opcoes">): PriceCalculation {
  const a = avaliarPeca(peca, catalog)
  if (!a.ok) {
    const base = a.produto?.basePrice ?? 0
    return { ...calculateOrderTotals(base, 0), breakdown: a.produto ? [{ label: a.produto.name, value: base }] : [] }
  }
  const breakdown = [
    { label: a.produto.name, value: a.preco.baseCentavos / 100 },
    ...a.preco.porCampo.map((c) => ({ label: c.rotulo, value: c.centavos / 100 })),
  ]
  return { ...calculateOrderTotals(a.preco.totalCentavos / 100, 0), breakdown }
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
