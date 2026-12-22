import { redirect } from "next/navigation"
import { lerAdministracao } from "@/server/auth"
import { agoraDoServidor } from "@/server/agora"
import { ROTA_DA_ATIVACAO, SENHA_RECENTE_MINUTOS, declaracoesDoToken, entrouComSenhaHaPouco, rotaPendente } from "@/lib/auth/segundo-fator"
import { BotaoSair, CartaoDeEntrada } from "@/components/auth/cartao-de-entrada"
import { AtivacaoDoSegundoFator } from "./ativacao-do-segundo-fator"
import { entrarDeNovo } from "./actions"

export const metadata = { title: "Ativar a verificação em duas etapas" }

/**
 * SEC-18: a conta de administração sem fator cadastra o primeiro antes de usar o
 * painel. Só com a senha digitada há pouco (SENHA_RECENTE_MINUTOS): uma sessão
 * antiga, esquecida noutro aparelho, precisa entrar de novo antes.
 */
export default async function PaginaDaAtivacao() {
  const admin = await lerAdministracao()
  if (!admin) redirect("/login")
  const pendente = rotaPendente(admin.estado)
  if (pendente !== ROTA_DA_ATIVACAO) redirect(pendente ?? "/admin")

  const recente = entrouComSenhaHaPouco(declaracoesDoToken(admin.token)?.amr, agoraDoServidor().getTime())

  return (
    <CartaoDeEntrada titulo="Ativar a verificação em duas etapas">
      {recente ? (
        <AtivacaoDoSegundoFator />
      ) : (
        <div className="space-y-4" data-testid="entrar-de-novo">
          <p className="text-sm text-muted-foreground">
            O painel passou a pedir, além da senha, um código de um aplicativo autenticador. Por segurança, a ativação
            só é feita logo depois de entrar com a senha (até {SENHA_RECENTE_MINUTOS} minutos).
          </p>
          <form action={entrarDeNovo}>
            <button
              type="submit"
              className="flex h-10 w-full items-center justify-center rounded-[var(--radius-lg)] bg-primary text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              Entrar de novo com a senha
            </button>
          </form>
        </div>
      )}
      <BotaoSair />
    </CartaoDeEntrada>
  )
}
