"use client"

import { CabecalhoDaPagina } from "@/components/admin/cabecalho-da-pagina"
import Image from "next/image"
import { useState, useMemo } from "react"
import Link from "next/link"
import { Pencil, Trash2, Plus, Filter, SlidersHorizontal, Send, Archive, ArchiveRestore, ImageOff } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { alterarSituacaoProduto, excluirProduto } from "./actions"
import { ProductForm } from "./product-form"
import { toast } from "sonner"
import { useConfirmacao } from "@/components/ui/confirmacao"
import {
  ABA_DA_SITUACAO, DESTINO, ROTULO_DA_SITUACAO, SITUACOES, acoesDaSituacao, camposNaLoja, temImagem,
  type AcaoDaSituacao, type Situacao,
} from "@/lib/catalogo/situacao"

export type Product = {
  id: string
  name: string
  base_price: number
  production_days_min: number | null
  production_days_max: number | null
  category_id: string | null
  images: string[] | null
  /** Descrição na loja (2026-12-22). */
  descricao?: string
  /** Onda 3: rascunho, publicado ou arquivado (só o publicado está na loja). */
  situacao: Situacao
  /** Categoria única (COE-6): a mesma que a loja usa. */
  category: { id: string; name: string } | null
  product_options: { option_id: string; options: { id: string; type: string } | null }[]
  /** A configuração da personalização (bloco F): o painel mostra quantos campos e usa a versão ao gravar. */
  personalizacao: { versao: number; campos: unknown[] } | null
  /** Onda 4: segue o padrão da categoria, tem a própria numa categoria com padrão, ou a categoria não tem padrão (null). */
  heranca?: "padrao" | "propria" | null
}

export type Category = {
  id: string
  name: string
  /** Onda 4: o padrão de personalização da categoria (a criação pode segui-lo). */
  padrao?: { versao: number; campos: number } | null
}

/** Quantos campos a personalização tem, como a lista mostra. */
function resumoDaPersonalizacao(n: number): string {
  return n === 0 ? "Sem campos" : n === 1 ? "1 campo" : `${n} campos`
}

/**
 * Acesso à Personalização (onda 1a, item 1): botão com texto e a contagem de
 * campos, no computador e no celular. "Sem campos" fica em destaque: na loja, o
 * cliente compra só o produto.
 */
function BotaoDaPersonalizacao({ product, largo = false }: { product: Product; largo?: boolean }) {
  const n = product.personalizacao?.campos?.length ?? 0
  const resumo = resumoDaPersonalizacao(n)
  const selo = product.heranca === "padrao" ? "Padrão " : product.heranca === "propria" ? "Própria " : ""
  return (
    // O nome começa pelo texto visível, na mesma ordem (WCAG 2.5.3; etapa 5, entrega 4): quem
    // usa comando de voz diz o que vê. O nome do produto vem depois.
    <Link
      href={`/admin/produtos/${product.id}/personalizacao`}
      aria-label={`Personalização ${selo}${resumo}, de ${product.name}`}
      data-testid="botao-personalizacao"
      className={cn(
        "inline-flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        n === 0 ? "border-warning/60" : "border-border",
        largo && "w-full justify-between"
      )}
    >
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <SlidersHorizontal className="h-4 w-4" aria-hidden /> Personalização
      </span>{" "}
      <span className="inline-flex items-center gap-1">
        {product.heranca && (
          <span
            className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", product.heranca === "padrao" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}
            data-testid="heranca-produto"
            title={product.heranca === "padrao" ? "Segue o padrão de personalização da categoria" : "Personalização própria (a categoria tem um padrão)"}
          >
            {product.heranca === "padrao" ? "Padrão" : "Própria"}
          </span>
        )}{product.heranca && " "}
        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", n === 0 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")}>
          {resumo}
        </span>
      </span>
    </Link>
  )
}

/**
 * A capa do produto na lista (etapa 5, entrega 4): antes, a lista não tinha foto, e achar a
 * peça dependia só do nome. Sem imagem, um quadro neutro (o selo "Sem imagem" já explica).
 */
function Miniatura({ product, tamanho }: { product: Product; tamanho: "p" | "m" }) {
  const capa = (product.images ?? []).find((i) => typeof i === "string" && i.trim() !== "")
  const lado = tamanho === "p" ? "h-12 w-12" : "h-14 w-14"
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-md border border-border bg-muted", lado)} data-testid="miniatura-produto">
      {capa ? (
        <Image src={capa} alt="" fill sizes="56px" className="object-cover" />
      ) : (
        <ImageOff className="absolute inset-0 m-auto h-5 w-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  )
}

const COR_DA_SITUACAO: Record<Situacao, string> = {
  publicado: "bg-success/15 text-success",
  rascunho: "bg-warning/15 text-warning",
  arquivado: "bg-muted text-muted-foreground",
}

/** Onda 3: a situação e, sem imagem, o motivo de não poder publicar. */
function Etiquetas({ product }: { product: Product }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", COR_DA_SITUACAO[product.situacao])} data-testid="situacao-produto">
        {ROTULO_DA_SITUACAO[product.situacao]}
      </span>
      {!temImagem(product.images) && (
        <span
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
          data-testid="sem-imagem"
          title="Para publicar, o produto precisa de pelo menos uma imagem"
        >
          <ImageOff className="h-3 w-3" aria-hidden /> Sem imagem
        </span>
      )}
    </span>
  )
}

const ICONE: Record<AcaoDaSituacao, typeof Send> = { publicar: Send, arquivar: Archive, restaurar: ArchiveRestore, excluir: Trash2 }
const ROTULO_DA_ACAO: Record<AcaoDaSituacao, string> = { publicar: "Publicar", arquivar: "Arquivar", restaurar: "Restaurar", excluir: "Excluir" }
const NENHUM: Record<Situacao, string> = { publicado: "Nenhum produto publicado.", rascunho: "Nenhum rascunho.", arquivado: "Nenhum produto arquivado." }

export function ProductsList({
  products,
  categories,
  situacaoInicial = "publicado",
  iaFotos = false,
  iaDescricoes = false,
}: {
  products: Product[]
  categories: Category[]
  /** A aba aberta (?situacao= no endereço). */
  situacaoInicial?: Situacao
  /** A edição de fotografias com IA está ligada (o botão "IA" nas fotos do formulário). */
  iaFotos?: boolean
  /** A sugestão de descrição com IA está ligada (o botão "Sugerir com IA" no formulário). */
  iaDescricoes?: boolean
}) {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [aba, setAba] = useState<Situacao>(situacaoInicial)
  const [confirmar, confirmacao] = useConfirmacao()

  const contagem = useMemo(() => {
    const c: Record<Situacao, number> = { publicado: 0, rascunho: 0, arquivado: 0 }
    for (const p of products) c[p.situacao] += 1
    return c
  }, [products])

  const filteredProducts = useMemo(() => {
    const naAba = products.filter((p) => p.situacao === aba)
    if (categoryFilter === "all") return naAba
    return naAba.filter((p) => p.category_id === categoryFilter)
  }, [products, categoryFilter, aba])

  function trocarAba(s: Situacao) {
    setAba(s)
    // No endereço, para voltar à mesma aba (sem nova navegação).
    const url = new URL(window.location.href)
    url.searchParams.set("situacao", s)
    window.history.replaceState(null, "", url)
  }

  const handleEdit = (product: Product) => {
    setEditingProduct(product)
    setIsFormOpen(true)
  }

  const handleAddNew = () => {
    setEditingProduct(null)
    setIsFormOpen(true)
  }

  /**
   * Onda 3: as ações de situação e a exclusão, com a confirmação própria (onda 1a).
   * A mudança vai com o estado que esta lista mostrou (situação e versão): se outra
   * tela mudou o produto, o banco recusa e a janela explica, sem fechar.
   */
  async function acao(product: Product, tipo: AcaoDaSituacao) {
    const versao = product.personalizacao?.versao
    const rodar = (fazer: () => Promise<{ success: boolean; error?: string }>, ok: string) => async () => {
      setOcupado(product.id)
      try {
        const r = await fazer()
        if (!r.success) return r.error || "Não foi possível concluir. Nada foi alterado."
        toast.success(ok)
        if (tipo !== "excluir") trocarAba(DESTINO[tipo])
        return null
      } finally {
        setOcupado(null)
      }
    }
    if (tipo === "excluir") {
      await confirmar({
        titulo: `Excluir definitivamente "${product.name}"?`,
        descricao: "Ele sai do painel, junto com a personalização e o histórico dela. As imagens dele saem do armazenamento, se nenhum outro produto as usa. A exclusão não pode ser desfeita.",
        detalhes: <p className="text-xs text-muted-foreground">Produto que já tem pedidos não pode ser excluído: o histórico depende dele. O sistema recusa, e ele continua como está.</p>,
        confirmar: "Excluir produto",
        executando: "Excluindo...",
        destrutiva: true,
        executar: rodar(() => excluirProduto(product.id, versao), "Produto excluído."),
      })
      return
    }
    const fazer = () => alterarSituacaoProduto(product.id, product.situacao, DESTINO[tipo], versao)
    if (tipo === "publicar") {
      const imagens = (product.images ?? []).filter((i) => i.trim() !== "")
      const campos = camposNaLoja(product.personalizacao)
      await confirmar({
        titulo: `Publicar "${product.name}"?`,
        descricao: "O produto passa a aparecer na loja e pode ser comprado, como está salvo agora.",
        detalhes: (
          <div className="space-y-2 text-sm" data-testid="resumo-publicacao">
            <div className="flex items-center gap-3">
              {imagens[0] && (
                // eslint-disable-next-line @next/next/no-img-element -- miniatura do Storage, no painel
                <img src={imagens[0]} alt="" className="h-14 w-14 shrink-0 rounded-md border border-border object-cover" />
              )}
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                <li>{imagens.length === 1 ? "1 imagem" : `${imagens.length} imagens`} (a primeira é a capa)</li>
                <li>Preço base: {formatBRL(product.base_price)}</li>
                <li>Categoria: {product.category?.name ?? "sem categoria"}</li>
                <li>{campos === 0 ? "Personalização: nenhum campo" : campos === 1 ? "Personalização: 1 campo" : `Personalização: ${campos} campos`}</li>
              </ul>
            </div>
            {campos === 0 && (
              <p className="rounded-md bg-warning/10 px-2 py-1.5 text-xs text-foreground" data-testid="aviso-sem-campos">
                Este produto está sem campos de personalização: na loja, o cliente compra só o produto, sem escolher nada.
              </p>
            )}
          </div>
        ),
        confirmar: "Publicar",
        executando: "Publicando...",
        executar: rodar(fazer, "Produto publicado: já aparece na loja."),
      })
      return
    }
    if (tipo === "arquivar") {
      await confirmar({
        titulo: `Arquivar "${product.name}"?`,
        descricao: "Ele sai da loja e não pode mais ser comprado: sacolas com ele são recusadas na finalização. Os pedidos já feitos continuam no painel, com o produto.",
        detalhes: <p className="text-xs text-muted-foreground">Dá para restaurar depois: ele volta como rascunho e, para aparecer na loja, é preciso publicar de novo.</p>,
        confirmar: "Arquivar",
        executando: "Arquivando...",
        executar: rodar(fazer, "Produto arquivado: saiu da loja."),
      })
      return
    }
    await confirmar({
      titulo: `Restaurar "${product.name}"?`,
      descricao: "Ele volta como rascunho, ainda fora da loja. Para aparecer na loja, confira e publique de novo.",
      confirmar: "Restaurar",
      executando: "Restaurando...",
      executar: rodar(fazer, "Produto restaurado como rascunho."),
    })
  }

  // Função de renderização (não componente): os botões não remontam a cada
  // renderização, e o foco volta a quem abriu a janela de confirmação.
  const acoesDe = (product: Product) => {
    const acoes = acoesDaSituacao(product.situacao, temImagem(product.images))
    return (
      <div className="flex flex-wrap justify-end gap-1 md:flex-nowrap">
        <button
          onClick={() => handleEdit(product)}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          title="Editar"
          aria-label={`Editar ${product.name}`}
        >
          <Pencil className="h-4 w-4" />
        </button>
        {acoes.map((tipo) => {
          const Icone = ICONE[tipo]
          return (
            <button
              key={tipo}
              onClick={() => acao(product, tipo)}
              disabled={ocupado === product.id}
              className={cn(
                "rounded-md p-2 text-muted-foreground transition-colors disabled:opacity-50",
                tipo === "excluir" ? "hover:bg-destructive/10 hover:text-destructive" : "hover:bg-primary/10 hover:text-primary"
              )}
              title={ROTULO_DA_ACAO[tipo]}
              aria-label={`${ROTULO_DA_ACAO[tipo]} ${product.name}`}
            >
              <Icone className="h-4 w-4" />
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-4">
      <CabecalhoDaPagina
        titulo="Produtos"
        acoes={
        <div className="flex w-full min-w-0 flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring">
            <Filter className="h-4 w-4 text-muted-foreground" aria-hidden />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoria"
              className="min-w-0 flex-1 bg-transparent focus:outline-none sm:flex-none"
            >
              <option value="all">Todas as Categorias</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          </div>
          <button
            onClick={handleAddNew}
            className="flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo Produto
          </button>
        </div>
        }
      />

      {/* Onda 3: uma aba por situação; o produto novo nasce na de rascunhos. */}
      <div role="tablist" aria-label="Situação dos produtos" className="flex min-w-0 gap-1 overflow-x-auto border-b border-border" data-testid="abas-situacao">
        {SITUACOES.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={aba === s}
            onClick={() => trocarAba(s)}
            data-testid={`aba-${s}`}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              aba === s ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {ABA_DA_SITUACAO[s]} ({contagem[s]})
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" data-testid="explicacao-aba">
        {aba === "publicado" && "Na loja, à venda. Para tirar da loja, arquive."}
        {aba === "rascunho" && "Fora da loja, em preparação. Para publicar, o produto precisa de pelo menos uma imagem."}
        {aba === "arquivado" && "Fora da loja; os pedidos já feitos continuam no painel. Restaurar volta como rascunho."}
      </p>

      <div className="grid gap-3 md:hidden">
        {filteredProducts.map((product) => {
          return (
            <article key={product.id} className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-soft" data-testid="cartao-produto">
              <div className="flex items-start justify-between gap-3">
                <Miniatura product={product} tamanho="m" />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base font-semibold text-foreground">{product.name}</h2>
                  <p className="mt-1 text-sm font-semibold text-primary">{formatBRL(product.base_price)}</p>
                </div>
                <Etiquetas product={product} />
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                {product.category ? (
                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {product.category.name}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">Sem categoria</span>
                )}
              </div>

              <div className="mt-4">
                <BotaoDaPersonalizacao product={product} largo />
              </div>

              <dl className="mt-3 grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Produção</dt>
                  <dd className="text-right text-sm text-foreground">
                    {product.production_days_min ?? 3} a {product.production_days_max ?? 5} dias úteis
                  </dd>
                </div>
              </dl>
              <div className="mt-3 border-t border-border pt-2">
                {acoesDe(product)}
              </div>
            </article>
          )
        })}
        {filteredProducts.length === 0 && (
          <div className="rounded-[var(--radius-lg)] border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            {NENHUM[aba]}
          </div>
        )}
      </div>

      <div className="hidden rounded-md border border-border bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-muted-foreground">
            <thead className="text-xs uppercase bg-muted/50 text-foreground border-b border-border">
              <tr>
                <th className="px-6 py-4 font-semibold">Nome</th>
                <th className="px-6 py-4 font-semibold">Categoria</th>
                <th className="px-6 py-4 font-semibold">Personalização</th>
                <th className="px-6 py-4 font-semibold">Preço Base</th>
                <th className="px-6 py-4 font-semibold">Produção</th>
                <th className="px-6 py-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.id} className="border-b border-border hover:bg-muted/20" data-testid="linha-produto">
                  <td className="px-6 py-4 font-medium text-foreground">
                    <div className="flex items-center gap-3">
                      <Miniatura product={product} tamanho="p" />
                      <div className="flex min-w-0 flex-col items-start gap-1">
                        <span>{product.name}</span>
                        <Etiquetas product={product} />
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {product.category ? (
                      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {product.category.name}
                      </span>
                    ) : (
                      <span>-</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <BotaoDaPersonalizacao product={product} />
                  </td>
                  <td className="px-6 py-4">
                    {formatBRL(product.base_price)}
                  </td>
                  <td className="px-6 py-4">
                    {product.production_days_min ?? 3} a {product.production_days_max ?? 5} dias úteis
                  </td>
                  <td className="px-6 py-4 text-right">
                    {acoesDe(product)}
                  </td>
                </tr>
              ))}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center">
                    {NENHUM[aba]}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isFormOpen && (
        <ProductForm
          product={editingProduct}
          categories={categories}
          onClose={() => setIsFormOpen(false)}
          iaFotos={iaFotos}
          iaDescricoes={iaDescricoes}
        />
      )}
      {confirmacao}
    </div>
  )
}
