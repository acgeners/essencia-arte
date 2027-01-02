"use client"

import { usePathname } from "next/navigation"
import { MessageCircle } from "lucide-react"
import { storeWhatsAppUrl } from "@/lib/whatsapp"
import { cn } from "@/lib/utils"

const WHATSAPP_URL = storeWhatsAppUrl(
  "Olá! Gostaria de saber mais sobre os produtos personalizados da Essência & Arte 💕"
)

export function WhatsAppFab() {
  // Na montagem, o celular tem a barra fixa com o valor e o "Continuar" (UI-16): o botão sobe acima dela.
  const naMontagem = usePathname()?.startsWith("/pedido/novo") ?? false
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Fale conosco pelo WhatsApp"
      className={cn(
        "fixed z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#128C4A] text-white shadow-elevated transition-all duration-200 hover:scale-110 hover:shadow-xl active:scale-95",
        naMontagem ? "bottom-32 right-6 lg:bottom-8 lg:right-8" : "bottom-6 right-6 md:bottom-8 md:right-8"
      )}
    >
      <MessageCircle className="h-6 w-6" />
    </a>
  )
}
