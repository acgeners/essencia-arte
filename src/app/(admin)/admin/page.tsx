import { AdminHome } from "@/components/admin/admin-home"
import { getStatsOrders } from "@/server/queries/admin-stats"
import { formatDateTime } from "@/lib/format"
import {
  currentSituation,
  dailySales,
  itemsByCategory,
  ordersByShipping,
  periodRange,
  periodSummary,
  revisaoDePagamentos,
} from "@/lib/admin-stats"
import { agoraDoServidor } from "@/server/agora"
import { getResumoFinanceiro } from "@/server/queries/pagamentos"
import { diaEmSaoPaulo } from "@/lib/pagamentos/livro"

export const metadata = {
  title: { absolute: "Início · Painel | Essência & Arte" },
}

export default async function AdminHomePage() {
  // Números reais a partir dos pedidos (Fase 3B / UI-3). Antes, a Home mostrava
  // dados fabricados e abria vazia, em modo de personalização.
  const orders = await getStatsOrders()
  const month = periodRange("mes")
  const last30 = periodRange("30d")
  const inRange = (range: { start: Date; end: Date }) =>
    orders.filter((o) => {
      const t = new Date(o.createdAt).getTime()
      return t >= range.start.getTime() && t < range.end.getTime()
    })
  const last30Orders = inRange(last30)
  const situation = currentSituation(orders)
  // Pedidos a revisar (item 39a), com o horário do servidor.
  const revisao = revisaoDePagamentos(orders, agoraDoServidor())
  // O que falta receber vem do livro financeiro (item 39c-2b), e não do status.
  let livro: { entradasAReceber: number; restanteAReceber: number } | null = null
  try {
    const hoje = diaEmSaoPaulo(agoraDoServidor())
    const r = await getResumoFinanceiro(hoje, hoje)
    const v = (s: string) => Number(r.posicao[s]?.valor ?? 0)
    livro = { entradasAReceber: v("aguardando_entrada") + v("entrada_parcial"), restanteAReceber: v("restante_a_receber") }
  } catch (e: unknown) {
    console.error("Resumo financeiro (início):", e instanceof Error ? e.message : "erro")
  }

  return (
    <AdminHome
      situation={{
        awaitingPayment: situation.awaitingPayment,
        toProduce: situation.toProduce,
        readyOrShipped: situation.readyOrShipped,
        toCollect: situation.toCollect,
      }}
      revisao={revisao}
      livro={livro}
      monthSales={periodSummary(inRange(month))}
      revenue={dailySales(orders, 7)}
      recentOrders={orders.slice(0, 6).map((o) => ({
        id: o.id,
        code: o.code,
        customerName: o.customerName,
        date: formatDateTime(o.createdAt),
        status: o.status,
      }))}
      byCategory={itemsByCategory(last30Orders)}
      byShipping={ordersByShipping(last30Orders)}
    />
  )
}
