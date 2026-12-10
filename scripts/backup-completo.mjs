#!/usr/bin/env node
// Backup lógico completo do projeto Supabase, só com leituras.
//
//   pnpm backup:completo           produção (senha do banco no Chaveiro do macOS)
//   pnpm backup:completo --local   ensaio no Supabase local de testes (dados fictícios)
//
// O que entra (pasta ../backups/completo-<ambiente>-<data>, fora do repositório):
//   roles.sql            papéis próprios (sem senhas), como a CLI da Supabase faz
//   schema.sql           esquema de public e esquemas próprios: tabelas, funções,
//                        gatilhos, RLS, permissões (sem auth/storage, que a
//                        plataforma mantém)
//   data.sql             dados de todos os esquemas, inclusive auth (contas e
//                        identidades) e storage (buckets e metadados dos arquivos)
//   historico-*.sql      histórico de migrations (supabase_migrations)
//   permissoes.sql       permissões exatas dos papéis da API (anon, authenticated,
//                        service_role, PUBLIC) em public. Necessário: o pg_dump grava
//                        as permissões em relação ao padrão do Postgres, mas um
//                        projeto Supabase novo dá EXECUTE a anon/authenticated em
//                        toda função criada em public; sem este arquivo, a
//                        restauração deixaria visitantes chamarem
//                        create_order_from_cart (conferido no ensaio de 2026-12-10).
//   storage/             os arquivos do Storage (o banco só guarda os metadados)
//   config/*.json        configurações que não estão no banco (Auth, PostgREST,
//                        Postgres, rede, SSL, projeto). Só em produção.
//   contagens.json       linhas por tabela, lidas do banco na hora
//   MANIFESTO.json       sha256 de cada arquivo, versões e o resultado da validação
//
// Os comandos de dump são os da própria CLI (`supabase db dump --dry-run`, com
// as mesmas exclusões e filtros que a Supabase usa para restaurar), executados
// com o pg_dump local. A senha vai só no ambiente do processo: nunca em
// argumentos, arquivos ou logs.
//
// Produção: a senha do banco fica no Chaveiro do macOS (ver README, "Backup").
// O endereço vem de supabase/.temp/pooler-url (Session pooler, IPv4).
//
// O backup tem dados pessoais (clientes, endereços, contas de login com o hash
// das senhas): a pasta é criada só para o seu usuário (700) e cada arquivo 600.
// Guardar em disco criptografado (FileVault) e nunca versionar ou compartilhar.

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve, isAbsolute } from "node:path"

const local = process.argv.includes("--local")
const ambiente = local ? "local" : "producao"
const raizRepo = resolve(".")
const destinoBase = resolve("..", "backups")
const carimbo = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")
const pasta = join(destinoBase, `completo-${ambiente}-${carimbo}`)
const dentroDoRepo = (p) => {
  const r = relative(raizRepo, p)
  return !r.startsWith("..") && !isAbsolute(r)
}
if (dentroDoRepo(pasta)) falha("a pasta de destino está dentro do repositório.")

// --- conexão --------------------------------------------------------------
const env = carregarEnvLocal()
let pg // variáveis PG* para o pg_dump/psql (a senha só aqui)
let api // { url, chaveServico } da API do projeto (Storage)
if (local) {
  const { confereBancoLocal } = await import("./banco-local.mjs")
  confereBancoLocal()
  pg = { PGHOST: "127.0.0.1", PGHOSTADDR: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres", PGDATABASE: "postgres" }
  const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
  api = { url: status.API_URL, chaveServico: status.SERVICE_ROLE_KEY }
} else {
  const pooler = new URL(readFileSync("supabase/.temp/pooler-url", "utf8").trim())
  const senha = lerSenhaDoChaveiro()
  pg = {
    PGHOST: pooler.hostname,
    PGPORT: pooler.port || "5432",
    PGUSER: decodeURIComponent(pooler.username),
    PGPASSWORD: senha,
    PGDATABASE: pooler.pathname.slice(1) || "postgres",
    PGSSLMODE: "require",
  }
  api = { url: env.NEXT_PUBLIC_SUPABASE_URL, chaveServico: env.SUPABASE_SERVICE_ROLE_KEY }
  if (!api.url || !api.chaveServico || !env.SUPABASE_ACCESS_TOKEN) {
    falha("faltam NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_ACCESS_TOKEN no .env.local.")
  }
}
const ambientePg = { ...semVariaveisPG(process.env), ...pg }
const psql = (consulta) =>
  execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", consulta], {
    encoding: "utf8",
    env: ambientePg,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim()

try {
  psql("SELECT 1")
} catch (err) {
  falha("não foi possível conectar ao banco: " + limpar(String(err.stderr || err.message)))
}

mkdirSync(pasta, { recursive: true, mode: 0o700 })
chmodSync(destinoBase, 0o700)
chmodSync(pasta, 0o700)
console.log(`Backup ${ambiente} em ${pasta}`)

// --- 1. dumps pelos comandos da CLI -----------------------------------------
const dumps = [
  ["roles.sql", ["--role-only"]],
  ["schema.sql", []],
  // As duas exclusões são as da documentação da Supabase (tabelas internas de vetores,
  // que não podem ser restauradas pelo papel postgres).
  ["data.sql", ["--data-only", "--use-copy", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes"]],
  ["historico-schema.sql", ["--schema", "supabase_migrations"]],
  ["historico-dados.sql", ["--schema", "supabase_migrations", "--data-only", "--use-copy"]],
]
for (const [arquivo, flags] of dumps) {
  const script = scriptDaCli(flags)
  const saida = execFileSync("bash", ["-c", script], {
    encoding: "utf8",
    env: ambientePg,
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  })
  gravar(arquivo, saida)
  console.log(`  ${arquivo}: ${(Buffer.byteLength(saida) / 1024).toFixed(1)} KB`)
}

// --- 1b. permissões exatas dos papéis da API ---------------------------------
const PAPEIS = "('anon', 'authenticated', 'service_role')"
const permissoes = psql(`SET search_path = pg_catalog;
  WITH alvo AS (
    SELECT format('TABLE %s', c.oid::regclass) AS obj, coalesce(c.relacl, acldefault('r', c.relowner)) AS acl
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p', 'f')
    UNION ALL
    SELECT format('SEQUENCE %s', c.oid::regclass), coalesce(c.relacl, acldefault('s', c.relowner))
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'S'
    UNION ALL
    SELECT format('FUNCTION %s', p.oid::regprocedure), coalesce(p.proacl, acldefault('f', p.proowner))
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
  )
  SELECT string_agg(linha, E'\n' ORDER BY obj, ordem, linha) FROM (
    SELECT obj, 0 AS ordem, format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role;', obj) AS linha FROM alvo
    UNION ALL
    SELECT a.obj, 1, format('GRANT %s ON %s TO %s;', e.privilege_type, a.obj,
             CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END)
      FROM alvo a
     CROSS JOIN LATERAL aclexplode(a.acl) e
      LEFT JOIN pg_roles r ON r.oid = e.grantee
     WHERE e.grantee = 0 OR r.rolname IN ${PAPEIS}
  ) x`)
gravar(
  "permissoes.sql",
  "-- Permissões exatas dos papéis da API em public, no momento do backup.\n" +
    "-- Aplicar DEPOIS de roles.sql, schema.sql e data.sql (ver README, \"Backup completo\").\n" +
    permissoes + "\n"
)

// --- 2. contagens do banco, para conferir o data.sql -----------------------
const EXCLUIDOS = /^(information_schema|pg_.*|graphql|graphql_public|pgsodium|pgsodium_masks|pgtle|repack|tiger|tiger_data|timescaledb_.*|_timescaledb_.*|topology|vault|etl|extensions|pgbouncer|realtime|supabase_migrations|_analytics|_realtime|_supavisor)$/
const TABELAS_EXCLUIDAS = new Set([
  "auth.schema_migrations",
  "storage.migrations",
  "supabase_functions.migrations",
  "storage.buckets_vectors",
  "storage.vector_indexes",
])
const tabelas = psql(
  "SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' ORDER BY 1"
)
  .split("\n")
  .filter(Boolean)
  .filter((t) => !EXCLUIDOS.test(t.split(".")[0]) && !TABELAS_EXCLUIDAS.has(t))
const contagens = {}
for (const t of tabelas) {
  const [s, n] = t.split(".")
  contagens[t] = Number(psql(`SELECT count(*) FROM "${s}"."${n}"`))
}
contagens["supabase_migrations.schema_migrations"] = Number(psql("SELECT count(*) FROM supabase_migrations.schema_migrations"))
gravar("contagens.json", JSON.stringify(contagens, null, 2))

// --- 3. arquivos do Storage --------------------------------------------------
const objetos = JSON.parse(
  psql(
    "SELECT coalesce(json_agg(json_build_object('bucket', bucket_id, 'nome', name, 'tamanho', (metadata->>'size')::bigint) ORDER BY bucket_id, name), '[]') FROM storage.objects"
  )
)
const storage = []
for (const o of objetos) {
  const caminho = o.nome.split("/").map(encodeURIComponent).join("/")
  const r = await fetch(`${api.url}/storage/v1/object/authenticated/${encodeURIComponent(o.bucket)}/${caminho}`, {
    headers: { Authorization: `Bearer ${api.chaveServico}`, apikey: api.chaveServico },
  })
  if (!r.ok) falha(`Storage: não foi possível baixar ${o.bucket}/${o.nome} (HTTP ${r.status}).`)
  const bytes = Buffer.from(await r.arrayBuffer())
  gravar(join("storage", o.bucket, o.nome), bytes)
  storage.push({ ...o, baixado: bytes.length, sha256: sha256(bytes) })
}
gravar("storage.json", JSON.stringify(storage, null, 2))
console.log(`  storage: ${storage.length} arquivo(s)`)

// --- 4. configurações fora do banco (só produção) ---------------------------
const configs = {}
if (!local) {
  const ref = new URL(api.url).hostname.split(".")[0]
  const caminhos = {
    projeto: "",
    auth: "/config/auth",
    postgrest: "/postgrest",
    postgres: "/config/database/postgres",
    storage: "/config/storage",
    rede: "/network-restrictions",
    ssl: "/ssl-enforcement",
  }
  for (const [nome, sufixo] of Object.entries(caminhos)) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${sufixo}`, {
      headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}` },
    })
    configs[nome] = r.status
    if (r.ok) gravar(join("config", `${nome}.json`), JSON.stringify(await r.json(), null, 2))
  }
}

// --- 5. validação ------------------------------------------------------------
const problemas = []
const noDump = contarLinhasCopy(readFileSync(join(pasta, "data.sql"), "utf8"))
const noHistorico = contarLinhasCopy(readFileSync(join(pasta, "historico-dados.sql"), "utf8"))
for (const [t, n] of Object.entries(contagens)) {
  const obtido = t.startsWith("supabase_migrations.") ? noHistorico[t] ?? 0 : noDump[t] ?? 0
  if (obtido !== n) problemas.push(`${t}: ${n} linhas no banco, ${obtido} no backup`)
}
for (const o of storage) {
  if (o.tamanho != null && o.tamanho !== o.baixado) problemas.push(`storage ${o.bucket}/${o.nome}: tamanho diferente`)
}
for (const [arquivo] of dumps) {
  if (statSync(join(pasta, arquivo)).size === 0) problemas.push(`${arquivo} vazio`)
}
for (const [nome, status] of Object.entries(configs)) {
  if (status !== 200) problemas.push(`config ${nome}: HTTP ${status}`)
}
const schema = readFileSync(join(pasta, "schema.sql"), "utf8")
const objetosNoBanco = {
  funcoes: Number(psql("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'")),
  gatilhos: Number(psql("SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal")),
  policies: Number(psql("SELECT count(*) FROM pg_policies WHERE schemaname = 'public'")),
}
const objetosNoSchema = {
  funcoes: (schema.match(/^CREATE OR REPLACE FUNCTION "public"\./gm) ?? []).length,
  gatilhos: (schema.match(/^CREATE OR REPLACE TRIGGER /gm) ?? []).length,
  policies: (schema.match(/^CREATE POLICY /gm) ?? []).length,
}
for (const k of Object.keys(objetosNoBanco)) {
  if (objetosNoBanco[k] !== objetosNoSchema[k]) problemas.push(`schema.sql: ${objetosNoSchema[k]} ${k}, banco tem ${objetosNoBanco[k]}`)
}
const segredosNoVault = Number(psql("SELECT count(*) FROM vault.secrets"))
if (segredosNoVault > 0) problemas.push(`há ${segredosNoVault} segredo(s) no Vault: a chave raiz não vai no backup (ver documentação da Supabase)`)

const arquivos = listar(pasta).filter((f) => f !== "MANIFESTO.json")
const manifesto = {
  ambiente,
  criado_em: new Date().toISOString(),
  banco: psql("SELECT version()"),
  extensoes: psql("SELECT string_agg(extname || ' ' || extversion, ', ' ORDER BY extname) FROM pg_extension"),
  migrations: psql("SELECT string_agg(version, ',' ORDER BY version) FROM supabase_migrations.schema_migrations"),
  objetos_public: objetosNoBanco,
  segredos_no_vault: segredosNoVault,
  configuracoes: configs,
  arquivos: Object.fromEntries(arquivos.map((f) => [f, sha256(readFileSync(join(pasta, f)))])),
  validacao: problemas.length ? problemas : "ok",
}
gravar("MANIFESTO.json", JSON.stringify(manifesto, null, 2))

const totalLinhas = Object.values(contagens).reduce((a, b) => a + b, 0)
console.log(`  ${Object.keys(contagens).length} tabelas, ${totalLinhas} linhas conferidas contra o banco`)
console.log(`  objetos em public: ${objetosNoBanco.funcoes} funções, ${objetosNoBanco.gatilhos} gatilhos, ${objetosNoBanco.policies} policies`)
if (problemas.length) {
  console.error("\nVALIDAÇÃO FALHOU:\n  " + problemas.join("\n  "))
  process.exit(1)
}
console.log("\nBackup completo e conferido. Guarde a pasta em local seguro; ela tem dados pessoais.")

// --- auxiliares ----------------------------------------------------------------
function scriptDaCli(flags) {
  // Endereço fictício: o --dry-run não conecta. A senha real nunca passa por aqui.
  const script = execFileSync(
    "supabase",
    ["db", "dump", "--db-url", "postgresql://u:p@192.0.2.1:5432/postgres", "--dry-run", ...flags],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  )
  const corpo = script.slice(script.indexOf("#!/usr/bin/env bash"))
  if (!corpo.includes("pg_dump")) falha("a CLI não devolveu o script de dump.")
  // As variáveis de conexão vêm do ambiente deste processo (export PG* removidos).
  return corpo.replace(/^export PG[A-Z]+=.*$/gm, "")
}

function contarLinhasCopy(sql) {
  const contagem = {}
  let atual = null
  for (const linha of sql.split("\n")) {
    if (atual) {
      if (linha === "\\.") atual = null
      else contagem[atual]++
      continue
    }
    const m = linha.match(/^COPY "([^"]+)"\."([^"]+)" .* FROM stdin;$/)
    if (m) {
      atual = `${m[1]}.${m[2]}`
      contagem[atual] = 0
    }
  }
  return contagem
}

function gravar(nome, conteudo) {
  const caminho = join(pasta, nome)
  mkdirSync(dirname(caminho), { recursive: true, mode: 0o700 })
  writeFileSync(caminho, conteudo, { mode: 0o600 })
  chmodSync(caminho, 0o600)
}

function listar(dir, base = dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? listar(p, base) : [relative(base, p)]
  })
}

function sha256(dados) {
  return createHash("sha256").update(dados).digest("hex")
}

function lerSenhaDoChaveiro() {
  try {
    return execFileSync("security", ["find-generic-password", "-s", "essencia-arte-banco", "-a", "postgres", "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).replace(/\n$/, "")
  } catch {
    falha(
      "senha do banco não encontrada no Chaveiro (serviço essencia-arte-banco, conta postgres). " +
        "Veja README, \"Backup completo\", para cadastrá-la."
    )
  }
}

function semVariaveisPG(e) {
  return Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("PG")))
}

function carregarEnvLocal() {
  if (!existsSync(".env.local")) return {}
  const vars = {}
  for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
  return vars
}

function limpar(texto) {
  // Nunca repassar a senha, caso ela apareça numa mensagem de erro.
  return pg?.PGPASSWORD ? texto.split(pg.PGPASSWORD).join("<senha>") : texto
}

function falha(mensagem) {
  console.error(`ERRO: ${limpar(mensagem)}`)
  process.exit(1)
}
