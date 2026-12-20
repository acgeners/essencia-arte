"use client"

import { useState } from "react"
import { createCategory, updateCategory } from "./actions"
import { toast } from "sonner"
import { Janela } from "@/components/ui/dialog"

type Category = {
  id: string
  name: string
}

export function CategoryForm({
  category,
  onClose
}: {
  category: Category | null,
  onClose: () => void
}) {
  const [isLoading, setIsLoading] = useState(false)
  /** Algo foi digitado: Esc pergunta antes de fechar (onda 1a). */
  const [alterado, setAlterado] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsLoading(true)

    const formData = new FormData(e.currentTarget)

    let result: Awaited<ReturnType<typeof createCategory>>
    try {
      result = category
        ? await updateCategory(category.id, formData)
        : await createCategory(formData)
    } catch {
      // Falha de comunicação: a tela destrava (a gravação pode ter acontecido).
      toast.error("Falha de comunicação: não deu para confirmar. Recarregue a página para conferir antes de tentar de novo.")
      setIsLoading(false)
      return
    }

    if (result.success) {
      toast.success(category ? "Categoria atualizada!" : "Categoria criada!")
      onClose()
    } else {
      toast.error(result.error || "Ocorreu um erro")
      setIsLoading(false)
    }
  }

  return (
    <Janela titulo={category ? "Editar Categoria" : "Nova Categoria"} aoFechar={onClose} alterado={alterado} ocupado={isLoading}>
        <form onSubmit={handleSubmit} onChange={() => setAlterado(true)} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-foreground mb-1">
              Nome da Categoria
            </label>
            <input
              type="text"
              id="name"
              name="name"
              defaultValue={category?.name}
              placeholder="Ex: Chaveiros Resinados"
              required
              aria-describedby="categoria-slug"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <p id="categoria-slug" className="mt-1 text-[10px] text-muted-foreground">
              O slug (URL) será gerado automaticamente a partir do nome.
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {isLoading ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
    </Janela>
  )
}
