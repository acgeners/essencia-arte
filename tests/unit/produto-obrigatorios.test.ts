// Onda 1b, item 4: os campos obrigatórios do produto, com a mesma regra na tela e
// no servidor (src/lib/catalogo/produto.ts).
import { describe, expect, it } from "vitest"
import { mensagemDosErros, normalizarDescricao, validarProduto } from "@/lib/catalogo/produto"

const valido = { nome: "Caneta", preco: "12,50", prazoMinimo: "3", prazoMaximo: "5", categoria: "cat1" }

describe("produto: campos obrigatórios", () => {
  it("válido: nome sem os espaços das pontas, preço em reais, prazos inteiros, categoria", () => {
    expect(validarProduto({ ...valido, nome: "  Caneta Nome  " })).toEqual({
      ok: true,
      dados: { name: "Caneta Nome", base_price: 12.5, production_days_min: 3, production_days_max: 5, category_id: "cat1", descricao: "" },
    })
    expect(validarProduto({ ...valido, prazoMinimo: "4", prazoMaximo: "4" }).ok).toBe(true)
  })

  it("nome vazio ou só com espaços: recusado (antes, \"   \" passava no servidor)", () => {
    for (const nome of ["", "   ", null, undefined]) {
      expect(validarProduto({ ...valido, nome })).toEqual({ ok: false, erros: { nome: "Dê um nome ao produto." } })
    }
  })

  it("preço: vazio, zero, negativo e texto recusados (COE-36), com a mensagem sem o \"Nada foi alterado\"", () => {
    for (const preco of ["", "0", "0,00", "-1", "12abc"]) {
      const r = validarProduto({ ...valido, preco })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.erros.preco).not.toMatch(/Nada foi alterado/)
    }
  })

  it("prazos: inteiros a partir de 1, máximo igual ou maior que o mínimo (antes, \"3,5\" virava 3)", () => {
    expect(validarProduto({ ...valido, prazoMinimo: "0" })).toMatchObject({ ok: false, erros: { prazoMinimo: expect.any(String) } })
    expect(validarProduto({ ...valido, prazoMinimo: "3.5" })).toMatchObject({ ok: false, erros: { prazoMinimo: expect.any(String) } })
    expect(validarProduto({ ...valido, prazoMinimo: "" })).toMatchObject({ ok: false, erros: { prazoMinimo: expect.any(String) } })
    expect(validarProduto({ ...valido, prazoMinimo: "6", prazoMaximo: "5" })).toEqual({
      ok: false, erros: { prazoMaximo: "Prazo máximo: um número inteiro de dias úteis, igual ou maior que o mínimo." },
    })
  })

  it("categoria: obrigatória; imagens, personalização e entrega não são pedidas", () => {
    expect(validarProduto({ ...valido, categoria: "" })).toEqual({ ok: false, erros: { categoria: "Escolha a categoria." } })
  })

  it("vários erros de uma vez, numa mensagem para o servidor na ordem da tela", () => {
    const r = validarProduto({ nome: " ", preco: "0", prazoMinimo: "1", prazoMaximo: "1", categoria: "" })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(Object.keys(r.erros)).toEqual(["nome", "preco", "categoria"])
      expect(mensagemDosErros(r.erros)).toMatch(/^Dê um nome ao produto\. .* Escolha a categoria\. Nada foi alterado\.$/)
    }
  })

  it("descrição (2026-12-22): opcional, normalizada e com até 1.000 caracteres contados como no banco", () => {
    expect(validarProduto({ ...valido, descricao: "  Caneta em resina.\r\n\r\n\r\nCom glitter.  " })).toMatchObject({
      ok: true, dados: { descricao: "Caneta em resina.\n\nCom glitter." },
    })
    expect(validarProduto({ ...valido, descricao: "a".repeat(1000) }).ok).toBe(true)
    // 1.000 emojis: 2.000 unidades UTF-16, mas 1.000 caracteres (como char_length no Postgres).
    expect(validarProduto({ ...valido, descricao: "🌸".repeat(1000) }).ok).toBe(true)
    expect(validarProduto({ ...valido, descricao: "a".repeat(1001) })).toEqual({
      ok: false, erros: { descricao: "A descrição pode ter até 1.000 caracteres (tem 1.001)." },
    })
  })

  it("descrição: separadores U+2028/U+2029 e caracteres de controle viram quebra de linha ou espaço", () => {
    expect(normalizarDescricao("Linha 1\u2028Linha 2\u2029\tFim\u0000")).toBe("Linha 1\nLinha 2\nFim")
    expect(normalizarDescricao(null)).toBe("")
    expect(normalizarDescricao("   ")).toBe("")
  })
})
