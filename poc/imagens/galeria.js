// Galeria da prova de conceito: os resultados de A e B já processados (pnpm
// poc:imagens:galeria), lidos do servidor local (/galeria/...). Só mostra; não processa
// nem envia nada.
import { criarVista } from "./vista.js"

const $ = (id) => document.getElementById(id)
const imagens = ["img-original", "img-a", "img-b", "img-mascara"].map($)
const vista = criarVista(imagens)
for (const b of document.querySelectorAll("[data-zoom]")) {
  b.addEventListener("click", () => (b.dataset.zoom === "ajustar" ? vista.ajustar() : b.dataset.zoom === "pixel" ? vista.pixelReal() : vista.dobro()))
}

const indice = await fetch("/galeria/indice.json").then((r) => (r.ok ? r.json() : null))
if (!indice || indice.fotos.length === 0) {
  $("titulo").textContent = "Galeria vazia: gere os resultados com pnpm poc:imagens:galeria."
} else {
  const ordem = [...indice.fotos.filter((f) => f.sugerida), ...indice.fotos.filter((f) => !f.sugerida)]
  let atual = 0

  const descricao = (f) => {
    const m = f.medidas
    const luz = m.luminanciaDoFundo >= 225 ? "fundo claro" : m.luminanciaDoFundo >= 170 ? "fundo médio" : "fundo escuro"
    const cor = m.dominante >= 25 ? `, dominante de cor forte (${m.dominante})` : m.dominante >= 10 ? `, dominante de cor leve (${m.dominante})` : ""
    const fundo = m.dispersaoDoFundo >= 8 ? ", fundo com textura ou variação" : ", fundo uniforme"
    const b = f.b ? ` Recorte em ${(f.b.ms / 1000).toFixed(1)} s; transição na máscara: ${Math.round(m.transicao * 100)}% da peça.` : " B não foi gerado."
    const a = m.ajusteA ? ` A: enquadrado ${m.enquadramentoA}, ajuste de cor ${m.ajusteA}.` : ""
    return `Foto de ${f.largura}×${f.altura} px; ${luz}${cor}${fundo}; o quadro de A tem ${m.ladoDaPeca} px da foto.${a}${b}`
  }

  function mostrar(i) {
    atual = (i + ordem.length) % ordem.length
    const f = ordem[atual]
    $("titulo").textContent = `${f.rotulo}${f.sugerida ? " (sugerida)" : ""}`
    $("detalhes").textContent = (f.motivo ? `${f.motivo} ` : "") + descricao(f)
    for (const [img, chave] of [[imagens[0], "original"], [imagens[1], "a"], [imagens[2], "b"], [imagens[3], "mascara"]]) {
      if (f.arquivos[chave]) img.src = `/galeria/${f.arquivos[chave]}`
      else img.removeAttribute("src")
    }
    for (const li of document.querySelectorAll(".lista li")) li.classList.toggle("atual", Number(li.dataset.i) === atual)
    vista.ajustar()
  }

  ordem.forEach((f, i) => {
    const li = document.createElement("li")
    li.dataset.i = String(i)
    const b = document.createElement("button")
    b.type = "button"
    b.textContent = f.rotulo
    b.addEventListener("click", () => mostrar(i))
    li.append(b)
    $(f.sugerida ? "sugeridas" : "outras").append(li)
  })
  if (!ordem.some((f) => !f.sugerida)) $("bloco-outras").hidden = true
  $("anterior").addEventListener("click", () => mostrar(atual - 1))
  $("proxima").addEventListener("click", () => mostrar(atual + 1))
  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") mostrar(atual - 1)
    if (e.key === "ArrowRight") mostrar(atual + 1)
  })
  mostrar(0)
}
