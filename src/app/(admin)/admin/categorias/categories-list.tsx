"use client"

import { CabecalhoDaPagina } from "@/components/admin/cabecalho-da-pagina"
import { useState } from "react"
import { Pencil, Trash2, Plus } from "lucide-react"
import { deleteCategory } from "./actions"
import { CategoryForm } from "./category-form"
import { toast } from "sonner"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { PadraoDaCategoria, type CategoriaComPadrao } from "./padrao-da-categoria"

type Category = CategoriaComPadrao & {
  slug: string
  productsCount: number
}

export function CategoriesList({ categories }: { categories: Category[] }) {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [isDeleting, setIsDeleting] = useState<string | null>(null)
  const [confirmar, confirmacao] = useConfirmacao()

  const handleEdit = (category: Category) => {
    setEditingCategory(category)
    setIsFormOpen(true)
  }

  const handleAddNew = () => {
    setEditingCategory(null)
    setIsFormOpen(true)
  }

  const handleDelete = async (cat: Category) => {
    if (cat.productsCount > 0) {
      toast.error("Não é possível excluir uma categoria que já tem produtos vinculados.")
      return
    }

    // Onda 1a: confirmação própria. A exclusão roda com a janela aberta; se o banco
    // recusar (ex.: um produto entrou nela por outra aba, COE-31), a mensagem aparece nela.
    await confirmar({
      titulo: `Excluir a categoria "${cat.name}"?`,
      descricao: cat.padrao
        ? "Ela sai do painel e da loja, junto com o padrão de personalização dela. A exclusão não pode ser desfeita."
        : "Ela sai do painel e da loja. A exclusão não pode ser desfeita.",
      confirmar: "Excluir categoria",
      executando: "Excluindo...",
      destrutiva: true,
      executar: async () => {
        setIsDeleting(cat.id)
        try {
          // Onda 4: a versão do padrão que esta confirmação mostrou (o banco confere).
          const result = await deleteCategory(cat.id, cat.padrao?.versao ?? null)
          if (!result.success) return result.error || "Erro ao excluir categoria"
          toast.success("Categoria excluída com sucesso!")
          return null
        } finally {
          setIsDeleting(null)
        }
      },
    })
  }

  return (
    <div className="min-w-0 space-y-4">
      <CabecalhoDaPagina
        titulo="Categorias"
        acoes={
          <button
            onClick={handleAddNew}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Nova Categoria
          </button>
        }
      />

      <div className="grid gap-3 md:hidden">
        {categories.map((cat) => (
          <article key={cat.id} className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-foreground">{cat.name}</h2>
                <p className="mt-1 truncate text-sm text-muted-foreground">/{cat.slug}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => handleEdit(cat)}
                  className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                  title="Editar"
                  aria-label={`Editar ${cat.name}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleDelete(cat)}
                  disabled={isDeleting === cat.id}
                  className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  title="Excluir"
                  aria-label={`Excluir ${cat.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">Produtos vinculados</span>
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                {cat.productsCount}
              </span>
            </div>
            <div className="mt-3 flex items-start justify-between gap-3 border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">Personalização</span>
              <PadraoDaCategoria categoria={cat} />
            </div>
          </article>
        ))}
        {categories.length === 0 && (
          <div className="rounded-[var(--radius-lg)] border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            Nenhuma categoria cadastrada.
          </div>
        )}
      </div>

      <div className="hidden rounded-md border border-border bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-muted-foreground">
            <thead className="text-xs uppercase bg-muted/50 text-foreground border-b border-border">
              <tr>
                <th className="px-6 py-4 font-semibold">Nome da Categoria</th>
                <th className="px-6 py-4 font-semibold">Slug (URL)</th>
                <th className="px-6 py-4 font-semibold text-center">Produtos Vinculados</th>
                <th className="px-6 py-4 font-semibold">Personalização</th>
                <th className="px-6 py-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.id} className="border-b border-border hover:bg-muted/20" data-testid="linha-categoria">
                  <td className="px-6 py-4 font-medium text-foreground">
                    {cat.name}
                  </td>
                  <td className="px-6 py-4">
                    /{cat.slug}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                      {cat.productsCount}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <PadraoDaCategoria categoria={cat} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => handleEdit(cat)}
                        className="p-2 text-muted-foreground hover:text-primary transition-colors rounded-md hover:bg-primary/10"
                        title="Editar"
                        aria-label={`Editar ${cat.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(cat)}
                        disabled={isDeleting === cat.id}
                        className="p-2 text-muted-foreground hover:text-destructive transition-colors rounded-md hover:bg-destructive/10 disabled:opacity-50"
                        title="Excluir"
                        aria-label={`Excluir ${cat.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {categories.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center">
                    Nenhuma categoria cadastrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isFormOpen && (
        <CategoryForm 
          category={editingCategory} 
          onClose={() => setIsFormOpen(false)} 
        />
      )}
      {confirmacao}
    </div>
  )
}
