"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import {
  BarChart3,
  Clock,
  Package,
  ReceiptText,
  Settings2,
  ShoppingCart,
  Truck,
  Wallet,
  Wrench,
} from "lucide-react"
import { RevenueChart } from "@/components/admin/revenue-chart"
import { RecentOrdersPanel, type RecentOrder } from "@/components/admin/recent-orders-panel"
import { PieChart } from "@/components/admin/pie-chart"
import { gravarLocal, useValorLocal } from "@/lib/armazenamento-local"
import { formatBRL } from "@/lib/format"
import { FILTRO_A_REVISAR, PRAZO_PAGAMENTO_HORAS } from "@/lib/pedidos/prazo"
import { cn } from "@/lib/utils"

// v3: os blocos passaram a ter dados reais e aparecem por padrão. As escolhas
// salvas antes (que começavam sem nenhum bloco) são descartadas.
const STORAGE_KEY = "essencia-arte-admin-home-widgets-v3"

const quickLinks = [
  { id: "products", label: "Produtos", href: "/admin/produtos", icon: Package },
  { id: "orders", label: "Pedidos", href: "/admin/pedidos", icon: ShoppingCart },
  { id: "reports", label: "Relatórios", href: "/admin/relatorios", icon: BarChart3 },
  { id: "finance", label: "Financeiro", href: "/admin/financeiro", icon: ReceiptText },
]

const suggestedLinkIds = ["products", "orders", "reports"]

const widgetOptions = [
  { id: "kpis", label: "Situação dos pedidos" },
  { id: "revenue", label: "Vendas 7 dias" },
  { id: "orders", label: "Últimos pedidos" },
  { id: "reports", label: "Resumo de 30 dias" },
] as const

type WidgetId = (typeof widgetOptions)[number]["id"]

const defaultWidgets: WidgetId[] = widgetOptions.map((w) => w.id)
const defaultLinks = ["products", "orders"]

type HomePrefs = { links: string[]; widgets: WidgetId[] }

const defaultPrefs: HomePrefs = { links: defaultLinks, widgets: defaultWidgets }

/**
 * Preferências guardadas no navegador. Sem valor, no servidor e na hidratação
 * (undefined): as padrão, as mesmas do HTML. Antes, o estado inicial já lia o
 * armazenamento na hidratação: com escolhas salvas, o navegador divergia do
 * servidor; e, com os dados do site bloqueados, a leitura lançava (HIG-16).
 */
function parseHomePrefs(saved: string | null | undefined): HomePrefs {
  if (!saved) return defaultPrefs
  try {
    const parsed = JSON.parse(saved) as { links?: unknown; widgets?: unknown }
    return {
      links: Array.isArray(parsed.links) ? parsed.links.filter((l): l is string => typeof l === "string") : defaultLinks,
      widgets: Array.isArray(parsed.widgets)
        ? parsed.widgets.filter((w): w is WidgetId => widgetOptions.some((o) => o.id === w))
        : defaultWidgets,
    }
  } catch {
    return defaultPrefs
  }
}

type Slice = { label: string; value: number; color: string }

export interface AdminHomeProps {
  situation: {
    awaitingPayment: { count: number; deposit: number }
    toProduce: number
    readyOrShipped: number
    toCollect: { count: number; balance: number }
  }
  /** Aguardando pagamento passado o prazo (item 39a). */
  revisao: { aRevisar: number; podeCancelar: number }
  monthSales: { sales: number; paidOrders: number }
  revenue: { date: string; value: number }[]
  /** Livro financeiro (39c-2b): o que falta receber. null: não deu para ler. */
  livro?: { entradasAReceber: number; restanteAReceber: number } | null
  recentOrders: RecentOrder[]
  byCategory: Slice[]
  byShipping: Slice[]
}

export function AdminHome({
  situation,
  revisao,
  monthSales,
  revenue,
  livro = null,
  recentOrders,
  byCategory,
  byShipping,
}: AdminHomeProps) {
  const saved = useValorLocal(STORAGE_KEY)
  const { links: selectedLinks, widgets: selectedWidgets } = useMemo(() => parseHomePrefs(saved), [saved])
  const [customizing, setCustomizing] = useState(false)
  const enabled = useMemo(() => new Set(selectedWidgets), [selectedWidgets])

  // Grava só quando a administração muda uma escolha (antes, a cada carga).
  function savePrefs(prefs: HomePrefs) {
    gravarLocal(STORAGE_KEY, JSON.stringify(prefs))
  }

  function toggleLink(id: string) {
    const links = selectedLinks.includes(id) ? selectedLinks.filter((item) => item !== id) : [...selectedLinks, id]
    savePrefs({ links, widgets: selectedWidgets })
  }

  function toggleWidget(id: WidgetId) {
    const widgets = selectedWidgets.includes(id) ? selectedWidgets.filter((item) => item !== id) : [...selectedWidgets, id]
    savePrefs({ links: selectedLinks, widgets })
  }

  const visibleLinks = quickLinks.filter((link) => selectedLinks.includes(link.id))
  const suggestedLinks = quickLinks.filter((link) => suggestedLinkIds.includes(link.id))

  const kpis = [
    {
      label: "Aguardando pagamento",
      value: String(situation.awaitingPayment.count),
      hint: `${livro ? `${formatBRL(livro.entradasAReceber)} de entradas a receber · ` : ""}${revisao.aRevisar} a revisar`,
      href: "/admin/pedidos?status=pending_payment",
      icon: Clock,
    },
    {
      label: "Para produzir",
      value: String(situation.toProduce),
      hint: "Pagos ou em produção",
      href: "/admin/pedidos?status=a-produzir",
      icon: Wrench,
    },
    {
      label: "Prontos ou enviados",
      value: String(situation.readyOrShipped),
      hint: "Aguardando entrega",
      href: "/admin/pedidos?status=prontos",
      icon: Truck,
    },
    {
      label: "Vendas no mês",
      value: formatBRL(monthSales.sales),
      hint: `${monthSales.paidOrders} ${monthSales.paidOrders === 1 ? "pedido pago" : "pedidos pagos"} (valor dos pedidos, não é caixa)${livro ? ` · ${formatBRL(livro.restanteAReceber)} de restante a receber` : ""}`,
      href: "/admin/financeiro",
      icon: Wallet,
    },
  ]

  return (
    <div className="min-w-0 max-w-full space-y-6 overflow-hidden sm:space-y-8">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Home
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-5 text-muted-foreground sm:text-base">
            Situação da loja a partir dos pedidos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCustomizing((value) => !value)}
          className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted sm:w-auto"
        >
          <Settings2 className="h-4 w-4" />
          Personalizar Home
        </button>
      </div>

      {customizing && (
        <section className="grid min-w-0 gap-5 rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:p-5 lg:grid-cols-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Atalhos favoritos</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {quickLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => toggleLink(link.id)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    selectedLinks.includes(link.id)
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Blocos</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {widgetOptions.map((widget) => (
                <button
                  key={widget.id}
                  type="button"
                  onClick={() => toggleWidget(widget.id)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    selectedWidgets.includes(widget.id)
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {widget.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Pedidos a revisar (item 39a): sempre visível, independente da personalização. */}
      {revisao.aRevisar > 0 && (
        <Link
          href={`/admin/pedidos?status=${FILTRO_A_REVISAR}`}
          data-testid="aviso-a-revisar"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-warning/50 bg-warning/10 p-4 text-sm transition-colors hover:bg-warning/15"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <span className="text-foreground">
            <span className="font-semibold">
              {revisao.aRevisar} {revisao.aRevisar === 1 ? "pedido a revisar" : "pedidos a revisar"}
            </span>{" "}
            (aguardando pagamento há mais de {PRAZO_PAGAMENTO_HORAS} h)
            {revisao.podeCancelar > 0 &&
              `; ${revisao.podeCancelar} ${revisao.podeCancelar === 1 ? "já pode ser cancelado" : "já podem ser cancelados"}, se você decidir, depois de conferir o extrato`}
            . <span className="font-semibold text-primary">Ver pedidos a revisar</span>
          </span>
        </Link>
      )}

      {enabled.has("kpis") && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((kpi) => (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="group rounded-[var(--radius-lg)] border border-border bg-card p-5 shadow-soft transition-all hover:border-primary/30 hover:shadow-card"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-muted-foreground">{kpi.label}</p>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <kpi.icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">{kpi.value}</p>
              <p className="mt-1 text-xs text-muted-foreground group-hover:text-foreground">{kpi.hint}</p>
            </Link>
          ))}
        </div>
      )}

      <section className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">Atalhos</h2>
          <span className="text-xs text-muted-foreground">Edite em “Personalizar Home”</span>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(visibleLinks.length > 0 ? visibleLinks : suggestedLinks).map((link) => (
            <Link
              key={link.id}
              href={link.href}
              className="group flex min-w-0 items-center gap-3 rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-card"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <link.icon className="h-5 w-5" />
              </div>
              <p className="font-display text-lg font-semibold text-foreground">{link.label}</p>
            </Link>
          ))}
        </div>
      </section>

      {enabled.has("revenue") && (
        <section className="min-w-0 rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:p-6">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Vendas confirmadas (últimos 7 dias)
          </h2>
          <p className="text-xs text-muted-foreground">
            Total dos pedidos com entrada paga, pelo dia do pedido.
          </p>
          <div className="mt-4 min-w-0">
            <RevenueChart data={revenue} />
          </div>
        </section>
      )}

      {enabled.has("orders") && (
        <section className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-border p-4 sm:p-5">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Últimos pedidos
            </h2>
            <Link href="/admin/pedidos" className="shrink-0 text-xs font-semibold text-primary hover:underline">
              Ver todos
            </Link>
          </div>
          <RecentOrdersPanel orders={recentOrders} />
        </section>
      )}

      {enabled.has("reports") && (
        <section className="rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-foreground">Últimos 30 dias</h2>
            <Link href="/admin/relatorios" className="shrink-0 text-xs font-semibold text-primary hover:underline">
              Ver relatórios
            </Link>
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <div className="min-w-0">
              <h3 className="mb-3 text-sm font-semibold text-foreground">Peças por categoria</h3>
              <PieChart data={byCategory} unit="peças" />
            </div>
            <div className="min-w-0">
              <h3 className="mb-3 text-sm font-semibold text-foreground">Formas de entrega</h3>
              <PieChart data={byShipping} />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
