#!/usr/bin/env node
// Etapa 5, entrega 4: a base do painel, contra o app e o banco LOCAIS.
//   A. toda página abre com o cabeçalho comum (um h1) e o título da aba no padrão
//      "Página · Painel | Essência & Arte";
//   B. nenhum texto abaixo de 12 px, nenhum valor cru ("packaging", status em inglês)
//      nem caminho interno ("docs/...");
//   C. o axe não detecta violações nas páginas avaliadas, no estado inicial (não é uma
//      certificação de conformidade);
//   D. o menu: fixo ao rolar no computador; sem as páginas "Em breve"; no celular, a
//      gaveta é uma janela (fechada, os links não estão no Tab; Esc fecha e devolve o foco);
//   E. produtos: a capa na lista; no formulário, "Capa" numa imagem a leva para o primeiro
//      lugar num clique e o aviso lista as fotos que não são quadradas;
//   F. login: o erro é anunciado (role="alert"), ligado aos campos, e o foco volta à senha;
//      sem comunicação com o servidor, o formulário não fica preso em "Entrando...";
//   G. os campos de texto: contorno e foco com 3:1 contra o fundo de fora, nas páginas, no
//      formulário do produto e na sugestão de descrição aberta (só lê a cota).
// Cria um pedido de apoio e um admin fictícios e apaga os dois no fim. Nada é salvo no
// formulário do produto (ele fecha sem salvar). Imagens do Storage viram SVG sintético.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:painel-base
import { randomBytes } from "node:crypto"
import { createRequire } from "node:module"
import * as c from "../helpers/painel-local.mjs"
import { apagarPedidos, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { falhasDosCampos, medirCampos } from "../helpers/contraste-dos-campos.mjs"

const { APP, confere, sql, um } = c
const { AxeBuilder } = createRequire(import.meta.url)("@axe-core/playwright")
const B = "painel"
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#d9c7bf"/></svg>`
const NOME = `E2E painel base ${randomBytes(3).toString("hex")}`
const SUFIXO = " · Painel | Essência & Arte"

const pedido = sql(sqlPedidoDeApoio(NOME)).trim()
const codigo = um(`SELECT code FROM orders WHERE id = '${pedido}'`)
const produto = um("SELECT id FROM products WHERE situacao = 'publicado' ORDER BY name LIMIT 1")
const nomeProduto = um(`SELECT name FROM products WHERE id = '${produto}'`)
const categoria = um("SELECT id FROM categories ORDER BY name LIMIT 1")
const nomeCategoria = um(`SELECT name FROM categories WHERE id = '${categoria}'`)
// rota → o título esperado (o h1 e, com o sufixo, a aba)
const PAGINAS = [
  ["/admin", "Início"],
  ["/admin/pedidos", "Pedidos"],
  [`/admin/pedidos/${pedido}`, `Pedido #${codigo}`],
  ["/admin/clientes", "Clientes"],
  ["/admin/produtos", "Produtos"],
  [`/admin/produtos/${produto}/personalizacao`, `Personalização: ${nomeProduto}`, "Personalização do produto"],
  ["/admin/categorias", "Categorias"],
  [`/admin/categorias/${categoria}/personalizacao`, `Padrão de personalização: ${nomeCategoria}`, "Padrão de personalização da categoria"],
  ["/admin/opcoes", "Opções"],
  ["/admin/estoque", "Estoque"],
  ["/admin/financeiro", "Financeiro"],
  ["/admin/pagamentos", "Pagamentos"],
  ["/admin/relatorios", "Relatórios"],
  ["/admin/seguranca", "Segurança"],
]

const admin = await c.admin({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" })
const { pa } = admin
await pa.context().route(/\/_next\/image|\/storage\/v1\/object/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG }))
let celular = null
try {
  // --- A, B e C: página por página ----------------------------------------------
  const cabecalho = [], pequenos = [], crus = [], axe = []
  const campos = { medidos: 0, falhas: [] }
  const medir = async (onde, raiz) => {
    const m = await medirCampos(pa, raiz)
    campos.medidos += m.length
    campos.falhas.push(...falhasDosCampos(onde, m))
  }
  for (const [rota, h1, aba] of PAGINAS) {
    await pa.goto(APP + rota, { waitUntil: "networkidle" })
    await pa.waitForTimeout(300)
    const d = await pa.evaluate(() => {
      const h1s = [...document.querySelectorAll("h1")]
      const w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT)
      const menores = new Set()
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const e = n.parentElement
        if (!n.textContent.trim() || !e || e.closest(".sr-only,[aria-hidden=true],script,style")) continue
        const r = e.getBoundingClientRect()
        if (r.width < 1 || r.height < 1) continue
        if (parseFloat(getComputedStyle(e).fontSize) < 12) menores.add(`${getComputedStyle(e).fontSize} "${n.textContent.trim().slice(0, 20)}"`)
      }
      for (const e of document.querySelectorAll("aside, nav")) {
        if (getComputedStyle(e).display === "none") continue
        for (const t of e.querySelectorAll("p, a, span")) if (t.textContent.trim() && t.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(t).fontSize) < 12) menores.add(`menu ${getComputedStyle(t).fontSize} "${t.textContent.trim().slice(0, 20)}"`)
      }
      const texto = document.body.innerText
      return {
        h1: h1s.map((h) => h.textContent.trim()),
        noCabecalho: h1s.every((h) => h.closest('[data-testid="cabecalho-da-pagina"]')),
        titulo: document.title,
        menores: [...menores],
        crus: [...new Set([...texto.matchAll(/\b(tassel_color|packaging|shipping|pending_payment|payment_confirmed|in_production)\b|docs\/[\w./-]+/g)].map((m) => m[0]))],
        emBreve: /Em breve/i.test(texto),
      }
    })
    if (d.h1.length !== 1 || d.h1[0] !== h1 || !d.noCabecalho || d.titulo !== (rota === "/admin" ? "Início" : aba ?? h1) + SUFIXO) cabecalho.push(`${rota}: h1 ${JSON.stringify(d.h1)} no cabeçalho ${d.noCabecalho}; aba "${d.titulo}"`)
    if (d.menores.length) pequenos.push(`${rota}: ${d.menores.slice(0, 4).join(", ")}`)
    if (d.crus.length || d.emBreve) crus.push(`${rota}: ${d.crus.join(", ")}${d.emBreve ? " \"Em breve\"" : ""}`)
    const v = (await new AxeBuilder({ page: pa }).withTags(TAGS).analyze()).violations
    if (v.length) axe.push(`${rota}: ${v.map((x) => `${x.id}(${x.nodes.length})`).join(", ")}`)
    await medir(rota, "main")
  }
  confere(B, `cabeçalho comum: um h1 por página, igual ao menu, e a aba no padrão "Página${SUFIXO}" (${PAGINAS.length} páginas)`, cabecalho.length === 0, cabecalho.join("; "))
  confere(B, "nenhum texto abaixo de 12 px no conteúdo e no menu", pequenos.length === 0, pequenos.join("; "))
  confere(B, "nenhum valor cru, caminho interno ou \"Em breve\" nas páginas do menu", crus.length === 0, crus.join("; "))
  confere(B, `axe: nenhuma violação detectada nas ${PAGINAS.length} páginas avaliadas, no estado inicial`, axe.length === 0, axe.join("; "))

  // --- D. O menu no computador ----------------------------------------------------
  await pa.goto(`${APP}/admin/produtos/${produto}/personalizacao`, { waitUntil: "networkidle" })
  const itens = await pa.getByRole("navigation", { name: "Menu administrativo" }).getByRole("link").allInnerTexts()
  const atual = await pa.getByRole("navigation", { name: "Menu administrativo" }).locator('[aria-current="page"]').innerText()
  await pa.evaluate(() => scrollTo({ top: 600, behavior: "instant" }))
  await pa.waitForTimeout(200)
  const menu = await pa.evaluate(() => ({ y: Math.round(scrollY), topo: Math.round([...document.querySelectorAll("aside")].find((a) => getComputedStyle(a).display !== "none").getBoundingClientRect().top) }))
  confere(B, "menu (computador): fica fixo ao rolar; \"Início\" no lugar de \"Home\"; sem Integrações e Configurações (só \"Em breve\"); o item atual marcado",
    menu.y > 0 && menu.topo === 0 && itens.includes("Início") && !itens.some((i) => /Home|Integrações|Configurações/.test(i)) && atual === "Produtos",
    `${JSON.stringify(menu)}; ${itens.join(", ")}; atual ${atual}`)

  // --- D. A gaveta no celular ------------------------------------------------------
  celular = await c.contexto({ ...c.devices["iPhone 13"], defaultBrowserType: undefined, reducedMotion: "reduce" })
  await celular.addCookies(await pa.context().cookies())
  const pc = await c.aba(celular)
  await pc.goto(`${APP}/admin/pedidos`, { waitUntil: "networkidle" })
  const linksFechada = await pc.getByRole("link", { name: "Estoque" }).count()
  await pc.getByRole("button", { name: "Abrir menu" }).click()
  const gaveta = pc.getByTestId("menu-do-painel")
  await gaveta.waitFor()
  await pc.waitForTimeout(300)
  const focoDentro = await pc.evaluate(() => !!document.activeElement?.closest('[data-testid="menu-do-painel"]'))
  // Tab muitas vezes: o foco não sai da gaveta
  for (let i = 0; i < 25; i++) await pc.keyboard.press("Tab")
  const focoPreso = await pc.evaluate(() => !!document.activeElement?.closest('[data-testid="menu-do-painel"]'))
  await pc.keyboard.press("Escape")
  await gaveta.waitFor({ state: "detached" })
  await pc.waitForTimeout(300)
  const focoVolta = await pc.evaluate(() => document.activeElement?.getAttribute("aria-label"))
  await pc.getByRole("button", { name: "Abrir menu" }).click()
  await gaveta.waitFor()
  await gaveta.getByRole("link", { name: "Estoque" }).click()
  await pc.waitForURL(`${APP}/admin/estoque`)
  await pc.waitForTimeout(400)
  const fechouAoNavegar = (await gaveta.count()) === 0
  confere(B, "menu (celular): fechada, a gaveta sai do documento (os links não ficam no Tab); aberta, o foco fica preso nela; Esc fecha e devolve o foco ao botão; navegar fecha",
    linksFechada === 0 && focoDentro && focoPreso && focoVolta === "Abrir menu" && fechouAoNavegar,
    `links com a gaveta fechada ${linksFechada}; foco dentro ${focoDentro}; preso ${focoPreso}; volta ${focoVolta}; fechou ao navegar ${fechouAoNavegar}`)

  // --- E. Produtos: a capa na lista e o formulário ------------------------------------
  await pa.goto(`${APP}/admin/produtos`, { waitUntil: "networkidle" })
  const linhas = await pa.getByTestId("linha-produto").count()
  const miniaturas = await pa.getByTestId("linha-produto").getByTestId("miniatura-produto").count()
  await pa.getByRole("button", { name: "Novo Produto" }).click()
  const janela = pa.getByRole("dialog", { name: "Novo Produto" })
  await janela.waitFor()
  // Duas imagens sintéticas, feitas no navegador: uma quadrada e uma deitada.
  await janela.locator("#imageFileInput").evaluate(async (input) => {
    const foto = (w, h, cor) => new Promise((ok) => { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d"); g.fillStyle = cor; g.fillRect(0, 0, w, h); cv.toBlob((b) => ok(new File([b], `ensaio-${w}x${h}.png`, { type: "image/png" })), "image/png") })
    const dt = new DataTransfer()
    dt.items.add(await foto(600, 600, "#c9a89e"))
    dt.items.add(await foto(800, 500, "#8e6a60"))
    input.files = dt.files
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await medir("formulário do produto", '[role="dialog"]')
  await janela.getByTestId("sugerir-descricao").click()
  await janela.getByTestId("painel-sugestao").getByTestId("instrucoes-sugestao").waitFor()
  await medir("sugestão de descrição", '[data-testid="painel-sugestao"]')
  const imagens = janela.getByTestId("imagem-do-formulario")
  await imagens.nth(1).waitFor()
  const aviso = janela.getByTestId("aviso-nao-quadrada")
  await aviso.filter({ hasText: "A imagem 2 não é quadrada" }).waitFor({ timeout: 8000 })
  const avisoAntes = await aviso.innerText()
  const srcs = async () => imagens.locator("img").evaluateAll((l) => l.map((i) => i.getAttribute("src")))
  const antes = await srcs()
  const capaNaPrimeira = await janela.getByTestId("tornar-capa").count()
  await janela.getByRole("button", { name: "Tornar a imagem 2 a capa" }).click()
  const depois = await srcs()
  await aviso.filter({ hasText: "A imagem 1 não é quadrada" }).waitFor({ timeout: 4000 }).catch(() => null)
  const avisoDepois = await aviso.innerText()
  const selo = await imagens.nth(0).getByText("Capa", { exact: true }).count()
  await pa.keyboard.press("Escape")
  await pa.getByTestId("confirmacao").getByRole("button", { name: "Fechar sem salvar" }).click()
  await janela.waitFor({ state: "hidden" })
  confere(B, "produtos: a capa aparece na lista; no formulário, \"Capa\" leva a imagem 2 para o primeiro lugar num clique (a 1ª não tem o botão) e o aviso lista as fotos que não são quadradas",
    linhas > 0 && miniaturas === linhas && capaNaPrimeira === 1 && depois[0] === antes[1] && depois[1] === antes[0] && selo === 1 &&
      /A imagem 2 não é quadrada/.test(avisoAntes) && /A imagem 1 não é quadrada/.test(avisoDepois) && /recortadas no centro/.test(avisoDepois),
    `miniaturas ${miniaturas}/${linhas}; botões "Capa" ${capaNaPrimeira}; ordem ${antes[1] === depois[0] ? "trocada" : "igual"}; ${avisoAntes.slice(0, 40)} → ${avisoDepois.slice(0, 40)}`)

  // --- F. Login com erro (sem sessão; uma tentativa com senha errada, no Supabase local) ----
  const anonimo = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const pl = await c.aba(anonimo)
  await pl.goto(`${APP}/login`, { waitUntil: "networkidle" })
  await pl.getByLabel("E-mail").fill(`ninguem-${randomBytes(3).toString("hex")}@teste.invalid`)
  await pl.getByLabel("Senha", { exact: true }).fill("senha-errada-de-ensaio")
  await pl.getByRole("button", { name: "Entrar" }).click()
  const erro = pl.getByTestId("erro-login")
  await erro.waitFor()
  await pl.waitForTimeout(300)
  const login = await pl.evaluate(() => ({ papel: document.querySelector('[data-testid="erro-login"]')?.getAttribute("role"), foco: document.activeElement?.id, descrito: document.getElementById("password")?.getAttribute("aria-describedby"), invalido: document.getElementById("password")?.getAttribute("aria-invalid") }))
  confere(B, "login: o erro é anunciado (role=\"alert\"), os campos apontam para ele e o foco volta à senha",
    login.papel === "alert" && login.foco === "password" && login.descrito === "erro-login" && login.invalido === "true", JSON.stringify(login))

  // --- F. Login sem comunicação: o envio da action falha na rede -------------------------
  await pl.goto(`${APP}/login`, { waitUntil: "networkidle" })
  await pl.route(`${APP}/login`, (r) => (r.request().method() === "POST" ? r.abort("internetdisconnected") : r.continue()))
  await pl.getByLabel("E-mail").fill(`ninguem-${randomBytes(3).toString("hex")}@teste.invalid`)
  await pl.getByLabel("Senha", { exact: true }).fill("senha-de-ensaio")
  await pl.getByRole("button", { name: "Entrar" }).click()
  await erro.waitFor()
  await pl.waitForTimeout(300)
  const semRede = await pl.evaluate(() => ({
    aviso: document.querySelector('[data-testid="erro-login"]')?.textContent ?? "",
    botao: document.querySelector('button[type="submit"]')?.textContent ?? "",
    habilitado: !document.querySelector('button[type="submit"]')?.disabled && !document.getElementById("password")?.disabled,
    foco: document.activeElement?.id,
    url: location.pathname,
  }))
  await pl.unroute(`${APP}/login`)
  await anonimo.close()
  confere(B, "login sem comunicação: o aviso aparece, o botão volta a \"Entrar\" (não fica preso em \"Entrando...\"), os campos voltam a aceitar o envio e o foco vai à senha",
    /Não foi possível falar com o servidor/.test(semRede.aviso) && semRede.botao === "Entrar" && semRede.habilitado && semRede.foco === "password" && semRede.url === "/login",
    JSON.stringify(semRede))

  // --- G. Os campos de texto ------------------------------------------------------------
  confere(B, `campos de texto: contorno e foco com 3:1 contra o fundo, nas ${PAGINAS.length} páginas, no formulário do produto e na sugestão (${campos.medidos} medidos)`,
    campos.medidos >= 20 && campos.falhas.length === 0, campos.falhas.join("; ") || `${campos.medidos} campos`)
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 4).join(" / ") : String(e))
} finally {
  await celular?.close()
  apagarPedidos(NOME)
  await admin.sair()
  await c.browser.close()
}
const codigoSaida = c.resumo()
process.exit(codigoSaida)
