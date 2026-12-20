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
const SENHA = randomBytes(10).toString("hex")
const NOVA_SENHA = randomBytes(10).toString("hex")
const enderecos = () => sql(`SELECT coalesce(string_agg(coalesce(label, '-') || ':' || number || ':' || is_default, ',' ORDER BY label), '') FROM customer_addresses a JOIN auth.users u ON u.id = a.customer_id WHERE u.email = '${EMAIL}'`)
const esperarEnderecos = async (p, valor) => { for (let i = 0; i < 40 && enderecos() !== valor; i++) await p.waitForTimeout(250); return enderecos() }

try {
  const ctx = await c.contexto({ viewport: { width: 1280, height: 860 } })
  const q = await c.aba(ctx)
  await q.goto(APP + "/minha-conta")
  await q.getByRole("button", { name: "Cadastre-se" }).click()
  await q.fill("#signup-name", "Cliente Exemplo Conta")
  await q.fill("#signup-email", EMAIL)
  await q.fill("#signup-password", SENHA)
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

  // Troca de senha bem-sucedida: com a senha atual certa; a nova passa a valer no Auth.
  await q.locator("#current_password").fill(SENHA)
  await q.locator("#new_password").fill(NOVA_SENHA)
  await q.locator("#confirm_password").fill(NOVA_SENHA)
  await q.locator("form").filter({ has: q.locator("#confirm_password") }).getByRole("button", { name: "Alterar senha" }).click()
  const senhaOk = await mensagem(q, "Senha alterada com sucesso!").waitFor({ timeout: 8000 }).then(() => true, () => false)
  const entraComNova = await fetch(`${c.status.API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: c.status.ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: NOVA_SENHA }),
  }).then((r) => r.status)
  confere(B, "senha: com a atual certa, troca (\"Senha alterada com sucesso!\") e a nova passa a valer", senhaOk && entraComNova === 200, `mensagem: ${senhaOk}; entrar com a nova: HTTP ${entraComNova}`)

  // Endereços (HIG-25): criar dois, marcar o padrão, editar e remover.
  await q.getByRole("button", { name: "Endereços", exact: true }).click()
  const novoEndereco = async (apelido, numero) => {
    await q.getByRole("button", { name: /Novo endereço/ }).first().click()
    await q.locator("#label").fill(apelido)
    await q.locator("#zip_code").fill("13140735")
    await q.locator("#street").fill("Rua de Exemplo")
    await q.locator("#number").fill(numero)
    await q.locator("#district").fill("Centro")
    await q.locator("#city").fill("Paulinia")
    await q.locator("#state").selectOption("SP")
    await q.locator("form").filter({ has: q.locator("#zip_code") }).getByRole("button", { name: "Salvar" }).click()
    return mensagem(q, "Endereço adicionado!").last().waitFor({ timeout: 8000 }).then(() => true, () => false)
  }
  const criou1 = await novoEndereco("Casa", "10")
  const criou2 = await novoEndereco("Trabalho", "200")
  const dois = await esperarEnderecos(q, "Casa:10:false,Trabalho:200:false")
  const cartao = (apelido) => q.locator("div.space-y-3 > div").filter({ hasText: apelido })
  await cartao("Trabalho").getByTitle("Definir como padrão").click()
  const padrao = await esperarEnderecos(q, "Casa:10:false,Trabalho:200:true")
  await cartao("Casa").getByTitle("Editar").click()
  await q.locator("#number").fill("20")
  await q.locator("form").filter({ has: q.locator("#zip_code") }).getByRole("button", { name: "Salvar" }).click()
  const editado = await esperarEnderecos(q, "Casa:20:false,Trabalho:200:true")
  await cartao("Casa").getByTitle("Remover").click()
  // Onda 1a: confirmação própria, com o endereço identificado.
  const pedidoRemover = await c.responderConfirmacao(q, "Remover endereço").catch(() => "")
  const removido = await esperarEnderecos(q, "Trabalho:200:true")
  confere(B, "endereços: cria dois, marca o padrão, edita e remove; o banco acompanha cada passo",
    criou1 && criou2 && dois === "Casa:10:false,Trabalho:200:false" && padrao.endsWith("Trabalho:200:true") && editado === "Casa:20:false,Trabalho:200:true" && removido === "Trabalho:200:true" &&
      /Remover o endereço "Casa"\?/.test(pedidoRemover),
    `criou: ${criou1}/${criou2}; ${dois} → ${padrao} → ${editado} → ${removido}; confirmação: ${pedidoRemover.split("\n")[0]}`)

  const lugares = await q.locator("[data-sonner-toaster]").count()
  confere(B, "UI-11: um só lugar de mensagens na página (nada repetido)", lugares === 1, `${lugares}`)

  await q.getByRole("button", { name: "Minha Conta", exact: true }).click()
  await q.getByRole("button", { name: "Sair da conta" }).click()
  await q.getByRole("button", { name: "Sair da conta" }).waitFor({ state: "detached" }).catch(() => {})
  await q.goto(APP + "/minha-conta")
  const saiu = await q.getByRole("button", { name: "Cadastre-se" }).waitFor({ timeout: 10000 }).then(() => true, () => false)
  const logado = await q.getByRole("button", { name: "Sair da conta" }).count()
  confere(B, "sair encerra a sessão (Minha conta volta a pedir entrada)", saiu && logado === 0, `${q.url().replace(APP, "")}; botão Sair: ${logado}`)
  await ctx.close()
} catch (e) {
  // Um erro no meio do roteiro conta como falha (antes, a saída podia ficar verde).
  confere(B, "roteiro do navegador", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" / ") : String(e))
} finally {
  sql(`DELETE FROM customers WHERE id IN (SELECT id FROM auth.users WHERE email = '${EMAIL}'); DELETE FROM auth.users WHERE email = '${EMAIL}';`)
  await c.browser.close()
  process.exit(c.resumo())
}
