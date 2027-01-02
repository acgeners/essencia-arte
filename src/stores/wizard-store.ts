"use client"

import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import { generateIdempotencyKey } from "@/lib/utils"
import type { Respostas } from "@/lib/montagem/motor"

export interface WizardState {
  step: number
  categorySlug: string | null
  productId: string | null
  modelId: string | null
  /**
   * Bloco F: as respostas aos campos da personalização do produto, por id do
   * campo (texto ou escolhas, na ordem: a 1ª cor é a principal). Os campos vêm da
   * configuração do produto (products.personalizacao), não do código.
   */
  respostas: Respostas
  idempotencyKey: string
  productDrafts: Record<string, WizardDraft>
  /**
   * Alteração de uma peça da sacola (UI-14): a linha que a peça em montagem vai
   * substituir ao salvar. null (ou ausente, nos estados gravados antes) = peça nova.
   * Termina ao salvar, ao cancelar e ao começar outra peça por um link.
   */
  edicao?: EdicaoDaSacola | null
  hasHydrated: boolean
}

export interface EdicaoDaSacola {
  /** Id da linha da sacola que a peça substitui. */
  linha: string
}

interface WizardActions {
  setHasHydrated: (hasHydrated: boolean) => void
  setStep: (step: number) => void
  nextStep: () => void
  prevStep: () => void
  startGeneric: () => void
  startCategory: (slug: string) => void
  startProduct: (categorySlug: string, productId: string) => void
  setCategorySlug: (slug: string) => void
  setProductId: (id: string) => void
  setModelId: (id: string) => void
  setRespostas: (respostas: Respostas) => void
  reset: () => void
}

type WizardDraft = Omit<WizardState, "productDrafts" | "hasHydrated" | "edicao">

/**
 * Passos: 0 Produto, 1 Modelo, 2 Personalização, 3 Resumo. A entrega saiu do
 * wizard (COE-13): é escolhida uma vez para a compra inteira, na sacola.
 */
export const LAST_STEP = 3

const initialState: WizardState = {
  step: 0,
  categorySlug: null,
  productId: null,
  modelId: null,
  respostas: {},
  idempotencyKey: generateIdempotencyKey(),
  productDrafts: {},
  edicao: null,
  hasHydrated: false,
}

function saveCurrentDraft(state: WizardState): Record<string, WizardDraft> {
  const currentDrafts = state.productDrafts ?? {}
  // A alteração de uma peça da sacola não vira rascunho do produto (UI-14).
  if (!state.productId || state.step <= 0 || state.edicao) return currentDrafts

  const {
    productDrafts: _productDrafts,
    hasHydrated: _hasHydrated,
    edicao: _edicao,
    ...draft
  } = state
  void _productDrafts
  void _hasHydrated
  void _edicao
  return {
    ...currentDrafts,
    [state.productId]: draft,
  }
}

export const useWizardStore = create<WizardState & WizardActions>()(
  persist(
    (set) => ({
      ...initialState,

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),

      setStep: (step) => set({ step }),
      nextStep: () => set((s) => ({ step: Math.min(s.step + 1, LAST_STEP) })),
      prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),

      startGeneric: () =>
        set((s) => {
          const productDrafts = saveCurrentDraft(s)
          return {
            ...initialState,
            productDrafts,
            hasHydrated: s.hasHydrated,
            idempotencyKey: generateIdempotencyKey(),
          }
        }),

      startCategory: (slug) =>
        set((s) => {
          const productDrafts = saveCurrentDraft(s)
          return {
            ...initialState,
            productDrafts,
            hasHydrated: s.hasHydrated,
            idempotencyKey: generateIdempotencyKey(),
            categorySlug: slug,
            step: 1,
          }
        }),

      startProduct: (categorySlug, productId) =>
        set((s) => {
          const productDrafts = saveCurrentDraft(s)
          const draft = productDrafts[productId]

          if (draft && draft.step >= 2) {
            return {
              ...draft,
              step: Math.min(draft.step, LAST_STEP),
              productDrafts,
              edicao: null,
              hasHydrated: s.hasHydrated,
            }
          }

          return {
            ...initialState,
            productDrafts,
            hasHydrated: s.hasHydrated,
            idempotencyKey: generateIdempotencyKey(),
            categorySlug,
            productId,
            step: 2,
          }
        }),

      setCategorySlug: (slug) =>
        set({ categorySlug: slug, productId: null, modelId: null }),

      setProductId: (id) => set({ productId: id, modelId: null }),

      setModelId: (id) => set({ modelId: id }),

      setRespostas: (respostas) => set({ respostas }),

      reset: () =>
        set((s) => ({
          ...initialState,
          hasHydrated: s.hasHydrated,
          idempotencyKey: generateIdempotencyKey(),
        })),
    }),
    {
      name: "essencia-arte-wizard",
      // v3 (COE-13): a entrega saiu do wizard e o Resumo passou a ser o passo 3.
      // v4 (bloco F): as respostas da personalização substituem os campos fixos.
      // Rascunhos antigos são descartados (só valem na aba aberta). As peças já
      // na SACOLA não: são convertidas na memória (src/lib/montagem/legado.ts).
      version: 4,
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ hasHydrated: _hasHydrated, ...state }) => {
        void _hasHydrated
        return state
      },
      migrate: (_persisted, version) => {
        if (version < 4) {
          return {
            ...initialState,
            idempotencyKey: generateIdempotencyKey(),
          } as WizardState & WizardActions
        }
        return _persisted as WizardState & WizardActions
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.step = Math.min(state.step ?? 0, LAST_STEP)
          const cleanDrafts: Record<string, WizardDraft> = {}
          for (const [id, draft] of Object.entries(state.productDrafts ?? {})) {
            cleanDrafts[id] = { ...draft, step: Math.min(draft.step, LAST_STEP) }
          }
          state.productDrafts = cleanDrafts
          state.setHasHydrated(true)
        }
      },
    }
  )
)
