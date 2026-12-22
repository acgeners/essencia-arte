#!/usr/bin/env node
// Reversão da descrição do produto (20261228000000_descricao_do_produto), no
// Supabase LOCAL:
//   1. com descrição gravada e sem a declaração de exportação: recusada, nada muda;
//   2. com a declaração: sem a coluna, salvar_produto idêntica à da onda 4 (o corpo
//      do arquivo da migration, por md5), fora do histórico; o app anterior grava
//      (salvar_produto sem a chave da descrição);
//   3. a revogação do SEC-12 fica (handle_new_user continua só como gatilho);
//   4. reaplicada: a coluna, a chave da descrição e o histórico de volta.
// Termina com o banco local igual ao do branch.
//
// Uso: pnpm db:local; node tests/compat/descricao-reversao.mjs
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { ambienteLimpo, confereBancoLocal, psqlArgs, sql } from "../../scripts/banco-local.mjs"
import { CAMADAS_DE_CIMA, naHistoria, recolocarDeCima, retirarCamada } from "../helpers/camada-personalizacao.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"

confereBancoLocal()
const D = CAMADAS_DE_CIMA.find((c) => c.versao === "20261228000000")
if (!naHistoria(D.versao)) throw new Error("A descrição não está aplicada: rode pnpm db:reset.")

/** O corpo de uma função no texto de uma migration (a última definição), como o pg_proc.prosrc. */
function corpo(texto, nome) {
  const i = texto.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`)
  const as = texto.slice(i).match(/\bAS (\$[a-z_]*\$)/)
  const inicio = i + as.index + as[0].length
  return texto.slice(inicio, texto.indexOf(as[1], inicio))
}
const md5 = (t) => execFileSync("md5", ["-q"], { input: t, encoding: "utf8" }).trim()
const O4 = readFileSync("supabase/migrations/20261227000000_padrao_por_categoria.sql", "utf8")
const md5DoBanco = () => sql("SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.salvar_produto(uuid,jsonb,text[],int)'::regprocedure")
const temColuna = () => sql("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'descricao'") === "1"

const resultados = []
function confere(titulo, ok, detalhe = "") {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}${detalhe ? `\n       ${detalhe}` : ""}`)
}

const RODADA = randomUUID().slice(0, 6)
const CAT = randomUUID()
const P = randomUUID()
sql(`INSERT INTO public.categories (id, name, slug) VALUES ('${CAT}', 'Compat descrição ${RODADA}', 'compat-descricao-${RODADA}');
     INSERT INTO public.products (id, category_id, name, base_price, personalizacao, descricao)
       VALUES ('${P}', '${CAT}', 'Compat descrição', 10, public.personalizacao_padrao(), 'Descrição de teste.');`)
try {
  // 1. Recusa com descrição gravada.
  let recusa = ""
  try {
    retirarCamada(D)
  } catch (e) {
    recusa = String(e.message).match(/ERROR:\s+(.*)/)?.[1] ?? String(e.message)
  }
  confere("com descrição gravada e sem a declaração de exportação: recusada, nada muda",
    /Há produtos com descrição/.test(recusa) && temColuna() && naHistoria(D.versao), recusa.slice(0, 160))

  // 2. Com a declaração.
  const r = execFileSync("psql", psqlArgs(), { input: `SET essencia.descricoes_exportadas = 'sim';\n${D.reversao}`, encoding: "utf8", env: ambienteLimpo() })
  confere("com a declaração: sem a coluna, fora do histórico; salvar_produto idêntica à da onda 4 (md5 do arquivo)",
    !temColuna() && !naHistoria(D.versao) && md5DoBanco() === md5(corpo(O4, "salvar_produto")), `${r.trim()} ${md5DoBanco()}`)
  const adm = randomUUID()
  sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data) VALUES ('${adm}', 'compat-descricao-${RODADA}@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}')`)
  sql(sessaoDeTeste(adm))
  const gravou = sql(`SELECT set_config('request.jwt.claims', '{"sub":"${adm}","role":"authenticated","aal":"aal2","session_id":"${adm}"}', false); SET ROLE authenticated;
    SELECT public.salvar_produto('${P}', '{"name": "Compat descrição editado"}'::jsonb, '{}'::text[], 1)::text; RESET ROLE;`).split("\n").filter(Boolean).pop()
  confere("revertida: o app anterior grava (sem a chave da descrição)", gravou === P, gravou)
  confere("a revogação do SEC-12 fica: handle_new_user sem permissão para visitante e cliente",
    sql("SELECT has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE') OR has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')") === "f")
} finally {
  recolocarDeCima()
  sql(`DELETE FROM public.products WHERE category_id = '${CAT}'; DELETE FROM public.categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE email = 'compat-descricao-${RODADA}@teste.invalid';`)
}
// 4. Reaplicada.
confere("reaplicada: a coluna, a chave da descrição e o histórico de volta",
  temColuna() && naHistoria(D.versao) && sql("SELECT pg_get_functiondef('public.salvar_produto(uuid,jsonb,text[],int)'::regprocedure) LIKE '%descricao%'") === "t")

const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações da reversão da descrição passaram (Supabase local).`)
process.exit(ok === resultados.length ? 0 : 1)
