"use client"

import { useEffect } from "react"
import { MotionConfig } from "framer-motion"

/**
 * As animações da loja (framer-motion) seguem a preferência do sistema por menos
 * movimento (etapa 5, entrega 3). A regra de CSS de globals.css não chega nelas.
 */
export function MovimentoDaLoja({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}

/**
 * A altura real do cabeçalho fixo vira a variável --altura-cabecalho no <html>, usada
 * no recuo das âncoras e do conteúdo (scroll-margin-top, em globals.css) e nos elementos que
 * grudam abaixo dele. Antes, cada lugar tinha um número fixo (144 ou 192 px) que não
 * batia com o cabeçalho, e o título da seção ficava escondido atrás dele.
 */
export function AlturaDoCabecalho() {
  useEffect(() => {
    const cabecalho = document.querySelector<HTMLElement>("[data-cabecalho-fixo]")
    if (!cabecalho) return
    const medir = () => document.documentElement.style.setProperty("--altura-cabecalho", `${Math.round(cabecalho.getBoundingClientRect().height)}px`)
    medir()
    // Abriu com âncora (ex.: /#catalogo): o navegador rolou antes da medição; com a altura
    // real, rola de novo até ela.
    const alvo = window.location.hash ? document.getElementById(decodeURIComponent(window.location.hash.slice(1))) : null
    if (alvo) requestAnimationFrame(() => alvo.scrollIntoView())
    const observador = new ResizeObserver(medir)
    observador.observe(cabecalho)
    return () => observador.disconnect()
  }, [])
  return null
}
