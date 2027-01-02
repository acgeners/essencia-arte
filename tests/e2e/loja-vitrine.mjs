#!/usr/bin/env node
// Vitrine (HIG-25): busca pelo nome e favoritos guardados no aparelho, contra o
// app e o banco LOCAIS, no computador e no celular. Não grava nada no banco
// (só cria e apaga o admin fictício do último bloco). Funciona nos dois modos.
// Desde 2026-12-21 também:
//   - COE-40: %, _ e * na busca são texto, não curingas;
//   - HIG-16: com os dados do site bloqueados, o coração funciona sem erro;
//   - início do painel com escolhas guardadas: sem divergência na hidratação
//     (mesmo auxiliar de armazenamento dos favoritos, src/lib/armazenamento-local.ts).
//
// Uso: pnpm db:local; pnpm dev:local; pnpm test:vitrine
import * as c from "../helpers/painel-local.mjs"
const { APP, confere } = c
const B = "vitrine"
const TERMO = c.NOME_PRODUTO.split(/\s+/).filter((p) => p.length >= 4).pop() ?? c.NOME_PRODUTO

try {
  for (const [perfil, opcoes] of [["computador", { viewport: { width: 1280, height: 860 } }], ["celular", { ...c.devices["iPhone 13"], defaultBrowserType: undefined }]]) {
    const ctx = await c.contexto(opcoes)
    const p = await c.aba(ctx)

    // Busca pelo cabeçalho (o formulário leva a /busca?q=).
    await p.goto(APP + "/")
    // No celular, a busca fica no menu. O botão do menu não tem nome acessível (LAY-7): achado pelo lugar.
    if (perfil === "celular") await p.locator('header button[class*="md:hidden"]').first().click()
    const campo = p.getByPlaceholder("O que você está procurando?").locator("visible=true").first()
    await campo.fill(TERMO.toLowerCase())
    await campo.press("Enter")
    await p.waitForURL(/\/busca\?q=/)
    const achou = await p.getByText(/resultados? para/).innerText().catch(() => "")
    const temProduto = (await p.locator("main").getByText(c.NOME_PRODUTO).count()) > 0
    await p.goto(`${APP}/busca?q=${encodeURIComponent("zzz-nada-assim")}`)
    const vazio = (await p.getByText("Nenhum produto encontrado").count()) > 0
    confere(B, `${perfil}: a busca encontra pelo nome (sem diferença de maiúsculas) e diz quando não há nada`,
      temProduto && /resultado/.test(achou) && vazio, `"${TERMO}": ${achou.replace(/\s+/g, " ")}; vazio: ${vazio}`)
    if (perfil === "computador") {
      // COE-40: pelo PostgREST de verdade (o * também era curinga: o PostgREST o troca por %).
      const curingas = []
      for (const termo of ["%", "_", "*", "%%"]) {
        await p.goto(`${APP}/busca?q=${encodeURIComponent(termo)}`)
        const nada = (await p.getByText("Nenhum produto encontrado").count()) > 0
        const algum = (await p.locator("main").getByText(c.NOME_PRODUTO).count()) > 0
        if (!nada || algum) curingas.push(termo)
      }
      confere(B, "COE-40: buscar %, _, * ou %% não devolve o catálogo inteiro (são texto, não curingas)",
        curingas.length === 0, curingas.length ? `devolveram produtos: ${curingas.join(" ")}` : "")
    }

    // Favoritos: no produto, guardar; na página de favoritos, aparece; tirar, some.
    await p.goto(`${APP}/produto/${c.PRODUTO}`)
    await p.getByTitle("Adicionar aos favoritos").first().click()
    const guardado = await p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-favorites") ?? "[]"))
    await p.goto(`${APP}/favoritos`)
    await p.getByText(c.NOME_PRODUTO).first().waitFor({ timeout: 10000 }).catch(() => {})
    const naLista = (await p.getByText(c.NOME_PRODUTO).count()) > 0
    await p.reload()
    await p.getByText(c.NOME_PRODUTO).first().waitFor({ timeout: 10000 }).catch(() => {})
    const persiste = (await p.getByText(c.NOME_PRODUTO).count()) > 0
    await p.getByTitle("Remover dos favoritos").first().click()
    await p.getByText("Nenhum favorito ainda").waitFor({ timeout: 10000 }).catch(() => {})
    const removido = (await p.getByText("Nenhum favorito ainda").count()) > 0
    confere(B, `${perfil}: favoritar guarda no aparelho, aparece em Favoritos, continua depois de recarregar e sai ao desfavoritar`,
      JSON.stringify(guardado).includes(c.PRODUTO) && naLista && persiste && removido,
      `guardado: ${JSON.stringify(guardado).includes(c.PRODUTO)}; na lista: ${naLista}; depois de recarregar: ${persiste}; removido: ${removido}`)
    await ctx.close()
  }

  // COE-30 (docs/PROPOSTA-CONTEUDO-CATALOGO.md §4): a vitrine sem promessas que o catálogo
  // não cumpre. Lê os três slides do banner, o resto do início e os metadados.
  {
    const PROMESSAS = /dia das m[ãa]es|mais vendid|promo[çc][ãa]o|\bkits?\b|porta-alian|tempo real|sempre dispon|premium|depoimento/i
    const minimo = c.um("SELECT coalesce(min(p.base_price)::text, '') FROM products p JOIN categories c ON c.id = p.category_id WHERE c.slug = 'canetas' AND p.situacao = 'publicado'")
    for (const [perfil, opcoes] of [["computador", { viewport: { width: 1280, height: 860 } }], ["celular", { ...c.devices["iPhone 13"], defaultBrowserType: undefined }]]) {
      const ctx = await c.contexto(opcoes)
      const p = await c.aba(ctx)
      await p.goto(APP + "/")
      const demonstracao = (await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))) === "1"
      const slides = []
      for (let i = 1; i <= 3; i++) {
        await p.getByRole("button", { name: `Ir para o slide ${i}` }).click()
        await p.waitForTimeout(700)
        slides.push(await p.locator("h2").first().locator("xpath=ancestor::div[contains(@class,'max-w-lg')][1]").innerText())
      }
      const rotulos = slides.map((s) => s.split("\n")[0].trim().toLowerCase())
      const corpo = await p.locator("body").innerText()
      const todo = slides.join("\n") + "\n" + corpo
      const achadas = [...new Set((todo.match(new RegExp(PROMESSAS.source, "gi")) ?? []).map((t) => t.toLowerCase()))]
      confere(B, `${perfil}: COE-30, o banner usa destaques editoriais e o início não tem promessas nem depoimentos`,
        JSON.stringify(rotulos) === JSON.stringify(["feito à mão", "destaque", "coleção"]) && achadas.length === 0
          // Na demonstração, o selo do WhatsApp não convida a uma conversa que não existe (etapa 5, entrega 3).
          && (demonstracao ? /na loja real/i.test(corpo) : /Tire dúvidas antes do pedido/i.test(corpo)) && /Sob encomenda/i.test(corpo) && /Somos um ateliê/.test(corpo),
        `rótulos: ${rotulos.join(", ")}; promessas encontradas: ${achadas.join(", ") || "nenhuma"}`)
      if (perfil === "computador") {
        // O selo do slide 2 só aparece a partir da tela média. Vem do menor preço publicado.
        const segundo = c.semNbsp(slides[1])
        const esperado = minimo ? `A partir de ${c.reais(Number(minimo))}` : null
        confere(B, "COE-30: o selo do banner sai do menor preço publicado das canetas (ou some sem produto)",
          esperado ? segundo.includes(esperado) : !/A partir de/.test(segundo), `esperado: ${esperado ?? "sem selo"}; slide: ${segundo.replace(/\s+/g, " ").slice(0, 160)}`)
        const cabecalho = c.semNbsp(await p.locator("header").innerText())
        await p.getByRole("button", { name: "Coleções" }).click()
        const colecoes = await p.locator("header").getByText("Nossas Coleções").locator("xpath=..").innerText()
        const descricao = await p.locator('meta[name="description"]').getAttribute("content")
        const palavras = (await p.locator('meta[name="keywords"]').getAttribute("content")) ?? ""
        confere(B, "COE-30: cabeçalho sem \"tempo real\", menu de coleções com o texto novo e metadados sem porta-alianças",
          /Acompanhamento\s+do pedido/i.test(cabecalho) && !PROMESSAS.test(cabecalho)
            && /Com as suas cores, glitter e nome/.test(colecoes) && !PROMESSAS.test(colecoes)
            && /^Peças artesanais personalizadas sob encomenda/.test(descricao ?? "") && !/porta-alian|lembranças/i.test(palavras + (descricao ?? "")),
          `cabeçalho ok: ${/Acompanhamento\s+do pedido/i.test(cabecalho)}; coleções: ${colecoes.replace(/\s+/g, " ").slice(0, 120)}; descrição: ${descricao}`)
      }
      await ctx.close()
    }
  }

  // HIG-16: navegador com os dados do site bloqueados (ler localStorage lança).
  {
    const ctx = await c.contexto({ viewport: { width: 1280, height: 860 } })
    await ctx.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("O acesso foi negado", "SecurityError") } })
    })
    const p = await c.aba(ctx)
    const erros = []
    p.on("pageerror", (e) => erros.push(e.message.slice(0, 120)))
    await p.goto(`${APP}/produto/${c.PRODUTO}`)
    await p.getByTitle("Adicionar aos favoritos").first().click()
    const marcou = await p.getByTitle("Remover dos favoritos").first().waitFor({ timeout: 10000 }).then(() => true, () => false)
    confere(B, "HIG-16: com os dados do site bloqueados, favoritar não lança e o coração muda nesta página",
      marcou && erros.length === 0, `marcou: ${marcou}; erros: ${erros.join(" | ") || "nenhum"}`)
    await ctx.close()
  }

  // Início do painel com escolhas guardadas no aparelho: o HTML do servidor sai com
  // as padrão e o navegador passa às guardadas depois da hidratação, sem divergência
  // (antes, o estado inicial lia o armazenamento já na hidratação).
  {
    const { pa, sair } = await c.admin()
    try {
      const avisos = []
      // O React acusa a divergência como erro da página (pageerror) ou no console.
      const divergencia = /hydrat|did not match|#418/i
      pa.on("pageerror", (e) => { if (divergencia.test(e.message)) avisos.push(e.message.slice(0, 140)) })
      pa.on("console", (m) => { if (m.type() === "error" && divergencia.test(m.text())) avisos.push(m.text().slice(0, 140)) })
      await pa.evaluate(() => localStorage.setItem("essencia-arte-admin-home-widgets-v3", JSON.stringify({ links: ["orders"], widgets: ["orders"] })))
      await pa.reload()
      await pa.getByRole("heading", { name: "Últimos pedidos" }).waitFor({ timeout: 15000 })
      await pa.waitForTimeout(500)
      const semVendas = (await pa.getByRole("heading", { name: /Vendas confirmadas/ }).count()) === 0
      const semResumo = (await pa.getByRole("heading", { name: "Últimos 30 dias" }).count()) === 0
      confere(B, "início do painel: as escolhas guardadas valem depois de recarregar, sem aviso de divergência na hidratação",
        semVendas && semResumo && avisos.length === 0, `só os blocos guardados: ${semVendas && semResumo}; avisos: ${avisos.join(" | ") || "nenhum"}`)
      // Mudar uma escolha grava no aparelho (antes, gravava a cada carga).
      await pa.getByRole("button", { name: "Personalizar o início" }).click()
      await pa.getByRole("button", { name: "Resumo de 30 dias" }).click()
      await pa.getByRole("heading", { name: "Últimos 30 dias" }).waitFor({ timeout: 10000 })
      const gravado = await pa.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-admin-home-widgets-v3") ?? "{}"))
      confere(B, "início do painel: ligar um bloco mostra o bloco e grava a escolha",
        JSON.stringify(gravado.widgets) === JSON.stringify(["orders", "reports"]), JSON.stringify(gravado))
    } finally {
      await sair()
    }
  }
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
} finally {
  await c.browser.close()
  process.exit(c.resumo())
}
