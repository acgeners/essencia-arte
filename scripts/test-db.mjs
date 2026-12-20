#!/usr/bin/env node
// Testes de banco: roda cada supabase/tests/*.sql (menos os que começam com _)
// numa transação própria que termina em ROLLBACK, com a base comum
// (_harness.sql) antes. Cada arquivo grava as verificações em _rls.
//
// SÓ no Supabase local de testes (pnpm db:local): a conexão é fixa e o banco é
// identificado pelo marcador antes de qualquer coisa (scripts/banco-local.mjs).
// Não há modo remoto: testes que escrevem, mesmo com rollback, não rodam em
// produção. Se um dia for preciso conferir uma migration contra os dados reais,
// é um procedimento à parte, com autorização explícita (ver README, "Testes").
//
// Depois da base, a função temporária pg_temp.pedido_legado (o código de pedido do
// F1, para os testes sobre pedidos antigos; tests/helpers/pedido-legado.mjs).
//
// Falha (código 1) se um arquivo não devolver o resultado esperado ou não
// executar nenhuma verificação: "nenhum resultado" nunca conta como sucesso.
//
// Uso:
//   pnpm test:db                              todos os arquivos
//   pnpm test:db supabase/tests/pedidos.sql   só os indicados

import { readdirSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"
import { confereBancoLocal, sql } from "./banco-local.mjs"
import { FUNCAO_LEGADA } from "../tests/helpers/pedido-legado.mjs"

const DIR = "supabase/tests"
confereBancoLocal()

const harness = readFileSync(join(DIR, "_harness.sql"), "utf8")
const args = process.argv.slice(2)
const files = args.length
  ? args
  : readdirSync(DIR).filter((f) => f.endsWith(".sql") && !f.startsWith("_")).sort().map((f) => join(DIR, f))
if (files.length === 0) falha("nenhum arquivo de teste encontrado em supabase/tests.")

// Delimita o resultado na saída: só a linha marcada conta.
const MARCA = "@@resultado@@"
let total = 0
let failed = 0
for (const file of files) {
  const body = readFileSync(file, "utf8")
  // Um COMMIT no arquivo gravaria de verdade (comentários "--" não contam).
  if (/\b(COMMIT|ROLLBACK|START\s+TRANSACTION)\b/i.test(body.replace(/--.*$/gm, ""))) {
    falha(`${file} controla a própria transação; não dá para rodar com rollback.`, 2)
  }
  let out
  try {
    out = sql(null, {
      entrada: `BEGIN;\n${harness}\n${FUNCAO_LEGADA}\n${body}\nSELECT '${MARCA}' || coalesce(jsonb_agg(to_jsonb(r) ORDER BY n), '[]'::jsonb)::text FROM _rls r;\nROLLBACK;\n`,
    })
  } catch (err) {
    falha(`${file} falhou ao rodar:\n${String(err.stderr || err.message)}`)
  }
  const linhas = out.split("\n").filter((l) => l.startsWith(MARCA))
  if (linhas.length !== 1) falha(`${file}: resultado ausente ou ambíguo (${linhas.length} linhas de resultado).`)
  let rows
  try {
    rows = JSON.parse(linhas[0].slice(MARCA.length))
  } catch {
    falha(`${file}: resultado ilegível.`)
  }
  if (!Array.isArray(rows) || rows.length === 0) falha(`${file}: nenhuma verificação foi executada.`)

  console.log(`\n== ${basename(file)}`)
  for (const row of rows) {
    const mark = row.ok ? "ok  " : "FALHOU"
    const detail = row.ok ? "" : `  (esperado ${row.esperado}, obtido ${row.obtido})`
    console.log(`${mark} ${row.papel.padEnd(10)} ${row.verificacao}${detail}`)
  }
  total += rows.length
  failed += rows.filter((row) => !row.ok).length
}
console.log(`\n${total - failed} de ${total} verificações passaram (banco local).`)
process.exit(failed > 0 ? 1 : 0)

function falha(mensagem, codigo = 1) {
  console.error(`ERRO: ${mensagem}`)
  process.exit(codigo)
}
