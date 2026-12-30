/**
 * Os provedores da edição de fotografias com IA: o da OpenAI (o cliente da prova de
 * conceito, com fetch puro, sem SDK e sem nova tentativa automática) e o simulado,
 * sem rede. Os dois devolvem o mesmo formato. Só no servidor.
 */
import { randomBytes } from "node:crypto"
import { readFile } from "node:fs/promises"
import { basename, join } from "node:path"
import type { Modo, Paleta } from "@/lib/ia/fotos/presets"
import { TOKENS_DE_SAIDA } from "@/lib/ia/fotos/custos"
import { base64 } from "@/lib/ia/fotos/pedido"
import { tipoPelosBytes } from "@/lib/catalogo/imagens"
import { noProductionDaVercel, type ConfiguracaoDasFotos } from "./configuracao"

export const BASE_OPENAI = "https://api.openai.com/v1"

/** Abaixo dos 300 s da função (maxDuration da rota): sobra tempo para concluir no registro. */
export const TEMPO_LIMITE_MS = 270_000

export type RespostaDoProvedor =
  | { ok: true; json: unknown; requestId: string | null }
  | { ok: false; status: number | null; codigoDeRede: string | null; codigo: string | null; requestId: string | null }

export type ContextoDoPedido = { produto: string | null; modo: Modo; paleta: Paleta | null }

export type Provedor = {
  nome: "openai" | "simulado"
  /** O nome gravado no registro (o modelo, ou "simulado"). */
  modelo: string
  editar(corpo: Record<string, unknown>, contexto: ContextoDoPedido): Promise<RespostaDoProvedor>
}

/**
 * O endereço do provedor: só a API da OpenAI ou, nos testes, um servidor no próprio
 * computador (127.0.0.1). O app nunca lê o endereço do ambiente: só os testes passam
 * outro, para a chave não poder ser mandada a outro lugar.
 */
export function enderecoPermitido(base?: string): string {
  if (!base || base === BASE_OPENAI) return BASE_OPENAI
  const u = new URL(base)
  if (u.protocol === "http:" && u.hostname === "127.0.0.1" && !u.username && !u.password) return base.replace(/\/$/, "")
  throw new Error(`endereço do provedor não permitido: ${u.origin}`)
}

/** O código do erro do provedor, curto e sem nada da chave (é texto de fora). */
const codigoSeguro = (v: unknown) => (typeof v === "string" ? v.replace(/\bsk-[A-Za-z0-9_*-]{3,}/g, "sk-…").replace(/[^\w.:-]/g, "").slice(0, 60) || null : null)

/**
 * O endereço da OpenAI para um cliente: o real só no ambiente Production da Vercel
 * (a mesma regra da configuração, repetida aqui), de modo que um teste ou um script
 * que monte o cliente direto, sem passar pela configuração, não chegue à API de
 * verdade. Os testes usam o servidor falso em 127.0.0.1. Vale para os dois clientes
 * (a edição de imagens e o texto da sugestão de descrição).
 */
export function enderecoDaOpenAI(base: string | undefined, env: Record<string, string | undefined> = process.env): string {
  const endereco = enderecoPermitido(base)
  if (endereco === BASE_OPENAI && !noProductionDaVercel(env)) throw new Error("a API real da OpenAI só é chamada no ambiente Production da Vercel")
  return endereco
}

/**
 * Um POST em JSON à OpenAI, uma vez, sem nova tentativa: a chave só no cabeçalho, o
 * tempo limite, sem seguir redirecionamento, e os erros reduzidos a um código curto
 * sem nada da chave. Comum aos dois clientes.
 */
export async function postarNaOpenAI(url: string, chave: string, corpo: Record<string, unknown>, tempoLimiteMs: number): Promise<RespostaDoProvedor> {
  let r: Response
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(tempoLimiteMs),
      redirect: "error",
      cache: "no-store",
    })
  } catch (e) {
    const err = e as { name?: string; cause?: { code?: string } }
    const codigo = err?.cause?.code ?? (err?.name === "TimeoutError" ? "TEMPO_ESGOTADO" : (err?.name ?? null))
    return { ok: false, status: null, codigoDeRede: codigoSeguro(codigo), codigo: codigoSeguro(codigo), requestId: null }
  }
  const requestId = codigoSeguro(r.headers.get("x-request-id"))
  let json: unknown = null
  try {
    json = await r.json()
  } catch (e) {
    // Resposta cortada no meio: o pedido foi processado ou não; não dá para saber.
    if (r.ok) {
      const err = e as { name?: string }
      const codigo = err?.name === "TimeoutError" ? "TEMPO_ESGOTADO" : "RESPOSTA_INCOMPLETA"
      return { ok: false, status: null, codigoDeRede: codigo, codigo, requestId }
    }
  }
  if (!r.ok) {
    const erro = (json as { error?: { code?: unknown; type?: unknown } } | null)?.error
    return { ok: false, status: r.status, codigoDeRede: null, codigo: codigoSeguro(erro?.code ?? erro?.type ?? `http_${r.status}`), requestId }
  }
  return { ok: true, json, requestId }
}

/** O cliente da edição de imagens da OpenAI (o endereço pela regra de enderecoDaOpenAI). */
export function provedorOpenAI({ chave, modelo, base, tempoLimiteMs = TEMPO_LIMITE_MS, env = process.env }: { chave: string; modelo: string; base?: string; tempoLimiteMs?: number; env?: Record<string, string | undefined> }): Provedor {
  if (!chave) throw new Error("falta a chave da OpenAI")
  const url = `${enderecoDaOpenAI(base, env)}/images/edits`
  return {
    nome: "openai",
    modelo,
    editar: (corpo) => postarNaOpenAI(url, chave, corpo, tempoLimiteMs),
  }
}

/** Um uso plausível (o da prova de conceito): o custo fica perto do real e a cota anda. */
const USO_SIMULADO = { input_tokens: 1800, input_tokens_details: { text_tokens: 300, image_tokens: 1500 }, output_tokens: TOKENS_DE_SAIDA, total_tokens: 1800 + TOKENS_DE_SAIDA }

/**
 * Uma marca única no arquivo devolvido pelo simulado (um bloco "SIMU" no WebP, um
 * comentário no JPEG), sem mudar a imagem: cada geração simulada tem bytes próprios,
 * como as reais, e o registro liga o arquivo salvo à geração certa.
 */
export function marcarComoSimulada(b: Uint8Array): Uint8Array {
  const marca = randomBytes(16)
  const ascii = (i: number, t: string) => [...t].every((ch, k) => b[i + k] === ch.charCodeAt(0))
  if (b.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) {
    const bloco = new Uint8Array([...Buffer.from("SIMU"), marca.length, 0, 0, 0, ...marca])
    const r = new Uint8Array(b.length + bloco.length)
    r.set(b)
    r.set(bloco, b.length)
    new DataView(r.buffer).setUint32(4, r.length - 8, true)
    return r
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8) {
    return new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0, marca.length + 2, ...marca, ...b.subarray(2)])
  }
  return b
}

/**
 * O provedor simulado: devolve a própria foto enviada como "resultado" (com a marca
 * acima), com um uso plausível. Com uma pasta de exemplos (IA_FOTOS_EXEMPLOS, só no desenvolvimento),
 * devolve o resultado guardado para o produto, o modo e a paleta, se houver
 * (indice.json: { "<produto>": { "<modo>:<paleta>": "<arquivo>" } }).
 */
export function provedorSimulado({ exemplos }: { exemplos: string | null }): Provedor {
  async function exemplo(contexto: ContextoDoPedido): Promise<Uint8Array | null> {
    if (!exemplos || !contexto.produto) return null
    try {
      const indice = JSON.parse(await readFile(join(exemplos, "indice.json"), "utf8")) as Record<string, Record<string, string>>
      const arquivo = indice?.[contexto.produto]?.[`${contexto.modo}:${contexto.paleta ?? ""}`]
      if (typeof arquivo !== "string") return null
      const bytes = new Uint8Array(await readFile(join(exemplos, basename(arquivo))))
      return tipoPelosBytes(bytes) ? bytes : null
    } catch {
      return null
    }
  }
  return {
    nome: "simulado",
    modelo: "simulado",
    async editar(corpo, contexto) {
      const guardado = await exemplo(contexto)
      const url = String((corpo.images as { image_url?: string }[] | undefined)?.[0]?.image_url ?? "")
      const enviada = new Uint8Array(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"))
      const b64 = base64(marcarComoSimulada(guardado ?? enviada))
      return { ok: true, requestId: "simulado", json: { created: Math.floor(Date.now() / 1000), data: [{ b64_json: b64 }], usage: USO_SIMULADO } }
    },
  }
}

export function criarProvedor(configuracao: ConfiguracaoDasFotos, modelo: string): Provedor | null {
  if (configuracao.estado === "openai") return provedorOpenAI({ chave: configuracao.chave, modelo })
  if (configuracao.estado === "simulado") return provedorSimulado({ exemplos: configuracao.exemplos })
  return null
}
