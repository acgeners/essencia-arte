// SQL das compras de teste (item 38), para os scripts que falam com o banco
// LOCAL em várias sessões (corridas e compatibilidade). O formato do PIX é o
// mesmo do src/lib/pix.ts; o CRC é calculado aqui, à parte.

import { createHash, randomUUID } from "node:crypto"
import { sessao, sql } from "../../scripts/banco-local.mjs"

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function esperar(cond, ms = 8000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(50)) if (cond()) return true
  return false
}

export const esperandoTrava = (nome) =>
  sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name = '${nome}' AND wait_event_type = 'Lock'`) === "1"

export const hash = (t) => createHash("sha256").update(t).digest("hex")

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
export const codigo = () => "PED-" + Array.from({ length: 8 }, () => ALFABETO[Math.floor(Math.random() * 32)]).join("")

/** BR Code com CRC, no formato do servidor. */
export function brCode(txid, valor) {
  const f = (id, v) => id + String(v.length).padStart(2, "0") + v
  const s = f("00", "01") + f("01", "12") + f("26", f("00", "br.gov.bcb.pix") + f("01", "+5519999999999")) +
    f("52", "0000") + f("53", "986") + f("54", valor.toFixed(2)) + f("58", "BR") + f("59", "Essencia e Arte") +
    f("60", "PAULINIA") + f("62", f("05", txid)) + "6304"
  let crc = 0xffff
  for (const b of Buffer.from(s)) {
    crc ^= b << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return s + crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Telefone aleatório (o limite de 3 pedidos aguardando pagamento por telefone, item 39b, tem testes próprios). */
export const telefoneAleatorio = () => "119" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0")

export const produto = () => sql("SELECT id FROM public.products ORDER BY name LIMIT 1")

/** Dois adicionais físicos com estoque, em ordem de id (X < Y). */
export const adicionaisXY = () =>
  sql(`SELECT o.id FROM public.options o JOIN public.inventory i ON i.option_id = o.id
        WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.id LIMIT 2`).split("\n")

export const estoque = (o) => Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${o}'`))

/** Compra pelo checkout novo: um item por linha, cada um com os adicionais (lista, ou lista por item). */
/** `origem` (item 39b): o p_origem, ex.: { situacao: "ok", hash: "<64 hex>" }; sem ele, a chamada de 17 parâmetros. */
export function sqlCompra({ nome, linhas, extras = [], conteudo = "c1", code = codigo(), telefone, origem }) {
  const p = produto()
  const itens = linhas.map((l, i) => ({
    product_id: p,
    price: 5,
    linha_hash: hash(`linha:${l}`),
    extras: (Array.isArray(extras[0]) ? extras[i] : extras).map((id) => ({ id, price: 0 })),
  }))
  const entrada = (5 * linhas.length) / 2
  return `SELECT 'R:' || public.create_order_from_cart('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL,
    ${5 * linhas.length}, 0, ${5 * linhas.length}, ${entrada}, ${entrada}, NULL, NULL, '${JSON.stringify(itens)}'::jsonb,
    '${hash(conteudo)}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}'${origem ? `, '${JSON.stringify(origem)}'::jsonb` : ""});`
}

/**
 * Pedido de apoio pelo checkout novo (uma peça com os adicionais), para testes
 * que só precisam de um pedido: devolve o SQL que seleciona o id.
 */
export function sqlPedidoDeApoio(nome, extras = [], preco = 10, { telefone, origem } = {}) {
  const code = codigo()
  const entrada = preco / 2
  const itens = [{ product_id: produto(), price: preco, linha_hash: hash(`linha:${randomUUID()}`), extras: extras.map((id) => ({ id, price: 0 })) }]
  return `SELECT public.create_order_from_cart('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL, ${preco}, 0, ${preco}, ${entrada}, ${entrada}, NULL, NULL,
    '${JSON.stringify(itens)}'::jsonb, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}'${origem ? `, '${JSON.stringify(origem)}'::jsonb` : ""})`
}

/** Compra pelo app publicado antes do item 38 (13 parâmetros, sem linhas nem PIX): recusada desde o fechamento (EA004). */
export function sqlCompraAnterior(nome, extrasPorItem, telefone) {
  const p = produto()
  const itens = extrasPorItem.map((ex) => ({ product_id: p, price: 5, extras: ex.map((id) => ({ id, price: 0 })) }))
  return `SELECT 'R:' || public.create_order_from_cart('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL,
    10, 0, 10, 5, 5, NULL, NULL, '${JSON.stringify(itens)}'::jsonb);`
}

/**
 * Atalho de TESTE (item 39c-2b): o gatilho de status só aceita "pago" e
 * "entregue" vindos de confirmar_pagamento e confirmar_entrega. Para só levar um
 * pedido adiante, a sessão sinaliza as duas confirmações para ESTE pedido. O
 * caminho real tem testes próprios (supabase/tests/fluxos.sql e as corridas).
 */
export const liberaConfirmacoes = (id) =>
  `SELECT set_config('essencia.pagamento_confirmado', '${id}', false), set_config('essencia.entrega_confirmada', '${id}', false);`

export const resultado = (s) => s.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"

/**
 * Criar × cancelar em ordens opostas sobre as opções X < Y. O pedido O tem a
 * reserva {X:1, Y:1}. Uma terceira sessão segura X; o cancelamento de O (trava
 * X, depois Y) espera por X; a criação (sqlCriacao, itens na ordem Y, X) começa.
 * Solta-se X. Criação travando na ordem dos itens (antes do item 38): ela pega
 * Y e espera X, enquanto o cancelamento pega X e espera Y: travamento mútuo
 * (40P01). Com as duas na ordem de option_id, a criação espera o cancelamento.
 * `anterior`: o pedido O é criado pela chamada de 13 parâmetros (estado do
 * item 37, em que a chamada nova não existe); senão, pelo checkout novo.
 */
export async function criarECancelar({ nome, admin, X, Y, sqlCriacao, anterior = false }) {
  sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
       VALUES ('${admin}', 'corrida-${admin.slice(-4)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')
       ON CONFLICT (id) DO NOTHING`)
  const o = anterior
    ? sql(`SET ROLE service_role; ${sqlCompraAnterior(nome, [[X, Y]])}`).split("\n").pop().replace("R:", "")
    : sql(`SET ROLE service_role; ${sqlPedidoDeApoio(nome, [X, Y])}`).split("\n").pop()
  const antes = { X: estoque(X), Y: estoque(Y) }
  const trava = sessao("ck-trava")
  const cancela = sessao("ck-cancela")
  const cria = sessao("ck-cria")
  trava.enviar(`BEGIN; SELECT 1 FROM public.inventory WHERE option_id = '${X}' FOR UPDATE;`)
  await sleep(300)
  cancela.enviar(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${admin}","role":"authenticated"}', false); SET ROLE authenticated;
    UPDATE public.orders SET status = 'cancelled' WHERE id = '${o}'; SELECT 'R:cancelou'; COMMIT;`)
  const cancelaEsperou = await esperar(() => esperandoTrava("ck-cancela"))
  cria.enviar(`BEGIN; SET ROLE service_role; ${sqlCriacao} COMMIT;`)
  const criaEsperou = await esperar(() => esperandoTrava("ck-cria"))
  trava.enviar("COMMIT;")
  for (const s of [trava, cancela, cria]) s.encerrar()
  await Promise.all([trava.fim, cancela.fim, cria.fim])
  const travou = /40P01|deadlock/i.test(cancela.saida() + cria.saida())
  return { travou, cancelaEsperou, criaEsperou, rc: resultado(cancela), rr: resultado(cria), antes, depois: { X: estoque(X), Y: estoque(Y) } }
}

/**
 * SQL que apaga os lançamentos do livro financeiro dos pedidos que satisfazem o
 * filtro (sobre public.orders), com as guardas desligadas na sessão. Só para a
 * limpeza de testes no banco local: pedido com lançamento não se apaga.
 */
export const sqlApagaLancamentos = (filtro) =>
  `SET session_replication_role = replica;
   DO $apaga$ BEGIN
     -- As confirmações (39c-2b) e o livro (39c-2a) podem ter sido desfeitos por um teste de compatibilidade.
     IF to_regclass('public.confirmacoes_do_pedido') IS NOT NULL THEN
       EXECUTE $f$DELETE FROM public.confirmacoes_do_pedido WHERE order_id IN (SELECT id FROM public.orders WHERE ${filtro})$f$;
     END IF;
     IF to_regclass('public.movimentos_do_pedido') IS NOT NULL THEN
       EXECUTE $f$DELETE FROM public.movimentos_do_pedido WHERE order_id IN (SELECT id FROM public.orders WHERE ${filtro})$f$;
     END IF;
   END $apaga$;
   SET session_replication_role = origin;`

/**
 * Apaga os pedidos de teste com este nome de cliente (só no banco local). Os
 * lançamentos do livro financeiro (item 39c-2a) só aceitam acréscimos, e pedido
 * com lançamento não se apaga: aqui, e só aqui, eles são apagados antes, com as
 * guardas desligadas na sessão (session_replication_role = replica, como na
 * restauração de um backup).
 */
export function apagarPedidos(nome) {
  sql(`${sqlApagaLancamentos(`customer_name = '${nome}'`)}
       DELETE FROM public.order_item_extras WHERE order_item_id IN
         (SELECT i.id FROM public.order_items i JOIN public.orders o ON o.id = i.order_id WHERE o.customer_name = '${nome}');
       DELETE FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE customer_name = '${nome}');
       DELETE FROM public.orders WHERE customer_name = '${nome}';`)
}
