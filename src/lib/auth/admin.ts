import type { User } from "@supabase/supabase-js"

/**
 * Admin = `app_metadata.role === "admin"` no Supabase Auth. É o papel que a
 * função `public.is_admin()` do banco, que protege as tabelas via RLS, também
 * exige; ela confere ainda a sessão verificada (SEC-18, 20261228000002; no app,
 * requireAdmin em src/server/auth.ts). Só a service role grava `app_metadata`,
 * então o usuário não consegue se promover.
 * Para tornar alguém admin, ver README ("Administradores").
 */
export function isAdmin(user: Pick<User, "app_metadata"> | null | undefined): boolean {
  return user?.app_metadata?.role === "admin"
}
