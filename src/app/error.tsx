"use client" // Telas de erro precisam ser Client Components

import { ErrorState } from "@/components/ui/error-state"

// Pega erros nos layouts da loja e do painel (ex.: banco pausado ao buscar as
// categorias do cabeçalho), que as telas de erro dos próprios grupos não pegam.
export default function RootError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  return <ErrorState error={error} retry={unstable_retry} fullHeight />
}
