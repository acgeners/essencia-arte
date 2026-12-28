// Os dois provedores da prova de conceito: o da OpenAI (fetch puro, sem SDK, para não
// trazer dependência nova a um experimento) e o simulado, que não usa a rede e serve aos
// testes e ao ensaio. Os dois devolvem o mesmo formato.
import { SAIDA_1024, VARIANTES } from "./nucleo.mjs"

export const BASE_OPENAI = "https://api.openai.com/v1"

/**
 * O endereço do provedor: só a API da OpenAI ou, nos testes, um servidor no próprio
 * computador (127.0.0.1). Qualquer outro é recusado.
 * @param {string | undefined} base
 */
export function enderecoPermitido(base) {
  if (!base) return BASE_OPENAI
  if (base === BASE_OPENAI) return base
  const u = new URL(base)
  if (u.protocol === "http:" && u.hostname === "127.0.0.1" && !u.username && !u.password) return base.replace(/\/$/, "")
  throw new Error(`endereço do provedor não permitido: ${u.origin} (só ${BASE_OPENAI} ou http://127.0.0.1 nos testes)`)
}

/**
 * Corta e limpa a mensagem de erro do provedor (é texto de fora: só vira texto, nunca
 * HTML). A da chave recusada repete um pedaço mascarado da chave; ele sai.
 */
export const mensagem = (/** @type {unknown} */ m) =>
  String(m ?? "").replace(/\bsk-[A-Za-z0-9_*-]{3,}/g, "sk-…").replace(/\s+/g, " ").slice(0, 300)

/**
 * @typedef {{ ok: true, json: any, ms: number, requestId: string | null }
 *   | { ok: false, status: number | null, codigoDeRede: string | null, erro: { codigo: string | null, mensagem: string }, ms: number, requestId: string | null }} Resposta
 */

/**
 * @param {{ chave: string, base?: string, tempoLimiteMs?: number }} op
 */
export function provedorOpenAI({ chave, base, tempoLimiteMs = 300_000 }) {
  if (!chave) throw new Error("falta a chave da OpenAI")
  const url = `${enderecoPermitido(base)}/images/edits`
  return {
    nome: "openai",
    /** @param {Record<string, unknown>} corpo @returns {Promise<Resposta>} */
    async editar(corpo) {
      const inicio = Date.now()
      let r
      try {
        r = await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(tempoLimiteMs),
          redirect: "error",
        })
      } catch (e) {
        const err = /** @type {any} */ (e)
        const codigo = err?.cause?.code ?? (err?.name === "TimeoutError" ? "TEMPO_ESGOTADO" : err?.name ?? null)
        return { ok: false, status: null, codigoDeRede: codigo, erro: { codigo, mensagem: mensagem(err?.cause?.message ?? err?.message) }, ms: Date.now() - inicio, requestId: null }
      }
      const requestId = r.headers.get("x-request-id")
      let json = null
      try {
        json = await r.json()
      } catch (e) {
        // Resposta cortada no meio: o pedido foi processado ou não, não dá para saber.
        const err = /** @type {any} */ (e)
        if (r.ok) return { ok: false, status: null, codigoDeRede: err?.name === "TimeoutError" ? "TEMPO_ESGOTADO" : "RESPOSTA_INCOMPLETA", erro: { codigo: null, mensagem: "resposta incompleta" }, ms: Date.now() - inicio, requestId }
      }
      if (!r.ok) {
        return { ok: false, status: r.status, codigoDeRede: null, erro: { codigo: json?.error?.code ?? json?.error?.type ?? null, mensagem: mensagem(json?.error?.message ?? r.statusText) }, ms: Date.now() - inicio, requestId }
      }
      return { ok: true, json, ms: Date.now() - inicio, requestId }
    },
  }
}

/**
 * O provedor simulado: devolve a própria foto enviada como "resultado", com um uso
 * plausível (a saída publicada para o tamanho). Não usa a rede.
 */
export function provedorSimulado() {
  return {
    nome: "simulado",
    /** @param {Record<string, any>} corpo @returns {Promise<Resposta>} */
    async editar(corpo) {
      const url = String(corpo.images?.[0]?.image_url ?? "")
      const b64 = url.slice(url.indexOf(",") + 1)
      const v = Object.values(VARIANTES).find((x) => x.size === corpo.size && x.quality === corpo.quality) ?? VARIANTES.padrao
      const [w, h] = String(v?.size ?? "1024x1024").split("x").map(Number)
      const saida = Math.round((SAIDA_1024[corpo.quality] ?? 1756) * Math.max(1, ((w ?? 1024) * (h ?? 1024)) / (1024 * 1024)))
      return {
        ok: true,
        ms: 5,
        requestId: "simulado",
        json: {
          created: Math.floor(Date.now() / 1000),
          data: [{ b64_json: b64 }],
          size: corpo.size,
          quality: corpo.quality,
          output_format: corpo.output_format,
          usage: { input_tokens: 1800, input_tokens_details: { text_tokens: 300, image_tokens: 1500 }, output_tokens: saida, total_tokens: 1800 + saida },
        },
      }
    },
  }
}
