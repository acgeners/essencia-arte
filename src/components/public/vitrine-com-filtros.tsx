"use client"

import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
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
 * O filtro É o endereço (?categoria=): a vitrine o lê com useSearchParams, sem estado
 * próprio, e o botão só troca o endereço (history.replaceState, que o Next integra ao
 * roteador). Assim, o cabeçalho, o voltar do navegador e os links para todos os
 * produtos mostram sempre o que o endereço diz; antes, um estado local iniciado pelo
 * servidor divergia dele quando o componente continuava montado. O HTML traz todos os
 * produtos, e o filtro só esconde os outros. Os links antigos (/#canetas) viram
 * ?categoria=, ao abrir a página e a cada troca de âncora.
 */
export function VitrineComFiltros({
  categorias,
  produtos,
}: {
  categorias: CategoriaDaVitrine[]
  produtos: ProdutoDoCartao[]
}) {
  const nomeDa = new Map(categorias.map((c) => [c.slug, c.name]))
  const doEndereco = useSearchParams()?.get("categoria") ?? null
  const filtro = doEndereco && nomeDa.has(doEndereco) ? doEndereco : null
  const quantos = (slug: string | null) => (slug ? produtos.filter((p) => p.categorySlug === slug).length : produtos.length)

  // Link antigo (/#canetas, de antes da grade única): vira ?categoria= e mostra o catálogo.
  const slugs = categorias.map((c) => c.slug).join("|")
  useEffect(() => {
    const validos = new Set(slugs.split("|"))
    function aplicarAncora() {
      const slug = decodeURIComponent(window.location.hash.slice(1))
      if (!validos.has(slug)) return
      window.history.replaceState(null, "", `${window.location.pathname}?categoria=${encodeURIComponent(slug)}#catalogo`)
      document.getElementById("catalogo")?.scrollIntoView()
    }
    aplicarAncora()
    window.addEventListener("hashchange", aplicarAncora)
    return () => window.removeEventListener("hashchange", aplicarAncora)
  }, [slugs])

  function escolher(slug: string | null) {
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

        {produtos.length === 0 && (
          <p className="rounded-[var(--radius-xl)] border border-dashed border-border px-6 py-16 text-center text-sm text-muted-foreground" data-testid="vitrine-vazia">
            Nenhum produto disponível no momento.
          </p>
        )}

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
