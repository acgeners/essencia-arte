#!/usr/bin/env node
// Verificação em duas etapas do painel (SEC-18, 2026-12-22), no ambiente LOCAL
// (pnpm dev:local e o Supabase local, com o TOTP ligado no supabase/config.toml):
//   1. conta de administração sem fator: depois da senha, só a ativação; o
//      painel leva a ela; o banco não a aceita como administração (aal1); a
//      conta nova ganha o cadastro de cliente (gatilho, SEC-12); uma sessão
//      encerrada ("Sair", que encerra todas) não cadastra fator pela API, mesmo
//      com o token ainda dentro da validade;
//   2. ativação pela tela (código QR e chave, primeiro código): entra no painel;
//      a outra sessão da conta, aberta antes só com a senha, é encerrada; o
//      token antigo dela deixa de valer como administração no banco na hora;
//   3. nova entrada: senha, depois o código; código errado recusado com a
//      mensagem; o painel antes do código leva à verificação;
//   4. banco: token só de senha da conta com fator = não é administração (nem
//      direto na API); com o código (aal2), é;
//   5. Segurança: o único aplicativo não pode ser removido; um segundo é
//      cadastrado pela tela e depois removido (a sessão, que se ligou a ele no
//      cadastro, volta a pedir o código: comportamento do Auth);
//   6. recuperação (docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md §5): fatores
//      e sessões removidos no banco; a sessão do navegador acaba, a senha sozinha
//      não é administração no banco, e a próxima entrada volta à ativação.
// Uso: pnpm db:local; pnpm dev:local; pnpm test:segundo-fator
import { randomBytes } from "node:crypto"
import { APP, aba, browser, confere, contexto, resumo, sql, status } from "../helpers/painel-local.mjs"
import { codigoTotp } from "../helpers/totp.mjs"
import { NO_PAINEL } from "../helpers/segundo-fator.mjs"

const email = `segundo-fator-${randomBytes(3).toString("hex")}@teste.invalid`
const senha = randomBytes(12).toString("hex")
const criado = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { role: "admin" } }),
}).then((r) => r.json())
const pub = (t) => ({ apikey: status.ANON_KEY, Authorization: `Bearer ${t ?? status.ANON_KEY}`, "Content-Type": "application/json" })
const tokenDeSenha = async () =>
  (await fetch(`${status.API_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: pub(), body: JSON.stringify({ email, password: senha }) }).then((r) => r.json())).access_token
const ehAdminNoBanco = async (t) => fetch(`${status.API_URL}/rest/v1/rpc/is_admin`, { method: "POST", headers: pub(t), body: "{}" }).then((r) => r.json())
const fatores = () => sql(`SELECT count(*) FROM auth.mfa_factors WHERE user_id = '${criado.id}' AND status = 'verified'`)

async function entrarComSenha(p) {
  await p.goto(APP + "/login")
  await p.fill('input[name="email"]', email)
  await p.fill('input[name="password"]', senha)
  await p.click('button[type="submit"]')
}

let saida = 1
try {
  // 1. Sem fator -----------------------------------------------------------------
  const ctxAntiga = await contexto()
  const antiga = await aba(ctxAntiga)
  await entrarComSenha(antiga)
  await antiga.waitForURL(/\/login\/ativar-verificacao/)
  confere("sem fator", "depois da senha, a ativação (e não o painel)", antiga.url().endsWith("/login/ativar-verificacao"), antiga.url())
  await antiga.goto(APP + "/admin/pedidos")
  confere("sem fator", "o painel leva à ativação", /\/login\/ativar-verificacao/.test(antiga.url()), antiga.url())
  const tokenAntigo = await tokenDeSenha()
  confere("sem fator", "o banco não aceita a conta como administração só com a senha (aal1)", (await ehAdminNoBanco(tokenAntigo)) === false)
  confere("sem fator", "a conta nova ganhou o cadastro de cliente (gatilho handle_new_user, sem EXECUTE para ninguém)",
    sql(`SELECT count(*) FROM public.customers WHERE id = '${criado.id}'`) === "1")
  {
    // Ponto 3 da revisão: a sessão antiga, encerrada, não cadastra um fator pela API.
    const velha = await fetch(`${status.API_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: pub(), body: JSON.stringify({ email, password: senha }) }).then((r) => r.json())
    const outra = await tokenDeSenha()
    const saiu = await fetch(`${status.API_URL}/auth/v1/logout?scope=global`, { method: "POST", headers: pub(outra) })
    const tentativa = await fetch(`${status.API_URL}/auth/v1/factors`, {
      method: "POST", headers: pub(velha.access_token), body: JSON.stringify({ factor_type: "totp", friendly_name: "Tentativa" }),
    }).then(async (r) => `${r.status} ${(await r.json().catch(() => ({})))?.error_code ?? ""}`)
    confere("sem fator", "depois do \"Sair\" (todas as sessões), o token antigo ainda válido não cadastra fator (session_not_found)",
      saiu.status === 204 && tentativa === "403 session_not_found" && fatores() === "0", tentativa)
    await antiga.goto(APP + "/admin/pedidos")
    confere("sem fator", "e a aba que estava aberta volta à entrada", /\/login$/.test(antiga.url()), antiga.url())
    await entrarComSenha(antiga)
    await antiga.waitForURL(/\/login\/ativar-verificacao/)
  }

  // 2. Ativação pela tela ----------------------------------------------------------
  const ctx = await contexto()
  const p = await aba(ctx)
  await entrarComSenha(p)
  await p.waitForURL(/\/login\/ativar-verificacao/)
  await p.getByRole("button", { name: "Gerar o código QR" }).click()
  const chave = (await p.getByTestId("chave-do-aplicativo").innerText()).replace(/\s+/g, "")
  confere("ativação", "código QR e chave na tela", (await p.locator('img[alt^="Código QR"]').count()) === 1 && /^[A-Z2-7]{16,}$/.test(chave), `chave de ${chave.length} caracteres`)
  await p.fill("#codigo-novo", "000000" === codigoTotp(chave) ? "111111" : "000000")
  await p.getByRole("button", { name: "Confirmar" }).click()
  const erroAtivacao = await p.getByTestId("erro-segundo-fator").innerText()
  confere("ativação", "código errado recusado, com a mensagem", /incorreto ou vencido/.test(erroAtivacao), erroAtivacao)
  await p.fill("#codigo-novo", codigoTotp(chave))
  await Promise.all([p.waitForURL(NO_PAINEL), p.getByRole("button", { name: "Confirmar" }).click()])
  confere("ativação", "confirmada: entra no painel", NO_PAINEL.test(p.url()), p.url())
  confere("ativação", "um fator verificado na conta", fatores() === "1")
  await antiga.goto(APP + "/admin/pedidos")
  confere("ativação", "a sessão aberta antes só com a senha foi encerrada (volta à entrada)", /\/login$/.test(antiga.url()), antiga.url())
  confere("ativação", "o token antigo dela não vale mais como administração no banco", (await ehAdminNoBanco(tokenAntigo)) === false)
  await ctxAntiga.close()

  // 3. Nova entrada: senha e código ---------------------------------------------------
  await p.goto(APP + "/admin")
  await Promise.all([p.waitForURL(/\/$/), p.getByRole("button", { name: "Sair" }).first().click()])
  await entrarComSenha(p)
  await p.waitForURL(/\/login\/verificacao/)
  confere("entrada", "depois da senha, o código", p.url().endsWith("/login/verificacao"), p.url())
  await p.goto(APP + "/admin/produtos")
  confere("entrada", "o painel antes do código leva à verificação", /\/login\/verificacao/.test(p.url()), p.url())
  await p.fill("#codigo", "000000" === codigoTotp(chave) ? "111111" : "000000")
  await p.getByRole("button", { name: "Verificar" }).click()
  const erroEntrada = await p.getByTestId("erro-segundo-fator").innerText()
  confere("entrada", "código errado recusado, com a mensagem", /incorreto ou vencido/.test(erroEntrada), erroEntrada)
  await p.fill("#codigo", codigoTotp(chave))
  await Promise.all([p.waitForURL(NO_PAINEL), p.getByRole("button", { name: "Verificar" }).click()])
  confere("entrada", "com o código certo, o painel", NO_PAINEL.test(p.url()), p.url())

  // 4. Banco --------------------------------------------------------------------------
  const soSenha = await tokenDeSenha()
  confere("banco", "token só de senha da conta com fator: não é administração (direto na API)", (await ehAdminNoBanco(soSenha)) === false)
  const piso = (t) => fetch(`${status.API_URL}/rest/v1/rpc/piso_de_reversao`, { method: "POST", headers: pub(t), body: "{}" })
    .then(async (r) => `${r.status} ${(await r.json().catch(() => ({})))?.code ?? ""}`.trim())
  const recusa = await piso(soSenha)
  confere("banco", "e uma função só da administração recusa esse token (42501)", recusa === "403 42501", recusa)
  const [fatorId] = sql(`SELECT id FROM auth.mfa_factors WHERE user_id = '${criado.id}' AND status = 'verified'`).split("\n")
  const desafio = await fetch(`${status.API_URL}/auth/v1/factors/${fatorId}/challenge`, { method: "POST", headers: pub(soSenha), body: "{}" }).then((r) => r.json())
  const comCodigo = await fetch(`${status.API_URL}/auth/v1/factors/${fatorId}/verify`, {
    method: "POST", headers: pub(soSenha), body: JSON.stringify({ challenge_id: desafio.id, code: codigoTotp(chave) }),
  }).then((r) => r.json())
  confere("banco", "com o código (aal2), a mesma conta é administração e a função responde",
    (await ehAdminNoBanco(comCodigo.access_token)) === true && (await piso(comCodigo.access_token)) === "200", await piso(comCodigo.access_token))
  const cookies = await ctx.cookies()
  confere("banco", "a sessão do navegador (com o código) segue no painel", cookies.some((c) => c.name.includes("auth-token")))
  await p.goto(APP + "/admin/pedidos")
  confere("banco", "e o painel abre", NO_PAINEL.test(p.url()), p.url())

  // 5. Segurança -----------------------------------------------------------------------
  await p.goto(APP + "/admin/seguranca")
  const lista = p.getByTestId("aplicativos-da-conta")
  confere("segurança", "o único aplicativo não pode ser removido; recomenda um segundo",
    (await lista.getByRole("button", { name: "Remover" }).isDisabled()) && (await p.getByTestId("recomendacao-segundo-aplicativo").count()) === 1)
  await lista.getByRole("button", { name: "Adicionar outro aplicativo" }).click()
  await lista.getByRole("button", { name: "Gerar o código QR" }).click()
  const chave2 = (await p.getByTestId("chave-do-aplicativo").innerText()).replace(/\s+/g, "")
  await p.fill("#codigo-novo", codigoTotp(chave2))
  await lista.getByRole("button", { name: "Confirmar" }).click()
  await lista.getByRole("button", { name: "Remover" }).nth(1).waitFor()
  confere("segurança", "segundo aplicativo cadastrado pela tela (sessão verificada)", fatores() === "2")
  await lista.getByRole("button", { name: "Remover" }).nth(1).click()
  const janela = p.getByTestId("confirmacao")
  await janela.getByRole("button", { name: "Remover aplicativo" }).click()
  await janela.waitFor({ state: "hidden" })
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="aplicativos-da-conta"] li').length === 1)
  confere("segurança", "removido um dos dois; sobra um", fatores() === "1")
  await p.goto(APP + "/admin/pedidos")
  await p.waitForURL(/\/login\/verificacao|\/admin/)
  if (/\/login\/verificacao/.test(p.url())) {
    await p.fill("#codigo", codigoTotp(chave))
    await Promise.all([p.waitForURL(NO_PAINEL), p.getByRole("button", { name: "Verificar" }).click()])
  }
  confere("segurança", "com o aplicativo que ficou, o painel continua acessível", NO_PAINEL.test(p.url()), p.url())

  // 6. Recuperação: fatores e sessões removidos pela responsável técnica (no banco) ---------
  sql(`DELETE FROM auth.mfa_factors WHERE user_id = '${criado.id}'; DELETE FROM auth.sessions WHERE user_id = '${criado.id}';`)
  await p.goto(APP + "/admin")
  confere("recuperação", "fatores e sessões removidos: a sessão do navegador acabou", /\/login$/.test(p.url()), p.url())
  confere("recuperação", "sem fator, a senha sozinha não é administração no banco", (await ehAdminNoBanco(await tokenDeSenha())) === false)
  await entrarComSenha(p)
  await p.waitForURL(/\/login\/ativar-verificacao/)
  confere("recuperação", "sem os fatores, a entrada volta à ativação (cadastra um novo)", p.url().endsWith("/login/ativar-verificacao"), p.url())
  await ctx.close()
  saida = resumo()
} catch (e) {
  console.error("FALHOU:", e instanceof Error ? e.message : e)
  saida = 1
} finally {
  sql(`DELETE FROM auth.users WHERE id = '${criado.id}'`)
  await browser.close()
}
process.exit(saida)
