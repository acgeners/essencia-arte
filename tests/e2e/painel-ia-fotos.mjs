#!/usr/bin/env node
// Edição de fotografias com IA no painel (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4 a
// §5.8), no navegador, contra o app e o banco LOCAIS, com o provedor SIMULADO (o
// `pnpm dev:local` fixa IA_FOTOS=simulado e a chave vazia: nada sai para a OpenAI).
//
// O fluxo inteiro: o botão "IA" na foto, o editor (estilos, fundos, cota), gerar,
// conferir e adicionar ao produto, as instruções adicionais (avisos, troca de estilo,
// limite, a versão com as próprias instruções), descartar e desfazer, fechar com
// confirmação, salvar (o arquivo products/ia-... ligado à geração no registro) e a
// imagem gerada reconhecida ao reabrir. E a segurança: o navegador não lê o registro
// nem chama as funções pela API do banco; a rota recusa sem sessão e de outra origem.
// Cria dados fictícios (uma imagem de teste do repositório) e apaga tudo no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:ia-fotos
import { readFileSync } from "node:fs"
import { randomBytes } from "node:crypto"
import * as c from "../helpers/painel-local.mjs"
const { sql, um, APP, confere } = c
const B = "edição com IA"
const NOME = `TESTE IA ${randomBytes(2).toString("hex")}`
const IMG = readFileSync(new URL("../../public/logo.jpg", import.meta.url))
const hdr = { apikey: c.status.SERVICE_ROLE_KEY, Authorization: `Bearer ${c.status.SERVICE_ROLE_KEY}` }
const BUCKET = "essencia_arte"
const ORIGINAL = `products/teste-ia-${randomBytes(4).toString("hex")}.jpg`
const publica = (caminho) => `${c.status.API_URL}/storage/v1/object/public/${BUCKET}/${caminho}`
const doMes = () => Number(um("SELECT count(*) FROM ia_chamadas WHERE ferramenta = 'fotos' AND estado <> 'sem_cobranca' AND criada_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'"))

// A foto original do produto de teste, no Storage local.
const envio = await fetch(`${c.status.API_URL}/storage/v1/object/${BUCKET}/${ORIGINAL}`, { method: "POST", headers: { ...hdr, "Content-Type": "image/jpeg" }, body: IMG })
if (!envio.ok) { console.error("Não deu para enviar a imagem de teste ao Storage local:", envio.status); process.exit(2) }
const CATEGORIA = um(`INSERT INTO categories (name, slug) VALUES ('${NOME}', 'teste-ia-${randomBytes(3).toString("hex")}') RETURNING id`)
const PRODUTO = um(`INSERT INTO products (category_id, name, base_price, personalizacao, situacao, images) VALUES ('${CATEGORIA}', '${NOME}', 10, public.personalizacao_padrao(), 'rascunho', ARRAY['${publica(ORIGINAL)}']) RETURNING id`)
const chamadasAntes = Number(um("SELECT coalesce(max(id), 0) FROM ia_chamadas"))
const usadasAntes = doMes()

const { pa, sair } = await c.admin({ viewport: { width: 1366, height: 900 } })
const editor = pa.getByTestId("editor-ia")
const cota = () => editor.getByTestId("cota-ia").innerText()
const abrirProduto = async () => {
  await pa.goto(APP + "/admin/produtos?situacao=rascunho")
  await pa.getByRole("button", { name: `Editar ${NOME}` }).click()
  await pa.getByTestId("imagem-do-formulario").first().waitFor()
}
let iaSalva = null
try {
  // 1. O botão "IA" na foto real e o editor.
  await abrirProduto()
  const botoes = await pa.getByTestId("editar-com-ia").count()
  await pa.getByTestId("editar-com-ia").first().click()
  await editor.waitFor()
  await editor.getByTestId("cota-ia").filter({ hasText: "de 40" }).waitFor()
  const aberto = await editor.evaluate((e) => ({
    modos: [...e.querySelectorAll("[data-modo]")].map((b) => b.dataset.modo + (b.hasAttribute("data-checked") ? "*" : "")),
    paletas: [...e.querySelectorAll("[data-paleta]")].map((b) => b.dataset.paleta + (b.hasAttribute("data-checked") ? "*" : "")),
    simulado: !!e.querySelector('[data-testid="selo-simulado"]'),
    instrucoes: e.querySelector('[data-testid="abrir-instrucoes"]')?.getAttribute("aria-expanded"),
    selo: e.querySelector('[data-testid="selo-instrucoes"]')?.textContent,
    imgs: e.querySelectorAll("img").length,
  }))
  confere(B, "a foto real tem o botão IA; o editor abre com os três estilos (estúdio marcado), os quatro fundos (off-white), o selo do simulado e as instruções recolhidas",
    botoes === 1 && aberto.modos.join() === "aprimorar,estudio*,decorativo" && aberto.paletas.join() === "offwhite*,branco,rosa,lavanda" && aberto.simulado && aberto.instrucoes === "false" && aberto.selo === "opcional",
    JSON.stringify(aberto))
  const cota0 = await cota()
  confere(B, "a cota do mês vem do registro (as gerações do mês já usadas)", cota0.includes(`${40 - usadasAntes} de 40`), cota0)

  // 2. Gerar, conferir e adicionar.
  await editor.getByTestId("gerar-versao").click()
  await editor.locator('[data-versao="v1"]').waitFor({ timeout: 30000 })
  await editor.getByTestId("imagem-versao").evaluate((i) => i.decode().catch(() => null))
  const v1 = await editor.evaluate((e) => {
    const i = e.querySelector('[data-testid="imagem-versao"]')
    return { src: i?.getAttribute("src") ?? "", decodificada: (i?.naturalWidth ?? 0) > 0, adicionar: e.querySelector('[data-testid="adicionar-versao"]')?.disabled }
  })
  const linha1 = sql(`SELECT estado || '|' || modelo || '|' || modo || '|' || coalesce(paleta, '-') || '|' || com_instrucoes || '|' || (resultado_sha256 IS NOT NULL) || '|' || coalesce(produto::text, '-') FROM ia_chamadas WHERE id > ${chamadasAntes} ORDER BY id`)
  const cota1 = await cota()
  confere(B, "gerar: a versão aparece ao lado da original e na tira; o registro tem a chamada concluída (simulado, estúdio, off-white, sem instruções, com a impressão digital, ligada ao produto); a cota desce",
    v1.src.startsWith("blob:") && v1.decodificada && v1.adicionar === true && linha1 === `concluida|simulado|estudio|offwhite|false|true|${PRODUTO}` && cota1.includes(`${39 - usadasAntes} de 40`), JSON.stringify([v1, linha1, cota1]))
  await editor.getByTestId("conferi").click()
  await editor.getByTestId("adicionar-versao").click()
  await pa.getByTestId("imagem-do-formulario").nth(1).waitFor()
  const noFormulario = await pa.evaluate(() => ({
    imagens: document.querySelectorAll('[data-testid="imagem-do-formulario"]').length,
    selos: [...document.querySelectorAll('[data-testid="imagem-do-formulario"]')].map((d) => d.querySelector('[data-testid="selo-ia"]')?.textContent?.trim() ?? "-"),
    nota: document.querySelector('[data-testid="nota-versoes-ia"]')?.textContent ?? "",
  }))
  confere(B, "adicionar: a versão entra no formulário logo depois da original, com o selo \"IA · nova\" e o aviso de que ainda não foi salva",
    noFormulario.imagens === 2 && noFormulario.selos.join() === "-,IA · nova" && noFormulario.nota.includes("ainda não foram salvas"), JSON.stringify(noFormulario))

  // 3. As instruções adicionais.
  await editor.getByTestId("abrir-instrucoes").click()
  await editor.getByTestId("campo-instrucoes").fill("Coloque flores secas ao fundo e mude a cor da caneta.")
  const avisos = await editor.locator("[data-aviso]").evaluateAll((l) => l.map((a) => a.dataset.aviso))
  await editor.getByRole("button", { name: "Usar Cenário decorativo" }).click()
  const depoisDaTroca = await editor.evaluate((e) => ({
    modo: e.querySelector("[data-modo][data-checked]")?.dataset.modo,
    avisos: [...e.querySelectorAll("[data-aviso]")].map((a) => a.dataset.aviso),
    texto: e.querySelector('[data-testid="campo-instrucoes"]')?.value,
  }))
  confere(B, "instruções: os avisos mostram o conflito com o estilo (com a troca em um clique) e o pedido de mudar a peça, sem apagar o texto e sem bloquear",
    avisos.join() === "elementos,peca" && depoisDaTroca.modo === "decorativo" && depoisDaTroca.avisos.join() === "peca" && depoisDaTroca.texto.includes("flores secas"), JSON.stringify([avisos, depoisDaTroca]))
  await editor.getByTestId("campo-instrucoes").fill("a".repeat(501))
  const longo = await editor.evaluate((e) => ({ contador: e.querySelector('[data-testid="contador-instrucoes"]')?.textContent, gerar: e.querySelector('[data-testid="gerar-versao"]')?.disabled, nota: e.querySelector('[data-testid="nota-gerar"]')?.textContent }))
  confere(B, "instruções: acima de 500 caracteres, Gerar fica desabilitado, com o motivo", longo.contador === "501/500" && longo.gerar === true && longo.nota.includes("passam de 500"), JSON.stringify(longo))
  const TEXTO = "Tema de Natal, com ramos de pinheiro desfocados ao fundo."
  await editor.getByTestId("campo-instrucoes").fill(`  ${TEXTO}\n `)
  const pronto = await editor.evaluate((e) => ({ selo: e.querySelector('[data-testid="selo-instrucoes"]')?.textContent, nota: e.querySelector('[data-testid="nota-gerar"]')?.textContent, privacidade: e.querySelector('[data-testid="nota-privacidade"]')?.textContent }))
  await editor.getByTestId("gerar-versao").click()
  await editor.locator('[data-versao="v2"]').waitFor({ timeout: 30000 })
  await editor.getByTestId("chip-instrucoes").click()
  const cartao = await editor.getByTestId("texto-instrucoes-versao").innerText()
  const linha2 = um(`SELECT com_instrucoes || '|' || modo || '|' || paleta FROM ia_chamadas WHERE id > ${chamadasAntes} ORDER BY id DESC LIMIT 1`)
  const textoNoBanco = um(`SELECT count(*) FROM ia_chamadas c WHERE row_to_json(c)::text ILIKE '%pinheiro%'`)
  confere(B, "instruções: a versão guarda as próprias (no cartão), o registro marca só que houve instruções, sem o texto em lugar nenhum; a nota de privacidade é a pedida",
    pronto.selo === "em uso" && pronto.nota.includes("Com as instruções adicionais") && cartao === `“${TEXTO}”` && linha2 === "true|decorativo|offwhite" && textoNoBanco === "0" &&
      pronto.privacidade.includes("não guarda estas instruções") && pronto.privacidade.includes("Não escreva dados pessoais"),
    JSON.stringify([pronto, cartao, linha2, textoNoBanco]))

  // 4. Descartar e desfazer; fechar pede confirmação (a versão 2 não foi adicionada).
  await editor.getByRole("button", { name: "Descartar" }).click()
  const depoisDeDescartar = await editor.locator("[data-versao]").count()
  await pa.locator("[data-sonner-toast]", { hasText: "Versão 2 descartada" }).getByRole("button", { name: "Desfazer" }).click()
  await editor.locator('[data-versao="v2"]').waitFor()
  confere(B, "descartar tira a versão da tira; \"Desfazer\" a devolve", depoisDeDescartar === 1 && (await editor.locator("[data-versao]").count()) === 2, String(depoisDeDescartar))
  await pa.keyboard.press("Escape")
  const confirmacao = await c.responderConfirmacao(pa, "Descartar e fechar")
  await editor.waitFor({ state: "hidden" })
  confere(B, "fechar com versão não adicionada pede confirmação (que avisa que a cota não volta)", confirmacao.includes("Descartar a versão não adicionada?") && confirmacao.includes("cota usada não volta"), confirmacao)

  // 5. Salvar: a versão adicionada vai como products/ia-..., ligada à geração.
  await pa.getByRole("button", { name: "Salvar", exact: true }).click()
  await pa.getByTestId("imagem-do-formulario").first().waitFor({ state: "detached", timeout: 30000 })
  const imagens = um(`SELECT array_to_string(images, ' ') FROM products WHERE id = '${PRODUTO}'`).split(" ")
  iaSalva = (imagens[1] ?? "").replace(/^.*\/essencia_arte\//, "")
  const ligada = um(`SELECT string_agg(coalesce(caminho, '-'), ',' ORDER BY id) FROM ia_chamadas WHERE id > ${chamadasAntes}`)
  confere(B, "salvar: a original continua a capa, a versão vem logo depois como products/ia-<uuid>.webp, e o registro liga o arquivo à geração (a descartada fica sem caminho)",
    imagens.length === 2 && imagens[0] === publica(ORIGINAL) && /^products\/ia-[0-9a-f-]{36}\.webp$/.test(iaSalva) && ligada === `${iaSalva},-`, JSON.stringify([imagens, ligada]))

  // 6. Reaberto, a imagem gerada é reconhecida pelo caminho: selo "IA", sem o botão.
  await abrirProduto()
  const reaberto = await pa.evaluate(() => [...document.querySelectorAll('[data-testid="imagem-do-formulario"]')].map((d) => ({ ia: d.querySelector('[data-testid="selo-ia"]')?.textContent?.trim() ?? "-", botao: !!d.querySelector('[data-testid="editar-com-ia"]') })))
  confere(B, "reaberto: a original tem o botão IA; a gerada, o selo \"IA\" e nenhum botão (a edição parte sempre da original)",
    JSON.stringify(reaberto) === JSON.stringify([{ ia: "-", botao: true }, { ia: "IA", botao: false }]), JSON.stringify(reaberto))

  // 7. Celular: o editor ocupa a tela; Gerar fica à vista, sem rolagem lateral.
  await pa.setViewportSize({ width: 390, height: 844 })
  await pa.getByTestId("editar-com-ia").first().click()
  await editor.waitFor()
  await editor.getByTestId("cota-ia").filter({ hasText: "/40" }).waitFor()
  const celular = await pa.evaluate(() => {
    const g = document.querySelector('[data-testid="gerar-versao"]').getBoundingClientRect()
    const e = document.querySelector('[data-testid="editor-ia"]').getBoundingClientRect()
    return { gerar: g.bottom <= innerHeight + 1 && g.top >= 0, tela: Math.round(e.width) === innerWidth, lateral: document.documentElement.scrollWidth <= innerWidth }
  })
  confere(B, "celular: o editor ocupa a tela, Gerar fica à vista e nada rola para o lado", celular.gerar && celular.tela && celular.lateral, JSON.stringify(celular))
  await pa.keyboard.press("Escape")
  await editor.waitFor({ state: "hidden" })
  await pa.setViewportSize({ width: 1366, height: 900 })

  // 8. Segurança.
  const anon = { apikey: c.status.ANON_KEY, Authorization: `Bearer ${c.status.ANON_KEY}` }
  const leitura = await fetch(`${c.status.API_URL}/rest/v1/ia_chamadas?select=*`, { headers: anon })
  const resumo = await fetch(`${c.status.API_URL}/rest/v1/rpc/ia_resumo_do_mes`, { method: "POST", headers: { ...anon, "Content-Type": "application/json" }, body: JSON.stringify({ p_ferramenta: "fotos" }) })
  confere(B, "segurança: o visitante não lê o registro nem chama as funções pela API do banco", !leitura.ok && !resumo.ok, `${leitura.status} ${resumo.status}`)
  const corpo = () => { const f = new FormData(); f.set("modo", "estudio"); f.set("paleta", "offwhite"); f.set("chave", crypto.randomUUID()); f.set("foto", new Blob([IMG], { type: "image/jpeg" }), "x.jpg"); return f }
  const semSessao = await fetch(`${APP}/api/admin/ia/fotos`, { method: "POST", body: corpo(), headers: { origin: APP } })
  const outraOrigem = await pa.context().request.post(`${APP}/api/admin/ia/fotos`, { headers: { origin: "https://outro.site" }, multipart: { modo: "estudio", paleta: "offwhite", chave: crypto.randomUUID() } })
  const cotaComSessao = await pa.context().request.get(`${APP}/api/admin/ia/fotos`)
  const usadas = doMes()
  confere(B, "segurança: a rota recusa sem sessão (401) e de outra origem mesmo com a sessão (403); com a sessão, a cota responde; nenhuma dessas tentativas gerou chamada",
    semSessao.status === 401 && outraOrigem.status() === 403 && cotaComSessao.status() === 200 && usadas === usadasAntes + 2, `${semSessao.status} ${outraOrigem.status()} ${cotaComSessao.status()} ${usadas}`)
} catch (e) {
  confere(B, "o roteiro chegou ao fim sem erro", false, String(e?.message ?? e).slice(0, 400))
} finally {
  await sair()
  sql(`DELETE FROM products WHERE id = '${PRODUTO}'`)
  sql(`DELETE FROM categories WHERE id = '${CATEGORIA}'`)
  sql(`DELETE FROM ia_chamadas WHERE id > ${chamadasAntes}`)
  sql(`DELETE FROM imagens_descartadas WHERE caminho IN ('${ORIGINAL}'${iaSalva ? `, '${iaSalva}'` : ""})`)
  for (const caminho of [ORIGINAL, iaSalva].filter(Boolean)) await fetch(`${c.status.API_URL}/storage/v1/object/${BUCKET}/${caminho}`, { method: "DELETE", headers: hdr })
  await c.browser.close()
}
process.exit(c.resumo())
