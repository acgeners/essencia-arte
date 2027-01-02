#!/usr/bin/env node
// Sacola e montagem como um cliente (entrega 1 do acabamento; docs/PROPOSTA-ACABAMENTO-UX.md),
// contra o app e o banco LOCAIS, sem gravar nada no banco:
//   A. alterar uma peça (UI-14): a linha certa é trocada no mesmo lugar, com o preço de
//      agora; as outras ficam; a peça de antes do bloco F é convertida;
//   B. cancelar a alteração: a sacola fica igual e a alteração termina;
//   C. a linha some em outra aba durante a alteração: nada é acrescentado sozinho; o
//      cliente escolhe "adicionar como nova" ou "descartar";
//   D. peça numa compra enviada e sem resposta não se altera;
//   E. remover e desfazer;
//   J. concorrência: outra aba começou a comprar a peça e esta aba ainda não recebeu o
//      aviso (evento storage) quando salva a alteração: a alteração é recusada;
//   K. concorrência: a peça removida virou pedido em outra aba: "Desfazer" não a devolve;
//   F. a sacola é uma janela (UI-15) e cada tela começa no topo (UI-13);
//   G. o menu do celular é uma janela;
//   H. a montagem leva ao que falta, não avança com pendência e, ao mudar de passo,
//      volta ao topo e leva o foco ao título (UI-16); no celular, o valor fica à vista;
//   I. o formulário da compra leva ao primeiro erro (UI-17), no modo comum.
// Funciona nos dois modos (comum e demonstração); o pagamento simulado só no de demonstração.
//
// Uso: pnpm db:local; pnpm dev:local (ou MODO_DEMONSTRACAO=1 pnpm dev:local); pnpm test:sacola
import * as c from "../helpers/painel-local.mjs"
import { gravarAntesDoApp } from "../helpers/aparelho.mjs"
const { APP, confere, um } = c
const B = "sacola"

const NOME_EXTRA = um(`SELECT name FROM options WHERE id = '${c.EXTRA}'`)
const CAMPO_CORES = um(`SELECT c->>'id' FROM products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id = '${c.PRODUTO}' AND c->>'legado' = 'cores'`)
const CATEGORIA = um(`SELECT cat.name FROM categories cat JOIN products p ON p.category_id = cat.id WHERE p.id = '${c.PRODUTO}'`)
const abrirSacola = (p) => p.locator('button[title="Minha Sacola"]').first().click()
const gravada = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("essencia-arte-cart") ?? "{}").state?.items ?? [])
const edicaoNaMontagem = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem("essencia-arte-wizard") ?? "{}").state?.edicao ?? null)
const foco = (p) => p.evaluate(() => {
  const a = document.activeElement
  return { tag: a?.tagName.toLowerCase(), texto: (a?.getAttribute("aria-label") || a?.textContent || "").trim().slice(0, 60), naSacola: !!a?.closest('[data-testid="sacola"]'), noMenu: !!a?.closest('[data-testid="menu-celular"]'), campo: a?.closest("[data-campo]")?.getAttribute("data-campo") ?? null }
})
const titulo = (p, nome) => p.getByRole("heading", { name: nome })
const saiuDaAlteracao = (p) => p.waitForURL((u) => !/fromCart/.test(u.href))
/** O foco vai ao campo pendente no quadro seguinte ao clique: espera ele chegar. */
const focoEmCampo = (p) => p.waitForFunction(() => !!document.activeElement?.closest("[data-campo]"), null, { timeout: 5000 }).catch(() => null)

let codigo = 1
try {
  const desk = await c.contexto({ viewport: { width: 1366, height: 900 } })
  const p = await c.aba(desk)
  await p.goto(APP + "/")
  const demonstracao = (await p.evaluate(() => document.documentElement.getAttribute("data-modo-demonstracao"))) === "1"

  // A. Alterar a peça do meio de três (peças de antes do bloco F, como numa sacola antiga).
  const [i1, i2, i3] = [c.item(true), c.item(false), c.item(true)]
  await c.prepararSacola(p, [i1, i2, i3])
  await abrirSacola(p)
  await titulo(p, "Minha Sacola").waitFor()
  await p.getByRole("button", { name: /^Alterar / }).nth(1).click()
  await p.waitForURL(/fromCart=1/)
  const aviso = p.getByTestId("edicao-da-sacola")
  await aviso.waitFor()
  const noResumo = (await p.getByRole("button", { name: "Salvar alterações" }).count()) === 1 &&
    (await p.getByRole("button", { name: "Adicionar à sacola" }).count()) === 0 && (await aviso.getAttribute("data-situacao")) === "ativa"
  await p.getByRole("button", { name: "Voltar", exact: true }).click()
  await p.getByRole("group", { name: "Adicionais", exact: true }).getByRole("button").filter({ hasText: NOME_EXTRA }).first().click()
  await p.getByRole("button", { name: "Continuar" }).click()
  await p.getByRole("button", { name: "Salvar alterações" }).click()
  await titulo(p, "Minha Sacola").waitFor()
  await saiuDaAlteracao(p)
  const depoisA = await gravada(p)
  const meio = depoisA[1]
  confere(B, "A. alterar a peça do meio troca só ela, no mesmo lugar, com id novo e o preço de agora; a de antes do bloco F vira respostas; a alteração termina",
    noResumo && depoisA.length === 3 && depoisA[0].id === i1.id && depoisA[2].id === i3.id && meio.id !== i2.id &&
      Math.abs(meio.totalPrice - (c.PRECO + c.PRECO_EXTRA)) < 0.001 && !!meio.wizardState.respostas && !meio.wizardState.colors &&
      !("edicao" in meio.wizardState) && (await edicaoNaMontagem(p)) === null && !/fromCart/.test(p.url()),
    `${depoisA.length} peças; preço do meio ${meio?.totalPrice} (esperado ${c.PRECO + c.PRECO_EXTRA}); resumo com "Salvar alterações": ${noResumo}`)

  // B. Cancelar: a sacola fica igual.
  await c.prepararSacola(p, [i1, i2])
  await abrirSacola(p)
  await p.getByRole("button", { name: /^Alterar / }).first().click()
  await p.getByTestId("edicao-da-sacola").waitFor()
  await p.getByRole("button", { name: "Cancelar edição" }).click()
  await titulo(p, "Minha Sacola").waitFor()
  await saiuDaAlteracao(p)
  const depoisB = await gravada(p)
  confere(B, "B. cancelar a alteração deixa a sacola igual (mesmas linhas, mesma ordem) e encerra a alteração",
    JSON.stringify(depoisB.map((i) => [i.id, i.totalPrice])) === JSON.stringify([[i1.id, i1.totalPrice], [i2.id, i2.totalPrice]]) &&
      (await edicaoNaMontagem(p)) === null && !/fromCart/.test(p.url()))

  // C. A linha some em outra aba durante a alteração.
  await c.prepararSacola(p, [i1, i2])
  await abrirSacola(p)
  await p.getByRole("button", { name: /^Alterar / }).nth(1).click()
  await p.getByTestId("edicao-da-sacola").waitFor()
  const outra = await c.aba(desk)
  await outra.goto(APP + "/demonstracao")
  await outra.evaluate((linha) => {
    const v = JSON.parse(localStorage.getItem("essencia-arte-cart"))
    v.state.items = v.state.items.filter((i) => i.id !== linha)
    localStorage.setItem("essencia-arte-cart", JSON.stringify(v))
  }, i2.id)
  await p.locator('[data-testid="edicao-da-sacola"][data-situacao="linha_ausente"]').waitFor()
  const nadaAcrescentado = (await gravada(p)).length === 1
  const opcoes = (await p.getByRole("button", { name: "Adicionar como peça nova" }).count()) === 1 &&
    (await p.getByRole("button", { name: "Descartar alterações" }).count()) === 1
  await p.getByRole("button", { name: "Adicionar como peça nova" }).click()
  await titulo(p, "Minha Sacola").waitFor()
  const depoisC = await gravada(p)
  await outra.close()
  confere(B, "C. a linha removida em outra aba: nada é acrescentado sozinho; o cliente escolhe adicionar como nova (ou descartar)",
    nadaAcrescentado && opcoes && depoisC.length === 2 && depoisC[0].id === i1.id && depoisC[1].id !== i2.id,
    `antes da escolha: ${nadaAcrescentado ? "nada acrescentado" : "ACRESCENTADO"}; depois: ${depoisC.length} peças`)

  // D. Peça numa compra enviada e ainda sem resposta (outra aba enviando agora).
  const agora = Date.now()
  await gravarAntesDoApp(p, {
    sacola: { items: [i1, i2], delivery: c.RETIRADA_ENTREGA },
    compras: [{ id: `c:${i1.id}`, linhas: [i1.id], estado: "enviando", criadaEm: agora, ultimoEnvioEm: agora, incertoDesde: null, envio: null,
      resumo: { itens: [{ linha: i1.id, nome: i1.displayName }], entrega: "Retirada" }, pedido: null, consultadoEm: null, aviso: null }],
  })
  await p.goto(APP + "/")
  await abrirSacola(p)
  await p.getByRole("button", { name: /^Alterar / }).first().click()
  const avisoD = await p.locator('[data-testid="sacola"] [role="status"]').filter({ hasText: /aguarde a resposta/i }).first().innerText().catch(() => "")
  const ficou = !/fromCart/.test(p.url()) && (await edicaoNaMontagem(p)) === null
  confere(B, "D. peça numa compra enviada e sem resposta não entra em alteração: a sacola avisa para aguardar", !!avisoD && ficou, avisoD.slice(0, 80))
  await p.keyboard.press("Escape")

  // E. Remover e desfazer.
  await c.prepararSacola(p, [i1, i2, i3])
  await abrirSacola(p)
  await p.getByRole("button", { name: /da sacola$/ }).nth(1).click()
  await p.getByTestId("peca-removida").waitFor()
  const semMeio = (await gravada(p)).map((i) => i.id)
  await p.getByTestId("peca-removida").getByRole("button", { name: "Desfazer" }).click()
  const voltou = (await gravada(p)).map((i) => i.id)
  confere(B, "E. remover tira a peça e \"Desfazer\" a devolve ao mesmo lugar, com o mesmo id",
    JSON.stringify(semMeio) === JSON.stringify([i1.id, i3.id]) && JSON.stringify(voltou) === JSON.stringify([i1.id, i2.id, i3.id]))
  await p.keyboard.press("Escape")
  // Fecha de vez (a trava de rolagem só sai depois da animação de fechamento).
  await p.getByRole("dialog").waitFor({ state: "detached" })
  await p.waitForFunction(() => getComputedStyle(document.body).overflow !== "hidden")

  // J. Concorrência: outra aba registrou a compra da peça (a compra é gravada no aparelho
  // ANTES do envio) e esta aba ainda não recebeu o evento storage quando salva a alteração.
  // A escrita na própria aba não dispara o evento nela: grava e clica na mesma tarefa.
  await c.prepararSacola(p, [i1, i2])
  await abrirSacola(p)
  await p.getByRole("button", { name: /^Alterar / }).nth(1).click()
  await p.getByTestId("edicao-da-sacola").waitFor()
  await p.getByRole("button", { name: "Salvar alterações" }).waitFor()
  await p.evaluate((linha) => {
    const agora = Date.now()
    localStorage.setItem("essencia-arte-compras", JSON.stringify({ versao: 1, compras: [{ id: `c:${linha}`, linhas: [linha], estado: "enviando", criadaEm: agora, ultimoEnvioEm: agora,
      incertoDesde: null, envio: null, resumo: { itens: [{ linha, nome: "Peça" }], entrega: "Retirada" }, pedido: null, consultadoEm: null, aviso: null }] }))
    ;[...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Salvar alterações")?.click()
  }, i2.id)
  await p.waitForTimeout(800)
  const depoisJ = await gravada(p)
  const situacaoJ = await p.getByTestId("edicao-da-sacola").getAttribute("data-situacao").catch(() => null)
  confere(B, "J. concorrência: outra aba já começou a comprar a peça (sem o aviso chegar): salvar a alteração é recusado e a peça original fica",
    depoisJ.length === 2 && depoisJ[1].id === i2.id && situacaoJ === "em_compra",
    `linhas: ${depoisJ.map((i) => (i.id === i1.id ? "i1" : i.id === i2.id ? "i2" : "NOVA")).join(", ")}; situação ${situacaoJ}`)
  await p.evaluate(() => localStorage.removeItem("essencia-arte-compras"))
  if (await p.getByRole("button", { name: "Cancelar edição" }).count()) {
    await p.getByRole("button", { name: "Cancelar edição" }).click()
    await saiuDaAlteracao(p)
  }
  await p.goto(APP + "/")

  // K. Concorrência: a peça removida virou pedido em outra aba (a compra dela já estava em
  // andamento); "Desfazer" não pode devolver à sacola uma peça que já é pedido.
  await c.prepararSacola(p, [i1, i2, i3])
  await abrirSacola(p)
  await p.getByRole("button", { name: /da sacola$/ }).nth(1).click()
  await p.getByTestId("peca-removida").waitFor()
  const outraK = await c.aba(desk)
  await outraK.goto(APP + "/demonstracao")
  await outraK.evaluate((linha) => {
    const agora = Date.now()
    localStorage.setItem("essencia-arte-compras", JSON.stringify({ versao: 1, compras: [{ id: `c:${linha}`, linhas: [linha], estado: "criado", criadaEm: agora, ultimoEnvioEm: agora,
      incertoDesde: null, envio: null, resumo: { itens: [{ linha, nome: "Peça" }], entrega: "Retirada" },
      pedido: { codigo: "EA-TESTE-K", status: "pending_payment", valores: { subtotal: 1200, frete: 0, total: 1200, entrada: 600, saldo: 600 }, linhas: [{ linha, precoCentavos: 1200 }], pecas: 1, pagarAte: null },
      consultadoEm: agora, aviso: null }] }))
  }, i2.id)
  await outraK.close()
  await p.waitForTimeout(500)
  await p.getByTestId("peca-removida").getByRole("button", { name: "Desfazer" }).click()
  await p.waitForTimeout(500)
  const depoisK = (await gravada(p)).map((i) => i.id)
  const avisoK = await p.locator('[data-testid="sacola"] [role="status"]').filter({ hasText: /virou pedido/i }).first().innerText().catch(() => "")
  confere(B, "K. concorrência: a peça removida já virou pedido em outra aba: \"Desfazer\" não a devolve à sacola e avisa",
    JSON.stringify(depoisK) === JSON.stringify([i1.id, i3.id]) && !!avisoK, `linhas ${depoisK.length}; aviso "${avisoK.slice(0, 60)}"`)
  await p.evaluate(() => localStorage.removeItem("essencia-arte-compras"))
  await p.keyboard.press("Escape")
  await p.getByRole("dialog").waitFor({ state: "detached" })
  await p.waitForFunction(() => getComputedStyle(document.body).overflow !== "hidden")

  // F. A sacola é uma janela; cada tela começa no topo (UI-13).
  // A trava de rolagem do Base UI passa a rolagem para o <body> enquanto a janela está
  // aberta (scrollY deixa de valer): a medida é a posição visível do conteúdo.
  const posicao = () => p.evaluate(() => Math.round(document.querySelector("main").getBoundingClientRect().top))
  await p.evaluate(() => scrollTo({ top: 400, behavior: "instant" }))
  await p.waitForFunction(() => scrollY > 0)
  const yAntes = await p.evaluate(() => scrollY)
  const posAntes = await posicao()
  await abrirSacola(p)
  const dialogo = p.getByRole("dialog", { name: "Minha Sacola" })
  await dialogo.waitFor()
  await p.waitForTimeout(400) // a animação de abertura termina
  const atributoModal = await dialogo.getAttribute("aria-modal")
  // O Base UI deixa de fora as regiões de aviso (aria-live) e os ancestrais delas, para os
  // anúncios continuarem: o que conta é o conteúdo da página estar oculto.
  const regioes = await p.evaluate(() => {
    const oculto = (e) => !!e?.closest("[aria-hidden=true]")
    const main = document.querySelector("main")
    const conteudo = [...(main?.querySelectorAll("a[href], button, h2, img") ?? [])]
    return [
      `header:${oculto(document.querySelector("header")) ? "oculto" : "VISÍVEL"}`,
      `footer:${oculto(document.querySelector("footer")) ? "oculto" : "VISÍVEL"}`,
      `conteúdo de main:${conteudo.length && conteudo.every(oculto) ? "oculto" : `VISÍVEL (${conteudo.filter((e) => !oculto(e)).map((e) => e.tagName.toLowerCase() + ":" + (e.textContent || "").trim().slice(0, 20)).slice(0, 3).join(", ")})`}`,
    ]
  })
  const modal = atributoModal === "true" && regioes.every((r) => r.endsWith(":oculto"))
  const focoAoAbrir = await foco(p)
  const tabs = []
  // As "guardas" de foco do Base UI devolvem o foco para dentro num instante seguinte ao Tab.
  for (let k = 0; k < 12; k++) { await p.keyboard.press("Tab"); await p.waitForTimeout(60); tabs.push((await foco(p)).naSacola) }
  const posAberta = await posicao()
  await p.mouse.move(200, 450)
  await p.mouse.wheel(0, 600)
  await p.waitForTimeout(300)
  const posComRoda = await posicao()
  await p.keyboard.press("Escape")
  await dialogo.waitFor({ state: "hidden" })
  await p.waitForTimeout(300)
  const yDepois = await p.evaluate(() => scrollY)
  const focoAoFechar = await foco(p)
  confere(B, "F. sacola como janela: nome e aria-modal (o resto da página escondido do leitor de tela); o foco entra, não sai com Tab e volta ao botão; a página não rola por trás; Esc fecha",
    modal && focoAoAbrir.naSacola && tabs.every(Boolean) && posAberta === posAntes && posComRoda === posAntes && yDepois === yAntes && /Meu pedido/.test(focoAoFechar.texto),
    `aria-modal ${atributoModal}; ${regioes.join(" ")}; foco ao abrir ${JSON.stringify(focoAoAbrir)}; Tab dentro ${tabs.filter(Boolean).length}/12; conteúdo ${posAntes}→${posAberta}→${posComRoda} (roda do mouse); rolagem ${yAntes}→${yDepois} ao fechar; foco ao fechar "${focoAoFechar.texto}"`)

  const cel = await c.contexto({ ...c.devices["iPhone 13"], defaultBrowserType: undefined })
  const m = await c.aba(cel)
  await c.prepararSacola(m, [c.item(true), c.item(false), c.item(true), c.item(false), c.item(true), c.item(false)])
  await abrirSacola(m)
  await titulo(m, "Minha Sacola").waitFor()
  const conteudo = m.getByTestId("conteudo-da-sacola")
  await conteudo.evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
  const rolou = await conteudo.evaluate((e) => e.scrollTop)
  await m.getByRole("button", { name: "Finalizar Pedido" }).click()
  await titulo(m, "Finalizar Pedido").waitFor()
  const topoCheckout = await conteudo.evaluate((e) => e.scrollTop)
  const focoCheckout = await foco(m)
  await conteudo.evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
  let topoPagamento = "não se aplica (modo comum: o pagamento grava o pedido)"
  if (demonstracao) {
    await m.getByRole("button", { name: /Retirar pessoalmente/ }).click()
    await m.getByRole("button", { name: /Confirmar e pagar/ }).click()
    await m.getByTestId("pagamento-simulado").waitFor()
    const y = await conteudo.evaluate((e) => e.scrollTop)
    const visivel = await m.getByText("Pedido simulado!").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })
    topoPagamento = y === 0 && visivel ? "ok" : `FALHOU (scrollTop ${y}, título visível ${visivel})`
  }
  confere(B, "F. UI-13: cada tela da gaveta começa no topo e o foco vai ao título (sacola → finalizar → pagamento simulado)",
    rolou > 0 && topoCheckout === 0 && focoCheckout.texto === "Finalizar Pedido" && (topoPagamento === "ok" || !demonstracao),
    `rolagem antes ${rolou}; finalizar ${topoCheckout}; foco "${focoCheckout.texto}"; pagamento: ${topoPagamento}`)

  // G. Menu do celular.
  await m.goto(APP + "/")
  const botaoMenu = m.getByRole("button", { name: "Abrir menu" })
  await botaoMenu.click()
  const menu = m.getByRole("dialog", { name: "Menu" })
  await menu.waitFor()
  const expandido = await botaoMenu.getAttribute("aria-expanded").catch(() => null)
  const focoMenu = await foco(m)
  await m.keyboard.press("Escape")
  await menu.waitFor({ state: "hidden" })
  const focoDepoisMenu = await foco(m)
  confere(B, "G. menu do celular como janela: o foco entra (no título, sem abrir o teclado), Esc fecha e o foco volta ao botão",
    focoMenu.noMenu && focoMenu.tag === "h2" && focoDepoisMenu.texto === "Abrir menu" && (await menu.count()) === 0,
    `foco ${JSON.stringify(focoMenu)}; depois "${focoDepoisMenu.texto}"; aria-expanded ao abrir ${expandido}`)

  // H. Montagem: pendências e troca de passo.
  await p.goto(`${APP}/pedido/novo`)
  await titulo(p, "O que você deseja personalizar hoje?").waitFor()
  await p.getByRole("button", { name: "Continuar" }).click()
  await p.getByTestId("pendencias-da-peca").waitFor()
  await focoEmCampo(p)
  const focoCategoria = await foco(p)
  const ficouNoPasso0 = await titulo(p, "O que você deseja personalizar hoje?").isVisible()
  await p.getByRole("button").filter({ hasText: CATEGORIA }).first().click()
  await p.evaluate(() => scrollTo({ top: 300, behavior: "instant" }))
  await p.getByRole("button", { name: "Continuar" }).click()
  await titulo(p, "Escolha o modelo").waitFor()
  await p.waitForFunction(() => scrollY === 0)
  const focoModelo = await foco(p)
  confere(B, "H. sem categoria, \"Continuar\" não avança e leva o foco às categorias; ao mudar de passo, a página volta ao topo e o foco vai ao título",
    ficouNoPasso0 && focoCategoria.campo === "categoria" && focoModelo.tag === "h2" && /Escolha o modelo/.test(focoModelo.texto),
    `foco sem categoria ${JSON.stringify(focoCategoria)}; foco no passo 2 ${JSON.stringify(focoModelo)}`)

  await p.goto(`${APP}/pedido/novo?product=${c.PRODUTO}`)
  const cores = p.getByRole("group", { name: "Cores", exact: true })
  await cores.waitFor()
  await p.getByRole("button", { name: "Continuar" }).click()
  await p.getByTestId("problema-campo").first().waitFor()
  await focoEmCampo(p)
  const focoCores = await foco(p)
  const descrito = await cores.getAttribute("aria-describedby")
  const mensagem = descrito ? await p.locator(`[id="${descrito}"]`).innerText() : ""
  const naoAvancou = (await cores.count()) === 1 && (await titulo(p, "Personalização").isVisible())
  confere(B, "H. personalização sem a cor obrigatória: não avança, leva o foco ao campo e mostra o que falta ao lado dele (ligado pelo aria-describedby)",
    naoAvancou && focoCores.campo === CAMPO_CORES && /Cores/.test(mensagem), `foco ${JSON.stringify(focoCores)}; mensagem "${mensagem}"`)

  await m.goto(`${APP}/pedido/novo?product=${c.PRODUTO}`)
  await m.getByRole("group", { name: "Cores", exact: true }).waitFor()
  const barra = await m.evaluate(() => {
    const t = document.querySelector('[data-testid="total-da-barra"]')?.getBoundingClientRect()
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Continuar")?.getBoundingClientRect()
    return { total: !!t && t.bottom <= innerHeight && t.top >= 0, continuar: !!b && b.bottom <= innerHeight && b.top >= 0 }
  })
  confere(B, "H. celular: o valor da peça e o \"Continuar\" ficam à vista desde o topo da personalização", barra.total && barra.continuar, JSON.stringify(barra))

  // I. Formulário da compra (modo comum; na demonstração os dados são os de exemplo, travados).
  if (!demonstracao) {
    await c.prepararSacola(p, [c.item(true)], { type: null, shippingOptionId: null, cep: "", shippingQuote: null, address: null })
    await abrirSacola(p)
    await p.getByRole("button", { name: "Finalizar Pedido" }).click()
    await p.getByRole("button", { name: /Confirmar e pagar/ }).click()
    await p.waitForTimeout(300)
    const focoEntrega = await p.evaluate(() => document.activeElement?.id)
    await p.getByRole("button", { name: "Retirar pessoalmente" }).click()
    await p.getByRole("button", { name: /Confirmar e pagar/ }).click()
    await p.waitForTimeout(300)
    const nome = p.locator("#cart-name")
    const focoNome = await p.evaluate(() => document.activeElement?.id)
    const invalido = await nome.getAttribute("aria-invalid")
    const erro = await p.locator(`[id="${await nome.getAttribute("aria-describedby")}"]`).innerText().catch(() => "")
    const semPedido = um(`SELECT count(*) FROM orders WHERE created_at > now() - interval '2 minutes'`)
    confere(B, "I. confirmar com erro leva o foco ao primeiro campo com problema (entrega, depois o nome), com o erro ligado ao campo; nenhum pedido",
      focoEntrega === "entrega-da-compra" && focoNome === "cart-name" && invalido === "true" && /obrigatório/.test(erro) && semPedido === "0",
      `foco ${focoEntrega} → ${focoNome}; aria-invalid ${invalido}; erro "${erro}"; pedidos novos ${semPedido}`)
  }
  await desk.close()
  await cel.close()
  codigo = c.resumo()
} catch (e) {
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
  c.resumo()
} finally {
  await c.browser.close()
}
process.exit(codigo)
