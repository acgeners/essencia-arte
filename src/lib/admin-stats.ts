/**
 * Números do painel a partir dos pedidos (Fase 3B / UI-3). Funções puras: a
 * busca fica em src/server/queries/admin-stats.ts.
 *
 * Definições (o banco não guarda a data do pagamento, só a do pedido):
 * - Pago: entrada confirmada pela loja (qualquer status de "Pagamento
 *   confirmado" em diante, menos cancelado).
 * - Vendas: total dos pedidos pagos, pela data do pedido.
 * - A receber na entrega: restante dos pedidos pagos ainda não entregues.
 */

import type { OrderStatus } from "@/lib/constants"
import { precisaRevisao, situacaoDoPrazo } from "@/lib/pedidos/prazo"

export interface StatsOrder {
  id: string
  code: string
  status: OrderStatus
  customerName: string
  total: number
  deposit: number
  balance: number
  createdAt: string
  /** Uma linha por peça: categoria e forma de envio. */
  items: { categoryName: string | null; shippingName: string | null }[]
}

export const PAID_STATUSES: readonly OrderStatus[] = [
  "payment_confirmed",
  "in_production",
  "ready",
  "shipped",
  "delivered",
]

export function isPaid(status: OrderStatus): boolean {
  return PAID_STATUSES.includes(status)
}

const TIME_ZONE = "America/Sao_Paulo"
// Sem horário de verão desde 2019: meia-noite em São Paulo = 03:00 UTC.
const SP_OFFSET = "-03:00"

/** Data (AAAA-MM-DD) do instante no fuso da loja. */
export function dayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date)
}

/** Meia-noite (fuso da loja) do dia AAAA-MM-DD, como instante. */
function startOfDay(key: string): Date {
  return new Date(`${key}T00:00:00${SP_OFFSET}`)
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const PERIODS = {
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
  mes: "Este mês",
  "mes-anterior": "Mês anterior",
} as const

export type PeriodId = keyof typeof PERIODS

export function parsePeriod(value: string | string[] | undefined): PeriodId {
  return typeof value === "string" && value in PERIODS ? (value as PeriodId) : "30d"
}

/** Intervalo [início, fim) do período, no fuso da loja. */
export function periodRange(period: PeriodId, now: Date = new Date()): { start: Date; end: Date } {
  const today = dayKey(now)
  const tomorrow = startOfDay(addDays(today, 1))
  const monthStart = `${today.slice(0, 7)}-01`
  switch (period) {
    case "7d":
      return { start: startOfDay(addDays(today, -6)), end: tomorrow }
    case "30d":
      return { start: startOfDay(addDays(today, -29)), end: tomorrow }
    case "mes":
      return { start: startOfDay(monthStart), end: tomorrow }
    case "mes-anterior": {
      const prevStart = `${addDays(monthStart, -1).slice(0, 7)}-01`
      return { start: startOfDay(prevStart), end: startOfDay(monthStart) }
    }
  }
}

function sum(orders: StatsOrder[], field: "total" | "deposit" | "balance"): number {
  return Math.round(orders.reduce((acc, o) => acc + (o[field] ?? 0), 0) * 100) / 100
}

/** Situação atual dos pedidos (todos os pedidos, sem período). */
export function currentSituation(orders: StatsOrder[]) {
  const byStatus = (statuses: OrderStatus[]) => orders.filter((o) => statuses.includes(o.status))
  const awaiting = byStatus(["pending_payment"])
  const toProduce = byStatus(["payment_confirmed", "in_production"])
  const readyOrShipped = byStatus(["ready", "shipped"])
  const toCollect = byStatus(["payment_confirmed", "in_production", "ready", "shipped"])
  return {
    awaitingPayment: { count: awaiting.length, deposit: sum(awaiting, "deposit") },
    toProduce: toProduce.length,
    readyOrShipped: readyOrShipped.length,
    /** Restante a receber na entrega dos pedidos pagos e ainda não entregues. */
    toCollect: { count: toCollect.length, balance: sum(toCollect, "balance") },
    awaitingOrders: awaiting,
    toCollectOrders: toCollect,
  }
}

/**
 * Pedidos aguardando pagamento que passaram do prazo (item 39a): "a revisar"
 * (48 h ou mais) e, entre eles, os já elegíveis para cancelamento (72 h). Mesma
 * regra da lista e da página do pedido (situacaoDoPrazo).
 */
export function revisaoDePagamentos(orders: StatsOrder[], agora: Date) {
  const situacoes = orders
    .filter((o) => o.status === "pending_payment")
    .map((o) => situacaoDoPrazo(o.createdAt, agora))
  return {
    aRevisar: situacoes.filter(precisaRevisao).length,
    podeCancelar: situacoes.filter((s) => s === "pode_cancelar").length,
  }
}

/** Números de um período (pedidos criados nele). */
export function periodSummary(orders: StatsOrder[]) {
  const active = orders.filter((o) => o.status !== "cancelled")
  const paid = orders.filter((o) => isPaid(o.status))
  const sales = sum(paid, "total")
  return {
    orders: active.length,
    paidOrders: paid.length,
    sales,
    depositsReceived: sum(paid, "deposit"),
    averageTicket: paid.length > 0 ? Math.round((sales / paid.length) * 100) / 100 : 0,
    cancelled: orders.length - active.length,
  }
}

/** Vendas (pedidos pagos) por dia nos últimos N dias, no fuso da loja. */
export function dailySales(orders: StatsOrder[], days: number, now: Date = new Date()) {
  const today = dayKey(now)
  const keys = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1))
  const totals = new Map(keys.map((k) => [k, 0]))
  for (const o of orders) {
    if (!isPaid(o.status)) continue
    const k = dayKey(new Date(o.createdAt))
    if (totals.has(k)) totals.set(k, (totals.get(k) ?? 0) + o.total)
  }
  return keys.map((k) => ({
    date: `${k.slice(8, 10)}/${k.slice(5, 7)}`,
    value: Math.round((totals.get(k) ?? 0) * 100) / 100,
  }))
}

const PALETTE = ["#BA7A72", "#E6A09A", "#D8A85F", "#8FAE9A", "#7A8CBA", "#B59AD8"]

function toSlices(counts: Map<string, number>) {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], i) => ({ label, value, color: PALETTE[i % PALETTE.length] ?? "#BA7A72" }))
}

/** Peças por categoria, nos pedidos não cancelados. */
export function itemsByCategory(orders: StatsOrder[]) {
  const counts = new Map<string, number>()
  for (const o of orders) {
    if (o.status === "cancelled") continue
    for (const item of o.items) {
      const label = item.categoryName ?? "Sem categoria"
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
  }
  return toSlices(counts)
}

/** Pedidos por forma de envio (uma por pedido), nos não cancelados. */
export function ordersByShipping(orders: StatsOrder[]) {
  const counts = new Map<string, number>()
  for (const o of orders) {
    if (o.status === "cancelled") continue
    const label = o.items[0]?.shippingName ?? "Não informada"
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return toSlices(counts)
}
