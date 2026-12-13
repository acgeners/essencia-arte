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

export const metadata = {
  title: "Home Admin | Essência & Arte",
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

  return (
    <AdminHome
      situation={{
        awaitingPayment: situation.awaitingPayment,
        toProduce: situation.toProduce,
        readyOrShipped: situation.readyOrShipped,
        toCollect: situation.toCollect,
      }}
      revisao={revisao}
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
