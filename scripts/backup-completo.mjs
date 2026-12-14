#!/usr/bin/env node
// Backup lógico completo do projeto Supabase, só com leituras.
//
//   pnpm backup:completo           produção (senha do banco no Chaveiro do macOS)
//   pnpm backup:completo --local   ensaio no Supabase local de testes (dados fictícios)
//
// Pasta nova a cada execução: ../backups/completo-<ambiente>-<data-hora>, fora do
// repositório, só para o seu usuário (pasta 700, arquivos 600). Conteúdo:
//   roles.sql            papéis próprios (sem senhas), como a CLI da Supabase faz
//   schema.sql           esquema de public e esquemas próprios: tabelas, funções,
//                        gatilhos, RLS, permissões (sem auth/storage, que a
//                        plataforma mantém)
//   data.sql             dados de todos os esquemas, inclusive auth (contas e
//                        identidades) e storage (buckets e metadados dos arquivos)
//   historico-*.sql      histórico de migrations (supabase_migrations)
//   gerenciados.sql      o que o projeto criou em esquemas que o dump exclui: o
//                        gatilho on_auth_user_created (auth.users → customers) e
//                        as tabelas da publicação do realtime
//   permissoes.sql       permissões exatas dos papéis da API (anon, authenticated,
//                        service_role, PUBLIC) em public, inclusive por coluna.
//                        Necessário: um projeto Supabase novo dá EXECUTE a
//                        anon/authenticated em toda função criada em public, e o
//                        pg_dump não emite o REVOKE (SEC-14)
//   storage/             os arquivos do Storage (o banco só guarda os metadados)
//   config/*.json        configurações que não estão no banco (Auth, PostgREST,
//                        Postgres, rede, SSL, projeto). Só em produção.
//   contagens.json       linhas por tabela, lidas do banco na hora
//   MANIFESTO.json       sha256 de cada arquivo, impressão digital do banco e o
//                        resultado da validação (integridade e cobertura). A
//                        capacidade de recuperação se confere com
//                        `pnpm backup:restaurar-local <pasta>`.
//
// Os comandos de dump são os da própria CLI (`supabase db dump --dry-run`, com
// as mesmas exclusões e filtros que a Supabase usa), executados com o pg_dump
// local. A senha vai só no ambiente do processo: nunca em argumentos, arquivos
// ou mensagens (erros passam por um filtro que a remove).
//
// O backup tem dados pessoais (clientes, endereços, contas com o hash das
// senhas) e segredos de configuração: guardar em disco criptografado (FileVault)
// e nunca versionar ou compartilhar.

import { execFileSync } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { SQL_IMPRESSAO } from "./impressao-banco.mjs"

const local = process.argv.includes("--local")
// Papéis da plataforma que o postgres não pode alterar (supautils.reserved_roles).
const RESERVADOS = /^ALTER ROLE "(supabase_[a-z_]+|dashboard_user|pgbouncer|pgsodium_[a-z]+|cli_login_[a-z_]+|authenticator_[a-z_]+)" .*$/gm
const ambiente = local ? "local" : "producao"
let pg // variáveis PG* para o pg_dump/psql (a senha só aqui)

try {
  await principal()
} catch (err) {
  falha(err?.stderr ? String(err.stderr) : err?.message ?? String(err))
}

async function principal() {
  const raizRepo = resolve(".")
  const destinoBase = resolve("..", "backups")
  const dentroDoRepo = (p) => {
    const r = relative(raizRepo, p)
    return !r.startsWith("..") && !isAbsolute(r)
  }
  const carimbo = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")
  const pasta = join(destinoBase, `completo-${ambiente}-${carimbo}-${randomBytes(2).toString("hex")}`)
  if (dentroDoRepo(pasta)) falha("a pasta de destino está dentro do repositório.")

  // --- conexão ------------------------------------------------------------
  const env = carregarEnvLocal()
  let api // { url, chaveServico } da API do projeto (Storage)
  if (local) {
    const { confereBancoLocal } = await import("./banco-local.mjs")
    confereBancoLocal()
    pg = { PGHOST: "127.0.0.1", PGHOSTADDR: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres", PGDATABASE: "postgres" }
    const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
    api = { url: status.API_URL, chaveServico: status.SERVICE_ROLE_KEY }
  } else {
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_ACCESS_TOKEN) {
      falha("faltam NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_ACCESS_TOKEN no .env.local.")
    }
    const pooler = new URL(readFileSync("supabase/.temp/pooler-url", "utf8").trim())
    // O pooler, a API e o projeto vinculado têm de ser o mesmo projeto.
    const refApi = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]
    const refLink = readFileSync("supabase/.temp/project-ref", "utf8").trim()
    const refPooler = decodeURIComponent(pooler.username).replace(/^postgres\./, "")
    if (refApi !== refLink || refApi !== refPooler) {
      falha(`projetos diferentes: API ${refApi}, vinculado ${refLink}, pooler ${refPooler}.`)
    }
    pg = {
      PGHOST: pooler.hostname,
      PGPORT: pooler.port || "5432",
      PGUSER: `postgres.${refApi}`,
      PGPASSWORD: lerSenhaDoChaveiro(),
      PGDATABASE: pooler.pathname.slice(1) || "postgres",
      PGSSLMODE: "require",
    }
    api = { url: env.NEXT_PUBLIC_SUPABASE_URL, chaveServico: env.SUPABASE_SERVICE_ROLE_KEY, ref: refApi, token: env.SUPABASE_ACCESS_TOKEN }
  }
  const ambientePg = { ...semVariaveisPG(process.env), ...pg }
  const psql = (consulta) =>
    execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", consulta], {
      encoding: "utf8",
      env: ambientePg,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim()
  psql("SELECT 1")

  mkdirSync(destinoBase, { recursive: true, mode: 0o700 })
  chmodSync(destinoBase, 0o700)
  mkdirSync(pasta, { mode: 0o700 }) // falha se já existir: cada backup numa pasta nova
  const gravar = (nome, conteudo) => {
    const caminho = resolve(pasta, nome)
    if (!caminho.startsWith(pasta + sep)) falha(`caminho fora da pasta do backup: ${nome}`)
    mkdirSync(dirname(caminho), { recursive: true, mode: 0o700 })
    writeFileSync(caminho, conteudo, { mode: 0o600, flag: "wx" })
    chmodSync(caminho, 0o600)
  }
  console.log(`Backup ${ambiente} em ${pasta}`)

  // --- 1. dumps pelos comandos da CLI ---------------------------------------
  const dumps = [
    ["roles.sql", ["--role-only"]],
    ["schema.sql", []],
    // As duas exclusões são as da documentação da Supabase (tabelas internas de
    // vetores, que não podem ser restauradas pelo papel postgres).
    // Os dados de origem das compras e o contador de recusas (item 39b) ficam
    // FORA do backup: são efêmeros (72 h e 7 dias) e não podem sobreviver à
    // retenção numa cópia guardada; restaurados, os limites recomeçam do zero.
    ["data.sql", ["--data-only", "--use-copy", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes",
      "-x", "public.compras_por_origem", "-x", "public.recusas_por_limite"]],
    ["historico-schema.sql", ["--schema", "supabase_migrations"]],
    ["historico-dados.sql", ["--schema", "supabase_migrations", "--data-only", "--use-copy"]],
  ]
  const comentados = []
  for (const [arquivo, flags] of dumps) {
    let saida = execFileSync("bash", ["-c", scriptDaCli(flags)], {
      encoding: "utf8",
      env: ambientePg,
      maxBuffer: 1024 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    })
    if (arquivo === "roles.sql") {
      // A CLI mantém os ajustes (ex.: statement_timeout) de papéis reservados da
      // plataforma, como supabase_admin. Um projeto novo já os traz, e o papel
      // postgres não pode alterá-los ("reserved role"): a restauração falharia no
      // primeiro arquivo. Ficam comentados, como a documentação da Supabase orienta.
      saida = saida.replace(RESERVADOS, (linha) => {
        comentados.push(linha.trim())
        return `-- reservado da plataforma, não restaurável: ${linha}`
      })
    }
    gravar(arquivo, saida)
    console.log(`  ${arquivo}: ${(Buffer.byteLength(saida) / 1024).toFixed(1)} KB`)
  }

  // --- 2. o que o projeto criou em esquemas que o dump exclui ---------------
  // A rotina agendada do pg_cron (item 39b): o dump cria a extensão, mas não os
  // jobs (cron.job fica fora dos dados); são recriados com cron.schedule.
  const temCron = psql("SELECT (to_regclass('cron.job') IS NOT NULL)::text") === "true"
  const rotinas = temCron
    ? psql(`SELECT coalesce(string_agg(format('SELECT cron.schedule(%L, %L, %L);', jobname, schedule, command), E'\\n' ORDER BY jobname), '') FROM cron.job`)
    : ""
  const gerenciados = psql(`SET search_path = pg_catalog;
    SELECT coalesce(string_agg(stmt, E'\\n\\n' ORDER BY ordem, stmt), '') FROM (
      SELECT 1 AS ordem,
             format('DROP TRIGGER IF EXISTS %I ON %s;', t.tgname, c.oid::regclass) || E'\\n' || pg_get_triggerdef(t.oid) || ';' AS stmt
        FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace pn ON pn.oid = p.pronamespace
       WHERE NOT t.tgisinternal AND n.nspname <> 'public' AND pn.nspname = 'public'
      UNION ALL
      SELECT 2, format('ALTER PUBLICATION supabase_realtime SET TABLE %s;', tabelas)
        FROM (SELECT string_agg(format('%I.%I', schemaname, tablename), ', ' ORDER BY tablename) AS tabelas
                FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public') x
       WHERE tabelas IS NOT NULL
    ) s`)
  gravar(
    "gerenciados.sql",
    "-- O que o projeto criou em esquemas que o dump exclui (auth, realtime).\n" +
      "-- Aplicar depois de schema.sql e data.sql (ver README, \"Backup completo\").\n" +
      (gerenciados ? gerenciados + "\n" : "-- (nada)\n") +
      (rotinas ? "\n-- Rotinas agendadas (pg_cron)\n" + rotinas + "\n" : "")
  )

  // --- 3. permissões exatas dos papéis da API (tabelas, colunas, funções) ---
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
    SELECT string_agg(linha, E'\\n' ORDER BY obj, ordem, linha) FROM (
      -- o REVOKE na tabela também revoga as permissões por coluna; elas voltam abaixo
      SELECT obj, 0 AS ordem, format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role;', obj) AS linha FROM alvo
      UNION ALL
      SELECT a.obj, 1, format('GRANT %s ON %s TO %s;', e.privilege_type, a.obj,
               CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END)
        FROM alvo a CROSS JOIN LATERAL aclexplode(a.acl) e LEFT JOIN pg_roles r ON r.oid = e.grantee
       WHERE e.grantee = 0 OR r.rolname IN ${PAPEIS}
      UNION ALL
      SELECT format('TABLE %s', c.oid::regclass), 2, format('GRANT %s (%I) ON TABLE %s TO %s;', e.privilege_type, at.attname, c.oid::regclass,
               CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END)
        FROM pg_attribute at JOIN pg_class c ON c.oid = at.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(at.attacl) e LEFT JOIN pg_roles r ON r.oid = e.grantee
       WHERE n.nspname = 'public' AND at.attnum > 0 AND NOT at.attisdropped AND at.attacl IS NOT NULL
         AND (e.grantee = 0 OR r.rolname IN ${PAPEIS})
    ) x`)
  gravar(
    "permissoes.sql",
    "-- Permissões exatas dos papéis da API em public (tabelas, colunas, sequências e\n" +
      "-- funções), no momento do backup. Aplicar por último (ver README, \"Backup completo\").\n" +
      permissoes + "\n"
  )

  // --- 4. contagens do banco, para conferir o data.sql ------------------------
  const EXCLUIDOS = /^(information_schema|pg_.*|graphql|graphql_public|pgsodium|pgsodium_masks|pgtle|repack|tiger|tiger_data|timescaledb_.*|_timescaledb_.*|topology|vault|etl|extensions|pgbouncer|realtime|supabase_migrations|_analytics|_realtime|_supavisor|cron)$/
  const TABELAS_EXCLUIDAS = new Set([
    "auth.schema_migrations",
    "storage.migrations",
    "supabase_functions.migrations",
    "storage.buckets_vectors",
    "storage.vector_indexes",
    // Efêmeras, fora do backup de propósito (item 39b).
    "public.compras_por_origem",
    "public.recusas_por_limite",
  ])
  const tabelas = psql("SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' ORDER BY 1")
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

  // --- 5. arquivos do Storage -------------------------------------------------
  const objetos = JSON.parse(
    psql("SELECT coalesce(json_agg(json_build_object('bucket', bucket_id, 'nome', name, 'tamanho', (metadata->>'size')::bigint) ORDER BY bucket_id, name), '[]') FROM storage.objects")
  )
  const raizStorage = resolve(pasta, "storage")
  const storage = []
  for (const o of objetos) {
    const destino = resolve(raizStorage, o.bucket, o.nome)
    if (!destino.startsWith(raizStorage + sep) || /\0/.test(o.nome)) falha(`nome de arquivo do Storage inválido: ${o.bucket}/${o.nome}`)
    const caminho = o.nome.split("/").map(encodeURIComponent).join("/")
    const r = await fetch(`${api.url}/storage/v1/object/authenticated/${encodeURIComponent(o.bucket)}/${caminho}`, {
      headers: { Authorization: `Bearer ${api.chaveServico}`, apikey: api.chaveServico },
    })
    if (!r.ok) falha(`Storage: não foi possível baixar ${o.bucket}/${o.nome} (HTTP ${r.status}).`)
    const bytes = Buffer.from(await r.arrayBuffer())
    gravar(relative(pasta, destino), bytes)
    storage.push({ ...o, baixado: bytes.length, sha256: sha256(bytes) })
  }
  gravar("storage.json", JSON.stringify(storage, null, 2))
  console.log(`  storage: ${storage.length} arquivo(s)`)

  // --- 6. configurações fora do banco (só produção) ---------------------------
  const configs = {}
  if (!local) {
    const caminhos = { projeto: "", auth: "/config/auth", postgrest: "/postgrest", postgres: "/config/database/postgres", storage: "/config/storage", rede: "/network-restrictions", ssl: "/ssl-enforcement" }
    for (const [nome, sufixo] of Object.entries(caminhos)) {
      const r = await fetch(`https://api.supabase.com/v1/projects/${api.ref}${sufixo}`, { headers: { Authorization: `Bearer ${api.token}` } })
      configs[nome] = r.status
      if (r.ok) gravar(join("config", `${nome}.json`), JSON.stringify(await r.json(), null, 2))
    }
  }

  // --- 7. validação: integridade e cobertura -----------------------------------
  const cobertura = []
  const noDump = contarLinhasCopy(readFileSync(join(pasta, "data.sql"), "utf8"))
  const noHistorico = contarLinhasCopy(readFileSync(join(pasta, "historico-dados.sql"), "utf8"))
  for (const [t, n] of Object.entries(contagens)) {
    const obtido = t.startsWith("supabase_migrations.") ? noHistorico[t] ?? 0 : noDump[t] ?? 0
    if (obtido !== n) cobertura.push(`${t}: ${n} linhas no banco, ${obtido} no backup`)
  }
  for (const o of storage) if (o.tamanho != null && o.tamanho !== o.baixado) cobertura.push(`storage ${o.bucket}/${o.nome}: tamanho diferente`)
  for (const [nome, status] of Object.entries(configs)) if (status !== 200) cobertura.push(`config ${nome}: HTTP ${status}`)
  const schema = readFileSync(join(pasta, "schema.sql"), "utf8")
  const noBanco = {
    funcoes: Number(psql("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'")),
    gatilhos: Number(psql("SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal")),
    policies: Number(psql("SELECT count(*) FROM pg_policies WHERE schemaname = 'public'")),
  }
  const noSchema = {
    funcoes: (schema.match(/^CREATE OR REPLACE FUNCTION "public"\./gm) ?? []).length,
    gatilhos: (schema.match(/^CREATE OR REPLACE TRIGGER /gm) ?? []).length,
    policies: (schema.match(/^CREATE POLICY /gm) ?? []).length,
  }
  for (const k of Object.keys(noBanco)) if (noBanco[k] !== noSchema[k]) cobertura.push(`schema.sql: ${noSchema[k]} ${k}, banco tem ${noBanco[k]}`)
  // Customizações em esquemas gerenciados que este backup NÃO cobre: falham a validação.
  const naoCobertas = psql(`SELECT coalesce(string_agg(x, '; '), '') FROM (
      SELECT 'policy ' || schemaname || '.' || tablename || '.' || policyname AS x FROM pg_policies
       WHERE schemaname IN ('auth', 'storage', 'realtime', 'vault', 'extensions')
      UNION ALL
      SELECT 'função ' || n.nspname || '.' || p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        JOIN pg_roles r ON r.oid = p.proowner WHERE n.nspname IN ('auth', 'storage', 'realtime', 'vault') AND r.rolname = 'postgres'
      UNION ALL
      SELECT 'gatilho ' || c.oid::regclass || '.' || t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace pn ON pn.oid = p.pronamespace
       WHERE NOT t.tgisinternal AND n.nspname <> 'public' AND pn.nspname NOT IN ('public', 'auth', 'storage', 'realtime', 'extensions', 'vault', 'supabase_functions', 'cron')
      UNION ALL
      SELECT 'publicação ' || pubname || ' com ' || schemaname || '.' || tablename FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname <> 'public'
    ) s`)
  if (naoCobertas) cobertura.push(`customizações em esquemas gerenciados não cobertas: ${naoCobertas}`)
  const segredosNoVault = Number(psql("SELECT count(*) FROM vault.secrets"))
  if (segredosNoVault > 0) cobertura.push(`há ${segredosNoVault} segredo(s) no Vault: a chave raiz não vai no backup`)

  // Integridade: cada arquivo relido do disco confere com o sha256 registrado.
  const arquivos = listar(pasta)
  const hashes = Object.fromEntries(arquivos.map((f) => [f, sha256(readFileSync(join(pasta, f)))]))
  const vazios = arquivos.filter((f) => f.endsWith(".sql") && statSync(join(pasta, f)).size === 0)
  const integridade = vazios.length ? vazios.map((f) => `${f} vazio`) : []
  const relidos = Object.entries(hashes).filter(([f, h]) => sha256(readFileSync(join(pasta, f))) !== h)
  for (const [f] of relidos) integridade.push(`${f}: sha256 mudou ao reler`)

  const manifesto = {
    ambiente,
    criado_em: new Date().toISOString(),
    banco: psql("SELECT version()"),
    extensoes: psql("SELECT string_agg(extname || ' ' || extversion, ', ' ORDER BY extname) FROM pg_extension"),
    impressao: JSON.parse(psql(SQL_IMPRESSAO)),
    contas: Number(psql("SELECT count(*) FROM auth.users")),
    segredos_no_vault: segredosNoVault,
    roles_comentados: comentados,
    configuracoes: configs,
    arquivos: hashes,
    validacao: {
      integridade: integridade.length ? integridade : `ok: ${arquivos.length} arquivos, sha256 conferidos`,
      cobertura: cobertura.length
        ? cobertura
        : `ok: ${Object.keys(contagens).length} tabelas e ${Object.values(contagens).reduce((a, b) => a + b, 0)} linhas, ${storage.length} arquivos do Storage, objetos de public, customizações em esquemas gerenciados`,
      recuperacao: "conferir com: pnpm backup:restaurar-local <esta pasta> [--so-estrutura]",
    },
  }
  gravar("MANIFESTO.json", JSON.stringify(manifesto, null, 2))

  console.log(`  ${Object.keys(contagens).length} tabelas, ${Object.values(contagens).reduce((a, b) => a + b, 0)} linhas conferidas contra o banco`)
  console.log(`  objetos em public: ${noBanco.funcoes} funções, ${noBanco.gatilhos} gatilhos, ${noBanco.policies} policies; gerenciados.sql: ${(gerenciados.match(/CREATE TRIGGER|ALTER PUBLICATION/g) ?? []).length} item(ns) e ${(rotinas.match(/cron\.schedule/g) ?? []).length} rotina(s) agendada(s)`)
  if (integridade.length || cobertura.length) {
    console.error("\nVALIDAÇÃO FALHOU:\n  " + [...integridade, ...cobertura].join("\n  "))
    process.exit(1)
  }
  console.log(`\nIntegridade e cobertura conferidas. Para conferir a recuperação: pnpm backup:restaurar-local ${pasta}`)
}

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
        'Veja README, "Backup completo", para cadastrá-la.'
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
  return pg?.PGPASSWORD && pg.PGPASSWORD.length > 3 ? texto.split(pg.PGPASSWORD).join("<senha>") : texto
}

function falha(mensagem) {
  console.error(`ERRO: ${limpar(String(mensagem)).trim()}`)
  process.exit(1)
}
