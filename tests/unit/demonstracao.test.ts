// Modo demonstração (portfólio, 2026-12-15): as travas centrais. A compra e a
// simulação estão em checkout.test.ts; a trava do banco, em supabase/tests/demonstracao.sql.
import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { ATRIBUTO_MODO, emDemonstracao } from "@/lib/demonstracao"
import { PIX_EM_DEMONSTRACAO, conferirConfiguracaoPix } from "@/lib/pix"
import { buildWhatsAppUrl, customerWhatsAppUrl, storeWhatsAppUrl, whatsappUrl } from "@/lib/whatsapp"

const supabase = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn() }))
/** Pedido antigo, aguardando pagamento, com o PIX gravado (como o painel o lê). */
const pedidoGravado = vi.hoisted(() => ({
  id: "00000000-0000-4000-8000-000000000001",
  code: "PED-TESTE234",
  status: "pending_payment",
  pix_copia_e_cola: "00020101021226...6304ABCD",
  pix_txid: "PEDTESTE234",
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: supabase,
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ maybeSingle: async () => ({ data: { ...pedidoGravado }, error: null }) }) }) }),
    }),
  }),
}))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const { signup } = await import("@/app/(public)/minha-conta/actions")
const { getOrderById } = await import("@/server/queries/orders")

const PIX_VALIDO = { PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "Essencia e Arte", PIX_MERCHANT_CITY: "PAULINIA" }

afterEach(() => {
  vi.unstubAllEnvs()
  supabase.signUp.mockReset()
})

// Os valores conferidos nos dois regimes: a ausência, os vazios, o "0" (com espaços)
// e valores digitados errado.
const DIGITADOS_ERRADO = ["1", " 1", "true", "sim", "false", "on", "00", "não"]

describe("emDemonstracao em desenvolvimento e nos testes (next dev, Vitest)", () => {
  it("só a ausência, \"\" ou \"0\" deixam a loja vender: os testes locais exercitam o fluxo comercial", () => {
    expect(process.env.NODE_ENV).not.toBe("production")
    for (const v of [undefined, "", "0", " 0 ", "  "]) expect(emDemonstracao({ MODO_DEMONSTRACAO: v })).toBe(false)
    // Valor digitado errado nunca reabre as compras.
    for (const v of DIGITADOS_ERRADO) expect(emDemonstracao({ MODO_DEMONSTRACAO: v })).toBe(true)
  })
  it("no servidor, sem argumento, lê MODO_DEMONSTRACAO em tempo de execução", () => {
    expect(emDemonstracao()).toBe(false)
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    expect(emDemonstracao()).toBe(true)
  })
})

describe("HIG-20, seguro por padrão: num build de produção (Vercel, prévias, next start), só \"0\" habilita a loja", () => {
  it("sem a variável, vazia ou com qualquer valor que não seja \"0\": demonstração", () => {
    vi.stubEnv("NODE_ENV", "production")
    for (const v of [undefined, "", "  ", ...DIGITADOS_ERRADO]) expect(emDemonstracao({ MODO_DEMONSTRACAO: v })).toBe(true)
    for (const v of ["0", " 0 "]) expect(emDemonstracao({ MODO_DEMONSTRACAO: v })).toBe(false)
  })
  it("o mesmo pelo caminho sem argumento (process.env em tempo de execução)", () => {
    vi.stubEnv("NODE_ENV", "production")
    expect(process.env.MODO_DEMONSTRACAO).toBeUndefined()
    expect(emDemonstracao()).toBe(true)
    vi.stubEnv("MODO_DEMONSTRACAO", "")
    expect(emDemonstracao()).toBe(true)
    vi.stubEnv("MODO_DEMONSTRACAO", "0")
    expect(emDemonstracao()).toBe(false)
  })
  it("o PIX decide como a compra: publicado e sem a variável, nenhum PIX, mesmo com a chave válida", () => {
    vi.stubEnv("NODE_ENV", "production")
    expect(conferirConfiguracaoPix({ ...PIX_VALIDO }).ok).toBe(false)
    expect(conferirConfiguracaoPix({ ...PIX_VALIDO, MODO_DEMONSTRACAO: "" }).ok).toBe(false)
    expect(conferirConfiguracaoPix({ ...PIX_VALIDO, MODO_DEMONSTRACAO: "0" }).ok).toBe(true)
  })
  it("o nome antigo (com o prefixo NEXT_PUBLIC_) não tem mais efeito, em nenhum regime", () => {
    // Em desenvolvimento, ele não liga a demonstração...
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "1")
    expect(emDemonstracao()).toBe(false)
    expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: "1" })).toBe(false)
    // ...e, publicado, não habilita a loja.
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("NEXT_PUBLIC_MODO_DEMONSTRACAO", "0")
    expect(emDemonstracao()).toBe(true)
    expect(emDemonstracao({ NEXT_PUBLIC_MODO_DEMONSTRACAO: "0" })).toBe(true)
  })
})

describe("HIG-20: uma fonte só (o servidor decide; o navegador segue o <html>)", () => {
  /** Simula o navegador: um <html> com (ou sem) o atributo gravado pelo servidor. */
  function noNavegador(atributo: string | null, fn: () => void) {
    const g = globalThis as Record<string, unknown>
    g.window = {}
    g.document = { documentElement: { getAttribute: (n: string) => (n === ATRIBUTO_MODO ? atributo : null) } }
    try {
      fn()
    } finally {
      delete g.window
      delete g.document
    }
  }

  it("o navegador segue a decisão do servidor, mesmo com a variável dizendo o contrário", () => {
    noNavegador("1", () => expect(emDemonstracao()).toBe(true)) // o incidente: build sem a variável
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    noNavegador("0", () => expect(emDemonstracao()).toBe(false)) // o inverso: a variável dizendo o contrário
  })

  it("no navegador, sem o atributo, na dúvida, demonstração", () => {
    noNavegador(null, () => expect(emDemonstracao()).toBe(true))
  })

  it("ninguém menciona o nome antigo, e ninguém lê MODO_DEMONSTRACAO direto (só src/lib/demonstracao.ts, pela constante)", () => {
    const arquivos: string[] = []
    const varrer = (d: string) => {
      for (const n of readdirSync(d)) {
        const c = join(d, n)
        if (statSync(c).isDirectory()) varrer(c)
        else if (/\.(ts|tsx|js|mjs)$/.test(n)) arquivos.push(c)
      }
    }
    varrer(join(process.cwd(), "src"))
    const antigo = /NEXT_PUBLIC_MODO_DEMONSTRACAO/g
    const novo = /process\.env(\.MODO_DEMONSTRACAO|\[\s*["']MODO_DEMONSTRACAO)/
    expect(arquivos.length).toBeGreaterThan(50)
    const comAntigo = arquivos.map((f) => [f.replace(process.cwd() + "/", ""), (readFileSync(f, "utf8").match(antigo) ?? []).length] as const).filter(([, n]) => n > 0)
    expect(comAntigo).toEqual([])
    expect(arquivos.filter((f) => novo.test(readFileSync(f, "utf8")))).toEqual([])
  })

  it("o layout raiz grava a decisão do servidor no <html>", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8")
    expect(layout).toMatch(/\[ATRIBUTO_MODO\]:\s*emDemonstracao\(\)\s*\?\s*"1"\s*:\s*"0"/)
  })
})

describe("PIX: nenhum é gerado na demonstração", () => {
  it("com a chave válida, a configuração vale fora da demonstração", () => {
    expect(conferirConfiguracaoPix(PIX_VALIDO).ok).toBe(true)
  })
  it("na demonstração, a configuração falha de propósito, mesmo com a chave válida", () => {
    expect(conferirConfiguracaoPix({ ...PIX_VALIDO, MODO_DEMONSTRACAO: "1" })).toEqual({
      ok: false,
      problemas: [PIX_EM_DEMONSTRACAO],
      avisos: [],
    })
  })
})

describe("WhatsApp: nenhuma conversa é aberta na demonstração", () => {
  it("fora dela, os links abrem o WhatsApp", () => {
    expect(whatsappUrl("5511999999999", "oi")).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?/)
  })
  it("na demonstração, todos os links (loja, cliente e mensagens prontas) levam à página da demonstração", () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    for (const url of [
      whatsappUrl("5511999999999", "oi"),
      storeWhatsAppUrl("Olá"),
      customerWhatsAppUrl("(11) 98765-4321", "Seu pedido"),
      buildWhatsAppUrl("(11) 98765-4321", "pending_payment", "Cliente", "PED-TESTE234"),
    ]) {
      expect(url).toBe("/demonstracao#whatsapp")
    }
  })
})

describe("cadastro: desativado na demonstração", () => {
  const form = () => {
    const f = new FormData()
    f.set("name", "Pessoa Real")
    f.set("email", "pessoa@example.com")
    f.set("password", "senha-segura")
    return f
  }
  it("na demonstração, recusa no servidor sem chamar o Auth", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    expect(await signup(form())).toEqual({ error: expect.stringContaining("demonstração") })
    expect(supabase.signUp).not.toHaveBeenCalled()
  })
  it("fora dela, o cadastro segue para o Auth", async () => {
    supabase.signUp.mockResolvedValue({ error: null })
    supabase.signInWithPassword.mockResolvedValue({ error: null })
    await signup(form())
    expect(supabase.signUp).toHaveBeenCalledTimes(1)
  })
})

describe("painel: o PIX gravado não sai do servidor na demonstração", () => {
  it("fora da demonstração, o pedido vem com o PIX gravado", async () => {
    expect(await getOrderById("00000000-0000-4000-8000-000000000001")).toMatchObject({ pix_copia_e_cola: pedidoGravado.pix_copia_e_cola })
  })
  it("na demonstração, o PIX gravado vem vazio (o txid fica, para a conferência)", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    const pedido = await getOrderById("00000000-0000-4000-8000-000000000002")
    expect(pedido).toMatchObject({ pix_copia_e_cola: null, pix_txid: "PEDTESTE234", code: "PED-TESTE234" })
    expect(JSON.stringify(pedido)).not.toContain("000201")
  })
})
