/**
 * Peças montadas antes do bloco F (sacolas e compras guardadas no aparelho), com
 * os campos fixos de antes: cor principal, "2 cores", glitter com cor do tassel,
 * nome e adicionais (docs/PROPOSTA-PERSONALIZACAO.md §4.5).
 *
 * Regras:
 *   - nada é reescrito no aparelho: a peça é convertida na memória, a cada uso,
 *     e a repetição de uma compra chega no mesmo formato da primeira tentativa;
 *   - a conversão usa só os campos marcados com `legado` na configuração e só o
 *     que o cliente escolheu, com a mesma normalização de antes (a 2ª cor só com
 *     "2 cores"; glitter e tassel só com o glitter ligado; nome sem espaços nas pontas);
 *   - escolha ligada e não feita (COE-39) continua recusada;
 *   - um valor sem campo marcado para recebê-lo não é descartado em silêncio: a
 *     peça é indicada para revisão (D2). Se a escolha não pertence mais ao campo,
 *     quem recusa é o motor.
 */

import type { Configuracao, Legado } from "@/lib/montagem/configuracao"
import type { Respostas } from "@/lib/montagem/motor"
import { ESCOLHA_INCOMPLETA, escolhasIncompletas } from "@/lib/montagem/regras"

/** A peça como a montagem de antes a guardava (só o que importa aqui). */
export interface PecaLegada {
  productId: string | null
  personalization?: { enabled?: boolean; name?: string } | null
  colors?: { primaryId?: string | null; secondaryEnabled?: boolean; secondaryId?: string | null } | null
  glitter?: { enabled?: boolean; glitterId?: string | null; tasselColorId?: string | null } | null
  extras?: unknown
}

/** Peça de antes do bloco F: sem `respostas`, com os campos fixos. */
export function ehPecaLegada(p: unknown): p is PecaLegada {
  return (
    !!p && typeof p === "object" && (p as { respostas?: unknown }).respostas == null &&
    ("colors" in p || "glitter" in p || "personalization" in p || "extras" in p)
  )
}

/** Nome personalizado de antes: sem espaços nas pontas; só espaços = sem nome (COE-23). */
export function nomeDoLegado(p: Pick<PecaLegada, "personalization">): string | null {
  if (!p.personalization?.enabled) return null
  const nome = typeof p.personalization.name === "string" ? p.personalization.name.trim() : ""
  return nome || null
}

export const PECA_ANTIGA_A_REVISAR =
  "Uma peça da sacola foi montada antes de uma mudança na personalização deste produto. Revise a peça."

export type Conversao = { ok: true; respostas: Respostas } | { ok: false; mensagem: string }

/** As respostas equivalentes à peça de antes, pela configuração atual do produto. */
export function respostasDoLegado(peca: PecaLegada, config: Configuracao): Conversao {
  const ref = (v: unknown) => (typeof v === "string" && v ? v : null)
  // COE-39: "2 cores" ligado sem a 2ª cor, ou glitter ligado sem o glitter.
  if (escolhasIncompletas({ colors: peca.colors ?? null, glitter: peca.glitter ?? null }).length > 0) {
    return { ok: false, mensagem: ESCOLHA_INCOMPLETA }
  }
  // COE-24: a cor principal era obrigatória; uma 2ª cor sem ela não vira "uma cor só".
  if (!ref(peca.colors?.primaryId) && peca.colors?.secondaryEnabled && ref(peca.colors?.secondaryId)) {
    return { ok: false, mensagem: "Uma peça da sacola está sem a cor principal. Remova-a e monte de novo." }
  }
  const valores: [Legado, { texto?: string; escolhas?: string[] } | null][] = [
    ["cores", (() => {
      const cores = [ref(peca.colors?.primaryId), peca.colors?.secondaryEnabled ? ref(peca.colors?.secondaryId) : null].filter(
        (x): x is string => x !== null
      )
      return cores.length ? { escolhas: cores } : null
    })()],
    ["glitter", peca.glitter?.enabled && ref(peca.glitter.glitterId) ? { escolhas: [ref(peca.glitter.glitterId)!] } : null],
    ["cor_tassel", peca.glitter?.enabled && ref(peca.glitter.tasselColorId) ? { escolhas: [ref(peca.glitter.tasselColorId)!] } : null],
    ["nome", (() => {
      const nome = nomeDoLegado(peca)
      return nome ? { texto: nome } : null
    })()],
    ["adicionais", Array.isArray(peca.extras) && peca.extras.length > 0 ? { escolhas: peca.extras.map(String) } : null],
  ]
  const porLegado = new Map(config.campos.filter((c) => c.legado).map((c) => [c.legado!, c]))
  const respostas: Respostas = {}
  for (const [legado, valor] of valores) {
    if (!valor) continue
    const campo = porLegado.get(legado)
    if (!campo) return { ok: false, mensagem: PECA_ANTIGA_A_REVISAR }
    respostas[campo.id] = valor
  }
  return { ok: true, respostas }
}
