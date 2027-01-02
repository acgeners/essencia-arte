#!/usr/bin/env node
// Vitrine, cartões e página do produto (etapa 5, entrega 2; docs/PROPOSTA-ACABAMENTO-UX.md),
// contra o app e o banco LOCAIS. Cria, só durante o teste, três categorias com um produto
// cada (como no catálogo de demonstração), com fotos sintéticas nas proporções das fotos
// reais (verticais, horizontal e quadrada), e apaga tudo no fim:
//   A. uma grade só, com filtros por categoria (botões, endereço ?categoria= e links antigos /#slug);
//   B. o cartão: um link de verdade para o produto, sem elementos interativos aninhados,
//      "Personalizar" já no produto, indicador de fotos sempre visível, favorito com estado;
//   C. favoritos: o cartão leva ao produto, com o nome da categoria;
//   D. página do produto: a foto inteira (contain), ampliação por teclado e toque;
//   E. relacionados só da mesma categoria (sem completar a lista);
//   F. o filtro acompanha o endereço na navegação interna (cabeçalho, voltar do
//      navegador, links para todos os produtos, âncora antiga com a página aberta);
//   G. uma categoria com sete ou mais produtos.
// Funciona nos dois modos.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:produtos
import { randomUUID } from "node:crypto"
import { createRequire } from "node:module"
import * as c from "../helpers/painel-local.mjs"
const { APP, confere, sql, um } = c
const { AxeBuilder } = createRequire(import.meta.url)("@axe-core/playwright")
const B = "produtos"

const rodada = randomUUID().slice(0, 6)
const img = (w, h, n) => `${c.status.API_URL}/storage/v1/object/public/products/ensaio/proporcao-${w}x${h}-${n}.png`
const ensaio = [
  { cat: `Chaveiros ${rodada}`, slug: `chaveiros-${rodada}`, nome: `Chaveiro de ensaio ${rodada}`, fotos: [[540, 1080], [900, 1600]] },
  { cat: `Letras ${rodada}`, slug: `letras-${rodada}`, nome: `Letra de ensaio ${rodada}`, fotos: [[1024, 1024]] },
  { cat: `Placas ${rodada}`, slug: `placas-${rodada}`, nome: `Placa de ensaio ${rodada}`, fotos: [[1600, 900], [540, 1080], [900, 1600]] },
].map((x) => ({ ...x, catId: randomUUID(), prodId: randomUUID() }))
const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#d9c7bf"/></svg>`
const CANETAS = um(`SELECT c.slug FROM categories c JOIN products p ON p.category_id = c.id WHERE p.situacao = 'publicado' GROUP BY c.slug ORDER BY count(*) DESC LIMIT 1`)

async function contexto(opcoes) {
  const ctx = await c.contexto({ ...opcoes, reducedMotion: "reduce" })
  await ctx.route(/proporcao-\d+x\d+-|\/_next\/image\?url=.*proporcao/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const m = u.match(/proporcao-(\d+)x(\d+)-/)
    return r.fulfill({ status: 200, contentType: "image/svg+xml", body: svg(Number(m[1]), Number(m[2])) })
  })
  return ctx
}
const visiveis = (p) => p.evaluate(() => [...document.querySelectorAll('#catalogo li:not([hidden]) [data-testid="cartao-produto"]')].map((a) => a.getAttribute("data-categoria")))

let codigo = 1
try {
  for (const x of ensaio) {
    sql(`INSERT INTO categories (id, name, slug) VALUES ('${x.catId}', '${x.cat}', '${x.slug}');
         INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
           VALUES ('${x.prodId}', '${x.catId}', '${x.nome}', 20, public.personalizacao_padrao(), ARRAY[${x.fotos.map(([w, h], n) => `'${img(w, h, n)}'`).join(",")}], 'publicado');`)
  }
  const [chaveiro, letra, placa] = ensaio
  // G: uma categoria com oito produtos (sete ou mais, critério de aceite da entrega 2).
  const MUITOS = { catId: randomUUID(), slug: `muitos-${rodada}`, cat: `Muitos ${rodada}`, ids: Array.from({ length: 8 }, () => randomUUID()) }
  sql(`INSERT INTO categories (id, name, slug) VALUES ('${MUITOS.catId}', '${MUITOS.cat}', '${MUITOS.slug}');
       INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao) VALUES ${MUITOS.ids.map((id, n) =>
         `('${id}', '${MUITOS.catId}', 'Peça ${n + 1} ${rodada}', 15, public.personalizacao_padrao(), ARRAY['${img(800, 800, n)}'], 'publicado')`).join(",")};`)

  for (const [perfil, opcoes] of [["computador", { viewport: { width: 1366, height: 900 } }], ["celular", { ...c.devices["iPhone 13"], defaultBrowserType: undefined }]]) {
    const ctx = await contexto(opcoes)
    const p = await c.aba(ctx)

    // A. Uma grade, com filtros.
    await p.goto(APP + "/")
    const filtros = p.getByRole("group", { name: "Filtrar por categoria" })
    await filtros.waitFor()
    const umaGrade = (await p.locator("#catalogo ul").count()) === 1 && (await p.getByRole("link", { name: /Ver todos/ }).count()) === 0
    const total = await p.locator('#catalogo [data-testid="cartao-produto"]').count()
    await filtros.getByRole("button", { name: new RegExp(`^${chaveiro.cat}`) }).click()
    // O filtro vem do endereço: a grade muda logo depois do clique (o roteador sincroniza o replaceState).
    await p.waitForFunction((slug) => [...document.querySelectorAll('#catalogo li:not([hidden]) [data-testid="cartao-produto"]')].every((a) => a.getAttribute("data-categoria") === slug), chaveiro.slug, { timeout: 8000 }).catch(() => null)
    const soChaveiro = await visiveis(p)
    const marcado = await filtros.getByRole("button", { name: new RegExp(`^${chaveiro.cat}`) }).getAttribute("aria-pressed")
    const endereco = new URL(p.url()).searchParams.get("categoria")
    await filtros.getByRole("button", { name: /^Todas/ }).click()
    await p.waitForFunction((n) => document.querySelectorAll('#catalogo li:not([hidden]) [data-testid="cartao-produto"]').length === n, total, { timeout: 8000 }).catch(() => null)
    const todosDeNovo = (await visiveis(p)).length
    await p.goto(`${APP}/?categoria=${placa.slug}`)
    await filtros.waitFor()
    const pelaUrl = await visiveis(p)
    await p.goto(`${APP}/#${letra.slug}`)
    await p.waitForFunction((slug) => [...document.querySelectorAll('#catalogo li:not([hidden]) [data-testid="cartao-produto"]')].every((a) => a.getAttribute("data-categoria") === slug), letra.slug, { timeout: 8000 }).catch(() => null)
    const linkAntigo = await visiveis(p)
    confere(B, `${perfil}: uma grade com filtros (sem "Ver todos"); o filtro marca o botão e vai ao endereço; ?categoria= e o link antigo /#slug filtram`,
      umaGrade && total >= 3 && soChaveiro.length === 1 && soChaveiro[0] === chaveiro.slug && marcado === "true" && endereco === chaveiro.slug &&
        todosDeNovo === total && pelaUrl.join() === placa.slug && linkAntigo.join() === letra.slug,
      `cartões ${total}; filtro ${soChaveiro.join()}; endereço ${endereco}; pela URL ${pelaUrl.join()}; link antigo ${linkAntigo.join()}`)

    // B. O cartão.
    await p.goto(APP + "/")
    const cartao = p.locator(`[data-testid="cartao-produto"]`).filter({ hasText: placa.nome })
    await cartao.waitFor()
    const aninhados = await p.evaluate(() => [...document.querySelectorAll('[data-testid="cartao-produto"] a, [data-testid="cartao-produto"] button')]
      .filter((e) => e.parentElement?.closest("a, button")).length)
    const link = cartao.getByRole("link", { name: placa.nome, exact: true })
    const href = await link.getAttribute("href")
    const personalizar = await cartao.getByRole("link", { name: `Personalizar ${placa.nome}` }).getAttribute("href")
    const indicador = await cartao.getByText("3 fotos").isVisible()
    const favorito = cartao.getByRole("button", { name: `Adicionar ${placa.nome} aos favoritos` })
    await favorito.click()
    const favoritou = (await cartao.getByRole("button", { name: `Remover ${placa.nome} dos favoritos` }).getAttribute("aria-pressed")) === "true"
    // O clique na foto (fora do nome) também leva ao produto.
    const caixa = await cartao.locator("div.aspect-square").boundingBox()
    await p.mouse.click(caixa.x + caixa.width / 3, caixa.y + caixa.height / 2)
    await p.waitForURL(new RegExp(`/produto/${placa.prodId}`))
    confere(B, `${perfil}: o cartão é um link de verdade (também pela foto), sem interativos aninhados; "Personalizar" já no produto; "3 fotos" à vista; favorito com estado`,
      aninhados === 0 && href === `/produto/${placa.prodId}` && /product=/.test(personalizar ?? "") && personalizar.includes(placa.prodId) && indicador && favoritou,
      `aninhados ${aninhados}; href ${href}; personalizar ${personalizar}`)

    // C. Favoritos.
    await p.goto(APP + "/favoritos")
    const fav = p.locator('[data-testid="cartao-produto"]').filter({ hasText: placa.nome })
    await fav.waitFor()
    const favLink = await fav.getByRole("link", { name: placa.nome, exact: true }).getAttribute("href")
    const favCategoria = (await fav.innerText()).includes(placa.cat.toUpperCase()) || (await fav.innerText()).includes(placa.cat)
    const favPersonalizar = await fav.getByRole("link", { name: `Personalizar ${placa.nome}` }).getAttribute("href")
    await fav.getByRole("button", { name: `Remover ${placa.nome} dos favoritos` }).click()
    await p.getByText("Nenhum favorito ainda").waitFor()
    const vazioLeva = await p.getByRole("link", { name: "Ver produtos" }).getAttribute("href")
    confere(B, `${perfil}: favoritos com o cartão que leva ao produto, o nome da categoria e "Personalizar" no produto; vazio leva ao catálogo`,
      favLink === `/produto/${placa.prodId}` && favCategoria && favPersonalizar.includes(placa.prodId) && vazioLeva === "/#catalogo",
      `${favLink}; categoria ${favCategoria}; ${favPersonalizar}; vazio → ${vazioLeva}`)

    // D. Página do produto: a foto inteira e a ampliação.
    await p.goto(`${APP}/produto/${placa.prodId}`)
    const principal = p.getByTestId("foto-principal")
    await principal.waitFor()
    const ajuste = await principal.locator("img").evaluate((e) => getComputedStyle(e).objectFit)
    // Etapa 5, entrega 4: o axe na página de um produto com três fotos (na produção, o
    // contador "1/3" dentro do botão da foto ficava fora do nome acessível; o local não
    // pegava porque a página avaliada era a de um produto com uma foto só).
    const axeProduto = (await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}(${v.nodes.length})`)
    const miniaturas = p.getByRole("group", { name: `Fotos de ${placa.nome}` }).getByRole("button")
    const estadoMini = [await miniaturas.nth(0).getAttribute("aria-pressed"), await miniaturas.nth(1).getAttribute("aria-pressed")].join()
    await principal.click()
    const ampliacao = p.getByRole("dialog")
    await ampliacao.waitFor()
    const titulo1 = await ampliacao.innerText()
    await p.keyboard.press("ArrowRight")
    await ampliacao.getByText(/2 de 3/).waitFor({ timeout: 3000 }).catch(() => null)
    const titulo2 = await ampliacao.innerText()
    await p.keyboard.press("Escape")
    await ampliacao.waitFor({ state: "detached" })
    const focoVolta = await p.evaluate(() => document.activeElement?.getAttribute("data-testid"))
    let deslize = "não se aplica"
    if (perfil === "celular") {
      await p.goto(`${APP}/produto/${placa.prodId}`)
      await principal.waitFor()
      const antes = await principal.getAttribute("aria-label")
      await principal.evaluate((e) => {
        const r = e.getBoundingClientRect()
        const ev = (tipo, x) => e.dispatchEvent(new PointerEvent(tipo, { bubbles: true, pointerType: "touch", clientX: x, clientY: r.top + r.height / 2 }))
        ev("pointerdown", r.left + r.width * 0.8)
        ev("pointerup", r.left + r.width * 0.2)
      })
      await p.waitForTimeout(200)
      const depois = await principal.getAttribute("aria-label")
      deslize = /foto 1 de 3/.test(antes) && /foto 2 de 3/.test(depois) && (await p.getByRole("dialog").count()) === 0 ? "ok" : `FALHOU (${antes} → ${depois})`
    }
    confere(B, `${perfil}: a foto principal aparece inteira; ampliar abre uma janela que troca de foto pelo teclado, fecha com Esc e devolve o foco; no toque, deslizar troca a foto; o axe não detecta violações na página (produto com três fotos)`,
      ajuste === "contain" && estadoMini === "true,false" && /1 de 3/.test(titulo1) && /2 de 3/.test(titulo2) && focoVolta === "foto-principal" && (perfil !== "celular" || deslize === "ok") && axeProduto.length === 0,
      `object-fit ${ajuste}; miniaturas ${estadoMini}; ${titulo1.replace(/\s+/g, " ").slice(0, 40)} → ${titulo2.replace(/\s+/g, " ").slice(0, 40)}; foco ${focoVolta}; deslizar ${deslize}; axe ${axeProduto.join(", ") || "sem violações"}`)

    // E. Relacionados só da mesma categoria.
    const semRelacionados = (await p.getByRole("heading", { name: "Você também pode gostar" }).count()) === 0
    const caneta = um(`SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id WHERE c.slug = '${CANETAS}' AND p.situacao = 'publicado' LIMIT 1`)
    await p.goto(`${APP}/produto/${caneta}`)
    await p.getByRole("heading", { level: 1 }).waitFor()
    const rel = await p.evaluate(() => {
      const h = [...document.querySelectorAll("h2")].find((x) => x.textContent?.includes("Você também pode gostar"))
      return h ? [...h.parentElement.querySelectorAll('[data-testid="cartao-produto"]')].map((a) => a.getAttribute("data-categoria")) : []
    })
    confere(B, `${perfil}: relacionados só da mesma categoria; categoria com um produto não ganha a seção`,
      semRelacionados && rel.length > 0 && rel.every((s) => s === CANETAS), `placa sem seção ${semRelacionados}; relacionados ${rel.join(",")}`)


    // F. O filtro acompanha o endereço na navegação interna (o componente continua montado).
    if (perfil === "computador") {
      const categoriaDoEndereco = () => new URL(p.url()).searchParams.get("categoria")
      const esperarFiltro = (slug) => p.waitForFunction((s) => {
        const v = [...document.querySelectorAll('#catalogo li:not([hidden]) [data-testid="cartao-produto"]')].map((a) => a.getAttribute("data-categoria"))
        return s ? v.length > 0 && v.every((x) => x === s) : v.length >= 3 && new Set(v).size > 1
      }, slug, { timeout: 8000 }).then(() => true, () => false)
      // F1. Entra por uma categoria, troca pelo filtro e volta à primeira pelo cabeçalho.
      await p.goto(`${APP}/?categoria=${chaveiro.slug}`)
      await filtros.waitFor()
      await filtros.getByRole("button", { name: new RegExp(`^${placa.cat}`) }).click()
      await esperarFiltro(placa.slug)
      await p.locator(`header a[href="/?categoria=${chaveiro.slug}#catalogo"]`).first().click()
      await p.waitForURL((u) => u.searchParams.get("categoria") === chaveiro.slug)
      const f1 = await esperarFiltro(chaveiro.slug)
      const f1Vistos = await visiveis(p)
      // F2. Filtra, abre um produto e volta pelo navegador.
      await p.goto(APP + "/")
      await filtros.waitFor()
      await filtros.getByRole("button", { name: new RegExp(`^${letra.cat}`) }).click()
      await esperarFiltro(letra.slug)
      await p.locator('[data-testid="cartao-produto"]').filter({ hasText: letra.nome }).getByRole("link", { name: letra.nome, exact: true }).click()
      await p.waitForURL(new RegExp(`/produto/${letra.prodId}`))
      await p.getByRole("heading", { level: 1 }).waitFor()
      await p.goBack()
      await p.waitForURL((u) => u.pathname === "/")
      const f2 = categoriaDoEndereco() === letra.slug && (await esperarFiltro(letra.slug))
      const f2Vistos = await visiveis(p)
      // F3. Com um filtro, os links internos para o catálogo mostram todos (rodapé e logotipo).
      await filtros.getByRole("button", { name: new RegExp(`^${placa.cat}`) }).click()
      await esperarFiltro(placa.slug)
      await p.locator('footer a[href="/#catalogo"]').first().click()
      await p.waitForURL((u) => u.pathname === "/" && !u.searchParams.get("categoria"))
      const f3Rodape = await esperarFiltro(null)
      await filtros.getByRole("button", { name: new RegExp(`^${placa.cat}`) }).click()
      await esperarFiltro(placa.slug)
      await p.locator('header a[href="/"]').first().click()
      await p.waitForURL((u) => u.pathname === "/" && !u.searchParams.get("categoria"))
      const f3Logo = await esperarFiltro(null)
      // F4. Âncora antiga com a página aberta (troca de âncora sem recarregar).
      await p.evaluate((slug) => { location.hash = slug }, letra.slug)
      const f4 = await esperarFiltro(letra.slug)
      const f4Endereco = categoriaDoEndereco()
      confere(B, "computador: o filtro acompanha o endereço na navegação interna: cabeçalho depois de outro filtro, voltar do navegador, rodapé e logotipo (todos) e âncora antiga com a página aberta",
        f1 && f2 && f3Rodape && f3Logo && f4 && f4Endereco === letra.slug,
        `cabeçalho ${f1} (${f1Vistos.join(",")}); voltar ${f2} (${f2Vistos.join(",")}); rodapé ${f3Rodape}; logotipo ${f3Logo}; âncora ${f4} (endereço ${f4Endereco})`)

      // G. Sete ou mais produtos numa categoria.
      await p.goto(`${APP}/?categoria=${MUITOS.slug}`)
      await filtros.waitFor()
      const botaoMuitos = await filtros.getByRole("button", { name: new RegExp(`^${MUITOS.cat}`) }).innerText()
      const vistosMuitos = await visiveis(p)
      const colunas = await p.locator("#catalogo ul").evaluate((u) => getComputedStyle(u).gridTemplateColumns.split(" ").length)
      confere(B, "computador: uma categoria com oito produtos mostra os oito, em fileiras de quatro, e o botão diz a quantidade",
        vistosMuitos.length === 8 && vistosMuitos.every((x) => x === MUITOS.slug) && colunas === 4 && /8/.test(botaoMuitos),
        `${vistosMuitos.length} cartões; ${colunas} colunas; botão "${botaoMuitos.replace(/\s+/g, " ")}"`)
    }
    await ctx.close()
  }
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  for (const x of ensaio) sql(`DELETE FROM products WHERE id = '${x.prodId}'; DELETE FROM categories WHERE id = '${x.catId}';`)
  sql(`DELETE FROM products WHERE category_id IN (SELECT id FROM categories WHERE slug = 'muitos-${rodada}'); DELETE FROM categories WHERE slug = 'muitos-${rodada}';`)
  await c.browser.close()
}
process.exit(codigo)
