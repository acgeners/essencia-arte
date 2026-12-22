#!/usr/bin/env node
// Reversão da migration do F3 (20261223000000; docs/PROPOSTA-PERSONALIZACAO.md
// §18.7), no Supabase LOCAL:
//   1. revertida: salvar_produto volta idêntica à do F1 (md5 do corpo, mesmas
//      permissões), alterar_vinculos_da_opcao sai, o registro sai do histórico;
//   2. o app anterior ao F3 (o conjunto inteiro dos vínculos) continua gravando;
//   3. reaplicada: salvar_produto idêntica à do F3, a função nova de volta, com
//      as permissões; o app anterior ao F3 também grava sobre o F3.
// O F4b (20261225000000) e o F4a (20261224000000), que ficam por cima do F3, saem antes
// e voltam no fim.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/painel-reversao.mjs
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS, naHistoria, recolocarCamada, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const [F1, F3, F4A, F4B, O3, O4] = CAMADAS
if (!naHistoria(F3.versao)) throw new Error("O F3 não está aplicado: rode pnpm db:reset.")

/** O corpo de salvar_produto (entre as aspas $$) num arquivo de migration. */
function corpo(texto) {
  const i = texto.indexOf("AS $$", texto.indexOf("FUNCTION public.salvar_produto(")) + "AS $$".length
  return texto.slice(i, texto.indexOf("$$;", i))
}
const md5 = (t) => sql(`SELECT md5($c$${t}$c$)`)
const salvar = () => sql(`SELECT md5(prosrc) || '|' || proacl::text FROM pg_proc WHERE proname = 'salvar_produto'`)
const nova = () => sql(`SELECT count(*) || '|' || coalesce(max(proacl::text), '') FROM pg_proc WHERE proname = 'alterar_vinculos_da_opcao'`)
const ACL = "{postgres=X/postgres,authenticated=X/postgres}"

const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

// Uma gravação como a do app anterior ao F3: o conjunto inteiro dos vínculos, como administração.
const ADMIN = randomUUID()
const CAT = randomUUID()
const PROD = randomUUID()
sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${ADMIN}', 'reversao-f3-${ADMIN.slice(0, 6)}@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}');
     INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Reversão F3', 'reversao-f3-${CAT.slice(0, 8)}');
     -- Publicado (com imagem): a reversão da onda 3, que sai antes, recusa produto fora da loja.
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao)
       VALUES ('${PROD}', '${CAT}', 'Produto reversão F3', 10, public.personalizacao_padrao(), ARRAY['imagem-de-teste'], 'publicado');`)
sql(sessaoDeTeste(ADMIN))
const COR = sql("SELECT id FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1")
function gravacaoAntiga(nome) {
  const dados = { name: nome, base_price: 10, production_days_min: 3, production_days_max: 5, category_id: CAT, images: [], vinculos: [COR] }
  try {
    return sql(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;
      SELECT public.salvar_produto('${PROD}', '${JSON.stringify(dados)}'::jsonb, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'shipping'])`).split("\n").pop()
  } catch (e) {
    return `erro: ${String(e.stderr ?? e).slice(0, 160)}`
  }
}

try {
  // A onda 3 e o F4b vêm por cima do F4a, que troca as mesmas funções: saem antes,
  // e o estado "com o F3" é o de antes deles.
  // A onda 4 (por cima da 3) sai antes.
  retirarCamada(O4)
  retirarCamada(O3)
  retirarCamada(F4B)
  retirarCamada(F4A)
  const comF3 = salvar()
  retirarCamada(F3)
  const [m1, acl1] = salvar().split("|")
  confere("revertida: salvar_produto idêntica à do F1 (md5 do corpo e permissões), sem alterar_vinculos_da_opcao, fora do histórico",
    m1 === md5(corpo(F1.migration)) && acl1 === ACL && nova() === "0|" && !naHistoria(F3.versao) && naHistoria(F1.versao),
    `${m1} (F1 ${md5(corpo(F1.migration))}) | função nova: ${nova()}`)
  const r1 = gravacaoAntiga("Produto reversão F3 (antes do F3)")
  confere("revertida: a gravação do app anterior ao F3 (conjunto inteiro) funciona",
    r1 === PROD && sql(`SELECT count(*) FROM public.product_options WHERE product_id = '${PROD}' AND option_id = '${COR}'`) === "1", r1)

  recolocarCamada(F3)
  const [m3, acl3] = salvar().split("|")
  confere("reaplicada: salvar_produto idêntica à do F3, alterar_vinculos_da_opcao de volta (só autenticados, com a verificação de administração dentro)",
    m3 === md5(corpo(F3.migration)) && `${m3}|${acl3}` === comF3 && acl3 === ACL && nova() === `1|${ACL}` && naHistoria(F3.versao),
    `${m3} | função nova: ${nova()}`)
  const r3 = gravacaoAntiga("Produto reversão F3 (com o F3)")
  confere("com o F3: a gravação do app anterior ao F3 continua funcionando (e sobe a versão)",
    r3 === PROD && sql(`SELECT name FROM public.products WHERE id = '${PROD}'`) === "Produto reversão F3 (com o F3)", r3)
} finally {
  recolocarCamada(F3)
  recolocarCamada(F4A)
  recolocarCamada(F4B)
  recolocarCamada(O3)
  recolocarCamada(O4)
  sql(`DELETE FROM public.products WHERE id = '${PROD}'; DELETE FROM public.categories WHERE id = '${CAT}'; DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da reversão do F3 passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
