// Avaliação final da etapa 5: o foco pelo teclado, medido no navegador. Percorre a página
// com Tab (do topo até voltar ao começo) e depois com Shift+Tab, e registra em cada parada:
//   - o indicador de foco (contorno, anel ou o anel de um pseudo-elemento ou da moldura),
//     contra o fundo de fora (WCAG 1.4.11: 3:1);
//   - se o elemento focado ficou inteiro atrás do cabeçalho fixo (WCAG 2.4.11): em todos os
//     pontos de amostra, o que está por cima é o cabeçalho.
// Limite: o fundo é a cor de fundo dos ancestrais; sobre um degradê (o banner), a medida do
// indicador não vale, e o banner tem a própria verificação (entrega 3).
//
// Uso: const paradas = await percorrerComTeclado(pagina)   // [{ el, indicador, tipo, escondido, tecla, noBanner }]

const FOCO = () => {
  const e = document.activeElement
  if (!e || e === document.body || e.tagName === "NEXTJS-PORTAL") return null
  const cv = document.createElement("canvas")
  cv.width = cv.height = 1
  const g = cv.getContext("2d", { willReadFrequently: true })
  const rgba = (css) => { if (!css || css === "transparent") return [0, 0, 0, 0]; g.clearRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillStyle = css; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const sobre = ([r, gg, b, a], [R, G, B]) => [r * a + R * (1 - a), gg * a + G * (1 - a), b * a + B * (1 - a)]
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const fundo = (el) => { const cs = []; for (let x = el; x; x = x.parentElement) { const k = rgba(getComputedStyle(x).backgroundColor); if (k[3] > 0) cs.push(k); if (k[3] >= 1) break } let base = [255, 255, 255]; for (const k of cs.reverse()) base = sobre(k, base); return base }
  const partes = (v) => { const r = []; let d = 0, a = ""; for (const ch of v) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { r.push(a.trim()); a = "" } else a += ch } if (a.trim()) r.push(a.trim()); return r }
  const candidatos = []
  for (const [alvo, pseudo] of [[e, null], [e, "::after"], [e, "::before"], [e.parentElement, null]]) {
    if (!alvo) continue
    const s = getComputedStyle(alvo, pseudo)
    if (pseudo && s.content === "none") continue
    const fora = fundo(pseudo ? alvo : alvo.parentElement)
    if (alvo === e && !pseudo && s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) candidatos.push(["contorno", contraste(sobre(rgba(s.outlineColor), fora), fora)])
    if (s.boxShadow && s.boxShadow !== "none") for (const p of partes(s.boxShadow)) {
      const cor = p.match(/^(rgba?\([^)]*\)|oklab\([^)]*\)|oklch\([^)]*\)|lab\([^)]*\)|color\([^)]*\)|#[0-9a-f]+)/i)?.[0]
      if (!cor || rgba(cor)[3] === 0) continue
      const [, , , espalha = 0] = p.replace(cor, "").trim().split(/\s+/).map(parseFloat)
      if (espalha > 0) candidatos.push([alvo !== e ? "anel da moldura" : pseudo ? `anel (${pseudo})` : "anel", contraste(sobre(rgba(cor), fora), fora)])
    }
  }
  const [tipo, valor] = candidatos.sort((a, b) => b[1] - a[1])[0] ?? ["nenhum", 1]
  const r = e.getBoundingClientRect()
  const cab = document.querySelector("[data-cabecalho-fixo]")
  const pontos = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]].map(([fx, fy]) => [r.left + r.width * fx, r.top + r.height * fy])
  const cobertos = pontos.filter(([x, y]) => { const h = document.elementFromPoint(x, y); return h && cab?.contains(h) && !e.contains(h) && !h.contains(e) })
  const rotulo = (e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || e.tagName).replace(/\s+/g, " ").trim().slice(0, 40)
  return {
    el: `${e.tagName.toLowerCase()} "${rotulo}"`,
    indicador: Math.round(valor * 100) / 100,
    tipo,
    escondido: !!cab && !cab.contains(e) && cobertos.length === pontos.length,
    noBanner: !!e.closest('[data-testid="banner"]'),
    chave: e.outerHTML.slice(0, 160),
  }
}

/** Tab do topo até voltar ao começo e Shift+Tab de volta (no máximo `maximo` paradas em cada sentido). */
export async function percorrerComTeclado(pagina, { maximo = 90 } = {}) {
  const paradas = []
  await pagina.evaluate(() => { scrollTo({ top: 0, behavior: "instant" }); if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  for (const tecla of ["Tab", "Shift+Tab"]) {
    const vistos = new Set()
    for (let i = 0; i < maximo; i++) {
      await pagina.keyboard.press(tecla)
      await pagina.waitForTimeout(70)
      const f = await pagina.evaluate(FOCO)
      if (!f) continue
      if (vistos.has(f.chave)) break
      vistos.add(f.chave)
      paradas.push({ ...f, tecla })
    }
  }
  return paradas
}
