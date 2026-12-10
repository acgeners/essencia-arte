import { describe, expect, it } from "vitest"
import { correiosPrice } from "@/lib/pricing/freight"
import { deliveryProblem, isCorreiosDelivery, shippingFee } from "@/lib/delivery"
import { addressProblem } from "@/lib/address"
import { ID, entregaCorreios, formasDeEnvio, retirada } from "../fixtures/catalogo"

describe("correiosPrice (tabela própria, por CEP e UF)", () => {
  it("SP perto da loja (Paulínia): PAC R$ 12,90 e SEDEX R$ 24,90", () => {
    expect(correiosPrice("PAC", "13140735", "SP")).toBe(12.9)
    expect(correiosPrice("SEDEX", "13140735", "SP")).toBe(24.9)
  })

  it("SP longe da loja (capital): PAC R$ 15,90", () => {
    expect(correiosPrice("PAC", "01310100", "SP")).toBe(15.9)
  })

  it("Sul/Sudeste fora de SP, com acréscimo por distância de CEP", () => {
    expect(correiosPrice("PAC", "20040002", "RJ")).toBe(17.9) // 20040 - 13140 < 12000
    expect(correiosPrice("PAC", "90010000", "RS")).toBe(23.9) // distância > 25000: +6
  })

  it("Centro-Oeste e demais regiões", () => {
    expect(correiosPrice("SEDEX", "70040010", "DF")).toBe(44.9) // 38,90 + 6
    expect(correiosPrice("PAC", "40020000", "BA")).toBe(34.9) // 28,90 + 6
  })

  it("CEP ou UF inválidos não têm preço", () => {
    expect(correiosPrice("PAC", "1314073", "SP")).toBeNull()
    expect(correiosPrice("PAC", "13140-735", "SP")).toBeNull()
    expect(correiosPrice("PAC", "13140735", "sp")).toBeNull()
    expect(correiosPrice("PAC", "13140735", null)).toBeNull()
    expect(correiosPrice("PAC", null, "SP")).toBeNull()
  })
})

describe("shippingFee e deliveryProblem (entrega da sacola)", () => {
  it("PAC usa a tabela e ignora o preço cadastrado e o frete vindo do navegador", () => {
    const entrega = entregaCorreios({
      shippingQuote: { optionId: ID.pac, name: "PAC", price: 0.01, minDays: 1, maxDays: 1 },
    })
    expect(shippingFee(entrega, formasDeEnvio)).toBe(12.9)
  })

  it("a regra vem da opção escolhida, e não de delivery.type (que vem do navegador)", () => {
    expect(shippingFee({ ...entregaCorreios(), type: "pickup" }, formasDeEnvio)).toBe(12.9)
    expect(isCorreiosDelivery({ ...retirada, type: "correios" }, formasDeEnvio)).toBe(false)
  })

  it("retirada usa o preço cadastrado (R$ 0)", () => {
    expect(shippingFee(retirada, formasDeEnvio)).toBe(0)
    expect(deliveryProblem(retirada, formasDeEnvio)).toBeNull()
  })

  it("sem forma de envio, ou com uma que não existe", () => {
    expect(shippingFee({ ...retirada, shippingOptionId: null }, formasDeEnvio)).toBeNull()
    expect(deliveryProblem({ ...retirada, shippingOptionId: "nao-existe" }, formasDeEnvio)).toBe("Escolha a forma de entrega.")
  })

  it("Correios exige CEP válido e endereço completo", () => {
    expect(deliveryProblem(entregaCorreios(), formasDeEnvio)).toBeNull()
    expect(deliveryProblem(entregaCorreios({ cep: "123" }), formasDeEnvio)).toBe("Informe um CEP válido para calcular o frete.")
    expect(deliveryProblem(entregaCorreios({ numero: " " }), formasDeEnvio)).toBe(
      "Informe o número do endereço de entrega (ou S/N)."
    )
    expect(deliveryProblem(entregaCorreios({ address: null }), formasDeEnvio)).toBe("Informe um CEP válido para calcular o frete.")
  })
})

describe("addressProblem", () => {
  const ok = { zipCode: "13140735", street: "Rua A", number: "1", complement: "", district: "Centro", city: "Paulínia", state: "SP" }

  it("endereço completo passa", () => {
    expect(addressProblem(ok)).toBeNull()
  })

  it("cada campo obrigatório", () => {
    expect(addressProblem({ ...ok, zipCode: "1314073" })).toBe("Informe um CEP válido.")
    expect(addressProblem({ ...ok, state: "XX1" })).toBe("Informe um CEP válido.")
    expect(addressProblem({ ...ok, street: "  " })).toBe("Informe a rua do endereço de entrega.")
    expect(addressProblem({ ...ok, district: "" })).toBe("Informe o bairro do endereço de entrega.")
  })

  it("limites de tamanho", () => {
    expect(addressProblem({ ...ok, street: "x".repeat(201) })).toBe("Endereço de entrega longo demais.")
    expect(addressProblem({ ...ok, number: "1".repeat(21) })).toBe("Endereço de entrega longo demais.")
  })
})
