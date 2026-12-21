// COE-40 (regressão; era bug conhecido desde 2026-12-15, achado pelo test:vitrine):
// o termo da busca é texto. %, _ e \ são escapados; * sai, porque o PostgREST o
// troca por % e não tem escape para ele (conferido no PostgREST local, 2026-12-21).
// O teste de bug conhecido tinha parado de rodar o caminho certo: a onda 3 pôs o
// filtro da situação (.eq) na consulta, e o falso banco não o tinha.
import { describe, expect, it, vi } from "vitest"
import { padraoDaBusca } from "@/lib/catalogo/busca"

const consulta = vi.hoisted(() => ({ padrao: "", filtros: [] as Array<[string, unknown]>, chamadas: 0 }))
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(f: T) => f }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      consulta.chamadas++
      const q = {
        select: () => q,
        ilike: (_c: string, p: string) => ((consulta.padrao = p), q),
        eq: (c: string, v: unknown) => (consulta.filtros.push([c, v]), q),
        order: async () => ({ data: [], error: null }),
      }
      return q
    },
  }),
}))
const { searchProducts } = await import("@/server/queries/catalog")

describe("padraoDaBusca (COE-40)", () => {
  it.each([
    ["caneta", "%caneta%"],
    ["  caneta  ", "%caneta%"],
    ["%", "%\\%%"],
    ["_", "%\\_%"],
    ["50%_off", "%50\\%\\_off%"],
    ["a\\b", "%a\\\\b%"],
    ["can*eta", "%caneta%"],
  ])("%j vira %j", (termo, esperado) => {
    expect(padraoDaBusca(termo)).toBe(esperado)
  })

  it.each(["", "   ", "*", " ** "])("%j: nada a buscar", (termo) => {
    expect(padraoDaBusca(termo)).toBeNull()
  })
})

describe("searchProducts usa o padrão escapado", () => {
  it("o termo vai escapado para o ilike, só com produtos da loja", async () => {
    consulta.filtros = []
    await searchProducts("%_")
    expect(consulta.padrao).toBe("%\\%\\_%")
    expect(consulta.filtros).toContainEqual(["situacao", "publicado"])
  })

  it("só curingas (*): devolve vazio sem consultar o banco", async () => {
    const antes = consulta.chamadas
    expect(await searchProducts("*")).toEqual([])
    expect(consulta.chamadas).toBe(antes)
  })
})
