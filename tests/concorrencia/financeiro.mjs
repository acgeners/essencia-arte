#!/usr/bin/env node
// Corridas do livro financeiro (item 39c-2a), entre sessões de verdade. Em cada
// cenário, a sessão A faz o seu lançamento e segura a transação aberta; a B
// tenta o dela e fica esperando a trava (do pedido, ou do identificador da
// transação); A confirma; confere-se o resultado. O que se quer ver: nenhum
// lançamento duplicado, a mesma transação do banco uma vez só entre os não
// anulados, e a confirmação exigida quando o pedido mudou no meio.
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria pedidos de
// teste no banco local e apaga tudo no fim. Uso: pnpm test:concorrencia

import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, esperandoTrava, esperar, sqlPedidoDeApoio } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const NOME = "Teste corrida livro"
const ADMIN = "22222222-2222-4222-8222-2222c0c0392a"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")
const e2e = (n) => `E12345678${HOJE.replace(/-/g, "")}1200${String(n).padStart(11, "x")}`

const pedido = () => sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()
const q = (v) => (v === null ? "NULL" : `'${v}'`)
// Cada comando imprime "<rótulo>:<id do lançamento>|<repetido>" ou um ERROR (com o HINT, em VERBOSITY verbose).
const recebimento = (rot, p, valor, { id = null, chave = randomUUID() } = {}) =>
  `SELECT '${rot}:' || (r ->> 'id') || '|' || (r ->> 'repetido') FROM (SELECT public.registrar_recebimento('${p}', ${valor}, '${HOJE}', 'pix', ${q(id)}, NULL, '${chave}', false) r) x;`
const saida = (rot, p, valor) =>
  `SELECT '${rot}:' || (r ->> 'id') || '|' || (r ->> 'repetido') FROM (SELECT public.registrar_saida('${p}', 'reembolso', ${valor}, '${HOJE}', 'pix', NULL, NULL, NULL, '${randomUUID()}', false, false) r) x;`
const anulacao = (rot, mov) =>
  `SELECT '${rot}:' || (r ->> 'id') || '|' || (r ->> 'repetido') FROM (SELECT public.anular_movimento('${mov}', 'lançado no pedido errado', '${randomUUID()}', false) r) x;`
const cancelar = (rot, p) => `SELECT '${rot}:' || (public.cancelar_pedido('${p}', 'pending_payment', NULL) ->> 'modo') || '|-';`

const efetivos = (p) =>
  sql(`SELECT count(*) FROM public.movimentos_do_pedido m WHERE m.order_id = '${p}' AND m.tipo <> 'anulacao'
        AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)`)
const lancar = (cmd) => sql(`${COMO_ADMIN} ${cmd}`).split("\n").find((l) => /^[A-Z]:/.test(l))?.split(":")[1].split("|")[0]
const situacao = (p) => sql(`${COMO_ADMIN} SELECT situacao || '|' || liquido FROM public.situacao_financeira WHERE order_id = '${p}'`).split("\n").pop()

async function corrida(nomeA, cmdA, cmdB) {
  const a = sessao(`lv-A-${nomeA}`)
  const b = sessao(`lv-B-${nomeA}`)
  a.enviar(`\\set VERBOSITY verbose\nBEGIN; ${COMO_ADMIN} ${cmdA}`)
  await esperar(() => /A:|ERROR/.test(a.saida()))
  b.enviar(`\\set VERBOSITY verbose\nBEGIN; ${COMO_ADMIN} ${cmdB} COMMIT;`)
  const bEsperou = await esperar(() => esperandoTrava(`lv-B-${nomeA}`))
  a.enviar("COMMIT;")
  a.encerrar()
  b.encerrar()
  await Promise.all([a.fim, b.fim])
  const linha = (s, r) => s.saida().split("\n").find((l) => l.startsWith(`${r}:`) || /ERROR|HINT/.test(l)) ?? "(nada)"
  const dica = b.saida().split("\n").find((l) => l.startsWith("HINT:"))?.replace("HINT:", "").trim() ?? ""
  return { bEsperou, a: linha(a, "A"), b: linha(b, "B"), dica }
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'corrida-livro@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)
sql(sessaoDeTeste(ADMIN))

const resultados = []
const confere = (nome, ok, detalhe) => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  console.log(`       ${detalhe}`)
}

try {
  // 1. O mesmo envio (mesma chave) em duas abas: um lançamento só.
  {
    const p = pedido()
    const chave = randomUUID()
    const r = await corrida("chave", recebimento("A", p, 3, { chave }), recebimento("B", p, 3, { chave }))
    const idA = r.a.split(":")[1]?.split("|")[0]
    confere("o mesmo envio em duas abas (mesma chave): B espera e recebe o lançamento de A; um lançamento só",
      r.bEsperou && r.b === `B:${idA}|true` && efetivos(p) === "1",
      `B esperou: ${r.bEsperou} | A: ${r.a} | B: ${r.b} | lançamentos: ${efetivos(p)}`)
  }

  // 2. A mesma transação do banco em dois pedidos ao mesmo tempo: uma vez só.
  {
    const p = pedido()
    const q2 = pedido()
    const r = await corrida("transacao", recebimento("A", p, 3, { id: e2e(1) }), recebimento("B", q2, 3, { id: e2e(1) }))
    confere("a mesma transação em dois pedidos ao mesmo tempo: B espera a trava do identificador e é recusado",
      r.bEsperou && r.a.startsWith("A:") && /ERROR/.test(r.b) && r.dica === "transacao_ja_registrada" && efetivos(q2) === "0",
      `B esperou: ${r.bEsperou} | B: ${r.b.slice(0, 80)} | dica: ${r.dica}`)
  }

  // 3. Anular × registrar de novo a mesma transação no pedido certo: depois da anulação, passa.
  {
    const p = pedido()
    const q2 = pedido()
    const mov = lancar(recebimento("X", p, 4, { id: e2e(2) }))
    const r = await corrida("anulacao", anulacao("A", mov), recebimento("B", q2, 4, { id: e2e(2) }))
    confere("anular (A) × registrar a mesma transação em outro pedido (B): B espera a anulação e passa; uma vez só entre os não anulados",
      r.bEsperou && r.a.startsWith("A:") && r.b.startsWith("B:") && efetivos(p) === "0" && efetivos(q2) === "1",
      `B esperou: ${r.bEsperou} | A: ${r.a.slice(0, 50)} | B: ${r.b.slice(0, 50)} | efetivos: ${efetivos(p)} e ${efetivos(q2)}`)
  }

  // 4. Dois reembolsos que, juntos, passam do recebido: o segundo pede confirmação.
  {
    const p = pedido()
    lancar(recebimento("X", p, 5, { id: e2e(3) }))
    const r = await corrida("saidas", saida("A", p, 4), saida("B", p, 3))
    confere("dois reembolsos ao mesmo tempo (4 e 3 de 5 recebidos): B espera e é recusado sem confirmação (sobrou 1)",
      r.bEsperou && r.a.startsWith("A:") && r.dica === "saida_maior_que_liquido" && situacao(p) === "entrada_parcial|1.00",
      `B esperou: ${r.bEsperou} | B: ${r.b.slice(0, 60)} | dica: ${r.dica} | situação: ${situacao(p)}`)
  }

  // 5. Cancelar × registrar recebimento no mesmo pedido: serializados, sem travamento mútuo.
  {
    const p = pedido()
    const r = await corrida("cancelar", cancelar("A", p), recebimento("B", p, 5, { id: e2e(4) }))
    confere("cancelar (A) × registrar recebimento (B) no mesmo pedido: B espera; o pedido cancelado fica \"a devolver\" pelo integral",
      r.bEsperou && r.a.startsWith("A:") && r.b.startsWith("B:") && situacao(p) === "a_devolver|5.00",
      `B esperou: ${r.bEsperou} | A: ${r.a} | B: ${r.b.slice(0, 50)} | situação: ${situacao(p)}`)
  }
} finally {
  apagarPedidos(NOME)
  sql(`DELETE FROM auth.users WHERE id = '${ADMIN}'`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} corridas do livro financeiro com o resultado certo (banco local).`)
process.exit(ok === resultados.length ? 0 : 1)
