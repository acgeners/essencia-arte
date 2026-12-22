/**
 * A descrição do produto para os buscadores (meta description, 2026-12-22): o
 * começo do texto, numa linha, cortado numa palavra com reticências. Sem
 * descrição: null (a página usa a frase geral).
 */
export const LIMITE_PARA_BUSCADORES = 160

export function descricaoParaBuscadores(descricao: string | null | undefined, limite = LIMITE_PARA_BUSCADORES): string | null {
  const linha = (descricao ?? "").replace(/\s+/g, " ").trim()
  if (!linha) return null
  const caracteres = Array.from(linha)
  if (caracteres.length <= limite) return linha
  const corte = caracteres.slice(0, limite - 1).join("")
  const ultimoEspaco = corte.lastIndexOf(" ")
  return (ultimoEspaco > limite / 2 ? corte.slice(0, ultimoEspaco) : corte).replace(/[\s.,;:!?-]+$/, "") + "…"
}
