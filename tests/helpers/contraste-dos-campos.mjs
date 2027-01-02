// Etapa 5, entrega 4: o contorno e o foco dos campos de texto (input, textarea e select),
// medidos no navegador contra o fundo real de FORA do campo (WCAG 1.4.11: 3:1 contra as
// cores vizinhas; o W3C mede a borda de um campo contra o fundo externo).
//   - borda: passa se a borda, ou o próprio fundo do campo, se destaca 3:1 do fundo de fora.
//     Sem borda nem fundo próprios, mede-se a moldura em volta (até dois níveis acima);
//   - foco: com o campo focado, o contorno, o anel (box-shadow) ou a borda, se ela mudou com
//     o foco, precisa se destacar 3:1 do fundo de fora.
// As cores vêm do estilo calculado, normalizadas por um canvas (o Tailwind 4 gera oklab e
// color-mix) e compostas sobre os fundos dos ancestrais até um opaco. Fora da medida:
// caixas de seleção e botões de opção nativos (o navegador desenha o contorno), campos
// desabilitados (isentos) e os invisíveis.
//
// Uso: const campos = await medirCampos(pagina, "main")   // [{ campo, borda, foco, passa }]
//      campos.filter((c) => !c.passa)

export const MINIMO = 3

// As funções abaixo rodam no navegador (page.evaluate). As contas comuns ficam na página,
// instaladas uma vez por documento.
const INSTALAR = () => {
  if (window.__coresDosCampos) return
  const cv = document.createElement("canvas")
  cv.width = cv.height = 1
  const g = cv.getContext("2d", { willReadFrequently: true })
  const rgba = (css) => {
    if (!css || css === "transparent") return [0, 0, 0, 0]
    g.clearRect(0, 0, 1, 1)
    g.fillStyle = "#000"
    g.fillStyle = css
    g.fillRect(0, 0, 1, 1)
    const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data
    return [r, gg, b, a / 255]
  }
  const sobre = ([r, gg, b, a], [R, G, B]) => [r * a + R * (1 - a), gg * a + G * (1 - a), b * a + B * (1 - a)]
  const lum = (c) => {
    const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const fundo = (el) => {
    const camadas = []
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor)
      if (c[3] > 0) camadas.push(c)
      if (c[3] >= 1) break
    }
    let base = [255, 255, 255]
    for (const c of camadas.reverse()) base = sobre(c, base)
    return base
  }
  const hex = (c) => "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase()
  const temBorda = (s) => (parseFloat(s.borderBottomWidth) || 0) > 0 && s.borderBottomStyle !== "none" && rgba(s.borderBottomColor)[3] > 0
  // o elemento que desenha o contorno: o campo, ou a moldura em volta dele
  const contorno = (campo) => {
    const s = getComputedStyle(campo)
    if (temBorda(s) || rgba(s.backgroundColor)[3] > 0) return campo
    for (let a = campo.parentElement, n = 0; a && n < 2; a = a.parentElement, n++) if (temBorda(getComputedStyle(a))) return a
    return campo
  }
  window.__coresDosCampos = { rgba, sobre, contraste, fundo, hex, temBorda, contorno }
}

const MEDIR_BORDAS = (raiz) => {
  const { rgba, sobre, contraste, fundo, hex, temBorda, contorno } = window.__coresDosCampos
  document.querySelectorAll("[data-campo-medido]").forEach((x) => x.removeAttribute("data-campo-medido"))
  const campos = [...document.querySelector(raiz)?.querySelectorAll("input, textarea, select") ?? []].filter((e) => {
    if (e.disabled || /^(hidden|checkbox|radio|file|color|range|submit|button|image|reset)$/.test(e.type)) return false
    const r = e.getBoundingClientRect()
    const s = getComputedStyle(e)
    return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && !e.closest("[inert]")
  })
  return campos.map((campo, i) => {
    campo.setAttribute("data-campo-medido", String(i))
    const e = contorno(campo)
    const s = getComputedStyle(e)
    const fora = fundo(e.parentElement)
    const dentro = sobre(rgba(s.backgroundColor), fora)
    const borda = temBorda(s) ? sobre(rgba(s.borderBottomColor), fora) : fora
    const c = Math.max(contraste(borda, fora), contraste(dentro, fora))
    const nome = campo.getAttribute("aria-label") || (campo.id && document.querySelector(`label[for="${CSS.escape(campo.id)}"]`)?.textContent.trim()) || campo.closest("label")?.textContent.trim() || campo.getAttribute("placeholder") || campo.name || campo.id || campo.tagName
    return {
      i,
      campo: `${campo.tagName.toLowerCase()}${campo.tagName === "INPUT" ? `[${campo.type}]` : ""} "${String(nome).replace(/\s+/g, " ").slice(0, 40)}"${e !== campo ? " (moldura)" : ""}`,
      bordaCor: hex(borda), fora: hex(fora),
      borda: Math.round(c * 100) / 100,
    }
  })
}

const MEDIR_FOCO = ([i, bordaAntes]) => {
  const { rgba, sobre, contraste, fundo, hex, temBorda, contorno } = window.__coresDosCampos
  const campo = document.querySelector(`[data-campo-medido="${i}"]`)
  if (document.activeElement !== campo) return { tipo: "sem foco", valor: 0 }
  const partes = (v) => { const r = []; let d = 0, a = ""; for (const ch of v) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { r.push(a.trim()); a = "" } else a += ch } if (a.trim()) r.push(a.trim()); return r }
  const candidatos = []
  // o anel pode estar no campo ou na moldura (focus-within)
  for (const e of new Set([campo, contorno(campo)])) {
    const s = getComputedStyle(e)
    const fora = fundo(e.parentElement)
    if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) candidatos.push(["contorno", contraste(sobre(rgba(s.outlineColor), fora), fora)])
    if (s.boxShadow && s.boxShadow !== "none") for (const p of partes(s.boxShadow)) {
      const cor = p.match(/^(rgba?\([^)]*\)|oklab\([^)]*\)|oklch\([^)]*\)|lab\([^)]*\)|color\([^)]*\)|#[0-9a-f]+)/i)?.[0]
      if (!cor || rgba(cor)[3] === 0) continue
      const [, , , espalha = 0] = p.replace(cor, "").trim().split(/\s+/).map(parseFloat)
      if (espalha > 0) candidatos.push(["anel", contraste(sobre(rgba(cor), fora), fora)])
    }
    if (e === contorno(campo) && temBorda(s)) {
      const agora = sobre(rgba(s.borderBottomColor), fora)
      if (hex(agora) !== bordaAntes) candidatos.push(["borda com foco", contraste(agora, fora)])
    }
  }
  const [tipo, valor] = candidatos.sort((a, b) => b[1] - a[1])[0] ?? ["nenhum", 1]
  return { tipo, valor: Math.round(valor * 100) / 100 }
}

/** Mede a borda e o foco de cada campo visível dentro de `raiz`. Devolve o foco ao documento. */
export async function medirCampos(pagina, raiz = "body") {
  await pagina.evaluate(INSTALAR)
  const campos = await pagina.evaluate(MEDIR_BORDAS, raiz)
  const medidos = []
  for (const c of campos) {
    await pagina.locator(`[data-campo-medido="${c.i}"]`).focus()
    await pagina.waitForTimeout(250) // as transições do foco
    const foco = await pagina.evaluate(MEDIR_FOCO, [c.i, c.bordaCor])
    medidos.push({ campo: c.campo, borda: c.borda, foco: foco.valor, tipoDoFoco: foco.tipo, passa: c.borda >= MINIMO && foco.valor >= MINIMO })
  }
  await pagina.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
  return medidos
}

/** Texto curto das falhas, para o detalhe do teste. */
export const falhasDosCampos = (onde, campos) =>
  campos.filter((c) => !c.passa).map((c) => `${onde}: ${c.campo} borda ${c.borda}, foco ${c.foco} (${c.tipoDoFoco})`)
