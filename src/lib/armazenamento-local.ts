/**
 * Preferências guardadas no navegador (localStorage), com leitura e gravação
 * protegidas (HIG-16) e sem divergência na hidratação.
 *
 * - Em alguns navegadores (dados do site bloqueados, navegação privada antiga),
 *   ler ou gravar no localStorage lança. Aqui nada lança: a leitura devolve
 *   null e a gravação que falhar vale só nesta página (memória), para o clique
 *   continuar funcionando até recarregar.
 * - `useValorLocal` lê pelo useSyncExternalStore: no servidor e na hidratação o
 *   valor é `undefined` (quem usa mostra o estado inicial, igual ao do HTML), e
 *   logo depois o valor guardado. Não há setState dentro de efeito (HIG-8).
 *
 * O valor é o texto cru guardado: igual entre leituras, como o
 * useSyncExternalStore exige. Quem usa interpreta (JSON etc.).
 * Usado pelos favoritos e pelo início do painel; a sacola, as compras e os
 * rascunhos do livro têm a própria proteção (item 38 e HIG-23).
 */
import { useCallback, useSyncExternalStore } from "react"

/** Gravações que o navegador recusou: valem só nesta página. */
const memoria = new Map<string, string | null>()
const ouvintes = new Map<string, Set<() => void>>()

export function lerLocal(chave: string): string | null {
  if (memoria.has(chave)) return memoria.get(chave) ?? null
  try {
    return window.localStorage.getItem(chave)
  } catch {
    return null
  }
}

/** Grava (ou apaga, com null) e avisa quem lê. false: ficou só na memória desta página. */
export function gravarLocal(chave: string, valor: string | null): boolean {
  let gravou = true
  try {
    if (valor === null) window.localStorage.removeItem(chave)
    else window.localStorage.setItem(chave, valor)
    memoria.delete(chave)
  } catch {
    memoria.set(chave, valor)
    gravou = false
  }
  ouvintes.get(chave)?.forEach((avisar) => avisar())
  return gravou
}

function assinar(chave: string, avisar: () => void): () => void {
  const deste = ouvintes.get(chave) ?? new Set<() => void>()
  deste.add(avisar)
  ouvintes.set(chave, deste)
  // Outra aba mudou a mesma chave (ou limpou tudo). Só lê: nunca grava em
  // resposta ao evento, o que evita o laço entre abas do HIG-23.
  const deOutraAba = (e: StorageEvent) => {
    if (e.key === chave || e.key === null) avisar()
  }
  window.addEventListener("storage", deOutraAba)
  return () => {
    deste.delete(avisar)
    window.removeEventListener("storage", deOutraAba)
  }
}

const noServidor = () => undefined

/** Texto guardado na chave; null se não há; undefined no servidor e na hidratação. */
export function useValorLocal(chave: string): string | null | undefined {
  const assinatura = useCallback((avisar: () => void) => assinar(chave, avisar), [chave])
  const ler = useCallback(() => lerLocal(chave), [chave])
  return useSyncExternalStore<string | null | undefined>(assinatura, ler, noServidor)
}
