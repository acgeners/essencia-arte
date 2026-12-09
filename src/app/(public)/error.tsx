"use client" // Telas de erro precisam ser Client Components

import { ErrorState } from "@/components/ui/error-state"

// Erro numa página da loja: o cabeçalho e o rodapé continuam na tela.
export default function PublicError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  return <ErrorState error={error} retry={unstable_retry} />
}
