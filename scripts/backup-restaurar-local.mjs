#!/usr/bin/env node
// Confere a CAPACIDADE DE RECUPERAÇÃO de um backup (pnpm backup:completo):
// restaura num Supabase local NOVO e VAZIO (outro projeto, outras portas, pasta
// temporária), compara com a origem e desmonta tudo no fim. Só local.
//
//   pnpm backup:restaurar-local <pasta>                  tudo (para backups de ensaio, --local)
//   pnpm backup:restaurar-local <pasta> --so-estrutura   sem dados pessoais: esquema, gatilhos,
//                                                        publicação, permissões e histórico
//
// Confere:
//   integridade  sha256 de cada arquivo = MANIFESTO
//   estrutura    impressão digital do banco restaurado = a da origem (funções, quem as
//                executa, tabelas, RLS, permissões por tabela e por coluna, policies,
//                gatilhos inclusive em auth.users, publicação do realtime, migrations)
//   cadastro     um usuário novo cria a linha em customers (gatilho em auth.users)
//   colunas      o cliente altera nome e telefone do próprio cadastro, não o e-mail;
//                com a trava da demonstração (SEC-19) ligada, não altera nada
//   visitante    não executa create_order_from_cart
//   dados        (sem --so-estrutura) contagens = contagens.json; arquivos do Storage
//                reenviados e baixados com o mesmo sha256
// Grava o resultado em RESTAURACAO-<data>.json dentro da pasta do backup.

import { execFileSync } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { PG_VERSAO, SQL_VERSAO } from "./banco-local.mjs"
import { SQL_IMPRESSAO, igualCanonico } from "./impressao-banco.mjs"

const args = process.argv.slice(2)
const soEstrutura = args.includes("--so-estrutura")
const pasta = args.find((a) => !a.startsWith("--"))
if (!pasta || !existsSync(join(pasta, "MANIFESTO.json"))) {
  console.error("Uso: pnpm backup:restaurar-local <pasta do backup> [--so-estrutura]")
  process.exit(2)
}
const manifesto = JSON.parse(readFileSync(join(pasta, "MANIFESTO.json"), "utf8"))
if (manifesto.ambiente === "producao" && !soEstrutura) {
  console.error("Backup de produção: use --so-estrutura (não carregar dados pessoais no ambiente local).")
  process.exit(2)
}

const CONEXAO = "host=127.0.0.1 hostaddr=127.0.0.1 port=55322 dbname=postgres user=postgres password=postgres sslmode=disable"
const ambiente = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("PG")))
const q = (sql, conexao = CONEXAO) =>
  execFileSync("psql", [conexao, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", env: ambiente, stdio: ["ignore", "pipe", "pipe"] }).trim()
const sha256 = (b) => createHash("sha256").update(b).digest("hex")

const resultados = []
const confere = (nome, ok, detalhe = "") => resultados.push({ nome, ok, detalhe: ok ? "" : String(detalhe).slice(0, 300) })

// 1. Integridade dos arquivos
const alterados = Object.entries(manifesto.arquivos).filter(([f, h]) => !existsSync(join(pasta, f)) || sha256(readFileSync(join(pasta, f))) !== h)
confere(`integridade: ${Object.keys(manifesto.arquivos).length} arquivos com o sha256 do MANIFESTO`, alterados.length === 0, alterados.map(([f]) => f).join(", "))

// 2. Supabase local novo, vazio
const workdir = join(tmpdir(), `essencia-arte-restauracao-${randomBytes(3).toString("hex")}`)
mkdirSync(join(workdir, "supabase", "migrations"), { recursive: true })
mkdirSync(join(workdir, "supabase", ".temp"), { recursive: true })
let config = readFileSync("supabase/config.toml", "utf8").replace(/^project_id = .*$/m, 'project_id = "essencia-arte-restauracao"')
for (const [de, para] of [["54321", "55321"], ["54322", "55322"], ["54320", "55320"], ["54329", "55329"], ["54323", "55323"], ["54324", "55324"], ["54327", "55327"], ["8083", "8183"]]) {
  config = config.replaceAll(`port = ${de}`, `port = ${para}`)
}
writeFileSync(join(workdir, "supabase", "config.toml"), config)
const versao = PG_VERSAO
writeFileSync(join(workdir, "supabase", ".temp", "postgres-version"), versao)

let status
try {
  console.log(`Supabase de restauração (${versao}) em ${workdir}…`)
  const inicio = Math.floor(Date.now() / 1000)
  execFileSync("supabase", ["start", "--workdir", workdir], { stdio: ["ignore", "ignore", "inherit"] })
  status = JSON.parse(execFileSync("supabase", ["status", "--workdir", workdir, "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
  if (new URL(status.API_URL).port !== "55321") throw new Error("o Supabase de restauração não subiu nas portas esperadas")

  // O banco tem de ser novo e da imagem pedida: o volume leva o nome do projeto, e
  // um que tenha sobrado de uma execução interrompida (talvez de outra imagem)
  // seria reaproveitado pela CLI. Servidor e extensões na versão da imagem (como
  // em banco-local.mjs) e criado nesta execução (folga de 2 min para o relógio).
  const [servidor, foraDoPadrao] = q(SQL_VERSAO).split("|")
  const criadoEm = Number(q("SELECT system_identifier >> 32 FROM pg_control_system()"))
  const novo = servidor.split(" ")[0] === versao.split(".").slice(0, 2).join(".") && !foraDoPadrao && criadoEm >= inicio - 120
  confere(`banco de restauração novo e da imagem ${versao}`, novo, `Postgres ${servidor}, criado em ${new Date(criadoEm * 1000).toISOString()}, extensões fora da imagem: ${foraDoPadrao || "nenhuma"}; a limpeza no fim apaga o volume antigo: rode de novo`)
  if (!novo) throw new Error("banco de restauração reaproveitado")

  // 3. Restauração, na ordem do README
  const ordem = ["roles.sql", "schema.sql", ...(soEstrutura ? [] : ["data.sql"]), "historico-schema.sql", "historico-dados.sql", "gerenciados.sql", "permissoes.sql"]
  const restaurar = ["-X", "-q", "--single-transaction", "-v", "ON_ERROR_STOP=1", ...ordem.flatMap((f) => ["-f", f])]
  try {
    execFileSync("psql", [CONEXAO, ...restaurar], { cwd: pasta, env: ambiente, stdio: ["ignore", "ignore", "pipe"] })
    confere(`restauração (${ordem.join(", ")}) sem erros`, true)
  } catch (err) {
    confere("restauração sem erros", false, err.stderr)
    throw new Error("restauração falhou")
  }

  // 4. Estrutura = origem
  const depois = JSON.parse(q(SQL_IMPRESSAO))
  for (const k of Object.keys(manifesto.impressao)) {
    // Conteúdo dos registros imutáveis (item 39c-2a): só quando os dados foram restaurados.
    if (k === "registros_imutaveis" && soEstrutura) continue
    const a = JSON.stringify(manifesto.impressao[k])
    const b = JSON.stringify(depois[k])
    const dif = []
    const igual = igualCanonico(manifesto.impressao[k], depois[k])
    if (!igual && typeof manifesto.impressao[k] === "object" && !Array.isArray(manifesto.impressao[k])) {
      for (const c of new Set([...Object.keys(manifesto.impressao[k] ?? {}), ...Object.keys(depois[k] ?? {})])) {
        if (!igualCanonico(manifesto.impressao[k]?.[c], depois[k]?.[c])) dif.push(c)
      }
    }
    confere(`estrutura: ${k} igual à origem`, igual, dif.length ? `difere em: ${dif.join(", ")}` : `${a.slice(0, 100)} ≠ ${b.slice(0, 100)}`)
  }

  // 5. Dados (só ensaio), antes dos testes de funcionamento, que criam linhas
  if (!soEstrutura) {
    const contagens = JSON.parse(readFileSync(join(pasta, "contagens.json"), "utf8"))
    const dif = Object.entries(contagens).filter(([t, n]) => {
      const [s, tb] = t.split(".")
      return Number(q(`SELECT count(*) FROM "${s}"."${tb}"`)) !== n
    })
    confere(`dados: contagens de ${Object.keys(contagens).length} tabelas (inclusive auth e storage)`, dif.length === 0, dif.map(([t]) => t).join(", "))
    const lista = JSON.parse(readFileSync(join(pasta, "storage.json"), "utf8"))
    let ok = true
    for (const o of lista) {
      const bytes = readFileSync(join(pasta, "storage", o.bucket, o.nome))
      const h = { Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, apikey: status.SERVICE_ROLE_KEY }
      const up = await fetch(`${status.API_URL}/storage/v1/object/${o.bucket}/${o.nome}`, { method: "PUT", headers: { ...h, "x-upsert": "true", "Content-Type": "application/octet-stream" }, body: bytes })
      const de = Buffer.from(await (await fetch(`${status.API_URL}/storage/v1/object/authenticated/${o.bucket}/${o.nome}`, { headers: h })).arrayBuffer())
      if (!up.ok || sha256(de) !== o.sha256) ok = false
    }
    confere(`dados: ${lista.length} arquivo(s) do Storage reenviados com o mesmo sha256`, ok)
  }

  // 6. Funcionamento (usuário fictício criado no banco descartável)
  const anon = { apikey: status.ANON_KEY, "Content-Type": "application/json" }
  const email = `restauracao-${randomBytes(3).toString("hex")}@teste.invalid`
  const cadastro = await fetch(`${status.API_URL}/auth/v1/signup`, { method: "POST", headers: anon, body: JSON.stringify({ email, password: randomBytes(12).toString("hex") }) }).then((r) => r.json())
  const userId = cadastro.user?.id ?? cadastro.id
  const token = cadastro.access_token ?? cadastro.session?.access_token
  confere("cadastro de usuário novo cria a linha em customers (gatilho em auth.users)", !!userId && q(`SELECT count(*) FROM public.customers WHERE id = '${userId}'`) === "1", JSON.stringify(cadastro))
  const comoCliente = { ...anon, Authorization: `Bearer ${token}`, Prefer: "return=representation" }
  // SEC-19 (migration 20261221000000): com a demonstração ligada, ou sem a linha
  // de configuração (o caso da restauração só da estrutura), o cliente não grava
  // o cadastro (EA008). A permissão por coluna é conferida com a loja comum, e a
  // trava, com a demonstração ligada. O banco restaurado é descartável.
  const temTrava = q("SELECT count(*) FROM pg_trigger WHERE tgname = 'customers_bloqueio_demonstracao'") === "1"
  if (temTrava) q("INSERT INTO public.configuracao_loja (id, modo_demonstracao) VALUES (true, false) ON CONFLICT (id) DO UPDATE SET modo_demonstracao = false")
  const nome = await fetch(`${status.API_URL}/rest/v1/customers?id=eq.${userId}`, { method: "PATCH", headers: comoCliente, body: JSON.stringify({ full_name: "Nome Novo", phone: "11999990000" }) })
  const nomeCorpo = await nome.json()
  confere("cliente altera nome e telefone do próprio cadastro (permissão por coluna)", nome.ok && nomeCorpo?.[0]?.full_name === "Nome Novo", JSON.stringify(nomeCorpo))
  if (temTrava) {
    q("UPDATE public.configuracao_loja SET modo_demonstracao = true")
    const travado = await fetch(`${status.API_URL}/rest/v1/customers?id=eq.${userId}`, { method: "PATCH", headers: comoCliente, body: JSON.stringify({ full_name: "Outro Nome" }) })
    const travadoCorpo = await travado.json().catch(() => ({}))
    confere("trava da demonstração restaurada (SEC-19): com ela ligada, o cliente não altera o cadastro (EA008)", travadoCorpo?.code === "EA008", JSON.stringify(travadoCorpo).slice(0, 160))
  }
  const emailResp = await fetch(`${status.API_URL}/rest/v1/customers?id=eq.${userId}`, { method: "PATCH", headers: comoCliente, body: JSON.stringify({ email: "outro@teste.invalid" }) }).then((r) => r.json())
  confere("cliente não altera o e-mail do cadastro (42501)", emailResp?.code === "42501", JSON.stringify(emailResp))
  const pedido = await fetch(`${status.API_URL}/rest/v1/rpc/create_order_from_cart`, {
    method: "POST",
    headers: anon,
    body: JSON.stringify({ p_customer_name: "x", p_customer_phone: "1", p_customer_email: null, p_customer_notes: null, p_customer_id: null, p_subtotal: 1, p_shipping_cost: 0, p_total: 1, p_deposit: 1, p_balance: 0, p_shipping_id: null, p_shipping_address: null, p_items: [] }),
  }).then((r) => r.json())
  confere("visitante não executa create_order_from_cart (42501)", pedido?.code === "42501", JSON.stringify(pedido))

  // Item 39b: a rotina de limpeza volta agendada, e os dados de origem e de
  // recusas (fora do backup de propósito) não voltam. Só para backups com a 39b.
  if (readFileSync(join(pasta, "schema.sql"), "utf8").includes("compras_por_origem")) {
    const rotina = q("SELECT count(*) FROM cron.job WHERE jobname = 'essencia-limpeza-origem' AND schedule = '7 * * * *' AND active")
    confere("rotina de limpeza dos dados de origem agendada de novo (item 39b)", rotina === "1", `rotinas: ${rotina}`)
    const efemeros = q("SELECT (SELECT count(*) FROM public.compras_por_origem) || '|' || (SELECT count(*) FROM public.recusas_por_limite)")
    confere("dados de origem e recusas não voltam com o backup (item 39b)", efemeros === "0|0", efemeros)
  }

} catch (err) {
  if (!resultados.some((r) => !r.ok)) confere("execução", false, err.message)
} finally {
  try {
    execFileSync("supabase", ["stop", "--workdir", workdir, "--no-backup"], { stdio: "ignore" })
  } catch {
    // já parado
  }
  rmSync(workdir, { recursive: true, force: true })
}

for (const r of resultados) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.nome}${r.ok ? "" : `  (${r.detalhe})`}`)
const falhas = resultados.filter((r) => !r.ok).length
const arquivo = join(resolve(pasta), `RESTAURACAO-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`)
writeFileSync(arquivo, JSON.stringify({ modo: soEstrutura ? "so-estrutura" : "completo", versao, resultados }, null, 2), { mode: 0o600 })
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações de recuperação passaram. Resultado em ${arquivo}`)
process.exit(falhas ? 1 : 0)
