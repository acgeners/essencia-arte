/**
 * Endereço de entrega (COE-9): mesmas regras na sacola, no servidor, na
 * mensagem de WhatsApp e no painel.
 */

export interface ShippingAddress {
  zipCode: string
  street: string
  number: string
  complement: string
  district: string
  city: string
  state: string
}

/** As 27 unidades da federação (LAY-6: o estado era texto livre). */
export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const

export function isUF(value: string): boolean {
  return (UFS as readonly string[]).includes(value)
}

/** Tamanho máximo de cada campo (o servidor recusa acima disso). */
export const ADDRESS_MAX = {
  street: 200,
  number: 20,
  complement: 100,
  district: 100,
  city: 100,
} as const

/**
 * O que falta ou está errado no endereço, ou null se estiver completo.
 * Rua, número e bairro são digitados (ou corrigidos) pelo cliente; CEP, cidade
 * e UF vêm da consulta do CEP.
 */
export function addressProblem(a: Partial<ShippingAddress> | null | undefined): string | null {
  if (!a || !/^\d{8}$/.test(a.zipCode ?? "")) return "Informe um CEP válido."
  if (!a.city?.trim() || !/^[A-Z]{2}$/.test(a.state ?? "")) return "Informe um CEP válido."
  if (!a.street?.trim()) return "Informe a rua do endereço de entrega."
  if (!a.number?.trim()) return "Informe o número do endereço de entrega (ou S/N)."
  if (!a.district?.trim()) return "Informe o bairro do endereço de entrega."
  for (const field of Object.keys(ADDRESS_MAX) as (keyof typeof ADDRESS_MAX)[]) {
    if ((a[field]?.trim().length ?? 0) > ADDRESS_MAX[field]) {
      return "Endereço de entrega longo demais."
    }
  }
  return null
}

/** O endereço guardado na entrega da sacola (CEP fica à parte, em delivery.cep). */
export function deliveryAddress(delivery: {
  cep: string
  address: Omit<ShippingAddress, "zipCode"> | null
}): ShippingAddress | null {
  return delivery.address ? { zipCode: delivery.cep, ...delivery.address } : null
}

export function formatZipCode(zip: string | null | undefined): string {
  const d = (zip ?? "").replace(/\D/g, "")
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** "Rua X, 12, apto 3 — Centro, Paulínia/SP — CEP 13140-735" */
export function formatAddress(a: Partial<ShippingAddress>): string {
  const line1 = [a.street, a.number, a.complement].map((v) => v?.trim()).filter(Boolean).join(", ")
  const cityUf = [a.city?.trim(), a.state?.trim()].filter(Boolean).join("/")
  const line2 = [a.district?.trim(), cityUf].filter(Boolean).join(", ")
  const zip = a.zipCode ? `CEP ${formatZipCode(a.zipCode)}` : ""
  return [line1, line2, zip].filter(Boolean).join(" — ")
}
