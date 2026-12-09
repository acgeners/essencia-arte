/**
 * Entrega da compra (COE-13): escolhida uma vez, na sacola, para todos os
 * itens. Mesmas regras na sacola (exibição) e no servidor (que recalcula tudo).
 */

import { addressProblem, deliveryAddress } from "@/lib/address"
import { correiosPrice, isCorreiosOption } from "@/lib/pricing/freight"

export type DeliveryType = "pickup" | "correios" | "transportadora"

export interface DeliveryQuote {
  optionId: string
  name: string
  price: number
  minDays: number
  maxDays: number
}

export interface Delivery {
  type: DeliveryType | null
  shippingOptionId: string | null
  cep: string
  /** Só para exibir prazo e valor: o servidor nunca usa o frete daqui. */
  shippingQuote: DeliveryQuote | null
  address: {
    street: string
    number: string
    complement: string
    district: string
    city: string
    state: string
  } | null
}

export const EMPTY_DELIVERY: Delivery = {
  type: null,
  shippingOptionId: null,
  cep: "",
  shippingQuote: null,
  address: null,
}

/** Forma de envio cadastrada (options do tipo "shipping"). */
export interface ShippingOption {
  id: string
  name: string
  price: number
}

/** Máximo de itens numa compra (o banco recusa acima disso). */
export const MAX_ITEMS_PER_ORDER = 20

/**
 * Frete da entrega escolhida. PAC/SEDEX pela tabela, a partir do CEP e da UF;
 * as demais pelo preço cadastrado. A regra vem da opção escolhida, e não de
 * delivery.type, que também vem do navegador. null se falta escolher a forma
 * de envio ou se o CEP não permite calcular.
 */
export function shippingFee(delivery: Delivery, options: ShippingOption[]): number | null {
  const ship = options.find((s) => s.id === delivery.shippingOptionId)
  if (!ship) return null
  if (isCorreiosOption(ship.name)) {
    return correiosPrice(ship.name, delivery.cep, delivery.address?.state)
  }
  return ship.price ?? 0
}

/** O que falta para fechar a entrega, ou null se estiver tudo certo. */
export function deliveryProblem(delivery: Delivery, options: ShippingOption[]): string | null {
  const ship = options.find((s) => s.id === delivery.shippingOptionId)
  if (!ship) return "Escolha a forma de entrega."
  if (isCorreiosOption(ship.name)) {
    if (correiosPrice(ship.name, delivery.cep, delivery.address?.state) === null) {
      return "Informe um CEP válido para calcular o frete."
    }
    // Envio pelos Correios precisa do endereço completo (COE-9).
    return addressProblem(deliveryAddress(delivery))
  }
  return null
}

/** Envio pelos Correios (o único que leva endereço no pedido). */
export function isCorreiosDelivery(delivery: Delivery, options: ShippingOption[]): boolean {
  const ship = options.find((s) => s.id === delivery.shippingOptionId)
  return !!ship && isCorreiosOption(ship.name)
}
