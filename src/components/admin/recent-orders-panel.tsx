"use client"

import { useState } from "react"
import Link from "next/link"
import { StatusBadge } from "@/components/ui/status-badge"
import type { OrderStatus } from "@/lib/constants"
import { cn } from "@/lib/utils"

export interface RecentOrder {
  id: string
  code: string
  customerName: string
  /** Já formatada no servidor (fuso da loja), para não divergir na hidratação. */
  date: string
  status: OrderStatus
}

const TABS: { label: string; statuses: OrderStatus[] | null }[] = [
  { label: "Todos", statuses: null },
  { label: "Aguardando pagamento", statuses: ["pending_payment"] },
  { label: "Para produzir", statuses: ["payment_confirmed", "in_production"] },
  { label: "Prontos ou enviados", statuses: ["ready", "shipped"] },
  { label: "Entregues", statuses: ["delivered"] },
]

export function RecentOrdersPanel({ orders }: { orders: RecentOrder[] }) {
  const [tab, setTab] = useState(0)
  const statuses = TABS[tab]?.statuses ?? null
  const filtered = statuses ? orders.filter((o) => statuses.includes(o.status)) : orders

  return (
    <div>
      <div className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2 sm:gap-2 sm:px-5">
        {TABS.map((t, i) => (
          <button
            key={t.label}
            type="button"
            onClick={() => setTab(i)}
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors",
              tab === i
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-border">
        {filtered.length === 0 && (
          <li className="px-5 py-8 text-center text-sm text-muted-foreground">
            {orders.length === 0 ? "Nenhum pedido ainda." : "Nenhum pedido recente nesta aba."}
          </li>
        )}
        {filtered.map((o) => (
          <li key={o.id}>
            <Link
              href={`/admin/pedidos/${o.id}`}
              className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 sm:px-5"
            >
              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold text-foreground">{o.code}</p>
                <p className="truncate text-xs text-muted-foreground">{o.customerName}</p>
                <p className="text-[10px] text-muted-foreground">{o.date}</p>
              </div>
              <StatusBadge status={o.status} size="sm" className="shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
