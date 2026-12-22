#!/usr/bin/env node
// Compatibilidade e reversão da onda 3 (20261226000000_situacao_do_produto;
// docs/MELHORIAS-PAINEL.md §8), no Supabase LOCAL, com a API de verdade
// (PostgREST e Storage) onde o app e um visitante a usam:
//   0. a ordem das reversões e o piso: com a onda 3 aplicada, o piso é a O3, e a
//      reversão do F4b é recusada (a de cima sai antes) sem mudar nada;
//   1. com a onda 3: a estrutura (coluna, regra validada, políticas, permissões,
//      funções) e a função de pedido = a do arquivo (md5), mesma assinatura e só a
//      service role;
//   2. pela API pública: o visitante lista só os publicados (também embutidos na
//      categoria e nos vínculos); o cliente logado também, sem a linha do produto
//      arquivado do próprio pedido: o histórico vem do item (instantâneo) e da
//      função produtos_dos_meus_pedidos (só id e nome); a administração lê tudo;
//      exclusão direta pela API, sem a função, recusada;
//   3. Storage: o bucket não é listável pelo visitante nem pelo cliente logado; o
//      arquivo é público pelo endereço (os nomes não são controle de acesso);
//   4. a reversão é recusada com um produto fora da loja, e nada muda;
//   5. revertida (todos publicados): a função de pedido do F4b idêntica (md5 e
//      permissões), as políticas e a permissão de exclusão de antes, sem a coluna,
//      as funções e a fila; fora do histórico; piso F3;
//   6. reaplicada: a estrutura do passo 1.
// A onda 4 (por cima) sai antes e volta no fim.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/situacao-reversao.mjs
import { execFileSync } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, recolocarCamada, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import { apagarPedidos, brCode, codigo, hash, itemComInstantaneo, telefoneAleatorio } from "../helpers/compra-sql.mjs"
import { tokenDeAdminVerificado } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
const [, , , F4B, O3, O4] = CAMADAS
if (!O3 || !naHistoria(O3.versao)) throw new Error("A onda 3 não está aplicada: rode pnpm db:reset.")
// A onda 4 fica por cima da 3 (troca o piso e salvar_produto): sai antes e volta no fim.
const comO4 = O4 ? retirarCamada(O4) : false

const NOME = "Teste compat O3"
const RODADA = randomUUID().slice(0, 6)
const corpo = (texto) => {
  const i = texto.indexOf("AS $function$", texto.indexOf("FUNCTION public.create_order_from_cart(")) + "AS $function$".length
  return texto.slice(i, texto.indexOf("$function$;", i))
}
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const ACL_PEDIDO = "{postgres=X/postgres,service_role=X/postgres}"
const funcaoPedido = () => sql(`SELECT md5(prosrc) || '|' || pronargs || '|' || proacl::text FROM pg_proc
                                 WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace`)
const piso = () => sql("SELECT (public.piso_de_reversao()->>'piso') || '|' || (public.piso_de_reversao()->>'piso_pela_estrutura')")
/** O que a reversão mexe: coluna, regras, políticas, permissões, funções, a fila e o histórico. */
const estrutura = () => sql(`SELECT json_build_object(
    'historico', (SELECT json_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations WHERE version >= '20261222000000'),
    'coluna', (SELECT data_type || '|' || is_nullable || '|' || column_default FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'situacao'),
    'regras', (SELECT json_agg(conname || '|' || convalidated ORDER BY conname) FROM pg_constraint
                WHERE conrelid = 'public.products'::regclass AND contype = 'c'),
    'politicas', (SELECT json_agg(tablename || '|' || policyname || '|' || cmd || '|' || roles::text || '|' || coalesce(qual, '') ORDER BY tablename, policyname)
                   FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('products', 'product_options')),
    'exclusao', (SELECT json_agg(grantee ORDER BY grantee) FROM information_schema.role_table_grants
                  WHERE table_schema = 'public' AND table_name = 'products' AND privilege_type = 'DELETE' AND grantee IN ('anon', 'authenticated')),
    'funcoes', (SELECT json_object_agg(proname, md5(prosrc) || '|' || coalesce(proacl::text, '') ORDER BY proname) FROM pg_proc
                 WHERE pronamespace = 'public'::regnamespace AND proname IN ('create_order_from_cart', 'piso_de_reversao', 'alterar_situacao_produto',
                   'excluir_produto', 'tem_imagem', 'caminho_da_imagem', 'products_situacao_guarda', 'products_imagens_descartadas',
                   'produtos_dos_meus_pedidos', 'reservar_imagens_para_remocao')),
    'gatilhos', (SELECT json_agg(tgname ORDER BY tgname) FROM pg_trigger WHERE tgrelid = 'public.products'::regclass AND NOT tgisinternal),
    'fila', to_regclass('public.imagens_descartadas') IS NOT NULL)::text`)

function recusaDe(camada) {
  try {
    retirarCamada(camada)
    return "(aceita)"
  } catch (e) {
    return String(e.message).match(/ERROR:\s+(.*)/)?.[1]?.slice(0, 140) ?? String(e.message).slice(0, 140)
  }
}
const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

// Contas de verdade (GoTrue), para a API com o token de cada papel.
async function conta(papel) {
  const email = `compat-o3-${papel}-${RODADA}@teste.invalid`
  const senha = randomBytes(12).toString("hex")
  const u = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha, email_confirm: true, ...(papel === "admin" ? { app_metadata: { role: "admin" } } : {}) }),
  }).then((r) => r.json())
  // A administração só vale com a sessão verificada (SEC-18): o token dela é o aal2.
  const token = papel === "admin"
    ? await tokenDeAdminVerificado(status, email, senha)
    : await fetch(`${status.API_URL}/auth/v1/token?grant_type=password`, {
      method: "POST", headers: { apikey: status.ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha }),
    }).then((r) => r.json()).then((j) => j.access_token)
  return { id: u.id, token }
}
const ler = (token, caminho) => fetch(`${status.API_URL}/rest/v1/${caminho}`, {
  headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${token ?? status.ANON_KEY}` },
}).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }))
const apagar = (token, caminho) => fetch(`${status.API_URL}/rest/v1/${caminho}`, {
  method: "DELETE", headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${token}`, Prefer: "return=minimal" },
}).then(async (r) => `${r.status} ${(await r.text()).match(/"code":"(\w+)"/)?.[1] ?? ""}`.trim())

const CAT = randomUUID()
const [PUB, RAS, ARQ] = [randomUUID(), randomUUID(), randomUUID()]
const IMG = `${status.API_URL}/storage/v1/object/public/essencia_arte/products/compat-o3-${RODADA}.webp`
const COR = sql("SELECT id FROM public.options WHERE type = 'color' AND is_active ORDER BY name LIMIT 1")
let cliente, admin
const ARQUIVO = `products/compat-o3-${RODADA}.png`

try {
  cliente = await conta("cliente")
  admin = await conta("admin")
  sql(`INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Compat O3 ${RODADA}', 'compat-o3-${RODADA}');
       INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao) VALUES
         ('${PUB}', '${CAT}', 'Compat O3 publicado', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'publicado'),
         ('${RAS}', '${CAT}', 'Compat O3 rascunho', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'rascunho'),
         ('${ARQ}', '${CAT}', 'Compat O3 arquivado', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'publicado');
       INSERT INTO public.product_options (product_id, option_id) VALUES ('${PUB}', '${COR}'), ('${RAS}', '${COR}'), ('${ARQ}', '${COR}');`)
  // Pedido do cliente com o produto ainda publicado; depois o produto é arquivado.
  {
    const c = codigo()
    const item = itemComInstantaneo({ produtoId: ARQ, preco: 20, linhaHash: hash(`linha:${randomUUID()}`) })
    sql(`SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false); SET ROLE service_role;
         SELECT public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, '${cliente.id}', 20, 0, 20, 10, 10, NULL, NULL,
           '${JSON.stringify([item]).replace(/'/g, "''")}'::jsonb, '${hash(randomUUID())}', '${c}', '${brCode(c.replace("-", ""), 10)}', '${c.replace("-", "")}',
           p_catalogo_versao => (SELECT versao FROM public.catalogo_versao));
         RESET ROLE; UPDATE public.products SET situacao = 'arquivado' WHERE id = '${ARQ}';`)
  }

  // 0. Ordem das reversões e piso.
  {
    const antes = estrutura()
    const recusa = recusaDe(F4B)
    confere("ordem: com a onda 3 aplicada, o piso é a O3 e a reversão do F4b é recusada (a de cima sai antes), sem mudar nada",
      piso() === "O3|O3" && /onda 3|20261226000000/i.test(recusa) && estrutura() === antes, `piso: ${piso()} | F4b: ${recusa}`)
  }

  // 1. Estrutura com a onda 3.
  const comO3 = estrutura()
  {
    const e = JSON.parse(comO3)
    const fPedido = funcaoPedido().split("|")
    confere("com a onda 3: coluna (texto, obrigatória, padrão rascunho), regra da imagem validada, política da loja (sem a do cliente), sem exclusão direta, fila e funções (histórico do cliente só para logados; reserva só para o servidor)",
      e.coluna === "text|NO|'rascunho'::text" && e.regras.includes("products_publicado_com_imagem|true") &&
        e.politicas.some((p) => /products\|Loja lê os produtos publicados\|SELECT\|\{public\}\|\(situacao = 'publicado'::text\)/.test(p)) &&
        !e.politicas.some((p) => /Cliente lê/.test(p)) && /authenticated=X/.test(e.funcoes.produtos_dos_meus_pedidos) &&
        !/anon=X/.test(e.funcoes.produtos_dos_meus_pedidos) && /service_role=X/.test(e.funcoes.reservar_imagens_para_remocao) &&
        !/authenticated=X/.test(e.funcoes.reservar_imagens_para_remocao) &&
        e.politicas.some((p) => /product_options\|Loja lê os vínculos dos produtos publicados\|SELECT\|\{public\}/.test(p)) &&
        e.exclusao === null && e.fila === true && /authenticated=X/.test(e.funcoes.alterar_situacao_produto) && !/anon=X/.test(e.funcoes.alterar_situacao_produto) &&
        /authenticated=X/.test(e.funcoes.excluir_produto) && !/anon=X/.test(e.funcoes.excluir_produto),
      comO3.slice(0, 160))
    confere("função de pedido = a do arquivo da migration (md5), 19 parâmetros, só a service role",
      fPedido[0] === md5(corpo(O3.migration)) && fPedido[1] === "19" && fPedido[2] === ACL_PEDIDO, funcaoPedido())
  }

  // 2. Pela API pública.
  {
    const visitante = await ler(null, `products?select=id,situacao&category_id=eq.${CAT}`)
    const embutido = await ler(null, `categories?select=id,products!products_category_id_fkey(id)&id=eq.${CAT}`)
    const vinculos = await ler(null, `product_options?select=product_id&product_id=in.(${PUB},${RAS},${ARQ})`)
    const todosPublicos = await ler(null, "products?select=situacao&situacao=neq.publicado")
    confere("visitante pela API: só o publicado (direto, embutido na categoria e nos vínculos); nenhum fora da loja na lista inteira",
      visitante.status === 200 && JSON.stringify(visitante.corpo) === JSON.stringify([{ id: PUB, situacao: "publicado" }]) &&
        JSON.stringify(embutido.corpo?.[0]?.products) === JSON.stringify([{ id: PUB }]) &&
        JSON.stringify(vinculos.corpo) === JSON.stringify([{ product_id: PUB }]) && Array.isArray(todosPublicos.corpo) && todosPublicos.corpo.length === 0,
      `${JSON.stringify(visitante.corpo)} | ${JSON.stringify(embutido.corpo)} | ${JSON.stringify(vinculos.corpo)}`)
    const doCliente = await ler(cliente.token, `products?select=name&category_id=eq.${CAT}&order=name`)
    const itens = await ler(cliente.token, `order_items?select=personalizacao->produto->>nome,products(name,personalizacao)&product_id=eq.${ARQ}`)
    const historico = await fetch(`${status.API_URL}/rest/v1/rpc/produtos_dos_meus_pedidos`, {
      method: "POST", headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${cliente.token}`, "Content-Type": "application/json" }, body: "{}",
    }).then((r) => r.json())
    const doHistorico = (historico ?? []).filter((h) => h.produto === ARQ)
    confere("cliente logado pela API: só o publicado; do arquivado do próprio pedido, o item traz o contratado e a função traz só id e nome (sem configuração, preço ou imagens de agora)",
      JSON.stringify(doCliente.corpo) === JSON.stringify([{ name: "Compat O3 publicado" }]) &&
        itens.corpo?.length === 1 && itens.corpo[0].nome === "Compat O3 arquivado" && itens.corpo[0].products === null &&
        JSON.stringify(doHistorico) === JSON.stringify([{ produto: ARQ, nome: "Compat O3 arquivado" }]),
      `${JSON.stringify(doCliente.corpo)} | ${JSON.stringify(itens.corpo)} | ${JSON.stringify(doHistorico)}`)
    const doAdmin = await ler(admin.token, `products?select=situacao&category_id=eq.${CAT}&order=situacao`)
    const exclusao = await apagar(admin.token, `products?id=eq.${RAS}`)
    confere("administração pela API: lê os três; a exclusão direta (sem a função) é recusada e o produto fica",
      JSON.stringify(doAdmin.corpo?.map((p) => p.situacao)) === JSON.stringify(["arquivado", "publicado", "rascunho"]) &&
        /^(401|403) 42501$/.test(exclusao) && sql(`SELECT count(*) FROM public.products WHERE id = '${RAS}'`) === "1",
      `${JSON.stringify(doAdmin.corpo)} | exclusão: ${exclusao}`)
  }

  // 3. Storage: a lista do bucket não é pública; o endereço do arquivo é.
  {
    const enviado = await fetch(`${status.API_URL}/storage/v1/object/essencia_arte/${ARQUIVO}`, {
      method: "POST",
      // Um PNG de 1×1: desde 2026-12-22 o bucket só aceita JPEG, PNG e WebP (20261228000001).
      headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "image/png" },
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"),
    })
    const listar = (token) => fetch(`${status.API_URL}/storage/v1/object/list/essencia_arte`, {
      method: "POST",
      headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "products/", limit: 1000, search: `compat-o3-${RODADA}` }),
    }).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }))
    const pelaServiceRole = await listar(status.SERVICE_ROLE_KEY)
    const peloVisitante = await listar(status.ANON_KEY)
    const peloCliente = await listar(cliente.token)
    const publico = await fetch(`${status.API_URL}/storage/v1/object/public/essencia_arte/${ARQUIVO}`).then((r) => r.status)
    const nomes = (r) => (Array.isArray(r.corpo) ? r.corpo.map((o) => o.name) : r.status)
    confere("Storage: o arquivo existe (a service role lista), mas visitante e cliente logado não listam o bucket; o endereço público abre o arquivo (o nome não é controle de acesso)",
      enviado.ok && nomes(pelaServiceRole).includes(`compat-o3-${RODADA}.png`) &&
        Array.isArray(peloVisitante.corpo) && peloVisitante.corpo.length === 0 && Array.isArray(peloCliente.corpo) && peloCliente.corpo.length === 0 && publico === 200,
      `service role: ${JSON.stringify(nomes(pelaServiceRole))} | visitante: ${JSON.stringify(nomes(peloVisitante))} | cliente: ${JSON.stringify(nomes(peloCliente))} | público: ${publico}`)
  }

  // 4. Reversão recusada com produto fora da loja.
  {
    const antes = estrutura()
    const recusa = recusaDe(O3)
    confere("reversão com produtos fora da loja (rascunho, arquivado): recusada, nada muda",
      /fora da loja|publicad/i.test(recusa) && estrutura() === antes && naHistoria(O3.versao), recusa)
  }

  // 5. Revertida (todos publicados; o arquivado com pedido também, porque ficaria à venda de qualquer jeito).
  {
    apagarPedidos(NOME)
    sql(`DELETE FROM public.product_options WHERE product_id IN ('${PUB}', '${RAS}', '${ARQ}');
         DELETE FROM public.products WHERE id IN ('${PUB}', '${RAS}', '${ARQ}');`)
    const fora = sql("SELECT count(*) FROM public.products WHERE situacao <> 'publicado'")
    retirarCamada(O3)
    const e = JSON.parse(estrutura())
    const fPedido = funcaoPedido().split("|")
    confere("revertida: a função de pedido do F4b idêntica (md5 do arquivo do F4b, 19 parâmetros, só a service role)",
      fora === "0" && fPedido[0] === md5(corpo(F4B.migration)) && fPedido[1] === "19" && fPedido[2] === ACL_PEDIDO, funcaoPedido())
    confere("revertida: políticas e exclusão de antes, sem coluna, regras novas, funções, gatilhos e fila; fora do histórico; piso F3",
      e.coluna === null && !e.regras.some((r) => /situacao|publicado_com_imagem/.test(r)) &&
        JSON.stringify(e.politicas) === JSON.stringify([
          "product_options|Admin gerencia opções por produto|ALL|{authenticated}|( SELECT is_admin() AS is_admin)",
          "product_options|Enable read access for all users on product_options|SELECT|{public}|true",
          "products|Admin gerencia produtos|ALL|{authenticated}|( SELECT is_admin() AS is_admin)",
          "products|Produtos são públicos para leitura|SELECT|{public}|true",
        ]) &&
        JSON.stringify(e.exclusao) === JSON.stringify(["anon", "authenticated"]) && e.fila === false &&
        Object.keys(e.funcoes).sort().join(",") === "create_order_from_cart,piso_de_reversao" &&
        JSON.stringify(e.gatilhos) === JSON.stringify(["products_catalogo_versao", "products_personalizacao_guarda", "products_personalizacao_registro"]) &&
        !naHistoria(O3.versao) && piso() === "F3|F3",
      JSON.stringify(e).slice(0, 200))
  }

  // 6. Reaplicada.
  {
    recolocarCamada(O3)
    const depois = estrutura()
    confere("reaplicada: a mesma estrutura do passo 1", depois === comO3, depois === comO3 ? "" : depois.slice(0, 200))
  }
} finally {
  recolocarCamada(O3)
  if (comO4) recolocarCamada(O4)
  apagarPedidos(NOME)
  await fetch(`${status.API_URL}/storage/v1/object/essencia_arte`, {
    method: "DELETE",
    headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: [ARQUIVO] }),
  }).catch(() => null)
  sql(`DELETE FROM public.product_options WHERE product_id IN ('${PUB}', '${RAS}', '${ARQ}');
       DELETE FROM public.products WHERE category_id = '${CAT}';
       DELETE FROM public.imagens_descartadas WHERE caminho LIKE 'products/compat-o3-%';
       DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE email LIKE 'compat-o3-%-${RODADA}@teste.invalid';`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade da onda 3 passaram.`)
process.exit(ok === resultados.length ? 0 : 1)
