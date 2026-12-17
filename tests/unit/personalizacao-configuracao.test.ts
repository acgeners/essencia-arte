import { describe, expect, it } from "vitest"
import { CASOS, TIPOS, padrao } from "../fixtures/personalizacao/casos.mjs"
import { configuracaoValida, ehPreco, ehTexto, problemasDaConfiguracao, tamanhoComoNoBanco } from "@/lib/montagem/configuracao"

// Os mesmos casos rodam na função do banco (tests/compat/personalizacao-paridade.mjs).
describe("validação da configuração de personalização (casos compartilhados com o banco)", () => {
  for (const [nome, doc, esperado] of CASOS as [string, unknown, string[]][]) {
    it(nome, () => {
      expect([...problemasDaConfiguracao(doc, TIPOS)].sort()).toEqual([...esperado].sort())
    })
  }
})

describe("peças da validação", () => {
  it("preço pela escrita decimal, sem erro de ponto flutuante", () => {
    expect(ehPreco(0.29)).toBe(true)
    expect(ehPreco(0.1 + 0.2)).toBe(false) // 0.30000000000000004
    expect(ehPreco(1.005)).toBe(false)
    expect(ehPreco(-0)).toBe(true)
    expect(ehPreco(Number.NaN)).toBe(false)
    expect(ehPreco(Number.POSITIVE_INFINITY)).toBe(false)
  })
  it("texto: vazio é só espaço (U+0020); controles e separadores de linha recusados", () => {
    expect(ehTexto("   ", 1, 10)).toBe(false)
    expect(ehTexto(" ", 1, 10)).toBe(true)
    expect(ehTexto("a\u0000b", 1, 10)).toBe(false)
    expect(ehTexto("a\u0085b", 1, 10)).toBe(false)
    expect(ehTexto("a\u2029b", 1, 10)).toBe(false)
  })
  it("tamanho igual ao length(jsonb::text) do Postgres", () => {
    expect(tamanhoComoNoBanco({ a: 1, b: [true, null, "x"] })).toBe('{"a": 1, "b": [true, null, "x"]}'.length)
    expect(tamanhoComoNoBanco({})).toBe(2)
    expect(tamanhoComoNoBanco([])).toBe(2)
  })
  it("configuracaoValida devolve o documento válido e null para o inválido ou de formato desconhecido", () => {
    expect(configuracaoValida(padrao(), TIPOS)).not.toBeNull()
    expect(configuracaoValida({ ...padrao(), formato: 2 }, TIPOS)).toBeNull()
  })
})
