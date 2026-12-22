"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { CadastroDeAplicativo } from "@/components/auth/cadastro-de-aplicativo"

/** O primeiro aplicativo autenticador da conta (SEC-18); depois, o painel. */
export function AtivacaoDoSegundoFator() {
  const router = useRouter()
  const [concluido, setConcluido] = useState(false)
  if (concluido) {
    return <p className="text-sm text-muted-foreground" role="status">Verificação ativada. Abrindo o painel...</p>
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Além da senha, o painel pede um código de 6 números que muda a cada 30 segundos, gerado por um aplicativo
        autenticador no celular (por exemplo, Google Authenticator, Microsoft Authenticator ou o do seu gerenciador de
        senhas).
      </p>
      <p className="rounded-[var(--radius-md)] bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Ao confirmar, as outras sessões desta conta são encerradas: os outros aparelhos precisam entrar de novo, com a
        senha e o código.
      </p>
      <CadastroDeAplicativo
        textoDoBotao="Gerar o código QR"
        aoConcluir={() => {
          setConcluido(true)
          // A sessão nova (aal2) já está nos cookies: o servidor a lê no painel.
          router.replace("/admin")
          router.refresh()
        }}
      />
    </div>
  )
}
