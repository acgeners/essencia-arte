"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { Pencil, Trash2, Plus, Filter, SlidersHorizontal } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { deleteProduct } from "./actions"
import { ProductForm } from "./product-form"
import { toast } from "sonner"
import { useConfirmacao } from "@/components/ui/confirmacao"

export type Product = {
  id: string
  name: string
  base_price: number
  production_days_min: number | null
  production_days_max: number | null
  category_id: string | null
  images: string[] | null
  /** Categoria única (COE-6): a mesma que a loja usa. */
  category: { id: string; name: string } | null
  product_options: { option_id: string; options: { id: string; type: string } | null }[]
  /** A configuração da personalização (bloco F): o painel mostra quantos campos e usa a versão ao gravar. */
  personalizacao: { versao: number; campos: unknown[] } | null
}

export type Category = {
  id: string
  name: string
}

export type Option = {
  id: string
  name: string
  type: string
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
  return (
    <Link
      href={`/admin/produtos/${product.id}/personalizacao`}
      aria-label={`Personalização de ${product.name}: ${resumo.toLowerCase()}`}
      data-testid="botao-personalizacao"
      className={cn(
        "inline-flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        n === 0 ? "border-warning/60" : "border-border",
        largo && "w-full justify-between"
      )}
    >
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <SlidersHorizontal className="h-4 w-4" aria-hidden /> Personalização
      </span>
      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", n === 0 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")}>
        {resumo}
      </span>
    </Link>
  )
}

export function ProductsList({ 
  products, 
  categories,
  options
}: { 
  products: Product[], 
  categories: Category[],
  options: Option[]
}) {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [isDeleting, setIsDeleting] = useState<string | null>(null)
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [confirmar, confirmacao] = useConfirmacao()

  const filteredProducts = useMemo(() => {
    if (categoryFilter === "all") return products
    return products.filter((p) => p.category_id === categoryFilter)
  }, [products, categoryFilter])

  const handleEdit = (product: Product) => {
    setEditingProduct(product)
    setIsFormOpen(true)
  }

  const handleAddNew = () => {
    setEditingProduct(null)
    setIsFormOpen(true)
  }

  const handleDelete = async (product: Product) => {
    // Onda 1a: confirmação própria. A exclusão roda com a janela aberta; a recusa do
    // banco (produto com pedidos, COE-32) aparece nela, sem fechar.
    await confirmar({
      titulo: `Excluir o produto "${product.name}"?`,
      descricao: "Ele sai da loja e do painel, junto com a personalização e o histórico dela. A exclusão não pode ser desfeita.",
      detalhes: <p className="text-xs text-muted-foreground">Produto que já tem pedidos não pode ser excluído: o sistema recusa e nada muda.</p>,
      confirmar: "Excluir produto",
      executando: "Excluindo...",
      destrutiva: true,
      executar: async () => {
        setIsDeleting(product.id)
        try {
          const result = await deleteProduct(product.id)
          if (!result.success) return result.error || "Erro ao excluir produto"
          toast.success("Produto excluído com sucesso!")
          return null
        } finally {
          setIsDeleting(null)
        }
      },
    })
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold text-foreground">Gerenciar Produtos</h1>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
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
            <Plus className="h-4 w-4" />
            Novo Produto
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:hidden">
        {filteredProducts.map((product) => {
          return (
            <article key={product.id} className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-soft">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-foreground">{product.name}</h2>
                  <p className="mt-1 text-sm font-semibold text-primary">{formatBRL(product.base_price)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => handleEdit(product)}
                    className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                    title="Editar"
                    aria-label={`Editar ${product.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(product)}
                    disabled={isDeleting === product.id}
                    className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    title="Excluir"
                    aria-label={`Excluir ${product.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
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
            </article>
          )
        })}
        {filteredProducts.length === 0 && (
          <div className="rounded-[var(--radius-lg)] border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            Nenhum produto encontrado.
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
                <tr key={product.id} className="border-b border-border hover:bg-muted/20">
                  <td className="px-6 py-4 font-medium text-foreground">
                    {product.name}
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
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => handleEdit(product)}
                        className="p-2 text-muted-foreground hover:text-primary transition-colors rounded-md hover:bg-primary/10"
                        title="Editar"
                        aria-label={`Editar ${product.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(product)}
                        disabled={isDeleting === product.id}
                        className="p-2 text-muted-foreground hover:text-destructive transition-colors rounded-md hover:bg-destructive/10 disabled:opacity-50"
                        title="Excluir"
                        aria-label={`Excluir ${product.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center">
                    Nenhum produto encontrado.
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
          options={options}
          onClose={() => setIsFormOpen(false)} 
        />
      )}
      {confirmacao}
    </div>
  )
}
