#!/usr/bin/env node
// Corridas da devolução de materiais no cancelamento (item 39c-1), entre
// sessões de verdade sobre o MESMO pedido. Em cada cenário, a sessão A faz a
// sua mudança e segura a transação aberta; a B tenta a dela e fica esperando a
// trava da linha; A confirma; confere-se o resultado. O que se quer ver: o
// estoque volta uma vez só, e a decisão de uma tela desatualizada não vale.
// No último cenário, o cancelamento com decisão disputa o mesmo material com
// uma compra nova, travando o estoque na ordem oposta à dos itens (sem 40P01).
// No último, uma opção é apagada do catálogo no meio do cancelamento: o
// registro tem de bater com o que a escrita no estoque de fato fez.
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria pedidos de
// teste no banco local e desfaz tudo no fim. Uso: pnpm test:concorrencia

import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import {
  adicionaisXY,
  apagarPedidos,
  esperandoTrava,
  esperar,
  estoque,
  liberaConfirmacoes,
  resultado,
  sleep,
  sqlCompra,
  sqlPedidoDeApoio,
} from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const NOME = "Teste corrida devolução"
const ADMIN = "22222222-2222-4222-8222-2222c0c0de39"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`

const [X, Y] = adicionaisXY()
const inicial = { X: estoque(X), Y: estoque(Y) }

// Comandos de cada lado. Cada um imprime "<rótulo>:<resultado>" ou um ERROR.
const cancelar = (rot, id, de, devolver) =>
  `SELECT '${rot}:' || (public.cancelar_pedido('${id}', '${de}', ${devolver ? `'${JSON.stringify(devolver)}'::jsonb` : "NULL"}) ->> 'modo');`
const updateEsperado = (rot, id, de, para) =>
  `WITH u AS (UPDATE public.orders SET status = '${para}' WHERE id = '${id}' AND status = '${de}' RETURNING 1) SELECT '${rot}:' || count(*) FROM u;`

const DESATUALIZADA = "ERROR:  O pedido não está mais no status mostrado na tela"

const cenarios = [
  {
    nome: "dois cancelamentos simultâneos com decisão (pronto): o 2º é recusado (EA007) e não devolve de novo",
    status: "ready",
    a: (id) => cancelar("A", id, "ready", { [X]: 1, [Y]: 0 }),
    b: (id) => cancelar("B", id, "ready", { [X]: 1, [Y]: 1 }),
    esperado: { status: "cancelled", X: 1, Y: 0, b: DESATUALIZADA, registro: { [X]: 1, [Y]: 0 } },
  },
  {
    nome: "cancelar com decisão × painel publicado cancelando (UPDATE com status esperado): o UPDATE não acontece",
    status: "in_production",
    a: (id) => cancelar("A", id, "in_production", { [X]: 0, [Y]: 1 }),
    b: (id) => updateEsperado("B", id, "in_production", "cancelled"),
    esperado: { status: "cancelled", X: 0, Y: 1, b: "B:0", registro: { [X]: 0, [Y]: 1 } },
  },
  {
    nome: "marcar como enviado × cancelar com decisão: o cancelamento é recusado (EA007), nada volta",
    status: "ready",
    a: (id) => updateEsperado("A", id, "ready", "shipped"),
    b: (id) => cancelar("B", id, "ready", { [X]: 1, [Y]: 1 }),
    esperado: { status: "shipped", X: 0, Y: 0, b: DESATUALIZADA, registro: null },
  },
  {
    nome: "cancelar com decisão × marcar como pronto: a mudança de status não acontece",
    status: "in_production",
    a: (id) => cancelar("A", id, "in_production", { [X]: 1, [Y]: 1 }),
    b: (id) => updateEsperado("B", id, "in_production", "ready"),
    esperado: { status: "cancelled", X: 1, Y: 1, b: "B:0", registro: { [X]: 1, [Y]: 1 } },
  },
]

/** Pedido de teste com {X:1, Y:1} reservados, levado até `status` pelo caminho normal. */
function pedidoEm(status) {
  const id = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X, Y])}`).split("\n").pop()
  const caminho = { in_production: ["payment_confirmed", "in_production"], ready: ["payment_confirmed", "in_production", "ready"] }[status]
  for (const s of caminho) sql(`${liberaConfirmacoes(id)} ${COMO_ADMIN} UPDATE public.orders SET status = '${s}' WHERE id = '${id}';`)
  return id
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'corrida-devolucao@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)
sql(sessaoDeTeste(ADMIN))

let falhas = 0
let total = 0
try {
  for (const c of cenarios) {
    total++
    const id = pedidoEm(c.status)
    const antes = { X: estoque(X), Y: estoque(Y) }

    const a = sessao("dev-A")
    const b = sessao("dev-B")
    a.enviar(`BEGIN; ${COMO_ADMIN} ${c.a(id)}`)
    await esperar(() => /A:/.test(a.saida()))
    b.enviar(`BEGIN; ${COMO_ADMIN} ${c.b(id)} COMMIT;`)
    const bEsperou = await esperar(() => esperandoTrava("dev-B"))
    a.enviar("COMMIT;")
    a.encerrar()
    b.encerrar()
    await Promise.all([a.fim, b.fim])

    const status = sql(`SELECT status FROM public.orders WHERE id = '${id}'`)
    const registro = JSON.parse(sql(`SELECT coalesce(devolucao_estoque -> 'materiais', 'null'::jsonb) FROM public.orders WHERE id = '${id}'`))
    const v = { X: estoque(X) - antes.X, Y: estoque(Y) - antes.Y }
    const saidaA = a.saida().split("\n").find((l) => /^A:|ERROR/.test(l)) ?? "(nada)"
    const saidaB = b.saida().split("\n").find((l) => /^B:|ERROR/.test(l)) ?? "(nada)"
    const ok =
      bEsperou &&
      !saidaA.startsWith("ERROR") &&
      status === c.esperado.status &&
      v.X === c.esperado.X &&
      v.Y === c.esperado.Y &&
      saidaB.startsWith(c.esperado.b) &&
      JSON.stringify(registro) === JSON.stringify(c.esperado.registro)
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} ${c.nome}`)
    console.log(
      `       B esperou a trava: ${bEsperou ? "sim" : "NÃO"} | A: ${saidaA} | B: ${saidaB} | status final: ${status} | estoque: X ${v.X >= 0 ? "+" : ""}${v.X}, Y ${v.Y >= 0 ? "+" : ""}${v.Y} | registro: ${JSON.stringify(registro) === JSON.stringify(c.esperado.registro) ? "certo" : JSON.stringify(registro)}`
    )
  }

  // Cancelar com decisão × compra nova com os mesmos materiais em ordem oposta.
  // Uma terceira sessão segura X; o cancelamento (devolve X e Y, trava X antes
  // de Y) espera X; a compra (itens na ordem Y, X) começa e, travando na ordem
  // de option_id, também espera X. Solta-se X: as duas terminam, sem 40P01.
  {
    total++
    const o = pedidoEm("in_production")
    const antes = { X: estoque(X), Y: estoque(Y) }
    const trava = sessao("dv-trava")
    const cancela = sessao("dv-cancela")
    const cria = sessao("dv-cria")
    trava.enviar(`BEGIN; SELECT 1 FROM public.inventory WHERE option_id = '${X}' FOR UPDATE;`)
    await sleep(300)
    cancela.enviar(`BEGIN; ${COMO_ADMIN} ${cancelar("R", o, "in_production", { [X]: 1, [Y]: 1 })} COMMIT;`)
    const cancelaEsperou = await esperar(() => esperandoTrava("dv-cancela"))
    cria.enviar(`BEGIN; SET ROLE service_role; ${sqlCompra({ nome: NOME, linhas: ["dv1", "dv2"], extras: [[Y], [X]] })} COMMIT;`)
    const criaEsperou = await esperar(() => esperandoTrava("dv-cria"))
    trava.enviar("COMMIT;")
    for (const s of [trava, cancela, cria]) s.encerrar()
    await Promise.all([trava.fim, cancela.fim, cria.fim])
    const travou = /40P01|deadlock/i.test(cancela.saida() + cria.saida())
    const rc = resultado(cancela)
    const rr = resultado(cria)
    const v = { X: estoque(X) - antes.X, Y: estoque(Y) - antes.Y }
    // O cancelamento devolve 1 de cada; a compra nova reserva 1 de cada: saldo 0.
    const ok = !travou && cancelaEsperou && criaEsperou && rc === "R:decisao" && rr.startsWith("R:") && v.X === 0 && v.Y === 0
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} cancelar com decisão × compra nova com os mesmos materiais em ordem oposta: sem travamento mútuo`)
    console.log(
      `       travamento mútuo: ${travou ? "SIM" : "não"} | esperaram a trava: cancelamento ${cancelaEsperou ? "sim" : "NÃO"}, compra ${criaEsperou ? "sim" : "NÃO"} | cancelamento: ${rc} | compra: ${rr.slice(0, 40)} | estoque: X ${v.X}, Y ${v.Y}`
    )
  }

  // Opção apagada do catálogo durante o cancelamento. A sessão D apaga a opção
  // Z (e, junto, a linha de estoque dela) e segura a transação; o cancelamento
  // já viu Z no catálogo e espera a linha de estoque de Z; D confirma. Nada
  // volta para Z (não existe mais), e o registro tem de dizer isso: Z em
  // "não devolvidos", e não "1 voltou".
  {
    total++
    const Z = randomUUID()
    sql(`INSERT INTO public.options (id, name, type, price, is_tangible, is_active) VALUES ('${Z}', 'Teste corrida removido', 'extra', 0, true, true);
         INSERT INTO public.inventory (option_id, quantity) VALUES ('${Z}', 10);`)
    const o = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X, Z])}`).split("\n").pop()
    const antesX = estoque(X)
    const apaga = sessao("dv-apaga")
    const cancela = sessao("dv-cancela-z")
    apaga.enviar(`BEGIN; DELETE FROM public.order_item_extras WHERE extra_option_id = '${Z}'; DELETE FROM public.options WHERE id = '${Z}'; SELECT 'D:ok';`)
    await esperar(() => /D:ok/.test(apaga.saida()))
    cancela.enviar(`BEGIN; ${COMO_ADMIN} ${cancelar("R", o, "pending_payment", null)} COMMIT;`)
    const esperou = await esperar(() => esperandoTrava("dv-cancela-z"))
    apaga.enviar("COMMIT;")
    for (const s of [apaga, cancela]) s.encerrar()
    await Promise.all([apaga.fim, cancela.fim])
    const rc = resultado(cancela)
    const reg = JSON.parse(sql(`SELECT devolucao_estoque FROM public.orders WHERE id = '${o}'`))
    const linhaZ = sql(`SELECT count(*) FROM public.inventory WHERE option_id = '${Z}'`)
    const ok = esperou && rc === "R:integral" && estoque(X) - antesX === 1 && linhaZ === "0" &&
      reg.materiais[X] === 1 && reg.materiais[Z] === 0 && reg.nao_devolvidos[Z] === 1 && !(X in reg.nao_devolvidos)
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} opção apagada do catálogo durante o cancelamento: o registro diz o que de fato voltou`)
    console.log(
      `       cancelamento esperou a linha de estoque: ${esperou ? "sim" : "NÃO"} | ${rc} | X +${estoque(X) - antesX} | linha de Z: ${linhaZ} | materiais ${JSON.stringify(reg.materiais)} | não devolvidos ${JSON.stringify(reg.nao_devolvidos)}`
    )
  }
} finally {
  // Desfaz: pedidos de teste apagados, estoque de volta ao valor inicial, admin fictício removido.
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${inicial.X} WHERE option_id = '${X}';
       UPDATE public.inventory SET quantity = ${inicial.Y} WHERE option_id = '${Y}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

console.log(`\n${total - falhas} de ${total} corridas da devolução com o resultado certo (banco local).`)
process.exit(falhas ? 1 : 0)
