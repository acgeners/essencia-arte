/**
 * O pedido ao provedor e a leitura da resposta (o formato da OpenAI,
 * /v1/images/edits em JSON; o da prova de conceito). Funções puras.
 *
 * Os parâmetros são fixos (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4): o modelo, o
 * quadrado de 1024 px em qualidade alta, uma imagem, a saída em WebP 90 e
 * `store: false`. O único campo que leva texto da administração é o `prompt`.
 */
import { MODELO, montarInstrucao, type Modo, type Paleta } from "./presets"
import type { TipoDeImagem } from "@/lib/catalogo/imagens"

/** As chaves que o pedido pode ter, e nenhuma outra (o teste confere). */
export const CHAVES_DO_PEDIDO = ["model", "prompt", "images", "size", "quality", "output_format", "output_compression", "n", "store"] as const

export const PARAMETROS_FIXOS = { size: "1024x1024", quality: "high", output_format: "webp", output_compression: 90, n: 1, store: false } as const

/** Base64 de bytes, sem depender de Buffer. */
export function base64(bytes: Uint8Array): string {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export type DadosDoPedido = { imagem: Uint8Array; tipo: TipoDeImagem; modo: Modo; paleta: Paleta | null; instrucoes: string | null }

/** O corpo JSON do pedido de edição. A foto vai como data URL: sem nome de arquivo nem dado do produto. */
export function corpoDoPedido({ imagem, tipo, modo, paleta, instrucoes }: DadosDoPedido, modelo: string = MODELO) {
  return {
    model: modelo,
    prompt: montarInstrucao(modo, paleta, instrucoes),
    images: [{ image_url: `data:${tipo};base64,${base64(imagem)}` }],
    ...PARAMETROS_FIXOS,
  }
}

/** A resposta de sucesso: a imagem (base64) e o uso. Sem a imagem, null. */
export function lerResposta(json: unknown): { b64: string; uso: unknown } | null {
  const j = json as { data?: { b64_json?: unknown }[]; usage?: unknown } | null
  const b64 = j?.data?.[0]?.b64_json
  if (typeof b64 !== "string" || b64.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null
  return { b64, uso: j?.usage ?? null }
}

/** Erros de rede em que a conexão nem chegou a ser feita: o pedido não saiu. */
const SEM_CONEXAO = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ENETUNREACH", "EHOSTUNREACH"])

export type EstadoFinal = "concluida" | "recusada" | "incerta" | "sem_cobranca"

/**
 * O estado de uma falha no registro. Na dúvida, "incerta" ou "recusada": as duas
 * pesam a reserva. Credencial recusada (401/403) e conexão que não chegou a ser feita
 * não chegam ao modelo: sem cobrança.
 */
export function estadoDaFalha({ status, codigoDeRede }: { status: number | null; codigoDeRede: string | null }): Exclude<EstadoFinal, "concluida"> {
  if (!status && codigoDeRede && SEM_CONEXAO.has(codigoDeRede)) return "sem_cobranca"
  if (status === 401 || status === 403) return "sem_cobranca"
  if (status) return "recusada"
  return "incerta"
}
