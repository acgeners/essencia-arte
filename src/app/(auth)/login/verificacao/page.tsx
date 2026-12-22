import { redirect } from "next/navigation"
import { lerAdministracao } from "@/server/auth"
import { ROTA_DA_VERIFICACAO, rotaPendente } from "@/lib/auth/segundo-fator"
import { BotaoSair, CartaoDeEntrada } from "@/components/auth/cartao-de-entrada"
import { VerificacaoDoCodigo } from "./verificacao-do-codigo"

export const metadata = { title: "Verificação em duas etapas" }

/** SEC-18: depois da senha, o código do aplicativo autenticador (sessão aal1 → aal2). */
export default async function PaginaDaVerificacao() {
  const admin = await lerAdministracao()
  if (!admin) redirect("/login")
  const pendente = rotaPendente(admin.estado)
  if (pendente !== ROTA_DA_VERIFICACAO) redirect(pendente ?? "/admin")

  const fatores = (admin.user.factors ?? [])
    .filter((f) => f.status === "verified" && f.factor_type === "totp")
    .map((f) => ({ id: f.id, nome: f.friendly_name || "Aplicativo autenticador" }))

  return (
    <CartaoDeEntrada titulo="Verificação em duas etapas">
      <VerificacaoDoCodigo fatores={fatores} />
      <p className="mt-6 text-xs text-muted-foreground">
        Sem acesso ao aplicativo? Use outro aparelho que você tenha cadastrado. Sem nenhum, a recuperação é feita
        pela responsável técnica do projeto, no Supabase.
      </p>
      <BotaoSair />
    </CartaoDeEntrada>
  )
}
