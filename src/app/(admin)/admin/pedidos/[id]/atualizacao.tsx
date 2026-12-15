"use client"

import { createContext, useCallback, useContext, useMemo, useTransition } from "react"
import { useRouter } from "next/navigation"

/**
 * HIG-19: a página do pedido se atualiza numa transição só, compartilhada por
 * todas as ações financeiras e de status. Enquanto os dados novos do servidor
 * não chegam (`atualizando`), os botões que dependem deles ficam travados: sem
 * espera fixa, a trava termina quando a página atualizada é desenhada. O
 * servidor também recusa operação feita com base num livro desatualizado
 * (versão do livro, em pagamentos/actions.ts); isto evita chegar até lá.
 */
type Atualizacao = { atualizando: boolean; atualizar: () => void }

const Contexto = createContext<Atualizacao | null>(null)

export function AtualizacaoDoPedido({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [atualizando, iniciar] = useTransition()
  const atualizar = useCallback(() => iniciar(() => router.refresh()), [router])
  const valor = useMemo(() => ({ atualizando, atualizar }), [atualizando, atualizar])
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

/** A atualização da página do pedido (fora dela, um refresh simples). */
export function useAtualizacaoDoPedido(): Atualizacao {
  const contexto = useContext(Contexto)
  const router = useRouter()
  return contexto ?? { atualizando: false, atualizar: () => router.refresh() }
}
