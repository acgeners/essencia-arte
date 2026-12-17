"use client"

import { useEffect, useLayoutEffect, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { LAST_STEP, useWizardStore } from "@/stores/wizard-store"
import { useCartStore } from "@/stores/cart-store"
import { CatalogProvider } from "@/components/public/wizard/catalog-context"
import { avaliarPeca } from "@/lib/montagem/peca"
import { ehPecaLegada, respostasDoLegado } from "@/lib/montagem/legado"
import { formatoConhecido } from "@/lib/montagem/motor"
import { Stepper } from "@/components/ui/stepper"
import { OrderSummaryPanel } from "@/components/public/wizard/order-summary-panel"
import { StepProduct } from "@/components/public/wizard/step-product"
import { StepModel } from "@/components/public/wizard/step-model"
import { StepCustomization } from "@/components/public/wizard/step-customization"
import { StepReview } from "@/components/public/wizard/step-review"
import { calculatePrice } from "@/lib/pricing/calculate"
import { productionDays, productionLabel } from "@/lib/pricing/deadlines"
import type { FullCatalog } from "@/server/queries/catalog"
import { ArrowLeft, ShoppingBag, ArrowRight, Zap } from "lucide-react"
import { cn } from "@/lib/utils"

// A entrega não é mais um passo daqui: é escolhida uma vez para a compra
// inteira, na sacola (COE-13).
const STEPS = [
  { label: "Produto" },
  { label: "Modelo" },
  { label: "Personalização" },
  { label: "Resumo" },
]

const STEP_COMPONENTS = [
  StepProduct,
  StepModel,
  StepCustomization,
  StepReview,
]

/**
 * O que ainda falta na peça (bloco F): os problemas do motor, pela configuração do
 * produto. A peça só segue com os obrigatórios aplicáveis preenchidos e nada
 * esgotado (mesmas regras do servidor, que ainda confere o estoque no banco).
 */
function pendencias(state: ReturnType<typeof useWizardStore.getState>, catalog: FullCatalog): string[] {
  const a = avaliarPeca(state, catalog, { conferirEstoque: true })
  return a.ok ? a.problemas.map((p) => p.mensagem) : [a.mensagem]
}

function canProceed(state: ReturnType<typeof useWizardStore.getState>, step: number, catalog: FullCatalog): boolean {
  switch (step) {
    case 0: return !!state.categorySlug
    case 1: return !!state.productId
    case 2:
    case 3: return pendencias(state, catalog).length === 0
    default: return false
  }
}

export function WizardShell({ catalog }: { catalog: FullCatalog }) {
  const searchParams = useSearchParams()
  const state = useWizardStore()
  const cartStore = useCartStore()
  const {
    step,
    nextStep,
    prevStep,
    startGeneric,
    startCategory,
    startProduct,
    setStep,
    reset,
  } = state
  const requestedProductId = searchParams.get("product")
  const requestedCategorySlug = searchParams.get("category")
  const isCartReviewEntry = searchParams.get("fromCart") === "1"
  const isGenericEntry = !requestedProductId && !requestedCategorySlug
  const requestedProduct = requestedProductId
    ? catalog.products.find((item) => item.id === requestedProductId)
    : null
  const requestedCategory = requestedCategorySlug
    ? catalog.categories.find((item) => item.slug === requestedCategorySlug)
    : null

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" })
  }, [requestedProductId, requestedCategorySlug])

  // Põe o wizard no ponto que o link pediu (?product, ?category, ?fromCart ou
  // nenhum). Lê o estado na hora, para não depender dele: aplicar a entrada a
  // cada mudança de estado desfazia as escolhas do cliente (clicar numa
  // categoria voltava ao início).
  function applyEntry() {
    const current = useWizardStore.getState()

    if (isCartReviewEntry) {
      if (current.productId && current.step !== LAST_STEP) setStep(LAST_STEP)
      return
    }

    if (requestedProduct) {
      if (current.productId === requestedProduct.id && current.step >= 2) return
      startProduct(requestedProduct.categorySlug, requestedProduct.id)
      return
    }

    if (requestedCategory) {
      const isCurrentCategoryOnly =
        current.categorySlug === requestedCategory.slug &&
        !current.productId &&
        current.step === 1
      if (isCurrentCategoryOnly) return

      startCategory(requestedCategory.slug)
      return
    }

    if (isGenericEntry) {
      const isAlreadyGenericStart =
        current.step === 0 &&
        current.categorySlug === null &&
        current.productId === null
      if (!isAlreadyGenericStart) {
        startGeneric()
      }
    }
  }

  // Aplica a entrada uma vez por endereço: depois de carregar o rascunho salvo
  // e a cada troca de link. Entre uma e outra, quem manda é o cliente.
  const entryKey = searchParams.toString()
  const appliedEntryRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!state.hasHydrated || appliedEntryRef.current === entryKey) return
    appliedEntryRef.current = entryKey
    applyEntry()
  })

  // Peça de antes do bloco F trazida da sacola para revisão (campos fixos, sem
  // respostas): converte pela configuração atual, na memória (legado.ts). Sem
  // conversão possível, começa sem respostas (o cliente monta de novo).
  useEffect(() => {
    const s = useWizardStore.getState()
    if (!s.hasHydrated || (s.respostas && typeof s.respostas === "object")) return
    const produto = catalog.products.find((p) => p.id === s.productId)
    let respostas = {}
    if (produto && formatoConhecido(produto.personalizacao) && ehPecaLegada(s)) {
      const conv = respostasDoLegado(s, produto.personalizacao)
      if (conv.ok) respostas = conv.respostas
    }
    useWizardStore.setState({ respostas, colors: undefined, glitter: undefined, personalization: undefined, extras: undefined, packaging: undefined } as never)
  }, [state.hasHydrated, state.respostas, state.productId, catalog])

  const pricing = calculatePrice(state, catalog)
  const production = productionDays(state, catalog)
  const summaryProductionLabel = productionLabel(production)
  const StepComponent = STEP_COMPONENTS[step]
  const isLastStep = step === STEPS.length - 1
  const isFirstStep = step === 0
  const ok = canProceed(state, step, catalog)
  const faltando = step >= 2 && state.productId ? pendencias(state, catalog) : []
  const isPreparingEntry = !state.hasHydrated

  function addCurrentToCart() {
    const product = catalog.products.find((p) => p.id === state.productId)
    const category = catalog.categories.find((c) => c.slug === state.categorySlug)
    const displayName = product
      ? category ? `${category.name} – ${product.name}` : product.name
      : "Produto personalizado"

    cartStore.addItem({
      wizardState: { ...state },
      displayName,
      categoryName: category?.name ?? "",
      imageSrc: product?.images?.[0] ?? null,
      totalPrice: pricing.total,
      productionDays: production,
    })
    reset()
    // Recomeça do ponto do link (mesmo produto ou categoria), como antes.
    applyEntry()
  }

  function handleAddToCart() {
    addCurrentToCart()
    cartStore.openCart()
  }

  function handleBuyNow() {
    addCurrentToCart()
    cartStore.openCartAt("checkout")
  }

  function handleNext() {
    if (isLastStep) {
      handleAddToCart()
    } else {
      nextStep()
      if (window.matchMedia("(max-width: 767px)").matches) {
        window.scrollTo({ top: 0, left: 0, behavior: "smooth" })
      }
    }
  }

  return (
    <CatalogProvider catalog={catalog}>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {isPreparingEntry ? (
          <div className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-soft">
            <div className="h-8 w-56 animate-pulse rounded-[var(--radius-md)] bg-muted" />
            <div className="mt-4 h-40 animate-pulse rounded-[var(--radius-lg)] bg-muted" />
          </div>
        ) : (
          <>
        {/* Stepper */}
        <Stepper steps={STEPS} currentStep={step} className="mb-8" onStepClick={setStep} />

        {/* Layout: step + summary sidebar */}
        <div className="flex gap-6">

          {/* Step content */}
          <div className="min-w-0 flex-1">
            <div className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-soft">
              {StepComponent && <StepComponent />}
            </div>

            {/* Navigation */}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={prevStep}
                disabled={isFirstStep}
                className={cn(
                  "flex items-center gap-2 rounded-[var(--radius-lg)] px-4 py-2.5 text-sm font-medium transition-colors",
                  isFirstStep
                    ? "invisible hidden sm:flex"
                    : "border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </button>

              {isLastStep ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!ok}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-[var(--radius-xl)] border-2 px-6 py-3 text-base font-semibold transition-all",
                      ok
                        ? "border-primary bg-card text-primary hover:bg-primary/5 active:scale-[0.98]"
                        : "cursor-not-allowed border-border bg-muted text-muted-foreground"
                    )}
                  >
                    <ShoppingBag className="h-5 w-5" />
                    Adicionar à sacola
                  </button>
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    disabled={!ok}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-[var(--radius-xl)] px-8 py-3 text-base font-semibold transition-all",
                      ok
                        ? "bg-primary text-primary-foreground shadow-md hover:bg-primary/85 hover:shadow-lg active:scale-[0.98]"
                        : "cursor-not-allowed bg-muted text-muted-foreground"
                    )}
                  >
                    <Zap className="h-5 w-5" />
                    Comprar agora
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={!ok}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-[var(--radius-xl)] px-8 py-3 text-base font-semibold transition-all duration-200",
                    ok
                      ? "bg-primary text-primary-foreground shadow-md hover:bg-primary/85 hover:shadow-lg active:scale-[0.98]"
                      : "cursor-not-allowed bg-muted text-muted-foreground"
                  )}
                >
                  Continuar
                  <ArrowRight className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Bloco F: o que ainda falta, pela configuração do produto */}
            {faltando.length > 0 && (
              <ul className="mt-3 space-y-1 text-right text-xs text-muted-foreground" data-testid="pendencias-da-peca" aria-live="polite">
                {faltando.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}

            {/* Mobile: price summary below navigation */}
            {!isLastStep && (
              <div className="mt-6 lg:hidden">
                <OrderSummaryPanel pricing={pricing} productionLabel={summaryProductionLabel} />
              </div>
            )}
          </div>

          {/* Desktop: sticky sidebar */}
          {!isLastStep && (
            <div className="hidden w-80 shrink-0 lg:block">
              <div className="sticky top-24">
                <OrderSummaryPanel pricing={pricing} productionLabel={summaryProductionLabel} />
              </div>
            </div>
          )}

        </div>
          </>
        )}
      </div>
    </CatalogProvider>
  )
}
