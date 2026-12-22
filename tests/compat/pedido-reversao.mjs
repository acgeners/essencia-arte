#!/usr/bin/env node
// Compatibilidade e reversão do F4b (20261225000000; docs/PROPOSTA-PERSONALIZACAO.md
// §18.10), no Supabase LOCAL, com a API de verdade (PostgREST) onde o app a usa:
//   0. a ordem das reversões e o piso: com as quatro camadas aplicadas, o piso é o F3
//      (acima do F2b, que o F4b exige do app); as reversões do F4a, do F3 e do F1 são
//      recusadas (cada uma pela camada de cima) e nada muda;
//   1. com o F4b: a função é a do arquivo (md5), com 19 parâmetros, só da service
//      role; a chamada do app pela API (instantâneo e versão do catálogo) grava; o
//      formato antigo, sozinho ou com uma peça com instantâneo, é recusado
//      (formato_antigo) sem gravar nada nem tocar no estoque; a chamada de 13
//      parâmetros continua EA004; sem a versão do catálogo, recusada; o mesmo
//      adicional duas vezes no mesmo item (a mesma escolha repetida) é recusado (COE-25);
//   2. pedidos antigos (criados pela função do F1 de verdade, com o F4b tirado):
//      o código antigo dos testes (pg_temp.pedido_legado) grava exatamente o mesmo;
//      com o F4b de volta, o pedido antigo continua no acompanhamento e no painel
//      (itens e adicionais), cancela com o estoque de volta, e a repetição da
//      compra pelo app de agora devolve o pedido antigo sem tocar no estoque;
//   3. revertida: a função do F1 volta idêntica (md5 e permissões), fora do
//      histórico, e o formato antigo grava de novo; o piso continua o F3 (do F4a);
//   4. reaplicada: a estrutura do passo 1.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/pedido-reversao.mjs
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, recolocarCamada, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import {
  adicionaisXY, apagarPedidos, brCode, codigo, corpoDaCompra, estoque, hash, itemComInstantaneo, produto, sqlCompraAnterior, sqlPedidoLegado, telefoneAleatorio,
} from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
const [F1, F3, F4A, F4B, O3, O4] = CAMADAS
if (!naHistoria(F4B.versao)) throw new Error("O F4b não está aplicado: rode pnpm db:reset.")

const NOME = "Teste compat F4b"
const ADMIN = randomUUID()
const ACL = "{postgres=X/postgres,service_role=X/postgres}"
const corpo = (texto) => {
  const i = texto.indexOf("AS $function$", texto.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
  return texto.slice(i, texto.indexOf("$function$;", i))
}
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const funcao = () => sql(`SELECT md5(prosrc) || '|' || pronargs || '|' || proacl::text FROM pg_proc
                           WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace`)
const pedidos = () => Number(sql(`SELECT count(*) FROM public.orders WHERE customer_name = '${NOME}'`))
const piso = () => sql("SELECT (public.piso_de_reversao()->>'piso') || '|' || (public.piso_de_reversao()->>'piso_pela_estrutura')")
/** O que as reversões mexeriam: o histórico do bloco F e as funções e colunas de cada camada. */
const estrutura = () => sql(`SELECT json_build_object(
    'historico', (SELECT json_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations WHERE version >= '20261222000000'),
    'funcoes', (SELECT json_object_agg(proname, md5(prosrc) ORDER BY proname) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                 AND proname IN ('create_order_from_cart', 'salvar_produto', 'alterar_vinculos_da_opcao', 'vincular_opcao', 'piso_de_reversao', 'products_personalizacao_guarda')),
    'option_ids', (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'option_ids'),
    'personalizacao', (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'personalizacao'))::text`)
/** Tenta uma reversão que deve ser recusada; devolve a primeira linha do erro, ou "(aceita)". */
function recusaDe(camada) {
  try {
    retirarCamada(camada)
    return "(aceita)"
  } catch (e) {
    return String(e.message).match(/ERROR:\s+(.*)/)?.[1]?.slice(0, 120) ?? String(e.message).slice(0, 120)
  }
}

async function api(caminho, corpoDaChamada) {
  const r = await fetch(`${status.API_URL}/rest/v1/${caminho}`, {
    method: "POST",
    headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(corpoDaChamada),
  })
  return { status: r.status, corpo: await r.json().catch(() => null) }
}

const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}
const tenta = (q) => {
  try {
    return sql(q).split("\n").pop()
  } catch (e) {
    const t = String(e.stderr ?? e)
    return `erro ${t.match(/ERROR:\s+(.{0,60})/)?.[1] ?? ""} ${t.match(/HINT:\s+(\S+)/)?.[1] ?? ""}`.trim()
  }
}

const [X, Y] = adicionaisXY()
const COR = sql("SELECT id FROM public.options WHERE type = 'color' AND is_active ORDER BY name LIMIT 1")
const PROD = produto()
const estoqueAntes = { X: estoque(X), Y: estoque(Y) }

/** Itens no formato antigo: uma cor fixa, o nome e os adicionais (como o app anterior ao F2b). */
const itensAntigos = (linha, extras) => [{
  product_id: PROD, price: 10, linha_hash: hash(`linha:${linha}`), primary_color_id: COR, personalization_name: "Nome de teste",
  extras: extras.map((id) => ({ id, price: 0 })),
}]
/** Chamada completa (conteúdo, linha, PIX e versão) no formato antigo, pela função pública ou pela temporária. */
function sqlAntiga(funcaoSql, { linha = randomUUID(), conteudo = randomUUID(), extras = [X], itens } = {}) {
  const c = codigo()
  const lista = JSON.stringify(itens ?? itensAntigos(linha, extras)).replace(/'/g, "''")
  return `SELECT ${funcaoSql}('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, '${lista}'::jsonb,
    '${hash(conteudo)}', '${c}', '${brCode(c.replace("-", ""), 5)}', '${c.replace("-", "")}'${funcaoSql.startsWith("public") ? ", p_catalogo_versao => (SELECT versao FROM public.catalogo_versao)" : ""})`
}
/** O que um pedido gravou, sem ids, códigos nem horários. */
const gravado = (id) => sql(`SELECT json_build_object(
    'pedido', (SELECT json_build_object('status', status, 'subtotal', subtotal, 'total', total, 'entrada', deposit, 'saldo', balance, 'reserva', estoque_reservado)
                 FROM public.orders WHERE id = '${id}'),
    'itens', (SELECT json_agg(json_build_object('produto', product_id, 'nome', personalization_name, 'cor', primary_color_id, 'cor2', secondary_color_id,
                 'glitter', glitter_id, 'tassel', tassel_color_id, 'embalagem', packaging_id, 'envio', shipping_id, 'preco', price,
                 'sem_instantaneo', personalizacao IS NULL,
                 'adicionais', (SELECT json_agg(json_build_object('opcao', x.extra_option_id, 'preco', x.price) ORDER BY x.extra_option_id)
                                  FROM public.order_item_extras x WHERE x.order_item_id = i.id)) ORDER BY i.created_at)
                FROM public.order_items i WHERE i.order_id = '${id}'))::text`)
const comoAdmin = (q) => sql(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated; ${q}`).split("\n").pop()

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'compat-f4b-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')`)
sql(sessaoDeTeste(ADMIN))
// A onda 3 (20261226000000) vem por cima do F4b: sai antes e volta no fim
// (tests/compat/situacao-reversao.mjs confere a recusa com ela aplicada).
// A onda 4 (por cima da 3) sai antes.
retirarCamada(O4)
retirarCamada(O3)
try {
  // 0. Ordem das reversões e piso. ----------------------------------------------
  const antes = estrutura()
  const pisoComTudo = piso()
  const recusas = { F4A: recusaDe(F4A), F3: recusaDe(F3), F1: recusaDe(F1) }
  confere("ordem das reversões: com as quatro camadas, o piso é o F3 (pela estrutura); as reversões do F4a, do F3 e do F1 são recusadas pela camada de cima, e nada muda",
    pisoComTudo === "F3|F3" && /F4b/.test(recusas.F4A) && /F4a/.test(recusas.F3) && /F3/.test(recusas.F1) && estrutura() === antes,
    `piso ${pisoComTudo} | F4a: ${recusas.F4A} | F3: ${recusas.F3} | F1: ${recusas.F1}`)

  // 1. Com o F4b. ---------------------------------------------------------------
  const comF4b = funcao()
  confere("com o F4b: a função é a do arquivo (md5), 19 parâmetros, só da service role",
    comF4b === `${md5(corpo(F4B.migration))}|19|${ACL}`, comF4b)

  const xAntes = estoque(X)
  const app = await api("rpc/create_order_from_cart", corpoDaCompra({ nome: NOME, produtoId: PROD, extras: [X] }))
  const doApp = typeof app.corpo === "string" ? sql(`SELECT (personalizacao IS NOT NULL)::text || '|' || (SELECT count(*) FROM public.order_item_extras WHERE order_item_id = i.id)
                                                       FROM public.order_items i WHERE order_id = '${app.corpo}'`) : "-"
  confere("com o F4b: a chamada do app pela API (instantâneo e versão do catálogo) grava, com o instantâneo e sem order_item_extras; o adicional baixa 1",
    app.status === 200 && doApp === "true|0" && estoque(X) === xAntes - 1, `${app.status} | ${doApp} | estoque ${xAntes} → ${estoque(X)}`)

  const n0 = pedidos()
  const x0 = estoque(X)
  const versao = Number(sql("SELECT versao FROM public.catalogo_versao"))
  const base = corpoDaCompra({ nome: NOME, produtoId: PROD, extras: [X] })
  const antigaApi = await api("rpc/create_order_from_cart", { ...base, p_items: itensAntigos(randomUUID(), [X]), p_catalogo_versao: versao })
  const mistaApi = await api("rpc/create_order_from_cart", {
    ...base, p_items: [...base.p_items, ...itensAntigos(randomUUID(), [X])], p_catalogo_versao: versao,
  })
  confere("com o F4b: o formato antigo pela API, sozinho ou com uma peça com instantâneo, é recusado (formato_antigo); nada gravado, estoque intacto",
    antigaApi.status === 400 && antigaApi.corpo?.hint === "formato_antigo" && mistaApi.status === 400 && mistaApi.corpo?.hint === "formato_antigo" &&
      pedidos() === n0 && estoque(X) === x0,
    `${antigaApi.status} ${antigaApi.corpo?.hint} | ${mistaApi.status} ${mistaApi.corpo?.hint} | pedidos +${pedidos() - n0} | estoque ${x0} → ${estoque(X)}`)

  // COE-25 pela API, no formato de agora: o mesmo adicional duas vezes no mesmo item é a
  // mesma escolha repetida no campo (o id da escolha de biblioteca é o da opção).
  const repetida = await api("rpc/create_order_from_cart", corpoDaCompra({ nome: NOME, produtoId: PROD, extras: [X, X] }))
  confere("com o F4b: o mesmo adicional duas vezes no mesmo item (a mesma escolha repetida, com o instantâneo) é recusado pela API (personalizacao_invalida); nada gravado, estoque intacto",
    repetida.status === 400 && repetida.corpo?.hint === "personalizacao_invalida" && pedidos() === n0 && estoque(X) === x0,
    `${repetida.status} ${repetida.corpo?.hint} | pedidos +${pedidos() - n0} | estoque ${x0} → ${estoque(X)}`)

  const treze = tenta(`SET ROLE service_role; ${sqlCompraAnterior(NOME, [[X]]).replace(/;\s*$/, "")}`)
  const semVersao = tenta(`SET ROLE service_role; SELECT public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
    '${JSON.stringify([itemComInstantaneo({ produtoId: PROD, preco: 10, linhaHash: hash(`linha:${randomUUID()}`) })]).replace(/'/g, "''")}'::jsonb,
    '${hash(randomUUID())}', 'PED-SEMVERS2', '${brCode("PEDSEMVERS2", 5)}', 'PEDSEMVERS2')`)
  confere("com o F4b: a chamada de 13 parâmetros continua EA004; sem a versão do catálogo, recusada (sem_versao_catalogo); nada gravado",
    /caminho_anterior_fechado/.test(treze) && /sem_versao_catalogo/.test(semVersao) && pedidos() === n0, `${treze} | ${semVersao}`)

  // 2. Pedidos antigos. -----------------------------------------------------------
  retirarCamada(F4B)
  const linhaAntiga = randomUUID()
  const conteudoAntigo = randomUUID()
  const real = tenta(`SET ROLE service_role; ${sqlAntiga("public.create_order_from_cart", { extras: [X, Y] })}`)
  const doTeste = tenta(`SET ROLE service_role; ${sqlPedidoLegado(NOME, [X, Y])}`)
  // O auxiliar monta o item sem cor fixa nem nome: a comparação usa a mesma entrada na função de verdade.
  const real2 = tenta(`SET ROLE service_role; ${sqlAntiga("public.create_order_from_cart", { itens: [{ product_id: PROD, price: 10, linha_hash: hash(`linha:${randomUUID()}`), extras: [{ id: X, price: 0 }, { id: Y, price: 0 }] }] })}`)
  const repetivel = tenta(`SET ROLE service_role; ${sqlAntiga("public.create_order_from_cart", { linha: linhaAntiga, conteudo: conteudoAntigo, extras: [X] })}`)
  const doRepetivel = repetivel.match(/^[0-9a-f-]{36}$/) ? sql(`SELECT code FROM public.orders WHERE id = '${repetivel}'`) : "-"
  recolocarCamada(F4B)
  const iguais = gravado(doTeste) === gravado(real2)
  confere("pedido antigo: o código antigo dos testes (pg_temp.pedido_legado) grava exatamente o que a função do F1 de verdade grava (pedido, itens, adicionais, reserva)",
    /^[0-9a-f-]{36}$/.test(real) && /^[0-9a-f-]{36}$/.test(doTeste) && iguais && naHistoria(F4B.versao) && funcao() === comF4b,
    iguais ? `iguais; o real com cor e nome: ${gravado(real).slice(0, 160)}` : `${gravado(doTeste).slice(0, 200)} × ${gravado(real2).slice(0, 200)}`)

  const acompanhamento = sql(`SELECT product_name FROM public.track_order((SELECT code FROM public.orders WHERE id = '${real}'))`)
  const noPainel = comoAdmin(`SELECT (SELECT count(*) FROM public.order_items WHERE order_id = '${real}') || '|' ||
      (SELECT count(*) FROM public.order_item_extras x JOIN public.order_items i ON i.id = x.order_item_id WHERE i.order_id = '${real}') || '|' ||
      (SELECT (primary_color_id = '${COR}')::text || '|' || personalization_name FROM public.order_items WHERE order_id = '${real}')`)
  confere("com o F4b: o pedido antigo continua no acompanhamento (nome do produto) e no painel (item, adicionais, cor e nome)",
    acompanhamento === sql(`SELECT name FROM public.products WHERE id = '${PROD}'`) && noPainel === "1|2|true|Nome de teste", `${acompanhamento} | ${noPainel}`)

  const antesDoCancelamento = { X: estoque(X), Y: estoque(Y) }
  const cancelou = comoAdmin(`UPDATE public.orders SET status = 'cancelled' WHERE id = '${real}' RETURNING status`)
  confere("com o F4b: o pedido antigo cancela, e o estoque dos dois adicionais volta",
    cancelou === "cancelled" && estoque(X) === antesDoCancelamento.X + 1 && estoque(Y) === antesDoCancelamento.Y + 1,
    `X ${antesDoCancelamento.X} → ${estoque(X)} | Y ${antesDoCancelamento.Y} → ${estoque(Y)}`)

  const xRep = estoque(X)
  const c = codigo()
  const repeticao = await api("rpc/create_order_from_cart", {
    ...corpoDaCompra({ nome: NOME, produtoId: PROD, extras: [X] }),
    p_items: [itemComInstantaneo({ produtoId: PROD, preco: 10, linhaHash: hash(`linha:${linhaAntiga}`), extras: [{ id: X, price: 0 }] })],
    p_conteudo_hash: hash(conteudoAntigo), p_code: c, p_pix_txid: c.replace("-", ""), p_pix_copia_e_cola: brCode(c.replace("-", ""), 5),
  })
  const repeticaoAntiga = tenta(`SET ROLE service_role; ${sqlAntiga("public.create_order_from_cart", { linha: linhaAntiga, conteudo: conteudoAntigo, extras: [X] })}`)
  confere("com o F4b: a repetição de uma compra antiga pelo app de agora (mesmas linhas, instantâneo) devolve o pedido antigo sem tocar no estoque; no formato antigo, recusada",
    repeticao.status === 200 && repeticao.corpo === repetivel && estoque(X) === xRep && /formato_antigo/.test(repeticaoAntiga),
    `${repeticao.status} ${repeticao.corpo === repetivel ? `o pedido antigo (${doRepetivel})` : JSON.stringify(repeticao.corpo).slice(0, 80)} | ${repeticaoAntiga}`)

  // 3. Revertida. -----------------------------------------------------------------
  retirarCamada(F4B)
  const revertida = funcao()
  const volta = tenta(`SET ROLE service_role; ${sqlAntiga("public.create_order_from_cart")}`)
  confere("revertida: a função do F1 volta idêntica (md5 e permissões), fora do histórico; o formato antigo grava de novo; o piso continua o F3 (do F4a)",
    revertida === `${md5(corpo(F1.migration))}|19|${ACL}` && !naHistoria(F4B.versao) && /^[0-9a-f-]{36}$/.test(volta) && piso() === "F3|F3",
    `${revertida} | ${volta} | piso ${piso()}`)

  // 4. Reaplicada. ----------------------------------------------------------------
  recolocarCamada(F4B)
  confere("reaplicada: a estrutura do passo 1 (função, parâmetros e permissões), no histórico", funcao() === comF4b && naHistoria(F4B.versao), funcao())
} finally {
  recolocarCamada(F4B)
  recolocarCamada(O3)
  recolocarCamada(O4)
  apagarPedidos(NOME)
  sql(`UPDATE public.inventory SET quantity = ${estoqueAntes.X} WHERE option_id = '${X}';
       UPDATE public.inventory SET quantity = ${estoqueAntes.Y} WHERE option_id = '${Y}';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da compatibilidade e da reversão do F4b passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
