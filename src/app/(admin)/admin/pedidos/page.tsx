import Link from "next/link"
import { StatusBadge } from "@/components/ui/status-badge"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import { Search, ChevronRight } from "lucide-react"

export const metadata = {
  title: "Pedidos | Essência & Arte",
}

import { getOrders } from "@/server/queries/orders"

/** "Caneta Angel" ou, com várias peças (COE-13), "Caneta Angel + 2 itens". */
function itemsLabel(items: { products: { name: string } | null }[] | null | undefined): string {
  const first = items?.[0]?.products?.name || "Produto"
  const more = (items?.length ?? 0) - 1
  return more > 0 ? `${first} + ${more} ${more === 1 ? "item" : "itens"}` : first
}

export default async function AdminOrdersPage() {
  const orders = await getOrders()
  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Pedidos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie todas as suas encomendas aqui.
          </p>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
        {/* Toolbar */}
        <div className="flex flex-col gap-4 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar por código ou cliente..."
              className="flex h-10 w-full rounded-[var(--radius-md)] border border-input bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="flex gap-2">
            <select className="h-10 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto">
              <option value="all">Todos os status</option>
              {Object.entries(ORDER_STATUS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table/List */}
        <div className="grid gap-3 p-3 md:hidden">
          {orders.map((order) => (
            <article key={order.id} className="rounded-[var(--radius-lg)] border border-border bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">{order.code}</h2>
                  <p className="mt-1 truncate text-sm font-medium text-foreground">{order.customer_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(order.created_at || "").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
                <Link
                  href={`/admin/pedidos/${order.id}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
                >
                  <ChevronRight className="h-4 w-4" />
                  <span className="sr-only">Ver detalhes</span>
                </Link>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StatusBadge status={order.status as OrderStatus} size="sm" />
                <span className="text-sm font-semibold text-primary">
                  R$ {(order.total || 0).toFixed(2).replace(".", ",")}
                </span>
              </div>
              <p className="mt-3 truncate border-t border-border pt-3 text-sm text-muted-foreground">
                {itemsLabel(order.order_items)}
              </p>
            </article>
          ))}
          {orders.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhum pedido encontrado.
            </div>
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-medium">Código</th>
                <th className="px-6 py-4 font-medium">Data</th>
                <th className="px-6 py-4 font-medium">Cliente</th>
                <th className="px-6 py-4 font-medium">Produto</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 text-right font-medium">Total</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orders.map((order) => (
                <tr
                  key={order.id}
                  className="transition-colors hover:bg-muted/50"
                >
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-foreground">
                    {order.code}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-muted-foreground">
                    {new Date(order.created_at || "").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-foreground">
                    {order.customer_name}
                  </td>
                  <td className="px-6 py-4 text-muted-foreground">
                    {itemsLabel(order.order_items)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <StatusBadge status={order.status as OrderStatus} />
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right font-medium text-foreground">
                    R$ {(order.total || 0).toFixed(2).replace(".", ",")}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right">
                    <Link
                      href={`/admin/pedidos/${order.id}`}
                      className="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                    >
                      <ChevronRight className="h-4 w-4" />
                      <span className="sr-only">Ver detalhes</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
