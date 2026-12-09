"use client" // Telas de erro precisam ser Client Components

import { ErrorState } from "@/components/ui/error-state"

// Erro numa página do painel: o menu lateral continua na tela.
export default function AdminError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  return <ErrorState error={error} retry={unstable_retry} homeHref="/admin" homeLabel="Voltar ao painel" />
}
