"use client"

import { lerPreco, PADRAO_PRECO } from "@/lib/catalogo/preco"
import { getHexColor } from "@/lib/colors"
import { useState } from "react"
import { createOption, updateOption } from "./actions"
import { toast } from "sonner"
import { X } from "lucide-react"

export type OpcaoEditavel = {
  id: string
  name: string
  type: string
  price: number | null
  is_tangible: boolean | null
  cor_hex: string | null
}

const TIPOS: { valor: string; rotulo: string }[] = [
  { valor: "color", rotulo: "Cor" },
  { valor: "glitter", rotulo: "Glitter" },
  { valor: "tassel_color", rotulo: "Cor do tassel" },
  { valor: "extra", rotulo: "Adicional" },
  { valor: "material", rotulo: "Material (para listas da personalização)" },
  { valor: "shipping", rotulo: "Forma de envio" },
]
const COM_COR = new Set(["color", "tassel_color"])

/** Cadastro (sem `opcao`) e edição de nome, preço e cor (com `opcao`). Tipo e "físico" não mudam depois de criada. */
export function OptionForm({ opcao, onClose }: { opcao?: OpcaoEditavel; onClose: () => void }) {
  const [isLoading, setIsLoading] = useState(false)
  const [tipo, setTipo] = useState(opcao?.type ?? "")
  const [cor, setCor] = useState(opcao?.cor_hex ?? "")
  const editando = !!opcao

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsLoading(true)

    const formData = new FormData(e.currentTarget)
    let result: Awaited<ReturnType<typeof createOption>>
    try {
      result = opcao ? await updateOption(opcao.id, formData) : await createOption(formData)
    } catch {
      toast.error("Falha de comunicação: não deu para confirmar. Recarregue a página para conferir antes de tentar de novo.")
      setIsLoading(false)
      return
    }

    if (result.success) {
      toast.success(opcao ? "Opção atualizada!" : "Opção criada!")
      onClose()
    } else {
      toast.error(result.error || "Ocorreu um erro")
      setIsLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl bg-card p-6 shadow-xl border border-border" role="dialog" aria-modal="true" aria-label={editando ? "Editar opção" : "Nova opção"}>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-foreground">{editando ? "Editar Opção" : "Nova Opção"}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-foreground mb-1">
              Nome (Ex: Dourado, Tassel Rosa)
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              maxLength={60}
              defaultValue={opcao?.name}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label htmlFor="type" className="block text-sm font-medium text-foreground mb-1">
              Tipo
            </label>
            <select
              id="type"
              name="type"
              required
              value={tipo}
              disabled={editando}
              onChange={(e) => setTipo(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-70"
            >
              <option value="" disabled>Selecione o tipo...</option>
              {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              {editando && !TIPOS.some((t) => t.valor === tipo) && <option value={tipo}>{tipo}</option>}
            </select>
            {editando && <p className="mt-1 text-xs text-muted-foreground">O tipo e o controle de estoque não mudam depois de criada a opção.</p>}
          </div>

          <div>
            <label htmlFor="price" className="block text-sm font-medium text-foreground mb-1">
              Preço (Opcional)
            </label>
            <input
              type="text"
              inputMode="decimal"
              id="price"
              name="price"
              pattern={PADRAO_PRECO}
              title="Só números, com até duas casas decimais (ex.: 2,50); vazio é grátis"
              onInput={(e) => {
                const lido = lerPreco(e.currentTarget.value, { permiteZero: true, vazioVale: 0 })
                e.currentTarget.setCustomValidity(lido.ok ? "" : lido.erro)
              }}
              placeholder="0,00"
              defaultValue={opcao ? (opcao.price ?? 0).toFixed(2).replace(".", ",") : "0"}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <p className="mt-1 text-xs text-muted-foreground">Cobrado a cada vez que o cliente escolhe esta opção na montagem.</p>
          </div>

          {COM_COR.has(tipo) && (
            <div>
              <label htmlFor="corHex" className="block text-sm font-medium text-foreground mb-1">Cor da amostra</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Escolher a cor"
                  value={(/^#[0-9a-fA-F]{6}$/.test(cor) ? cor : getHexColor(opcao?.name ?? "")).toLowerCase()}
                  onChange={(e) => setCor(e.target.value.toUpperCase())}
                  className="h-9 w-12 cursor-pointer rounded border border-input bg-background"
                />
                <input
                  id="corHex"
                  name="corHex"
                  type="text"
                  value={cor}
                  placeholder="#RRGGBB (vazio = pelo nome)"
                  onChange={(e) => setCor(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">É a bolinha de cor que o cliente vê na montagem.</p>
            </div>
          )}

          <div className="flex items-center gap-3 mt-4 bg-muted/50 p-3 rounded-md border border-border">
            <input
              type="checkbox"
              id="isTangible"
              name="isTangible"
              defaultChecked={!!opcao?.is_tangible}
              disabled={editando}
              className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
            />
            <label htmlFor="isTangible" className="text-sm font-medium text-foreground">
              Possui Estoque Físico? (Tangível)
            </label>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Marque caso precise controlar a quantidade dessa opção no inventário (ex.: Tassel, Pingente).
          </p>

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {isLoading ? "Salvando..." : editando ? "Salvar" : "Criar Opção"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
