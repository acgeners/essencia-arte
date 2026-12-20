// Onda 3, complemento 1 (docs/MELHORIAS-PAINEL.md §8.2): a limpeza das imagens
// na dúvida preserva o arquivo. Banco e Storage simulados; a fila de verdade e o
// gatilho estão em supabase/tests/situacao.sql; o fluxo no navegador, em
// tests/e2e/painel-situacao.mjs.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { destinoDosEnvios } from "@/lib/catalogo/imagens"

type Linha = { caminho: string; motivo: string; tentativas: number; ultimo_erro?: string | null }
const sim = vi.hoisted(() => ({
  fila: [] as Linha[],
  /** As imagens dos produtos em cada leitura (a 2ª é a conferência depois da remoção). */
  leiturasDosProdutos: [] as string[][][],
  removidos: [] as string[][],
  erroDoStorage: null as null | { message: string },
  apagadas: [] as string[],
  atualizadas: [] as [string, unknown][],
  falhaDosProdutos: false,
}))
const url = (c: string) => `https://x.supabase.co/storage/v1/object/public/essencia_arte/${c}`

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(tabela: string) {
      let acao: "ler" | "apagar" | "atualizar" = "ler"
      let valor: unknown = null
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        upsert: async () => ({ error: null }),
        delete: () => ((acao = "apagar"), q),
        update: (v: unknown) => ((acao = "atualizar"), (valor = v), q),
        eq: async (_c: string, v: string) => {
          if (acao === "apagar") sim.apagadas.push(v)
          if (acao === "atualizar") sim.atualizadas.push([v, valor])
          return { error: null }
        },
        then: (ok: (r: unknown) => unknown) => {
          if (tabela === "imagens_descartadas") return Promise.resolve({ data: sim.fila, error: null }).then(ok)
          if (sim.falhaDosProdutos) return Promise.resolve({ data: null, error: { code: "57014" } }).then(ok)
          const imagens = sim.leiturasDosProdutos.shift() ?? []
          return Promise.resolve({ data: imagens.map((images) => ({ images })), error: null }).then(ok)
        },
      }
      return q
    },
    storage: {
      from: () => ({
        remove: async (caminhos: string[]) => {
          sim.removidos.push(caminhos)
          return sim.erroDoStorage ? { data: null, error: sim.erroDoStorage } : { data: caminhos.map((name) => ({ name })), error: null }
        },
      }),
    },
  }),
}))

const { limparImagensDescartadas } = await import("@/server/catalogo/imagens")

beforeEach(() => {
  Object.assign(sim, { fila: [], leiturasDosProdutos: [], removidos: [], erroDoStorage: null, apagadas: [], atualizadas: [], falhaDosProdutos: false })
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("o que fazer com os arquivos enviados (pelo resultado da gravação)", () => {
  it("gravou: ficam no produto; recusa definitiva: podem sair; dúvida: ficam, como possíveis órfãos", () => {
    expect(destinoDosEnvios(null, false)).toBe("no_produto")
    expect(destinoDosEnvios({ code: "EA009" }, false)).toBe("envio_sem_gravacao")
    expect(destinoDosEnvios({ code: "23514" }, false)).toBe("envio_sem_gravacao")
    expect(destinoDosEnvios({ code: "22023", hint: "sem_imagem" }, false)).toBe("envio_sem_gravacao")
    // Sem código do banco (rede, tempo esgotado), conexão perdida ou exceção: pode ter gravado.
    expect(destinoDosEnvios({ code: "", message: "fetch failed" }, false)).toBe("envio_incerto")
    expect(destinoDosEnvios({ code: "08006" }, false)).toBe("envio_incerto")
    expect(destinoDosEnvios({ code: "PGRST001" }, false)).toBe("envio_incerto")
    expect(destinoDosEnvios(null, true)).toBe("envio_incerto")
  })
})

describe("limpeza da fila (na dúvida, o arquivo fica)", () => {
  it("remove só o que nenhum produto usa; o usado sai da fila sem remover; o incerto nunca é removido", async () => {
    sim.fila = [
      { caminho: "products/a.webp", motivo: "retirada", tentativas: 0 },
      { caminho: "products/b.webp", motivo: "produto_excluido", tentativas: 0 },
      { caminho: "products/c.webp", motivo: "envio_incerto", tentativas: 0 },
    ]
    // b é usado por outro produto (referência compartilhada).
    sim.leiturasDosProdutos = [[[url("products/b.webp"), url("Canetas/manual.jpeg")]], [[url("products/b.webp")]]]
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([["products/a.webp"]])
    expect(sim.apagadas.sort()).toEqual(["products/a.webp", "products/b.webp"])
    expect(sim.apagadas).not.toContain("products/c.webp")
    expect(r).toEqual({ removidas: 1, emUso: 1, mantidas: 1, falha: null })
  })

  it("o incerto que passou a ser usado (o salvamento tinha gravado) só sai da fila", async () => {
    sim.fila = [{ caminho: "products/c.webp", motivo: "envio_incerto", tentativas: 0 }]
    sim.leiturasDosProdutos = [[[url("products/c.webp")]]]
    await limparImagensDescartadas()
    expect(sim.removidos).toEqual([])
    expect(sim.apagadas).toEqual(["products/c.webp"])
  })

  it("falha do Storage: nada sai da fila; a linha guarda a tentativa e o erro", async () => {
    sim.fila = [{ caminho: "products/a.webp", motivo: "retirada", tentativas: 2 }]
    sim.leiturasDosProdutos = [[[]]]
    sim.erroDoStorage = { message: "indisponível" }
    const r = await limparImagensDescartadas()
    expect(sim.apagadas).toEqual([])
    expect(sim.atualizadas).toEqual([["products/a.webp", { tentativas: 3, ultimo_erro: "storage: indisponível" }]])
    expect(r.falha).toBe("storage")
  })

  it("referência nova depois da remoção: registrada como erro na fila, não apagada da fila", async () => {
    sim.fila = [{ caminho: "products/a.webp", motivo: "retirada", tentativas: 0 }]
    sim.leiturasDosProdutos = [[[]], [[url("products/a.webp")]]]
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([["products/a.webp"]])
    expect(sim.apagadas).toEqual([])
    expect(sim.atualizadas).toEqual([["products/a.webp", { ultimo_erro: "referencia_apos_remocao" }]])
    expect(r.falha).toBe("referencia_apos_remocao")
  })

  it("sem conseguir ler os produtos, nada é removido nem sai da fila", async () => {
    sim.fila = [{ caminho: "products/a.webp", motivo: "retirada", tentativas: 0 }]
    sim.falhaDosProdutos = true
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([])
    expect(sim.apagadas).toEqual([])
    expect(r.falha).toBe("leitura dos produtos")
  })
})
