"use client"

import { useEffect } from "react"
import Link from "next/link"
import { RotateCcw } from "lucide-react"
import { storeWhatsAppUrl } from "@/lib/whatsapp"
import { emDemonstracao } from "@/lib/demonstracao"

/**
 * Tela de erro com recuperação (NAV-2). Antes, qualquer falha (ex.: banco
 * pausado) caía na página genérica do Next, sem saída.
 */
export function ErrorState({
  error,
  retry,
  homeHref = "/",
  homeLabel = "Voltar ao início",
  fullHeight = false,
}: {
  error: Error & { digest?: string }
  retry: () => void
  homeHref?: string
  homeLabel?: string
  fullHeight?: boolean
}) {
  useEffect(() => {
    console.error(error)
  }, [error])
  // Na demonstração, sem convite a um WhatsApp que não abre conversa (etapa 5, entrega 3).
  const demonstracao = emDemonstracao()

  return (
    <div
      className={
        fullHeight
          ? "flex min-h-dvh flex-col items-center justify-center px-4 py-16 text-center"
          : "flex flex-col items-center justify-center px-4 py-20 text-center"
      }
    >
      <h1 className="font-display text-2xl font-semibold text-foreground">
        Não foi possível carregar esta página
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Pode ser uma instabilidade passageira. Tente de novo em instantes{demonstracao ? "." : "; se continuar, fale com a gente pelo WhatsApp."}
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-all duration-200 hover:bg-primary-hover"
        >
          <RotateCcw className="h-4 w-4" />
          Tentar de novo
        </button>
        <Link
          href={homeHref}
          className="inline-flex items-center justify-center rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          {homeLabel}
        </Link>
        {!demonstracao && (
          <a
            href={storeWhatsAppUrl("Olá! O site da Essência & Arte não está carregando para mim.")}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-[var(--radius-lg)] px-6 py-2.5 text-sm font-medium text-primary hover:underline"
          >
            Falar no WhatsApp
          </a>
        )}
      </div>
      {error.digest && (
        <p className="mt-6 font-mono text-xs text-muted-foreground">Código do erro: {error.digest}</p>
      )}
    </div>
  )
}
