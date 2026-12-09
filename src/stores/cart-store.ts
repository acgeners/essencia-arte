"use client"

import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import type { WizardState } from "@/stores/wizard-store"
import { EMPTY_DELIVERY, type Delivery } from "@/lib/delivery"
import type { ProductionDays } from "@/lib/pricing/deadlines"
import { generateIdempotencyKey } from "@/lib/utils"

export type CartView = "items" | "checkout" | "payment"

export interface CartItem {
  id: string
  wizardState: WizardState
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
}

interface CartActions {
  addItem: (item: Omit<CartItem, "id">) => void
  removeItem: (id: string) => void
  setDelivery: (data: Partial<Delivery>) => void
  clearCart: () => void
  openCart: () => void
  openCartAt: (view: CartView) => void
  closeCart: () => void
  setView: (view: CartView) => void
}

export const useCartStore = create<CartState & CartActions>()(
  persist(
    (set) => ({
      items: [],
      delivery: EMPTY_DELIVERY,
      isOpen: false,
      view: "items",

      addItem: (item) =>
        set((s) => ({
          items: [...s.items, { ...item, id: generateIdempotencyKey() }],
        })),

      removeItem: (id) =>
        set((s) => ({ items: s.items.filter((i) => i.id !== id) })),

      setDelivery: (data) =>
        set((s) => ({ delivery: { ...s.delivery, ...data } })),

      // A entrega fica: quem compra de novo costuma mandar para o mesmo endereço.
      clearCart: () => set({ items: [] }),

      openCart: () => set({ isOpen: true, view: "items" }),
      openCartAt: (view) => set({ isOpen: true, view }),
      closeCart: () => set({ isOpen: false }),
      setView: (view) => set({ view }),
    }),
    {
      name: "essencia-arte-cart",
      // v1 (COE-13): cada item trazia a própria entrega e o preço com frete.
      // Sacolas antigas são descartadas (antes de haver clientes reais).
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ items: state.items, delivery: state.delivery }),
      migrate: (persisted, version) => {
        if (version < 1) return { items: [], delivery: EMPTY_DELIVERY }
        return persisted as Pick<CartState, "items" | "delivery">
      },
    }
  )
)
