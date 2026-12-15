import type { Metadata } from "next"
import { Poppins, Inter, Geist } from "next/font/google"
import "./globals.css"
import { cn } from "@/lib/utils";
import { connection } from "next/server"
import { ATRIBUTO_MODO, emDemonstracao } from "@/lib/demonstracao"

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
})

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
})

export const metadata: Metadata = {
  title: {
    default: "Essência & Arte — Produtos Personalizados Artesanais",
    template: "%s | Essência & Arte",
  },
  description:
    "Transformamos ideias em lembranças únicas. Canetas, chaveiros, porta-alianças e lembranças personalizadas feitas com amor.",
  keywords: [
    "produtos personalizados",
    "artesanato",
    "canetas personalizadas",
    "chaveiros personalizados",
    "lembranças personalizadas",
    "porta-alianças",
    "presentes artesanais",
  ],
  authors: [{ name: "Essência & Arte" }],
  creator: "Essência & Arte",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
  ),
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Essência & Arte",
    title: "Essência & Arte — Produtos Personalizados Artesanais",
    description:
      "Transformamos ideias em lembranças únicas. Cada detalhe, feito com amor.",
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // HIG-20: o modo demonstração é decidido a cada requisição, nunca no build,
  // para toda página (inclusive as que seriam estáticas) trazer a decisão do momento.
  await connection()
  return (
    <html
      lang="pt-BR"
      // HIG-20: a decisão do servidor sobre o modo demonstração, lida pelo navegador (src/lib/demonstracao.ts).
      {...{ [ATRIBUTO_MODO]: emDemonstracao() ? "1" : "0" }}
      className={cn(poppins.variable, inter.variable, "font-sans", geist.variable)}
    >
      <body className="min-h-dvh flex flex-col bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  )
}
