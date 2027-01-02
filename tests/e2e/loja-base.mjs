#!/usr/bin/env node
// Base de acessibilidade, SEO e identidade da loja (etapa 5, entrega 3;
// docs/PROPOSTA-ACABAMENTO-UX.md §7), contra o app e o banco LOCAIS, sem gravar nada:
//   A. um h1 por página e títulos sem a marca repetida;
//   B. navegação marcada (nav) e o link para pular ao conteúdo;
//   C. o sitemap com as páginas dos produtos;
//   D. o banner: pausa, parada com o foco de teclado e com menos movimento, alvos de 24 px
//      e, no celular, os controles fora do texto;
//   E. as âncoras abaixo do cabeçalho fixo (--altura-cabecalho);
//   F. nenhum texto menor que 12 px nas telas da compra;
//   G. o botão de mostrar a senha com nome e no Tab;
//   H. o WhatsApp: na demonstração, nenhum acesso (indicação discreta no cabeçalho e no
//      rodapé); no modo comum, os acessos continuam;
//   I. a montagem abre sem deslocar o layout (avaliação final: o rodapé entrava na tela e
//      era empurrado de novo, com CLS de 0,35 na produção), no computador e no celular.
// Funciona nos dois modos.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:base
import * as c from "../helpers/painel-local.mjs"
const { APP, confere } = c
const B = "base"

const PAGINAS = ["/", `/produto/${c.PRODUTO}`, "/busca?q=caneta", "/favoritos", "/pedido/novo", "/pedido/acompanhar", "/demonstracao", "/minha-conta"]
const menoresQue12 = (p) => p.evaluate(() => {
  const achados = []
  const caminhante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (caminhante.nextNode()) {
    const no = caminhante.currentNode
    const el = no.parentElement
    if (!el || !no.textContent.trim()) continue
    const r = el.getBoundingClientRect()
    const st = getComputedStyle(el)
    if (!r.width || st.visibility === "hidden" || st.display === "none" || el.closest(".sr-only, [aria-hidden=true], nextjs-portal, script, style")) continue
    if (parseFloat(st.fontSize) < 12) achados.push(`${parseFloat(st.fontSize)}px "${no.textContent.trim().slice(0, 30)}"`)
  }
  return achados
})

let codigo = 1
try {
  // Computador
  const ctx = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const p = await c.aba(ctx)
  await p.goto(APP + "/")
  const demonstracao = (await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))) === "1"

  // A. h1 e títulos
  const porPagina = []
  for (const url of PAGINAS) {
    await p.goto(APP + url, { waitUntil: "networkidle" })
    const r = await p.evaluate(() => ({ h1: document.querySelectorAll("h1").length, titulo: document.title }))
    porPagina.push({ url, ...r })
  }
  const semH1Unico = porPagina.filter((x) => x.h1 !== 1).map((x) => `${x.url}: ${x.h1}`)
  const marcaRepetida = porPagina.filter((x) => (x.titulo.match(/Essência & Arte/g) ?? []).length > 1).map((x) => `${x.url}: ${x.titulo}`)
  confere(B, "um h1 por página da loja e nenhum título com a marca repetida", semH1Unico.length === 0 && marcaRepetida.length === 0,
    [...semH1Unico, ...marcaRepetida].join("; ") || `${porPagina.length} páginas`)

  // B. nav e link para pular
  await p.goto(APP + "/", { waitUntil: "networkidle" })
  const navs = await p.evaluate(() => [...document.querySelectorAll("nav")].map((n) => n.getAttribute("aria-label") || n.getAttribute("aria-labelledby")))
  await p.keyboard.press("Tab")
  const primeiro = await p.evaluate(() => document.activeElement?.textContent?.trim())
  await p.keyboard.press("Enter")
  await p.waitForTimeout(200)
  const noConteudo = await p.evaluate(() => document.activeElement?.id)
  // Revisão antes do merge: além do foco, o conteúdo tem de aparecer abaixo do cabeçalho fixo
  // (antes, o <main> ia para o topo da tela, atrás dele). Na busca, com a página rolada, o
  // título visível ("Busca") é o começo do conteúdo.
  const posicao = async () => p.evaluate(() => {
    const cab = Math.round(document.querySelector("[data-cabecalho-fixo]").getBoundingClientRect().bottom)
    const h1 = [...document.querySelectorAll("main h1")].find((h) => !h.classList.contains("sr-only"))
    return { cab, main: Math.round(document.querySelector("main").getBoundingClientRect().top), h1: h1 ? Math.round(h1.getBoundingClientRect().top) : null }
  })
  const noInicio = await posicao()
  await p.goto(APP + "/busca?q=caneta", { waitUntil: "networkidle" })
  await p.evaluate(() => scrollTo({ top: 500, behavior: "instant" }))
  await p.evaluate(() => { const a = document.createElement("span"); a.tabIndex = -1; document.body.prepend(a); a.focus({ preventScroll: true }); a.remove() })
  await p.keyboard.press("Tab")
  await p.keyboard.press("Enter")
  // Sem a preferência por menos movimento, a rolagem é suave: espera ela parar.
  await p.evaluate(() => new Promise((fim) => { let antes = -1, iguais = 0; const passo = () => { if (scrollY === antes && ++iguais > 5) return fim(); if (scrollY !== antes) iguais = 0; antes = scrollY; requestAnimationFrame(passo) }; passo() }))
  const naBusca = await posicao()
  const visivel = noInicio.main >= noInicio.cab - 1 && naBusca.main >= naBusca.cab - 1 && naBusca.h1 !== null && naBusca.h1 >= naBusca.cab
  confere(B, "navegação marcada (cabeçalho e rodapé) e o primeiro Tab é \"Pular para o conteúdo\", que leva o foco ao conteúdo e o deixa visível abaixo do cabeçalho",
    navs.includes("Categorias") && navs.includes("rodape-loja") && primeiro === "Pular para o conteúdo" && noConteudo === "conteudo" && visivel,
    `navs ${navs.join(", ")}; primeiro Tab "${primeiro}"; foco ${noConteudo}; início ${JSON.stringify(noInicio)}; busca rolada ${JSON.stringify(naBusca)}`)

  // C. sitemap
  const sitemap = await (await fetch(APP + "/sitemap.xml")).text()
  confere(B, "o sitemap traz as páginas dos produtos publicados", sitemap.includes(`/produto/${c.PRODUTO}`) && sitemap.includes("/demonstracao"))

  // D. banner (computador): pausa, foco e alvos
  await p.goto(APP + "/", { waitUntil: "networkidle" })
  const banner = p.getByTestId("banner")
  const pausa = p.getByTestId("pausa-do-banner")
  const rotuloInicial = await pausa.getAttribute("aria-label")
  await pausa.click()
  const rotuloPausado = await pausa.getAttribute("aria-label")
  await pausa.click()
  const slideAntes = await banner.locator('[aria-roledescription="slide"]').getAttribute("aria-label")
  await banner.getByRole("link").first().focus()
  await p.waitForTimeout(5800)
  const slideComFoco = await banner.locator('[aria-roledescription="slide"]').getAttribute("aria-label")
  const alvos = await p.getByTestId("controles-do-banner").getByRole("button").evaluateAll((bs) => bs.filter((b) => getComputedStyle(b).display !== "none").map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height) }))
  confere(B, "banner: botão de pausa (e retomar), o foco de teclado para a passagem e todos os controles com 24 px ou mais",
    /^Pausar/.test(rotuloInicial ?? "") && /^Retomar/.test(rotuloPausado ?? "") && slideAntes === slideComFoco && alvos.every((x) => x >= 24),
    `${rotuloInicial} → ${rotuloPausado}; slide ${slideAntes} → ${slideComFoco} com o foco; alvos ${alvos.join(",")}`)

  // E. âncora abaixo do cabeçalho
  await p.goto(APP + "/?x=1#catalogo", { waitUntil: "networkidle" })
  await p.waitForTimeout(600)
  const ancora = await p.evaluate(() => {
    const h = document.querySelector("[data-cabecalho-fixo]").getBoundingClientRect().bottom
    const t = document.getElementById("catalogo-titulo").getBoundingClientRect().top
    return { altura: getComputedStyle(document.documentElement).getPropertyValue("--altura-cabecalho").trim(), cabecalho: Math.round(h), titulo: Math.round(t) }
  })
  confere(B, "âncora: o título do catálogo aparece abaixo do cabeçalho fixo (altura real na variável)",
    parseInt(ancora.altura) === ancora.cabecalho && ancora.titulo >= ancora.cabecalho, JSON.stringify(ancora))

  // F. texto mínimo de 12 px nas telas da compra
  const pequenos = []
  for (const url of ["/", `/produto/${c.PRODUTO}`, `/pedido/novo?product=${c.PRODUTO}`]) {
    await p.goto(APP + url, { waitUntil: "networkidle" })
    pequenos.push(...(await menoresQue12(p)).map((x) => `${url}: ${x}`))
  }
  await c.prepararSacola(p, [c.item(true)])
  await p.locator('button[title="Minha Sacola"]').first().click()
  await p.getByRole("dialog", { name: "Minha Sacola" }).waitFor()
  await p.getByRole("button", { name: "Finalizar Pedido" }).click()
  await p.waitForTimeout(400)
  pequenos.push(...(await menoresQue12(p)).map((x) => `finalizar: ${x}`))
  await p.keyboard.press("Escape")
  confere(B, "nenhum texto visível menor que 12 px no início, no produto, na montagem e no finalizar", pequenos.length === 0, pequenos.slice(0, 6).join("; "))

  // G. botão da senha
  await p.goto(APP + "/minha-conta", { waitUntil: "networkidle" })
  const senha = p.getByRole("button", { name: "Mostrar a senha" }).first()
  let senhaOk = "sem formulário de entrada"
  if (await senha.count()) {
    await p.locator('input[type="password"]').first().focus()
    await p.keyboard.press("Tab")
    const focado = await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))
    await senha.click()
    senhaOk = focado === "Mostrar a senha" && (await p.getByRole("button", { name: "Ocultar a senha" }).first().getAttribute("aria-pressed")) === "true" ? "ok" : `FALHOU (foco "${focado}")`
  }
  confere(B, "o botão de mostrar a senha tem nome, estado e está no Tab", senhaOk === "ok", senhaOk)

  // H. WhatsApp
  await p.goto(APP + "/", { waitUntil: "networkidle" })
  const flutuante = await p.locator('a[aria-label="Fale conosco pelo WhatsApp"]').count()
  const acessosDemo = await p.locator('a[href*="#whatsapp"]').count()
  const indicacao = await p.getByTestId("indicacao-demonstracao").count()
  const rodapeDemo = await p.locator("footer").getByRole("link", { name: "Sobre a demonstração" }).count()
  const rodapeWhats = await p.locator("footer").getByRole("link", { name: "Fale no WhatsApp" }).count()
  confere(B, demonstracao
    ? "demonstração: nenhum acesso ao WhatsApp (flutuante, cabeçalho, rodapé); indicação discreta no cabeçalho e no rodapé"
    : "modo comum: os acessos ao WhatsApp continuam (flutuante, cabeçalho e rodapé)",
    demonstracao ? flutuante === 0 && acessosDemo === 0 && indicacao === 1 && rodapeDemo === 1 && rodapeWhats === 0 : flutuante === 1 && indicacao === 0 && rodapeWhats === 1,
    `flutuante ${flutuante}; #whatsapp ${acessosDemo}; indicação ${indicacao}; rodapé demo ${rodapeDemo}; rodapé WhatsApp ${rodapeWhats}`)
  await ctx.close()

  // D. banner no celular com menos movimento: não passa sozinho e os controles não cobrem o texto
  const cel = await c.contexto({ ...c.devices["iPhone 13"], defaultBrowserType: undefined, reducedMotion: "reduce" })
  const m = await c.aba(cel)
  await m.goto(APP + "/", { waitUntil: "networkidle" })
  const s1 = await m.getByTestId("banner").locator('[aria-roledescription="slide"]').getAttribute("aria-label")
  await m.waitForTimeout(5800)
  const s2 = await m.getByTestId("banner").locator('[aria-roledescription="slide"]').getAttribute("aria-label")
  const rotulo = await m.getByTestId("pausa-do-banner").getAttribute("aria-label")
  const sobreposto = await m.evaluate(() => {
    const ctrl = document.querySelector('[data-testid="controles-do-banner"]').getBoundingClientRect()
    const alvos = [...document.querySelectorAll('[data-testid="banner"] [aria-roledescription="slide"] a, [data-testid="banner"] [aria-roledescription="slide"] p, [data-testid="banner"] [aria-roledescription="slide"] h2')]
    return alvos.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > ctrl.top && r.top < ctrl.bottom && r.right > ctrl.left && r.left < ctrl.right }).map((e) => e.tagName).join(",")
  })
  confere(B, "celular com menos movimento: o banner não passa sozinho (\"Retomar\") e os controles não cobrem o texto nem o botão",
    s1 === s2 && /^Retomar/.test(rotulo ?? "") && sobreposto === "", `${s1} → ${s2}; ${rotulo}; sobrepostos: ${sobreposto || "nenhum"}`)
  await cel.close()

  // I. a montagem sem deslocamento de layout ao abrir (CLS, somado por janelas como no Core Web Vitals)
  const cls = {}
  for (const [perfil, op] of [["computador", { viewport: { width: 1366, height: 900 } }], ["celular", { ...c.devices["iPhone 13"], defaultBrowserType: undefined }]]) {
    const ctx = await c.contexto(op)
    await ctx.addInitScript(() => {
      window.__cls = 0
      let s = { v: 0, i: 0, u: 0 }
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (e.hadRecentInput) continue; if (e.startTime - s.u > 1000 || e.startTime - s.i > 5000) s = { v: 0, i: e.startTime, u: e.startTime }; s.v += e.value; s.u = e.startTime; window.__cls = Math.max(window.__cls, s.v) } }).observe({ type: "layout-shift", buffered: true })
    })
    const p = await c.aba(ctx)
    const valores = []
    for (const rota of [`/pedido/novo?product=${c.PRODUTO}`, "/pedido/novo"]) {
      await p.goto(APP + rota, { waitUntil: "networkidle" })
      await p.waitForTimeout(1500)
      valores.push(await p.evaluate(() => window.__cls))
    }
    cls[perfil] = valores.map((v) => Math.round(v * 1000) / 1000)
    await ctx.close()
  }
  confere(B, "a montagem abre sem deslocar o layout (CLS abaixo de 0,1), com e sem produto, no computador e no celular",
    Object.values(cls).flat().every((v) => v < 0.1), JSON.stringify(cls))
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  await c.browser.close()
}
process.exit(codigo)
