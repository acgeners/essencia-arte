"use client"

import Link from "next/link"
import { Banknote, Check, Info, MessageCircle, QrCode } from "lucide-react"
import type { PedidoDaCompra } from "@/lib/checkout/tipos"
import { PAGINA_DEMONSTRACAO } from "@/lib/demonstracao"
import { formatBRL, formatDateTime } from "@/lib/format"
import { Separator } from "@/components/ui/separator"

const reais = (c: number) => formatBRL(c / 100)

/**
 * Tela de pagamento do modo demonstração (portfólio, 2026-12-15). Mesmo
 * desenho da tela real (código do pedido, entrada e prazo), mas sem PIX: no
 * lugar do QR Code e do copia-e-cola, campos desativados. Nada aqui é pagável:
 * nenhum BR Code é montado, nem com chave aleatória.
 */
export function PagamentoSimulado({ pedido, onFinish }: { pedido: PedidoDaCompra | null; onFinish: () => void }) {
  if (!pedido) {
    return (
      <div className="space-y-4 px-6 py-10 text-center text-sm text-muted-foreground">
        <p>A simulação terminou. Monte outra peça para ver o pagamento de novo.</p>
        <button
          type="button"
          onClick={onFinish}
          className="inline-flex items-center justify-center rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          Voltar à loja
        </button>
      </div>
    )
  }

  return (
    <div data-testid="pagamento-simulado" className="space-y-6 px-6 py-6">
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10">
          <Check className="h-7 w-7 text-success" />
        </div>
        <h3 className="mt-4 font-display text-xl font-semibold text-foreground">Pedido simulado!</h3>
        <p className="mt-1 text-sm text-muted-foreground">Na loja real, aqui o cliente paga a entrada via PIX.</p>
      </div>

      <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-muted px-3 py-2.5 text-xs text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        Demonstração: nenhum pedido foi gravado e nenhum pagamento é possível.
      </p>

      <div className="rounded-[var(--radius-lg)] border border-border p-4 text-center">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Código do pedido</p>
        <div className="mt-2 flex justify-center">
          <span
            data-testid="codigo-simulado"
            className="rounded-[var(--radius-md)] bg-muted px-3 py-1.5 font-mono text-sm font-semibold tracking-wider text-foreground"
          >
            {pedido.codigo}
          </span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Na loja real, este código serve para acompanhar o pedido.{" "}
          <Link href="/pedido/acompanhar" data-testid="ver-acompanhamento" className="font-medium text-primary underline-offset-2 hover:underline">
            Veja como fica o acompanhamento
          </Link>
          .
        </p>
      </div>

      <Separator />
      <div className="space-y-3 rounded-[var(--radius-lg)] bg-primary/5 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Banknote className="h-4 w-4 text-primary" />
            Entrada (50%)
          </div>
          <span className="text-lg font-bold text-primary">{reais(pedido.valores.entrada)}</span>
        </div>
        {pedido.pagarAte && (
          <p className="text-xs text-foreground">
            Na loja real, o prazo para pagar a entrada seria{" "}
            <span className="font-semibold">{formatDateTime(pedido.pagarAte)}</span>.
          </p>
        )}
        <div className="flex justify-center">
          <div
            data-testid="qr-desativado"
            aria-label="QR Code desativado na demonstração"
            className="flex h-[174px] w-[174px] flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed border-border bg-muted/40 p-3 text-center"
          >
            <QrCode className="h-10 w-10 text-muted-foreground/60" />
            <span className="text-[11px] font-medium text-muted-foreground">QR Code desativado na demonstração</span>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-border bg-muted/40 px-3 py-2">
          <span className="flex-1 text-xs text-muted-foreground">Copia-e-cola indisponível: nenhum PIX é gerado</span>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          disabled
          className="inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-[#25D366]/40 px-6 py-2.5 text-sm font-semibold text-white"
        >
          <MessageCircle className="h-4 w-4" />
          Enviar comprovante no WhatsApp
        </button>
        <p className="-mt-1 text-center text-[11px] text-muted-foreground">
          Envio desativado na demonstração.{" "}
          <Link href={PAGINA_DEMONSTRACAO} onClick={onFinish} className="underline underline-offset-2">
            Como funciona a loja real
          </Link>
        </p>
        <button
          type="button"
          onClick={onFinish}
          className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          Voltar à loja
        </button>
      </div>
    </div>
  )
}
