import type { ValoresCentavos, ValoresExibidos } from "@/lib/checkout/tipos"

/** Reais (com no máximo 2 casas) em centavos inteiros. */
export function centavos(reais: number): number {
  return Math.round(reais * 100)
}

/** Totais de calculateOrderTotals (em reais) em centavos. */
export function valoresEmCentavos(t: {
  subtotal: number
  shippingFee: number
  total: number
  deposit: number
  balance: number
}): ValoresCentavos {
  return {
    subtotal: centavos(t.subtotal),
    frete: centavos(t.shippingFee),
    total: centavos(t.total),
    entrada: centavos(t.deposit),
    saldo: centavos(t.balance),
  }
}

/** O que a tela mostra (o saldo não aparece na confirmação). */
export function exibidos(v: ValoresCentavos): ValoresExibidos {
  return { subtotal: v.subtotal, frete: v.frete, total: v.total, entrada: v.entrada }
}

/** As condições mostradas ao cliente batem com as calculadas pelo servidor? */
export function mesmosValores(a: ValoresExibidos, b: ValoresExibidos): boolean {
  return a.subtotal === b.subtotal && a.frete === b.frete && a.total === b.total && a.entrada === b.entrada
}
