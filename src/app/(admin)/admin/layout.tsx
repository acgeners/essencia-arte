import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { isAdmin as isAdminUser } from "@/lib/auth/admin"
import { Toaster } from "sonner"
import { AdminSidebar } from "@/components/admin/sidebar"

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const isAdmin = isAdminUser(user)

  if (!user || !isAdmin) {
    redirect("/login")
  }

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
