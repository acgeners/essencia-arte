import { describe, expect, it } from "vitest"
import { calculateOrderTotals, calculatePrice } from "@/lib/pricing/calculate"
import { PERSONALIZATION_FEE } from "@/lib/constants"
import { ID, catalogo, peca } from "../fixtures/catalogo"

describe("calculatePrice (preço de uma peça, sem frete)", () => {
  it("só o modelo: preço base", () => {
    const p = calculatePrice(peca(), catalogo)
    expect(p.subtotal).toBe(12)
    expect(p.shippingFee).toBe(0)
    expect(p.total).toBe(12)
    expect(p.deposit).toBe(6)
  })

  it("personalização com nome soma a taxa", () => {
    expect(calculatePrice(peca({ nome: "Ana" }), catalogo).subtotal).toBe(12 + PERSONALIZATION_FEE)
  })

  it("personalização ligada sem nome não cobra", () => {
    expect(calculatePrice(peca({ nome: "" }), catalogo).subtotal).toBe(12)
  })

  it("COE-23 (regressão): nome só com espaços não cobra a taxa", () => {
    expect(calculatePrice(peca({ nome: "   " }), catalogo).subtotal).toBe(12)
    expect(calculatePrice(peca({ nome: " Ana " }), catalogo).subtotal).toBe(12 + PERSONALIZATION_FEE)
  })

  it("cores e glitter não têm custo", () => {
    const p = calculatePrice(
      peca({ secondaryId: ID.corAzul, glitterId: ID.glitterPrata, tasselColorId: ID.tasselBranco }),
      catalogo
    )
    expect(p.subtotal).toBe(12)
  })

  it("adicionais somam o preço do catálogo", () => {
    const p = calculatePrice(peca({ extras: [ID.pompom, ID.folhaOuro] }), catalogo)
    expect(p.subtotal).toBe(12 + 3 + 4.25)
    // Bloco F: o detalhamento é por campo da configuração (cores grátis; adicionais somados).
    expect(p.breakdown).toEqual([
      { label: "Caneta Teste", value: 12 },
      { label: "Cores", value: 0 },
      { label: "Adicionais", value: 7.25 },
    ])
  })

  it("tudo junto: modelo + nome + adicionais", () => {
    const p = calculatePrice(peca({ productId: ID.chaveiro, nome: "Bia", extras: [ID.extraSoChaveiro, ID.pompom] }), catalogo)
    expect(p.subtotal).toBe(15.5 + 2 + 2 + 3)
    expect(p.deposit).toBe(11.25)
    expect(p.balance).toBe(11.25)
  })

  it("adicional fora do catálogo é ignorado no preço (quem recusa é a validação do servidor)", () => {
    expect(calculatePrice(peca({ extras: ["nao-existe"] }), catalogo).subtotal).toBe(12)
  })

  it("produto fora do catálogo vale 0 (o servidor recusa antes; ver checkout.test.ts)", () => {
    expect(calculatePrice(peca({ productId: "nao-existe" }), catalogo).subtotal).toBe(0)
  })
})

describe("calculateOrderTotals (soma das peças + um frete; entrada de 50%)", () => {
  it("caso real do teste de 09/12: R$ 24,00 + frete R$ 12,90", () => {
    expect(calculateOrderTotals(24, 12.9)).toEqual({
      subtotal: 24,
      shippingFee: 12.9,
      total: 36.9,
      deposit: 18.45,
      balance: 18.45,
    })
  })

  it("total ímpar em centavos: a entrada arredonda para cima no centavo", () => {
    expect(calculateOrderTotals(1.1, 0)).toMatchObject({ total: 1.1, deposit: 0.55, balance: 0.55 })
    expect(calculateOrderTotals(0.01, 0)).toMatchObject({ total: 0.01, deposit: 0.01, balance: 0 })
    expect(calculateOrderTotals(39.9, 0)).toMatchObject({ deposit: 19.95, balance: 19.95 })
    expect(calculateOrderTotals(10.05, 0)).toMatchObject({ deposit: 5.03, balance: 5.02 })
  })

  it("COE-17: de R$ 0,01 a R$ 2.000,00, entrada = metade arredondada para cima e entrada + restante = total", () => {
    for (let cents = 1; cents <= 200_000; cents++) {
      const t = calculateOrderTotals(cents / 100, 0)
      const deposit = Math.round(t.deposit * 100)
      const balance = Math.round(t.balance * 100)
      if (deposit !== Math.ceil(cents / 2) || deposit + balance !== cents || t.total * 100 - cents > 1e-6) {
        throw new Error(`falhou em ${cents} centavos: ${JSON.stringify(t)}`)
      }
    }
  })

  it("frete entra no total e na entrada", () => {
    expect(calculateOrderTotals(12, 28.9)).toMatchObject({ total: 40.9, deposit: 20.45, balance: 20.45 })
  })
})
