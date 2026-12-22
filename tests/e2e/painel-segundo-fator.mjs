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
//      cadastro, é rebaixada pelo Auth; o banco deixa de aceitá-la, e o painel,
//      que segue o banco, pede o código do outro);
//   6. API direta, sem o painel: tokens aal2 ainda dentro da validade deixam de
//      valer como administração assim que a sessão deles muda no Auth: "Sair",
//      sessão apagada pela dona do projeto, fator da sessão removido pela API
//      (o Auth rebaixa a sessão) ou pela API de administração (o Auth mantém a
//      sessão aal2, e a renovação também; o banco recusa pelo fator);
//      e o SQL do procedimento (§6), que ancora a identidade na sessão
//      verificada atual, age como administração;
//   7. recuperação (docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md §5): fatores
//      e sessões removidos no banco; o token aal2 de antes deixa de valer na hora,
//      a sessão do navegador acaba, a senha sozinha não é administração no banco,
//      o SQL do §6 não acha sessão verificada, e a próxima entrada volta à ativação.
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
const srv = { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" }
const auth = (caminho, token, corpo, metodo = "POST") =>
  fetch(`${status.API_URL}/auth/v1/${caminho}`, { method: metodo, headers: pub(token), body: metodo === "DELETE" ? undefined : JSON.stringify(corpo ?? {}) })
const declaracoes = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString())
/** O nível da sessão do token no Auth (auth.sessions), ou "nenhuma". */
const sessaoNoAuth = (t) => sql(`SELECT coalesce((SELECT aal::text FROM auth.sessions WHERE id = '${declaracoes(t).session_id}'), 'nenhuma')`)
/** Entra com a senha e verifica o fator dado: devolve a sessão aal2 (tokens). */
async function sessaoVerificada(fator, segredo, entrada) {
  const s = entrada ?? (await auth("token?grant_type=password", null, { email, password: senha }).then((r) => r.json()))
  const d = await auth(`factors/${fator}/challenge`, s.access_token).then((r) => r.json())
  return auth(`factors/${fator}/verify`, s.access_token, { challenge_id: d.id, code: codigoTotp(segredo) }).then((r) => r.json())
}
/**
 * O SQL do procedimento, §6 (operações pela Management API em nome da conta): a
 * identidade aponta para a sessão verificada mais recente da conta que a regra
 * aceita (ligada a um fator verificado, dentro do prazo), numa transação, como o
 * dono do banco. Devolve o resultado de is_admin() ali. Sem o filtro do fator, a
 * sessão mais recente pode ser uma que o Auth mantém aal2 sem o fator (caso da
 * API de administração, acima).
 */
const comoNaSessaoAtual = () => sql(`BEGIN;
  SELECT set_config('request.jwt.claims',
           json_build_object('sub', s.user_id, 'role', 'authenticated', 'aal', 'aal2', 'session_id', s.id)::text, true)
    FROM auth.sessions s
    JOIN auth.mfa_factors f ON f.id = s.factor_id AND f.user_id = s.user_id AND f.status = 'verified'
   WHERE s.user_id = '${criado.id}' AND s.aal = 'aal2' AND (s.not_after IS NULL OR s.not_after > now())
   ORDER BY s.updated_at DESC NULLS LAST
   LIMIT 1;
  SET LOCAL ROLE authenticated;
  SELECT public.is_admin()::text;
  COMMIT;`).split("\n").filter(Boolean).pop()
/** Cadastra e confirma um fator novo com a sessão dada; a sessão passa a ser dele. */
async function fatorTemporario(sessao, nome) {
  const f = await auth("factors", sessao.access_token, { factor_type: "totp", friendly_name: nome }).then((r) => r.json())
  return { id: f.id, sessao: await sessaoVerificada(f.id, f.totp.secret, sessao) }
}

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
  await p.waitForFunction(() => location.pathname === "/login/verificacao" ||
    document.querySelectorAll('[data-testid="aplicativos-da-conta"] li').length === 1)
  confere("segurança", "removido um dos dois; sobra um", fatores() === "1")
  await p.goto(APP + "/admin/pedidos")
  await p.waitForURL(/\/login\/verificacao|\/admin/)
  confere("segurança", "removido o aplicativo que a sessão usou (o Auth a rebaixa), o painel pede o código do outro: segue o banco, e não o nível do token",
    /\/login\/verificacao/.test(p.url()), p.url())
  await p.fill("#codigo", codigoTotp(chave))
  await Promise.all([p.waitForURL(NO_PAINEL), p.getByRole("button", { name: "Verificar" }).click()])
  confere("segurança", "com o código do aplicativo que ficou, o painel volta", NO_PAINEL.test(p.url()), p.url())

  // 6. API direta: tokens aal2 desatualizados, sem passar pelo painel ---------------------
  // Todos os tokens abaixo são aal2 e estão dentro da validade (1 h): o PostgREST só
  // confere a assinatura; quem recusa é is_admin(), pela sessão no Auth.
  {
    const a = await sessaoVerificada(fatorId, chave)
    const valia = await ehAdminNoBanco(a.access_token)
    const saiu = await auth("logout?scope=local", a.access_token)
    confere("API direta", "\"Sair\": a sessão sai do Auth e o token aal2 dela deixa de valer na hora (função só da administração: 42501)",
      valia === true && saiu.status === 204 && sessaoNoAuth(a.access_token) === "nenhuma" &&
        (await ehAdminNoBanco(a.access_token)) === false && (await piso(a.access_token)) === "403 42501", await piso(a.access_token))
    const b = await sessaoVerificada(fatorId, chave)
    sql(`DELETE FROM auth.sessions WHERE id = '${declaracoes(b.access_token).session_id}'`)
    confere("API direta", "sessão apagada pela dona do projeto (DELETE em auth.sessions): o token aal2 dela deixa de valer",
      (await ehAdminNoBanco(b.access_token)) === false)
  }
  {
    const t = await fatorTemporario(await sessaoVerificada(fatorId, chave), "Temporário A")
    const valia = await ehAdminNoBanco(t.sessao.access_token)
    const removeu = await auth(`factors/${t.id}`, t.sessao.access_token, null, "DELETE")
    confere("API direta", "fator da sessão removido pela própria conta: o Auth rebaixa a sessão (aal1) e o token aal2 dela deixa de valer",
      valia === true && removeu.ok && sessaoNoAuth(t.sessao.access_token) === "aal1" && (await ehAdminNoBanco(t.sessao.access_token)) === false,
      `${removeu.status} ${sessaoNoAuth(t.sessao.access_token)}`)
  }
  {
    const t = await fatorTemporario(await sessaoVerificada(fatorId, chave), "Temporário B")
    const valia = await ehAdminNoBanco(t.sessao.access_token)
    const removeu = await fetch(`${status.API_URL}/auth/v1/admin/users/${criado.id}/factors/${t.id}`, { method: "DELETE", headers: srv })
    const renovada = await auth("token?grant_type=refresh_token", null, { refresh_token: t.sessao.refresh_token }).then((r) => r.json())
    confere("API direta", "fator removido pela API de administração (botão do painel do Supabase): o Auth mantém a sessão aal2 e a renova com aal2; o banco recusa os dois tokens",
      valia === true && removeu.ok && sessaoNoAuth(t.sessao.access_token) === "aal2" && declaracoes(renovada.access_token).aal === "aal2" &&
        (await ehAdminNoBanco(t.sessao.access_token)) === false && (await ehAdminNoBanco(renovada.access_token)) === false,
      `${removeu.status} ${sessaoNoAuth(t.sessao.access_token)}`)
  }
  confere("API direta", "sobrou só o aplicativo da conta, e a sessão do navegador continua no painel", fatores() === "1" &&
    (await p.goto(APP + "/admin/pedidos"), NO_PAINEL.test(p.url())), p.url())
  confere("API direta", "procedimento §6: a identidade ancorada na sessão verificada atual (a do navegador) age como administração",
    comoNaSessaoAtual() === "true", comoNaSessaoAtual())

  // 7. Recuperação: fatores e sessões removidos pela responsável técnica (no banco) ---------
  const antesDaRecuperacao = await sessaoVerificada(fatorId, chave)
  sql(`DELETE FROM auth.sessions WHERE user_id = '${criado.id}'; DELETE FROM auth.mfa_factors WHERE user_id = '${criado.id}';`)
  confere("recuperação", "o token aal2 de antes da recuperação, ainda dentro da validade, deixa de valer na hora",
    (await ehAdminNoBanco(antesDaRecuperacao.access_token)) === false)
  confere("recuperação", "procedimento §6 depois da recuperação: sem sessão verificada, a identidade não age como administração",
    comoNaSessaoAtual() === "false", comoNaSessaoAtual())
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
