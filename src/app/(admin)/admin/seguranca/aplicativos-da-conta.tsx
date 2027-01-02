"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ShieldCheck } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { CadastroDeAplicativo } from "@/components/auth/cadastro-de-aplicativo"
import { mensagemDoSegundoFator } from "@/components/auth/mensagens-do-segundo-fator"

type Fator = { id: string; nome: string; criadoEm: string }

const dataCurta = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso))

export function AplicativosDaConta({ fatores }: { fatores: Fator[] }) {
  const router = useRouter()
  const [adicionando, setAdicionando] = useState(false)
  const [confirmar, confirmacao] = useConfirmacao()
  const ultimo = fatores.length <= 1

  async function remover(f: Fator) {
    await confirmar({
      titulo: `Remover "${f.nome}"?`,
      descricao:
        "O aplicativo deixa de gerar códigos para esta conta. Os outros aplicativos cadastrados continuam valendo. " +
        "Se esta sessão usou o código dele, o painel vai pedir o código de outro aplicativo.",
      confirmar: "Remover aplicativo",
      destrutiva: true,
      executando: "Removendo...",
      executar: async () => {
        const { error } = await createClient().auth.mfa.unenroll({ factorId: f.id })
        if (error) return mensagemDoSegundoFator(error)
        toast.success("Aplicativo removido.")
        router.refresh()
        return null
      },
    })
  }

  return (
    <section className="space-y-4 rounded-[var(--radius-lg)] border border-border bg-card p-4" data-testid="aplicativos-da-conta">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <ShieldCheck className="h-4 w-4 text-primary" /> Aplicativos autenticadores
      </h2>
      <ul className="divide-y divide-border">
        {fatores.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <span className="font-medium text-foreground">{f.nome}</span>
              <span className="ml-2 text-xs text-muted-foreground">desde {dataCurta(f.criadoEm)}</span>
            </span>
            <button
              type="button"
              onClick={() => remover(f)}
              disabled={ultimo}
              title={ultimo ? "É o único aplicativo da conta: cadastre outro antes de remover este." : undefined}
              className="rounded-md px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
      {ultimo && (
        <p className="text-xs text-muted-foreground" data-testid="recomendacao-segundo-aplicativo">
          Recomendado: cadastre um segundo aplicativo (outro aparelho) para não perder o acesso se este se perder.
        </p>
      )}
      {adicionando ? (
        <CadastroDeAplicativo
          textoDoBotao="Gerar o código QR"
          aoConcluir={() => {
            setAdicionando(false)
            toast.success("Aplicativo cadastrado.")
            router.refresh()
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdicionando(true)}
          className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
        >
          Adicionar outro aplicativo
        </button>
      )}
      {confirmacao}
    </section>
  )
}
