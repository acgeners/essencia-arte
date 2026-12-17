import Link from "next/link"
import { StatusBadge } from "@/components/ui/status-badge"
import { ORDER_STATUS, ORDER_STATUS_GROUPS, type OrderStatus } from "@/lib/constants"
import { formatDateTime } from "@/lib/format"
import { AlertTriangle, ChevronRight } from "lucide-react"
import { conferirConfiguracaoPix } from "@/lib/pix"
import { emDemonstracao } from "@/lib/demonstracao"
import { getOrders } from "@/server/queries/orders"
import { agoraDoServidor } from "@/server/agora"
import { FILTRO_A_REVISAR, precisaRevisao, situacaoDoPrazo, tempoDecorrido, ROTULO_SITUACAO } from "@/lib/pedidos/prazo"
import { cn } from "@/lib/utils"
import { OrderFilters } from "./order-filters"
import { ProtecaoCompras } from "./protecao-compras"

export const metadata = {
  title: "Pedidos | Essência & Arte",
}

/** Idade e situação do prazo de um pedido aguardando pagamento (item 39a); nada para os outros status. */
function PrazoNaLista({ status, createdAt, agora }: { status: string; createdAt: string | null; agora: Date }) {
  if (status !== "pending_payment" || !createdAt) return null
  const situacao = situacaoDoPrazo(createdAt, agora)
  return (
    <span
      data-testid="prazo-na-lista"
      data-situacao={situacao}
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        situacao === "no_prazo" && "bg-muted text-muted-foreground",
        situacao === "a_revisar" && "bg-warning/15 text-warning",
        situacao === "pode_cancelar" && "bg-destructive/10 text-destructive"
      )}
    >
      {situacao === "no_prazo" ? tempoDecorrido(createdAt, agora) : `${ROTULO_SITUACAO[situacao]} · ${tempoDecorrido(createdAt, agora)}`}
    </span>
  )
}

const destacar = (status: string, createdAt: string | null, agora: Date) =>
  status === "pending_payment" && !!createdAt && precisaRevisao(situacaoDoPrazo(createdAt, agora))

/**
 * "Caneta Angel" ou, com várias peças (COE-13), "Caneta Angel + 2 itens". O nome
 * é o contratado (bloco F: o do instantâneo); nos pedidos antigos, o atual.
 */
function itemsLabel(
  items: { products: { name: string } | null; nome_contratado?: string | null }[] | null | undefined
): string {
  const first = items?.[0]?.nome_contratado || items?.[0]?.products?.name || "Produto"
  const more = (items?.length ?? 0) - 1
  return more > 0 ? `${first} + ${more} ${more === 1 ? "item" : "itens"}` : first
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q : ""
  const rawStatus = typeof params.status === "string" ? params.status : ""
  const status =
    rawStatus in ORDER_STATUS || rawStatus in ORDER_STATUS_GROUPS || rawStatus === FILTRO_A_REVISAR ? rawStatus : ""
  // Um único "agora" do servidor para o filtro e para as marcações (item 39a).
  const agora = agoraDoServidor()
  const orders = await getOrders({ q, status, agora })
  const filtered = !!q || !!status
  // Sem PIX válido a loja não aceita pedidos (item 38): o aviso não pode passar despercebido.
  const pix = conferirConfiguracaoPix()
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

      {emDemonstracao() && (
        <div role="status" data-testid="painel-demonstracao" className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-border bg-muted/40 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div>
            <p className="font-semibold text-foreground">Modo demonstração: a loja não aceita pedidos nem gera PIX.</p>
            <p className="mt-1 text-muted-foreground">
              Os links de WhatsApp levam à página da demonstração. Para voltar a vender, siga o procedimento em docs/PROCEDIMENTO-MODO-DEMONSTRACAO.md.
            </p>
          </div>
        </div>
      )}
      {!pix.ok && !emDemonstracao() && (
        <div role="alert" className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <div>
            <p className="font-semibold text-destructive">PIX com problema: o site não está aceitando pedidos.</p>
            <p className="mt-1 text-foreground">Corrija na Vercel (variáveis PIX_*) e refaça o deploy: {pix.problemas.join("; ")}.</p>
          </div>
        </div>
      )}
      {/* Proteção contra pedidos abusivos (item 39b) */}
      <ProtecaoCompras />
      {pix.avisos.length > 0 && (
        <p className="rounded-[var(--radius-md)] bg-warning/10 px-4 py-2 text-xs text-foreground">
          PIX: {pix.avisos.join("; ")}.
        </p>
      )}

      <div className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
        {/* Busca e filtro (UI-4): na URL, ?q= e ?status= */}
        <OrderFilters q={q} status={status} />

        <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}
          {filtered ? " encontrados com os filtros" : ""}
        </p>

        {orders.length === 0 && (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">
            {filtered ? "Nenhum pedido com esses filtros." : "Nenhum pedido ainda."}
          </p>
        )}

        {/* Table/List */}
        <div className="grid gap-3 p-3 md:hidden">
          {orders.map((order) => (
            <article
              key={order.id}
              className={cn(
                "rounded-[var(--radius-lg)] border border-border bg-background p-4",
                destacar(order.status, order.created_at, agora) && "border-warning/50 bg-warning/5"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">{order.code}</h2>
                  <p className="mt-1 truncate text-sm font-medium text-foreground">{order.customer_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {order.created_at ? formatDateTime(order.created_at) : "—"}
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
                <PrazoNaLista status={order.status} createdAt={order.created_at} agora={agora} />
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

        <div className={orders.length > 0 ? "hidden overflow-x-auto md:block" : "hidden"}>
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
                  className={cn(
                    "transition-colors hover:bg-muted/50",
                    destacar(order.status, order.created_at, agora) && "bg-warning/5"
                  )}
                >
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-foreground">
                    {order.code}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-muted-foreground">
                    {order.created_at ? formatDateTime(order.created_at) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-foreground">
                    {order.customer_name}
                  </td>
                  <td className="px-6 py-4 text-muted-foreground">
                    {itemsLabel(order.order_items)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={order.status as OrderStatus} />
                      <PrazoNaLista status={order.status} createdAt={order.created_at} agora={agora} />
                    </div>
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
