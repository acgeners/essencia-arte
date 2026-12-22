"use client"

/**
 * Cadastro de um aplicativo autenticador (fator TOTP) na conta da sessão
 * (SEC-18): o código QR e a chave, e a confirmação com o primeiro código. Usado
 * na ativação (primeiro fator, sessão só com a senha) e na página Segurança do
 * painel (outro aparelho, sessão já verificada: o Auth exige aal2 para isso).
 * Cadastros não confirmados ficam de fora: saem antes de um novo e ao cancelar.
 */
import { useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { ehCodigo, mensagemDoSegundoFator } from "./mensagens-do-segundo-fator"

type Fator = { id: string; qr: string; segredo: string }

/**
 * Nome do aplicativo na lista da conta: o momento do cadastro, e um número se a
 * conta já tiver um com esse nome (o Auth recusa nome repetido).
 */
export function nomeDoAplicativo(quando: Date, existentes: readonly string[] = []): string {
  const data = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(quando)
  const base = `Aplicativo autenticador (${data})`
  let nome = base
  for (let n = 2; existentes.includes(nome); n++) nome = `${base} ${n}`
  return nome
}

const emGrupos = (t: string) => t.replace(/(.{4})/g, "$1 ").trim()

export function CadastroDeAplicativo({ textoDoBotao, aoConcluir }: { textoDoBotao: string; aoConcluir: () => void }) {
  const [fator, setFator] = useState<Fator | null>(null)
  const [codigo, setCodigo] = useState("")
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  /** Tira os cadastros não confirmados; devolve os nomes dos que ficam. */
  async function descartarNaoConfirmados(): Promise<string[]> {
    const sb = createClient()
    const { data } = await sb.auth.mfa.listFactors()
    const ficam: string[] = []
    for (const f of data?.all ?? []) {
      if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id })
      else if (f.friendly_name) ficam.push(f.friendly_name)
    }
    return ficam
  }

  async function iniciar() {
    setOcupado(true)
    setErro(null)
    try {
      const existentes = await descartarNaoConfirmados()
      const { data, error } = await createClient().auth.mfa.enroll({ factorType: "totp", friendlyName: nomeDoAplicativo(new Date(), existentes) })
      if (error || !data) setErro(mensagemDoSegundoFator(error))
      else setFator({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret })
    } catch {
      setErro(mensagemDoSegundoFator(null))
    }
    setOcupado(false)
  }

  async function confirmar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!fator) return
    if (!ehCodigo(codigo)) {
      setErro("Digite os 6 números que aparecem no aplicativo.")
      return
    }
    setOcupado(true)
    setErro(null)
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo })
      if (error) {
        setErro(mensagemDoSegundoFator(error))
        setCodigo("")
        setOcupado(false)
        return
      }
    } catch {
      setErro(mensagemDoSegundoFator(null))
      setOcupado(false)
      return
    }
    aoConcluir()
  }

  async function cancelar() {
    setOcupado(true)
    await descartarNaoConfirmados().catch(() => undefined)
    setFator(null)
    setCodigo("")
    setErro(null)
    setOcupado(false)
  }

  const aviso = erro && (
    <div role="alert" className="rounded-[var(--radius-md)] bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="erro-segundo-fator">
      {erro}
    </div>
  )

  if (!fator) {
    return (
      <div className="space-y-3">
        {aviso}
        <button
          type="button"
          onClick={iniciar}
          disabled={ocupado}
          className="flex h-10 w-full items-center justify-center rounded-[var(--radius-lg)] bg-primary text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {ocupado ? "Preparando..." : textoDoBotao}
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={confirmar} className="space-y-4" noValidate data-testid="cadastro-de-aplicativo">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>No aplicativo autenticador, escolha adicionar uma conta e leia o código QR.</li>
        <li>Digite abaixo o código de 6 números que aparecer.</li>
      </ol>
      <div className="flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- código QR gerado pelo Auth (data:) */}
        <img src={fator.qr} alt="Código QR para o aplicativo autenticador" width={192} height={192} className="rounded-md border border-border bg-white p-2" />
      </div>
      <div className="text-xs text-muted-foreground">
        <p>Se o aplicativo não ler o código QR, digite esta chave nele:</p>
        <p className="mt-1 select-all break-all rounded-md bg-muted/40 px-2 py-1.5 font-mono text-foreground" data-testid="chave-do-aplicativo">
          {emGrupos(fator.segredo)}
        </p>
      </div>
      {aviso}
      <div className="space-y-1">
        <label htmlFor="codigo-novo" className="text-sm font-medium text-foreground">Código</label>
        <input
          id="codigo-novo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
          disabled={ocupado}
          className="flex h-11 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-center font-mono text-lg tracking-[0.4em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={cancelar}
          disabled={ocupado}
          className="h-10 flex-1 rounded-[var(--radius-lg)] text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={ocupado}
          className="h-10 flex-[2] rounded-[var(--radius-lg)] bg-primary text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {ocupado ? "Confirmando..." : "Confirmar"}
        </button>
      </div>
    </form>
  )
}
