#!/usr/bin/env node
// Supabase LOCAL para os testes (Docker + supabase CLI), montado só com as
// migrations do repositório e sem dados reais.
//
//   pnpm db:local   sobe os contêineres (Docker Desktop aberto)
//   pnpm db:reset   refaz o banco LOCAL do zero com todas as migrations
//   pnpm db:stop    desliga os contêineres
//
// Nenhum destes comandos alcança o projeto remoto: `supabase start` e
// `supabase stop` só mexem em contêineres desta máquina, e o reset vai sempre
// com --local. Atenção: a pasta do projeto está ligada ao Supabase remoto
// (supabase/.temp); `supabase db reset --linked` digitado à mão apagaria a
// produção. Use sempre `pnpm db:reset`.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { CONEXAO_ADMIN, IMAGEM_DE_EXEMPLO, MARCADOR, PG_VERSAO, confereBancoLocal, confereVersaoLocal, sql } from "./banco-local.mjs"

const cmd = process.argv[2] ?? "start"

// Imagem do Postgres de produção (PG_VERSAO, em banco-local.mjs). A CLI lê a
// versão deste arquivo; sem ele, usaria a imagem padrão dela, que pode ser
// outra. Gravado sempre, para um arquivo antigo não deixar o local para trás.
const PIN = "supabase/.temp/postgres-version"
if (!existsSync(PIN) || readFileSync(PIN, "utf8").trim() !== PG_VERSAO) {
  mkdirSync("supabase/.temp", { recursive: true })
  writeFileSync(PIN, PG_VERSAO)
}

if (cmd === "stop") {
  execFileSync("supabase", ["stop"], { stdio: "inherit" })
  process.exit(0)
}
if (cmd === "start") execFileSync("supabase", ["start"], { stdio: "inherit" })
else if (cmd === "reset") execFileSync("supabase", ["db", "reset", "--local"], { stdio: "inherit" })
else {
  console.error(`Comando desconhecido: ${cmd} (use start, reset ou stop)`)
  process.exit(2)
}

// O arquivo acima não basta: com um contêiner ou um volume de outra imagem, a CLI
// segue usando o antigo. Confere antes de mexer em qualquer coisa.
confereVersaoLocal()

// Até 2026-12-10 o banco local desligava o supautils.hint_roles (contorno do
// defeito supabase/supautils#214 da imagem 17.6.1.111). A 17.12.0.002 não tem o
// defeito e a produção usa o padrão: desfaz o contorno de volumes antigos, para
// o local ficar igual à produção.
sql("ALTER SYSTEM RESET supautils.hint_roles", { conexao: CONEXAO_ADMIN })
sql("SELECT pg_reload_conf()", { conexao: CONEXAO_ADMIN })

// Marcador que identifica este banco como o Supabase local de testes: os scripts
// de teste conferem antes de escrever (scripts/banco-local.mjs). A produção não o tem.
sql(`ALTER DATABASE postgres SET ${MARCADOR.nome} = '${MARCADOR.valor}'`, { conexao: CONEXAO_ADMIN })
confereBancoLocal()

// Onda 3 (20261226000000): produto publicado tem imagem, para toda gravação, sem
// exceção no banco. O catálogo fictício da migration de sementes não tem imagem,
// então a migration o deixa como rascunho. Exceção herdada só deste ambiente:
// aqui, e só aqui, os cinco produtos fictícios recebem a imagem de exemplo (sem
// arquivo no Storage) e voltam à loja, como os testes da loja esperam. Só os
// cinco, só sem imagem e ainda rascunho: repetir não muda nada.
const FICTICIOS = ["Caneta Personalizada", "Caneta Patinha de Cachorro", "Caneta Gatinho", "Caneta Harry Potter", "Caneta Estrela"]
if (sql("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'situacao'") === "1") {
  const n = sql(`WITH x AS (
      UPDATE public.products SET images = ARRAY['${IMAGEM_DE_EXEMPLO}'], situacao = 'publicado'
       WHERE name IN (${FICTICIOS.map((f) => `'${f}'`).join(", ")}) AND situacao = 'rascunho' AND NOT public.tem_imagem(images)
      RETURNING 1) SELECT count(*) FROM x`)
  if (n !== "0") console.log(`Catálogo fictício: ${n} produtos com a imagem de exemplo, publicados (só no ambiente local).`)
}

console.log("\nBanco local pronto (migrations do repositório, sem dados reais).")
console.log("  pnpm test:db             testes de banco (RLS, funções, pedidos)")
console.log("  pnpm test:concorrencia   corridas de cancelamento e status (item 37)")
console.log("  pnpm db:stop             desliga os contêineres")
