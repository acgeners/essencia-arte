"use server"

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

/**
 * SEC-18: sessão sem entrada recente com a senha não cadastra o primeiro fator
 * pela tela. Sai só desta sessão (as outras da conta continuam) e volta à
 * entrada com a senha.
 */
export async function entrarDeNovo() {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: "local" })
  redirect("/login")
}
