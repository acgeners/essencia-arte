/**
 * Gravações de produto no painel (bloco F, F3; migration 20261223000000).
 *
 * O banco faz o trabalho que antes o app fazia lendo o produto primeiro:
 *   - toda edição de produto sobe a versão da configuração, e a tela manda a
 *     versão que leu: a segunda de duas gravações concorrentes é recusada
 *     (EA009), venha do formulário do produto ou do editor da personalização;
 *   - os vínculos vão como diferença (editor.ts, `diferenca`), aplicada no
 *     banco sob a trava da versão do catálogo: nenhuma tela desfaz o que outra
 *     gravou, nem a página de opções (alterar_vinculos_da_opcao);
 *   - na edição, só os dados enviados mudam.
 */

export const PRODUTO_ALTERADO_EM_OUTRA_TELA =
  "Este produto foi alterado em outra tela (ou aba) depois que você o abriu. Nada foi gravado: recarregue a página para ver a versão atual e refaça a alteração."

/** A versão da configuração que a tela leu, vinda do formulário. null: inválida. */
export function versaoLida(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 ? n : null
}
