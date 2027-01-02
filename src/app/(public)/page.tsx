import Link from "next/link"
import { Heart, ArrowRight, Shield, MessageCircle, Truck, HandHeart } from "lucide-react"
import { getFullCatalog } from "@/server/queries/catalog"
import { PromoBanner } from "@/components/public/promo-banner"
import { VitrineComFiltros } from "@/components/public/vitrine-com-filtros"
import { menorPrecoPorCategoria } from "@/lib/vitrine"
import { emDemonstracao } from "@/lib/demonstracao"

export default async function HomePage() {
  const catalog = await getFullCatalog()

  // Só as categorias com produto na loja, na ordem do catálogo. O filtro (?categoria=) a
  // vitrine lê do endereço, no servidor e no navegador.
  const categorias = catalog.categories
    .filter((c) => catalog.products.some((p) => p.categorySlug === c.slug))
    .map((c) => ({ slug: c.slug, name: c.name }))
  // A ordem da grade segue a das categorias (como nas seções de antes).
  const ordem = new Map(categorias.map((c, i) => [c.slug, i]))
  const produtos = [...catalog.products]
    .sort((a, b) => (ordem.get(a.categorySlug) ?? 99) - (ordem.get(b.categorySlug) ?? 99))
    .map((p) => ({ id: p.id, name: p.name, basePrice: p.basePrice, images: p.images, categorySlug: p.categorySlug }))

  // O selo "A partir de" do banner: o menor preço publicado de cada categoria (COE-30).
  const aPartirDe = menorPrecoPorCategoria(catalog.products)

  return (
    <>
      {/* O título da página (etapa 5, entrega 3): o banner troca de slide, e o h1 fica estável. */}
      <h1 className="sr-only">Essência & Arte: canetas, chaveiros, letras e placas artesanais, personalizados sob encomenda</h1>
      {/* 1. Banner promocional */}
      <PromoBanner aPartirDe={aPartirDe} />

      {/* 2. Catálogo de produtos: uma grade, com filtros por categoria (etapa 5, entrega 2) */}
      <VitrineComFiltros categorias={categorias} produtos={produtos} />

      {/* 3. Como funciona + brand story */}
      <section id="como-funciona" className="bg-muted/30 py-20 md:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-16 lg:grid-cols-2 lg:gap-24 lg:items-start">

            {/* Brand story */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">Nossa história</p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-foreground sm:text-4xl">
                Artesanato com alma,<br />
                <em className="italic text-primary">entregue com carinho.</em>
              </h2>
              <p className="mt-4 text-muted-foreground leading-relaxed">
                Somos um ateliê de peças artesanais, feitas à mão e personalizadas sob encomenda. Acreditamos que um presente personalizado tem um valor sentimental que nenhuma loja de prateleira consegue oferecer.
              </p>
              <p className="mt-3 text-muted-foreground leading-relaxed">
                Canetas, chaveiros, letras e placas: cada peça começa com as suas escolhas e termina feita à mão.
              </p>
              <div className="mt-8 flex items-center gap-3 min-[375px]:gap-6">
                <div className="text-center">
                  <p className="font-display text-3xl font-bold text-primary">100%</p>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Artesanal</p>
                </div>
                <div className="h-10 w-px bg-border" />
                <div className="text-center">
                  <p className="font-display text-3xl font-bold text-primary">À mão</p>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Cada peça</p>
                </div>
                <div className="h-10 w-px bg-border" />
                <div className="text-center">
                  <p className="font-display text-3xl font-bold text-primary">Único</p>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Cada pedido</p>
                </div>
              </div>
            </div>

            {/* Como funciona */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">Processo</p>
              <h2 className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
                Como funciona?
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">Sua peça exclusiva em 4 etapas simples.</p>

              <div className="mt-8 space-y-6">
                {[
                  { step: "01", icon: "🎨", title: "Escolha", desc: "Selecione o produto e o modelo que mais combina com você." },
                  { step: "02", icon: "✏️", title: "Personalize", desc: "Defina cores, glitter, nome e todos os detalhes." },
                  { step: "03", icon: "💳", title: "Confirme", desc: "Pague 50% de entrada e aguarde a produção artesanal." },
                  { step: "04", icon: "📦", title: "Receba", desc: "Sua peça feita à mão chega com muito carinho." },
                ].map((item) => (
                  <div key={item.step} className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-border bg-white text-xl shadow-soft">
                      {item.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">{item.step}</span>
                        <h3 className="font-display text-base font-semibold text-foreground">{item.title}</h3>
                      </div>
                      <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <Link
                href="/pedido/novo"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
              >
                Começar agora
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Trust badges */}
      <section className="border-t border-border py-10">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { icon: Shield, label: "Compra segura", desc: "Dados protegidos" },
              // Na demonstração, sem convite a um WhatsApp que não abre conversa (etapa 5, entrega 3).
              emDemonstracao()
                ? { icon: MessageCircle, label: "Atendimento", desc: "Pelo WhatsApp, na loja real" }
                : { icon: MessageCircle, label: "WhatsApp", desc: "Tire dúvidas antes do pedido" },
              { icon: Truck, label: "Entrega", desc: "Todo o Brasil" },
              { icon: HandHeart, label: "Feito à mão", desc: "Sob encomenda" },
            ].map((item) => (
              <div key={item.label} className="flex flex-col items-center gap-2 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <item.icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Footer CTA */}
      <section className="bg-primary py-20 text-center">
        <div className="mx-auto max-w-2xl px-4">
          <Heart className="mx-auto mb-5 h-8 w-8 text-white/40" />
          <h2 className="font-display text-3xl font-semibold text-white sm:text-4xl">
            Transformamos ideias em
            <br />
            <em className="italic text-white/90">lembranças únicas.</em>
          </h2>
          <p className="mt-4 text-white/90">Cada detalhe, feito com amor. ❤️</p>
          <Link
            href="/pedido/novo"
            className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-sm font-bold text-primary shadow-elevated transition-all hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Criar minha peça agora
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  )
}
