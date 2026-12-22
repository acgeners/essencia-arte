import { redirect } from "next/navigation"
import { lerAdministracao } from "@/server/auth"
import { AplicativosDaConta } from "./aplicativos-da-conta"

export const metadata = { title: "Segurança | Admin" }

/** SEC-18: os aplicativos autenticadores da conta em uso (o layout já exige o código). */
export default async function PaginaDeSeguranca() {
  const admin = await lerAdministracao()
  if (!admin || admin.estado !== "verificado") redirect("/login")
  const fatores = (admin.user.factors ?? [])
    .filter((f) => f.status === "verified")
    .map((f) => ({ id: f.id, nome: f.friendly_name || "Aplicativo autenticador", criadoEm: f.created_at }))

  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Segurança</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Verificação em duas etapas da sua conta: além da senha, o painel pede o código de um aplicativo autenticador.
        </p>
      </div>
      <AplicativosDaConta fatores={fatores} />
      <section className="rounded-[var(--radius-lg)] border border-border bg-card p-4 text-sm text-muted-foreground">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Se perder o aparelho</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Com dois aplicativos cadastrados (por exemplo, o celular e um segundo aparelho), um substitui o outro.</li>
          <li>Para trocar de aparelho, cadastre o novo antes de remover o antigo.</li>
          <li>
            Sem nenhum aplicativo, a recuperação é feita pela responsável técnica no Supabase, com você disponível na
            mesma hora: ela encerra as sessões da conta e remove os aplicativos cadastrados. Se o aparelho perdido
            puder ter a sua senha, ela também define uma senha nova. Você entra com a senha, cadastra um aplicativo
            logo em seguida, e ela confere o cadastro.
          </li>
        </ul>
      </section>
    </div>
  )
}
