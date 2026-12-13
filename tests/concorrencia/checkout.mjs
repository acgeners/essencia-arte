#!/usr/bin/env node
// Corridas da criação de pedidos (item 38) entre sessões de verdade, no banco
// LOCAL: a mesma compra em duas conexões ao mesmo tempo, várias compras pela
// última unidade, e criar × cancelar com as mesmas opções em ordens opostas (o
// travamento mútuo que ficou do item 37). Cria pedidos de teste e desfaz tudo no fim.
//
// Uso: pnpm test:concorrencia (roda também tests/concorrencia/pedidos.mjs)

import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import {
  adicionaisXY,
  apagarPedidos,
  criarECancelar as corrida,
  esperandoTrava,
  esperar,
  estoque,
  resultado,
  sleep,
  sqlCompra as sqlCompraDe,
  sqlCompraAnterior as sqlCompraAnteriorDe,
} from "../helpers/compra-sql.mjs"

confereBancoLocal()
const NOME = "Teste corrida"
const [X, Y] = adicionaisXY()
const estoqueInicial = Object.fromEntries([X, Y].map((o) => [o, estoque(o)]))
const ADMIN = "22222222-2222-4222-8222-2222c0c0c038"
const sqlCompra = (o) => sqlCompraDe({ nome: NOME, ...o })
const sqlCompraAnterior = (e) => sqlCompraAnteriorDe(NOME, e)
const criarECancelar = (sqlCriacao) => corrida({ nome: NOME, admin: ADMIN, X, Y, sqlCriacao })
const pedidosDoTeste = () => Number(sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}'`))

const cenarios = []
const cenario = (nome, f) => cenarios.push({ nome, f })

cenario("mesma compra em duas conexões ao mesmo tempo: 1 pedido, as duas recebem o mesmo, 1 baixa", async () => {
  const linhas = [randomUUID()]
  const antes = estoque(X)
  const a = sessao("ck-A")
  const b = sessao("ck-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X] })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X] })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("ck-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const ra = resultado(a), rb = resultado(b)
  return {
    ok: bEsperou && ra.startsWith("R:") && ra === rb && estoque(X) === antes - 1,
    detalhe: `B esperou: ${bEsperou ? "sim" : "NÃO"} | A ${ra} | B ${rb} | estoque ${estoque(X) - antes}`,
  }
})

cenario("mesma compra, a primeira desfeita (ex.: falha no meio): a segunda cria o pedido", async () => {
  const linhas = [randomUUID()]
  const antes = estoque(X)
  const a = sessao("ck-A")
  const b = sessao("ck-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X] })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X] })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("ck-B"))
  a.enviar("ROLLBACK;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const rb = resultado(b)
  return { ok: bEsperou && rb.startsWith("R:") && estoque(X) === antes - 1, detalhe: `B ${rb} | estoque ${estoque(X) - antes}` }
})

cenario("mesmas linhas com outro conteúdo ao mesmo tempo: a segunda recebe EA001 (peças já compradas)", async () => {
  const linhas = [randomUUID()]
  const a = sessao("ck-A")
  const b = sessao("ck-B")
  a.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X], conteudo: "c1" })}`)
  await esperar(() => /R:|ERROR/.test(a.saida()))
  b.enviar(`\\set VERBOSITY verbose\nBEGIN; SET ROLE service_role; ${sqlCompra({ linhas, extras: [X], conteudo: "c2" })} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava("ck-B"))
  a.enviar("COMMIT;")
  a.encerrar(); b.encerrar()
  await Promise.all([a.fim, b.fim])
  const rb = resultado(b)
  return { ok: bEsperou && /ERROR:\s+EA001/.test(rb), detalhe: `B ${rb}` }
})

cenario("6 compras simultâneas pela última unidade: exatamente 1 vence, estoque nunca negativo", async () => {
  sql(`UPDATE public.inventory SET quantity = 1 WHERE option_id = '${Y}'`)
  const trava = sessao("ck-trava")
  trava.enviar(`BEGIN; SELECT 1 FROM public.inventory WHERE option_id = '${Y}' FOR UPDATE;`)
  await sleep(300)
  const sessoes = Array.from({ length: 6 }, (_, i) => sessao(`ck-N${i}`))
  for (const s of sessoes) s.enviar(`SET ROLE service_role; ${sqlCompra({ linhas: [randomUUID()], extras: [Y] })}`)
  const todasEsperando = await esperar(() =>
    Number(sql("SELECT count(*) FROM pg_stat_activity WHERE application_name LIKE 'ck-N%' AND wait_event_type = 'Lock'")) === 6)
  trava.enviar("COMMIT;")
  trava.encerrar()
  for (const s of sessoes) s.encerrar()
  await Promise.all([trava.fim, ...sessoes.map((s) => s.fim)])
  const rs = sessoes.map(resultado)
  const venceram = rs.filter((r) => r.startsWith("R:")).length
  const esgotou = rs.filter((r) => /fora de estoque/.test(r)).length
  const q = estoque(Y)
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial[Y]} WHERE option_id = '${Y}'`)
  return { ok: todasEsperando && venceram === 1 && esgotou === 5 && q === 0, detalhe: `venceram ${venceram}, esgotou ${esgotou}, estoque final ${q}` }
})

cenario("criar (app publicado, itens Y,X) × cancelar (X,Y) com as mesmas opções: sem 40P01, os dois terminam", async () => {
  const r = await criarECancelar(sqlCompraAnterior([[Y], [X]]))
  return {
    ok: !r.travou && r.cancelaEsperou && r.criaEsperou && r.rc === "R:cancelou" && r.rr.startsWith("R:") &&
      r.depois.X === r.antes.X && r.depois.Y === r.antes.Y,
    detalhe: `40P01: ${r.travou ? "SIM" : "não"} | cancelar: ${r.rc} | criar: ${r.rr} | estoque X ${r.depois.X - r.antes.X}, Y ${r.depois.Y - r.antes.Y} (o cancelado devolve 1, o novo baixa 1)`,
  }
})

cenario("criar (checkout novo, itens Y,X) × cancelar (X,Y): sem 40P01, os dois terminam", async () => {
  const r = await criarECancelar(sqlCompra({ linhas: [randomUUID(), randomUUID()], extras: [[Y], [X]] }))
  return {
    ok: !r.travou && r.cancelaEsperou && r.criaEsperou && r.rc === "R:cancelou" && r.rr.startsWith("R:"),
    detalhe: `40P01: ${r.travou ? "SIM" : "não"} | cancelar: ${r.rc} | criar: ${r.rr}`,
  }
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
  // Desfaz: pedidos de teste apagados, estoque de volta, admin fictício removido.
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueInicial[X]} WHERE option_id = '${X}';
       UPDATE public.inventory SET quantity = ${estoqueInicial[Y]} WHERE option_id = '${Y}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
console.log(`\n${cenarios.length - falhas} de ${cenarios.length} corridas da criação com o resultado certo (banco local; pedidos de teste: ${pedidosDoTeste()} restantes).`)
process.exit(falhas ? 1 : 0)
