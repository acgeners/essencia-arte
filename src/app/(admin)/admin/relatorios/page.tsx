import Link from "next/link"
import { PieChart } from "@/components/admin/pie-chart"
import { BarChart3, FileDown, ShoppingCart, TrendingUp, XCircle } from "lucide-react"
import { getStatsOrders } from "@/server/queries/admin-stats"
import {
  PERIODS,
  itemsByCategory,
  ordersByShipping,
  parsePeriod,
  periodRange,
  periodSummary,
  type PeriodId,
} from "@/lib/admin-stats"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata = {
  title: "Relatórios | Admin",
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  // Números reais dos pedidos do período (Fase 3B / UI-3). Antes, tudo era
  // fabricado ("taxa de conversão", "tempo médio de produção"), e o seletor de
  // período e o botão de exportar não faziam nada.
  const period = parsePeriod((await searchParams).periodo)
  const range = periodRange(period)
  const all = await getStatsOrders(range.start.toISOString())
  const orders = all.filter((o) => new Date(o.createdAt).getTime() < range.end.getTime())
  const summary = periodSummary(orders)

  const cards = [
    { label: "Pedidos", value: String(summary.orders), hint: `${summary.paidOrders} com entrada paga`, icon: ShoppingCart },
    { label: "Vendas confirmadas", value: formatBRL(summary.sales), hint: "Total dos pedidos pagos", icon: TrendingUp },
    { label: "Ticket médio", value: formatBRL(summary.averageTicket), hint: "Por pedido pago", icon: BarChart3 },
    { label: "Cancelados", value: String(summary.cancelled), hint: "No período", icon: XCircle },
  ]

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-6 overflow-hidden sm:space-y-8">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Relatórios
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pedidos feitos no período ({PERIODS[period].toLowerCase()}). Pago = entrada confirmada no painel.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <nav className="flex flex-wrap gap-1.5" aria-label="Período">
            {(Object.keys(PERIODS) as PeriodId[]).map((id) => (
              <Link
                key={id}
                href={`/admin/relatorios?periodo=${id}`}
                aria-current={id === period ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  id === period
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                )}
              >
                {PERIODS[id]}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            disabled
            title="Em breve"
            className="inline-flex h-9 cursor-not-allowed items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border px-3 text-xs font-semibold text-muted-foreground opacity-70"
          >
            <FileDown className="h-4 w-4" />
            Exportar
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase">Em breve</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-soft">
            <div className="flex items-center gap-3">
              <card.icon className="h-5 w-5 text-primary" />
              <span className="text-xs font-medium uppercase text-muted-foreground">{card.label}</span>
            </div>
            <p className="mt-2 text-xl font-bold text-foreground">{card.value}</p>
            <p className="text-xs text-muted-foreground">{card.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="min-w-0 rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Peças por categoria
            </h2>
            <p className="text-xs text-muted-foreground">
              Peças dos pedidos não cancelados do período.
            </p>
          </div>
          <PieChart data={itemsByCategory(orders)} unit="peças" />
        </section>

        <section className="min-w-0 rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Formas de entrega
            </h2>
            <p className="text-xs text-muted-foreground">
              Pedidos não cancelados do período, por forma de envio.
            </p>
          </div>
          <PieChart data={ordersByShipping(orders)} />
        </section>
      </div>
    </div>
  )
}
