#!/usr/bin/env node
// Reversão da migration do F4a (20261224000000; docs/PROPOSTA-PERSONALIZACAO.md
// §18.9), no Supabase LOCAL:
//   1. revertida: salvar_produto e alterar_vinculos_da_opcao idênticas às do F3;
//      vincular_opcao, a guarda da configuração e o piso idênticos aos do F1 (md5
//      do corpo; os mesmos da produção em 2026-12-20), com as permissões de antes;
//      option_ids de volta com a definição original (uuid[], nulo, padrão vazio);
//      a cor da amostra opcional; fora do histórico;
//   1b. os vínculos reconstruídos pela fonte de verdade (product_options), também
//      os mudados durante o F4a (pela diferença, pela página de opções e por fora):
//      a lista é a esperada, as funções do F3 não a mudam ao gravar, e a
//      vincular_opcao do F1 (que acha os produtos por ela) desvincula certo;
//   1c. o app anterior ao F3 (modo antigo) grava, e um produto sem configuração
//      recebe a inicial, como antes;
//   2. reaplicada: tudo idêntico ao de antes da reversão. O modo antigo, o
//      produto sem configuração e a cor sem amostra são recusados; a diferença
//      dos vínculos (o app de agora) continua gravando.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/limpeza-reversao.mjs
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, recolocarCamada, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const [F1, F3, F4A, F4B, O3, O4] = CAMADAS
if (!naHistoria(F4A.versao)) throw new Error("O F4a não está aplicado: rode pnpm db:reset.")

/** O corpo de uma função (entre as aspas $$) num arquivo de migration. */
function corpo(texto, funcao) {
  const i = texto.indexOf("AS $$", texto.indexOf(`FUNCTION public.${funcao}(`)) + "AS $$".length
  return texto.slice(i, texto.indexOf("$$;", i))
}
const md5 = (t) => sql(`SELECT md5($c$${t}$c$)`)
const noBanco = (funcao) => sql(`SELECT coalesce(max(md5(prosrc)), '-') FROM pg_proc WHERE proname = '${funcao}'`)
const FUNCOES = ["salvar_produto", "alterar_vinculos_da_opcao", "vincular_opcao", "products_personalizacao_guarda", "piso_de_reversao"]
// As permissões que as migrations do F1 e do F3 dão (as mesmas da produção, lidas em 2026-12-20).
const ACL_DO_F3 = {
  salvar_produto: "{postgres=X/postgres,authenticated=X/postgres}",
  alterar_vinculos_da_opcao: "{postgres=X/postgres,authenticated=X/postgres}",
  vincular_opcao: "{postgres=X/postgres,authenticated=X/postgres}",
  products_personalizacao_guarda: "{postgres=X/postgres}",
  piso_de_reversao: "{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
}
const acl = (f) => sql(`SELECT coalesce(max(proacl::text), '-') FROM pg_proc WHERE proname = '${f}'`)
// A definição da coluna (20261207000000_sincroniza_producao): uuid[], nula, padrão vazio.
const colunaOptionIds = () => sql(`SELECT format_type(a.atttypid, a.atttypmod) || '|' || (NOT a.attnotnull)::text || '|' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-')
  FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
 WHERE a.attrelid = 'public.products'::regclass AND a.attname = 'option_ids' AND NOT a.attisdropped`)
// Produtos cuja lista não tem exatamente os vínculos (como conjunto, sem repetição, em ordem).
const listasDivergentes = () => sql(`SELECT count(*) FROM public.products p
  WHERE NOT (coalesce(p.option_ids, '{}') @> coalesce((SELECT array_agg(po.option_id) FROM public.product_options po WHERE po.product_id = p.id), '{}')
         AND coalesce((SELECT array_agg(po.option_id) FROM public.product_options po WHERE po.product_id = p.id), '{}') @> coalesce(p.option_ids, '{}')
         AND cardinality(coalesce(p.option_ids, '{}')) = (SELECT count(*) FROM public.product_options po WHERE po.product_id = p.id)
         AND coalesce(p.option_ids, '{}') = coalesce((SELECT array_agg(x ORDER BY x) FROM unnest(p.option_ids) x), '{}'))`)
const listaDe = (prod) => sql(`SELECT array_to_string(option_ids, ',') FROM public.products WHERE id = '${prod}'`)
const estrutura = () => JSON.stringify({
  funcoes: Object.fromEntries(FUNCOES.map((f) => [f, sql(`SELECT coalesce(max(md5(prosrc) || '|' || coalesce(proacl::text, 'padrão')), '-') FROM pg_proc WHERE proname = '${f}'`)])),
  optionIds: sql("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'option_ids'"),
  regraDaCor: sql("SELECT count(*) FROM pg_constraint WHERE conname = 'options_cor_obrigatoria'"),
})

const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

const ADMIN = randomUUID()
const CAT = randomUUID()
const PROD = randomUUID()
const SEM = randomUUID()
sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'reversao-f4a-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Reversão F4a', 'reversao-f4a-${CAT.slice(0, 8)}');
     -- Publicado (com imagem): a reversão da onda 3, que sai antes, recusa produto fora da loja.
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao)
       VALUES ('${PROD}', '${CAT}', 'Produto reversão F4a', 10, public.personalizacao_padrao(), ARRAY['imagem-de-teste'], 'publicado');`)
sql(sessaoDeTeste(ADMIN))
const COR = sql("SELECT id FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1")
const COR2 = sql("SELECT id FROM public.options WHERE type = 'color' ORDER BY name OFFSET 1 LIMIT 1")
const comoAdmin = (q) => sql(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated; ${q}`).split("\n").pop()
function tenta(q) {
  try {
    return comoAdmin(q)
  } catch (e) {
    return `erro: ${String(e.stderr ?? e).split("\n").filter((l) => /ERROR|HINT/.test(l)).join(" / ") || String(e).slice(0, 120)}`
  }
}
const dados = (extra) => JSON.stringify({ name: "Produto reversão F4a", base_price: 10, production_days_min: 3, production_days_max: 5, category_id: CAT, images: [], ...extra })
const modoAntigo = () => tenta(`SELECT public.salvar_produto('${PROD}', '${dados({ vinculos: [COR] })}'::jsonb, ARRAY['color'])`)
const diferenca = (op) => tenta(`SELECT public.salvar_produto('${PROD}', '${dados({ vinculos_adicionar: [op], vinculos_remover: [] })}'::jsonb, ARRAY['color'])`)
function semConfiguracao() {
  try {
    sql(`INSERT INTO public.products (id, category_id, name, base_price) VALUES ('${SEM}', '${CAT}', 'Sem configuração', 5)`)
    return `aceito: ${sql(`SELECT jsonb_array_length(personalizacao->'campos') FROM public.products WHERE id = '${SEM}'`)} campos`
  } catch (e) {
    return `recusado: ${String(e.stderr ?? e).split("\n").find((l) => /ERROR/.test(l)) ?? ""}`
  } finally {
    sql(`DELETE FROM public.products WHERE id = '${SEM}'`)
  }
}
function corSemAmostra() {
  const nome = `Cor sem amostra ${randomUUID().slice(0, 6)}`
  try {
    sql(`INSERT INTO public.options (type, name, price, is_tangible, is_active) VALUES ('color', '${nome}', 0, false, true)`)
    return "aceita"
  } catch (e) {
    return `recusada: ${String(e.stderr ?? e).split("\n").find((l) => /ERROR/.test(l)) ?? ""}`
  } finally {
    sql(`DELETE FROM public.options WHERE name = '${nome}'`)
  }
}

// A onda 3 (20261226000000) vem por cima de tudo: sai antes e volta no fim.
// A onda 4 (por cima da 3) sai antes.
retirarCamada(O4)
retirarCamada(O3)
try {
  // 0. Com o F4b (20261225000000) aplicado por cima, a reversão do F4a é recusada e
  //    nada muda; o teste tira o F4b antes e o recoloca no fim.
  if (naHistoria(F4B.versao)) {
    const antesDaRecusa = estrutura()
    let recusa = "(aceita)"
    try {
      retirarCamada(F4A)
    } catch (e) {
      recusa = String(e.message).split("\n")[0]
    }
    confere("com o F4b aplicado por cima, a reversão do F4a é recusada e nada muda",
      /F4b/.test(recusa) && estrutura() === antesDaRecusa && naHistoria(F4A.versao), recusa.slice(0, 160))
    retirarCamada(F4B)
  }
  // Vínculos mudados com o F4a aplicado (sem option_ids): pela diferença do editor,
  // pela página de opções e por fora (embalagem, COE-34). Ficam COR2 e a embalagem.
  const EMB = sql("SELECT id FROM public.options WHERE type = 'packaging' ORDER BY name LIMIT 1")
  const mudancas = [diferenca(COR), tenta(`SELECT public.alterar_vinculos_da_opcao('${COR2}', ARRAY['${PROD}']::uuid[], ARRAY[]::uuid[])::text`)]
  sql(`INSERT INTO public.product_options (product_id, option_id) VALUES ('${PROD}', '${EMB}')`)
  mudancas.push(tenta(`SELECT public.salvar_produto('${PROD}', '${dados({ vinculos_adicionar: [], vinculos_remover: [COR] })}'::jsonb, ARRAY['color'])`))
  const esperada = [COR2, EMB].sort().join(",")
  const antes = estrutura()
  retirarCamada(F4A)
  const ok1 =
    noBanco("salvar_produto") === md5(corpo(F3.migration, "salvar_produto")) &&
    noBanco("alterar_vinculos_da_opcao") === md5(corpo(F3.migration, "alterar_vinculos_da_opcao")) &&
    noBanco("vincular_opcao") === md5(corpo(F1.migration, "vincular_opcao")) &&
    noBanco("products_personalizacao_guarda") === md5(corpo(F1.migration, "products_personalizacao_guarda")) &&
    noBanco("piso_de_reversao") === md5(corpo(F1.migration, "piso_de_reversao"))
  const coerente = sql(`SELECT count(*) FROM public.products p WHERE p.option_ids IS DISTINCT FROM
      coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id) FROM public.product_options po WHERE po.product_id = p.id), '{}')`)
  const acls = FUNCOES.filter((f) => acl(f) !== ACL_DO_F3[f])
  confere("revertida: funções idênticas às do F3 e do F1 (md5 do corpo) e com as permissões de antes; option_ids com a definição original; cor da amostra opcional; fora do histórico",
    ok1 && acls.length === 0 && colunaOptionIds() === "uuid[]|true|ARRAY[]::uuid[]" && JSON.parse(estrutura()).regraDaCor === "0" &&
      !naHistoria(F4A.versao) && naHistoria(F3.versao),
    `funções iguais: ${ok1}; permissões diferentes: ${acls.join(", ") || "nenhuma"}; coluna: ${colunaOptionIds()}`)

  // 1b. A lista reconstruída pela fonte de verdade, sem depender da mesma fórmula.
  const reconstruida = listaDe(PROD)
  const divergentes = listasDivergentes()
  const semMudar = tenta(`SELECT public.salvar_produto('${PROD}', '${dados({ vinculos_adicionar: [], vinculos_remover: [] })}'::jsonb, ARRAY['color'])`)
  const depoisDoF3 = listaDe(PROD)
  const desvinculou = tenta(`SELECT public.vincular_opcao('${COR2}', ARRAY[]::uuid[])::text`)
  const semCor2 = listaDe(PROD) + "|" + sql(`SELECT count(*) FROM public.product_options WHERE product_id = '${PROD}' AND option_id = '${COR2}'`)
  confere("revertida: vínculos reconstruídos pela fonte de verdade, inclusive os mudados durante o F4a; as funções do F3 não mudam a lista ao gravar; a vincular_opcao do F1 desvincula certo",
    [...mudancas, desvinculou].every((m) => !m.startsWith("erro")) && reconstruida === esperada && divergentes === "0" && coerente === "0" &&
      semMudar === PROD && depoisDoF3 === esperada && semCor2 === `${EMB}|0`,
    `mudanças e desvínculo sem erro: ${[...mudancas, desvinculou].every((m) => !m.startsWith("erro"))}; lista ${reconstruida === esperada ? "a esperada" : reconstruida}; ` +
      `divergentes ${divergentes}; depois do F3 ${depoisDoF3 === esperada ? "igual" : depoisDoF3}; sem COR2: ${semCor2 === `${EMB}|0`}`)
  const r1 = modoAntigo()
  confere("revertida: o app anterior ao F3 (conjunto inteiro dos vínculos) grava; produto sem configuração recebe a inicial; cor sem amostra é aceita",
    r1 === PROD && semConfiguracao() === "aceito: 5 campos" && corSemAmostra() === "aceita", r1)

  recolocarCamada(F4A)
  const depois = estrutura()
  confere("reaplicada: estrutura idêntica à de antes da reversão (funções, permissões, sem option_ids, com a regra da cor)", depois === antes && naHistoria(F4A.versao), depois)
  const r3 = modoAntigo()
  const semConf = semConfiguracao()
  const cor = corSemAmostra()
  const r4 = diferenca(COR2)
  confere("com o F4a: modo antigo recusado (modo_antigo); produto sem configuração recusado (23502); cor sem amostra recusada (options_cor_obrigatoria); a diferença dos vínculos grava",
    /modo_antigo/.test(r3) && /recusado:.*sem configuração/i.test(semConf) && /options_cor_obrigatoria/.test(cor) &&
      r4 === PROD && sql(`SELECT count(*) FROM public.product_options WHERE product_id = '${PROD}' AND option_id = '${COR2}'`) === "1",
    `${r3} | ${semConf} | ${cor} | ${r4}`)
} finally {
  recolocarCamada(F3)
  recolocarCamada(F4A)
  recolocarCamada(F4B)
  recolocarCamada(O3)
  recolocarCamada(O4)
  sql(`DELETE FROM public.products WHERE category_id = '${CAT}'; DELETE FROM public.categories WHERE id = '${CAT}'; DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da reversão do F4a passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
