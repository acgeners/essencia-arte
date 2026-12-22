import type { SupabaseClient, User } from "@supabase/supabase-js"
import { estadoDoSegundoFator, nivelDoToken, type EstadoDoSegundoFator } from "@/lib/auth/segundo-fator"

export type SessaoLida = { user: User; estado: EstadoDoSegundoFator; token: string }

/**
 * A sessão dos cookies, conferida no Auth (SEC-18): o token de acesso vai ao
 * getUser, que só o aceita se for válido e se a sessão ainda existir; os fatores
 * vêm dessa resposta (não do que está guardado no cookie), e o nível (aal), desse
 * mesmo token. Sem sessão, ou sessão recusada: null. Usada pelo src/proxy.ts e
 * por src/server/auth.ts.
 */
export async function lerSessao(supabase: { auth: SupabaseClient["auth"] }): Promise<SessaoLida | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) return null
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(session.access_token)
  if (error || !user) return null
  return { user, estado: estadoDoSegundoFator(nivelDoToken(session.access_token), user.factors), token: session.access_token }
}
