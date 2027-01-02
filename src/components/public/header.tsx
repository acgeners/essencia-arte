"use client"

import { useState, useRef, useEffect } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Menu,
  ShoppingBag,
  Search,
  User,
  Heart,
  ChevronDown,
  ArrowRight,
  ShieldCheck,
  Clock,
  Lock,
  MessageCircle,
  Info,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useCartStore } from "@/stores/cart-store"
import { createClient } from "@/lib/supabase/client"
import { formatBRL } from "@/lib/format"
import { storeWhatsAppUrl } from "@/lib/whatsapp"
import { PAGINA_DEMONSTRACAO, emDemonstracao } from "@/lib/demonstracao"
import { descricaoDaCategoria } from "@/lib/vitrine"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

const WHATSAPP_URL = storeWhatsAppUrl("Olá! Vim pelo site e gostaria de tirar uma dúvida.")

const TRUST_BADGES = [
  { icon: ShieldCheck, label: "Peça com", strong: "segurança" },
  { icon: Clock, label: "Acompanhamento", strong: "do pedido" },
  { icon: Lock, label: "Pagamento", strong: "seguro" },
  { icon: MessageCircle, label: "Atendimento", strong: "pelo WhatsApp" },
]

const EMOJI: Record<string, string> = {
  canetas: "✒️",
  chaveiros: "🗝️",
  lembrancas: "🎁",
  outros: "✨",
}

interface NavCategory {
  id: string
  slug: string
  name: string
}

export function Header({ categories }: { categories: NavCategory[] }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isColecoesOpen, setIsColecoesOpen] = useState(false)
  const [firstName, setFirstName] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const router = useRouter()
  const { items, openCart } = useCartStore()
  const cartCount = items.length
  const cartTotal = items.reduce((sum, i) => sum + i.totalPrice, 0)
  const dropdownRef = useRef<HTMLDivElement>(null)
  // O menu abre com o foco no título, e não na busca: no celular, focar o campo abriria o teclado sozinho.
  const tituloDoMenuRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user
      if (!u) return
      const fullName = u.user_metadata?.full_name as string | undefined
      setFirstName(fullName?.split(" ")[0] ?? u.email?.split("@")[0] ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      const u = session?.user
      if (!u) { setFirstName(null); return }
      const fullName = u.user_metadata?.full_name as string | undefined
      setFirstName(fullName?.split(" ")[0] ?? u.email?.split("@")[0] ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  // Coleções: o Esc fecha e devolve o foco ao botão.
  const botaoColecoesRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!isColecoesOpen) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setIsColecoesOpen(false)
      botaoColecoesRef.current?.focus()
    }
    document.addEventListener("keydown", aoTeclar)
    return () => document.removeEventListener("keydown", aoTeclar)
  }, [isColecoesOpen])

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsColecoesOpen(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = search.trim()
    if (!q) return
    setIsMobileMenuOpen(false)
    router.push(`/busca?q=${encodeURIComponent(q)}`)
  }

  return (
    <div className="sticky top-0 z-50 w-full" data-cabecalho-fixo>
      {/* Top Bar. No modo demonstração (portfólio), o aviso fica aqui, na mesma altura. */}
      <div className="bg-[#2A1810] px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wide text-primary-foreground sm:tracking-widest">
        {emDemonstracao() ? (
          <p data-testid="faixa-demonstracao">
            Loja de demonstração • Nenhum pedido é gravado ou cobrado •{" "}
            <Link href={PAGINA_DEMONSTRACAO} className="underline underline-offset-2">
              Saiba mais
            </Link>
          </p>
        ) : (
          <p>Feito à mão sob encomenda • 50% de entrada no PIX • Envio para todo o Brasil</p>
        )}
      </div>

      <header className="border-b border-border bg-card/95 backdrop-blur-md">
        {/* Main Header */}
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Abrir menu"
            aria-haspopup="dialog"
            aria-expanded={isMobileMenuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
          >
            <Menu className="h-6 w-6" aria-hidden />
          </button>

          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center gap-2">
            {/* NAV-3: o arquivo tem 1024×1024 e 654 KB; pelo next/image vai no
                tamanho exibido, em AVIF/WebP. */}
            <Image
              src="/logo.png"
              alt="Essência & Arte"
              width={80}
              height={80}
              sizes="(min-width: 640px) 80px, 64px"
              loading="eager"
              className="h-16 w-16 object-contain sm:h-20 sm:w-20"
              onError={(e) => {
                e.currentTarget.style.display = "none"
                e.currentTarget.parentElement?.querySelector(".logo-text")?.classList.remove("hidden")
              }}
            />
            <span className="logo-text hidden font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              ESSÊNCIA <span className="text-primary">&</span> ARTE
            </span>
          </Link>

          {/* Search Bar - Desktop */}
          <div className="mx-8 hidden max-w-md flex-1 md:block">
            <form onSubmit={handleSearch} className="relative" role="search">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                aria-label="Buscar produtos"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O que você está procurando?"
                className="h-10 w-full rounded-full border border-border bg-muted/50 pl-10 pr-4 text-sm transition-all focus:border-primary/50 focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </form>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/minha-conta"
              className={cn(
                "hidden h-10 items-center justify-center gap-2 rounded-full transition-colors hover:bg-muted md:flex text-muted-foreground hover:text-foreground",
                firstName ? "px-3" : "w-10"
              )}
              title={firstName ? `Olá, ${firstName}` : "Minha Conta"}
            >
              <User className="h-5 w-5" />
              {firstName && (
                <span className="max-w-24 truncate text-sm font-medium text-foreground">
                  {firstName}
                </span>
              )}
            </Link>
            <Link
              href="/favoritos"
              className="hidden h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-muted md:flex text-muted-foreground hover:text-foreground"
              title="Favoritos"
            >
              <Heart className="h-5 w-5" />
            </Link>

            {/* Fale conosco pelo WhatsApp. Na demonstração, uma indicação discreta, na mesma
                aba, no lugar de um "WhatsApp" que não abre conversa (etapa 5, entrega 3). */}
            {emDemonstracao() ? (
              <Link
                href={PAGINA_DEMONSTRACAO}
                className="hidden items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-left text-xs leading-tight transition-all hover:border-primary/40 hover:bg-primary/5 md:flex"
                data-testid="indicacao-demonstracao"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Info className="h-4 w-4" aria-hidden />
                </span>
                <span className="flex flex-col">
                  <span className="text-muted-foreground">Loja de</span>
                  <span className="font-semibold text-foreground">demonstração</span>
                </span>
              </Link>
            ) : (
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-left text-xs leading-tight transition-all hover:border-primary/40 hover:bg-primary/5 md:flex"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#25D366]/10 text-[#167a45]">
                  <MessageCircle className="h-4 w-4" aria-hidden />
                </span>
                <span className="flex flex-col">
                  <span className="text-muted-foreground">Fale conosco</span>
                  <span className="font-semibold text-foreground">pelo WhatsApp</span>
                </span>
              </a>
            )}

            {/* Meu pedido pill */}
            <button
              type="button"
              onClick={openCart}
              className="group relative flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-left transition-all hover:border-primary/40 hover:bg-primary/5"
              title="Minha Sacola"
              aria-haspopup="dialog"
            >
              {/* O nome do botão começa pelo texto visível (WCAG 2.5.3) e diz quantas peças há. */}
              <span className="sr-only sm:hidden">Meu pedido</span>
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-primary/10" aria-hidden>
                <ShoppingBag className="h-4 w-4 text-primary" />
                {cartCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </span>
              <span className="hidden flex-col text-xs leading-tight sm:flex">
                <span className="text-muted-foreground">Meu pedido</span>
                <span className="font-semibold text-foreground">{formatBRL(cartTotal)}</span>
              </span>
              <span className="sr-only">({cartCount} {cartCount === 1 ? "peça" : "peças"} na sacola)</span>
            </button>
          </div>
        </div>

        {/* Trust badges row — desktop */}
        <div className="hidden border-t border-border/60 bg-muted/30 md:block">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-8 px-4 py-2 sm:px-6 lg:gap-12 lg:px-8">
            {TRUST_BADGES.map((b) => (
              <div key={b.strong} className="flex items-center gap-2 text-xs text-muted-foreground">
                <b.icon className="h-3.5 w-3.5 text-primary" aria-hidden />
                <span>
                  {b.label} <span className="font-semibold text-foreground">{b.strong}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Category Nav - Desktop */}
        <nav aria-label="Categorias" className="hidden border-t border-border md:block">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-8 h-12 px-4 sm:px-6 lg:px-8">

            {/* Coleções — dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                ref={botaoColecoesRef}
                onClick={() => setIsColecoesOpen((o) => !o)}
                aria-expanded={isColecoesOpen}
                aria-controls="menu-colecoes"
                className={cn(
                  "flex items-center gap-1 text-xs font-semibold uppercase tracking-widest transition-all hover:text-primary",
                  isColecoesOpen ? "text-primary" : "text-muted-foreground"
                )}
              >
                Coleções
                <ChevronDown
                  className={cn("h-3 w-3 transition-transform duration-200", isColecoesOpen && "rotate-180")}
                />
              </button>

              {isColecoesOpen && (
                <div id="menu-colecoes" className="absolute left-1/2 top-full mt-3 w-80 -translate-x-1/2 rounded-[var(--radius-xl)] border border-border bg-card shadow-card">
                  {/* Arrow */}
                  <div className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-border bg-card" />

                  <div className="p-4">
                    <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Nossas Coleções
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {categories.map((cat) => (
                        <Link
                          key={cat.slug}
                          href={`/?categoria=${cat.slug}#catalogo`}
                          onClick={() => setIsColecoesOpen(false)}
                          className="group flex items-start gap-3 rounded-[var(--radius-lg)] p-3 transition-colors hover:bg-muted"
                        >
                          <span className="mt-0.5 text-xl leading-none">
                            {EMOJI[cat.slug] ?? "✨"}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-foreground group-hover:text-primary">
                              {cat.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {descricaoDaCategoria(cat.slug)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>

                    <div className="mt-3 border-t border-border pt-3">
                      <Link
                        href="/"
                        onClick={() => setIsColecoesOpen(false)}
                        className="flex items-center justify-center gap-1.5 rounded-[var(--radius-lg)] bg-primary/8 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                      >
                        Ver todas as coleções
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Categorias normais */}
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`/?categoria=${cat.slug}#catalogo`}
                className="text-xs font-semibold uppercase tracking-widest text-muted-foreground transition-all hover:text-primary"
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      {/* Menu do celular: uma janela (UI-15), com foco preso dentro, Esc e o foco de volta ao botão. */}
      <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <SheetContent
          side="left"
          data-testid="menu-celular"
          aria-modal="true"
          initialFocus={tituloDoMenuRef}
          className="gap-0 overflow-y-auto bg-background text-base data-[side=left]:w-[85%] md:hidden"
        >
          <SheetTitle ref={tituloDoMenuRef} tabIndex={-1} className="px-4 pb-0 pt-5 font-display text-lg font-semibold outline-none">Menu</SheetTitle>
          <div className="px-4 py-6 space-y-8">
            {/* Mobile Search */}
            <form onSubmit={handleSearch} className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                aria-label="Buscar produtos"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O que você está procurando?"
                className="h-12 w-full rounded-lg border border-border bg-muted/50 pl-10 pr-4 text-base focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </form>

            {/* Mobile Categories */}
            <div className="space-y-1">
              <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">Coleções</p>
              {categories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/?categoria=${cat.slug}#catalogo`}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-[var(--radius-lg)] px-3 py-3 transition-colors hover:bg-muted"
                >
                  <span className="text-xl">{EMOJI[cat.slug] ?? "✨"}</span>
                  <div>
                    <p className="text-base font-semibold text-foreground">{cat.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {descricaoDaCategoria(cat.slug)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>

            <div className="border-t border-border pt-6 flex flex-col gap-4">
              <Link
                href="/minha-conta"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex items-center gap-3 text-base font-medium text-foreground"
              >
                <User className="h-5 w-5 text-muted-foreground" />
                Minha Conta
              </Link>
              <Link
                href="/favoritos"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex items-center gap-3 text-base font-medium text-foreground"
              >
                <Heart className="h-5 w-5 text-muted-foreground" />
                Meus Favoritos
              </Link>
              <Link
                href="/pedido/acompanhar"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex items-center gap-3 text-base font-medium text-foreground"
              >
                <Search className="h-5 w-5 text-muted-foreground" />
                Acompanhar Pedido
              </Link>
              <button
                type="button"
                onClick={() => { setIsMobileMenuOpen(false); openCart() }}
                className="flex items-center gap-3 text-base font-medium text-foreground"
              >
                <ShoppingBag className="h-5 w-5 text-muted-foreground" />
                Minha Sacola
                {cartCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
