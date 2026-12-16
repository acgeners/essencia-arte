#!/usr/bin/env node
// Vitrine (HIG-25): busca pelo nome e favoritos guardados no aparelho, contra o
// app e o banco LOCAIS, no computador e no celular. Não grava nada no banco.
// Funciona nos dois modos (comum e demonstração).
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
      // COE-40 (bug conhecido, pnpm bugs:abertos): % e _ viram curingas. Só observado aqui.
      await p.goto(`${APP}/busca?q=${encodeURIComponent("%")}`)
      console.log(`observação COE-40: buscar "%" ${(await p.getByText("Nenhum produto encontrado").count()) > 0 ? "não encontra nada (corrigido?)" : "devolve produtos (curinga)"}`)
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
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
} finally {
  await c.browser.close()
  process.exit(c.resumo())
}
