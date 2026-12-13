/**
 * Prazo de pagamento da entrada (item 39a): a ÚNICA fonte destas regras. A
 * lista de pedidos, o painel inicial, a página do pedido, o estoque, a tela de
 * pagamento e o acompanhamento usam só estas funções e constantes.
 *
 * Regras aprovadas em 2026-12-13 (docs/PROPOSTA-ITEM-39.md, §10.1):
 *   - prazo para pagar a entrada: 48 h desde a criação do pedido;
 *   - passado o prazo, o pedido que aguarda pagamento fica "A revisar";
 *   - com 72 h, fica elegível para cancelamento, mediante conferência do
 *     extrato e decisão da administradora. Nada é cancelado sozinho, e o painel
 *     orienta sem bloquear (casos excepcionais);
 *   - pagamento feito dentro do prazo é honrado, mesmo conferido depois.
 *
 * O "agora" vem sempre do servidor (src/server/agora.ts), nunca do relógio do
 * navegador. A tela do cliente mostra só a data-limite, que é absoluta.
 */

export const PRAZO_PAGAMENTO_HORAS = 48
export const CANCELAMENTO_ELEGIVEL_HORAS = 72

/** Valor do filtro da lista de pedidos (?status=a-revisar). */
export const FILTRO_A_REVISAR = "a-revisar"
export const ROTULO_FILTRO_A_REVISAR = `A revisar (aguardando pagamento há mais de ${PRAZO_PAGAMENTO_HORAS} h)`

const HORA_MS = 3_600_000

export type SituacaoDoPrazo = "no_prazo" | "a_revisar" | "pode_cancelar"

export const ROTULO_SITUACAO: Record<SituacaoDoPrazo, string> = {
  no_prazo: "No prazo",
  a_revisar: "A revisar",
  pode_cancelar: "A revisar · pode cancelar",
}

const emMs = (d: Date | string) => (typeof d === "string" ? new Date(d) : d).getTime()

/** Até quando pagar a entrada. */
export function prazoDePagamento(criadoEm: Date | string): Date {
  return new Date(emMs(criadoEm) + PRAZO_PAGAMENTO_HORAS * HORA_MS)
}

/** A partir de quando o pedido não pago fica elegível para cancelamento. */
export function cancelavelDesde(criadoEm: Date | string): Date {
  return new Date(emMs(criadoEm) + CANCELAMENTO_ELEGIVEL_HORAS * HORA_MS)
}

/** Situação do prazo de um pedido que aguarda pagamento (para os outros status não se aplica). */
export function situacaoDoPrazo(criadoEm: Date | string, agora: Date): SituacaoDoPrazo {
  const idade = agora.getTime() - emMs(criadoEm)
  if (idade >= CANCELAMENTO_ELEGIVEL_HORAS * HORA_MS) return "pode_cancelar"
  if (idade >= PRAZO_PAGAMENTO_HORAS * HORA_MS) return "a_revisar"
  return "no_prazo"
}

export const precisaRevisao = (s: SituacaoDoPrazo) => s !== "no_prazo"

/**
 * Corte para a consulta no banco: aguardando pagamento com created_at MENOR que
 * este instante = "A revisar". É o mesmo limite de situacaoDoPrazo: o banco
 * guarda microssegundos e o JavaScript, milissegundos; somar 1 ms e usar "<"
 * faz o banco decidir exatamente como situacaoDoPrazo decide com o valor
 * truncado. Assim a lista, o painel inicial e a página do pedido concordam.
 */
export function corteARevisar(agora: Date): string {
  return new Date(agora.getTime() - PRAZO_PAGAMENTO_HORAS * HORA_MS + 1).toISOString()
}

/** "há 5 min", "há 50 h", "há 5 dias" (horas até 96 h: os limites são 48 e 72 h). */
export function tempoDecorrido(desde: Date | string, agora: Date): string {
  const min = Math.max(0, Math.floor((agora.getTime() - emMs(desde)) / 60_000))
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h <= 96) return `há ${h} h`
  return `há ${Math.floor(h / 24)} dias`
}

/** "faltam 40 min", "faltam 20 h"; null se já passou. */
export function tempoRestante(ate: Date | string, agora: Date): string | null {
  const min = Math.ceil((emMs(ate) - agora.getTime()) / 60_000)
  if (min <= 0) return null
  if (min < 60) return `faltam ${min} min`
  return `faltam ${Math.floor(min / 60)} h`
}
