import { Clock, MessageCircle } from "lucide-react"
import { formatBRL, formatDateTime } from "@/lib/format"
import { mensagemLembrete } from "@/lib/pedidos/mensagens"
import {
  CANCELAMENTO_ELEGIVEL_HORAS,
  PRAZO_PAGAMENTO_HORAS,
  ROTULO_SITUACAO,
  cancelavelDesde,
  prazoDePagamento,
  situacaoDoPrazo,
  tempoDecorrido,
  tempoRestante,
} from "@/lib/pedidos/prazo"
import { customerWhatsAppUrl } from "@/lib/whatsapp"
import { cn } from "@/lib/utils"

/**
 * Prazo de pagamento e roteiro de revisão de um pedido que aguarda pagamento
 * (item 39a). Só orienta: nenhuma ação é bloqueada nem feita sozinha. O "agora"
 * vem do servidor.
 */
export function PrazoDoPedido({
  order,
  agora,
  complemento = null,
}: {
  order: {
    code: string
    created_at: string
    deposit: number | null
    customer_name: string
    customer_phone: string | null
    pix_copia_e_cola: string | null
    pix_txid: string | null
  }
  agora: Date
  /** Entrada parcial registrada no livro (item 39c-2a): quanto foi recebido, quanto falta e o PIX só do que falta. */
  complemento?: { recebido: number; falta: number; pix: string | null } | null
}) {
  const situacao = situacaoDoPrazo(order.created_at, agora)
  const pagarAte = prazoDePagamento(order.created_at)
  const cancelavel = cancelavelDesde(order.created_at)
  const entrada = Number(order.deposit ?? 0)
  const restante = tempoRestante(pagarAte, agora)
  const lembrete = order.customer_phone
    ? customerWhatsAppUrl(
        order.customer_phone,
        mensagemLembrete({
          nome: order.customer_name,
          codigo: order.code,
          entrada,
          pagarAte,
          vencido: situacao !== "no_prazo",
          pix: order.pix_copia_e_cola,
          complemento,
        })
      )
    : null

  return (
    <section
      data-testid="prazo-do-pedido"
      data-situacao={situacao}
      className={cn(
        "rounded-[var(--radius-xl)] border bg-card shadow-soft",
        situacao === "no_prazo" ? "border-border" : situacao === "a_revisar" ? "border-warning/50" : "border-destructive/40"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border p-5">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-primary" />
          <h2 className="font-display text-lg font-semibold text-foreground">Prazo de pagamento</h2>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            situacao === "no_prazo" && "bg-muted text-muted-foreground",
            situacao === "a_revisar" && "bg-warning/15 text-warning",
            situacao === "pode_cancelar" && "bg-destructive/10 text-destructive"
          )}
        >
          {ROTULO_SITUACAO[situacao]}
        </span>
      </div>

      <div className="space-y-4 p-5 text-sm">
        {complemento && (
          <p data-testid="entrada-parcial" className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-foreground">
            Entrada parcial: recebidos {formatBRL(complemento.recebido)}, faltam{" "}
            <span className="font-semibold">{formatBRL(complemento.falta)}</span>. O lembrete pede só o que falta.
          </p>
        )}
        <dl className="space-y-2">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Pagar até ({PRAZO_PAGAMENTO_HORAS} h)</dt>
            <dd className="text-right font-medium text-foreground">
              {formatDateTime(pagarAte)}
              <span className="block text-xs font-normal text-muted-foreground">
                {restante ?? `prazo passou ${tempoDecorrido(pagarAte, agora)}`}
              </span>
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Pode cancelar sem pagamento ({CANCELAMENTO_ELEGIVEL_HORAS} h)</dt>
            <dd className="text-right font-medium text-foreground">
              {situacao === "pode_cancelar" ? "desde" : "a partir de"} {formatDateTime(cancelavel)}
            </dd>
          </div>
        </dl>

        <div className="rounded-[var(--radius-md)] bg-muted/40 p-3">
          <p className="font-semibold text-foreground">Como conferir o pagamento</p>
          <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs text-foreground">
            <li>
              No extrato do banco, procure um PIX recebido a partir de {formatDateTime(order.created_at)}:
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                {order.pix_txid && (
                  <li>
                    pelo código do pedido no PIX (txid) <span className="font-mono text-foreground">{order.pix_txid}</span>,
                    se o banco mostrar; ou
                  </li>
                )}
                <li>
                  pelo valor exato da entrada, <span className="font-semibold text-foreground">{formatBRL(entrada)}</span>,
                  e pelo nome de quem pagou (pode não ser o cliente).
                </li>
              </ul>
              <span className="mt-1 block text-muted-foreground">
                Se outro pedido tiver a mesma entrada, ou se não tiver certeza, peça o comprovante ao cliente.
              </span>
            </li>
            <li>
              Encontrou: registre o recebimento em <span className="font-semibold">Pagamentos</span> (valor, data e o
              identificador da transação do comprovante) e use <span className="font-semibold">Confirmar pagamento</span>.
              Pagamento feito dentro do prazo é honrado, mesmo conferido depois.
            </li>
            <li>
              Não encontrou: mande o lembrete, se quiser (é opcional).{" "}
              {situacao === "pode_cancelar"
                ? "O pedido já pode ser cancelado, se você decidir."
                : `A partir de ${formatDateTime(cancelavel)}, o pedido pode ser cancelado, se você decidir.`}{" "}
              Nada é cancelado sozinho.
            </li>
          </ol>
        </div>

        {lembrete && (
          <a
            data-testid="lembrete-whatsapp"
            href={lembrete}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-2.5 text-sm font-semibold text-[#1da851] transition-colors hover:bg-[#25D366]/20"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar lembrete no WhatsApp
          </a>
        )}
        <p className="text-xs text-muted-foreground">
          O lembrete abre o WhatsApp com a mensagem pronta; você revisa e envia. Não é condição para cancelar.
        </p>
      </div>
    </section>
  )
}
