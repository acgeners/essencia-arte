// Edição de fotografias com IA, ao salvar o produto (§5.7, ponto 4): o servidor
// reconhece as versões geradas pela impressão digital registrada na geração (ou pelo
// manifesto da OpenAI) e as grava como products/ia-<uuid>; a ordem da tela vale; o
// caminho fica ligado à geração só depois da gravação. Banco e Storage simulados.
import { createHash } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"

const sim = vi.hoisted(() => ({
  enviados: [] as string[],
  conhecidas: [] as string[],
  consultas: 0,
  erroDaConsulta: false,
  ligados: [] as { conta: string; sha: string; caminho: string }[],
  imagensSalvas: null as string[] | null,
  erroDoSalvar: null as null | { code: string; message: string },
  ligada: true,
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }))
vi.mock("@/server/auth", () => ({
  NAO_AUTORIZADO: { success: false, error: "Acesso restrito a administradores." },
  requireAdmin: vi.fn(async () => ({
    user: { id: "conta-1" },
    supabase: {
      rpc: async (funcao: string, args: { p_dados: { images: string[] } }) => {
        expect(funcao).toBe("salvar_produto")
        sim.imagensSalvas = args.p_dados.images
        return sim.erroDoSalvar ? { data: null, error: sim.erroDoSalvar } : { data: "produto-1", error: null }
      },
    },
  })),
}))
vi.mock("@/server/ia/configuracao", async (original) => ({
  ...(await original<typeof import("@/server/ia/configuracao")>()),
  ferramentaDasFotosLigada: () => sim.ligada,
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (funcao: string, args: Record<string, unknown>) => {
      if (funcao === "ia_impressoes_conhecidas") {
        sim.consultas++
        if (sim.erroDaConsulta) return { data: null, error: { code: "42883", message: "função inexistente" } }
        return { data: (args.p_sha256 as string[]).filter((s) => sim.conhecidas.includes(s)), error: null }
      }
      if (funcao === "ia_registrar_caminho") {
        sim.ligados.push({ conta: args.p_conta as string, sha: args.p_sha256 as string, caminho: args.p_caminho as string })
        return { data: true, error: null }
      }
      throw new Error(`rpc inesperada: ${funcao}`)
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
    storage: {
      from: () => ({
        upload: async (caminho: string) => (sim.enviados.push(caminho), { data: { path: caminho }, error: null }),
        getPublicUrl: (caminho: string) => ({ data: { publicUrl: `https://exemplo.invalid/storage/v1/object/public/essencia_arte/${caminho}` } }),
      }),
    },
  }),
}))

const { updateProduct, createProduct } = await import("@/app/(admin)/admin/produtos/actions")

const webp = (...extra: number[]) => new Uint8Array([...Buffer.from("RIFF"), 12, 0, 0, 0, ...Buffer.from("WEBP"), ...Buffer.from("VP8 "), 2, 0, 0, 0, ...extra])
const COMUM = webp(1, 1)
const GERADA = webp(2, 2)
const shaDe = (b: Uint8Array) => createHash("sha256").update(b).digest("hex")
/** Um WebP com o bloco C2PA que cita a OpenAI (como os resultados da prova). */
const COM_MANIFESTO = (() => {
  const dados = Buffer.from("jumb c2pa OpenAI")
  return new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), ...Buffer.from("VP8 "), 2, 0, 0, 0, 3, 3, ...Buffer.from("C2PA"), dados.length, 0, 0, 0, ...dados])
})()

function formulario(arquivos: Uint8Array[], existentes: string[], ordem: string[]) {
  const f = new FormData()
  f.set("name", "Produto")
  f.set("categoryId", "00000000-0000-4000-8000-000000000001")
  f.set("basePrice", "10")
  f.set("productionDaysMin", "1")
  f.set("productionDaysMax", "2")
  f.set("versaoPersonalizacao", "1")
  for (const u of existentes) f.append("existingImageUrls", u)
  for (const [i, b] of arquivos.entries()) f.append("imageFiles", new File([b as BlobPart], `nova-${i}.webp`, { type: "image/webp" }))
  for (const o of ordem) f.append("ordemImagens", o)
  return f
}
const nome = (url: string) => url.replace(/^.*\/essencia_arte\//, "")

beforeEach(() => {
  Object.assign(sim, { enviados: [], conhecidas: [], consultas: 0, erroDaConsulta: false, ligados: [], imagensSalvas: null, erroDoSalvar: null, ligada: true })
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("salvar o produto com versões geradas", () => {
  it("a gerada (impressão digital conhecida) vai como products/ia-...; a comum, com o nome comum; a ordem da tela vale; o caminho fica ligado à geração", async () => {
    sim.conhecidas = [shaDe(GERADA)]
    const r = await updateProduct("produto-1", formulario([GERADA, COMUM], ["https://x/a.webp", "https://x/b.webp"], ["existente", "nova", "existente", "nova"]))
    expect(r).toEqual({ success: true })
    expect(sim.enviados[0]).toMatch(/^products\/ia-[0-9a-f-]{36}\.webp$/)
    expect(sim.enviados[1]).toMatch(/^products\/[0-9a-f-]{36}\.webp$/)
    expect(sim.imagensSalvas?.map((u) => (u.startsWith("https://x/") ? u : nome(u)))).toEqual(["https://x/a.webp", sim.enviados[0], "https://x/b.webp", sim.enviados[1]])
    expect(sim.ligados).toEqual([{ conta: "conta-1", sha: shaDe(GERADA), caminho: sim.enviados[0] }])
  })
  it("sem a ordem (app anterior), as novas vão para o fim, como antes", async () => {
    await updateProduct("produto-1", formulario([COMUM], ["https://x/a.webp"], []))
    expect(sim.imagensSalvas?.map((u) => (u.startsWith("https://x/") ? u : "nova"))).toEqual(["https://x/a.webp", "nova"])
  })
  it("o manifesto da OpenAI, sem geração registrada: ia- também, mas sem ligar a nenhuma geração", async () => {
    await createProduct(formulario([COM_MANIFESTO], [], ["nova"]))
    expect(sim.enviados[0]).toMatch(/^products\/ia-/)
    expect(sim.ligados).toEqual([])
  })
  it("o nome do arquivo que vem do navegador não conta (ia-alguma-coisa.webp de um arquivo comum)", async () => {
    const f = formulario([], [], ["nova"])
    f.append("imageFiles", new File([COMUM as BlobPart], "ia-falsa.webp", { type: "image/webp" }))
    await createProduct(f)
    expect(sim.enviados[0]).toMatch(/^products\/[0-9a-f-]{36}\.webp$/)
  })
  it("falha ao consultar o registro: salva assim mesmo, com o nome comum", async () => {
    sim.conhecidas = [shaDe(GERADA)]
    sim.erroDaConsulta = true
    expect(await updateProduct("produto-1", formulario([GERADA], [], ["nova"]))).toEqual({ success: true })
    expect(sim.enviados[0]).toMatch(/^products\/[0-9a-f-]{36}\.webp$/)
  })
  it("ferramenta desligada: o registro nem é consultado (pode não existir no banco); o manifesto continua valendo", async () => {
    sim.ligada = false
    await createProduct(formulario([GERADA, COM_MANIFESTO], [], ["nova", "nova"]))
    expect(sim.consultas).toBe(0)
    expect(sim.enviados[0]).toMatch(/^products\/[0-9a-f-]{36}\.webp$/)
    expect(sim.enviados[1]).toMatch(/^products\/ia-/)
  })
  it("gravação recusada: nada é ligado à geração", async () => {
    sim.conhecidas = [shaDe(GERADA)]
    sim.erroDoSalvar = { code: "EA009", message: "versão" }
    expect(await updateProduct("produto-1", formulario([GERADA], [], ["nova"]))).toMatchObject({ success: false })
    expect(sim.ligados).toEqual([])
  })
})
