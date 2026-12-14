/**
 * Devolução de materiais no cancelamento (item 39c-1): regras da tela do pedido.
 * Quem decide e grava é o banco (função cancelar_pedido e o gatilho de status,
 * migration 20261215000000); aqui só se monta o pedido e se descreve o resultado.
 *
 * Regra aprovada em 2026-12-14 (docs/PROPOSTA-ITEM-39C.md):
 *   - antes da produção, o reservado volta inteiro, sem perguntar;
 *   - em produção ou pronto, a administradora informa quanto de cada material
 *     volta (de 0 até o reservado). Nada vem preenchido: o campo vazio não é 0;
 *   - pedido sem registro da reserva (antigo): nada volta automaticamente;
 *   - material removido do catálogo não tem para onde voltar: fica em 0.
 */

/** O que voltou ao estoque no cancelamento (orders.devolucao_estoque). */
export type Devolucao = {
  modo: "integral" | "decisao" | "sem_materiais" | "sem_registro"
  materiais: Record<string, number>
  nao_devolvidos: Record<string, number>
  em: string
}

/** Material reservado pelo pedido, como a tela o mostra. */
export type MaterialReservado = { id: string; nome: string; reservado: number; removido: boolean }

/** Status em que o cancelamento pede a decisão (as peças podem já ter consumido material). */
export const STATUS_COM_DECISAO = ["in_production", "ready"] as const

/**
 * Como o cancelamento trata os materiais deste pedido:
 *   - "decisao": em produção ou pronto, com materiais reservados;
 *   - "integral": antes da produção, com materiais reservados;
 *   - "sem_materiais": o pedido não reservou materiais;
 *   - "sem_registro": pedido antigo, sem registro da reserva.
 */
export function tipoDeDevolucao(status: string, materiais: MaterialReservado[] | null): Devolucao["modo"] {
  if (materiais === null) return "sem_registro"
  if (materiais.length === 0) return "sem_materiais"
  return (STATUS_COM_DECISAO as readonly string[]).includes(status) ? "decisao" : "integral"
}

export type LeituraDaDecisao =
  | { completa: true; devolver: Record<string, number> }
  | { completa: false; pendentes: string[] }

/**
 * Lê os campos da tela. Completa só quando todo material tem um inteiro de 0 até
 * o reservado; o vazio é pendente, nunca 0. Material removido do catálogo vai
 * sempre com 0 (o banco recusa outro valor).
 */
export function lerDecisao(materiais: MaterialReservado[], valores: Record<string, string>): LeituraDaDecisao {
  const devolver: Record<string, number> = {}
  const pendentes: string[] = []
  for (const m of materiais) {
    if (m.removido) {
      devolver[m.id] = 0
      continue
    }
    const texto = (valores[m.id] ?? "").trim()
    const n = /^\d{1,9}$/.test(texto) ? Number(texto) : NaN
    if (Number.isSafeInteger(n) && n >= 0 && n <= m.reservado) devolver[m.id] = n
    else pendentes.push(m.id)
  }
  return pendentes.length === 0 ? { completa: true, devolver } : { completa: false, pendentes }
}

/** Uma linha para o aviso de sucesso, com o que voltou ao estoque. */
export function resumoDaDevolucao(d: Devolucao, nomes: Record<string, string>): string {
  const nome = (id: string) => nomes[id] ?? "material removido do catálogo"
  const voltaram = Object.entries(d.materiais).filter(([, n]) => n > 0)
  const lista = voltaram.map(([id, n]) => `${n} de ${nome(id)}`).join(", ")
  const naoVoltaram = Object.entries(d.nao_devolvidos)
  const removidos = naoVoltaram.length
    ? ` Sem estoque para onde voltar (removido do catálogo): ${naoVoltaram.map(([id, n]) => `${n} de ${nome(id)}`).join(", ")}.`
    : ""
  switch (d.modo) {
    case "sem_registro":
      return "Pedido antigo, sem registro da reserva: nada voltou ao estoque automaticamente. Se for o caso, ajuste em Estoque."
    case "sem_materiais":
      return "O pedido não tinha materiais reservados."
    case "integral":
      return (lista ? `Voltou ao estoque: ${lista}.` : "Nada a devolver.") + removidos
    case "decisao":
      return (lista ? `Voltou ao estoque: ${lista}.` : "Nenhum material voltou ao estoque.") + removidos
  }
}
