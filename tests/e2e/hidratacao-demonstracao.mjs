#!/usr/bin/env node
// HIG-20: o navegador segue o servidor no modo demonstração, mesmo quando o
// build e a execução têm configurações diferentes. O cenário 1 é o incidente
// da publicação de 2026-12-15: build sem a variável, servidor com ela.
//
// Dois builds de produção (`next build`, banco LOCAL) e cinco execuções
// (`next start` na porta 3201):
//   build X, sem variável nenhuma:
//     1. execução com NEXT_PUBLIC_MODO_DEMONSTRACAO=1 (o incidente)  → demonstração
//     2. execução com MODO_DEMONSTRACAO=1                           → demonstração
//     3. execução sem variável                                        → loja comum
//   build Y, só com o nome antigo NEXT_PUBLIC_MODO_DEMONSTRACAO=1 (a Vercel hoje):
//     4. execução sem variável (transição: vale o nome antigo)        → demonstração
//     5. execução com MODO_DEMONSTRACAO=0 (ela decide)                → loja comum
// Depois da hidratação, a interface tem de seguir o servidor: faixa, aviso do
// checkout, links de WhatsApp e, na demonstração, o pagamento simulado; sem
// erro de hidratação no console. Nada é gravado: na loja comum, a compra não é
// enviada.
//
// Uso: pnpm db:local; pare o `pnpm dev:local` (o build usa a pasta .next);
// pnpm test:hidratacao. Demora: são dois builds.

import { execFileSync, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { chromium } from "@playwright/test"
import { confereBancoLocal, sql } from "../../scripts/banco-local.mjs"
import { abrirComAparelho } from "../helpers/aparelho.mjs"

const PORTA = 3201
const APP = `http://localhost:${PORTA}`

confereBancoLocal()
const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (await fetch("http://localhost:3200").then(() => true).catch(() => false)) {
  console.error("Pare o `pnpm dev:local` antes: o build de produção usa a pasta .next.")
  process.exit(2)
}

// O mesmo ambiente do `pnpm dev:local` (banco local, PIX e origem fictícios).
const base = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_SITE_URL: APP,
  PIX_KEY: "+5519900000000",
  PIX_KEY_TYPE: "",
  PIX_MERCHANT_NAME: "Essencia e Arte",
  PIX_MERCHANT_CITY: "PAULINIA",
  ORIGEM_HMAC_SEGREDO: "segredo-de-teste-local-com-mais-de-32-caracteres",
  ORIGEM_CABECALHO: "x-origem-teste",
  NEXT_TELEMETRY_DISABLED: "1",
}
/** O ambiente-base sem nenhuma das duas variáveis, mais as dadas. */
const ambiente = (variaveis = {}) => {
  const env = { ...base }
  delete env.NEXT_PUBLIC_MODO_DEMONSTRACAO
  delete env.MODO_DEMONSTRACAO
  return { ...env, ...variaveis }
}

// Catálogo do banco local: uma peça simples, com retirada.
const um = (q) => sql(q).split("\n")[0]
const PRODUTO = um("SELECT p.id FROM products p WHERE coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado' ORDER BY p.name LIMIT 1")
const COR = um(`SELECT o.id FROM options o WHERE o.type = 'color' AND o.is_active AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${PRODUTO}')) ORDER BY o.name LIMIT 1`)
const PRECO = Number(um(`SELECT base_price FROM products WHERE id = '${PRODUTO}'`))
const RETIRADA = um("SELECT id FROM options WHERE type = 'shipping' AND name ILIKE 'Retirar%' LIMIT 1")
const item = () => ({
  id: randomUUID(), displayName: "Peça de teste", categoryName: "Teste", imageSrc: null, totalPrice: PRECO,
  productionDays: { min: 3, max: 5 },
  wizardState: {
    step: 3, categorySlug: "", productId: PRODUTO, modelId: null, personalization: { enabled: false, name: "" },
    colors: { primaryId: COR, secondaryEnabled: false, secondaryId: null }, glitter: { enabled: false, glitterId: null, tasselColorId: null },
    extras: [], packaging: { type: "self", optionId: null, message: "" }, idempotencyKey: "hidratacao", productDrafts: {}, hasHydrated: true,
  },
})
const impressao = () =>
  um(`SELECT concat_ws('|', (SELECT count(*) FROM public.orders), (SELECT count(*) FROM public.customers), (SELECT count(*) FROM auth.users))`)

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const resultados = []
const confere = (nome, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "ok    " : "FALHOU"} ${nome}`)
  if (detalhe) console.log(`       ${detalhe}`)
}

const construir = (variaveis) => execFileSync("pnpm", ["exec", "next", "build"], { env: ambiente(variaveis), stdio: ["ignore", "ignore", "inherit"] })
const descreve = (v) => Object.entries(v).map(([k, x]) => `${k}=${x}`).join(", ") || "nenhuma"

async function cenario(nome, { variaveis, servidor }) {
  console.log(`\n== ${nome}: execução com ${descreve(variaveis)}`)
  const app = spawn("pnpm", ["exec", "next", "start", "-p", String(PORTA)], { env: ambiente(variaveis), stdio: "ignore", detached: true })
  try {
    for (let i = 0; i < 120 && !(await fetch(APP).then((r) => r.ok).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 500))
    const ctx = await browser.newContext()
    await ctx.route(/whatsapp\.com|wa\.me|viacep\.com\.br/, (r) => r.abort())
    const p = await ctx.newPage()
    p.setDefaultTimeout(30000)
    const avisos = []
    p.on("console", (m) => { if (m.type() === "error" || /hydrat/i.test(m.text())) avisos.push(m.text().slice(0, 160)) })
    p.on("pageerror", (e) => avisos.push(e.message.slice(0, 160)))

    await abrirComAparelho(p, APP + "/", {
      sacola: { items: [item()], delivery: { type: "pickup", shippingOptionId: RETIRADA, cep: "", shippingQuote: null, address: null } },
      compras: null,
    })
    await p.waitForLoadState("networkidle")
    await p.waitForTimeout(1500) // depois da hidratação (o que se mede aqui é o aviso dela)
    const faixa = await p.getByTestId("faixa-demonstracao").count()
    const whatsapp = await p.evaluate(() => [...document.querySelectorAll("a[href]")].filter((a) => /whatsapp\.com|wa\.me/.test(a.href)).length)
    // O checkout é desenhado só no navegador: se a hidratação divergiu, ele segue o build.
    let avisoCheckout = "não abriu"
    let nomeTravado = "não abriu"
    try {
      await p.locator('button[title="Minha Sacola"]').first().click({ timeout: 10000 })
      await p.getByRole("button", { name: "Finalizar Pedido" }).click({ timeout: 10000 })
      await p.locator("#cart-name").waitFor({ timeout: 10000 })
      avisoCheckout = await p.getByTestId("checkout-demonstracao").count()
      nomeTravado = await p.locator("#cart-name").evaluate((e) => e.hasAttribute("readonly"))
    } catch (e) {
      avisoCheckout = `não abriu (${e instanceof Error ? e.message.split("\n")[0].slice(0, 60) : "erro"})`
    }

    if (servidor) {
      const antes = impressao()
      let simulado = false
      if (avisoCheckout === 1) {
        await p.getByRole("button", { name: /Confirmar/ }).click()
        simulado = await p.getByTestId("pagamento-simulado").waitFor({ timeout: 15000 }).then(() => true).catch(() => false)
      }
      confere(`${nome}: servidor em demonstração → navegador em demonstração depois da hidratação`,
        faixa === 1 && whatsapp === 0 && avisoCheckout === 1 && nomeTravado === true,
        `faixa ${faixa}, links de WhatsApp ${whatsapp}, aviso do checkout ${avisoCheckout}, nome travado ${nomeTravado}`)
      confere(`${nome}: a compra é simulada e nada é gravado`, simulado && impressao() === antes, `simulada ${simulado}; ${antes} → ${impressao()}`)
    } else {
      confere(`${nome}: servidor comum → navegador comum depois da hidratação`,
        faixa === 0 && whatsapp > 0 && avisoCheckout === 0 && nomeTravado === false,
        `faixa ${faixa}, links de WhatsApp ${whatsapp}, aviso do checkout ${avisoCheckout}, nome travado ${nomeTravado}`)
    }
    confere(`${nome}: nenhum erro de hidratação nem de JavaScript no console`, avisos.length === 0, avisos.join(" | "))
    await ctx.close()
  } finally {
    try { process.kill(-app.pid, "SIGTERM") } catch {}
    await new Promise((r) => setTimeout(r, 800))
  }
}

let falhou = false
try {
  console.log("\n## build X: sem variável nenhuma")
  construir({})
  await cenario("1 (o incidente)", { variaveis: { NEXT_PUBLIC_MODO_DEMONSTRACAO: "1" }, servidor: true })
  await cenario("2", { variaveis: { MODO_DEMONSTRACAO: "1" }, servidor: true })
  await cenario("3", { variaveis: {}, servidor: false })
  console.log("\n## build Y: só o nome antigo, NEXT_PUBLIC_MODO_DEMONSTRACAO=1 (a Vercel hoje)")
  construir({ NEXT_PUBLIC_MODO_DEMONSTRACAO: "1" })
  await cenario("4 (transição)", { variaveis: {}, servidor: true })
  await cenario("5", { variaveis: { MODO_DEMONSTRACAO: "0" }, servidor: false })
} catch (e) {
  falhou = true
  console.error("ERRO:", e instanceof Error ? e.message.split("\n")[0] : e)
} finally {
  await browser.close()
}
const ok = resultados.filter(Boolean).length
console.log(`\n${ok} de ${resultados.length} verificações passaram${falhou ? " (com erro: ver acima)" : ""}.`)
process.exit(!falhou && ok === resultados.length ? 0 : 1)
