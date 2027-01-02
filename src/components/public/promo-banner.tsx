"use client"

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, ChevronLeft, ChevronRight, HandHeart, KeyRound, Pause, Play, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatBRL } from "@/lib/format"

const AUTOPLAY_MS = 5000
// Foco de teclado sobre o fundo escuro: contorno branco explícito. O contorno padrão da loja
// usa a cor principal, que sobre estes fundos fica fraca nos navegadores que não desenham o
// anel branco por fora (o Chrome desenha; a garantia não pode depender disso).
const FOCO_NO_ESCURO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
const FOCO_NA_BARRA = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"

// COE-30 (docs/PROPOSTA-CONTEUDO-CATALOGO.md §4, itens 1 a 3): sem data comemorativa fixa,
// sem alegação de venda, sem oferta e sem preço escrito no código. O selo "A partir de"
// vem do menor preço publicado da categoria (`aPartirDe`) e some se ela não tiver produto.
const slides = [
  {
    id: "feito-a-mao",
    tag: { Icon: HandHeart, label: "Feito à mão" },
    title: "Presentes únicos,",
    accent: "feitos à mão.",
    description:
      "Canetas, chaveiros, letras e placas artesanais, personalizados sob encomenda.",
    cta: { label: "Personalizar uma peça", href: "/pedido/novo" },
    emoji: "💐",
    bg: "from-[#2A1810] via-[#3D2318] to-[#2A1810]",
    tagBg: "bg-primary/30 text-white/90",
    accentColor: "text-primary-claro",
    ctaBg: "bg-primary hover:bg-primary-hover text-white",
    badgeStyle: "bg-white/10 text-white/90",
  },
  {
    id: "canetas",
    tag: { Icon: Sparkles, label: "Destaque" },
    title: "Canetas Artesanais",
    accent: "com o seu estilo.",
    description:
      "Escolha as cores e, se quiser, acrescente glitter e um nome. Cada caneta é feita sob encomenda.",
    cta: { label: "Personalizar agora", href: "/pedido/novo?category=canetas" },
    aPartirDe: "canetas",
    emoji: "✒️",
    bg: "from-[#4a1942] via-[#6b2760] to-[#4a1942]",
    tagBg: "bg-white/20 text-white/90",
    accentColor: "text-pink-300",
    ctaBg: "bg-white hover:bg-white/90 text-[#4a1942]",
    badgeStyle: "bg-white/10 text-white/90",
  },
  {
    id: "chaveiros",
    tag: { Icon: KeyRound, label: "Coleção" },
    title: "Chaveiros com a sua",
    accent: "profissão.",
    description:
      "Escolha a profissão e as cores, e acrescente um nome se quiser.",
    cta: { label: "Ver chaveiros", href: "/pedido/novo?category=chaveiros" },
    emoji: "🗝️",
    bg: "from-[#0f2b1f] via-[#1a4532] to-[#0f2b1f]",
    tagBg: "bg-emerald-400/20 text-emerald-200",
    accentColor: "text-emerald-400",
    ctaBg: "bg-emerald-700 hover:bg-emerald-800 text-white",
    badgeStyle: "bg-white/10 text-white/90",
  },
]

const variants = {
  enter: (dir: number) => ({
    x: dir > 0 ? "100%" : "-100%",
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.45, ease: [0.25, 0.46, 0.45, 0.94] as const },
  },
  exit: (dir: number) => ({
    x: dir > 0 ? "-60%" : "60%",
    opacity: 0,
    transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] as const },
  }),
}

/**
 * A preferência do sistema por menos movimento. Na hidratação vale a do servidor (não
 * conhece a preferência: false), e logo depois a do navegador; lida direto na primeira
 * renderização, ela fazia o HTML do servidor divergir do navegador.
 */
const CONSULTA_MOVIMENTO = "(prefers-reduced-motion: reduce)"
function usePrefereMenosMovimento(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(CONSULTA_MOVIMENTO)
      m.addEventListener("change", avisar)
      return () => m.removeEventListener("change", avisar)
    },
    () => window.matchMedia(CONSULTA_MOVIMENTO).matches,
    () => false
  )
}

/**
 * `aPartirDe`: o menor preço publicado de cada categoria, pelo slug (página inicial).
 *
 * Acessibilidade (etapa 5, entrega 3; WCAG 2.2.2): a passagem automática tem botão de
 * pausa e para sozinha com o mouse em cima, com o foco dentro do banner (antes, quem
 * navegava por teclado perdia o foco a cada 5 s) e com a preferência por menos
 * movimento. Pontos com área de toque de 24 px; no celular, as setas ficam na barra de
 * controles, e não sobre o texto.
 */
export function PromoBanner({ aPartirDe = {} }: { aPartirDe?: Readonly<Record<string, number>> }) {
  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState(1)
  const [sobre, setSobre] = useState(false)
  // A escolha do cliente: "auto" segue a preferência de movimento; o foco de teclado no
  // banner para de vez (padrão de carrossel do WAI-ARIA), até o cliente retomar.
  const [escolha, setEscolha] = useState<"auto" | "parado" | "passando">("auto")
  const menosMovimento = usePrefereMenosMovimento()
  const rodando = escolha === "passando" || (escolha === "auto" && !menosMovimento)
  const passando = rodando && !sobre
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const go = useCallback(
    (next: number, d: number) => {
      setDir(d)
      setIndex((next + slides.length) % slides.length)
    },
    []
  )

  const prev = () => go(index - 1, -1)
  const next = useCallback(() => go(index + 1, 1), [index, go])

  useEffect(() => {
    if (!passando) return
    timer.current = setTimeout(next, AUTOPLAY_MS)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [index, passando, next])

  const slide = slides[index] ?? slides[0]!
  const menorPreco = slide.aPartirDe ? aPartirDe[slide.aPartirDe] : undefined
  const badge = menorPreco === undefined ? null : `✨ A partir de ${formatBRL(menorPreco)}`

  return (
    <section
      className="relative overflow-hidden"
      aria-roledescription="carrossel"
      aria-label="Destaques"
      data-testid="banner"
      onMouseEnter={() => setSobre(true)}
      onMouseLeave={() => setSobre(false)}
      onFocus={(e) => {
        // O botão de pausa decide sozinho; qualquer outro foco dentro do banner para a passagem.
        if (rodando && !(e.target as HTMLElement).closest('[data-testid="pausa-do-banner"]')) setEscolha("parado")
      }}
    >
      {/* Parado, o slide novo é anunciado; passando sozinho, não (seria ruído). O aviso fica
          fora do conteúdo: uma região de aviso continua acessível com uma janela aberta. */}
      <p className="sr-only" aria-live="polite">
        {passando ? "" : `Slide ${index + 1} de ${slides.length}: ${slide.title} ${slide.accent}`}
      </p>
      <div className="relative h-[330px] sm:h-[330px] lg:h-[370px]">
        <AnimatePresence custom={dir} initial={false}>
          <motion.div
            key={slide.id}
            custom={dir}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            className={cn(
              "absolute inset-0 bg-gradient-to-r",
              slide.bg
            )}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} de ${slides.length}`}
          >
            {/* Decorative blobs */}
            <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-20 h-64 w-64 rounded-full bg-white/5 blur-3xl" />

            {/* Content */}
            <div className="relative mx-auto flex h-full max-w-7xl items-center justify-between px-6 pb-12 sm:px-16 sm:pb-8 lg:px-20">
              {/* Left — text */}
              <div className="flex max-w-lg flex-col">
                {/* Tag */}
                <span
                  className={cn(
                    "mb-5 inline-flex w-fit items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest",
                    slide.tagBg
                  )}
                >
                  <slide.tag.Icon className="h-3.5 w-3.5" />
                  {slide.tag.label}
                </span>

                {/* Title */}
                <h2 className="font-display text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
                  {slide.title}
                  <br />
                  <em className={cn("italic", slide.accentColor)}>
                    {slide.accent}
                  </em>
                </h2>

                {/* Description */}
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75 sm:text-base">
                  {slide.description}
                </p>

                {/* CTA + badge */}
                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <Link
                    href={slide.cta.href}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-md transition-all active:scale-95",
                      FOCO_NO_ESCURO,
                      slide.ctaBg
                    )}
                  >
                    {slide.cta.label}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  {badge && (
                    <span
                      className={cn(
                        "hidden rounded-full px-3.5 py-1.5 text-xs font-medium sm:inline-block",
                        slide.badgeStyle
                      )}
                    >
                      {badge}
                    </span>
                  )}
                </div>
              </div>

              {/* Right — emoji decoration */}
              <div className="hidden select-none flex-col items-center justify-center sm:flex lg:mr-8">
                <div className="relative flex h-32 w-32 items-center justify-center rounded-[2rem] bg-white/10 shadow-2xl backdrop-blur-sm lg:h-40 lg:w-40">
                  <span className="text-6xl lg:text-7xl">{slide.emoji}</span>
                </div>
              </div>
            </div>

            {/* Progress bar */}
            {passando && (
              <motion.div
                key={`bar-${slide.id}`}
                className="absolute bottom-0 left-0 h-0.5 bg-white/40"
                initial={{ width: "0%" }}
                animate={{ width: "100%" }}
                transition={{ duration: AUTOPLAY_MS / 1000, ease: "linear" }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Setas nas laterais (a partir do tablet) */}
      <button
        type="button"
        onClick={prev}
        className={cn("absolute left-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm transition-all hover:bg-black/50 sm:flex", FOCO_NO_ESCURO)}
        aria-label="Slide anterior"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={next}
        className={cn("absolute right-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm transition-all hover:bg-black/50 sm:flex", FOCO_NO_ESCURO)}
        aria-label="Próximo slide"
      >
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>

      {/* Barra de controles: pausa, pontos e, no celular, as setas */}
      <div className="absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/25 px-1.5 py-0.5 backdrop-blur-sm" data-testid="controles-do-banner">
        <button type="button" onClick={prev} className={cn("flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/15 sm:hidden", FOCO_NA_BARRA)} aria-label="Slide anterior">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        {slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(i, i > index ? 1 : -1)}
            aria-label={`Ir para o slide ${i + 1}`}
            aria-current={i === index ? "true" : undefined}
            className={cn("group flex h-8 min-w-8 items-center justify-center rounded-full", FOCO_NA_BARRA)}
          >
            <span
              className={cn(
                "block h-2 rounded-full transition-all duration-300",
                i === index ? "w-6 bg-white" : "w-2 bg-white/50 group-hover:bg-white/75"
              )}
            />
          </button>
        ))}
        <button type="button" onClick={next} className={cn("flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/15 sm:hidden", FOCO_NA_BARRA)} aria-label="Próximo slide">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setEscolha(rodando ? "parado" : "passando")}
          className={cn("flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/15", FOCO_NA_BARRA)}
          aria-label={rodando ? "Pausar a passagem dos slides" : "Retomar a passagem dos slides"}
          data-testid="pausa-do-banner"
        >
          {rodando ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
        </button>
      </div>
    </section>
  )
}
