"use client"

import { useEffect, useRef, useState } from "react"
import { updateInventory } from "./actions"
import { toast } from "sonner"
import { Save } from "lucide-react"
import { createClient } from "@/lib/supabase/client"

type InventoryItem = {
  id: string
  name: string
  type: string
  /** A quantidade no banco (atualizada em tempo real, quando o canal está ativo). */
  quantity: number
  temLinha: boolean
}

const paraTexto = (n: number) => String(n)
const lerQuantidade = (t: string): number | null => (/^\d{1,7}$/.test(t.trim()) ? Number(t.trim()) : null)

export function InventoryList({ items: initialItems }: { items: InventoryItem[] }) {
  const [itemsList, setItemsList] = useState(initialItems)
  // O que está digitado (texto, para não virar 0 em silêncio) e a quantidade em
  // que a contagem se baseou (COE-37): é ela que vai como "esperado".
  const [quantities, setQuantities] = useState<Record<string, string>>(
    initialItems.reduce((acc, item) => ({ ...acc, [item.id]: paraTexto(item.quantity) }), {})
  )
  const [bases, setBases] = useState<Record<string, number>>(
    initialItems.reduce((acc, item) => ({ ...acc, [item.id]: item.quantity }), {})
  )
  const [savingId, setSavingId] = useState<string | null>(null)

  // Tempo real: a quantidade do banco sempre aparece; o campo só acompanha se
  // não estiver sendo editado. Uma edição em andamento mantém a base dela, e
  // salvar com a base antiga é recusado pelo servidor. O canal é criado uma vez:
  // o estado atual chega pelas referências.
  const quantitiesRef = useRef(quantities)
  const basesRef = useRef(bases)
  useEffect(() => {
    quantitiesRef.current = quantities
    basesRef.current = bases
  }, [quantities, bases])

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel("inventory-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory" }, (payload) => {
        const novo = payload.new as { option_id?: string; quantity?: number } | null
        if (!novo?.option_id || typeof novo.quantity !== "number") return
        const id = novo.option_id
        const q = novo.quantity
        const digitado = quantitiesRef.current[id]
        const base = basesRef.current[id]
        const editando = digitado !== undefined && base !== undefined && digitado !== paraTexto(base)
        setItemsList((current) => current.map((item) => (item.id === id ? { ...item, quantity: q, temLinha: true } : item)))
        if (!editando) {
          setBases((bs) => ({ ...bs, [id]: q }))
          setQuantities((qs) => ({ ...qs, [id]: paraTexto(q) }))
        }
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const handleSave = async (id: string) => {
    const item = itemsList.find((i) => i.id === id)
    const quantidade = lerQuantidade(quantities[id] ?? "")
    if (!item || quantidade === null) {
      toast.error("Quantidade inválida: use um número inteiro, sem sinal nem vírgula.")
      return
    }
    setSavingId(id)
    const esperado = bases[id] ?? item.quantity
    const result = await updateInventory({ optionId: id, quantidade, esperado, temLinha: item.temLinha })
    if (result.success) {
      toast.success("Estoque atualizado!")
      setItemsList((current) => current.map((i) => (i.id === id ? { ...i, quantity: quantidade, temLinha: true } : i)))
      setBases((b) => ({ ...b, [id]: quantidade }))
    } else if (result.conflito && typeof result.atual === "number") {
      // A contagem se baseou num número que mudou: o campo volta para o atual,
      // e a administradora digita a contagem de novo (nunca grava em cima).
      const atual = result.atual
      toast.error(result.error, { duration: 10000 })
      setItemsList((current) => current.map((i) => (i.id === id ? { ...i, quantity: atual, temLinha: true } : i)))
      setBases((b) => ({ ...b, [id]: atual }))
      setQuantities((qs) => ({ ...qs, [id]: paraTexto(atual) }))
    } else {
      toast.error(result.error || "Erro ao atualizar estoque")
    }
    setSavingId(null)
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-foreground">Controle de Estoque</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Ajuste as quantidades dos itens físicos (tangíveis). Com quantidade 0, o item aparece como esgotado na montagem e o pedido é recusado. Se um pedido reservar ou devolver material enquanto você edita, salvar é recusado e o campo volta para o número atual.
        </p>
      </div>

      <div className="rounded-md border border-border bg-card overflow-hidden">
        <div className="grid gap-3 p-3 md:hidden">
          {itemsList.map((item) => {
            const texto = quantities[item.id] ?? paraTexto(item.quantity)
            const currentQty = lerQuantidade(texto) ?? 0
            const realTimeQty = item.quantity
            const base = bases[item.id] ?? item.quantity
            const isChanged = texto !== paraTexto(base)
            const isLowStock = currentQty <= 5

            return (
              <article key={item.id} className="rounded-[var(--radius-lg)] border border-border bg-background p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-foreground">{item.name}</h2>
                    <span className="mt-2 inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                      {item.type}
                    </span>
                  </div>
                  {isLowStock && <span className="shrink-0 text-[10px] font-bold uppercase text-destructive">Atenção</span>}
                </div>
                <div className="mt-4 flex items-end gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quantidade</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{1,7}"
                      aria-label={`Quantidade de ${item.name}`}
                      value={texto}
                      onChange={(e) => setQuantities({ ...quantities, [item.id]: e.target.value })}
                      className={`mt-1 h-10 w-full rounded-md border ${isLowStock ? 'border-destructive/40 focus:ring-destructive' : 'border-input focus:ring-primary'} bg-background px-3 text-sm focus:outline-none focus:ring-2`}
                    />
                  </label>
                  <button
                    onClick={() => handleSave(item.id)}
                    disabled={!isChanged || savingId === item.id}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-white disabled:bg-muted disabled:text-muted-foreground disabled:opacity-50"
                    title="Salvar"
                  >
                    <Save className="h-4 w-4" />
                  </button>
                </div>
                {realTimeQty !== base && (
                  <p className="mt-2 text-[10px] italic text-muted-foreground">No banco agora: {realTimeQty} (mudou desde que a edição começou)</p>
                )}
              </article>
            )
          })}
          {itemsList.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhum item tangível cadastrado. Vá em Opções para cadastrar.
            </div>
          )}
        </div>

        <table className="hidden w-full text-sm text-left text-muted-foreground md:table">
          <thead className="text-xs uppercase bg-muted/50 text-foreground border-b border-border">
            <tr>
              <th className="px-6 py-4 font-semibold">Item</th>
              <th className="px-6 py-4 font-semibold">Tipo</th>
              <th className="px-6 py-4 font-semibold w-48">Quantidade em estoque</th>
              <th className="px-6 py-4 font-semibold text-right w-24">Ação</th>
            </tr>
          </thead>
          <tbody>
            {itemsList.map((item) => {
              const texto = quantities[item.id] ?? paraTexto(item.quantity)
              const currentQty = lerQuantidade(texto) ?? 0
              const realTimeQty = item.quantity
              const base = bases[item.id] ?? item.quantity
              const isChanged = texto !== paraTexto(base)
              const isLowStock = currentQty <= 5

              return (
                <tr key={item.id} className="border-b border-border hover:bg-muted/20">
                  <td className="px-6 py-4 font-medium text-foreground">
                    {item.name}
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                      {item.type}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{1,7}"
                        aria-label={`Quantidade de ${item.name}`}
                        value={texto}
                        onChange={(e) => setQuantities({ ...quantities, [item.id]: e.target.value })}
                        className={`w-24 rounded-md border ${isLowStock ? 'border-destructive/40 focus:ring-destructive' : 'border-input focus:ring-primary'} bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2`}
                      />
                      {isLowStock && <span className="text-[10px] font-bold text-destructive uppercase">Atenção</span>}
                      {realTimeQty !== base && (
                        <span className="text-[10px] text-muted-foreground italic">(No banco agora: {realTimeQty}; mudou desde que a edição começou)</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => handleSave(item.id)}
                      disabled={!isChanged || savingId === item.id}
                      className="inline-flex items-center justify-center p-2 rounded-md transition-colors bg-primary/10 text-primary hover:bg-primary hover:text-white disabled:opacity-50 disabled:bg-muted disabled:text-muted-foreground"
                      title="Salvar"
                    >
                      <Save className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              )
            })}
            {itemsList.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center">
                  Nenhum item tangível cadastrado. Vá em Opções para cadastrar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
