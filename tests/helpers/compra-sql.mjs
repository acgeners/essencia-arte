// SQL das compras de teste (item 38), para os scripts que falam com o banco
// LOCAL em várias sessões (corridas e compatibilidade). O formato do PIX é o
// mesmo do src/lib/pix.ts; o CRC é calculado aqui, à parte.

import { createHash, randomUUID } from "node:crypto"
import { sessao, sql } from "../../scripts/banco-local.mjs"
import { FUNCAO_LEGADA } from "./pedido-legado.mjs"
import { sessaoDeTeste } from "./segundo-fator.mjs"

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

// Onda 3 (20261226000000): só produto publicado é vendido. A condição pela linha em
// JSON vale com e sem a coluna (os testes de reversão tiram a camada).
export const NA_LOJA = "coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado'"
export const produto = () => sql(`SELECT id FROM public.products p WHERE ${NA_LOJA} ORDER BY name LIMIT 1`)

/**
 * O bloco F está aplicado? Desde o F4b (20261225000000), a função de pedido só
 * aceita peças com o instantâneo; antes do F1, só o formato antigo. Os testes de
 * compatibilidade das camadas anteriores tiram o bloco F e voltam ao formato da
 * época; nos demais estados, as compras de teste vão com o instantâneo.
 */
export const blocoF = () => sql("SELECT (to_regprocedure('public.instantaneo_valido(jsonb)') IS NOT NULL)::text") === "true"

/** Literal SQL de um JSON (aspas simples dobradas). */
const jsonSql = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`

/** O argumento final da compra com instantâneo: a versão do catálogo lida na execução. */
export const COM_VERSAO = ", p_catalogo_versao => (SELECT versao FROM public.catalogo_versao)"

const FIXOS = [["primary_color_id", "Cor principal"], ["secondary_color_id", "Cor secundária"], ["glitter_id", "Glitter"],
  ["tassel_color_id", "Cor do tassel"], ["packaging_id", "Embalagem"]]

/**
 * A peça montada como antes (campos fixos, "extras", nome) com o instantâneo
 * equivalente (formato do servidor), como o conversor da suíte do banco
 * (pg_temp.instantaneos): as mesmas opções como escolhas de campos de biblioteca,
 * com o id da opção como id da escolha e o nome dela como rótulo, como o app grava
 * (motor.ts). A mesma opção repetida no mesmo campo continua sendo a mesma escolha
 * repetida, que o banco recusa (COE-25). A mesma reserva (cada opção física
 * escolhida conta uma unidade) e o mesmo preço (o preço base é o do item menos os
 * adicionais).
 */
export function comInstantaneo(item) {
  const extras = item.extras ?? []
  const fixos = FIXOS.filter(([k]) => item[k])
  const ids = [...fixos.map(([k]) => item[k]), ...extras.map((e) => e.id)].map((id) => `'${id}'`).join(", ") || "NULL"
  const p = JSON.parse(sql(`SELECT json_build_object('nome', name, 'versao', (personalizacao->>'versao')::int, 'catalogo', (SELECT versao FROM public.catalogo_versao),
                              'opcoes', (SELECT coalesce(json_object_agg(o.id, o.name), '{}') FROM public.options o WHERE o.id IN (${ids})))
                              FROM public.products WHERE id = '${item.product_id}'`))
  const somaExtras = extras.reduce((t, e) => t + (e.price ?? 0), 0)
  const campos = fixos.map(([k, rotulo]) => ({
    id: randomUUID(), rotulo, tipo: "escolha", preco: 0, escolhas: [{ id: item[k], rotulo: p.opcoes[item[k]] ?? rotulo, opcao: item[k], preco: 0 }],
  }))
  if (extras.length > 0) {
    campos.push({
      id: randomUUID(), rotulo: "Adicionais", tipo: "escolha", preco: somaExtras,
      escolhas: extras.map((e) => ({ id: e.id, rotulo: p.opcoes[e.id] ?? "Adicional", opcao: e.id, preco: e.price ?? 0 })),
    })
  }
  if (item.personalization_name?.trim()) campos.push({ id: randomUUID(), rotulo: "Nome", tipo: "texto", preco: 0, texto: item.personalization_name.trim() })
  return {
    product_id: item.product_id, price: item.price, ...(item.linha_hash ? { linha_hash: item.linha_hash } : {}),
    personalizacao: { v: 1, config_versao: p.versao, catalogo_versao: p.catalogo, produto: { id: item.product_id, nome: p.nome, preco_base: item.price - somaExtras }, campos },
  }
}

/** Item com o instantâneo, a partir do produto, do preço, da linha e dos adicionais. */
export const itemComInstantaneo = ({ produtoId, preco, linhaHash, extras = [] }) =>
  comInstantaneo({ product_id: produtoId, price: preco, linha_hash: linhaHash, extras })

/** Os itens no formato da camada aplicada: com instantâneo (bloco F) ou o antigo. */
function itensDaCamada(itens) {
  if (!blocoF()) return { itens: jsonSql(itens), fim: "" }
  return {
    itens: jsonSql(itens.map(comInstantaneo)),
    fim: COM_VERSAO,
  }
}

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
  const c = itensDaCamada(itens)
  return `SELECT 'R:' || public.create_order_from_cart('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL,
    ${5 * linhas.length}, 0, ${5 * linhas.length}, ${entrada}, ${entrada}, NULL, NULL, ${c.itens},
    '${hash(conteudo)}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}'${origem ? `, '${JSON.stringify(origem)}'::jsonb` : ""}${c.fim});`
}

/**
 * Pedido de apoio pelo checkout novo (uma peça com os adicionais), para testes
 * que só precisam de um pedido: devolve o SQL que seleciona o id.
 */
export function sqlPedidoDeApoio(nome, extras = [], preco = 10, { telefone, origem } = {}) {
  const code = codigo()
  const entrada = preco / 2
  const itens = [{ product_id: produto(), price: preco, linha_hash: hash(`linha:${randomUUID()}`), extras: extras.map((id) => ({ id, price: 0 })) }]
  const c = itensDaCamada(itens)
  return `SELECT public.create_order_from_cart('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL, ${preco}, 0, ${preco}, ${entrada}, ${entrada}, NULL, NULL,
    ${c.itens}, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}'${origem ? `, '${JSON.stringify(origem)}'::jsonb` : ""}${c.fim})`
}

/**
 * Corpo da chamada que o app faz pela API (PostgREST) para criar o pedido, no
 * formato da camada aplicada: o app publicado manda o instantâneo e a versão do
 * catálogo desde o F2b; antes do bloco F, o formato antigo.
 */
export function corpoDaCompra({ nome, produtoId, preco = 10, extras = [], telefone }) {
  const c = codigo()
  const item = { product_id: produtoId, price: preco, linha_hash: hash(`linha:${randomUUID()}`), extras: extras.map((id) => ({ id, price: 0 })) }
  const comInstantaneo = blocoF()
  return {
    p_customer_name: nome, p_customer_phone: telefone ?? telefoneAleatorio(), p_customer_email: null, p_customer_notes: null, p_customer_id: null,
    p_subtotal: preco, p_shipping_cost: 0, p_total: preco, p_deposit: preco / 2, p_balance: preco / 2, p_shipping_id: null, p_shipping_address: null,
    p_items: [comInstantaneo ? itemComInstantaneo({ produtoId, preco, linhaHash: item.linha_hash, extras: item.extras }) : item],
    p_conteudo_hash: hash(randomUUID()), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), preco / 2),
    ...(comInstantaneo ? { p_catalogo_versao: Number(sql("SELECT versao FROM public.catalogo_versao")) } : {}),
  }
}

/**
 * Pedido ANTIGO (formato anterior ao F4b: adicionais em order_item_extras, sem o
 * instantâneo), pelo próprio código de pedido do F1 numa função temporária
 * (tests/helpers/pedido-legado.mjs). Para os testes sobre os pedidos que já
 * existem. Devolve o SQL que seleciona o id; roda como o dono do banco.
 */
export function sqlPedidoLegado(nome, extras = [], preco = 10, { telefone } = {}) {
  const code = codigo()
  const entrada = preco / 2
  const itens = [{ product_id: produto(), price: preco, linha_hash: hash(`linha:${randomUUID()}`), extras: extras.map((id) => ({ id, price: 0 })) }]
  return `RESET ROLE; ${FUNCAO_LEGADA}
    SELECT pg_temp.pedido_legado('${nome}', '${telefone ?? telefoneAleatorio()}', NULL, NULL, NULL, ${preco}, 0, ${preco}, ${entrada}, ${entrada}, NULL, NULL,
    ${jsonSql(itens)}, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), entrada)}', '${code.replace("-", "")}')`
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
  sql(sessaoDeTeste(admin))
  const o = anterior
    ? sql(`SET ROLE service_role; ${sqlCompraAnterior(nome, [[X, Y]])}`).split("\n").pop().replace("R:", "")
    : sql(`SET ROLE service_role; ${sqlPedidoDeApoio(nome, [X, Y])}`).split("\n").pop()
  const antes = { X: estoque(X), Y: estoque(Y) }
  const trava = sessao("ck-trava")
  const cancela = sessao("ck-cancela")
  const cria = sessao("ck-cria")
  trava.enviar(`BEGIN; SELECT 1 FROM public.inventory WHERE option_id = '${X}' FOR UPDATE;`)
  await sleep(300)
  cancela.enviar(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${admin}","role":"authenticated","aal":"aal2","session_id":"${admin}"}', false); SET ROLE authenticated;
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
