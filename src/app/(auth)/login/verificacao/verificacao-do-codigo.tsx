"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { ehCodigo, mensagemDoSegundoFator } from "@/components/auth/mensagens-do-segundo-fator"

type Fator = { id: string; nome: string }

export function VerificacaoDoCodigo({ fatores }: { fatores: Fator[] }) {
  const router = useRouter()
  const [fatorId, setFatorId] = useState(fatores[0]?.id ?? "")
  const [codigo, setCodigo] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function verificar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ehCodigo(codigo)) {
      setErro("Digite os 6 números que aparecem no aplicativo.")
      return
    }
    setEnviando(true)
    setErro(null)
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: fatorId, code: codigo })
      if (error) {
        setErro(mensagemDoSegundoFator(error))
        setCodigo("")
        setEnviando(false)
        return
      }
    } catch {
      setErro(mensagemDoSegundoFator(null))
      setEnviando(false)
      return
    }
    // A sessão nova (aal2) já está nos cookies: o servidor a lê no painel.
    router.replace("/admin")
    router.refresh()
  }

  return (
    <form onSubmit={verificar} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">
        Abra o aplicativo autenticador e digite o código de 6 números da Essência &amp; Arte.
      </p>
      {erro && (
        <div role="alert" className="rounded-[var(--radius-md)] bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="erro-segundo-fator">
          {erro}
        </div>
      )}
      {fatores.length > 1 && (
        <div className="space-y-1">
          <label htmlFor="fator" className="text-sm font-medium text-foreground">Aplicativo</label>
          <select
            id="fator"
            value={fatorId}
            onChange={(e) => setFatorId(e.target.value)}
            className="flex h-10 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-sm"
          >
            {fatores.map((f) => (
              <option key={f.id} value={f.id}>{f.nome}</option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-1">
        <label htmlFor="codigo" className="text-sm font-medium text-foreground">Código</label>
        <input
          id="codigo"
          name="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
          disabled={enviando}
          className="flex h-11 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-center font-mono text-lg tracking-[0.4em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <button
        type="submit"
        disabled={enviando || !fatorId}
        className="flex h-10 w-full items-center justify-center rounded-[var(--radius-lg)] bg-primary text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
      >
        {enviando ? "Verificando..." : "Verificar"}
      </button>
    </form>
  )
}
