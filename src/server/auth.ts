import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/auth/admin"

/** Resposta padrão das server actions de admin para quem não é admin. */
export const NAO_AUTORIZADO = {
  success: false as const,
  error: "Acesso restrito a administradores.",
}

/**
 * Para server actions de admin. Server actions são endpoints públicos (qualquer
 * um pode chamá-las por POST), então cada uma confere o papel antes de agir,
 * em especial antes de usar a service role, que ignora RLS.
 * Devolve o cliente com a sessão do admin, ou null se não for admin.
 */
export async function requireAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user || !isAdmin(user)) return null
  return { supabase, user }
}
