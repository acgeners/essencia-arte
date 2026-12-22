// Segundo fator nos testes do painel (SEC-18), só no ambiente LOCAL: o painel exige
// o código de um aplicativo autenticador de toda conta de administração. Os testes
// cadastram o fator pela API de Auth local (como o aplicativo faria) e entram pela
// tela: senha, depois o código (tests/helpers/totp.mjs).
import { codigoTotp } from "./totp.mjs"

/**
 * Cadastra e confirma um fator TOTP na conta (pela API de Auth local). Devolve o
 * segredo, para gerar os códigos. Confirmar o fator encerra as outras sessões
 * da conta que estão só com a senha (comportamento do Auth).
 */
export async function cadastrarSegundoFator(status, email, senha) {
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
  await pedir(`factors/${fator.id}/verify`, sessao.access_token, { challenge_id: desafio.id, code: codigoTotp(fator.totp.secret) })
  return fator.totp.secret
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

/** As declarações de uma sessão de administração verificada, para o psql (request.jwt.claims). */
export const declaracoesDeAdmin = (id) => JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" })
