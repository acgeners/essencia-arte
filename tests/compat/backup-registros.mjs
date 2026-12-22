#!/usr/bin/env node
// Backup e restauração preservam os registros imutáveis (itens 39c-1, 39c-2a e 39c-2b),
// no Supabase LOCAL: cria pedidos de teste (um deles no formato anterior ao F4b) com lançamentos no livro financeiro
// (recebimento, devolução do PIX, saída, anulação) e com o registro da
// devolução de materiais; faz o backup completo local; restaura num Supabase
// local novo (scripts/backup-restaurar-local.mjs) e confere que o conteúdo dos
// registros (checksums), as contagens e as guardas ativas ficaram iguais à
// origem. As guardas só aceitam acréscimos: a restauração as atravessa porque o
// data.sql roda com session_replication_role = replica.
//
// Uso: pnpm db:local; pnpm test:backup-registros (demora: sobe um 2º Supabase local)

import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { adicionaisXY, apagarPedidos, liberaConfirmacoes, sqlPedidoDeApoio, sqlPedidoLegado } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const NOME = "Teste backup registros"
const ADMIN = "22222222-2222-4222-8222-2222c0c0b4c0"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")
const [X] = adicionaisXY()
const estoqueX = sql(`SELECT quantity FROM public.inventory WHERE option_id = '${X}'`)

const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'backup-registros@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
     ON CONFLICT (id) DO NOTHING`)
sql(sessaoDeTeste(ADMIN))

try {
  // Pedido 1: recebimento por PIX, devolução parcial do PIX, recebimento anulado.
  const p1 = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X])}`).split("\n").pop()
  const rec = (p, v, id) =>
    sql(`${COMO_ADMIN} SELECT public.registrar_recebimento('${p}', ${v}, '${HOJE}', 'pix', ${id ? `'${id}'` : "NULL"}, NULL, '${randomUUID()}', false) ->> 'id';`).split("\n").pop()
  const m1 = rec(p1, 5, `E12345678${HOJE.replace(/-/g, "")}1200xxxxxxxxb01`)
  sql(`${COMO_ADMIN} SELECT public.registrar_saida('${p1}', 'reembolso', 2, '${HOJE}', 'devolucao_pix', NULL, '${m1}', NULL, '${randomUUID()}', false, false);`)
  const m2 = rec(p1, 1.5, null)
  sql(`${COMO_ADMIN} SELECT public.anular_movimento('${m2}', 'lançado em dobro', '${randomUUID()}', false);`)
  // Pedido 2: cancelado pela função da 39c-1 (registro da devolução) e com reembolso.
  const p2 = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [X])}`).split("\n").pop()
  sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${p2}', 'pending_payment', NULL);`)
  rec(p2, 5, null)
  sql(`${COMO_ADMIN} SELECT public.registrar_saida('${p2}', 'reembolso', 5, '${HOJE}', 'pix', NULL, NULL, NULL, '${randomUUID()}', false, false);`)
  // Pedido 3 e 4 (39c-2b): aplicação de valor do 3 (cancelado) para o 4, com consentimento.
  const p3 = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()
  const p4 = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()
  rec(p3, 5, null)
  sql(`${COMO_ADMIN} SELECT public.cancelar_pedido('${p3}', 'pending_payment', NULL);`)
  sql(`${COMO_ADMIN} SELECT public.aplicar_valor('${p3}', '${p4}', 3, jsonb_build_object('meio', 'whatsapp', 'data', '${HOJE}', 'descricao', 'cliente pediu para usar no pedido novo', 'cliente_concordou', true), '${randomUUID()}', true);`)
  // Pedido 5 (39c-2b): pagamento confirmado com o recebimento; entrega com saldo declarado e justificada.
  const p5 = sql(`SET ROLE service_role; ${sqlPedidoDeApoio(NOME, [])}`).split("\n").pop()
  sql(`${COMO_ADMIN} SELECT public.confirmar_pagamento('${p5}', 'pending_payment', jsonb_build_object('valor', 5, 'data', '${HOJE}', 'meio', 'dinheiro'), '${randomUUID()}', false);`)
  sql(`${liberaConfirmacoes(p5)} UPDATE public.orders SET status = 'in_production' WHERE id = '${p5}'; UPDATE public.orders SET status = 'ready' WHERE id = '${p5}'; UPDATE public.orders SET status = 'shipped' WHERE id = '${p5}';`)
  sql(`${COMO_ADMIN} SELECT public.confirmar_entrega('${p5}', 'shipped', NULL, '${randomUUID()}', true, false, 'cliente recebeu e pagará o restante depois');`)
  // Pedido 6 (F4b): no formato antigo (sem instantâneo, adicional em order_item_extras),
  // como os que já existem, pelo código de pedido do F1; o backup e a restauração o levam igual.
  const p6 = sql(sqlPedidoLegado(NOME, [X])).split("\n").pop()
  confere("pedido antigo (formato anterior ao F4b) entra no backup: item sem instantâneo e um adicional em order_item_extras", sql(`SELECT
      (SELECT bool_and(personalizacao IS NULL) FROM public.order_items WHERE order_id = '${p6}')::text || '|' ||
      (SELECT count(*) FROM public.order_item_extras x JOIN public.order_items i ON i.id = x.order_item_id WHERE i.order_id = '${p6}')`) === "true|1")
  const n = sql(`SELECT count(*) FROM public.movimentos_do_pedido m JOIN public.orders o ON o.id = m.order_id WHERE o.customer_name = '${NOME}'`)
  const nc = sql(`SELECT count(*) FROM public.confirmacoes_do_pedido c JOIN public.orders o ON o.id = c.order_id WHERE o.customer_name = '${NOME}'`)
  const dev = sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}' AND devolucao_estoque IS NOT NULL`)
  confere("registros criados: 10 lançamentos (com devolução do PIX, anulação e uma aplicação entre pedidos), 2 confirmações (uma entrega com saldo declarado) e 2 registros de devolução de materiais",
    n === "10" && nc === "2" && dev === "2", `${n} lançamentos, ${nc} confirmações, ${dev} devoluções`)

  const backup = execFileSync("node", ["scripts/backup-completo.mjs", "--local"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  const pasta = backup.match(/(\/\S+\/completo-local-[^\s]+)/)?.[1]
  confere("backup completo local: integridade e cobertura", !!pasta && /Integridade e cobertura conferidas/.test(backup), pasta ?? backup.slice(-200))

  if (pasta) {
    let saida
    try {
      saida = execFileSync("node", ["scripts/backup-restaurar-local.mjs", pasta], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 900000 })
    } catch (e) {
      saida = String(e.stdout ?? "") + String(e.stderr ?? "")
    }
    const linha = (t) => saida.split("\n").find((l) => l.includes(t)) ?? "(ausente)"
    for (const t of ["estrutura: registros_imutaveis igual à origem", "estrutura: gatilhos_ativos igual à origem", "dados: contagens"]) {
      confere(`restauração: ${t}`, linha(t).startsWith("ok"), linha(t))
    }
    const total = saida.match(/(\d+) de (\d+) verificações de recuperação passaram/)
    confere("restauração completa sem falhas", !!total && total[1] === total[2], total?.[0] ?? saida.slice(-300))
  }
} finally {
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueX} WHERE option_id = '${X}'; DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de preservação dos registros no backup passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
