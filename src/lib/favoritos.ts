/**
 * Favoritos da vitrine, guardados só no navegador (sem conta).
 * Leitura e gravação protegidas (HIG-16): com os dados do site bloqueados, o
 * coração continua funcionando nesta página, sem erro no clique.
 */
import { useMemo } from "react"
import { gravarLocal, lerLocal, useValorLocal } from "@/lib/armazenamento-local"

/** A mesma chave de sempre: os favoritos já guardados continuam valendo. */
export const CHAVE_FAVORITOS = "essencia-arte-favorites"

/** Ids guardados; qualquer coisa fora do formato vale como lista vazia. */
export function idsFavoritos(bruto: string | null | undefined): string[] {
  if (!bruto) return []
  try {
    const lido: unknown = JSON.parse(bruto)
    return Array.isArray(lido) ? lido.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

/** Ids favoritos; null no servidor e na hidratação (ainda não se sabe). */
export function useFavoritos(): string[] | null {
  const bruto = useValorLocal(CHAVE_FAVORITOS)
  return useMemo(() => (bruto === undefined ? null : idsFavoritos(bruto)), [bruto])
}

export function alternarFavorito(id: string): void {
  const atuais = idsFavoritos(lerLocal(CHAVE_FAVORITOS))
  const novos = atuais.includes(id) ? atuais.filter((f) => f !== id) : [...atuais, id]
  gravarLocal(CHAVE_FAVORITOS, JSON.stringify(novos))
}
