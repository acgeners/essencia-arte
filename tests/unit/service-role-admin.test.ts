// SEC-18 (2026-12-22): no painel, a service role é usada pelas imagens (envio,
// registro e limpeza, src/server/catalogo/imagens.ts), só dentro das ações de
// produto, e pela edição de fotografias com IA (o registro e a cota,
// src/server/ia/registro.ts), só na rota da ferramenta; sempre depois de requireAdmin. Quando requireAdmin recusa (inclusive quando
// o banco não confirma a sessão: tests/unit/require-admin.test.ts), nenhuma ação
// chega a criar o cliente da service role.
import { beforeEach, describe, expect, it, vi } from "vitest"

const chamadas = vi.hoisted(() => [] as string[])

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn((f: () => unknown) => {
    chamadas.push("after")
    return f()
  }),
}))
const autorizado = vi.hoisted(() => ({ sim: false }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => (autorizado.sim ? { supabase: {}, user: { id: "u1" } } : null)),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    chamadas.push("createAdminClient")
    throw new Error("a service role não devia ser usada sem a autorização")
  },
}))

const { createProduct, updateProduct, excluirProduto } = await import("@/app/(admin)/admin/produtos/actions")
const rotaIA = await import("@/app/api/admin/ia/fotos/route")

/** Um POST da própria origem, com o tamanho declarado (a rota confere os dois antes da sessão). */
function pedidoDaRota(origem = "http://localhost:3200") {
  const corpo = new FormData()
  corpo.set("modo", "estudio")
  corpo.set("paleta", "offwhite")
  corpo.set("chave", "1a000000-0000-4000-8000-00000000c4a1")
  corpo.set("foto", new File([JPEG], "foto.jpg", { type: "image/jpeg" }))
  const r = new Request("http://localhost:3200/api/admin/ia/fotos", { method: "POST", body: corpo, headers: { origin: origem, host: "localhost:3200" } })
  return new Request(r, { headers: { ...Object.fromEntries(r.headers), "content-length": "2000" } })
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
function formulario() {
  const f = new FormData()
  f.set("name", "Produto de teste")
  f.set("categoryId", "00000000-0000-4000-8000-000000000001")
  f.set("basePrice", "10")
  f.set("productionDaysMin", "1")
  f.set("productionDaysMax", "2")
  f.append("imageFiles", new File([JPEG], "foto.jpg", { type: "image/jpeg" }))
  return f
}

beforeEach(() => {
  chamadas.length = 0
  autorizado.sim = false
})

describe("service role no painel: só com a autorização do banco", () => {
  it("criar, editar e excluir produto recusam antes de enviar, registrar ou limpar imagens", async () => {
    const recusa = { success: false, error: "Acesso restrito a administradores." }
    expect(await createProduct(formulario())).toEqual(recusa)
    expect(await updateProduct("00000000-0000-4000-8000-000000000002", formulario())).toEqual(recusa)
    expect(await excluirProduto("00000000-0000-4000-8000-000000000002", 1)).toEqual(recusa)
    expect(chamadas).toEqual([])
  })
  it("a rota da edição com IA: sem a autorização, GET e POST recusam (401) antes de ler a configuração ou o registro", async () => {
    process.env.IA_FOTOS = "simulado"
    try {
      expect((await rotaIA.GET()).status).toBe(401)
      expect((await rotaIA.POST(pedidoDaRota())).status).toBe(401)
      expect(chamadas).toEqual([])
    } finally {
      delete process.env.IA_FOTOS
    }
  })
  it("a rota da edição com IA: POST de outra origem é recusado (403) antes até da sessão", async () => {
    autorizado.sim = true
    expect((await rotaIA.POST(pedidoDaRota("https://outro.site"))).status).toBe(403)
    expect(chamadas).toEqual([])
  })
  it("controle da rota: com a autorização e a ferramenta ligada, a cota chega à service role", async () => {
    autorizado.sim = true
    process.env.IA_FOTOS = "simulado"
    try {
      await rotaIA.GET()
      expect(chamadas).toContain("createAdminClient")
    } finally {
      delete process.env.IA_FOTOS
    }
  })
  it("controle: com a autorização, o mesmo formulário chega à service role (o teste acima detectaria o uso)", async () => {
    autorizado.sim = true
    await createProduct(formulario()).catch(() => null)
    expect(chamadas).toContain("createAdminClient")
  })
})
