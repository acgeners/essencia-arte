#!/usr/bin/env node
// Acessibilidade automatizada com o axe (VF-16; docs/PROPOSTA-ACABAMENTO-UX.md), contra o
// app e o banco LOCAIS, sem gravar nada no banco. Duas partes:
//
//   1. Verificações direcionadas: montagem, sacola, finalizar, menu do celular e cabeçalho,
//      no computador e no celular. Precisam estar limpas, inclusive o contraste, desde a
//      paleta acessível (entrega 3).
//      Também o contorno e o foco dos campos de texto (3:1 contra o fundo de fora; entrega
//      4): cabeçalho, montagem, finalizar, endereço (CEP simulado), conta, acompanhamento e
//      menu do celular.
//      No computador, o teclado (avaliação final): Tab e Shift+Tab em seis páginas, com o
//      indicador de foco de 3:1 e nada escondido atrás do cabeçalho fixo (2.4.11); e as
//      páginas sem rolagem horizontal em 320 px (1.4.10).
//   2. Referência inicial: as páginas gerais da loja, comparadas com
//      tests/fixtures/acessibilidade-referencia.json (por modo). Falha se aparecer uma regra
//      que a referência não tem naquela página; a contagem de elementos só é informada
//      (muda com o catálogo). A avaliação geral fica para o fim da etapa 5.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:acessibilidade
//      node tests/e2e/acessibilidade.mjs --gravar   (regrava a referência do modo atual)
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { createRequire } from "node:module"
import * as c from "../helpers/painel-local.mjs"
import { falhasDosCampos, medirCampos } from "../helpers/contraste-dos-campos.mjs"
import { percorrerComTeclado } from "../helpers/foco-pelo-teclado.mjs"
const require = createRequire(new URL("../../package.json", import.meta.url).pathname)
const { AxeBuilder } = require("@axe-core/playwright")
const { APP, confere } = c
const B = "acessibilidade"
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
const ARQUIVO = new URL("../fixtures/acessibilidade-referencia.json", import.meta.url).pathname
const GRAVAR = process.argv.includes("--gravar")

const resumir = (r) => r.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ").slice(0, 140)}`)
const analisar = (p, onde) => {
  const a = new AxeBuilder({ page: p }).withTags(TAGS)
  return (onde ? a.include(onde) : a).analyze()
}

let codigo = 1
try {
  const perfis = [
    ["computador", { viewport: { width: 1366, height: 900 } }],
    ["celular", { ...c.devices["iPhone 13"], defaultBrowserType: undefined }],
  ]
  let modo = null
  const referencia = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, "utf8")) : {}
  const encontrado = {}

  for (const [perfil, opcoes] of perfis) {
    const ctx = await c.contexto({ ...opcoes, reducedMotion: "reduce" })
    const p = await c.aba(ctx)
    await c.prepararSacola(p, [c.item(true), c.item(false)])
    modo ??= (await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))) === "1" ? "demonstracao" : "comum"

    // 1. Verificações direcionadas (com o contraste, desde a paleta acessível).
    const alvos = []
    const alvo = async (nome, onde) => {
      const r = await analisar(p, onde)
      alvos.push([nome, r.violations])
    }
    const campos = { medidos: 0, falhas: [] }
    const medir = async (nome, onde) => {
      const m = await medirCampos(p, onde)
      campos.medidos += m.length
      campos.falhas.push(...falhasDosCampos(nome, m))
    }
    await alvo("cabeçalho", "header")
    await medir("cabeçalho", "header")
    await p.goto(`${APP}/pedido/novo?product=${c.PRODUTO}`)
    await p.getByRole("group", { name: "Cores", exact: true }).waitFor()
    await p.getByRole("button", { name: "Continuar" }).click()
    await p.getByTestId("problema-campo").first().waitFor()
    await alvo("montagem com pendência", "main")
    await medir("montagem", "main")
    await p.getByRole("group", { name: "Cores", exact: true }).getByRole("button", { name: /^Cor: / }).first().click()
    await p.getByRole("button", { name: "Continuar" }).click()
    await p.getByRole("button", { name: "Adicionar à sacola" }).waitFor()
    await alvo("resumo da montagem", "main")
    await p.getByRole("button", { name: "Adicionar à sacola" }).click()
    await p.getByRole("dialog", { name: "Minha Sacola" }).waitFor()
    await p.getByRole("button", { name: /da sacola$/ }).first().click()
    await p.getByTestId("peca-removida").waitFor()
    await alvo("sacola (com \"Desfazer\")", '[data-testid="sacola"]')
    await p.getByRole("button", { name: "Finalizar Pedido" }).click()
    await p.getByRole("heading", { name: "Finalizar Pedido" }).waitFor()
    await alvo("finalizar", '[data-testid="sacola"]')
    await medir("finalizar", '[data-testid="sacola"]')
    // O endereço (Correios), com o CEP respondido aqui: o número obrigatório vazio fica marcado.
    await p.route("https://viacep.com.br/**", (r) => r.fulfill({ json: { cep: "01001-000", logradouro: "Praça da Sé", complemento: "", bairro: "Sé", localidade: "São Paulo", uf: "SP" } }))
    await p.getByRole("group", { name: "Forma de entrega" }).getByRole("button", { name: "Correios" }).click()
    if (modo === "comum") await p.getByTestId("cep-entrega").fill("01001000")
    await p.getByText("Endereço de entrega").waitFor()
    await medir("endereço de entrega", '[data-testid="sacola"]')
    await p.unroute("https://viacep.com.br/**")
    await p.keyboard.press("Escape")
    for (const rota of ["/minha-conta", "/pedido/acompanhar"]) {
      await p.goto(APP + rota, { waitUntil: "networkidle" })
      await medir(rota, "main")
    }
    await p.goto(APP + "/minha-conta", { waitUntil: "networkidle" })
    await p.getByRole("button", { name: "Cadastre-se" }).click()
    await p.getByRole("button", { name: "Criar conta" }).waitFor()
    await medir("criar conta", "main")
    if (perfil === "celular") {
      await p.goto(APP + "/")
      await p.getByRole("button", { name: "Abrir menu" }).click()
      await p.getByRole("dialog", { name: "Menu" }).waitFor()
      await alvo("menu do celular", '[data-testid="menu-celular"]')
      await medir("menu do celular", '[data-testid="menu-celular"]')
      await p.keyboard.press("Escape")
    }
    confere(B, `${perfil}: campos de texto com contorno e foco de 3:1 contra o fundo (${campos.medidos} medidos)`,
      campos.medidos >= 8 && campos.falhas.length === 0, campos.falhas.join("; ") || `${campos.medidos} campos`)
    if (perfil === "computador") {
      const teclado = { paradas: 0, fracos: new Set(), escondidos: new Set() }
      for (const rota of ["/", "/busca?q=caneta", "/favoritos", "/pedido/acompanhar", "/minha-conta", `/produto/${c.PRODUTO}`]) {
        await p.goto(APP + rota, { waitUntil: "networkidle" })
        await p.waitForTimeout(300)
        const paradas = await percorrerComTeclado(p)
        teclado.paradas += paradas.length
        // o banner fica sobre um degradê, que esta medida não lê: ele tem a própria verificação
        for (const f of paradas) if (!f.noBanner && f.indicador < 3) teclado.fracos.add(`${rota} ${f.el} ${f.tipo} ${f.indicador}`)
        for (const f of paradas) if (f.escondido) teclado.escondidos.add(`${rota} ${f.el} (${f.tecla})`)
      }
      confere(B, `${perfil}: teclado em 6 páginas, ida e volta (${teclado.paradas} paradas): indicador de foco de 3:1 e nada escondido atrás do cabeçalho fixo`,
        teclado.paradas > 60 && teclado.fracos.size === 0 && teclado.escondidos.size === 0,
        [...teclado.fracos].map((f) => `fraco: ${f}`).concat([...teclado.escondidos].map((f) => `escondido: ${f}`)).join("; ") || `${teclado.paradas} paradas`)
    }
    for (const [nome, violacoes] of alvos) {
      confere(B, `${perfil}: ${nome} sem violações do axe`,
        violacoes.length === 0, violacoes.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`).join("; "))
    }

    // 2. Referência inicial das páginas gerais.
    for (const [rota, url] of [
      ["/", "/"], ["/produto/[id]", `/produto/${c.PRODUTO}`], ["/busca", "/busca?q=caneta"], ["/favoritos", "/favoritos"],
      ["/pedido/novo", "/pedido/novo"], ["/pedido/acompanhar", "/pedido/acompanhar"], ["/demonstracao", "/demonstracao"],
    ]) {
      await p.goto(APP + url, { waitUntil: "networkidle" })
      await p.waitForTimeout(300)
      const r = await analisar(p)
      encontrado[`${perfil} ${rota}`] = Object.fromEntries(r.violations.map((v) => [v.id, { impacto: v.impact, elementos: v.nodes.length }]))
      if (!GRAVAR) console.log(`       ${perfil} ${rota}: ${resumir(r).join("; ") || "sem violações"}`)
    }
    await ctx.close()
  }

  // Reorganização: nenhuma rolagem horizontal em 320 px de largura (o equivalente a 1280 px com 400% de zoom).
  {
    const ctx = await c.contexto({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce" })
    const p = await c.aba(ctx)
    const largas = []
    const rotas = ["/", `/produto/${c.PRODUTO}`, "/busca?q=caneta", "/favoritos", "/pedido/novo", `/pedido/novo?product=${c.PRODUTO}`, "/pedido/acompanhar", "/demonstracao", "/minha-conta", "/login"]
    for (const rota of rotas) {
      await p.goto(APP + rota, { waitUntil: "networkidle" })
      await p.waitForTimeout(300)
      const largura = await p.evaluate(() => document.documentElement.scrollWidth)
      if (largura > 320) largas.push(`${rota}: ${largura} px`)
    }
    await ctx.close()
    confere(B, `320 px: nenhuma das ${rotas.length} páginas rola na horizontal`, largas.length === 0, largas.join("; "))
  }

  if (GRAVAR) {
    referencia[modo] = { gravadaEm: new Date().toISOString().slice(0, 10), regras: TAGS, paginas: encontrado }
    writeFileSync(ARQUIVO, JSON.stringify(referencia, null, 2) + "\n")
    confere(B, `referência do modo ${modo} gravada (${Object.keys(encontrado).length} páginas)`, true, ARQUIVO.replace(/.*\/tests\//, "tests/"))
  } else if (!referencia[modo]) {
    confere(B, `referência inicial do modo ${modo}`, false, "sem referência: rode com --gravar e revise o arquivo")
  } else {
    const ref = referencia[modo].paginas
    const novas = []
    const mudancas = []
    for (const [pagina, regras] of Object.entries(encontrado)) {
      for (const [regra, v] of Object.entries(regras)) {
        const antes = ref[pagina]?.[regra]
        if (!antes) novas.push(`${pagina}: ${regra} (${v.impacto}, ${v.elementos})`)
        else if (antes.elementos !== v.elementos) mudancas.push(`${pagina}: ${regra} ${antes.elementos}→${v.elementos}`)
      }
      for (const regra of Object.keys(ref[pagina] ?? {})) if (!regras[regra]) mudancas.push(`${pagina}: ${regra} resolvida`)
    }
    confere(B, `páginas gerais sem regra nova em relação à referência do modo ${modo} (${referencia[modo].gravadaEm})`,
      novas.length === 0, [...novas.map((n) => `NOVA ${n}`), ...mudancas].join("; ") || "igual à referência")
  }
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  await c.browser.close()
}
process.exit(codigo)
