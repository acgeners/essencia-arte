#!/usr/bin/env node
// Corridas dos limites contra abuso (item 39b) entre sessões de verdade, no
// banco LOCAL: dois pedidos simultâneos no limite do telefone; a mesma compra
// repetida ao mesmo tempo com o telefone quase no limite; as mesmas linhas ou
// linhas sobrepostas com telefones ou origens diferentes, inclusive com um limite
// já atingido. Nenhuma peça vira dois pedidos, nenhuma recuperação é recusada
// por limite. Cria pedidos de teste e apaga tudo no fim.
//
// Uso: pnpm test:concorrencia

import { randomBytes, randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, esperandoTrava, esperar, hash, resultado, sqlCompra as sqlCompraDe } from "../helpers/compra-sql.mjs"

confereBancoLocal()
const NOME = "Teste corrida limites"
const RODADA = randomBytes(3).toString("hex")
const sqlCompra = (o) => sqlCompraDe({ nome: NOME, ...o })
const origem = (rotulo) => ({ situacao: "ok", hash: hash(`origem-${rotulo}-${RODADA}`) })
const tel = (n) => `4199${RODADA.replace(/[a-f]/g, "7").slice(0, 3)}${String(n).padStart(4, "0")}`
/** Cria (e confirma) um pedido de apoio; devolve o id. */
const pedidoDeApoio = (o) => sql(`SET ROLE service_role; ${sqlCompra({ linhas: [randomUUID()], ...o })}`).split("\n").pop().replace("R:", "")
const comLinha = (linha) => Number(sql(`SELECT count(*) FROM public.order_items WHERE linha_hash = '${hash(`linha:${linha}`)}'`))

const cenarios = []
const cenario = (nome, f) => cenarios.push({ nome, f })

cenario("telefone com 2 aguardando: dois pedidos novos ao mesmo tempo, só um passa (o outro espera a trava e recebe EA005)", async () => {
  const t = tel(1)
  pedidoDeApoio({ telefone: t }); pedidoDeApoio({ telefone: t })
  const a = sessao("lim-A"), b = sessao("lim-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: [randomUUID()], telefone: t })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: [randomUUID()], telefone: t })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("lim-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  const aguardando = sql(`SELECT count(*) FROM public.orders WHERE status = 'pending_payment' AND public.telefone_normalizado(customer_phone) = '${t}'`)
  return { ok: bEsperou && ra.startsWith("R:") && /EA005|Limite/.test(rb) && aguardando === "3", detalhe: `B esperou: ${bEsperou} | A ${ra.slice(0, 14)} | B ${rb.slice(0, 60)} | aguardando ${aguardando}` }
})

cenario("a mesma compra repetida ao mesmo tempo, com o telefone em 2 aguardando: as duas recebem o mesmo pedido (a repetição não esbarra no limite)", async () => {
  const t = tel(2)
  pedidoDeApoio({ telefone: t }); pedidoDeApoio({ telefone: t })
  const linhas = [randomUUID()]
  const a = sessao("lim-A"), b = sessao("lim-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, telefone: t, conteudo: "rep", origem: origem("rep") })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, telefone: t, conteudo: "rep", origem: origem("rep") })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("lim-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  const origens = sql(`SELECT count(*) FROM public.compras_por_origem WHERE origem = '${origem("rep").hash}'`)
  return { ok: bEsperou && ra.startsWith("R:") && ra === rb && comLinha(linhas[0]) === 1 && origens === "1", detalhe: `A ${ra.slice(0, 14)} | B ${rb.slice(0, 14)} | origens gravadas ${origens}` }
})

/**
 * A com linhas em andamento; B com linhas iguais ou sobrepostas e um limite já
 * atingido. B espera A nas travas por linha. A confirma: B recebe o pedido de A
 * (EA001: as peças já estão em pedido), nunca o limite. A desfaz: aí B é compra
 * nova, e o limite vale.
 */
async function sobreposta({ linhasA, linhasB, oA, oB, tA, tB, desfazA, limite }) {
  const a = sessao("lim-A"), b = sessao("lim-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: linhasA, telefone: tA, origem: oA, conteudo: "a" })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: linhasB, telefone: tB, origem: oB, conteudo: "b" })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("lim-B"))
  a.enviar(desfazA ? "ROLLBACK;" : "COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  const esperadoB = desfazA ? limite : /EA001|já estão em outro pedido/
  return { bEsperou, ra, rb, ok: bEsperou && ra.startsWith("R:") && esperadoB.test(rb) }
}

cenario("mesmas linhas, telefones diferentes, o de B já no limite: B espera A e recebe o pedido dela (EA001), não o limite", async () => {
  const tB = tel(3)
  pedidoDeApoio({ telefone: tB }); pedidoDeApoio({ telefone: tB }); pedidoDeApoio({ telefone: tB })
  const linhas = [randomUUID()]
  const r = await sobreposta({ linhasA: linhas, linhasB: linhas, tA: tel(4), tB, desfazA: false, limite: /EA005|Limite de pedidos aguardando/ })
  return { ok: r.ok && comLinha(linhas[0]) === 1, detalhe: `B esperou: ${r.bEsperou} | A ${r.ra.slice(0, 14)} | B ${r.rb.slice(0, 70)} | pedidos com a linha ${comLinha(linhas[0])}` }
})

cenario("mesmas linhas, o telefone de B no limite, e A desfeita: B é compra nova e recebe o limite (EA005)", async () => {
  const tB = tel(7)
  pedidoDeApoio({ telefone: tB }); pedidoDeApoio({ telefone: tB }); pedidoDeApoio({ telefone: tB })
  const linhas = [randomUUID()]
  const r = await sobreposta({ linhasA: linhas, linhasB: linhas, tA: tel(8), tB, desfazA: true, limite: /EA005|Limite de pedidos aguardando/ })
  return { ok: r.ok && comLinha(linhas[0]) === 0, detalhe: `B esperou: ${r.bEsperou} | B ${r.rb.slice(0, 70)} | pedidos com a linha ${comLinha(linhas[0])}` }
})

cenario("mesmas linhas, telefones diferentes, nenhum limite: B espera A e recebe o pedido existente (EA001), sem segundo pedido", async () => {
  const linhas = [randomUUID()]
  const a = sessao("lim-A"), b = sessao("lim-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, telefone: tel(5), conteudo: "a" })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, telefone: tel(6), conteudo: "b" })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("lim-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  return { ok: bEsperou && ra.startsWith("R:") && /EA001|já estão em outro pedido/.test(rb) && comLinha(linhas[0]) === 1, detalhe: `A ${ra.slice(0, 14)} | B ${rb.slice(0, 70)}` }
})

cenario("linhas sobrepostas ({1,2} × {2,3}), a origem de B no limite por hora: B espera A e recebe o pedido dela (EA001); a linha comum num pedido só", async () => {
  const oB = origem("hora")
  for (let i = 0; i < 10; i++) {
    const id = pedidoDeApoio({ origem: oB })
    sql(`UPDATE public.orders SET status = 'cancelled' WHERE id = '${id}'`)
  }
  const [l1, l2, l3] = [randomUUID(), randomUUID(), randomUUID()]
  const r = await sobreposta({ linhasA: [l1, l2], linhasB: [l2, l3], oA: origem("a"), oB, desfazA: false, limite: /EA006|Limite de pedidos para esta origem/ })
  return { ok: r.ok && comLinha(l2) === 1 && comLinha(l3) === 0, detalhe: `B esperou: ${r.bEsperou} | B ${r.rb.slice(0, 70)} | linha comum em ${comLinha(l2)} pedido(s)` }
})

cenario("linhas sobrepostas, a origem de B no limite por hora, e A desfeita: B é compra nova e recebe o limite (EA006)", async () => {
  const oB = origem("hora")
  const [l1, l2, l3] = [randomUUID(), randomUUID(), randomUUID()]
  const r = await sobreposta({ linhasA: [l1, l2], linhasB: [l2, l3], oA: origem("e"), oB, desfazA: true, limite: /EA006|Limite de pedidos para esta origem/ })
  return { ok: r.ok && comLinha(l2) === 0 && comLinha(l3) === 0, detalhe: `B esperou: ${r.bEsperou} | B ${r.rb.slice(0, 70)}` }
})

cenario("linhas sobrepostas, origens diferentes, sem limite: B espera e recebe o pedido de A (EA001); a linha comum num pedido só", async () => {
  const [l1, l2, l3] = [randomUUID(), randomUUID(), randomUUID()]
  const a = sessao("lim-A"), b = sessao("lim-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: [l1, l2], origem: origem("c") })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas: [l2, l3], origem: origem("d") })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("lim-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  return { ok: bEsperou && ra.startsWith("R:") && /EA001|já estão em outro pedido/.test(rb) && comLinha(l2) === 1 && comLinha(l3) === 0, detalhe: `A ${ra.slice(0, 14)} | B ${rb.slice(0, 70)}` }
})

let falhas = 0
try {
  for (const c of cenarios) {
    const r = await c.f()
    if (!r.ok) falhas++
    console.log(`${r.ok ? "ok    " : "FALHOU"} ${c.nome}`)
    console.log(`       ${r.detalhe}`)
  }
} finally {
  apagarPedidos(NOME)
}
console.log(`\n${cenarios.length - falhas} de ${cenarios.length} corridas dos limites com o resultado certo (banco local).`)
process.exit(falhas ? 1 : 0)
