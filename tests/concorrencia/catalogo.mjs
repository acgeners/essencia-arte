#!/usr/bin/env node
// Corridas do catálogo (COE-31, migration 20261219000000; COE-37), entre sessões de
// verdade, como o admin: incluir um produto numa categoria enquanto outra aba
// exclui essa categoria. Nas duas ordens, uma sessão espera a outra (a chave
// estrangeira trava a linha da categoria), e o resultado é sempre coerente:
// nunca um produto sumindo junto com a categoria, nunca um produto sem categoria.
//
// SÓ no Supabase local de testes (scripts/banco-local.mjs). Cria e apaga os
// próprios dados no fim. Uso: pnpm test:concorrencia
import { randomUUID } from "node:crypto"
import { confereBancoLocal, sessao, sql } from "../../scripts/banco-local.mjs"
import { esperandoTrava, esperar } from "../helpers/compra-sql.mjs"
import { sessaoDeTeste } from "../helpers/segundo-fator.mjs"
confereBancoLocal()
const ADMIN = "22222222-2222-4222-8222-2222c0e31c0e"
const COMO_ADMIN = `SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated","aal":"aal2","session_id":"${ADMIN}"}', false); SET ROLE authenticated;`
const PREFIXO = "Corrida COE-31"
const existe = (tabela, id) => sql(`SELECT count(*) FROM public.${tabela} WHERE id = '${id}'`) === "1"
// Desde o F4a (20261224000000) o produto nasce com a configuração (o banco não põe mais o
// padrão sozinho). O admin não chama personalizacao_padrao(); o texto vem da sessão de apoio.
const PADRAO = sql("SELECT public.personalizacao_padrao()::text").replaceAll("'", "''")

sql(`INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
     VALUES ('${ADMIN}', 'corrida-catalogo@teste.invalid', 'authenticated', 'authenticated', '{"role":"admin"}')`)
sql(sessaoDeTeste(ADMIN))
let falhas = 0
const total = 4
try {
  for (const primeiro of ["inclusao", "exclusao"]) {
    const cat = randomUUID()
    const prod = randomUUID()
    sql(`INSERT INTO public.categories (id, name, slug) VALUES ('${cat}', '${PREFIXO} ${primeiro}', 'corrida-coe31-${cat.slice(0, 8)}')`)
    const incluir = `INSERT INTO public.products (id, category_id, name, base_price, personalizacao) VALUES ('${prod}', '${cat}', '${PREFIXO} produto', 10, '${PADRAO}'::jsonb) RETURNING 'R:incluiu';`
    const excluir = `WITH d AS (DELETE FROM public.categories WHERE id = '${cat}' RETURNING 1) SELECT 'R:excluiu ' || count(*) FROM d;`
    const [a, b] = [sessao(`cat-A-${primeiro}`), sessao(`cat-B-${primeiro}`)]
    // A faz a primeira operação e segura a transação; B tenta a outra e espera a trava.
    a.enviar(`BEGIN; ${COMO_ADMIN} ${primeiro === "inclusao" ? incluir : excluir}`)
    await esperar(() => /R:/.test(a.saida()))
    b.enviar(`BEGIN; ${COMO_ADMIN} ${primeiro === "inclusao" ? excluir : incluir} COMMIT;`)
    const bEsperou = await esperar(() => esperandoTrava(`cat-B-${primeiro}`))
    a.enviar("COMMIT;")
    a.encerrar()
    b.encerrar()
    await Promise.all([a.fim, b.fim])
    const saidaB = b.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"
    const final = { categoria: existe("categories", cat), produto: existe("products", prod) }
    // Incluir primeiro: a exclusão espera e é recusada (23503); categoria e produto ficam.
    // Excluir primeiro: a inclusão espera e é recusada (23503); nada fica.
    const ok = bEsperou && /violates foreign key constraint/.test(saidaB) &&
      (primeiro === "inclusao" ? final.categoria && final.produto : !final.categoria && !final.produto)
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} ${primeiro === "inclusao"
      ? "incluir produto (A) × excluir a categoria (B): B espera e é recusado; a categoria e o produto ficam"
      : "excluir a categoria (A) × incluir produto nela (B): B espera e é recusado; nada fica pela metade"}`)
    console.log(`       B esperou a trava: ${bEsperou ? "sim" : "NÃO"} | B: ${saidaB.slice(0, 110)} | final: ${JSON.stringify(final)}`)
  }

  // COE-37: ajuste do painel (gravação condicional, como admin) × reserva de um
  // pedido (a criação do pedido baixa o estoque). Nas duas ordens, nada se perde:
  // o ajuste feito com a quantidade antiga não grava; o feito antes da reserva
  // grava, e a reserva desconta dele.
  const opcao = sql("SELECT option_id FROM public.inventory ORDER BY option_id LIMIT 1")
  const original = Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${opcao}'`))
  try {
    for (const primeiro of ["reserva", "ajuste"]) {
      const Q = 10
      sql(`UPDATE public.inventory SET quantity = ${Q} WHERE option_id = '${opcao}'`)
      const reservar = `UPDATE public.inventory SET quantity = quantity - 1 WHERE option_id = '${opcao}' AND quantity >= 1 RETURNING 'R:reservou';`
      const ajustar = `WITH u AS (UPDATE public.inventory SET quantity = ${Q + 15} WHERE option_id = '${opcao}' AND quantity = ${Q} RETURNING 1) SELECT 'R:ajustou ' || count(*) FROM u;`
      const [a, b] = [sessao(`est-A-${primeiro}`), sessao(`est-B-${primeiro}`)]
      a.enviar(`BEGIN; ${primeiro === "reserva" ? reservar : COMO_ADMIN + " " + ajustar}`)
      await esperar(() => /R:/.test(a.saida()))
      b.enviar(`BEGIN; ${primeiro === "reserva" ? COMO_ADMIN + " " + ajustar : reservar} COMMIT;`)
      const bEsperou = await esperar(() => esperandoTrava(`est-B-${primeiro}`))
      a.enviar("COMMIT;")
      a.encerrar()
      b.encerrar()
      await Promise.all([a.fim, b.fim])
      const saidaB = b.saida().split("\n").find((l) => /^R:|ERROR/.test(l)) ?? "(nada)"
      const final = Number(sql(`SELECT quantity FROM public.inventory WHERE option_id = '${opcao}'`))
      // Reserva primeiro: o ajuste espera, relê 9 ≠ 10 e não grava (0 linhas); fica 9.
      // Ajuste primeiro: grava 25; a reserva espera e desconta: 24.
      const ok = bEsperou && (primeiro === "reserva" ? /R:ajustou 0/.test(saidaB) && final === Q - 1 : /R:reservou/.test(saidaB) && final === Q + 14)
      if (!ok) falhas++
      console.log(`${ok ? "ok    " : "FALHOU"} ${primeiro === "reserva"
        ? "reserva de pedido (A) × ajuste do painel com a quantidade antiga (B): B espera e não grava; a reserva fica"
        : "ajuste do painel (A) × reserva de pedido (B): B espera e desconta do valor ajustado; nada se perde"}`)
      console.log(`       B esperou a trava: ${bEsperou ? "sim" : "NÃO"} | B: ${saidaB.slice(0, 60)} | final: ${final}`)
    }
  } finally {
    sql(`UPDATE public.inventory SET quantity = ${original} WHERE option_id = '${opcao}'`)
  }
} finally {
  sql(`DELETE FROM public.products WHERE name = '${PREFIXO} produto';
       DELETE FROM public.categories WHERE name LIKE '${PREFIXO}%';
       DELETE FROM auth.users WHERE id = '${ADMIN}';`)
}
console.log(`\n${total - falhas} de ${total} corridas do catálogo com o resultado certo (banco local).`)
process.exit(falhas ? 1 : 0)
