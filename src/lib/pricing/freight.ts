/**
 * Frete dos Correios (PAC/SEDEX) por tabela própria, a partir do CEP de destino
 * e da UF. Não consulta os Correios: é uma estimativa fixa da loja.
 * Usado no wizard (exibição) e no servidor (calculatePrice), que nunca aceita o
 * valor de frete vindo do navegador.
 */

const ORIGIN_CEP = "13140735"

export function calculateCorreiosFreight(destinationCep: string, uf: string): {
  pac: { price: number; minDays: number; maxDays: number }
  sedex: { price: number; minDays: number; maxDays: number }
} {
  const originPrefix = Number(ORIGIN_CEP.slice(0, 5))
  const destinationPrefix = Number(destinationCep.slice(0, 5))
  const cepDistance = Number.isFinite(destinationPrefix)
    ? Math.abs(destinationPrefix - originPrefix)
    : 0
  const interiorSurcharge = cepDistance > 25000 ? 6 : cepDistance > 12000 ? 3 : 0

  if (uf === "SP") {
    const local = cepDistance <= 2500
    return {
      pac: { price: local ? 12.9 : 15.9, minDays: local ? 2 : 3, maxDays: local ? 4 : 5 },
      sedex: { price: local ? 24.9 : 28.9, minDays: 1, maxDays: local ? 2 : 3 },
    }
  }
  if (["RJ", "MG", "ES", "PR", "SC", "RS"].includes(uf)) {
    return {
      pac: { price: 17.9 + interiorSurcharge, minDays: 5, maxDays: 8 },
      sedex: { price: 32.9 + interiorSurcharge, minDays: 2, maxDays: 4 },
    }
  }
  if (["DF", "GO", "MT", "MS", "TO"].includes(uf)) {
    return {
      pac: { price: 21.9 + interiorSurcharge, minDays: 6, maxDays: 9 },
      sedex: { price: 38.9 + interiorSurcharge, minDays: 3, maxDays: 5 },
    }
  }
  return {
    pac: { price: 28.9 + interiorSurcharge, minDays: 7, maxDays: 12 },
    sedex: { price: 49.9 + interiorSurcharge, minDays: 4, maxDays: 7 },
  }
}

/** Opções de envio calculadas pela tabela acima (as demais usam o preço cadastrado). */
export function isCorreiosOption(name: string): boolean {
  return name === "PAC" || name === "SEDEX"
}

/**
 * Preço do frete para uma opção dos Correios, ou null se faltar CEP válido
 * (8 dígitos) ou UF (2 letras).
 */
export function correiosPrice(
  optionName: string,
  cep: string | null | undefined,
  uf: string | null | undefined
): number | null {
  if (!cep || !/^\d{8}$/.test(cep) || !uf || !/^[A-Z]{2}$/.test(uf)) return null
  const freight = calculateCorreiosFreight(cep, uf)
  return optionName === "SEDEX" ? freight.sedex.price : freight.pac.price
}
