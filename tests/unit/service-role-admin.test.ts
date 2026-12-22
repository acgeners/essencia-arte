// SEC-18 (2026-12-22): no painel, só as imagens usam a service role (envio,
// registro e limpeza, src/server/catalogo/imagens.ts), e só dentro das ações de
// produto, depois de requireAdmin. Quando requireAdmin recusa (inclusive quando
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
  it("controle: com a autorização, o mesmo formulário chega à service role (o teste acima detectaria o uso)", async () => {
    autorizado.sim = true
    await createProduct(formulario()).catch(() => null)
    expect(chamadas).toContain("createAdminClient")
  })
})
