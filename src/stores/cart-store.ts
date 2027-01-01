"use client"

import { create } from "zustand"
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware"
import type { PecaDaSacola } from "@/lib/montagem/peca"
import { EMPTY_DELIVERY, type Delivery } from "@/lib/delivery"
import type { ProductionDays } from "@/lib/pricing/deadlines"
import { generateIdempotencyKey } from "@/lib/utils"

export type CartView = "items" | "checkout" | "payment"

export interface CartItem {
  /**
   * Id da linha da sacola, criado quando a peça entra e nunca alterado. Também
   * identifica a peça na compra (item 38): a mesma linha nunca vira dois pedidos.
   */
  id: string
  /**
   * A peça montada: nova (respostas) ou de antes do bloco F (campos fixos). A de
   * antes NÃO é reescrita aqui: é convertida na memória a cada uso (§4.5).
   */
  wizardState: PecaDaSacola
  displayName: string
  categoryName: string
  imageSrc?: string | null
  /** Preço da peça, sem frete (o servidor recalcula ao fechar o pedido). */
  totalPrice: number
  productionDays: ProductionDays
}

interface CartState {
  items: CartItem[]
  /** Entrega da compra inteira (COE-13): um frete e um endereço para todos os itens. */
  delivery: Delivery
  isOpen: boolean
  view: CartView
  /** Compra mostrada na tela de pagamento (id do registro em compras-store). */
  compraAtiva: string | null
}

interface CartActions {
  addItem: (item: Omit<CartItem, "id">) => void
  /**
   * Troca a linha `id` pela peça alterada, no mesmo lugar (UI-14). A peça alterada
   * ganha um id novo: o id identifica a peça na compra (item 38), e a versão nova
   * não é a mesma peça. Devolve false, sem mudar nada, se a linha não está mais na
   * sacola (removida ou comprada, nesta ou em outra aba).
   */
  substituirItem: (id: string, item: Omit<CartItem, "id">) => boolean
  removeItem: (id: string) => void
  /** Devolve uma linha removida ao lugar dela ("Desfazer"), se ainda não voltou. */
  restaurarItem: (item: CartItem, indice: number) => void
  /** Tira da sacola as linhas que viraram pedido (e só elas). */
  removerLinhas: (ids: string[]) => void
  setDelivery: (data: Partial<Delivery>) => void
  clearCart: () => void
  openCart: () => void
  openCartAt: (view: CartView) => void
  /** Abre a gaveta na tela de pagamento de uma compra. */
  abrirCompra: (id: string) => void
  closeCart: () => void
  setView: (view: CartView) => void
}

type Persistido = Pick<CartState, "items" | "delivery">

const CHAVE = "essencia-arte-cart"
const VERSAO = 1

/*
 * Várias abas, uma sacola (item 38). O persist do zustand grava o estado
 * inteiro da memória a cada mudança, inclusive ao abrir ou fechar a gaveta: uma
 * aba desatualizada apagava as peças que outra aba tinha acabado de pôr (ou
 * devolvia as que ela tinha tirado). Agora:
 *   1. toda mudança na sacola parte do que está gravado (lerGravado), e não da
 *      memória da aba, e aplica só a sua alteração (pôr ou tirar uma linha);
 *   2. a gravação é pulada quando a parte gravada não mudou (abrir ou fechar a
 *      gaveta não regrava a sacola);
 *   3. as outras abas recarregam a sacola pelo evento "storage" (sincronizarAbas).
 * A janela que sobra é de milissegundos (duas abas mudando a sacola no mesmo
 * instante). Mesmo nela, uma peça já comprada não vira outro pedido: o banco
 * recusa a mesma linha duas vezes.
 */

let ultimoConhecido: string | null = null

/** Em alguns navegadores (dados do site bloqueados), só LER window.localStorage já lança. */
function disponivel(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage
  } catch {
    return false
  }
}

const armazenamento: PersistStorage<Persistido> = {
  getItem: (nome) => {
    if (!disponivel()) return null
    try {
      const bruto = window.localStorage.getItem(nome)
      ultimoConhecido = bruto
      return bruto ? (JSON.parse(bruto) as StorageValue<Persistido>) : null
    } catch {
      return null
    }
  },
  setItem: (nome, valor) => {
    if (!disponivel()) return
    const bruto = JSON.stringify(valor)
    if (bruto === ultimoConhecido) return
    try {
      window.localStorage.setItem(nome, bruto)
      ultimoConhecido = bruto
    } catch {
      // Armazenamento cheio ou bloqueado: a sacola continua na memória desta aba.
    }
  },
  removeItem: (nome) => {
    if (!disponivel()) return
    try {
      window.localStorage.removeItem(nome)
      ultimoConhecido = null
    } catch {
      // idem
    }
  },
}

/** A sacola gravada agora (outra aba pode tê-la mudado). null se não der para ler. */
function lerGravado(): Persistido | null {
  if (!disponivel()) return null
  try {
    const bruto = window.localStorage.getItem(CHAVE)
    if (!bruto) return { items: [], delivery: EMPTY_DELIVERY }
    const v = JSON.parse(bruto) as StorageValue<Persistido>
    if (v.version !== VERSAO || !Array.isArray(v.state?.items)) return null
    return { items: v.state.items, delivery: v.state.delivery ?? EMPTY_DELIVERY }
  } catch {
    return null
  }
}

export const useCartStore = create<CartState & CartActions>()(
  persist(
    (set, get) => ({
      items: [],
      delivery: EMPTY_DELIVERY,
      isOpen: false,
      view: "items",
      compraAtiva: null,

      addItem: (item) =>
        set((s) => {
          const g = lerGravado()
          return { items: [...(g?.items ?? s.items), { ...item, id: generateIdempotencyKey() }], delivery: g?.delivery ?? s.delivery }
        }),

      substituirItem: (id, item) => {
        const g = lerGravado()
        const atuais = g?.items ?? get().items
        const i = atuais.findIndex((x) => x.id === id)
        if (i < 0) return false
        const items = [...atuais]
        items[i] = { ...item, id: generateIdempotencyKey() }
        set({ items, delivery: g?.delivery ?? get().delivery })
        return true
      },

      restaurarItem: (item, indice) =>
        set((s) => {
          const g = lerGravado()
          const atuais = g?.items ?? s.items
          if (atuais.some((x) => x.id === item.id)) return { items: atuais, delivery: g?.delivery ?? s.delivery }
          const items = [...atuais]
          items.splice(Math.min(Math.max(indice, 0), items.length), 0, item)
          return { items, delivery: g?.delivery ?? s.delivery }
        }),

      removeItem: (id) =>
        set((s) => {
          const g = lerGravado()
          return { items: (g?.items ?? s.items).filter((i) => i.id !== id), delivery: g?.delivery ?? s.delivery }
        }),

      removerLinhas: (ids) =>
        set((s) => {
          const g = lerGravado()
          const fora = new Set(ids)
          return { items: (g?.items ?? s.items).filter((i) => !fora.has(i.id)), delivery: g?.delivery ?? s.delivery }
        }),

      setDelivery: (data) =>
        set((s) => {
          const g = lerGravado()
          return { items: g?.items ?? s.items, delivery: { ...(g?.delivery ?? s.delivery), ...data } }
        }),

      // A entrega fica: quem compra de novo costuma mandar para o mesmo endereço.
      clearCart: () => set((s) => ({ items: [], delivery: lerGravado()?.delivery ?? s.delivery })),

      openCart: () => set({ isOpen: true, view: "items" }),
      openCartAt: (view) => set({ isOpen: true, view }),
      abrirCompra: (id) => set({ isOpen: true, view: "payment", compraAtiva: id }),
      closeCart: () => set({ isOpen: false }),
      setView: (view) => set({ view }),
    }),
    {
      name: CHAVE,
      // v1 (COE-13): cada item trazia a própria entrega e o preço com frete.
      // Sacolas antigas são descartadas (antes de haver clientes reais).
      version: VERSAO,
      storage: armazenamento,
      partialize: (state) => ({ items: state.items, delivery: state.delivery }),
      migrate: (persisted, version) => {
        if (version < 1) return { items: [], delivery: EMPTY_DELIVERY }
        return persisted as Persistido
      },
    }
  )
)

/** Recarrega a sacola quando outra aba a muda. Devolve a função que desliga. */
export function sincronizarAbas(): () => void {
  if (!disponivel()) return () => {}
  const aoMudar = (e: StorageEvent) => {
    if (e.key === CHAVE || e.key === null) void useCartStore.persist.rehydrate()
  }
  window.addEventListener("storage", aoMudar)
  return () => window.removeEventListener("storage", aoMudar)
}
