import type { SupabaseClient, User } from "@supabase/supabase-js"
import { isAdmin } from "@/lib/auth/admin"
import { estadoDoSegundoFator, nivelDoToken, type EstadoDoSegundoFator } from "@/lib/auth/segundo-fator"

export type SessaoLida = {
  user: User
  estado: EstadoDoSegundoFator
  token: string
  /** O banco (is_admin()) confirmou a administração nesta sessão, agora. */
  administracaoNoBanco: boolean
}

type ClienteDaSessao = {
  auth: SupabaseClient["auth"]
  rpc: (funcao: "is_admin") => PromiseLike<{ data: unknown; error: unknown }>
}

/**
 * A sessão dos cookies, conferida no Auth (SEC-18): o token de acesso vai ao
 * getUser, que só o aceita se for válido e se a sessão ainda existir; os fatores
 * vêm dessa resposta (não do que está guardado no cookie), e o nível (aal), desse
 * mesmo token. Sem sessão, ou sessão recusada: null. Usada pelo src/proxy.ts e
 * por src/server/auth.ts.
 *
 * Para a administração com o token verificado, a palavra final é a do banco
 * (is_admin(), 20261228000002), que confere a sessão atual no Auth: o token
 * continua dizendo aal2 quando o Auth rebaixa a sessão (fator dela removido) ou
 * quando o fator dela some. Se o banco responde que não, o estado passa a
 * "falta_verificar": o painel pede o código, e verificar religa a sessão a um
 * fator. Se a consulta falha, as telas seguem o token, mas administracaoNoBanco
 * fica false, e requireAdmin recusa as ações.
 */
export async function lerSessao(supabase: ClienteDaSessao): Promise<SessaoLida | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) return null
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(session.access_token)
  if (error || !user) return null
  let estado = estadoDoSegundoFator(nivelDoToken(session.access_token), user.factors)
  let administracaoNoBanco = false
  if (estado === "verificado" && isAdmin(user)) {
    const { data, error: erroDoBanco } = await supabase.rpc("is_admin")
    if (!erroDoBanco && data === true) administracaoNoBanco = true
    else if (!erroDoBanco) estado = "falta_verificar"
  }
  return { user, estado, token: session.access_token, administracaoNoBanco }
}
