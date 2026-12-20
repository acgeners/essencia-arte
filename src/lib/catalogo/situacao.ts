/**
 * Situação do produto (onda 3, docs/MELHORIAS-PAINEL.md §8): rascunho, publicado
 * ou arquivado. As regras são as do banco (migration 20261226000000): o gatilho
 * das transições, a regra da imagem e a função alterar_situacao_produto. Aqui,
 * só o que a tela oferece, para não mostrar um botão que o banco recusaria.
 */

export type Situacao = "rascunho" | "publicado" | "arquivado"
export const SITUACOES: readonly Situacao[] = ["publicado", "rascunho", "arquivado"]

export const ROTULO_DA_SITUACAO: Record<Situacao, string> = {
  rascunho: "Rascunho",
  publicado: "Publicado",
  arquivado: "Arquivado",
}
/** O nome da aba da lista (plural). */
export const ABA_DA_SITUACAO: Record<Situacao, string> = {
  rascunho: "Rascunhos",
  publicado: "Publicados",
  arquivado: "Arquivados",
}

/** As transições do banco: publicar, arquivar e restaurar (o arquivado volta como rascunho). */
const TRANSICOES: Record<Situacao, readonly Situacao[]> = {
  rascunho: ["publicado", "arquivado"],
  publicado: ["arquivado"],
  arquivado: ["rascunho"],
}

export function ehSituacao(x: unknown): x is Situacao {
  return x === "rascunho" || x === "publicado" || x === "arquivado"
}

export function podeMudar(de: Situacao, para: Situacao): boolean {
  return TRANSICOES[de].includes(para)
}

/** Pelo menos uma imagem não vazia (a regra do banco, public.tem_imagem). */
export function temImagem(imagens: readonly (string | null)[] | null | undefined): boolean {
  return (imagens ?? []).some((i) => typeof i === "string" && i.trim() !== "")
}

export type AcaoDaSituacao = "publicar" | "arquivar" | "restaurar" | "excluir"

/**
 * As ações da lista para um produto. Publicar só com imagem; excluir nunca o
 * publicado (arquive antes); produto com pedido o banco recusa, com a explicação.
 */
export function acoesDaSituacao(situacao: Situacao, comImagem: boolean): AcaoDaSituacao[] {
  if (situacao === "publicado") return ["arquivar"]
  if (situacao === "arquivado") return ["restaurar", "excluir"]
  return [...(comImagem ? (["publicar"] as const) : []), "arquivar", "excluir"]
}

/** A situação de destino de cada ação de mudança. */
export const DESTINO: Record<Exclude<AcaoDaSituacao, "excluir">, Situacao> = {
  publicar: "publicado",
  arquivar: "arquivado",
  restaurar: "rascunho",
}

/**
 * Quantos campos de personalização o cliente vê (os ativos). O aviso de
 * "sem campos" ao publicar usa esta conta. Na onda 4 (padrão da categoria), ela
 * passa a ler a configuração efetiva; o resto da tela não muda.
 */
export function camposNaLoja(personalizacao: { campos?: readonly unknown[] } | null | undefined): number {
  const campos = Array.isArray(personalizacao?.campos) ? personalizacao.campos : []
  return campos.filter((c) => !(c && typeof c === "object" && (c as { ativo?: unknown }).ativo === false)).length
}
