// Catálogo (COE-31, COE-32) e imagens do Storage (HIG-21).
// O fluxo no navegador está em tests/e2e/painel-catalogo.mjs; a regra do banco,
// em supabase/tests/catalogo.sql e tests/concorrencia/catalogo.mjs.
import { afterEach, describe, expect, it, vi } from "vitest"
import { CATEGORIA_COM_PRODUTOS, PRODUTO_COM_PEDIDOS, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"

describe("mensagens do catálogo (COE-32): a recusa do banco em português, sem o texto técnico", () => {
  const silenciar = () => vi.spyOn(console, "error").mockImplementation(() => {})
  afterEach(() => vi.restoreAllMocks())

  it("produto com pedido e categoria com produto (chave estrangeira)", () => {
    silenciar()
    const fk = { code: "23503", message: 'update or delete on table "products" violates foreign key constraint "order_items_product_id_fkey"' }
    expect(mensagemDoCatalogo(fk, "excluir_produto")).toBe(PRODUTO_COM_PEDIDOS)
    expect(mensagemDoCatalogo(fk, "excluir_categoria")).toBe(CATEGORIA_COM_PRODUTOS)
  })

  it("nome repetido, prazo inválido, permissão e erro desconhecido", () => {
    silenciar()
    expect(mensagemDoCatalogo({ code: "23505" }, "salvar_categoria")).toMatch(/Já existe uma categoria/)
    expect(mensagemDoCatalogo({ code: "23514" }, "salvar_produto")).toMatch(/Prazo inválido/)
    // F4a: a regra da cor da amostra tem mensagem própria (e não "fora do permitido").
    expect(mensagemDoCatalogo({ code: "23514", message: 'new row for relation "options" violates check constraint "options_cor_obrigatoria"' }, "salvar_opcao"))
      .toMatch(/Escolha a cor da amostra/)
    expect(mensagemDoCatalogo({ code: "42501" }, "salvar_opcao")).toMatch(/Sem permissão/)
    expect(mensagemDoCatalogo({ code: "XX000", message: "internal" }, "salvar_estoque")).toMatch(/Nada foi alterado/)
    expect(mensagemDoCatalogo(null, "excluir_produto")).toMatch(/Nada foi alterado/)
  })

  it("nenhuma mensagem repete o texto do banco nem registra mais que o código", () => {
    const log = silenciar()
    const msg = mensagemDoCatalogo({ code: "23503", message: "violates foreign key constraint", details: "Key (id)=(...)" }, "excluir_produto")
    expect(msg).not.toMatch(/violates|foreign key|constraint/i)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/violates|Key \(id\)/)
  })
})

describe("imagens do Storage (HIG-21): só o Supabase configurado; IP local só quando ele é local", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })
  const config = async () => (await import("../../next.config")).default.images!

  it("Supabase local: libera http://127.0.0.1:54321 e o IP local (otimizador do Next)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321")
    const i = await config()
    expect(i.remotePatterns).toEqual([{ protocol: "http", hostname: "127.0.0.1", port: "54321", pathname: "/storage/v1/object/public/**" }])
    expect(i.dangerouslyAllowLocalIP).toBe(true)
  })

  it("produção: só o host do projeto, sem IP local (mais estreito que *.supabase.co)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co")
    const i = await config()
    expect(i.remotePatterns).toEqual([{ protocol: "https", hostname: "abcdefghijklmnopqrst.supabase.co", port: "", pathname: "/storage/v1/object/public/**" }])
    expect(i.dangerouslyAllowLocalIP).toBe(false)
  })

  it("sem a variável: o padrão anterior (*.supabase.co), sem IP local", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "")
    const i = await config()
    expect(i.remotePatterns).toEqual([{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }])
    expect(i.dangerouslyAllowLocalIP).toBe(false)
  })
})
