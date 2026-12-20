// Onda 3, limpeza das imagens (docs/MELHORIAS-PAINEL.md §8.2 e §8.10): na dúvida,
// o arquivo fica. O que pode sair é decidido no banco (reservar_imagens_para_remocao,
// sob a trava da versão do catálogo; o gatilho recusa referência a caminho reservado
// ou removido: supabase/tests/situacao.sql e tests/concorrencia/situacao.mjs). Aqui,
// com banco e Storage simulados, o que o servidor faz com a reserva.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { destinoDosEnvios } from "@/lib/catalogo/imagens"

const sim = vi.hoisted(() => ({
  reservadas: [] as { caminho: string; tentativas: number }[],
  erroDaReserva: null as null | { code: string; message: string },
  removidos: [] as string[][],
  erroDoStorage: null as null | { message: string },
  storageLanca: false,
  erroDaLapide: null as null | { code: string; message: string },
  atualizacoes: [] as { valores: Record<string, unknown>; onde: string | string[] }[],
}))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (funcao: string) => {
      expect(funcao).toBe("reservar_imagens_para_remocao")
      return sim.erroDaReserva ? { data: null, error: sim.erroDaReserva } : { data: sim.reservadas, error: null }
    },
    from: (tabela: string) => {
      expect(tabela).toBe("imagens_descartadas")
      return {
        update: (valores: Record<string, unknown>) => ({
          eq: async (_c: string, v: string) => (sim.atualizacoes.push({ valores, onde: v }), { error: null }),
          in: async (_c: string, v: string[]) => (sim.atualizacoes.push({ valores, onde: v }), { error: sim.erroDaLapide }),
        }),
      }
    },
    storage: {
      from: () => ({
        remove: async (caminhos: string[]) => {
          sim.removidos.push(caminhos)
          if (sim.storageLanca) throw new TypeError("fetch failed")
          return sim.erroDoStorage ? { data: null, error: sim.erroDoStorage } : { data: caminhos.map((name) => ({ name })), error: null }
        },
      }),
    },
  }),
}))

const { limparImagensDescartadas } = await import("@/server/catalogo/imagens")

beforeEach(() => {
  Object.assign(sim, { reservadas: [], erroDaReserva: null, removidos: [], erroDoStorage: null, storageLanca: false, erroDaLapide: null, atualizacoes: [] })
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

describe("limpeza da fila: só o que o banco reservou sai, e fica a lápide", () => {
  it("nada reservado: nada removido", async () => {
    expect(await limparImagensDescartadas()).toEqual({ removidas: 0, falha: null })
    expect(sim.removidos).toEqual([])
    expect(sim.atualizacoes).toEqual([])
  })

  it("reservados: removidos do Storage e marcados como removidos (lápide)", async () => {
    sim.reservadas = [{ caminho: "products/a.webp", tentativas: 0 }, { caminho: "products/b.webp", tentativas: 1 }]
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([["products/a.webp", "products/b.webp"]])
    expect(sim.atualizacoes).toHaveLength(1)
    expect(sim.atualizacoes[0]!.onde).toEqual(["products/a.webp", "products/b.webp"])
    expect(sim.atualizacoes[0]!.valores).toMatchObject({ ultimo_erro: null })
    expect(typeof sim.atualizacoes[0]!.valores.removida_em).toBe("string")
    expect(r).toEqual({ removidas: 2, falha: null })
  })

  it("falha da reserva: nada removido", async () => {
    sim.erroDaReserva = { code: "55P03", message: "lock timeout" }
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([])
    expect(r.falha).toBe("reserva: 55P03")
  })

  // Resultado incerto (a remoção pode ter acontecido sem a resposta): a reserva FICA,
  // e a referência ao caminho continua recusada pelo banco; nada de lápide.
  it("erro devolvido pelo Storage: a reserva fica (não volta a null), com a tentativa e o erro; sem lápide", async () => {
    sim.reservadas = [{ caminho: "products/a.webp", tentativas: 2 }]
    sim.erroDoStorage = { message: "indisponível" }
    const r = await limparImagensDescartadas()
    expect(sim.atualizacoes).toEqual([{ valores: { tentativas: 3, ultimo_erro: "storage: indisponível" }, onde: "products/a.webp" }])
    expect(sim.atualizacoes.some((a) => "reservada_em" in a.valores || "removida_em" in a.valores)).toBe(false)
    expect(r).toEqual({ removidas: 0, falha: "storage" })
  })

  it("falha de comunicação com o Storage (exceção): a reserva fica, com a tentativa e o erro; sem lápide", async () => {
    sim.reservadas = [{ caminho: "products/a.webp", tentativas: 0 }, { caminho: "products/b.webp", tentativas: 4 }]
    sim.storageLanca = true
    const r = await limparImagensDescartadas()
    expect(sim.atualizacoes).toEqual([
      { valores: { tentativas: 1, ultimo_erro: "storage: fetch failed" }, onde: "products/a.webp" },
      { valores: { tentativas: 5, ultimo_erro: "storage: fetch failed" }, onde: "products/b.webp" },
    ])
    expect(r).toEqual({ removidas: 0, falha: "storage" })
  })

  it("removidos sem a lápide gravada: a reserva continua (a referência segue recusada) e a falha é informada", async () => {
    sim.reservadas = [{ caminho: "products/a.webp", tentativas: 0 }]
    sim.erroDaLapide = { code: "08006", message: "conexão" }
    const r = await limparImagensDescartadas()
    expect(sim.removidos).toEqual([["products/a.webp"]])
    expect(r).toEqual({ removidas: 1, falha: "lapide" })
  })
})
