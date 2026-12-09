import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, ChevronRight, Clock } from "lucide-react"
import { StatusBadge } from "@/components/ui/status-badge"
import { getStatsOrders } from "@/server/queries/admin-stats"
import { currentSituation, periodRange, periodSummary, type StatsOrder } from "@/lib/admin-stats"
import { formatBRL, formatDateTime } from "@/lib/format"

export const metadata = {
  title: "Financeiro | Admin",
}

export default async function AdminFinancePage() {
  // Valores reais dos pedidos (Fase 3B / UI-3). Antes, os números eram
  // fabricados. O pagamento é por PIX estático, confirmado à mão no pedido:
  // não há transações para conciliar, só pedidos com entrada e restante.
  const orders = await getStatsOrders()
  const situation = currentSituation(orders)
  const month = periodRange("mes")
  const monthSummary = periodSummary(
    orders.filter((o) => {
      const t = new Date(o.createdAt).getTime()
      return t >= month.start.getTime() && t < month.end.getTime()
    })
  )

  const stats = [
    {
      label: "Entradas a confirmar",
      value: formatBRL(situation.awaitingPayment.deposit),
      hint: `${situation.awaitingPayment.count} ${situation.awaitingPayment.count === 1 ? "pedido aguardando" : "pedidos aguardando"} o PIX`,
      icon: Clock,
    },
    {
      label: "A receber na entrega",
      value: formatBRL(situation.toCollect.balance),
      hint: `Restante de ${situation.toCollect.count} ${situation.toCollect.count === 1 ? "pedido pago" : "pedidos pagos"}, ainda não entregues`,
      icon: ArrowDownRight,
    },
    {
      label: "Entradas recebidas no mês",
      value: formatBRL(monthSummary.depositsReceived),
      hint: `${monthSummary.paidOrders} ${monthSummary.paidOrders === 1 ? "pedido pago" : "pedidos pagos"} feitos neste mês`,
      icon: ArrowUpRight,
    },
  ]

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Financeiro</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Entradas (50%, por PIX) e restantes a receber, a partir dos pedidos. A entrada conta como recebida quando o pagamento é confirmado no pedido.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-[var(--radius-lg)] border border-border bg-card p-5 shadow-soft">
            <div className="flex items-center gap-2">
              <stat.icon className="h-4 w-4 text-primary" />
              <p className="text-sm font-medium text-muted-foreground">{stat.label}</p>
            </div>
            <p className="mt-2 text-2xl font-bold text-foreground">{stat.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{stat.hint}</p>
          </div>
        ))}
      </div>

      <OrdersTable
        title="Aguardando o PIX da entrada"
        empty="Nenhum pedido aguardando pagamento."
        orders={situation.awaitingOrders}
        amountLabel="Entrada"
        amount={(o) => o.deposit}
      />

      <OrdersTable
        title="Restante a receber na entrega"
        empty="Nenhum restante a receber."
        orders={situation.toCollectOrders}
        amountLabel="Restante"
        amount={(o) => o.balance}
      />
    </div>
  )
}

function OrdersTable({
  title,
  empty,
  orders,
  amountLabel,
  amount,
}: {
  title: string
  empty: string
  orders: StatsOrder[]
  amountLabel: string
  amount: (o: StatsOrder) => number
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
      <h2 className="border-b border-border p-4 font-display text-lg font-semibold text-foreground sm:px-6">
        {title}
      </h2>
      {orders.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/admin/pedidos/${o.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 sm:px-6"
              >
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-foreground">{o.code}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {o.customerName} · {formatDateTime(o.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge status={o.status} size="sm" className="hidden sm:inline-flex" />
                  <div className="text-right">
                    <p className="text-[10px] uppercase text-muted-foreground">{amountLabel}</p>
                    <p className="text-sm font-semibold text-foreground">{formatBRL(amount(o))}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
