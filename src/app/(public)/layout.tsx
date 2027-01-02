export const dynamic = "force-dynamic"

import { Header } from "@/components/public/header"
import { Footer } from "@/components/public/footer"
import { WhatsAppFab } from "@/components/public/whatsapp-fab"
import { AdminFab } from "@/components/public/admin-fab"
import { CartDrawer } from "@/components/public/cart-drawer"
import { Toaster } from "sonner"
import { getCategories, getShippingOptions } from "@/server/queries/catalog"
import { emDemonstracao } from "@/lib/demonstracao"
import { AlturaDoCabecalho, MovimentoDaLoja } from "@/components/public/ajustes-da-loja"

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [categories, shippingOptions] = await Promise.all([getCategories(), getShippingOptions()])

  return (
    <MovimentoDaLoja>
      {/* Etapa 5, entrega 3: pular o cabeçalho direto para o conteúdo, pelo teclado. */}
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[var(--radius-md)] focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-card"
      >
        Pular para o conteúdo
      </a>
      <Header categories={categories} />
      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">{children}</main>
      <Footer />
      {/* Na demonstração, sem o botão flutuante do WhatsApp (não abre conversa e cobria o
          conteúdo): a faixa do topo e o cabeçalho já indicam a demonstração. */}
      {!emDemonstracao() && <WhatsAppFab />}
      <AdminFab />
      <CartDrawer shippingOptions={shippingOptions} />
      {/* UI-11: mensagens da loja (ex.: "Minha conta"). Sem isto, os toast() da
          loja não apareciam; o painel tem o próprio Toaster. */}
      <Toaster richColors closeButton position="top-center" />
      <AlturaDoCabecalho />
    </MovimentoDaLoja>
  )
}
