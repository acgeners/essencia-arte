"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { LAST_STEP, useWizardStore } from "@/stores/wizard-store"
import { useCartStore, type CartItem } from "@/stores/cart-store"
import { comprasDoAparelho, emAberto, useComprasStore } from "@/stores/compras-store"
import { CatalogProvider } from "@/components/public/wizard/catalog-context"
import { TentativaProvider } from "@/components/public/wizard/tentativa-context"
import { avaliarPeca } from "@/lib/montagem/peca"
import { ehPecaLegada, respostasDoLegado } from "@/lib/montagem/legado"
import { formatoConhecido } from "@/lib/montagem/motor"
import { AVISO_EM_COMPRA, AVISO_LINHA_AUSENTE, pecaDaMontagem, situacaoDaEdicao } from "@/lib/montagem/edicao"
import { Stepper } from "@/components/ui/stepper"
import { OrderSummaryPanel } from "@/components/public/wizard/order-summary-panel"
import { StepProduct } from "@/components/public/wizard/step-product"
import { StepModel } from "@/components/public/wizard/step-model"
import { StepCustomization } from "@/components/public/wizard/step-customization"
import { StepReview } from "@/components/public/wizard/step-review"
import { calculatePrice } from "@/lib/pricing/calculate"
import { productionDays, productionLabel } from "@/lib/pricing/deadlines"
import { formatBRL } from "@/lib/format"
import type { FullCatalog } from "@/server/queries/catalog"
import { ArrowLeft, ShoppingBag, ArrowRight, Zap, Check, Plus } from "lucide-react"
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

type Estado = ReturnType<typeof useWizardStore.getState>

/** Uma escolha que falta: o campo (para levar o cliente até ele) e a mensagem. */
interface Pendencia {
  campo: string | null
  mensagem: string
}

const FALTA_CATEGORIA = "Escolha uma categoria para continuar."
const FALTA_MODELO = "Escolha um modelo para continuar."
const FOCAVEL = "input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])"

/**
 * O que impede sair do passo (vazio = pode seguir). Nos passos da peça, são os
 * problemas do motor, pela configuração do produto (bloco F): os obrigatórios
 * aplicáveis preenchidos e nada esgotado, as mesmas regras do servidor, que ainda
 * confere o estoque no banco. O botão e a tela usam esta mesma função.
 */
function pendenciasDoPasso(state: Estado, step: number, catalog: FullCatalog): Pendencia[] {
  switch (step) {
    case 0: return state.categorySlug ? [] : [{ campo: "categoria", mensagem: FALTA_CATEGORIA }]
    case 1: return state.productId ? [] : [{ campo: "modelo", mensagem: FALTA_MODELO }]
    case 2:
    case 3: {
      const a = avaliarPeca(state, catalog, { conferirEstoque: true })
      return a.ok ? a.problemas.map((p) => ({ campo: p.campo, mensagem: p.mensagem })) : [{ campo: null, mensagem: a.mensagem }]
    }
    default: return [{ campo: null, mensagem: "Etapa desconhecida." }]
  }
}

const semMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

export function WizardShell({ catalog }: { catalog: FullCatalog }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const state = useWizardStore()
  const cartStore = useCartStore()
  const compras = useComprasStore((s) => s.compras)
  const {
    step,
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
  // categoria voltava ao início). Começar outra peça por um link encerra a
  // alteração de uma peça da sacola (os start* limpam a edição).
  function applyEntry() {
    const current = useWizardStore.getState()

    if (isCartReviewEntry) {
      if (current.productId && current.step !== LAST_STEP) setStep(LAST_STEP)
      return
    }

    if (requestedProduct) {
      if (current.productId === requestedProduct.id && current.step >= 2 && !current.edicao) return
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
        current.productId === null &&
        !current.edicao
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

  /*
   * Avançar com escolhas faltando (UI-16): o botão fica habilitado e, no clique,
   * leva o cliente ao primeiro campo pendente, com a mensagem ao lado dele. O
   * avanço só acontece sem pendências (pendenciasDoPasso); o servidor ainda
   * confere a peça ao fechar o pedido. A tentativa vale para o passo em que foi
   * feita: ao mudar de passo, some sozinha.
   */
  const [tentativa, setTentativa] = useState<{ passo: number } | null>(null)
  const tentou = tentativa?.passo === step
  const conteudoRef = useRef<HTMLDivElement>(null)
  const avisoDaEdicaoRef = useRef<HTMLDivElement>(null)
  const mudancaPeloCliente = useRef(false)
  const focarPendenciaAoMudar = useRef(false)
  const passoAnterior = useRef(step)

  function focarPrimeiraPendencia() {
    const atual = useWizardStore.getState()
    const campo = pendenciasDoPasso(atual, atual.step, catalog).find((p) => p.campo)?.campo
    requestAnimationFrame(() => {
      const doCampo = campo ? document.querySelector<HTMLElement>(`[data-campo="${CSS.escape(campo)}"]`) : null
      const alvo = doCampo ?? document.querySelector<HTMLElement>('[data-testid="pendencias-da-peca"]')
      if (!alvo) return
      const destino = (doCampo?.querySelector<HTMLElement>(FOCAVEL) ?? null) || alvo
      if (destino === alvo && !alvo.hasAttribute("tabindex")) alvo.tabIndex = -1
      destino.focus({ preventScroll: true })
      alvo.scrollIntoView({ block: "center", behavior: semMovimento() ? "auto" : "smooth" })
    })
  }

  /** Troca de passo pelo cliente: em qualquer tamanho de tela, volta ao topo e leva o foco ao título (UI-16). */
  function irPara(passo: number) {
    mudancaPeloCliente.current = true
    setStep(Math.min(Math.max(passo, 0), LAST_STEP))
  }

  useEffect(() => {
    if (passoAnterior.current === step) return
    passoAnterior.current = step
    if (!mudancaPeloCliente.current) return
    mudancaPeloCliente.current = false
    if (focarPendenciaAoMudar.current) {
      focarPendenciaAoMudar.current = false
      focarPrimeiraPendencia()
      return
    }
    window.scrollTo({ top: 0, left: 0, behavior: semMovimento() ? "auto" : "smooth" })
    const titulo = conteudoRef.current?.querySelector<HTMLElement>("h2")
    if (titulo) {
      titulo.tabIndex = -1
      titulo.classList.add("outline-none")
      titulo.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  /** Faz `acao` se o passo atual não tem pendências; senão, mostra o que falta e leva o cliente até lá. */
  function tentarAvancar(acao: () => void) {
    const atual = useWizardStore.getState()
    const lista = pendenciasDoPasso(atual, atual.step, catalog)
    if (lista.length === 0) {
      setTentativa(null)
      acao()
      return
    }
    // No resumo, o que falta está na personalização (ex.: uma escolha esgotou): volta para lá.
    if (atual.step === LAST_STEP && lista.some((p) => p.campo)) {
      setTentativa({ passo: 2 })
      focarPendenciaAoMudar.current = true
      irPara(2)
      return
    }
    setTentativa({ passo: atual.step })
    focarPrimeiraPendencia()
  }

  // Alteração de uma peça da sacola (UI-14).
  const sacolaCarregada = useCartStore.persist?.hasHydrated?.() ?? true
  const situacao = situacaoDaEdicao({
    edicao: state.edicao,
    linhasDaSacola: cartStore.items.map((i) => i.id),
    linhasEmCompraAberta: compras.filter(emAberto).flatMap((c) => c.linhas),
    sacolaCarregada,
  })
  const emEdicao = situacao !== "nenhuma"

  /** A peça como vai para a sacola, com o preço e o prazo do catálogo de agora. */
  function montarItem(): Omit<CartItem, "id"> {
    const atual = useWizardStore.getState()
    const product = catalog.products.find((p) => p.id === atual.productId)
    const category = catalog.categories.find((c) => c.slug === atual.categorySlug)
    const displayName = product
      ? category ? `${category.name} – ${product.name}` : product.name
      : "Produto personalizado"
    return {
      wizardState: pecaDaMontagem(atual) as CartItem["wizardState"],
      displayName,
      categoryName: category?.name ?? "",
      imageSrc: product?.images?.[0] ?? null,
      totalPrice: calculatePrice(atual, catalog).total,
      productionDays: productionDays(atual, catalog),
    }
  }

  function adicionar(destino: "sacola" | "pagamento") {
    tentarAvancar(() => {
      cartStore.addItem(montarItem())
      reset()
      // Recomeça do ponto do link (mesmo produto ou categoria), como antes.
      applyEntry()
      if (destino === "pagamento") cartStore.openCartAt("checkout")
      else cartStore.openCart()
    })
  }

  /** Sai da alteração: a montagem recomeça do início, e a sacola abre com a peça (original ou nova). */
  function encerrarEdicao() {
    reset()
    router.replace("/pedido/novo")
    cartStore.openCart()
  }

  function mostrarAvisoDaEdicao() {
    requestAnimationFrame(() => avisoDaEdicaoRef.current?.focus())
  }

  function salvarEdicao() {
    tentarAvancar(() => {
      const edicao = useWizardStore.getState().edicao
      if (!edicao) return
      // Lê o que está gravado, e não só a memória: outra aba pode ter acabado de registrar
      // a compra desta peça (a compra é gravada antes do envio), sem o aviso ter chegado.
      const emCompra = comprasDoAparelho().some((c) => emAberto(c) && c.linhas.includes(edicao.linha))
      if (emCompra) return mostrarAvisoDaEdicao()
      if (!useCartStore.getState().substituirItem(edicao.linha, montarItem())) {
        // A linha saiu da sacola (outra aba, ou virou pedido): a tela passa a oferecer
        // "adicionar como nova" ou "descartar", sem acrescentar nada sozinha.
        void useCartStore.persist.rehydrate()
        return mostrarAvisoDaEdicao()
      }
      encerrarEdicao()
    })
  }

  function adicionarComoNova() {
    tentarAvancar(() => {
      cartStore.addItem(montarItem())
      encerrarEdicao()
    })
  }

  const pricing = calculatePrice(state, catalog)
  const production = productionDays(state, catalog)
  const summaryProductionLabel = productionLabel(production)
  const StepComponent = STEP_COMPONENTS[step]
  const isLastStep = step === STEPS.length - 1
  const isFirstStep = step === 0
  // Nos passos da peça, o que falta aparece sempre (abaixo do botão); na escolha
  // da categoria e do modelo, só depois de uma tentativa.
  const pendencias = pendenciasDoPasso(state, step, catalog)
  const faltando = (step >= 2 && state.productId) || tentou ? pendencias.map((p) => p.mensagem) : []
  const isPreparingEntry = !state.hasHydrated

  const botaoPrincipal = "flex items-center justify-center gap-2 rounded-[var(--radius-xl)] bg-primary px-8 py-3 text-base font-semibold text-primary-foreground shadow-md transition-all duration-200 hover:bg-primary-hover hover:shadow-lg active:scale-[0.98]"
  const botaoSecundario = "flex items-center justify-center gap-2 rounded-[var(--radius-xl)] border-2 border-primary bg-card px-6 py-3 text-base font-semibold text-primary transition-all hover:bg-primary/5 active:scale-[0.98]"

  return (
    <CatalogProvider catalog={catalog}>
      <TentativaProvider value={tentou}>
      {/* Pelo menos a altura da tela: a preparação da entrada (um cartão curto) trazia o
          rodapé para a tela, e a montagem o empurrava de novo ao aparecer (CLS de 0,35 na
          produção; avaliação final da etapa 5). */}
      <div className="mx-auto min-h-dvh max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {isPreparingEntry ? (
          <div className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-soft">
            <div className="h-8 w-56 animate-pulse rounded-[var(--radius-md)] bg-muted" />
            <div className="mt-4 h-40 animate-pulse rounded-[var(--radius-lg)] bg-muted" />
          </div>
        ) : (
          <>
        {/* Alteração de uma peça da sacola (UI-14) */}
        {emEdicao && (
          <div
            ref={avisoDaEdicaoRef}
            tabIndex={-1}
            role="status"
            data-testid="edicao-da-sacola"
            data-situacao={situacao}
            className={cn(
              "mb-6 flex flex-col gap-3 rounded-[var(--radius-lg)] border px-4 py-3 text-sm outline-none sm:flex-row sm:items-center sm:justify-between",
              situacao === "ativa" ? "border-primary/30 bg-primary/5" : "border-warning bg-warning/10"
            )}
          >
            <p className="text-foreground">
              {situacao === "ativa"
                ? "Você está alterando uma peça da sacola. Ao salvar, a versão nova substitui a original, no mesmo lugar."
                : situacao === "em_compra"
                ? AVISO_EM_COMPRA
                : AVISO_LINHA_AUSENTE}
            </p>
            <button
              type="button"
              onClick={encerrarEdicao}
              className="shrink-0 rounded-[var(--radius-md)] border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              {situacao === "linha_ausente" ? "Descartar alterações" : "Cancelar edição"}
            </button>
          </div>
        )}

        {/* Stepper */}
        <Stepper steps={STEPS} currentStep={step} className="mb-8" onStepClick={irPara} />

        {/* Layout: step + summary sidebar */}
        <div className="flex gap-6">

          {/* Step content */}
          <div className="min-w-0 flex-1">
            <div ref={conteudoRef} className="rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-soft">
              {StepComponent && <StepComponent />}
            </div>

            {/* Navegação. No celular, antes do resumo, fica presa ao pé da tela com o valor da peça (UI-16). */}
            <div
              data-testid="navegacao-montagem"
              className={cn(
                "mt-6",
                !isLastStep &&
                  "sticky bottom-0 z-30 -mx-4 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
              )}
            >
              {!isLastStep && (
                <div className="mb-2 flex items-baseline justify-between gap-3 lg:hidden">
                  <span className={cn("min-w-0 truncate text-xs", tentou && faltando.length ? "font-medium text-destructive" : "text-muted-foreground")} aria-hidden>
                    {faltando.length ? `${faltando[0]}${faltando.length > 1 ? ` (+${faltando.length - 1})` : ""}` : "Valor da peça"}
                  </span>
                  <span className="shrink-0 text-base font-semibold text-foreground" data-testid="total-da-barra">
                    <span className="sr-only">Valor da peça: </span>
                    {formatBRL(pricing.total)}
                  </span>
                </div>
              )}
              <div className={cn("flex gap-3", isLastStep ? "flex-col sm:flex-row sm:items-center sm:justify-between" : "items-center justify-between")}>
                <button
                  type="button"
                  onClick={() => irPara(step - 1)}
                  disabled={isFirstStep}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-[var(--radius-lg)] px-4 py-2.5 text-sm font-medium transition-colors",
                    isFirstStep
                      ? "invisible hidden sm:flex"
                      : "border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Voltar
                </button>

                {!isLastStep ? (
                  <button type="button" onClick={() => tentarAvancar(() => irPara(step + 1))} className={cn(botaoPrincipal, "flex-1 sm:flex-none")}>
                    Continuar
                    <ArrowRight className="h-5 w-5" />
                  </button>
                ) : situacao === "nenhuma" ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button type="button" onClick={() => adicionar("sacola")} className={botaoSecundario}>
                      <ShoppingBag className="h-5 w-5" />
                      Adicionar à sacola
                    </button>
                    <button type="button" onClick={() => adicionar("pagamento")} className={botaoPrincipal}>
                      <Zap className="h-5 w-5" />
                      Comprar agora
                    </button>
                  </div>
                ) : situacao === "linha_ausente" ? (
                  <button type="button" onClick={adicionarComoNova} className={botaoPrincipal}>
                    <Plus className="h-5 w-5" />
                    Adicionar como peça nova
                  </button>
                ) : (
                  <button type="button" onClick={salvarEdicao} className={botaoPrincipal}>
                    <Check className="h-5 w-5" />
                    Salvar alterações
                  </button>
                )}
              </div>
            </div>

            {/* O que ainda falta (bloco F), pela configuração do produto */}
            {faltando.length > 0 && (
              <ul className="mt-3 space-y-1 text-right text-xs text-muted-foreground outline-none" data-testid="pendencias-da-peca" aria-live="polite">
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
              <div className="sticky top-[calc(var(--altura-cabecalho,6rem)+1rem)]">
                <OrderSummaryPanel pricing={pricing} productionLabel={summaryProductionLabel} />
              </div>
            </div>
          )}

        </div>
          </>
        )}
      </div>
      </TentativaProvider>
    </CatalogProvider>
  )
}
