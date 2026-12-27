// Zoom e arrasto sincronizados entre os quadros de uma comparação: todos mostram o mesmo
// ponto relativo da imagem, com o mesmo zoom. Veio da galeria da prova anterior (A e B,
// PR #94), agora como script comum: a galeria abre direto do disco (file://), onde o
// navegador não carrega módulos.
;(function () {
  /** Liga a vista às <img> dadas (cada uma dentro de um .visor) e devolve { aplicar, ajustar, pixelReal, dobro }. */
  function criarVista(elementos) {
    const vista = { z: null, cx: 0.5, cy: 0.5 }
    const tamanho = (el) => ({ w: el.naturalWidth || 0, h: el.naturalHeight || 0 })
    const ajustado = (el) => {
      const v = el.parentElement, t = tamanho(el)
      return Math.min(v.clientWidth / t.w, v.clientHeight / t.h)
    }
    function aplicar() {
      for (const el of elementos) {
        const t = tamanho(el)
        if (!t.w) continue
        const v = el.parentElement
        const z = vista.z ?? ajustado(el)
        el.style.transform = `translate(${v.clientWidth / 2 - vista.cx * t.w * z}px, ${v.clientHeight / 2 - vista.cy * t.h * z}px) scale(${z})`
        el.classList.toggle("ampliado", z > 1.01)
      }
    }
    for (const el of elementos) {
      const v = el.parentElement
      let arrasto = null
      v.addEventListener("pointerdown", (e) => {
        if (!tamanho(el).w) return
        arrasto = { x: e.clientX, y: e.clientY }
        v.setPointerCapture(e.pointerId)
      })
      v.addEventListener("pointermove", (e) => {
        const t = tamanho(el)
        if (!arrasto || !t.w) return
        const z = vista.z ?? ajustado(el)
        vista.cx -= (e.clientX - arrasto.x) / (t.w * z)
        vista.cy -= (e.clientY - arrasto.y) / (t.h * z)
        arrasto = { x: e.clientX, y: e.clientY }
        aplicar()
      })
      v.addEventListener("pointerup", () => { arrasto = null })
      v.addEventListener("wheel", (e) => {
        if (!tamanho(el).w) return
        e.preventDefault()
        const z = vista.z ?? ajustado(el)
        vista.z = Math.min(16, Math.max(0.02, z * Math.pow(1.15, -e.deltaY / 100)))
        aplicar()
      }, { passive: false })
      el.addEventListener("load", aplicar)
    }
    window.addEventListener("resize", aplicar)
    const dpr = () => window.devicePixelRatio || 1
    return {
      aplicar,
      ajustar() { vista.z = null; vista.cx = vista.cy = 0.5; aplicar() },
      pixelReal() { vista.z = 1 / dpr(); aplicar() },
      dobro() { vista.z = 2 / dpr(); aplicar() },
    }
  }
  window.criarVista = criarVista
})()
