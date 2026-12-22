// Segundo fator nos testes do painel (SEC-18), só no ambiente LOCAL: o painel exige
// o código de um aplicativo autenticador de toda conta de administração. Os testes
// cadastram o fator pela API de Auth local (como o aplicativo faria) e entram pela
// tela: senha, depois o código (tests/helpers/totp.mjs).
import { codigoTotp } from "./totp.mjs"

/**
 * Cadastra e confirma um fator TOTP na conta (pela API de Auth local). Devolve o
 * segredo, para gerar os códigos, e o token de acesso da sessão já verificada
 * (aal2). Confirmar o fator encerra as outras sessões da conta que estão só com a
 * senha (comportamento do Auth).
 */
export async function cadastrarComToken(status, email, senha) {
  if (new URL(status.API_URL).hostname !== "127.0.0.1") throw new Error("Só no Supabase local.")
  const pub = (token) => ({ apikey: status.ANON_KEY, Authorization: `Bearer ${token ?? status.ANON_KEY}`, "Content-Type": "application/json" })
  const pedir = async (caminho, token, corpo) => {
    const r = await fetch(`${status.API_URL}/auth/v1/${caminho}`, { method: "POST", headers: pub(token), body: JSON.stringify(corpo ?? {}) })
    const j = await r.json().catch(() => null)
    if (!r.ok) throw new Error(`segundo fator: ${caminho} → HTTP ${r.status} ${j?.error_code ?? ""}`)
    return j
  }
  const sessao = await pedir("token?grant_type=password", null, { email, password: senha })
  const fator = await pedir("factors", sessao.access_token, { factor_type: "totp", friendly_name: "Aplicativo de teste" })
  const desafio = await pedir(`factors/${fator.id}/challenge`, sessao.access_token)
  const verificada = await pedir(`factors/${fator.id}/verify`, sessao.access_token, { challenge_id: desafio.id, code: codigoTotp(fator.totp.secret) })
  return { segredo: fator.totp.secret, token: verificada.access_token }
}

/** Cadastra e confirma o fator; devolve o segredo (para entrar pela tela). */
export async function cadastrarSegundoFator(status, email, senha) {
  return (await cadastrarComToken(status, email, senha)).segredo
}

/**
 * O token de acesso de uma conta de administração com a sessão verificada (aal2),
 * para os testes que usam a API direto: desde o SEC-18 (20261228000002), só ele
 * vale como administração no banco.
 */
export async function tokenDeAdminVerificado(status, email, senha) {
  return (await cadastrarComToken(status, email, senha)).token
}

/** O endereço do painel (e não o das telas de entrada em /login). */
export const NO_PAINEL = /\/admin(\/|\?|#|$)/

/** Entra no painel pela tela: e-mail e senha, depois o código do aplicativo. */
export async function entrarNoPainel(pagina, app, email, senha, segredo) {
  await pagina.goto(app + "/login")
  await pagina.fill('input[name="email"]', email)
  await pagina.fill('input[name="password"]', senha)
  await Promise.all([pagina.waitForURL(/\/login\/verificacao/), pagina.click('button[type="submit"]')])
  await pagina.fill("#codigo", codigoTotp(segredo))
  await Promise.all([pagina.waitForURL(NO_PAINEL), pagina.click('button[type="submit"]')])
}

/**
 * SQL, SÓ para o banco local: a sessão verificada de teste de uma conta fictícia.
 * Desde a conferência da sessão (SEC-18, 20261228000002), is_admin() exige que o
 * session_id do token seja uma sessão aal2 que existe, é da própria conta e está
 * ligada a um fator verificado. A sessão de teste tem o id da conta; o fator de
 * teste também, e só é criado se a conta não tiver um fator verificado (as contas
 * que entram pela tela já têm o de verdade, e a sessão se liga a ele). Rodar uma
 * vez depois de criar a conta, fora das transações concorrentes: o INSERT de uma
 * linha que outra transação acabou de criar espera por ela. Mesma regra do
 * pg_temp.sessao_de_teste (supabase/tests/_harness.sql).
 */
export const sessaoDeTeste = (id) => `
  INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  SELECT u.id, u.id, 'Fator de teste', 'totp', 'verified', now(), now() FROM auth.users u
   WHERE u.id = '${id}' AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO auth.sessions (id, user_id, aal, factor_id, created_at, updated_at)
  SELECT u.id, u.id, 'aal2', (SELECT f.id FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified' ORDER BY f.created_at, f.id LIMIT 1), now(), now()
    FROM auth.users u WHERE u.id = '${id}'
  ON CONFLICT (id) DO NOTHING;`

/**
 * As declarações de uma sessão de administração verificada, para o psql
 * (request.jwt.claims): exigem a sessão de teste (sessaoDeTeste) no banco.
 */
export const declaracoesDeAdmin = (id) => JSON.stringify({ sub: id, role: "authenticated", aal: "aal2", session_id: id })
