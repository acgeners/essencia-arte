/**
 * Erros das chamadas ao banco pelo supabase-js (PostgREST ou rede): a chamada
 * pode ter gravado? Uma regra só para o checkout (item 38) e para as ações do
 * painel (itens 37 e 39c-1).
 *
 * Nem todo código de erro prova que nada foi gravado:
 *   - sem código do banco (rede, tempo esgotado, gateway, resposta ilegível):
 *     pode ter gravado;
 *   - conexão perdida ou servidor parando no meio da requisição (classe 08,
 *     57P01/57P02, classes 58 e XX; PGRST001 e PGRSTX..): pode ter sido no
 *     COMMIT, então também pode ter gravado;
 *   - os demais SQLSTATE (erro dentro da função ou do gatilho, trava, tempo de
 *     comando) e PGRST (requisição recusada antes de executar, fila de
 *     conexões): a transação foi desfeita ou nem começou; nada foi gravado.
 */

export type ErroBanco = { code?: unknown; message?: string | null; details?: string | null; hint?: string | null }

export function podeTerGravado(e: ErroBanco): boolean {
  const code = typeof e.code === "string" ? e.code : ""
  if (code.startsWith("PGRST")) return code === "PGRST001" || code.startsWith("PGRSTX")
  if (!/^[0-9A-Z]{5}$/.test(code)) return true
  return /^(08|57P0[12]|58|XX)/.test(code)
}
