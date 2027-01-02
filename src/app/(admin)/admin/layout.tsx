import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { lerAdministracao } from "@/server/auth"
import { rotaPendente } from "@/lib/auth/segundo-fator"
import { Toaster } from "sonner"
import { AdminSidebar } from "@/components/admin/sidebar"

// Títulos das abas do painel num padrão só (etapa 5, entrega 4): "Pedidos · Painel | Essência & Arte".
// Antes havia "Home Admin", "Clientes | Admin" e "Gerenciar Produtos | Admin".
export const metadata: Metadata = {
  title: { template: "%s · Painel | Essência & Arte", default: "Painel | Essência & Arte" },
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Administração com o segundo fator verificado nesta sessão (SEC-18); o proxy
  // faz o mesmo antes, e cada ação confere de novo (requireAdmin).
  const admin = await lerAdministracao()
  if (!admin) redirect("/login")
  const pendente = rotaPendente(admin.estado)
  if (pendente) redirect(pendente)

  return (
    // overflow-x-clip (e não hidden): corta o excesso horizontal sem criar um contêiner
    // de rolagem, então o que é "sticky" nas páginas (a barra e a prévia do editor)
    // acompanha a rolagem da janela (onda 1b, item 2).
    <div className="flex min-h-dvh overflow-x-clip bg-background">
      <AdminSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header padding for mobile hamburger */}
        <div className="h-16 shrink-0 lg:hidden" />
        <main className="min-w-0 flex-1 overflow-x-clip p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
      {/* Mensagens do painel (sucesso, erro, conflito de status). Sem isto, os
          toast() das telas do painel não apareciam (nunca houve um Toaster). */}
      <Toaster richColors closeButton position="top-center" />
    </div>
  )
}
