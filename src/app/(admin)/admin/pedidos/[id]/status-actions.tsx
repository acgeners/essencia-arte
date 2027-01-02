"use client"

import { useState } from "react"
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
import { cancelarPedido, updateOrderStatus } from "../actions"
import { ORDER_STATUS } from "@/lib/constants"
import { buildWhatsAppUrl, customerWhatsAppUrl } from "@/lib/whatsapp"
import { mensagemCancelamentoNaoPago } from "@/lib/pedidos/mensagens"
import type { SituacaoDoPrazo } from "@/lib/pedidos/prazo"
import { lerDecisao, resumoDaDevolucao, tipoDeDevolucao, type MaterialReservado } from "@/lib/pedidos/devolucao"
import { ConfirmacaoFinanceira } from "./confirmacao-financeira"
import { useAtualizacaoDoPedido } from "./atualizacao"
import type { OrderStatus } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { formatBRL } from "@/lib/format"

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
  /** Materiais reservados pelo pedido (item 39c-1); null se o pedido é antigo, sem registro da reserva. */
  materiais: MaterialReservado[] | null
  /**
   * Livro financeiro (itens 39c-2a e 39c-2b): o líquido, a situação, a entrada e o
   * total (aviso no cancelamento; confirmação de pagamento e de entrega).
   * null: não deu para ler o livro.
   */
  financeiro?: { liquido: number; situacao: string; entrada: number; total: number; versaoLivro: number } | null
  /** txid do PIX do pedido (para não confundir com o identificador da transação) e o dia em São Paulo. */
  pixTxid?: string | null
  hoje?: string
}

export function StatusActions({
  orderId,
  currentStatus,
  nextStatuses,
  customerName,
  customerPhone,
  orderCode,
  prazo = null,
  materiais,
  financeiro = null,
  pixTxid = null,
  hoje = "",
}: Props) {
  // HIG-19: uma atualização da página por vez; os botões esperam os dados novos.
  const { atualizando, atualizar } = useAtualizacaoDoPedido()
  const [isUpdating, setIsUpdating] = useState(false)
  const [pendingWhatsApp, setPendingWhatsApp] = useState<string | null>(null)
  // UI-7: cancelar devolve o estoque e não tem volta; pede confirmação.
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  // Item 39c-2b: pagamento e entrega se confirmam pelo livro, com o recebimento.
  const [confirmando, setConfirmando] = useState<"pagamento" | "entrega" | null>(null)
  // Item 39c-1: quanto de cada material volta ao estoque. Começa vazio: o vazio
  // não é 0, e o botão só libera com tudo informado.
  const [valores, setValores] = useState<Record<string, string>>({})

  const validStatus = nextStatuses ?? []
  const tipo = tipoDeDevolucao(currentStatus, materiais)
  const decisao = tipo === "decisao" && materiais ? lerDecisao(materiais, valores) : null
  const podeConfirmar = !isUpdating && (decisao === null || decisao.completa)
  const nomes = Object.fromEntries((materiais ?? []).map((m) => [m.id, m.nome]))

  function abrirCancelamento() {
    setValores({})
    setPendingWhatsApp(null)
    setConfirmingCancel(true)
  }

  async function handleCancel() {
    if (decisao && !decisao.completa) return
    const devolver = decisao ? decisao.devolver : null
    setPendingWhatsApp(null)
    setIsUpdating(true)
    let res: Awaited<ReturnType<typeof cancelarPedido>>
    try {
      res = await cancelarPedido(orderId, currentStatus, devolver)
    } catch {
      toast.error(
        "Não foi possível confirmar o cancelamento (falha de conexão). A página foi recarregada: confira o status e a devolução antes de tentar de novo.",
        { duration: 10000 }
      )
      setConfirmingCancel(false)
      atualizar()
      return
    } finally {
      setIsUpdating(false)
    }

    if (!res.success) {
      toast.error(res.error ?? "Erro ao cancelar o pedido", { duration: 10000 })
      // Conflito ou resultado incerto: o pedido mudou; recarrega e fecha a confirmação.
      // Recusa da decisão: mantém os campos para corrigir.
      if (res.conflict || res.uncertain) setConfirmingCancel(false)
      atualizar()
      return
    }

    setConfirmingCancel(false)
    toast.success(`Pedido cancelado. ${resumoDaDevolucao(res.devolucao, nomes)}`, { duration: 10000 })
    // Pedido não pago cancelado: o PIX estático continua pagável, então a mensagem
    // pede ao cliente que não o use mais (item 39a).
    setPendingWhatsApp(
      currentStatus === "pending_payment"
        ? customerWhatsAppUrl(customerPhone, mensagemCancelamentoNaoPago({ nome: customerName, codigo: orderCode }))
        : buildWhatsAppUrl(customerPhone, "cancelled", customerName, orderCode)
    )
  }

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
      atualizar()
      return
    } finally {
      setIsUpdating(false)
    }

    if (!res.success) {
      // Sem mudança no banco: mostra o motivo e recarrega o pedido como está agora.
      toast.error(res.error ?? "Erro ao atualizar status", { duration: 8000 })
      atualizar()
      return
    }

    toast.success(`Status atualizado para: ${ORDER_STATUS[newStatus]}`)
    setPendingWhatsApp(buildWhatsAppUrl(customerPhone, newStatus, customerName, orderCode))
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
                disabled={isUpdating || atualizando}
                onClick={() => {
                  if (status === "cancelled") return abrirCancelamento()
                  if (status === "payment_confirmed" || status === "delivered") {
                    if (!financeiro) {
                      toast.error("Não foi possível ler os pagamentos deste pedido agora. Recarregue a página.")
                      return
                    }
                    setConfirmingCancel(false)
                    setPendingWhatsApp(null)
                    return setConfirmando(status === "payment_confirmed" ? "pagamento" : "entrega")
                  }
                  handleStatusUpdate(status)
                }}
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

      {confirmando && financeiro && (
        <ConfirmacaoFinanceira
          tipo={confirmando}
          pedido={{ id: orderId, codigo: orderCode, txid: pixTxid, status: currentStatus }}
          financeiro={{ liquido: financeiro.liquido, entrada: financeiro.entrada, total: financeiro.total, versaoLivro: financeiro.versaoLivro }}
          hoje={hoje}
          onFechar={() => setConfirmando(null)}
          onConcluido={(novo) => {
            setConfirmando(null)
            if (novo === "payment_confirmed" || novo === "delivered") {
              setPendingWhatsApp(buildWhatsAppUrl(customerPhone, novo, customerName, orderCode))
            }
          }}
        />
      )}

      {confirmingCancel && (
        <div data-testid="confirmar-cancelamento" data-tipo={tipo} className="rounded-[var(--radius-lg)] border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm font-medium text-foreground">Cancelar o pedido {orderCode}?</p>
          <p className="mt-1 text-xs text-muted-foreground">Não dá para desfazer.</p>

          {/* Dinheiro (item 39c-2a): o cancelamento não mexe no livro financeiro. */}
          {financeiro && financeiro.liquido > 0 && (
            <p data-testid="aviso-financeiro" className="mt-2 text-xs text-foreground">
              Há <span className="font-semibold">{formatBRL(financeiro.liquido)}</span> recebidos registrados neste pedido. Depois de
              cancelar, ele aparece em &ldquo;A devolver&rdquo; pelo valor integral; registre o reembolso em Pagamentos quando fizer.
            </p>
          )}
          {financeiro && financeiro.liquido <= 0 && currentStatus !== "pending_payment" &&
            (financeiro.situacao === "confirmado_sem_lancamento" || financeiro.situacao === "anterior_ao_registro") && (
            <p data-testid="aviso-financeiro" className="mt-2 text-xs text-foreground">
              Nenhum recebimento registrado neste pedido. Se houve pagamento, registre-o em Pagamentos para que o valor a devolver
              apareça.
            </p>
          )}

          {/* Materiais (item 39c-1): o que volta ao estoque fica registrado no pedido. */}
          {tipo === "sem_registro" && (
            <p className="mt-2 text-xs text-foreground">
              Pedido antigo, sem registro da reserva: nada volta automaticamente ao estoque. Se for o caso, ajuste em Estoque.
            </p>
          )}
          {tipo === "sem_materiais" && <p className="mt-2 text-xs text-foreground">Este pedido não reservou materiais.</p>}
          {tipo === "integral" && materiais && (
            <div className="mt-2 text-xs text-foreground">
              <p>O que foi reservado volta inteiro ao estoque:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {materiais.map((m) => (
                  <li key={m.id}>
                    {m.reservado} de {m.nome}
                    {m.removido && " (removido do catálogo: não tem para onde voltar)"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {tipo === "decisao" && materiais && (
            <fieldset data-testid="decisao-devolucao" disabled={isUpdating} className="mt-2 space-y-2">
              <legend className="text-xs text-foreground">
                Informe quanto de cada material volta ao estoque (0 se foi usado). Fica registrado no pedido.
              </legend>
              {materiais.map((m) => (
                <label key={m.id} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-foreground">
                    {m.nome} <span className="text-muted-foreground">(reservado: {m.reservado})</span>
                  </span>
                  {m.removido ? (
                    <span className="text-muted-foreground">removido do catálogo: 0</span>
                  ) : (
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={m.reservado}
                      step={1}
                      required
                      data-material={m.id}
                      aria-label={`Quanto de ${m.nome} volta ao estoque (0 a ${m.reservado})`}
                      value={valores[m.id] ?? ""}
                      onChange={(e) => setValores((v) => ({ ...v, [m.id]: e.target.value }))}
                      className="w-20 rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1 text-right text-sm"
                    />
                  )}
                </label>
              ))}
              {decisao && !decisao.completa && (
                <p data-testid="decisao-pendente" className="text-xs text-muted-foreground">
                  Falta informar {decisao.pendentes.length === 1 ? "1 material" : `${decisao.pendentes.length} materiais`} (número
                  inteiro de 0 até o reservado).
                </p>
              )}
            </fieldset>
          )}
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
              disabled={!podeConfirmar}
              onClick={handleCancel}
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
              aria-label="Fechar o aviso"
              className="shrink-0 rounded text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <a
            href={pendingWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setPendingWhatsApp(null)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[#0F7A40] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C6535]"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar mensagem no WhatsApp
          </a>
        </div>
      )}
    </div>
  )
}
