"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  Clock,
  Package,
  Truck,
  Star,
  XCircle,
  MessageCircle,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { updateOrderStatus } from "../actions"
import { ORDER_STATUS } from "@/lib/constants"
import { buildWhatsAppUrl, customerWhatsAppUrl } from "@/lib/whatsapp"
import { mensagemCancelamentoNaoPago } from "@/lib/pedidos/mensagens"
import type { SituacaoDoPrazo } from "@/lib/pedidos/prazo"
import type { OrderStatus } from "@/lib/constants"
import { cn } from "@/lib/utils"

const statusConfig: Record<OrderStatus, { icon: React.ElementType; color: string; label: string }> = {
  pending_payment:   { icon: Clock,        color: "text-warning",     label: "Aguardar pagamento" },
  payment_confirmed: { icon: CheckCircle2, color: "text-success",     label: "Confirmar pagamento" },
  in_production:     { icon: Clock,        color: "text-primary",     label: "Iniciar produção" },
  ready:             { icon: Package,      color: "text-accent-foreground", label: "Marcar como pronto" },
  shipped:           { icon: Truck,        color: "text-blue-600",    label: "Marcar como enviado" },
  delivered:         { icon: Star,         color: "text-success",     label: "Confirmar entrega" },
  cancelled:         { icon: XCircle,      color: "text-destructive", label: "Cancelar pedido" },
}

interface Props {
  orderId: string
  currentStatus: string
  /** Próximos status permitidos, lidos da matriz do banco; null se não deu para ler. */
  nextStatuses: OrderStatus[] | null
  customerName: string
  customerPhone: string
  orderCode: string
  /** Só para pedido aguardando pagamento (item 39a): situação do prazo e data a partir da qual pode cancelar. */
  prazo?: { situacao: SituacaoDoPrazo; cancelavelDesde: string } | null
}

export function StatusActions({
  orderId,
  currentStatus,
  nextStatuses,
  customerName,
  customerPhone,
  orderCode,
  prazo = null,
}: Props) {
  const router = useRouter()
  const [isUpdating, setIsUpdating] = useState(false)
  const [pendingWhatsApp, setPendingWhatsApp] = useState<string | null>(null)
  // UI-7: cancelar devolve o estoque e não tem volta; pede confirmação.
  const [confirmingCancel, setConfirmingCancel] = useState(false)

  const validStatus = nextStatuses ?? []

  async function handleStatusUpdate(newStatus: OrderStatus) {
    setConfirmingCancel(false)
    setPendingWhatsApp(null)
    setIsUpdating(true)
    // Vai junto o status que a tela mostra: se o pedido mudou nesse meio tempo
    // (outra aba, outra pessoa), nada é alterado (item 37).
    let res: Awaited<ReturnType<typeof updateOrderStatus>>
    try {
      res = await updateOrderStatus(orderId, currentStatus, newStatus)
    } catch {
      // A chamada não chegou a responder (rede, servidor, versão nova publicada no
      // meio): o resultado é incerto. Recarrega e pede para conferir.
      toast.error(
        "Não foi possível confirmar a mudança (falha de conexão). A página foi recarregada: confira o status antes de tentar de novo.",
        { duration: 10000 }
      )
      router.refresh()
      return
    } finally {
      setIsUpdating(false)
    }

    if (!res.success) {
      // Sem mudança no banco: mostra o motivo e recarrega o pedido como está agora.
      toast.error(res.error ?? "Erro ao atualizar status", { duration: 8000 })
      router.refresh()
      return
    }

    toast.success(`Status atualizado para: ${ORDER_STATUS[newStatus]}`)
    // Pedido não pago cancelado: o PIX estático continua pagável, então a mensagem
    // pede ao cliente que não o use mais (item 39a).
    const url =
      currentStatus === "pending_payment" && newStatus === "cancelled"
        ? customerWhatsAppUrl(customerPhone, mensagemCancelamentoNaoPago({ nome: customerName, codigo: orderCode }))
        : buildWhatsAppUrl(customerPhone, newStatus, customerName, orderCode)
    setPendingWhatsApp(url)
  }

  return (
    <div className="space-y-3">
      {/* Status transition buttons */}
      <div className="space-y-2">
        {nextStatuses === null ? (
          <p className="text-sm text-destructive">
            Não foi possível carregar as ações deste pedido. Recarregue a página.
          </p>
        ) : validStatus.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma ação disponível para este status.</p>
        ) : (
          validStatus.map((status) => {
            const cfg = statusConfig[status]
            const Icon = cfg.icon
            return (
              <button
                key={status}
                disabled={isUpdating}
                onClick={() =>
                  status === "cancelled" ? setConfirmingCancel(true) : handleStatusUpdate(status)
                }
                className={cn(
                  "flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-border px-4 py-3 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50",
                  status === "cancelled" && "hover:border-destructive/40 hover:bg-destructive/5"
                )}
              >
                <Icon className={cn("h-4 w-4 shrink-0", cfg.color)} />
                {cfg.label}
              </button>
            )
          })
        )}
      </div>

      {confirmingCancel && (
        <div className="rounded-[var(--radius-lg)] border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm font-medium text-foreground">Cancelar o pedido {orderCode}?</p>
          <p className="mt-1 text-xs text-muted-foreground">
            O estoque das peças volta para o painel. Não dá para desfazer.
          </p>
          {prazo && (
            <ul data-testid="avisos-cancelamento" className="mt-2 list-disc space-y-1 pl-4 text-xs text-foreground">
              {prazo.situacao !== "pode_cancelar" && (
                <li>
                  Pelo combinado, o cancelamento por falta de pagamento fica para a partir de {prazo.cancelavelDesde}.
                  Antes disso, cancele só por outro motivo (por exemplo, a pedido do cliente).
                </li>
              )}
              <li>Se for por falta de pagamento, confira antes o extrato (roteiro em “Prazo de pagamento”).</li>
              <li>
                <span className="font-semibold">O PIX deste pedido não expira:</span> o cliente ainda consegue pagar depois
                do cancelamento. Avise-o com a mensagem que aparece em seguida.
              </li>
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => handleStatusUpdate("cancelled")}
              className="flex-1 rounded-[var(--radius-md)] bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-50"
            >
              Sim, cancelar
            </button>
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => setConfirmingCancel(false)}
              className="flex-1 rounded-[var(--radius-md)] border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      {/* WhatsApp notification prompt — appears after a status change */}
      {pendingWhatsApp && (
        <div className="mt-3 rounded-[var(--radius-lg)] border border-[#25D366]/30 bg-[#25D366]/5 p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-foreground">
              Notificar cliente sobre o novo status?
            </p>
            <button
              type="button"
              onClick={() => setPendingWhatsApp(null)}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <a
            href={pendingWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setPendingWhatsApp(null)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1da851]"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar mensagem no WhatsApp
          </a>
        </div>
      )}
    </div>
  )
}
