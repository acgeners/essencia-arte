import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/auth/admin"
import { lerSessao } from "@/lib/auth/sessao"

/** Resposta padrão das server actions de admin para quem não é admin. */
export const NAO_AUTORIZADO = {
  success: false as const,
  error: "Acesso restrito a administradores.",
}

/**
 * A conta de administração da sessão, em qualquer estado do segundo fator (as
 * telas de verificação e de ativação precisam dela antes do aal2). Para agir no
 * painel, requireAdmin.
 */
export async function lerAdministracao() {
  const supabase = await createClient()
  const sessao = await lerSessao(supabase)
  if (!sessao || !isAdmin(sessao.user)) return null
  return { supabase, ...sessao }
}

/**
 * Para server actions de admin. Server actions são endpoints públicos (qualquer
 * um pode chamá-las por POST), então cada uma confere o papel antes de agir,
 * em especial antes de usar a service role, que ignora RLS.
 * SEC-18: só com o segundo fator verificado nesta sessão (aal2); sem ele, a
 * mesma recusa de quem não é admin (as telas levam à verificação antes).
 * A palavra final é a do banco, is_admin() (20261228000002), consultada em
 * lerSessao: a sessão do token ainda existe, continua verificada, e o fator dela
 * também. Sem essa confirmação (inclusive se a consulta falhar), a ação não segue;
 * vale também para as que usam a service role (as imagens), que não passam pela RLS.
 * Devolve o cliente com a sessão do admin, ou null.
 */
export async function requireAdmin() {
  const admin = await lerAdministracao()
  if (!admin || admin.estado !== "verificado" || !admin.administracaoNoBanco) return null
  return { supabase: admin.supabase, user: admin.user }
}
