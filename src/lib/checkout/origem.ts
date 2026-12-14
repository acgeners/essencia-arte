/**
 * Origem da conexão de uma compra (item 39b), para os limites contra abuso.
 *
 * - De onde vem o IP: na Vercel (variável VERCEL), do x-forwarded-for, que a
 *   plataforma sobrescreve; em outra hospedagem, SÓ do cabeçalho configurado em
 *   ORIGEM_CABECALHO (ex.: cf-connecting-ip). Sem isso, nenhum: um cabeçalho de
 *   hospedagem desconhecida pode ter sido escrito pelo próprio cliente.
 * - Normalização: IPv4 inteiro; IPv6 reduzido ao prefixo /64 (um aparelho troca
 *   de endereço dentro do prefixo); IPv4 mapeado em IPv6 vira IPv4.
 * - Pseudonimização: HMAC-SHA256 com um segredo próprio (ORIGEM_HMAC_SEGREDO, ao
 *   menos 32 caracteres), independente das chaves do Supabase. O IP em claro não
 *   sai desta função; nem ele nem o HMAC vão para log.
 * - Trocar o segredo muda todos os HMAC: por até 72 h, os pedidos antigos deixam
 *   de contar para o limite por origem (fica mais permissivo, nunca bloqueia).
 * - Sem origem, a loja continua vendendo (vale o limite por telefone) e o painel
 *   mostra o motivo: "sem_configuracao" ou "sem_ip".
 */

import { createHmac, timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"

export type SituacaoOrigem = "ok" | "sem_configuracao" | "sem_ip"
export interface Origem {
  situacao: SituacaoOrigem
  hash: string | null
}

const TAMANHO_MINIMO_SEGREDO = 32

type Ambiente = Record<string, string | undefined>

/** De qual cabeçalho vem o IP nesta hospedagem ("" = nenhum confiável). */
export function cabecalhoDaOrigem(env: Ambiente = process.env): string {
  return (env.ORIGEM_CABECALHO ?? "").trim().toLowerCase() || (env.VERCEL ? "x-forwarded-for" : "")
}

/** O que falta para a proteção por origem funcionar (vazio = configurada). Sem expor valores. */
export function configuracaoDaOrigem(env: Ambiente = process.env):
  | { ok: true; cabecalho: string; segredo: string }
  | { ok: false; problemas: string[] } {
  const problemas: string[] = []
  const segredo = env.ORIGEM_HMAC_SEGREDO ?? ""
  if (segredo.length < TAMANHO_MINIMO_SEGREDO) {
    problemas.push(`falta o segredo ORIGEM_HMAC_SEGREDO (ao menos ${TAMANHO_MINIMO_SEGREDO} caracteres)`)
  }
  const cabecalho = cabecalhoDaOrigem(env)
  if (!cabecalho) problemas.push("falta definir de qual cabeçalho vem o IP nesta hospedagem (ORIGEM_CABECALHO)")
  else if (!/^[a-z0-9-]+$/.test(cabecalho)) problemas.push("ORIGEM_CABECALHO inválido")
  return problemas.length === 0 ? { ok: true, cabecalho, segredo } : { ok: false, problemas }
}

/** IP do cabeçalho, normalizado (IPv6 → prefixo /64); null se não houver IP válido. */
export function ipNormalizado(valor: string | null | undefined): string | null {
  let ip = (valor ?? "").split(",")[0]!.trim()
  if (ip.startsWith("[")) ip = ip.slice(1, ip.indexOf("]") > 0 ? ip.indexOf("]") : undefined)
  const mapeado = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)
  if (mapeado) ip = mapeado[1]!
  if (isIP(ip) === 4) return ip
  if (isIP(ip) !== 6) return null
  const semZona = ip.split("%")[0]!.toLowerCase()
  const [esq, dir = ""] = semZona.split("::")
  const a = esq ? esq.split(":") : []
  const b = semZona.includes("::") && dir ? dir.split(":") : []
  const grupos = semZona.includes("::") ? [...a, ...Array(8 - a.length - b.length).fill("0"), ...b] : a
  if (grupos.length !== 8) return null
  return grupos.slice(0, 4).map((g) => g.padStart(4, "0")).join(":") + "::/64"
}

/** A origem de uma requisição: HMAC do IP, ou o motivo de não haver. */
export function origemDaRequisicao(cabecalhos: { get(nome: string): string | null }, env: Ambiente = process.env): Origem {
  const conf = configuracaoDaOrigem(env)
  if (!conf.ok) return { situacao: "sem_configuracao", hash: null }
  const ip = ipNormalizado(cabecalhos.get(conf.cabecalho))
  if (!ip) return { situacao: "sem_ip", hash: null }
  return { situacao: "ok", hash: createHmac("sha256", conf.segredo).update(`origem:${ip}`).digest("hex") }
}

/**
 * Diagnóstico da origem (rota /api/origem): desligado por padrão em qualquer
 * hospedagem. Só responde a um pedido com um token assinado com o segredo
 * (HMAC de "diagnostico-origem:<ate>") e com prazo de no máximo 30 minutos: a
 * ativação é explícita (quem tem o segredo gera o token) e se desfaz sozinha,
 * inclusive em deploys antigos que continuem acessíveis, sem novo deploy.
 */
export const DIAGNOSTICO_PRAZO_MAXIMO_MS = 30 * 60_000

export function assinaturaDiagnostico(segredo: string, ate: number): string {
  return createHmac("sha256", segredo).update(`diagnostico-origem:${ate}`).digest("hex")
}

export function diagnosticoAutorizado(
  ate: string | null,
  assinatura: string | null,
  agora: number,
  env: Ambiente = process.env
): boolean {
  const segredo = env.ORIGEM_HMAC_SEGREDO ?? ""
  if (segredo.length < TAMANHO_MINIMO_SEGREDO) return false
  const n = Number(ate)
  if (!Number.isSafeInteger(n) || n <= agora || n > agora + DIAGNOSTICO_PRAZO_MAXIMO_MS) return false
  if (!assinatura || !/^[0-9a-f]{64}$/.test(assinatura)) return false
  return timingSafeEqual(Buffer.from(assinatura, "hex"), Buffer.from(assinaturaDiagnostico(segredo, n), "hex"))
}
