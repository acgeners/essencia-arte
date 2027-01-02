"use client"

import { createContext, useContext } from "react"

/**
 * O cliente já tentou avançar com escolhas faltando (UI-16)? Então cada campo
 * pendente mostra o que falta ao lado dele, e não só na lista abaixo do botão.
 * Antes da primeira tentativa, os obrigatórios ainda vazios não aparecem como erro.
 */
const TentativaContext = createContext(false)

export const TentativaProvider = TentativaContext.Provider

export function useTentativa(): boolean {
  return useContext(TentativaContext)
}
