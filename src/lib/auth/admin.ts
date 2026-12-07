import type { User } from "@supabase/supabase-js"

/**
 * Admin = `app_metadata.role === "admin"` no Supabase Auth. É a mesma regra da
 * função `public.is_admin()` do banco, que protege as tabelas via RLS. Só a
 * service role grava `app_metadata`, então o usuário não consegue se promover.
 * Para tornar alguém admin, ver README ("Administradores").
 */
export function isAdmin(user: Pick<User, "app_metadata"> | null | undefined): boolean {
  return user?.app_metadata?.role === "admin"
}
