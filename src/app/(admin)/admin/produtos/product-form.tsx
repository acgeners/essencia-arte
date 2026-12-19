"use client"

import { lerPreco, PADRAO_PRECO } from "@/lib/catalogo/preco"
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createProduct, updateProduct, createCategory } from "./actions"
import { toast } from "sonner"
import { X, Plus, ChevronDown, ChevronRight, ChevronLeft, Star, SlidersHorizontal } from "lucide-react"
import { Janela } from "@/components/ui/dialog"

type Product = {
  id: string
  name: string
  base_price: number
  production_days_min: number | null
  production_days_max: number | null
  category_id: string | null
  images: string[] | null
  product_options: { option_id: string }[]
  /** Só a versão: vai junto na gravação (EA009 se outra tela gravou depois). */
  personalizacao: { versao: number } | null
}

type Category = { id: string; name: string }
type Option = { id: string; name: string; type: string }

type Preview =
  | { src: string; isExisting: true }
  | { src: string; isExisting: false; file: File }

// F3: o formulário do produto só vincula formas de envio. Cores, glitters, cores do
// tassel, adicionais e materiais ficam na Personalização (cada tipo num lugar só).
// COE-34: a embalagem está fora da loja (OPS-9); o servidor preserva os vínculos existentes.
const DELIVERY_TYPES = new Set(["shipping"])

const typeLabels: Record<string, string> = {
  color: "Cores",
  glitter: "Glitters",
  tassel_color: "Tassels",
  extra: "Adicionais",
  packaging: "Embalagens",
  shipping: "Entrega",
}

function OptionsGroup({
  label,
  options,
  selectedIds,
  onToggle,
  onToggleAll,
}: {
  label: string
  options: Option[]
  selectedIds: Set<string>
  onToggle: (id: string) => void
  onToggleAll: (ids: string[], select: boolean) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const allSelected = options.every((o) => selectedIds.has(o.id))
  const ids = options.map((o) => o.id)

  return (
    <div className="border border-input rounded-md overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 bg-muted/40 text-xs font-bold uppercase tracking-wide text-muted-foreground hover:bg-muted/70 transition-colors"
      >
        {label}
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {expanded && (
        <div className="max-h-40 overflow-y-auto">
          {/* Selecionar todos */}
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer px-3 py-1.5 border-b border-input bg-muted/20 hover:bg-muted/40 text-muted-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => onToggleAll(ids, !allSelected)}
              className="rounded border-gray-300 text-primary focus:ring-primary"
            />
            Selecionar todos
          </label>
          <div className="grid grid-cols-1 gap-0.5 p-2">
            {options.map((o) => (
              <label
                key={o.id}
                className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/60 px-2 py-1.5 rounded"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(o.id)}
                  onChange={() => onToggle(o.id)}
                  className="rounded border-gray-300 text-primary focus:ring-primary"
                />
                {o.name}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function ProductForm({
  product,
  categories,
  options,
  onClose,
}: {
  product: Product | null
  categories: Category[]
  options: Option[]
  onClose: () => void
}) {
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  const [previews, setPreviews] = useState<Preview[]>(
    (product?.images ?? []).filter(Boolean).map((src) => ({ src, isExisting: true }))
  )
  const [localCategories, setLocalCategories] = useState<Category[]>(categories)
  // Uma categoria por produto (COE-6), a mesma que a loja usa. Antes eram
  // várias caixinhas gravadas noutra tabela, que a loja não lia.
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(product?.category_id ?? "")
  const [selectedOptionIds, setSelectedOptionIds] = useState<Set<string>>(
    new Set(product?.product_options.map((l) => l.option_id) ?? [])
  )
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [isAddingCategory, setIsAddingCategory] = useState(false)
  /** Algo foi preenchido ou mudado: Esc pergunta antes de fechar (onda 1a). */
  const [alterado, setAlterado] = useState(false)

  // ── Imagens ──────────────────────────────────────────────────────────────

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    const newPreviews: Preview[] = files.map((file) => ({
      src: URL.createObjectURL(file),
      isExisting: false,
      file,
    }))
    setPreviews((prev) => [...prev, ...newPreviews])
    e.target.value = ""
  }

  function removePreview(index: number) {
    setAlterado(true)
    setPreviews((prev) => prev.filter((_, i) => i !== index))
  }

  function movePreview(index: number, direction: -1 | 1) {
    setAlterado(true)
    setPreviews((prev) => {
      const next = [...prev]
      const target = index + direction
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
  }

  // ── Categorias ───────────────────────────────────────────────────────────

  async function handleAddCategory() {
    if (!newCategoryName.trim()) return
    setIsAddingCategory(true)
    const result = await createCategory(newCategoryName.trim())
    if (result.success) {
      setLocalCategories((prev) =>
        [...prev, result.category].sort((a, b) => a.name.localeCompare(b.name))
      )
      setSelectedCategoryId(result.category.id)
      setAlterado(true)
      setNewCategoryName("")
      setShowNewCategory(false)
      toast.success("Categoria criada!")
    } else {
      toast.error(result.error || "Erro ao criar categoria")
    }
    setIsAddingCategory(false)
  }

  // ── Opções ───────────────────────────────────────────────────────────────

  function toggleOption(id: string) {
    setSelectedOptionIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleAllOptions(ids: string[], select: boolean) {
    setSelectedOptionIds((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => (select ? next.add(id) : next.delete(id)))
      return next
    })
  }

  // ── Submit ───────────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!selectedCategoryId) {
      toast.error("Escolha a categoria.")
      return
    }
    setIsLoading(true)

    const formData = new FormData(e.currentTarget)

    // Imagens na ordem atual: existentes → URLs, novas → Files
    previews.forEach((p) => {
      if (p.isExisting) {
        formData.append("existingImageUrls", p.src)
      } else {
        formData.append("imageFiles", p.file)
      }
    })

    // Formas de envio marcadas (controlled — não vêm do form HTML), e as que a tela leu.
    deliveryOptions.forEach((o) => {
      if (selectedOptionIds.has(o.id)) formData.append("optionIds", o.id)
      if (product?.product_options.some((l) => l.option_id === o.id)) formData.append("vinculosAntes", o.id)
    })
    if (product) formData.append("versaoPersonalizacao", String(product.personalizacao?.versao ?? ""))

    formData.append("categoryId", selectedCategoryId)

    let result: { success: boolean; error?: string; id?: string | null }
    try {
      result = product ? await updateProduct(product.id, formData) : await createProduct(formData)
    } catch {
      // Falha de comunicação: o botão destrava; a gravação pode ter acontecido.
      toast.error("Falha de comunicação: não deu para confirmar a gravação. Recarregue a página para conferir antes de tentar de novo.")
      setIsLoading(false)
      return
    }

    if (result.success) {
      if (!product && result.id) {
        // D3: o produto novo começa sem personalização; segue para configurá-la.
        toast.success("Produto criado! Agora configure a personalização (ou copie de outro produto).")
        router.push(`/admin/produtos/${result.id}/personalizacao`)
        return
      }
      toast.success(product ? "Produto atualizado!" : "Produto criado!")
      onClose()
    } else {
      toast.error(result.error || "Ocorreu um erro")
      setIsLoading(false)
    }
  }

  // ── Agrupamento de opções ─────────────────────────────────────────────────

  const deliveryOptions = options.filter((o) => DELIVERY_TYPES.has(o.type))

  const groupByType = (opts: Option[]) =>
    opts.reduce((acc, opt) => {
      if (!acc[opt.type]) acc[opt.type] = []
      acc[opt.type]!.push(opt)
      return acc
    }, {} as Record<string, Option[]>)

  const deliveryGroups = groupByType(deliveryOptions)

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <Janela titulo={product ? "Editar Produto" : "Novo Produto"} aoFechar={onClose} alterado={alterado} ocupado={isLoading} className="max-w-3xl">
        <form onSubmit={handleSubmit} onChange={() => setAlterado(true)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Coluna esquerda */}
            <div className="space-y-4">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-foreground mb-1">
                  Nome do Produto
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  defaultValue={product?.name}
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label htmlFor="basePrice" className="block text-sm font-medium text-foreground mb-1">
                  Preço Base (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  id="basePrice"
                  name="basePrice"
                  defaultValue={product?.base_price != null ? product.base_price.toFixed(2) : ""}
                  placeholder="0,00"
                  required
                  pattern={PADRAO_PRECO}
                  title="Só números, com até duas casas decimais (ex.: 12,50); maior que zero"
                  onInput={(e) => {
                    // A mesma regra do servidor (COE-36), inclusive o "maior que zero".
                    const lido = lerPreco(e.currentTarget.value, { permiteZero: false })
                    e.currentTarget.setCustomValidity(lido.ok ? "" : lido.erro)
                  }}
                  onBlur={(e) => {
                    // COE-36: só formata o que o servidor aceitaria; o resto fica para a mensagem.
                    const lido = lerPreco(e.target.value, { permiteZero: false })
                    if (lido.ok) e.target.value = lido.valor.toFixed(2).replace(".", ",")
                  }}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Prazo de produção
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="mb-1 block text-xs text-muted-foreground">Mínimo (dias úteis)</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      id="productionDaysMin"
                      name="productionDaysMin"
                      defaultValue={product?.production_days_min ?? 3}
                      required
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-xs text-muted-foreground">Máximo (dias úteis)</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      id="productionDaysMax"
                      name="productionDaysMax"
                      defaultValue={product?.production_days_max ?? 5}
                      required
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Imagens */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Imagens do Produto
                  {previews.length > 0 && (
                    <span className="ml-2 text-xs text-muted-foreground font-normal">
                      — primeira imagem é a capa
                    </span>
                  )}
                </label>

                {previews.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 mb-2">
                    {previews.map((p, i) => (
                      <div key={i} className="relative group">
                        <img
                          src={p.src}
                          alt={`Imagem ${i + 1}`}
                          className="h-24 w-full object-cover rounded-lg border border-input"
                        />
                        {/* Indicador de capa */}
                        {i === 0 && (
                          <span className="absolute bottom-1 left-1 flex items-center gap-0.5 bg-primary/90 text-primary-foreground text-[9px] font-bold px-1.5 py-0.5 rounded">
                            <Star className="h-2.5 w-2.5" /> Capa
                          </span>
                        )}
                        {/* Controles hover */}
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => movePreview(i, -1)}
                            disabled={i === 0}
                            aria-label={`Mover a imagem ${i + 1} para a esquerda`}
                            className="pointer-events-auto h-6 w-6 flex items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePreview(i, 1)}
                            disabled={i === previews.length - 1}
                            aria-label={`Mover a imagem ${i + 1} para a direita`}
                            className="pointer-events-auto h-6 w-6 flex items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePreview(i)}
                          aria-label={`Remover a imagem ${i + 1}`}
                          className="absolute top-1 right-1 h-5 w-5 flex items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 group-focus-within:opacity-100 transition-opacity"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className="flex flex-col items-center justify-center w-full rounded-lg border-2 border-dashed border-input bg-muted/20 hover:bg-muted/40 cursor-pointer transition-colors py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={() => document.getElementById("imageFileInput")?.click()}
                >
                  <Plus className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground mt-1">
                    {previews.length > 0 ? "Adicionar mais imagens" : "Clique para selecionar imagens"}
                  </span>
                  <span className="text-xs text-muted-foreground">JPG, PNG, WEBP</span>
                </button>
                <input
                  id="imageFileInput"
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>

              {/* Categorias */}
              <div>
                <label htmlFor="product-category" className="block text-sm font-medium text-foreground mb-1">
                  Categoria
                </label>
                <select
                  id="product-category"
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="" disabled>Escolha a categoria</option>
                  {localCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {showNewCategory ? (
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="text"
                      placeholder="Nome da categoria"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") { e.preventDefault(); handleAddCategory() }
                      }}
                      autoFocus
                      className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={handleAddCategory}
                      disabled={isAddingCategory || !newCategoryName.trim()}
                      className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                    >
                      {isAddingCategory ? "..." : "Adicionar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowNewCategory(false); setNewCategoryName("") }}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNewCategory(true)}
                    className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    Nova categoria
                  </button>
                )}
              </div>
            </div>

            {/* Coluna direita */}
            <div className="space-y-4">
              {/* Personalização (F3): cores, glitters, adicionais e os demais campos. */}
              <div className="rounded-md border border-border bg-muted/30 p-3" data-testid="aviso-personalizacao">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <SlidersHorizontal className="h-4 w-4" /> Personalização
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Cores, glitters, adicionais, nome e os demais campos que o cliente escolhe ficam na Personalização do produto.
                  {product ? "" : " Depois de criar o produto, você segue direto para ela."}
                </p>
                {product && (
                  <Link href={`/admin/produtos/${product.id}/personalizacao`} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                    Abrir a personalização deste produto
                  </Link>
                )}
              </div>

              {/* Opções de Entrega */}
              {deliveryOptions.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Opções de Entrega
                  </label>
                  <div className="space-y-2">
                    {Object.entries(deliveryGroups).map(([type, opts]) => (
                      <OptionsGroup
                        key={type}
                        label={typeLabels[type] ?? type}
                        options={opts}
                        selectedIds={selectedOptionIds}
                        onToggle={toggleOption}
                        onToggleAll={toggleAllOptions}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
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
              {isLoading ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
    </Janela>
  )
}
