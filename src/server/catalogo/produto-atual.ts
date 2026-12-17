/**
 * O produto como está no banco agora, para as gravações do painel (bloco F, F3).
 *
 * `salvar_produto` regrava todos os dados do produto e só recusa a gravação
 * concorrente (EA009) quando a versão da configuração mudou. Por isso, no painel:
 *   - TODA gravação de produto sobe a versão da configuração (o formulário do
 *     produto manda a configuração atual com a versão + 1), e passa a versão que a
 *     tela leu: a segunda de duas gravações concorrentes é recusada, venha de
 *     qualquer tela;
 *   - os vínculos são gravados como diferença sobre os atuais (editor.ts,
 *     mesclarVinculos): o que outra tela vinculou no meio tempo fica;
 *   - cada tipo de opção é editado num lugar só: envio no formulário do produto;
 *     cores, glitters, cores do tassel, adicionais e materiais na personalização.
 */
import type { requireAdmin } from "@/server/auth"
import type { Configuracao } from "@/lib/montagem/configuracao"

type Supabase = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"]

export type ProdutoAtual = {
  name: string
  base_price: number
  production_days_min: number | null
  production_days_max: number | null
  category_id: string | null
  images: string[]
  personalizacao: Configuracao
  /** Vínculos atuais, com o tipo da opção. */
  vinculos: { id: string; type: string }[]
}

export const PRODUTO_ALTERADO_EM_OUTRA_TELA =
  "Este produto foi alterado em outra tela (ou aba) depois que você o abriu. Nada foi gravado: recarregue a página para ver a versão atual e refaça a alteração."

export async function lerProdutoAtual(supabase: Supabase, id: string): Promise<{ ok: true; produto: ProdutoAtual } | { ok: false; erro: string }> {
  const { data, error } = await supabase
    .from("products")
    .select("name, base_price, production_days_min, production_days_max, category_id, images, personalizacao, product_options(option_id, options(type))")
    .eq("id", id)
    .maybeSingle()
  if (error) {
    console.error("lerProdutoAtual:", error.code ?? "sem código")
    return { ok: false, erro: "Não foi possível ler o produto agora. Nada foi alterado; tente de novo em instantes." }
  }
  if (!data) return { ok: false, erro: "Produto não encontrado (pode ter sido excluído). Atualize a página. Nada foi alterado." }
  const linhas = (data.product_options ?? []) as unknown as { option_id: string; options: { type: string } | { type: string }[] | null }[]
  return {
    ok: true,
    produto: {
      name: data.name,
      base_price: Number(data.base_price),
      production_days_min: data.production_days_min,
      production_days_max: data.production_days_max,
      category_id: data.category_id,
      images: data.images ?? [],
      personalizacao: data.personalizacao as unknown as Configuracao,
      vinculos: linhas.map((l) => ({ id: l.option_id, type: (Array.isArray(l.options) ? l.options[0]?.type : l.options?.type) ?? "" })),
    },
  }
}

/** A versão da configuração que a tela leu, vinda do formulário. null: inválida. */
export function versaoLida(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 ? n : null
}
