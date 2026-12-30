/**
 * Zoom e arrasto sincronizados entre os quadros da comparação (a original e a
 * versão): todos mostram o mesmo ponto relativo da imagem, com o mesmo zoom. Veio
 * do protótipo (poc/imagens-ia/vista.js). Mexe só no DOM das imagens ligadas, sem
 * estado do React: arrastar não renderiza nada de novo.
 *
 * Cada <img> ligada fica dentro do próprio visor (o elemento pai), com
 * position: absolute, origem no canto e sem limite de largura.
 */
export type Vista = {
  /** Para o ref da <img>: liga e devolve a limpeza (refs com limpeza, React 19). */
  ligar: (img: HTMLImageElement | null) => (() => void) | undefined
  aplicar: () => void
  ajustar: () => void
  pixelReal: () => void
  dobro: () => void
}

export function criarVista(): Vista {
  const estado = { z: null as number | null, cx: 0.5, cy: 0.5 }
  const imagens = new Set<HTMLImageElement>()
  const tamanho = (el: HTMLImageElement) => ({ w: el.naturalWidth || 0, h: el.naturalHeight || 0 })
  const ajustado = (el: HTMLImageElement) => {
    const v = el.parentElement
    const t = tamanho(el)
    return v && t.w && t.h ? Math.min(v.clientWidth / t.w, v.clientHeight / t.h) : 1
  }

  function aplicar() {
    for (const el of imagens) {
      const t = tamanho(el)
      const v = el.parentElement
      if (!t.w || !v) continue
      const z = estado.z ?? ajustado(el)
      el.style.transform = `translate(${v.clientWidth / 2 - estado.cx * t.w * z}px, ${v.clientHeight / 2 - estado.cy * t.h * z}px) scale(${z})`
      el.dataset.ampliado = String(z > 1.01)
    }
  }

  function ligar(el: HTMLImageElement | null) {
    const v = el?.parentElement
    if (!el || !v) return undefined
    imagens.add(el)
    let arrasto: { x: number; y: number } | null = null
    const descer = (e: PointerEvent) => {
      // Os botões sobre a imagem (o cartão das instruções) não começam um arrasto.
      if (!tamanho(el).w || (e.target as HTMLElement | null)?.closest("button, [data-sem-arrasto]")) return
      arrasto = { x: e.clientX, y: e.clientY }
      v.setPointerCapture(e.pointerId)
    }
    const mover = (e: PointerEvent) => {
      const t = tamanho(el)
      if (!arrasto || !t.w) return
      const z = estado.z ?? ajustado(el)
      estado.cx -= (e.clientX - arrasto.x) / (t.w * z)
      estado.cy -= (e.clientY - arrasto.y) / (t.h * z)
      arrasto = { x: e.clientX, y: e.clientY }
      aplicar()
    }
    const subir = () => { arrasto = null }
    const roda = (e: WheelEvent) => {
      if (!tamanho(el).w || (e.target as HTMLElement | null)?.closest("[data-sem-arrasto]")) return
      e.preventDefault()
      const z = estado.z ?? ajustado(el)
      estado.z = Math.min(16, Math.max(0.02, z * Math.pow(1.15, -e.deltaY / 100)))
      aplicar()
    }
    v.addEventListener("pointerdown", descer)
    v.addEventListener("pointermove", mover)
    v.addEventListener("pointerup", subir)
    v.addEventListener("pointercancel", subir)
    v.addEventListener("wheel", roda, { passive: false })
    el.addEventListener("load", aplicar)
    const observador = new ResizeObserver(() => aplicar())
    observador.observe(v)
    aplicar()
    return () => {
      imagens.delete(el)
      v.removeEventListener("pointerdown", descer)
      v.removeEventListener("pointermove", mover)
      v.removeEventListener("pointerup", subir)
      v.removeEventListener("pointercancel", subir)
      v.removeEventListener("wheel", roda)
      el.removeEventListener("load", aplicar)
      observador.disconnect()
    }
  }

  const dpr = () => (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)
  return {
    ligar,
    aplicar,
    ajustar() { estado.z = null; estado.cx = estado.cy = 0.5; aplicar() },
    pixelReal() { estado.z = 1 / dpr(); aplicar() },
    dobro() { estado.z = 2 / dpr(); aplicar() },
  }
}
