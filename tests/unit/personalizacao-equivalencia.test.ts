// Bloco F (docs/PROPOSTA-PERSONALIZACAO.md §9 e critério 19): depois da migração,
// com a configuração inicial e sem nenhuma ação da administração, a loja aceita e
// cobra EXATAMENTE como antes.
//
// Oráculo: cópia congelada das regras de antes (problemaDaPeca e calculatePrice
// até o F2a), sobre o catálogo no formato de antes. Caminho novo: as mesmas peças
// (formato de antes, como estão nas sacolas) pelo motor, com a conversão de legado.ts.
// Todas as combinações do catálogo de teste.
import { describe, expect, it } from "vitest"
import { ESCOLHA_INCOMPLETA, escolhasIncompletas } from "@/lib/montagem/regras"
import { problemaDaPeca } from "@/lib/checkout/servidor"
import { calculatePrice } from "@/lib/pricing/calculate"
import { ID, catalogo, peca } from "../fixtures/catalogo"

// --- Oráculo (congelado; não mudar) -----------------------------------------
type Opt = { id: string; name: string; price: number; allowedProducts: string[] }
const deTipo = (t: string): Opt[] => catalogo.opcoes.filter((o) => o.type === t)
const ANTIGO = { colors: deTipo("color"), glitters: deTipo("glitter"), tasselColors: deTipo("tassel_color"), extras: deTipo("extra") }
type PecaAntiga = {
  productId: string
  personalization: { enabled: boolean; name: string }
  colors: { primaryId: string | null; secondaryEnabled: boolean; secondaryId: string | null }
  glitter: { enabled: boolean; glitterId: string | null; tasselColorId: string | null }
  extras: string[]
}
const nomeAntigo = (s: PecaAntiga) => (s.personalization.enabled ? s.personalization.name.trim() || null : null)

function problemaAntigo(s: PecaAntiga): string | null {
  if (!catalogo.products.some((p) => p.id === s.productId)) return "Este produto não está mais disponível. Remova-o da sacola para continuar."
  const permitida = (lista: Opt[], id: string | null | undefined) => {
    const o = lista.find((x) => x.id === id)
    return !!o && (o.allowedProducts.length === 0 || o.allowedProducts.includes(s.productId))
  }
  if (!s.colors.primaryId) return "sem cor principal"
  if (!permitida(ANTIGO.colors, s.colors.primaryId)) return "indisponivel"
  if (s.colors.secondaryEnabled && s.colors.secondaryId && !permitida(ANTIGO.colors, s.colors.secondaryId)) return "indisponivel"
  if (s.glitter.enabled) {
    if (s.glitter.glitterId && !permitida(ANTIGO.glitters, s.glitter.glitterId)) return "indisponivel"
    if (s.glitter.tasselColorId && !permitida(ANTIGO.tasselColors, s.glitter.tasselColorId)) return "indisponivel"
  }
  if (escolhasIncompletas(s).length > 0) return ESCOLHA_INCOMPLETA
  if (s.extras.some((id) => !permitida(ANTIGO.extras, id))) return "indisponivel"
  if (new Set(s.extras).size !== s.extras.length) return "repetido"
  if ((nomeAntigo(s)?.length ?? 0) > 15) return "longo"
  return null
}
function precoAntigo(s: PecaAntiga): number {
  const base = catalogo.products.find((p) => p.id === s.productId)?.basePrice ?? 0
  const nome = nomeAntigo(s) ? 2 : 0
  const extras = s.extras.reduce((t, id) => t + (ANTIGO.extras.find((e) => e.id === id)?.price ?? 0), 0)
  return Math.round((base + nome + extras) * 100) / 100
}
// -----------------------------------------------------------------------------

function* combinacoes(): Generator<PecaAntiga> {
  const cores = [null, ID.corRosa, ID.corAzul, ID.corSoChaveiro, "cor-inexistente"]
  const nomes = [null, "", "   ", "Ana", "  Ana  ", "N".repeat(15), "N".repeat(16)]
  const extras = [[], [ID.pompom], [ID.pompom, ID.folhaOuro], [ID.extraSoChaveiro], [ID.pompom, ID.pompom], ["extra-inexistente"]]
  const glitters: PecaAntiga["glitter"][] = [
    { enabled: false, glitterId: null, tasselColorId: null },
    { enabled: false, glitterId: ID.glitterPrata, tasselColorId: ID.tasselBranco }, // desligado com sobras
    { enabled: true, glitterId: null, tasselColorId: null },
    { enabled: true, glitterId: ID.glitterPrata, tasselColorId: null },
    { enabled: true, glitterId: ID.glitterPrata, tasselColorId: ID.tasselBranco },
    { enabled: true, glitterId: null, tasselColorId: ID.tasselBranco },
  ]
  // O produto sem vínculos: antes, sem cor permitida, nada passava (COE-24); agora também não.
  for (const productId of [ID.caneta, ID.chaveiro, ID.semVinculos])
    for (const primaryId of cores)
      for (const secondaryId of cores)
        for (const secondaryEnabled of [false, true])
          for (const glitter of glitters)
            for (const nome of nomes)
              for (const ex of extras)
                yield {
                  productId,
                  personalization: { enabled: nome !== null, name: nome ?? "" },
                  colors: { primaryId, secondaryEnabled, secondaryId },
                  glitter,
                  extras: ex,
                }
}

describe("equivalência com as regras e preços de antes (configuração inicial)", () => {
  it("todas as combinações: aceita e recusa igual, e cobra igual", () => {
    let total = 0
    let aceitas = 0
    const diferencas: string[] = []
    // Única diferença ADMITIDA: antes, a mesma cor como principal e 2ª passava no
    // servidor (a tela não deixava); agora a escolha repetida é recusada.
    const mesmaCorDuasVezes = (s: PecaAntiga) => s.colors.secondaryEnabled && !!s.colors.primaryId && s.colors.primaryId === s.colors.secondaryId
    for (const s of combinacoes()) {
      total++
      const antes = problemaAntigo(s) === null
      const depois = problemaDaPeca(s, catalogo) === null
      if (antes && depois) {
        aceitas++
        const pa = precoAntigo(s)
        const pn = calculatePrice(s, catalogo).subtotal
        if (pa !== pn) diferencas.push(`preço ${pa} × ${pn}: ${JSON.stringify(s)}`)
      } else if (antes !== depois && !(antes && !depois && mesmaCorDuasVezes(s))) {
        diferencas.push(`${antes ? "aceita antes, recusada agora" : "recusada antes, aceita agora"} (${problemaDaPeca(s, catalogo)}): ${JSON.stringify(s)}`)
      }
    }
    expect(diferencas.slice(0, 5)).toEqual([])
    expect(total).toBeGreaterThan(20000)
    expect(aceitas).toBeGreaterThan(500)
  })

  it("a peça de antes no formato guardado na sacola (o construtor dos testes) dá o mesmo preço", () => {
    expect(calculatePrice(peca({ nome: "Bia", extras: [ID.pompom] }), catalogo).subtotal).toBe(12 + 2 + 3)
  })
})
