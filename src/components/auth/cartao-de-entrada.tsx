import Link from "next/link"

/** A moldura das telas de entrada do painel (senha e segundo fator). */
export function CartaoDeEntrada({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <Link href="/">
            <p className="font-display text-3xl font-semibold text-foreground">
              Essência <span className="text-primary">&</span> Arte
            </p>
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">Painel Administrativo</p>
        </div>
        <div className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-card sm:p-8">
          <h1 className="mb-4 text-lg font-semibold text-foreground">{titulo}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Sair (todas as sessões da conta, como o "Sair" do painel). */
export function BotaoSair({ texto = "Sair" }: { texto?: string }) {
  return (
    <form action="/logout" method="POST" className="mt-6 text-center">
      <button type="submit" className="text-xs text-muted-foreground hover:text-primary">
        {texto}
      </button>
    </form>
  )
}
