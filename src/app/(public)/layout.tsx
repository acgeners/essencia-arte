export const dynamic = "force-dynamic"

import { Header } from "@/components/public/header"
import { Footer } from "@/components/public/footer"
import { WhatsAppFab } from "@/components/public/whatsapp-fab"
import { AdminFab } from "@/components/public/admin-fab"
import { CartDrawer } from "@/components/public/cart-drawer"
import { Toaster } from "sonner"
import { getCategories, getShippingOptions } from "@/server/queries/catalog"

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [categories, shippingOptions] = await Promise.all([getCategories(), getShippingOptions()])

  return (
    <>
      <Header categories={categories} />
      <main className="flex-1">{children}</main>
      <Footer />
      <WhatsAppFab />
      <AdminFab />
      <CartDrawer shippingOptions={shippingOptions} />
      {/* UI-11: mensagens da loja (ex.: "Minha conta"). Sem isto, os toast() da
          loja não apareciam; o painel tem o próprio Toaster. */}
      <Toaster richColors closeButton position="top-center" />
    </>
  )
}
