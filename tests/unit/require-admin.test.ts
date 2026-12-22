// SEC-18 (2026-12-22): o app segue o banco (is_admin(), 20261228000002) na
// administração (src/lib/auth/sessao.ts e src/server/auth.ts). O nível que o app
// lê vem do próprio token, que continua aal2 quando o Auth rebaixa a sessão ou
// quando o fator dela some; o banco confere a sessão atual. As telas passam a
// pedir o código, e requireAdmin não deixa a ação seguir.
import { beforeEach, describe, expect, it, vi } from "vitest"

const token = (declaracoes: object) =>
  ["e30", Buffer.from(JSON.stringify(declaracoes)).toString("base64url"), "assinatura"].join(".")

const estado = vi.hoisted(() => ({
  aal: "aal2" as string,
  papel: "admin" as string | undefined,
  fatores: [{ status: "verified" }] as { status: string }[],
  rpc: { data: true as unknown, error: null as unknown },
  chamadas: [] as string[],
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: token({ aal: estado.aal }) } } }),
      getUser: async () => ({ data: { user: { id: "u1", app_metadata: { role: estado.papel }, factors: estado.fatores } }, error: null }),
    },
    rpc: async (nome: string) => {
      estado.chamadas.push(nome)
      return estado.rpc
    },
  }),
}))

import { lerAdministracao, requireAdmin } from "@/server/auth"

beforeEach(() => {
  estado.aal = "aal2"
  estado.papel = "admin"
  estado.fatores = [{ status: "verified" }]
  estado.rpc = { data: true, error: null }
  estado.chamadas = []
})

describe("requireAdmin: a palavra final é a do banco", () => {
  it("sessão verificada e o banco confirma: segue", async () => {
    const r = await requireAdmin()
    expect(r?.user.id).toBe("u1")
    expect(estado.chamadas).toEqual(["is_admin"])
  })
  it("token aal2, mas o banco recusa (sessão encerrada, rebaixada ou sem o fator): não segue", async () => {
    estado.rpc = { data: false, error: null }
    expect(await requireAdmin()).toBeNull()
  })
  it("erro ao consultar o banco: não segue", async () => {
    estado.rpc = { data: null, error: { message: "falha de rede" } }
    expect(await requireAdmin()).toBeNull()
  })
  it("sem o segundo fator nesta sessão, ou sem o papel: recusa antes de consultar o banco", async () => {
    estado.aal = "aal1"
    expect(await requireAdmin()).toBeNull()
    estado.aal = "aal2"
    estado.fatores = []
    expect(await requireAdmin()).toBeNull()
    estado.fatores = [{ status: "verified" }]
    estado.papel = undefined
    expect(await requireAdmin()).toBeNull()
    expect(estado.chamadas).toEqual([])
  })
})

describe("as telas seguem o banco", () => {
  it("token aal2, mas o banco recusa: o painel pede o código (falta_verificar)", async () => {
    estado.rpc = { data: false, error: null }
    const r = await lerAdministracao()
    expect(r?.estado).toBe("falta_verificar")
    expect(r?.administracaoNoBanco).toBe(false)
  })
  it("o banco confirma: verificado", async () => {
    const r = await lerAdministracao()
    expect(r?.estado).toBe("verificado")
    expect(r?.administracaoNoBanco).toBe(true)
  })
  it("falha ao consultar o banco: as telas seguem o token, mas sem a confirmação (as ações param)", async () => {
    estado.rpc = { data: null, error: { message: "falha de rede" } }
    const r = await lerAdministracao()
    expect(r?.estado).toBe("verificado")
    expect(r?.administracaoNoBanco).toBe(false)
  })
  it("sessão aal1: não consulta o banco (o código já é pedido)", async () => {
    estado.aal = "aal1"
    expect((await lerAdministracao())?.estado).toBe("falta_verificar")
    expect(estado.chamadas).toEqual([])
  })
})
