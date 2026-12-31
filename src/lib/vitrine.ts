/**
 * Os textos curtos das categorias, iguais no menu de coleções do cabeçalho e no
 * primeiro passo do assistente (COE-30; docs/PROPOSTA-CONTEUDO-CATALOGO.md §4, item 11).
 * Antes eram duas cópias, com promessas de categorias que não têm produto.
 *
 * Só fatos do catálogo atual. As categorias vazias ficam ocultas na loja e, se
 * ganharem produtos, mostram o texto padrão até terem o seu. O texto de Letras
 * segue a regra do catálogo de demonstração (a letra e o nome, obrigatórios; §3.7 da
 * proposta): este texto só vai à loja junto com essa regra.
 */
export const DESCRICAO_DA_CATEGORIA: Readonly<Record<string, string>> = {
  canetas: "Com as suas cores, glitter e nome",
  chaveiros: "Com a profissão que você escolher",
  letras: "Com a letra e o nome que você escolher",
  placas: "Personalizadas sob encomenda",
}

export const DESCRICAO_PADRAO_DA_CATEGORIA = "Peças exclusivas artesanais"

export function descricaoDaCategoria(slug: string): string {
  return DESCRICAO_DA_CATEGORIA[slug] ?? DESCRICAO_PADRAO_DA_CATEGORIA
}

/**
 * O menor preço base publicado de cada categoria, pelo slug: o selo "A partir de" do
 * banner (COE-30). Antes era um valor escrito no código, que ficaria errado sem aviso
 * quando um preço mudasse. Recebe só os produtos que a loja mostra.
 */
export function menorPrecoPorCategoria(produtos: ReadonlyArray<{ categorySlug: string; basePrice: number }>): Record<string, number> {
  const menor: Record<string, number> = {}
  for (const p of produtos) {
    if (!p.categorySlug || !Number.isFinite(p.basePrice)) continue
    const atual = menor[p.categorySlug]
    if (atual === undefined || p.basePrice < atual) menor[p.categorySlug] = p.basePrice
  }
  return menor
}
