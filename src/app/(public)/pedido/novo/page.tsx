import type { Metadata } from "next"
import { Suspense } from "react"
import { WizardShell } from "@/components/public/wizard/wizard-shell"
import { getFullCatalog } from "@/server/queries/catalog"

export const metadata: Metadata = {
  title: "Criar Pedido",
  description: "Monte seu produto personalizado passo a passo",
}

export default async function NovoPedidoPage() {
  const catalog = await getFullCatalog()

  return (
    <>
      {/* O título da página (etapa 5, entrega 3); cada passo tem o seu h2. */}
      <h1 className="sr-only">Monte a sua peça</h1>
      <Suspense fallback={<WizardLoading />}>
        <WizardShell catalog={catalog} />
      </Suspense>
    </>
  )
}

// A espera ocupa pelo menos a altura da tela: mais curta que o esqueleto geral da loja e que
// a montagem, ela trazia o rodapé para a tela e o empurrava de novo ao carregar (CLS de 0,35
// na produção; avaliação final da etapa 5).
function WizardLoading() {
  return (
    <div className="mx-auto min-h-dvh max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-8 h-10 animate-pulse rounded-[var(--radius-lg)] bg-muted" />
      <div className="flex gap-6">
        <div className="flex-1">
          <div className="h-96 animate-pulse rounded-[var(--radius-xl)] bg-muted" />
        </div>
        <div className="hidden w-80 lg:block">
          <div className="h-64 animate-pulse rounded-[var(--radius-xl)] bg-muted" />
        </div>
      </div>
    </div>
  )
}
