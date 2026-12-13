import Link from "next/link"
import { Clock } from "lucide-react"
import { FILTRO_A_REVISAR, PRAZO_PAGAMENTO_HORAS } from "@/lib/pedidos/prazo"
import type { ReservaNaoPaga } from "@/server/queries/admin/inventory"

/**
 * Materiais reservados por pedidos aguardando pagamento (item 39a): ajuda a ver
 * quanto do estoque está preso em pedidos não pagos, e quanto disso já está a
 * revisar. Só leitura.
 */
export function ReservasNaoPagas({ reservas }: { reservas: ReservaNaoPaga[] }) {
  return (
    <section data-testid="reservas-nao-pagas" className="mb-6 rounded-md border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Clock className="h-4 w-4 text-warning" />
        <h2 className="text-sm font-semibold text-foreground">Reservado por pedidos aguardando pagamento</h2>
      </div>
      {reservas.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum material reservado por pedido não pago.</p>
      ) : (
        <>
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Material</th>
                <th className="px-4 py-2 text-right font-medium">Reservado</th>
                <th className="px-4 py-2 text-right font-medium">Em pedidos a revisar</th>
                <th className="px-4 py-2 text-right font-medium">Pedidos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {reservas.map((r) => (
                <tr key={r.optionId} data-testid="reserva" data-opcao={r.optionId}>
                  <td className="px-4 py-2 font-medium text-foreground">{r.nome}</td>
                  <td className="px-4 py-2 text-right text-foreground" data-campo="reservado">{r.reservado}</td>
                  <td className={`px-4 py-2 text-right ${r.aRevisar > 0 ? "font-semibold text-warning" : "text-muted-foreground"}`} data-campo="a-revisar">
                    {r.aRevisar}
                  </td>
                  <td className="px-4 py-2 text-right text-muted-foreground">{r.pedidos}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
            Essas unidades já saíram da quantidade em estoque e voltam se o pedido for cancelado. &quot;A revisar&quot; =
            aguardando pagamento há mais de {PRAZO_PAGAMENTO_HORAS} h.{" "}
            <Link href={`/admin/pedidos?status=${FILTRO_A_REVISAR}`} className="font-semibold text-primary hover:underline">
              Ver pedidos a revisar
            </Link>
          </p>
        </>
      )}
    </section>
  )
}
