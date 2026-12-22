"use server"

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { ENTRADA_EM_DEMONSTRACAO, ehAdministracao, emDemonstracao } from "@/lib/demonstracao"
import { estadoDoSegundoFator, nivelDoToken, rotaPendente } from "@/lib/auth/segundo-fator"

export async function login(formData: FormData) {
  const email = formData.get("email") as string
  const password = formData.get("password") as string
  const next = (formData.get("next") as string | null) || "/admin"

  if (!email || !password) {
    return { error: "E-mail e senha são obrigatórios." }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    return { error: "E-mail ou senha inválidos." }
  }

  // SEC-19: na demonstração, só a administração entra; a sessão de outra conta
  // é desfeita na hora (só esta sessão).
  if (emDemonstracao() && !ehAdministracao(data.user)) {
    await supabase.auth.signOut({ scope: "local" })
    return { error: ENTRADA_EM_DEMONSTRACAO }
  }

  // SEC-18: a administração vai antes à verificação do código (ou à ativação do
  // primeiro fator). O redirect de uma action desenha o destino na mesma resposta,
  // sem passar pelo proxy: o destino já tem de ser a tela certa.
  const pendente = ehAdministracao(data.user) && data.session
    ? rotaPendente(estadoDoSegundoFator(nivelDoToken(data.session.access_token), data.user.factors))
    : null
  redirect(pendente ?? next)
}
