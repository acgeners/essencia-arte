// HIG-17: a linha de base nunca grava por cima de um arquivo existente nem da
// referência da comparação (scripts/arquivo-novo.mjs, usado por
// scripts/linha-de-base.mjs). Sem ler produção: o "existe" é simulado.
import { describe, expect, it } from "vitest"
import { arquivoNovo } from "../../scripts/arquivo-novo.mjs"

const PASTA = "/tmp/backups"
const CRIADO = "2026-12-14T17:05:42.123Z"
const nome = (sufixo = "") => `${PASTA}/linha-de-base-2026-12-14-17-05-42${sufixo}.json`

describe("arquivoNovo (HIG-17)", () => {
  it("nome com a data até os segundos", () => {
    expect(arquivoNovo(PASTA, "linha-de-base", CRIADO, { existe: () => false })).toBe(nome())
  })

  it("dois registros no mesmo minuto, em segundos diferentes, têm nomes diferentes", () => {
    const a = arquivoNovo(PASTA, "linha-de-base", "2026-12-14T17:05:01.000Z", { existe: () => false })
    const b = arquivoNovo(PASTA, "linha-de-base", "2026-12-14T17:05:59.000Z", { existe: () => false })
    expect(a).not.toBe(b)
  })

  it("arquivo existente no mesmo segundo: recebe um sufixo, nunca o mesmo nome", () => {
    const existentes = new Set([nome(), nome("-2")])
    expect(arquivoNovo(PASTA, "linha-de-base", CRIADO, { existe: (c) => existentes.has(c) })).toBe(nome("-3"))
  })

  it("a referência da comparação nunca é o arquivo novo, mesmo que o teste de existência falhe", () => {
    expect(arquivoNovo(PASTA, "linha-de-base", CRIADO, { referencia: nome(), existe: () => false })).toBe(nome("-2"))
    // referência relativa, apontando para o mesmo arquivo
    const relativa = `${PASTA}/../backups/linha-de-base-2026-12-14-17-05-42.json`
    expect(arquivoNovo(PASTA, "linha-de-base", CRIADO, { referencia: relativa, existe: () => false })).toBe(nome("-2"))
  })
})
