// COE-40 (achado pelo teste da vitrine, HIG-25, 2026-12-15): a busca passa o
// termo para o ilike sem escapar % e _, que viram curingas. Buscar "%" devolve
// todos os produtos. "passed" = o bug continua aberto (ver README desta pasta).
import { describe, expect, it, vi } from "vitest"

const ilike = vi.hoisted(() => ({ padrao: "" }))
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(f: T) => f }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const q = {
        select: () => q,
        ilike: (_c: string, p: string) => ((ilike.padrao = p), q),
        order: async () => ({ data: [], error: null }),
      }
      return q
    },
  }),
}))
const { searchProducts } = await import("@/server/queries/catalog")

describe("COE-40: a busca trata % e _ como curingas", () => {
  it("o termo vai para o ilike sem escape", async () => {
    await searchProducts("%_")
    expect(ilike.padrao).toBe("%%_%") // o certo seria "%\\%\\_%"
  })
})
