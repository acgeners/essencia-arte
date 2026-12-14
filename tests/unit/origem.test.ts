// Item 39b: origem da conexão (cabeçalho por hospedagem, normalização, HMAC).
import { describe, expect, it } from "vitest"
import { configuracaoDaOrigem, ipNormalizado, origemDaRequisicao } from "@/lib/checkout/origem"

const SEGREDO = "s".repeat(32)
const cab = (h: Record<string, string>) => new Headers(h)

describe("configuração", () => {
  it("na Vercel, o x-forwarded-for; fora dela, só o cabeçalho configurado; sem segredo próprio, desligada", () => {
    expect(configuracaoDaOrigem({ VERCEL: "1", ORIGEM_HMAC_SEGREDO: SEGREDO })).toMatchObject({ ok: true, cabecalho: "x-forwarded-for" })
    expect(configuracaoDaOrigem({ ORIGEM_CABECALHO: "CF-Connecting-IP", ORIGEM_HMAC_SEGREDO: SEGREDO })).toMatchObject({ ok: true, cabecalho: "cf-connecting-ip" })
    const fora = configuracaoDaOrigem({ ORIGEM_HMAC_SEGREDO: SEGREDO })
    expect(fora.ok).toBe(false) // hospedagem desconhecida: nunca confiar no x-forwarded-for
    const semSegredo = configuracaoDaOrigem({ VERCEL: "1", ORIGEM_HMAC_SEGREDO: "curto" })
    expect(semSegredo).toMatchObject({ ok: false })
    expect(JSON.stringify(semSegredo)).not.toContain("curto") // não expõe o valor
  })
})

describe("IP normalizado", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    [" 203.0.113.7 , 10.0.0.1", "203.0.113.7"], // o primeiro da lista
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:0db8:0001:0002::/64"],
    ["2001:db8:1:2::9", "2001:0db8:0001:0002::/64"], // o mesmo prefixo /64
    ["[2001:db8::1]", "2001:0db8:0000:0000::/64"],
    ["", null],
    ["não é ip", null],
    ["999.1.1.1", null],
  ])("%s → %s", (entrada, esperado) => {
    expect(ipNormalizado(entrada)).toBe(esperado)
  })
})

describe("origem da requisição", () => {
  const env = { VERCEL: "1", ORIGEM_HMAC_SEGREDO: SEGREDO }
  it("HMAC estável por IP (e por prefixo /64), diferente por segredo; nunca devolve o IP", () => {
    const a = origemDaRequisicao(cab({ "x-forwarded-for": "203.0.113.7" }), env)
    const b = origemDaRequisicao(cab({ "x-forwarded-for": "203.0.113.7" }), env)
    const c = origemDaRequisicao(cab({ "x-forwarded-for": "203.0.113.8" }), env)
    const d = origemDaRequisicao(cab({ "x-forwarded-for": "203.0.113.7" }), { ...env, ORIGEM_HMAC_SEGREDO: "t".repeat(32) })
    expect(a).toMatchObject({ situacao: "ok", hash: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(a.hash).toBe(b.hash)
    expect(a.hash).not.toBe(c.hash)
    expect(a.hash).not.toBe(d.hash)
    expect(JSON.stringify(a)).not.toContain("203.0.113")
    const v6a = origemDaRequisicao(cab({ "x-forwarded-for": "2001:db8:1:2::9" }), env)
    const v6b = origemDaRequisicao(cab({ "x-forwarded-for": "2001:db8:1:2:ffff::1" }), env)
    expect(v6a.hash).toBe(v6b.hash)
  })
  it("sem configuração ou sem IP: o motivo, sem hash", () => {
    expect(origemDaRequisicao(cab({ "x-forwarded-for": "203.0.113.7" }), { ORIGEM_HMAC_SEGREDO: SEGREDO })).toEqual({ situacao: "sem_configuracao", hash: null })
    expect(origemDaRequisicao(cab({}), env)).toEqual({ situacao: "sem_ip", hash: null })
    expect(origemDaRequisicao(cab({ "x-forwarded-for": "lixo" }), env)).toEqual({ situacao: "sem_ip", hash: null })
  })
  it("fora da Vercel, um x-forwarded-for escrito pelo cliente é ignorado: vale só o cabeçalho configurado", () => {
    const r = origemDaRequisicao(cab({ "x-forwarded-for": "1.2.3.4" }), { ORIGEM_CABECALHO: "cf-connecting-ip", ORIGEM_HMAC_SEGREDO: SEGREDO })
    expect(r).toEqual({ situacao: "sem_ip", hash: null })
  })
})

describe("diagnóstico da origem: desligado por padrão, token assinado e com prazo", () => {
  const env = { ORIGEM_HMAC_SEGREDO: SEGREDO }
  const agora = 1_800_000_000_000
  it("aceita só token assinado com o segredo e com prazo futuro de até 30 min", async () => {
    const { assinaturaDiagnostico, diagnosticoAutorizado } = await import("@/lib/checkout/origem")
    const ate = agora + 10 * 60_000
    expect(diagnosticoAutorizado(String(ate), assinaturaDiagnostico(SEGREDO, ate), agora, env)).toBe(true)
    expect(diagnosticoAutorizado(null, null, agora, env)).toBe(false) // sem token: desligado
    expect(diagnosticoAutorizado(String(ate), assinaturaDiagnostico("t".repeat(32), ate), agora, env)).toBe(false) // outro segredo
    expect(diagnosticoAutorizado(String(agora - 1), assinaturaDiagnostico(SEGREDO, agora - 1), agora, env)).toBe(false) // vencido
    const longe = agora + 31 * 60_000
    expect(diagnosticoAutorizado(String(longe), assinaturaDiagnostico(SEGREDO, longe), agora, env)).toBe(false) // prazo longo demais
    expect(diagnosticoAutorizado(String(ate + 1), assinaturaDiagnostico(SEGREDO, ate), agora, env)).toBe(false) // prazo adulterado
    expect(diagnosticoAutorizado(String(ate), assinaturaDiagnostico(SEGREDO, ate), agora, {})).toBe(false) // sem segredo: sempre desligado
  })
})
