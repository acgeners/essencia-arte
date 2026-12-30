/**
 * Os avisos da sugestão de descrição (docs/PROPOSTA-FERRAMENTAS-IA.md, §4 e §4.1):
 * expressões simples sobre o texto sugerido (ou editado), que só avisam, sem
 * bloquear. Podem errar para os dois lados: a conferência é da administração.
 * Função pura (roda no navegador, a cada edição do texto).
 */
import { DESCRICAO_MAXIMA, tamanhoDaDescricao } from "@/lib/catalogo/produto"

export type AvisoDaSugestao = { id: string; texto: string }

const TERMOS: { id: string; re: RegExp; texto: string }[] = [
  { id: "preco", re: /R\$|\bpre[çc]os?\b|\breais\b|\bvalor(es)?\b/i, texto: "Menciona preço ou valores, que já aparecem na loja e mudam." },
  { id: "prazo", re: /\bprazos?\b|\bdias?\s+[úu]te[ií]s\b|\bentreg/i, texto: "Menciona prazo ou entrega, que já aparecem na loja e mudam." },
  { id: "frete", re: /\bfretes?\b/i, texto: "Menciona frete." },
  { id: "promocao", re: /\bpromo[çc]|\bdescontos?\b|\bofertas?\b/i, texto: "Menciona promoção, desconto ou oferta." },
  { id: "garantia", re: /\bgarant/i, texto: "Menciona garantia." },
  { id: "estoque", re: /\bestoque\b|\besgotad/i, texto: "Menciona estoque." },
  { id: "exagero", re: /\b(o|a|os|as)\s+melhor(es)?\b|\bperfeit[oa]s?\b|\bincr[ií]ve(l|is)\b|\bmaravilhos[oa]s?\b|\bsensaciona(l|is)\b|\bimperd[ií]ve(l|is)\b|\bincompar[áa]ve(l|is)\b/i, texto: "Tem expressão exagerada ou superlativa." },
]

/** Os números do texto que não aparecem nos dados enviados (por exemplo, uma medida inventada). */
function numerosForaDosDados(texto: string, fontes: string): string[] {
  const nos = new Set((fontes.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")))
  const fora = new Set<string>()
  for (const n of texto.match(/\d+(?:[.,]\d+)?/g) ?? []) if (!nos.has(n.replace(",", "."))) fora.add(n)
  return [...fora].slice(0, 3)
}

/**
 * Os avisos de um texto, dados os textos que foram ao modelo (o bloco de dados, que já
 * inclui as instruções da administração).
 */
export function avisosDaSugestao(texto: string, fontes: string): AvisoDaSugestao[] {
  const avisos: AvisoDaSugestao[] = []
  const fora = numerosForaDosDados(texto, fontes)
  if (fora.length) avisos.push({ id: "numero", texto: `${fora.length === 1 ? "O número" : "Os números"} ${fora.map((n) => `“${n}”`).join(", ")} não ${fora.length === 1 ? "está" : "estão"} nos dados enviados: confira.` })
  for (const t of TERMOS) if (t.re.test(texto)) avisos.push({ id: t.id, texto: t.texto })
  if (tamanhoDaDescricao(texto) > DESCRICAO_MAXIMA) avisos.push({ id: "tamanho", texto: `Passa de ${DESCRICAO_MAXIMA.toLocaleString("pt-BR")} caracteres: encurte antes de salvar.` })
  return avisos
}
