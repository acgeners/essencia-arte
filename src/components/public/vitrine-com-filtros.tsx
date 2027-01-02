"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { ProductCard, type ProdutoDoCartao } from "@/components/public/product-card"

export interface CategoriaDaVitrine {
  slug: string
  name: string
}

/**
 * A vitrine do início (etapa 5, entrega 2): uma grade só, com filtros por categoria.
 * Antes, cada categoria era uma seção com a sua fileira de quatro colunas: com um
 * produto por categoria, três quartos de cada fileira ficavam vazios e seis produtos
 * ocupavam quase três telas. A grade serve a qualquer catálogo, de 6 a 60 produtos.
 *
 * O filtro fica no endereço (?categoria=), para os links de categoria do cabeçalho e
 * da página do produto; o HTML traz todos os produtos, e o filtro só esconde os outros.
 * Os links antigos (/#canetas) continuam funcionando.
 */
export function VitrineComFiltros({
  categorias,
  produtos,
  categoriaInicial,
}: {
  categorias: CategoriaDaVitrine[]
  produtos: ProdutoDoCartao[]
  categoriaInicial: string | null
}) {
  const [filtro, setFiltro] = useState<string | null>(categoriaInicial)
  const nomeDa = new Map(categorias.map((c) => [c.slug, c.name]))
  const quantos = (slug: string | null) => (slug ? produtos.filter((p) => p.categorySlug === slug).length : produtos.length)

  // Link antigo (/#canetas, de antes da grade única): aplica o filtro e mostra o catálogo.
  useEffect(() => {
    if (categoriaInicial) return
    const slug = decodeURIComponent(window.location.hash.slice(1))
    if (!nomeDa.has(slug)) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com o endereço, que só existe no navegador
    setFiltro(slug)
    document.getElementById("catalogo")?.scrollIntoView()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function escolher(slug: string | null) {
    setFiltro(slug)
    const url = new URL(window.location.href)
    if (slug) url.searchParams.set("categoria", slug)
    else url.searchParams.delete("categoria")
    url.hash = ""
    window.history.replaceState(null, "", url.pathname + url.search)
  }

  const visiveis = quantos(filtro)

  return (
    <section id="catalogo" aria-labelledby="catalogo-titulo" className="scroll-mt-48 py-14 md:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Catálogo</p>
            <h2 id="catalogo-titulo" className="mt-1 font-display text-2xl font-semibold text-foreground sm:text-3xl">
              Nossas peças
            </h2>
          </div>
          {categorias.length > 1 && (
            <div role="group" aria-label="Filtrar por categoria" className="flex flex-wrap gap-2" data-testid="filtros-da-vitrine">
              {[{ slug: null, name: "Todas" } as { slug: string | null; name: string }, ...categorias].map((c) => {
                const ativo = filtro === c.slug
                return (
                  <button
                    key={c.slug ?? "todas"}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => escolher(c.slug)}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors",
                      ativo
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-foreground hover:border-foreground/40"
                    )}
                  >
                    {c.name}
                    <span className={cn("text-xs", ativo ? "text-background/80" : "text-muted-foreground")}>{quantos(c.slug)}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <p className="sr-only" aria-live="polite">
          {filtro ? `${visiveis} ${visiveis === 1 ? "produto" : "produtos"} em ${nomeDa.get(filtro) ?? filtro}` : `${visiveis} produtos`}
        </p>

        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
          {produtos.map((produto, i) => (
            <li key={produto.id} hidden={!!filtro && produto.categorySlug !== filtro}>
              <ProductCard
                produto={produto}
                categoriaNome={produto.categorySlug ? nomeDa.get(produto.categorySlug) : null}
                prioridade={i < 4}
                sizes="(max-width: 1024px) 50vw, 300px"
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
