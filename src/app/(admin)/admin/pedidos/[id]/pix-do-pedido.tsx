"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"

/**
 * PIX gravado no pedido (item 38), para a loja reenviar ao cliente que perdeu a
 * tela de pagamento (ex.: comprou sem login e trocou de aparelho). O valor e o
 * txid já estão dentro do copia-e-cola: é o mesmo que o cliente recebeu.
 */
export function PixDoPedido({ copiaECola, txid, aguardando }: { copiaECola: string; txid: string; aguardando: boolean }) {
  const [copiado, setCopiado] = useState(false)

  function copiar() {
    navigator.clipboard.writeText(copiaECola).then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    })
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">Identificador (txid)</span>
        <span className="font-mono font-medium text-foreground">{txid}</span>
      </div>
      {aguardando ? (
        <>
          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-border bg-muted/40 px-3 py-2">
            <code className="flex-1 break-all text-xs text-foreground">{copiaECola}</code>
            <button
              type="button"
              onClick={copiar}
              className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
              title="Copiar o PIX para reenviar ao cliente"
            >
              {copiado ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Se o cliente perdeu a tela de pagamento, copie e envie pelo WhatsApp: é o mesmo PIX que ele recebeu.
          </p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          O txid aparece no extrato do banco (se o banco mostrar) para conferir o pagamento.
        </p>
      )}
    </div>
  )
}
