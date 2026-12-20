#!/usr/bin/env node
// Relatório das imagens sem uso no Storage (onda 3, docs/MELHORIAS-PAINEL.md §8).
// SÓ LEITURA: não remove nada, em nenhum ambiente.
//
//   pnpm imagens:orfas               banco LOCAL (o de pnpm db:local)
//   pnpm imagens:orfas --producao    produção, pela Management API numa transação
//                                    somente leitura (como pnpm linha-de-base)
//
// Lista, por pasta do bucket essencia_arte:
//   - os arquivos que nenhum produto usa (em qualquer situação), com a idade; os
//     de menos de 24 h aparecem à parte (podem ser um envio em andamento);
//   - a fila das imagens descartadas ainda pendentes (possíveis órfãs registradas
//     pelo painel: envio de salvamento incerto, falha do Storage, reserva parada),
//     com o motivo e o erro, e quantas lápides (arquivos já removidos);
//   - referências de produto a arquivos que não estão no bucket.
// A remoção automática só existe para a pasta do app (products/), no painel, e só
// do que nenhum produto usa. As outras pastas (fotos postas à mão) só saem por
// decisão explícita.

import { existsSync, readFileSync } from "node:fs"

const producao = process.argv.includes("--producao")

const SQL = (comFila) => `SELECT json_build_object(
  'objetos', (SELECT coalesce(json_agg(json_build_object('caminho', o.name, 'pasta', split_part(o.name, '/', 1),
      'dias', floor(extract(epoch FROM now() - o.created_at) / 86400)::int,
      'recente', o.created_at > now() - interval '24 hours',
      'em_uso', EXISTS (SELECT 1 FROM public.products p, unnest(p.images) u
                         WHERE substring(u from '/storage/v1/object/public/essencia_arte/(.+)$') = o.name)) ORDER BY o.name), '[]')
     FROM storage.objects o WHERE o.bucket_id = 'essencia_arte'),
  'sem_arquivo', (SELECT count(*) FROM public.products p, unnest(p.images) u, LATERAL (SELECT substring(u from '/storage/v1/object/public/essencia_arte/(.+)$') c) x
                   WHERE x.c IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'essencia_arte' AND o.name = x.c)),
  'fila', ${comFila ? `(SELECT coalesce(json_agg(json_build_object('caminho', caminho, 'motivo', motivo, 'tentativas', tentativas, 'erro', ultimo_erro,
              'reservada', reservada_em IS NOT NULL, 'dias', floor(extract(epoch FROM now() - registrada_em) / 86400)::int) ORDER BY registrada_em), '[]')
              FROM public.imagens_descartadas WHERE removida_em IS NULL)` : "NULL"},
  'lapides', ${comFila ? "(SELECT count(*) FROM public.imagens_descartadas WHERE removida_em IS NOT NULL)" : "NULL"}
) AS r`

async function consultar() {
  if (!producao) {
    const { confereBancoLocal, sql } = await import("./banco-local.mjs")
    confereBancoLocal()
    const comFila = sql("SELECT (to_regclass('public.imagens_descartadas') IS NOT NULL)::text") === "true"
    return JSON.parse(sql(`BEGIN; SET TRANSACTION READ ONLY; ${SQL(comFila)}; ROLLBACK;`).split("\n").find((l) => l.startsWith("{")))
  }
  const env = carregarEnvLocal()
  if (!env.SUPABASE_ACCESS_TOKEN || !env.NEXT_PUBLIC_SUPABASE_URL) falha("faltam SUPABASE_ACCESS_TOKEN e/ou NEXT_PUBLIC_SUPABASE_URL no .env.local.")
  const ref = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]
  const leitura = async (q) => {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: `BEGIN; SET TRANSACTION READ ONLY;\n${q};\nROLLBACK;` }),
    })
    const corpo = await r.json()
    if (!r.ok || !Array.isArray(corpo)) falha(`consulta falhou (HTTP ${r.status}).`)
    return corpo[0]
  }
  const comFila = (await leitura("SELECT to_regclass('public.imagens_descartadas') IS NOT NULL AS f")).f === true
  return (await leitura(SQL(comFila))).r
}

const r = await consultar()
const semUso = r.objetos.filter((o) => !o.em_uso)
const porPasta = (lista) => Object.entries(lista.reduce((m, o) => ({ ...m, [o.pasta]: [...(m[o.pasta] ?? []), o] }), {}))
console.log(`Imagens no Storage (${producao ? "produção, só leitura" : "banco local"}): ${r.objetos.length} arquivos, ${r.objetos.length - semUso.length} em uso por algum produto.`)
const antigos = semUso.filter((o) => !o.recente)
const recentes = semUso.filter((o) => o.recente)
console.log(`\nSem uso há mais de 24 h: ${antigos.length}`)
for (const [pasta, lista] of porPasta(antigos)) {
  console.log(`  ${pasta}/ (${lista.length})${pasta === "products" ? "" : "  [fora da pasta do app: só sai por decisão explícita]"}`)
  for (const o of lista) console.log(`    ${o.caminho}  (${o.dias} dias)`)
}
if (recentes.length) console.log(`\nSem uso, de menos de 24 h (podem ser envios em andamento): ${recentes.length}`)
if (r.fila === null) console.log("\nFila das imagens descartadas: ainda não existe (antes da onda 3).")
else {
  console.log(`\nFila das imagens descartadas, pendentes (possíveis órfãs registradas): ${r.fila.length}`)
  for (const f of r.fila) console.log(`  ${f.caminho}  motivo ${f.motivo}, ${f.dias} dias, ${f.tentativas} tentativa(s)${f.reservada ? ", reservada para remoção" : ""}${f.erro ? `, último erro: ${f.erro}` : ""}`)
  console.log(`Lápides (removidas do Storage; uma referência nova a elas é recusada): ${r.lapides}`)
}
console.log(`\nReferências de produto a arquivos que não estão no bucket: ${r.sem_arquivo}`)
console.log("\nNada foi removido (relatório só de leitura).")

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
