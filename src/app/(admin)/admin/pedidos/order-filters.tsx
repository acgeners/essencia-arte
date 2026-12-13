"use client"

import Link from "next/link"
import { Search } from "lucide-react"
import { ORDER_STATUS, ORDER_STATUS_GROUPS } from "@/lib/constants"
import { FILTRO_A_REVISAR, ROTULO_FILTRO_A_REVISAR } from "@/lib/pedidos/prazo"

/**
 * Busca e filtro da lista de pedidos (UI-4). Formulário GET: os filtros ficam
 * na URL (?q=&status=), então o link pode ser salvo e a Home aponta para a
 * lista já filtrada. Trocar o status já filtra; a busca, com Enter ou o botão.
 */
export function OrderFilters({ q, status }: { q: string; status: string }) {
  const hasFilters = !!q || !!status
  return (
    <form
      action="/admin/pedidos"
      className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex w-full gap-2 sm:max-w-md">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={60}
            placeholder="Código, cliente ou telefone"
            aria-label="Buscar pedidos por código, cliente ou telefone"
            className="flex h-10 w-full rounded-[var(--radius-md)] border border-input bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <button
          type="submit"
          className="h-10 shrink-0 rounded-[var(--radius-md)] border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted"
        >
          Buscar
        </button>
      </div>
      <div className="flex items-center gap-3">
        {hasFilters && (
          <Link href="/admin/pedidos" className="shrink-0 text-xs font-semibold text-primary hover:underline">
            Limpar filtros
          </Link>
        )}
        <select
          name="status"
          defaultValue={status}
          aria-label="Filtrar por status"
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className="h-10 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
        >
          <option value="">Todos os status</option>
          <option value={FILTRO_A_REVISAR}>{ROTULO_FILTRO_A_REVISAR}</option>
          <optgroup label="Grupos">
            {Object.entries(ORDER_STATUS_GROUPS).map(([value, group]) => (
              <option key={value} value={value}>
                {group.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Status">
            {Object.entries(ORDER_STATUS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
    </form>
  )
}
