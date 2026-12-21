/**
 * Padrão do `ilike` da busca da vitrine (COE-40): o que a pessoa digita é texto,
 * nunca curinga.
 *
 * - `%`, `_` e `\` são escapados (o escape padrão do Postgres é `\`).
 * - `*` sai do termo: o PostgREST troca todo `*` de um padrão like/ilike por `%`
 *   e não tem escape para ele (`\*` viraria `\%`, um `%` literal). Conferido no
 *   PostgREST local em 2026-12-21. Sem isso, buscar "*" devolveria tudo.
 *
 * null: não sobrou nada para buscar (a busca devolve vazio, como um termo vazio).
 */
export function padraoDaBusca(termo: string): string | null {
  const texto = termo.replaceAll("*", "").trim()
  if (!texto) return null
  return `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}
