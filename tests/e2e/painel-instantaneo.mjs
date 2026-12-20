#!/usr/bin/env node
// Bloco F, F2a (docs/PROPOSTA-PERSONALIZACAO.md §4.4 e §5.7), no navegador,
// contra o app e o banco LOCAIS: o painel mostra o pedido como foi CONTRATADO.
//   1. um pedido com instantâneo (gravado pela função do banco, como o F2b fará)
//      aparece na lista e no detalhe com o nome, os rótulos, o texto, as escolhas
//      e os preços gravados;
//   2. depois de renomear o produto e o material, mudar o preço do material e a
//      configuração do produto, o painel continua mostrando o contratado;
//   3. um pedido antigo (sem instantâneo) continua aparecendo como antes;
//   4. o acompanhamento público mostra o nome contratado.
// Cria e apaga os próprios dados. Uso: pnpm db:local; pnpm dev:local; pnpm test:instantaneo
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes, randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { IMAGEM_DE_EXEMPLO, confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { apagarPedidos, brCode, codigo, hash, sqlPedidoLegado, telefoneAleatorio } from "../helpers/compra-sql.mjs"

const APP = "http://localhost:3200"
const RODADA = randomBytes(3).toString("hex")
const EMAIL = `instantaneo-e2e-${RODADA}@teste.invalid`
const SENHA = randomBytes(12).toString("hex")
const NOME = `E2E instantâneo ${RODADA}`
confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (!(await fetch(APP + "/login").catch(() => null))?.ok) {
  console.error("App local fora do ar: rode `pnpm dev:local` antes.")
  process.exit(2)
}

const resultados = []
function confere(titulo, ok, detalhe) {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${titulo}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

// Dados próprios: categoria, produto, material físico e uma configuração com lista e texto.
const CAT = randomUUID()
const PROD = randomUUID()
const CAMPO_FRASE = randomUUID()
const CAMPO_LISTA = randomUUID()
const ESC = randomUUID()
sql(`INSERT INTO categories (id, name, slug) VALUES ('${CAT}', 'E2E instantâneo', 'e2e-instantaneo-${RODADA}');
     INSERT INTO products (id, category_id, name, base_price, personalizacao, images, situacao)
       VALUES ('${PROD}', '${CAT}', 'Placa contratada ${RODADA}', 30, public.personalizacao_padrao(), ARRAY['${IMAGEM_DE_EXEMPLO}'], 'publicado');`)
const MAT = sql(`INSERT INTO options (type, name, price, is_tangible) VALUES ('material', 'Moldura dourada ${RODADA}', 7.5, true) RETURNING id`)
sql(`INSERT INTO inventory (option_id, quantity) VALUES ('${MAT}', 10);
     UPDATE products SET personalizacao = jsonb_build_object('formato', 1, 'versao', 2, 'campos', jsonb_build_array(
       jsonb_build_object('id', '${CAMPO_FRASE}', 'tipo', 'texto', 'rotulo', 'Frase da placa', 'obrigatorio', true, 'limite', 40, 'preco', 4, 'ativo', true),
       jsonb_build_object('id', '${CAMPO_LISTA}', 'tipo', 'escolha', 'rotulo', 'Moldura', 'min', 0, 'max', 1, 'ativo', true,
         'origem', jsonb_build_object('lista', jsonb_build_array(jsonb_build_object('id', '${ESC}', 'material', '${MAT}', 'ativo', true))))))
     WHERE id = '${PROD}';`)

// Pedido com instantâneo pela função do banco (como o servidor do F2b chamará).
const versao = Number(sql("SELECT versao FROM catalogo_versao"))
const snap = {
  v: 1, config_versao: 2, catalogo_versao: versao,
  produto: { id: PROD, nome: `Placa contratada ${RODADA}`, preco_base: 30 },
  campos: [
    { id: CAMPO_FRASE, rotulo: "Frase da placa", tipo: "texto", preco: 4, texto: "Feliz aniversário, Ana" },
    { id: CAMPO_LISTA, rotulo: "Moldura", tipo: "escolha", preco: 7.5, escolhas: [{ id: ESC, rotulo: `Moldura dourada ${RODADA}`, opcao: MAT, preco: 7.5 }] },
  ],
}
const code = codigo()
const itens = [{ product_id: PROD, price: 41.5, linha_hash: hash(`linha:${randomUUID()}`), personalizacao: snap }]
const pedido = sql(`SET ROLE service_role; SELECT public.create_order_from_cart('${NOME}', '${telefoneAleatorio()}', NULL, NULL, NULL, 41.5, 0, 41.5, 20.75, 20.75, NULL, NULL,
  '${JSON.stringify(itens).replace(/'/g, "''")}'::jsonb, '${hash(randomUUID())}', '${code}', '${brCode(code.replace("-", ""), 20.75)}', '${code.replace("-", "")}', NULL, ${versao})`).split("\n").pop()
// Pedido antigo, sem instantâneo (o app anterior), com um adicional, criado pelo código
// de pedido do F1 (desde o F4b, a função não aceita mais o formato antigo).
const X = sql(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id WHERE o.is_tangible AND o.type = 'extra' ORDER BY o.name LIMIT 1`)
const nomeX = sql(`SELECT name FROM options WHERE id = '${X}'`)
const estoqueX = Number(sql(`SELECT quantity FROM inventory WHERE option_id = '${X}'`))
const antigo = sql(sqlPedidoLegado(NOME, [X])).split("\n").pop()

await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: SENHA, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())

const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
try {
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage()
  await p.goto(APP + "/login")
  await p.fill('input[name="email"]', EMAIL)
  await p.fill('input[name="password"]', SENHA)
  await Promise.all([p.waitForURL(/\/admin/), p.click('button[type="submit"]')])

  const especificacoes = async () => (await p.getByTestId("especificacoes-do-item").first().innerText()).replace(/\s+/g, " ").replace(/ /g, " ")

  await p.goto(`${APP}/admin/pedidos/${pedido}`)
  const antes = await especificacoes()
  const titulo = await p.locator("h3").filter({ hasText: "Placa" }).first().innerText()
  confere("pedido com instantâneo: nome, rótulos, texto, escolha e preços contratados",
    titulo.includes(`Placa contratada ${RODADA}`) && antes.includes("Frase da placa: Feliz aniversário, Ana (+R$ 4,00)") &&
      antes.includes(`Moldura: Moldura dourada ${RODADA} (+R$ 7,50)`), antes)

  // O catálogo muda depois do pedido.
  sql(`UPDATE products SET name = 'Placa renomeada ${RODADA}' WHERE id = '${PROD}';
       UPDATE options SET name = 'Moldura prateada ${RODADA}', price = 9 WHERE id = '${MAT}';
       UPDATE products SET personalizacao = jsonb_set(jsonb_set(personalizacao, '{versao}', '3'), '{campos,0,rotulo}', '"Texto"') WHERE id = '${PROD}';`)
  await p.reload()
  const depois = await especificacoes()
  const tituloDepois = await p.locator("h3").filter({ hasText: "Placa" }).first().innerText()
  confere("depois de renomear o produto e o material, mudar o preço e a configuração: o painel mostra o contratado",
    depois === antes && tituloDepois.includes(`Placa contratada ${RODADA}`), depois)

  await p.goto(`${APP}/admin/pedidos?q=${encodeURIComponent(NOME)}`)
  // A lista pode chegar depois do carregamento (servidor recém-iniciado): espera a linha do pedido.
  await p.getByText(code).first().waitFor({ timeout: 15000 }).catch(() => {})
  const lista = (await p.locator("body").innerText()).replace(/ /g, " ")
  confere("lista de pedidos: o nome contratado, não o renomeado",
    lista.includes(`Placa contratada ${RODADA}`) && !lista.includes(`Placa renomeada ${RODADA}`))

  await p.goto(`${APP}/admin/pedidos/${antigo}`)
  const doAntigo = await especificacoes()
  confere("pedido antigo (sem instantâneo): continua aparecendo como antes", doAntigo.includes(`Adicionais: ${nomeX}`), doAntigo)

  const r = await fetch(`${status.API_URL}/rest/v1/rpc/track_order`, {
    method: "POST",
    headers: { apikey: status.ANON_KEY, Authorization: `Bearer ${status.ANON_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_code: code }),
  }).then((x) => x.json())
  confere("acompanhamento público: o nome contratado", r?.[0]?.product_name === `Placa contratada ${RODADA}`, r?.[0]?.product_name)
} catch (e) {
  confere("roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
} finally {
  await browser.close()
  apagarPedidos(NOME)
  sql(`UPDATE inventory SET quantity = ${estoqueX} WHERE option_id = '${X}';
       DELETE FROM products WHERE id = '${PROD}';
       DELETE FROM inventory WHERE option_id = '${MAT}';
       DELETE FROM options WHERE id = '${MAT}';
       DELETE FROM categories WHERE id = '${CAT}';
       DELETE FROM auth.users WHERE email = '${EMAIL}';`)
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações passaram (app e banco locais).`)
process.exit(ok === resultados.length ? 0 : 1)
