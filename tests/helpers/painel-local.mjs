// Base dos testes do painel no navegador que nasceram da validação funcional
// (2026-12-15): só no ambiente LOCAL, app (pnpm dev:local, porta 3200) e banco
// do Supabase local, com dados fictícios. A sacola é gravada antes de qualquer
// script do app (HIG-22).
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { randomBytes, randomUUID } from "node:crypto"
import { abrirComAparelho } from "./aparelho.mjs"
import { cadastrarSegundoFator, entrarNoPainel } from "./segundo-fator.mjs"
const RAIZ = new URL("../..", import.meta.url).pathname.replace(/\/$/, "")
const require = createRequire(RAIZ + "/package.json")
export const { chromium, devices } = require("@playwright/test")
const banco = await import(RAIZ + "/scripts/banco-local.mjs")
export const sql = banco.sql
banco.confereBancoLocal()

export const APP = "http://localhost:3200"
export const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { cwd: RAIZ, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
if (!(await fetch(APP).catch(() => null))?.ok) { console.error("App local fora do ar (pnpm dev:local)."); process.exit(2) }

export const um = (q) => sql(q).split("\n")[0]
export const HOJE = sql("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")
export const reais = (v) => "R$ " + v.toFixed(2).replace(".", ",")
export const semNbsp = (t) => t.replace(/ /g, " ")

// Catálogo local: uma caneta com um adicional físico; retirada e PAC.
export const PRODUTO = um("SELECT p.id FROM products p JOIN product_options po ON po.product_id = p.id JOIN options o ON o.id = po.option_id AND o.type = 'extra' WHERE coalesce(to_jsonb(p)->>'situacao', 'publicado') = 'publicado' ORDER BY p.name LIMIT 1")
export const NOME_PRODUTO = um(`SELECT name FROM products WHERE id = '${PRODUTO}'`)
export const PRECO = Number(um(`SELECT base_price FROM products WHERE id = '${PRODUTO}'`))
export const COR = um(`SELECT o.id FROM options o WHERE o.type = 'color' AND o.is_active AND (NOT EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id) OR EXISTS (SELECT 1 FROM product_options WHERE option_id = o.id AND product_id = '${PRODUTO}')) ORDER BY o.name LIMIT 1`)
export const EXTRA = um(`SELECT o.id FROM options o JOIN inventory i ON i.option_id = o.id JOIN product_options po ON po.option_id = o.id AND po.product_id = '${PRODUTO}' WHERE o.type = 'extra' AND o.is_tangible AND o.is_active ORDER BY o.name LIMIT 1`)
export const PRECO_EXTRA = Number(um(`SELECT price FROM options WHERE id = '${EXTRA}'`))
export const RETIRADA = um("SELECT id FROM options WHERE type = 'shipping' AND name ILIKE 'Retirar%' LIMIT 1")
export const TOTAL = PRECO + PRECO_EXTRA
export const estoque = () => Number(um(`SELECT quantity FROM inventory WHERE option_id = '${EXTRA}'`))

export const item = (comExtra = true) => ({
  id: randomUUID(), displayName: `Canetas – ${NOME_PRODUTO}`, categoryName: "Canetas", imageSrc: null,
  totalPrice: comExtra ? TOTAL : PRECO, productionDays: { min: 3, max: 5 },
  wizardState: {
    step: 3, categorySlug: "canetas", productId: PRODUTO, modelId: null, personalization: { enabled: false, name: "" },
    colors: { primaryId: COR, secondaryEnabled: false, secondaryId: null }, glitter: { enabled: false, glitterId: null, tasselColorId: null },
    extras: comExtra ? [EXTRA] : [], packaging: { type: "self", optionId: null, message: "" }, idempotencyKey: "validacao", productDrafts: {}, hasHydrated: true,
  },
})
export const RETIRADA_ENTREGA = { type: "pickup", shippingOptionId: RETIRADA, cep: "", shippingQuote: null, address: null }

const exe = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
export const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
export const errosDaPagina = []
export const chamadasExternas = []
export async function contexto(opcoes = {}) {
  const ctx = await browser.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo", ...opcoes })
  await ctx.route(/whatsapp\.com|wa\.me|viacep\.com\.br/, (r) => { chamadasExternas.push(new URL(r.request().url()).hostname); return r.abort() })
  return ctx
}
export async function aba(ctx) {
  const p = await ctx.newPage()
  p.setDefaultTimeout(30000)
  p.on("pageerror", (e) => errosDaPagina.push(e.message.slice(0, 160)))
  return p
}
/** Abre a loja com a sacola dada (gravada antes de o app carregar: HIG-22). */
export async function prepararSacola(p, itens, entrega = RETIRADA_ENTREGA) {
  await abrirComAparelho(p, APP + "/", { sacola: { items: itens, delivery: entrega }, compras: null })
}

/**
 * Admin fictício pela API de Auth local, com o segundo fator cadastrado (SEC-18:
 * o painel o exige); devolve a aba logada (senha e código) e a limpeza.
 */
export async function admin(ctxOpcoes = { viewport: { width: 1366, height: 900 } }) {
  const email = `validacao-${randomBytes(3).toString("hex")}@teste.invalid`
  const senha = randomBytes(12).toString("hex")
  const r = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { role: "admin" } }),
  }).then((x) => x.json())
  const segredo = await cadastrarSegundoFator(status, email, senha)
  const ctx = await contexto(ctxOpcoes)
  const pa = await aba(ctx)
  await entrarNoPainel(pa, APP, email, senha, segredo)
  return { pa, id: r.id, sair: async () => { await ctx.close(); sql(`DELETE FROM auth.users WHERE email = '${email}'`) } }
}

/**
 * Confirmação própria do sistema (onda 1a, no lugar do confirm() do navegador):
 * espera a janela, guarda o texto e clica no botão dado. Devolve o texto.
 */
export async function responderConfirmacao(p, botao, { timeout = 8000 } = {}) {
  const j = p.getByTestId("confirmacao")
  await j.waitFor({ timeout })
  const texto = (await j.innerText()).trim()
  await j.getByRole("button", { name: botao, exact: true }).click()
  return texto
}

/**
 * Confirma uma ação que roda com a janela aberta (excluir, remover). Se o sistema
 * recusar, a mensagem aparece na janela: devolve { ok: false, msg } e cancela.
 */
export async function confirmarAcao(p, botao, { timeout = 15000 } = {}) {
  const j = p.getByTestId("confirmacao")
  await j.waitFor({ timeout })
  await j.getByRole("button", { name: botao, exact: true }).click()
  const erro = j.getByTestId("erro-confirmacao")
  const r = await Promise.race([
    erro.waitFor({ timeout }).then(() => "erro"),
    j.waitFor({ state: "hidden", timeout }).then(() => "ok"),
  ])
  if (r === "ok") return { ok: true, msg: "" }
  const msg = (await erro.innerText()).trim()
  await j.getByRole("button", { name: "Cancelar", exact: true }).click()
  await j.waitFor({ state: "hidden", timeout })
  return { ok: false, msg }
}

export const resultados = []
export function confere(bloco, nome, ok, detalhe = "") {
  resultados.push({ bloco, nome, ok, detalhe })
  console.log(`${ok ? "ok    " : "FALHOU"} [${bloco}] ${nome}${detalhe ? `\n       ${detalhe}` : ""}`)
}
/** Imprime o resumo e devolve o código de saída (0 só se tudo passou). */
export function resumo() {
  const ok = resultados.filter((r) => r.ok).length
  console.log(`\n${ok} de ${resultados.length} verificações passaram (app e banco locais).${errosDaPagina.length ? ` Erros de página: ${errosDaPagina.join(" | ")}` : ""}${chamadasExternas.length ? ` Chamadas externas bloqueadas: ${chamadasExternas.join(", ")}` : ""}`)
  return resultados.length > 0 && ok === resultados.length ? 0 : 1
}
