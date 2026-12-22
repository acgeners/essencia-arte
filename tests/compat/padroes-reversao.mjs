#!/usr/bin/env node
// Compatibilidade e reversão da onda 4 (20261227000000_padrao_por_categoria;
// docs/MELHORIAS-PAINEL.md §9), no Supabase LOCAL, com a API de verdade (PostgREST)
// onde o app e um visitante a usam:
//   0. a ordem das reversões: com a onda 4 aplicada, a reversão da onda 3 é recusada
//      (a de cima sai antes) sem mudar nada;
//   1. com a onda 4: as tabelas do padrão (RLS, só leitura da administração), as
//      funções (só authenticated), os gatilhos; salvar_produto e o piso = os do
//      arquivo da migration (md5);
//   2. pela API: o visitante não lê o padrão nem chama as funções; o cliente logado
//      não vê nada; a administração lê; a gravação direta nas tabelas do padrão é
//      recusada; um seguidor publicado continua na loja como antes;
//   3. o app anterior (onda 3) com a onda 4: cria e edita produtos independentes,
//      muda a situação e edita os dados próprios de um seguidor; a personalização
//      de um seguidor é recusada (EA012) sem mudar nada (o piso pela estrutura
//      continua O3; pelos dados, O4 com seguidor);
//   4. a reversão é recusada com padrão gravado, sem a declaração de que foi
//      exportado, e nada muda;
//   5. revertida (com a declaração): salvar_produto do F4a e o piso da O3 idênticos
//      (md5), sem as tabelas, funções, gatilhos e a chave (id, categoria); os
//      produtos que seguiam ficam com a configuração e os vínculos; fora do
//      histórico; piso O3;
//   6. reaplicada: a estrutura do passo 1.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/padroes-reversao.mjs
import { execFileSync } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { confereBancoLocal, psqlArgs, ambienteLimpo, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, recolocarCamada, recolocarDeCima, retirarCamada, retirarDeCima } from "../helpers/camada-personalizacao.mjs"
import { tokenDeAdminVerificado } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
const F4A = CAMADAS.find((c) => c.versao === "20261224000000")
const O3 = CAMADAS.find((c) => c.versao === "20261226000000")
const O4 = CAMADAS.find((c) => c.versao === "20261227000000")
if (!O4 || !naHistoria(O4.versao)) throw new Error("A onda 4 não está aplicada: rode pnpm db:reset.")
// As camadas de cima (desde 2026-12-22, a descrição, que troca salvar_produto) saem
// antes e voltam no fim: aqui se testa a onda 4 como a camada de cima.
retirarDeCima()

const RODADA = randomUUID().slice(0, 6)
/** O corpo de uma função no texto de uma migration (a última definição), como o pg_proc.prosrc. */
function corpo(texto, nome) {
  const i = Math.max(texto.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`), texto.lastIndexOf(`CREATE FUNCTION public.${nome}(`))
  const as = texto.slice(i).match(/\bAS (\$[a-z_]*\$)/)
  const inicio = i + as.index + as[0].length
  return texto.slice(inicio, texto.indexOf(as[1], inicio))
}
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const md5DoBanco = (nome) => sql(`SELECT md5(prosrc) FROM pg_proc WHERE proname = '${nome}' AND pronamespace = 'public'::regnamespace`)
const piso = () => sql("SELECT (public.piso_de_reversao()->>'piso') || '|' || (public.piso_de_reversao()->>'piso_pela_estrutura') || '|' || (public.piso_de_reversao()->>'piso_pelos_dados')")
const TABELAS = ["padroes_personalizacao", "padrao_opcoes", "padrao_referencias", "padrao_seguidores"]
const FUNCOES = ["salvar_padrao", "criar_padrao_do_produto", "seguir_padrao", "tornar_independente", "remover_padrao", "excluir_categoria", "padrao_proxima_versao",
  "personalizacao_remapeada", "padrao_mapa_problemas", "salvar_produto", "piso_de_reversao"]
const estrutura = () => sql(`SELECT json_build_object(
    'historico', (SELECT json_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations WHERE version >= '20261226000000'),
    'tabelas', (SELECT json_agg(relname || '|' || relrowsecurity || '|' || coalesce(relacl::text, '') ORDER BY relname) FROM pg_class
                 WHERE relnamespace = 'public'::regnamespace AND relname IN (${TABELAS.map((t) => `'${t}'`).join(", ")})),
    'politicas', (SELECT json_agg(tablename || '|' || policyname || '|' || cmd || '|' || roles::text ORDER BY tablename, policyname)
                   FROM pg_policies WHERE schemaname = 'public' AND tablename IN (${TABELAS.map((t) => `'${t}'`).join(", ")})),
    'funcoes', (SELECT json_object_agg(proname, md5(prosrc) || '|' || coalesce(proacl::text, '') ORDER BY proname) FROM pg_proc
                 WHERE pronamespace = 'public'::regnamespace AND proname IN (${FUNCOES.map((f) => `'${f}'`).join(", ")})),
    'gatilhos', (SELECT json_agg(tgrelid::regclass::text || '|' || tgname ORDER BY tgrelid::regclass::text, tgname) FROM pg_trigger
                  WHERE tgrelid IN ('public.products'::regclass, 'public.product_options'::regclass) AND NOT tgisinternal),
    'chaves', (SELECT json_agg(conname ORDER BY conname) FROM pg_constraint WHERE conrelid = 'public.products'::regclass AND contype = 'u'),
    'versoes', (SELECT relrowsecurity::text || '|' || coalesce(relacl::text, '') FROM pg_class WHERE oid = to_regclass('public.padrao_versoes')),
    'categoria', (SELECT confdeltype::text FROM pg_constraint WHERE conname = 'padroes_personalizacao_categoria_fkey'))::text`)

function recusaDe(camada, prefixo = "") {
  try {
    if (prefixo) {
      const r = (() => {
        try {
          return { ok: true, s: execFileSync("psql", psqlArgs(), { input: `\\set ON_ERROR_STOP on\n${prefixo}\n${camada.reversao}`, encoding: "utf8", env: ambienteLimpo(), stdio: ["pipe", "pipe", "pipe"] }) }
        } catch (e) {
          return { ok: false, s: String(e.stderr || e.message) }
        }
      })()
      if (!r.ok) throw new Error(r.s)
      return "(aceita)"
    }
    retirarCamada(camada)
    return "(aceita)"
  } catch (e) {
    return String(e.message).match(/ERROR:\s+(.*)/)?.[1]?.slice(0, 160) ?? String(e.message).slice(0, 160)
  }
}
const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

async function conta(papel) {
  const email = `compat-o4-${papel}-${RODADA}@teste.invalid`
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
const api = (token, caminho, { metodo = "GET", corpo } = {}) => fetch(`${status.API_URL}/rest/v1/${caminho}`, {
  method: metodo,
  headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${token ?? status.ANON_KEY}`, "Content-Type": "application/json", Prefer: "return=representation" },
  ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
}).then(async (r) => {
  const texto = await r.text()
  let json = null
  try { json = JSON.parse(texto) } catch { /* sem corpo */ }
  return { status: r.status, corpo: json, codigo: json?.code ?? "" }
})
const rpc = (token, funcao, args) => api(token, `rpc/${funcao}`, { metodo: "POST", corpo: args })

const CAT = randomUUID()
const [SEG, IND] = [randomUUID(), randomUUID()]
const IMG = `${status.API_URL}/storage/v1/object/public/essencia_arte/products/compat-o4-${RODADA}.webp`
const COR = sql("SELECT id FROM public.options WHERE type = 'color' AND is_active ORDER BY name LIMIT 1")
const versaoDe = (p) => Number(sql(`SELECT personalizacao->>'versao' FROM public.products WHERE id = '${p}'`))
const conteudo = (p) => sql(`SELECT md5((personalizacao - 'versao')::text) || '|' || (SELECT string_agg(option_id::text, ',' ORDER BY option_id) FROM public.product_options WHERE product_id = '${p}') FROM public.products WHERE id = '${p}'`)
let cliente, admin

try {
  cliente = await conta("cliente")
  admin = await conta("admin")
  sql(`INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Compat O4 ${RODADA}', 'compat-o4-${RODADA}');
       INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao) VALUES
         ('${SEG}', '${CAT}', 'Compat O4 seguidor', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'publicado'),
         ('${IND}', '${CAT}', 'Compat O4 independente', 20, public.personalizacao_padrao(), ARRAY['${IMG}'], 'publicado');
       INSERT INTO public.product_options (product_id, option_id) VALUES ('${SEG}', '${COR}'), ('${IND}', '${COR}');`)

  // 0. Ordem das reversões.
  {
    const antes = estrutura()
    const recusa = recusaDe(O3)
    confere("ordem: com a onda 4 aplicada, a reversão da onda 3 é recusada (a de cima sai antes), sem mudar nada",
      /onda 4|20261227000000/i.test(recusa) && estrutura() === antes && naHistoria(O3.versao), recusa)
  }

  // 1. Estrutura com a onda 4.
  const comO4 = estrutura()
  {
    const e = JSON.parse(comO4)
    const soAuth = (f) => /authenticated=X/.test(e.funcoes[f]) && !/anon=X/.test(e.funcoes[f])
    confere("com a onda 4: quatro tabelas com RLS, leitura só da administração; funções do padrão só para authenticated; as internas sem permissão",
      e.tabelas?.length === 4 && e.tabelas.every((t) => /\|true\|/.test(t) && /authenticated=r\//.test(t) && !/anon=/.test(t)) &&
        e.politicas?.length === 4 && e.politicas.every((p) => /\|SELECT\|\{authenticated\}$/.test(p)) &&
        ["salvar_padrao", "criar_padrao_do_produto", "seguir_padrao", "tornar_independente", "remover_padrao", "excluir_categoria", "salvar_produto"].every(soAuth) &&
        !/authenticated=X|anon=X/.test(e.funcoes.padrao_proxima_versao) && e.versoes === "true|{postgres=arwdDxtm/postgres}" && e.categoria === "r" &&
        !/authenticated=X|anon=X/.test(e.funcoes.personalizacao_remapeada) && !/authenticated=X|anon=X/.test(e.funcoes.padrao_mapa_problemas) &&
        e.gatilhos.includes("products|products_padrao_guarda") && e.gatilhos.includes("products|products_padrao_categoria") &&
        e.gatilhos.includes("product_options|product_options_padrao_guarda") && e.chaves?.includes("products_id_categoria"),
      comO4.slice(0, 200))
    confere("salvar_produto e o piso = os do arquivo da migration da onda 4 (md5)",
      md5DoBanco("salvar_produto") === md5(corpo(O4.migration, "salvar_produto")) && md5DoBanco("piso_de_reversao") === md5(corpo(O4.migration, "piso_de_reversao")),
      `${md5DoBanco("salvar_produto")} | ${md5DoBanco("piso_de_reversao")}`)
  }

  // O padrão nasce do seguidor, que passa a segui-lo (pela API, como o painel).
  const criado = await rpc(admin.token, "criar_padrao_do_produto", { p_produto: SEG, p_versao_produto: versaoDe(SEG), p_seguir: true })

  // 2. Pela API.
  {
    const visitante = await api(null, `padroes_personalizacao?select=categoria&categoria=eq.${CAT}`)
    const visitanteRpc = await rpc(null, "salvar_padrao", { p_categoria: CAT, p_personalizacao: { formato: 1, versao: 2, campos: [] }, p_vinculos_adicionar: [], p_vinculos_remover: [], p_versao_esperada: 1 })
    const doCliente = await api(cliente.token, `padrao_seguidores?select=produto&categoria=eq.${CAT}`)
    const clienteRpc = await rpc(cliente.token, "tornar_independente", { p_produto: SEG, p_versao_produto: versaoDe(SEG) })
    const doAdmin = await api(admin.token, `padrao_seguidores?select=produto,mapa&categoria=eq.${CAT}`)
    const direto = await api(admin.token, `padroes_personalizacao?categoria=eq.${CAT}`, { metodo: "PATCH", corpo: { alterado_em: new Date().toISOString() } })
    const loja = await api(null, `products?select=id&id=eq.${SEG}`)
    confere("API: visitante não lê o padrão nem chama as funções; cliente não vê nada e não muda; a administração lê; gravação direta recusada; o seguidor continua na loja",
      criado.status === 200 && visitante.status === 401 && visitanteRpc.status === 401 &&
        doCliente.status === 200 && Array.isArray(doCliente.corpo) && doCliente.corpo.length === 0 && clienteRpc.codigo === "42501" &&
        JSON.stringify(doAdmin.corpo) === JSON.stringify([{ produto: SEG, mapa: {} }]) && direto.codigo === "42501" &&
        JSON.stringify(loja.corpo) === JSON.stringify([{ id: SEG }]),
      `criar: ${criado.status} | visitante: ${visitante.status}/${visitanteRpc.status} | cliente: ${JSON.stringify(doCliente.corpo)}/${clienteRpc.codigo} | admin: ${JSON.stringify(doAdmin.corpo)} | direto: ${direto.codigo} | loja: ${JSON.stringify(loja.corpo)}`)
  }

  // 3. O app anterior (onda 3) com a onda 4: as chamadas que ele faz.
  {
    const antes = conteudo(SEG)
    const vazio = { formato: 1, versao: 1, campos: [] }
    const novo = await rpc(admin.token, "salvar_produto", { p_produto: null, p_dados: { name: `Compat O4 novo ${RODADA}`, base_price: 20, production_days_min: 3,
      production_days_max: 5, category_id: CAT, images: [], personalizacao: vazio }, p_tipos_editados: [] })
    const editarIndependente = await rpc(admin.token, "salvar_produto", { p_produto: IND, p_dados: { personalizacao: { ...vazio, versao: versaoDe(IND) + 1 } },
      p_tipos_editados: ["color", "glitter", "tassel_color", "extra", "material"], p_versao_esperada: versaoDe(IND) })
    const dadosDoSeguidor = await rpc(admin.token, "salvar_produto", { p_produto: SEG, p_dados: { name: "Compat O4 seguidor (editado)" }, p_tipos_editados: [], p_versao_esperada: versaoDe(SEG) })
    const situacao = await rpc(admin.token, "alterar_situacao_produto", { p_produto: SEG, p_de: "publicado", p_para: "arquivado", p_versao_esperada: versaoDe(SEG) })
    const volta = await rpc(admin.token, "alterar_situacao_produto", { p_produto: SEG, p_de: "arquivado", p_para: "rascunho", p_versao_esperada: versaoDe(SEG) })
    const publica = await rpc(admin.token, "alterar_situacao_produto", { p_produto: SEG, p_de: "rascunho", p_para: "publicado", p_versao_esperada: versaoDe(SEG) })
    const editarSeguidor = await rpc(admin.token, "salvar_produto", { p_produto: SEG, p_dados: { personalizacao: { ...vazio, versao: versaoDe(SEG) + 1 }, vinculos_adicionar: [], vinculos_remover: [] },
      p_tipos_editados: ["color", "glitter", "tassel_color", "extra", "material"], p_versao_esperada: versaoDe(SEG) })
    const opcao = await rpc(admin.token, "alterar_vinculos_da_opcao", { p_opcao: COR, p_adicionar: [], p_remover: [SEG] })
    confere("app anterior com a onda 4: cria e edita independentes, edita os dados próprios e a situação do seguidor; a personalização e os vínculos do seguidor são recusados (EA012), sem mudar nada",
      novo.status === 200 && editarIndependente.status === 200 && dadosDoSeguidor.status === 200 &&
        [situacao, volta, publica].every((r) => r.status === 200) && editarSeguidor.codigo === "EA012" && opcao.codigo === "EA012" && conteudo(SEG) === antes,
      `novo ${novo.status} | independente ${editarIndependente.status} | dados ${dadosDoSeguidor.status} | situação ${situacao.status}/${volta.status}/${publica.status} | personalização ${editarSeguidor.codigo} | opção ${opcao.codigo}`)
    confere("piso: O3 pela estrutura; O4 pelos dados com seguidor; O4 no total", piso() === "O4|O3|O4", piso())
  }

  // 4. Reversão recusada sem a declaração.
  {
    const antes = estrutura()
    const recusa = recusaDe(O4)
    confere("reversão com padrão gravado, sem a declaração de exportação: recusada, nada muda",
      /export|padr/i.test(recusa) && estrutura() === antes && naHistoria(O4.versao), recusa)
  }

  // 5. Revertida, com a declaração.
  {
    const antes = conteudo(SEG)
    const r = recusaDe(O4, "SET essencia.padroes_exportados = 'sim';")
    const e = JSON.parse(estrutura())
    confere("revertida: salvar_produto do F4a e o piso da O3 idênticos (md5 dos arquivos)",
      r === "(aceita)" && md5DoBanco("salvar_produto") === md5(corpo(F4A.migration, "salvar_produto")) &&
        md5DoBanco("piso_de_reversao") === md5(corpo(O3.migration, "piso_de_reversao")),
      `${r} | ${md5DoBanco("salvar_produto")} | ${md5DoBanco("piso_de_reversao")}`)
    confere("revertida: sem as tabelas, as funções do padrão, os gatilhos e a chave; o seguidor fica com a configuração e os vínculos; fora do histórico; piso O3",
      e.tabelas === null && e.politicas === null && e.versoes === null && Object.keys(e.funcoes).sort().join(",") === "piso_de_reversao,salvar_produto" &&
        !e.gatilhos.some((g) => /padrao/.test(g)) && !(e.chaves ?? []).includes("products_id_categoria") &&
        conteudo(SEG) === antes && !naHistoria(O4.versao) && /^O3\|O3\|/.test(piso()),
      JSON.stringify(e).slice(0, 240))
  }

  // 6. Reaplicada.
  {
    recolocarCamada(O4)
    const depois = estrutura()
    confere("reaplicada: a mesma estrutura do passo 1", depois === comO4, depois === comO4 ? "" : depois.slice(0, 240))
  }
} finally {
  if (!naHistoria(O4.versao)) recolocarCamada(O4)
  recolocarDeCima()
  sql(`DELETE FROM public.products WHERE category_id = '${CAT}';
       DELETE FROM public.padroes_personalizacao WHERE categoria = '${CAT}';
       DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM public.imagens_descartadas WHERE caminho LIKE 'products/compat-o4-%';
       DELETE FROM auth.users WHERE email LIKE 'compat-o4-%-${RODADA}@teste.invalid';`)
}

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações de compatibilidade da onda 4 passaram.`)
process.exit(ok === resultados.length ? 0 : 1)
