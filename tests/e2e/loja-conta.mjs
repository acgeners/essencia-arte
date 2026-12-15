#!/usr/bin/env node
// Conta do cliente na loja (VF-09) no navegador, contra o app e o banco LOCAIS:
// cadastro, Minha conta, nome editado e sair. Confere também as mensagens da
// loja (UI-11): o sucesso ("Nome atualizado!") e o erro ("As senhas não
// coincidem.") aparecem, e há um só lugar de mensagens na página.
// Cria um cliente fictício (e-mail .invalid) no Auth local e o apaga no fim.
//
// Uso: pnpm db:local; pnpm dev:local (outro terminal); pnpm test:conta
import { randomBytes } from "node:crypto"
import * as c from "../helpers/painel-local.mjs"
const { sql, um, APP, confere } = c
const B = "conta"
const EMAIL = `cliente-exemplo-${randomBytes(3).toString("hex")}@teste.invalid`
const nomeGravado = () => um(`SELECT c.full_name FROM customers c JOIN auth.users u ON u.id = c.id WHERE u.email = '${EMAIL}'`)
const mensagem = (p, texto) => p.locator("[data-sonner-toast]", { hasText: texto })

try {
  const ctx = await c.contexto({ viewport: { width: 1280, height: 860 } })
  const q = await c.aba(ctx)
  await q.goto(APP + "/minha-conta")
  await q.getByRole("button", { name: "Cadastre-se" }).click()
  await q.fill("#signup-name", "Cliente Exemplo Conta")
  await q.fill("#signup-email", EMAIL)
  await q.fill("#signup-password", randomBytes(10).toString("hex"))
  await q.getByRole("button", { name: "Criar conta" }).click()
  await q.getByRole("button", { name: "Sair da conta" }).waitFor()
  for (let i = 0; i < 20 && !nomeGravado(); i++) await q.waitForTimeout(250)
  confere(B, "cadastro cria o cliente e abre Minha conta", nomeGravado() === "Cliente Exemplo Conta", `cliente: ${nomeGravado() || "nenhum"}`)

  await q.getByRole("button", { name: "Meu Perfil" }).click()
  await q.getByRole("button", { name: /Alterar nome/ }).click()
  await q.locator("#name").fill("Cliente Exemplo Conta Editado")
  await q.getByRole("button", { name: "Salvar" }).first().click()
  const sucesso = await mensagem(q, "Nome atualizado!").waitFor({ timeout: 8000 }).then(() => true, () => false)
  for (let i = 0; i < 20 && nomeGravado() !== "Cliente Exemplo Conta Editado"; i++) await q.waitForTimeout(250)
  confere(B, "UI-11: editar o nome mostra \"Nome atualizado!\" e grava o nome",
    sucesso && nomeGravado() === "Cliente Exemplo Conta Editado", `mensagem: ${sucesso ? "apareceu" : "não apareceu"}; nome: ${nomeGravado()}`)

  // Erro de validação do próprio servidor, sem tocar no Auth: as senhas novas diferem.
  await q.getByRole("button", { name: /Alterar senha/ }).first().click()
  await q.locator("#current_password").fill("qualquer-coisa")
  await q.locator("#new_password").fill("nova-senha-1")
  await q.locator("#confirm_password").fill("nova-senha-2")
  await q.locator("form").filter({ has: q.locator("#confirm_password") }).getByRole("button", { name: "Alterar senha" }).click()
  const erro = await mensagem(q, "As senhas não coincidem.").waitFor({ timeout: 8000 }).then(() => true, () => false)
  confere(B, "UI-11: um erro aparece como mensagem (\"As senhas não coincidem.\")", erro, erro ? "" : "não apareceu")

  const lugares = await q.locator("[data-sonner-toaster]").count()
  confere(B, "UI-11: um só lugar de mensagens na página (nada repetido)", lugares === 1, `${lugares}`)

  await q.getByRole("button", { name: "Sair da conta" }).click()
  await q.getByRole("button", { name: "Sair da conta" }).waitFor({ state: "detached" }).catch(() => {})
  await q.goto(APP + "/minha-conta")
  const saiu = await q.getByRole("button", { name: "Cadastre-se" }).waitFor({ timeout: 10000 }).then(() => true, () => false)
  const logado = await q.getByRole("button", { name: "Sair da conta" }).count()
  confere(B, "sair encerra a sessão (Minha conta volta a pedir entrada)", saiu && logado === 0, `${q.url().replace(APP, "")}; botão Sair: ${logado}`)
  await ctx.close()
} catch (e) {
  console.log("ERRO:", e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : e)
} finally {
  sql(`DELETE FROM customers WHERE id IN (SELECT id FROM auth.users WHERE email = '${EMAIL}'); DELETE FROM auth.users WHERE email = '${EMAIL}';`)
  await c.browser.close()
  process.exit(c.resumo())
}
