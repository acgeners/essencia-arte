#!/usr/bin/env node
// Corridas dos fluxos financeiros (item 39c-2b), entre sessões de verdade. A
// sessão A faz a sua operação e segura a transação; a B tenta a dela e espera a
// trava; A confirma; confere-se o resultado. O que se quer ver: confirmação e
// cancelamento não se atropelam; o mesmo envio não duplica; duas aplicações não
// passam do disponível; aplicações e anulações em direções opostas não travam
// uma à outra (sem 40P01).
//
// SÓ no Supabase local de testes. Cria pedidos de teste e apaga tudo no fim.
// Uso: pnpm test:concorrencia

import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, esperandoTrava, esperar, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const NOME = "Teste corrida fluxos"
const ADMIN = "22222222-2222-4222-8222-2222c0c0392b"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")

const pedido = () => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop() // total 10, entrada 5
const rec = (valor) => `jsonb_build_object('valor', ${valor}, 'data', '${HOJE}'::date, 'meio', 'dinheiro')`
const consent = `jsonb_build_object('meio', 'whatsapp', 'data', '${HOJE}', 'descricao', 'cliente pediu para aplicar no pedido novo', 'cliente_concordou', true)`
const confirmar = (rot, p, valor = null, chave = randomUUID()) =>
  `SELECT '${rot}:' || (public.confirmar_pagamento('${p}', 'pending_payment', ${valor === null ? "NULL" : rec(valor)}, '${chave}', false) ->> 'status');`
const cancelar = (rot, p) => `SELECT '${rot}:' || (public.cancelar_pedido('${p}', 'pending_payment', NULL) ->> 'modo');`
const aplicar = (rot, o, d, valor) =>
  `SELECT '${rot}:' || (public.aplicar_valor('${o}', '${d}', ${valor}, ${consent}, '${randomUUID()}', true) ->> 'repetido');`
const anular = (rot, mov) => `SELECT '${rot}:' || (public.anular_movimento('${mov}', 'aplicado por engano', '${randomUUID()}', true) ->> 'id');`
const lancarRecebimento = (p, valor) =>
  sql(`${COMO_ADMIN} SELECT public.registrar_recebimento('${p}', ${valor}, '${HOJE}', 'dinheiro', NULL, NULL, '${randomUUID()}', true) ->> 'id';`).split("\n").pop()
const status = (p) => sql(`SELECT status FROM public.orders WHERE id = '${p}'`)
const liquido = (p) => sql(`SELECT public.liquido_do_pedido('${p}')`)
const nMov = (p) => sql(`SELECT count(*) FROM public.movimentos_do_pedido WHERE order_id = '${p}'`)

async function corrida(nome, cmdA, cmdB) {
  const a = sessao(`fx-A-${nome}`)
  const b = sessao(`fx-B-${nome}`)
  a.enviar(`\\set VERBOSITY verbose\nBEGIN; ${COMO_ADMIN} ${cmdA}`)
  await esperar(() => /A:|ERROR/.test(a.saida()))
  b.enviar(`\\set VERBOSITY verbose\nBEGIN; ${COMO_ADMIN} ${cmdB} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava(`fx-B-${nome}`))
  a.enviar("COMMIT;")
  a.encerrar()
  b.encerrar()
  await Promise.all([a.fim, b.fim])
  const linha = (s, r) => s.saida().split("\n").find((l) => l.startsWith(`${r}:`) || /ERROR/.test(l)) ?? "(nada)"
  const dica = (s) => s.saida().split("\n").find((l) => l.startsWith("HINT:"))?.replace("HINT:", "").trim() ?? ""
  const travou = /40P01|deadlock/i.test(a.saida() + b.saida())
  return { bEsperou, a: linha(a, "A"), b: linha(b, "B"), dicaB: dica(b), travou }
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'corrida-fluxos@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)
sql(sessaoDeTeste(ADMIN))

const resultados = []
const confere = (nome, ok, detalhe) => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  console.log(`       ${detalhe}`)
}

try {
  // 1. Confirmar pagamento × cancelar
  {
    const p = pedido()
    const r = await corrida("confcanc", confirmar("A", p, 5), cancelar("B", p))
    confere("confirmar pagamento (A, com o recebimento) × cancelar (B, tela em \"aguardando\"): B espera e é recusado (EA007); pago, 1 lançamento",
      r.bEsperou && r.a === "A:payment_confirmed" && /não está mais no status/.test(r.b) && status(p) === "payment_confirmed" && nMov(p) === "1",
      `B esperou: ${r.bEsperou} | A: ${r.a} | B: ${r.b.slice(0, 70)} | ${status(p)} | lançamentos ${nMov(p)}`)
  }

  // 2. O mesmo envio de confirmação em duas abas
  {
    const p = pedido()
    const chave = randomUUID()
    const r = await corrida("mesmachave", confirmar("A", p, 5, chave), confirmar("B", p, 5, chave))
    confere("a mesma confirmação em duas abas (mesma chave): B espera e recebe o mesmo resultado; um recebimento só",
      r.bEsperou && r.a === "A:payment_confirmed" && r.b === "B:payment_confirmed" && nMov(p) === "1",
      `B esperou: ${r.bEsperou} | B: ${r.b} | lançamentos ${nMov(p)}`)
  }

  // 3. Duas aplicações da mesma origem que, juntas, passam do disponível
  {
    const o = pedido()
    lancarRecebimento(o, 5)
    sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${o}', 'pending_payment', NULL);`)
    const d1 = pedido()
    const d2 = pedido()
    const r = await corrida("disponivel", aplicar("A", o, d1, 4), aplicar("B", o, d2, 3))
    confere("duas aplicações da mesma origem (4 e 3 de 5): B espera e é recusado (sobra 1); a origem não fica negativa",
      r.bEsperou && r.a === "A:false" && r.dicaB === "valor_acima_do_disponivel" && liquido(o) === "1.00" && liquido(d2) === "0.00",
      `B esperou: ${r.bEsperou} | B: ${r.b.slice(0, 60)} (${r.dicaB}) | líquido da origem ${liquido(o)}`)
  }

  // 4. Aplicar X→Y (A) × anular, pelo lado de Y, uma aplicação X→Y anterior (B):
  //    as duas travam os mesmos dois pedidos, começando por lados opostos.
  {
    const x = pedido()
    const y = pedido()
    lancarRecebimento(x, 10)
    sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${x}', 'pending_payment', NULL);`)
    sql(`${COMO_ADMIN} ${aplicar("X", x, y, 2)}`)
    const entradaY = sql(`SELECT id FROM public.movimentos_do_pedido WHERE order_id = '${y}' AND tipo = 'aplicacao_entrada'`)
    const r = await corrida("opostas", aplicar("A", x, y, 3), anular("B", entradaY))
    confere("aplicar X→Y (A) × anular pelo lado de Y uma aplicação anterior (B): sem 40P01 (pedidos travados sempre na mesma ordem); as duas passam",
      !r.travou && r.bEsperou && r.a === "A:false" && r.b.startsWith("B:") && liquido(x) === "7.00" && liquido(y) === "3.00",
      `travou: ${r.travou} | B esperou: ${r.bEsperou} | A: ${r.a} | B: ${r.b.slice(0, 45)} | líquidos ${liquido(x)} e ${liquido(y)}`)
  }

  // 5. Anular a mesma aplicação pelos dois lados ao mesmo tempo
  {
    const o = pedido()
    const d = pedido()
    lancarRecebimento(o, 5)
    sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${o}', 'pending_payment', NULL);`)
    sql(`${COMO_ADMIN} ${aplicar("X", o, d, 5)}`)
    const saida = sql(`SELECT id FROM public.movimentos_do_pedido WHERE order_id = '${o}' AND tipo = 'aplicacao_saida'`)
    const entrada = sql(`SELECT id FROM public.movimentos_do_pedido WHERE order_id = '${d}' AND tipo = 'aplicacao_entrada'`)
    const r = await corrida("anulacao", anular("A", saida), anular("B", entrada))
    const anulacoes = sql(`SELECT count(*) FROM public.movimentos_do_pedido WHERE tipo = 'anulacao' AND anula_id IN ('${saida}', '${entrada}')`)
    confere("anular a mesma aplicação pela origem (A) e pelo destino (B) ao mesmo tempo: sem 40P01; B recebe \"já anulado\"; duas anulações (um par)",
      !r.travou && r.bEsperou && r.a.startsWith("A:") && r.dicaB === "ja_anulado" && anulacoes === "2" && liquido(o) === "5.00" && liquido(d) === "0.00",
      `travou: ${r.travou} | B: ${r.b.slice(0, 50)} (${r.dicaB}) | anulações ${anulacoes} | líquidos ${liquido(o)} e ${liquido(d)}`)
  }

  // 6. Devoluções do MESMO PIX original em pedidos diferentes, ao mesmo tempo:
  //    a origem (onde o PIX entrou) e o destino de uma aplicação. Juntas, não
  //    podem passar do valor do PIX.
  {
    const o = pedido()
    const d = pedido()
    const pix = sql(`${COMO_ADMIN} SELECT public.registrar_recebimento('${o}', 5, '${HOJE}', 'pix', NULL, NULL, '${randomUUID()}', true) ->> 'id';`).split("\n").pop()
    lancarRecebimento(o, 5)
    sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${o}', 'pending_payment', NULL);`)
    sql(`${COMO_ADMIN} ${aplicar("X", o, d, 5)}`)
    const devolver = (rot, pedidoId, valor) =>
      `SELECT '${rot}:' || (public.registrar_saida('${pedidoId}', 'reembolso', ${valor}, '${HOJE}', 'devolucao_pix', NULL, '${pix}', NULL, '${randomUUID()}', true, true) ->> 'id');`
    const r = await corrida("devolucoes", devolver("A", o, 4), devolver("B", d, 3))
    const devolvido = sql(`SELECT coalesce(sum(valor), 0) FROM public.movimentos_do_pedido s WHERE s.devolve_id = '${pix}' AND public.movimento_efetivo(s.id)`)
    confere("devolução do mesmo PIX (5) na origem (A, 4) e no destino da aplicação (B, 3) ao mesmo tempo: B espera e é recusado; nunca mais que o PIX",
      r.bEsperou && r.a.startsWith("A:") && r.dicaB === "devolucao_acima_do_original" && devolvido === "4.00",
      `B esperou: ${r.bEsperou} | B: ${r.b.slice(0, 60)} (${r.dicaB}) | devolvido do PIX: ${devolvido}`)

    // 7. Anular o PIX original (A, na origem) × devolvê-lo no destino (B)
    const pix2 = sql(`${COMO_ADMIN} SELECT public.registrar_recebimento('${d}', 1, '${HOJE}', 'pix', NULL, NULL, '${randomUUID()}', true) ->> 'id';`).split("\n").pop()
    void pix2
    const o2 = pedido()
    const d2 = pedido()
    const pixO2 = sql(`${COMO_ADMIN} SELECT public.registrar_recebimento('${o2}', 5, '${HOJE}', 'pix', NULL, NULL, '${randomUUID()}', true) ->> 'id';`).split("\n").pop()
    sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${o2}', 'pending_payment', NULL);`)
    sql(`${COMO_ADMIN} ${aplicar("X", o2, d2, 5)}`)
    const r2 = await corrida("anularpix",
      `SELECT 'A:' || (public.registrar_saida('${d2}', 'reembolso', 2, '${HOJE}', 'devolucao_pix', NULL, '${pixO2}', NULL, '${randomUUID()}', true, true) ->> 'id');`,
      `SELECT 'B:' || (public.anular_movimento('${pixO2}', 'lançado errado', '${randomUUID()}', true) ->> 'id');`)
    const pixEfetivo = sql(`SELECT public.movimento_efetivo('${pixO2}')`)
    confere("devolver o PIX da origem no destino (A) × anular esse PIX na origem (B) ao mesmo tempo: B espera e é recusado (há devolução); nenhuma devolução fica apontando PIX anulado",
      r2.bEsperou && r2.a.startsWith("A:") && r2.dicaB === "anular_devolucoes_antes" && pixEfetivo === "t",
      `B esperou: ${r2.bEsperou} | B: ${r2.b.slice(0, 60)} (${r2.dicaB}) | PIX efetivo: ${pixEfetivo}`)
  }
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id = '${ADMIN}'`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} corridas dos fluxos financeiros com o resultado certo (banco local).`)
process.exit(ok === resultados.length ? 0 : 1)
