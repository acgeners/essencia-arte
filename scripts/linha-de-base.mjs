#!/usr/bin/env node
// Linha de base da produção, só com leituras, para comparar antes e depois de
// uma operação (atualização do Postgres, migration):
//
//   pnpm linha-de-base                      grava ../backups/linha-de-base-<data>.json
//   pnpm linha-de-base --comparar <arquivo> grava uma nova e mostra o que mudou
//
// Registra versão e extensões, impressão digital do esquema (funções, gatilhos,
// policies, permissões, colunas, restrições, RLS), histórico de migrations,
// contagem e checksum dos dados de cada tabela, contas do Auth, arquivos do
// Storage e a resposta das páginas públicas. As consultas vão pela Management
// API numa transação somente leitura (SET TRANSACTION READ ONLY ... ROLLBACK):
// não precisa da senha do banco e não grava nada.
//
// O arquivo não tem dados pessoais (só contagens e hashes), mas fica fora do
// repositório, junto dos backups.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { arquivoNovo } from "./arquivo-novo.mjs"

const env = carregarEnvLocal()
const token = env.SUPABASE_ACCESS_TOKEN
const urlProjeto = env.NEXT_PUBLIC_SUPABASE_URL
const SITE = "https://essencia-arte.vercel.app"
if (!token || !urlProjeto) falha("faltam SUPABASE_ACCESS_TOKEN e/ou NEXT_PUBLIC_SUPABASE_URL no .env.local.")
const ref = new URL(urlProjeto).hostname.split(".")[0]

const args = process.argv.slice(2)
const comparar = args.includes("--comparar") ? args[args.indexOf("--comparar") + 1] : null

async function leitura(sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: `BEGIN; SET TRANSACTION READ ONLY;\n${sql};\nROLLBACK;` }),
  })
  const corpo = await r.json()
  if (!r.ok || !Array.isArray(corpo)) falha(`consulta falhou: ${JSON.stringify(corpo).slice(0, 300)}`)
  return corpo[0]?.r
}
async function api(caminho) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${caminho}`, { headers: { Authorization: `Bearer ${token}` } })
  return r.ok ? r.json() : { erro: r.status }
}

const projeto = await api("")
const base = {
  criado_em: new Date().toISOString(),
  projeto: { status: projeto.status, versao: projeto.database?.version, motor: projeto.database?.postgres_engine },
  banco: await leitura(`SELECT json_build_object(
    'versao', version(),
    'extensoes', (SELECT json_object_agg(extname, extversion ORDER BY extname) FROM pg_extension),
    'configuracoes', (SELECT json_object_agg(name, setting ORDER BY name) FROM pg_settings
       WHERE name IN ('server_version', 'session_preload_libraries', 'shared_preload_libraries', 'supautils.hint_roles', 'timezone'))
  ) AS r`),
  migrations: await leitura(`SELECT json_agg(version ORDER BY version) AS r FROM supabase_migrations.schema_migrations`),
  esquema: await leitura(`SELECT json_build_object(
    'funcoes', (SELECT json_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) ORDER BY p.oid::regprocedure::text)
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'),
    'permissoes_funcoes', (SELECT json_object_agg(p.oid::regprocedure::text, coalesce(p.proacl::text, 'padrao') ORDER BY p.oid::regprocedure::text)
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'),
    'gatilhos', (SELECT coalesce(json_object_agg(c.relname || '.' || t.tgname, md5(pg_get_triggerdef(t.oid)) ORDER BY c.relname, t.tgname), '{}')
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND NOT t.tgisinternal),
    'policies', (SELECT json_object_agg(tablename || '.' || policyname,
       md5(cmd || roles::text || coalesce(qual, '') || coalesce(with_check, '')) ORDER BY tablename, policyname) FROM pg_policies WHERE schemaname = 'public'),
    'rls', (SELECT json_object_agg(relname, relrowsecurity ORDER BY relname)
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind = 'r'),
    'permissoes_tabelas', (SELECT json_object_agg(relname, coalesce(relacl::text, 'padrao') ORDER BY relname)
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind IN ('r', 'S')),
    'colunas', (SELECT md5(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || coalesce(column_default, '') || ':' || is_nullable, ',' ORDER BY table_name, ordinal_position))
       FROM information_schema.columns WHERE table_schema = 'public'),
    'restricoes', (SELECT md5(string_agg(conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname))
       FROM pg_constraint WHERE connamespace = 'public'::regnamespace)
  ) AS r`),
}

// Dados: contagem e checksum (md5 das linhas em ordem) de cada tabela de public,
// mais contagens de auth e storage.
const tabelas = await leitura(`SELECT json_agg(relname ORDER BY relname) AS r FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind = 'r'`)
const partes = tabelas.map(
  (t) => `'${t}', (SELECT json_build_object('linhas', count(*), 'md5', md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), ''))) FROM public."${t}" x)`
)
base.dados = await leitura(`SELECT json_build_object(${partes.join(",\n")}) AS r`)
base.auth_storage = await leitura(`SELECT json_build_object(
  'contas', (SELECT count(*) FROM auth.users),
  'contas_admin', (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'role' = 'admin'),
  'contas_md5', (SELECT md5(coalesce(string_agg(id::text || coalesce(encrypted_password, ''), ',' ORDER BY id), '')) FROM auth.users),
  'identidades', (SELECT count(*) FROM auth.identities),
  'buckets', (SELECT json_object_agg(id, public ORDER BY id) FROM storage.buckets),
  'arquivos', (SELECT count(*) FROM storage.objects),
  'bytes', (SELECT coalesce(sum((metadata->>'size')::bigint), 0) FROM storage.objects)
) AS r`)

// Páginas públicas (só GET).
base.site = {}
for (const p of ["/", "/pedido/novo", "/pedido/acompanhar", "/busca?q=caneta", "/login", "/api/keep-alive", "/admin"]) {
  const r = await fetch(SITE + p, { redirect: "manual" })
  base.site[p] = r.status + (r.headers.get("location") ? ` → ${new URL(r.headers.get("location"), SITE).pathname}` : "")
}

const pasta = resolve("..", "backups")
mkdirSync(pasta, { recursive: true, mode: 0o700 })
// Nome com segundos, e nunca por cima de um arquivo existente nem da referência
// da comparação (HIG-17: no mesmo minuto, a comparação sobrescrevia a referência
// e comparava o arquivo com ele mesmo). "wx": recusa gravar se o arquivo existir.
const referencia = comparar ? resolve(comparar) : null
if (referencia) readFileSync(referencia, "utf8") // a referência tem de existir antes de gravar a nova
const arquivo = arquivoNovo(pasta, "linha-de-base", base.criado_em, { referencia })
writeFileSync(arquivo, JSON.stringify(base, null, 2), { mode: 0o600, flag: "wx" })
chmodSync(arquivo, 0o600)
console.log(`Linha de base gravada em ${arquivo}`)
console.log(`  ${base.banco.versao.slice(0, 32)} | ${base.migrations.length} migrations | ${Object.keys(base.esquema.funcoes).length} funções | ${Object.keys(base.esquema.policies).length} policies | ${Object.keys(base.dados).length} tabelas | ${base.auth_storage.contas} contas | ${base.auth_storage.arquivos} arquivos no Storage`)

if (comparar) {
  const antes = JSON.parse(readFileSync(comparar, "utf8"))
  const diferencas = []
  const visitar = (a, b, caminho) => {
    if (caminho === "criado_em") return
    if (typeof a === "object" && a && typeof b === "object" && b) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) visitar(a[k], b[k], caminho ? `${caminho}.${k}` : k)
    } else if (JSON.stringify(a) !== JSON.stringify(b)) {
      diferencas.push(`${caminho}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`)
    }
  }
  visitar(antes, base, "")
  console.log(diferencas.length ? `\nMudou em relação a ${comparar}:\n  ` + diferencas.join("\n  ") : `\nNada mudou em relação a ${comparar}.`)
}

function carregarEnvLocal() {
  const vars = { ...process.env }
  if (!existsSync(".env.local")) return vars
  for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !(m[1] in process.env)) vars[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
  return vars
}

function falha(mensagem) {
  console.error(`ERRO: ${mensagem}`)
  process.exit(1)
}
