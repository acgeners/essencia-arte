// SEC-18 (2026-12-22): as regras do segundo fator da administração
// (src/lib/auth/segundo-fator.ts). O fluxo no navegador e no banco:
// tests/e2e/painel-segundo-fator.mjs; o banco: supabase/tests/segundo_fator.sql.
import { describe, expect, it } from "vitest"
import {
  ROTA_DA_ATIVACAO, ROTA_DA_VERIFICACAO, declaracoesDoToken, entrouComSenhaHaPouco, estadoDoSegundoFator, nivelDoToken, rotaPendente,
} from "@/lib/auth/segundo-fator"
import { descricaoParaBuscadores } from "@/lib/catalogo/descricao"

const token = (declaracoes: object) =>
  ["e30", Buffer.from(JSON.stringify(declaracoes)).toString("base64url"), "assinatura"].join(".")

describe("segundo fator: o estado da sessão", () => {
  it("sem fator verificado: cadastrar (o não confirmado não conta), qualquer nível", () => {
    expect(estadoDoSegundoFator("aal1", [])).toBe("falta_cadastrar")
    expect(estadoDoSegundoFator(null, undefined)).toBe("falta_cadastrar")
    expect(estadoDoSegundoFator("aal1", [{ status: "unverified" }])).toBe("falta_cadastrar")
  })
  it("com fator verificado: aal2 entra; aal1 (ou sem nível) digita o código", () => {
    expect(estadoDoSegundoFator("aal2", [{ status: "verified" }])).toBe("verificado")
    expect(estadoDoSegundoFator("aal1", [{ status: "verified" }])).toBe("falta_verificar")
    expect(estadoDoSegundoFator(null, [{ status: "unverified" }, { status: "verified" }])).toBe("falta_verificar")
  })
  it("as telas de cada estado", () => {
    expect(rotaPendente("verificado")).toBeNull()
    expect(rotaPendente("falta_verificar")).toBe(ROTA_DA_VERIFICACAO)
    expect(rotaPendente("falta_cadastrar")).toBe(ROTA_DA_ATIVACAO)
  })
})

describe("segundo fator: o token", () => {
  it("nível e declarações lidos do token (base64url, com acentos)", () => {
    expect(nivelDoToken(token({ aal: "aal2", nome: "Ação" }))).toBe("aal2")
    expect(declaracoesDoToken(token({ aal: "aal1", nome: "Ação" }))?.nome).toBe("Ação")
    expect(nivelDoToken("sem-pontos")).toBeNull()
    expect(nivelDoToken("a.%%%.b")).toBeNull()
  })
  it("cadastro do primeiro fator só com a senha digitada há até 15 minutos", () => {
    const agora = Date.UTC(2026, 11, 22, 12, 0, 0)
    const s = (min: number) => Math.floor((agora - min * 60_000) / 1000)
    expect(entrouComSenhaHaPouco([{ method: "password", timestamp: s(1) }], agora)).toBe(true)
    expect(entrouComSenhaHaPouco([{ method: "password", timestamp: s(15) }], agora)).toBe(true)
    expect(entrouComSenhaHaPouco([{ method: "password", timestamp: s(16) }], agora)).toBe(false)
    // Uma sessão de abril, renovada desde então: o horário da senha não muda na renovação.
    expect(entrouComSenhaHaPouco([{ method: "password", timestamp: s(60 * 24 * 200) }], agora)).toBe(false)
    expect(entrouComSenhaHaPouco([{ method: "otp", timestamp: s(1) }], agora)).toBe(false)
    expect(entrouComSenhaHaPouco(["password"], agora)).toBe(false)
    expect(entrouComSenhaHaPouco(undefined, agora)).toBe(false)
  })
})

describe("descrição para os buscadores", () => {
  it("sem descrição: null (a página usa a frase geral); curta: numa linha", () => {
    expect(descricaoParaBuscadores("")).toBeNull()
    expect(descricaoParaBuscadores("  \n ")).toBeNull()
    expect(descricaoParaBuscadores("Caneta em resina.\n\nCom glitter.")).toBe("Caneta em resina. Com glitter.")
  })
  it("longa: cortada numa palavra, com reticências, até 160 caracteres", () => {
    const t = descricaoParaBuscadores("Palavra ".repeat(40))!
    expect(Array.from(t).length).toBeLessThanOrEqual(160)
    expect(t.endsWith("Palavra…")).toBe(true)
  })
})
