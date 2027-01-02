"use client"

import { useState, useEffect, useRef } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Dialog } from "@base-ui/react/dialog"
import {
  X,
  ShoppingBag,
  Trash2,
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  User,
  Phone,
  Mail,
  FileText,
  QrCode,
  Banknote,
  Truck,
  Calendar,
  AlertTriangle,
  Clock,
  RefreshCw,
  Undo2,
} from "lucide-react"
import { sincronizarAbas, useCartStore, type CartItem, type CartView } from "@/stores/cart-store"
import {
  aguardandoPagamento,
  atualizarPedido,
  carregarCompras,
  comprasDoAparelho,
  emAberto,
  marcarCriado,
  marcarIncerto,
  registrarEnvio,
  resolverRecusa,
  semPedido,
  sincronizarCompras,
  useComprasStore,
  type Compra,
  type EnvioCompra,
  type PedidoGuardado,
} from "@/stores/compras-store"
import { LAST_STEP, useWizardStore } from "@/stores/wizard-store"
import type { Respostas } from "@/lib/montagem/motor"
import {
  consultarCompra,
  finalizarCompra,
  getCartProductImages,
  getCheckoutCustomerData,
  simularCompra,
} from "@/app/(public)/pedido/confirmacao/actions"
import QRCode from "react-qr-code"
import { DeliveryForm, entregaDeExemplo } from "@/components/public/checkout/delivery-form"
import { deliveryProblem, shippingFee, type Delivery, type ShippingOption } from "@/lib/delivery"
import { calculateOrderTotals } from "@/lib/pricing/calculate"
import { estimateDelivery } from "@/lib/pricing/deadlines"
import { centavos, exibidos, valoresEmCentavos } from "@/lib/checkout/valores"
import type {
  DadosCliente,
  PedidoDaCompra,
  PrecoDaLinha,
  ResultadoCompra,
  ResultadoConsulta,
  ResultadoSimulacao,
  ValoresCentavos,
} from "@/lib/checkout/tipos"
import { ORDER_STATUS } from "@/lib/constants"
import { formatBRL, formatDateTime } from "@/lib/format"
import { PRAZO_PAGAMENTO_HORAS } from "@/lib/pedidos/prazo"
import { cn } from "@/lib/utils"
import { storeWhatsAppUrl } from "@/lib/whatsapp"
import { CLIENTE_DE_EXEMPLO, COMPRA_EM_DEMONSTRACAO, ENDERECO_DE_EXEMPLO, emDemonstracao } from "@/lib/demonstracao"
import { PagamentoSimulado } from "@/components/public/checkout/pagamento-simulado"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { AVISO_EM_COMPRA, AVISO_JA_EM_PEDIDO } from "@/lib/montagem/edicao"

type View = CartView
type Pix = PedidoDaCompra["pix"]

const reais = (c: number) => formatBRL(c / 100)

/** O pedido sem o PIX: o PIX nunca é guardado no aparelho (vem sempre do servidor). */
function semPix(p: PedidoDaCompra): PedidoGuardado {
  const { pix, ...pedido } = p
  void pix
  return pedido
}

const SEM_RESPOSTA =
  "Não recebemos a resposta do servidor. O pedido pode ter sido registrado: tente de novo, sem medo. Se ele já existir, mostramos o mesmo pedido."

/** As condições dependem das peças e da entrega: mudou uma delas, os valores do servidor deixam de valer. */
function chaveDosValores(linhas: string[], d: Delivery): string {
  return JSON.stringify([linhas, d.shippingOptionId, d.cep, d.address?.state ?? null])
}

/** Mensagem de WhatsApp para a loja: as peças da compra e os valores do servidor, sem dados pessoais. */
function mensagemWhatsApp(c: Compra): string {
  const p = c.pedido
  if (!p) return "Olá! Fiz um pedido no site."
  const preco = new Map(p.linhas.map((l) => [l.linha, l.precoCentavos]))
  const linhas = c.resumo.itens
    .map((i, n) => `${n + 1}. ${i.nome}${preco.has(i.linha) ? ` — ${reais(preco.get(i.linha)!)}` : ""}`)
    .join("\n")
  // O total é do pedido inteiro: se ele tem peças de outra compra, a lista diz.
  const outras = p.pecas - c.resumo.itens.length
  const mais = outras > 0 ? `\n(e mais ${outras} ${outras === 1 ? "peça" : "peças"} no mesmo pedido)` : ""
  return (
    `Olá! Fiz o pedido ${p.codigo} no site:\n\n${linhas}${mais}\n\n` +
    (c.resumo.entrega ? `📦 ${c.resumo.entrega}\n` : "") +
    `💰 Total: ${reais(p.valores.total)}` +
    (p.valores.frete > 0 ? ` (frete ${reais(p.valores.frete)})` : "") +
    `\n💳 Entrada: ${reais(p.valores.entrada)}\n\nSegue o comprovante.`
  )
}

export function CartDrawer({ shippingOptions }: { shippingOptions: ShippingOption[] }) {
  const router = useRouter()
  const {
    items,
    delivery,
    setDelivery,
    isOpen,
    view,
    setView,
    closeCart,
    removeItem,
    removerLinhas,
    compraAtiva,
    abrirCompra,
  } = useCartStore()
  const compras = useComprasStore((s) => s.compras)
  const persistente = useComprasStore((s) => s.persistente)
  const [customerData, setCustomerData] = useState<DadosCliente>({ name: "", phone: "", email: "", notes: "" })
  /** Modo demonstração (portfólio): a compra é simulada no servidor e nada é gravado. */
  const demonstracao = emDemonstracao()
  /** O "pedido" da simulação: só nesta tela, nunca no registro de compras do aparelho. */
  const [pedidoSimulado, setPedidoSimulado] = useState<PedidoDaCompra | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isLoadingCustomerData, setIsLoadingCustomerData] = useState(false)
  const [hasLoadedCustomerData, setHasLoadedCustomerData] = useState(false)
  const [productImages, setProductImages] = useState<Record<string, string | null>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  // D2 (bloco F): a peça que o servidor recusou, para o cliente revisar. Nada é ajustado em silêncio.
  const [revisar, setRevisar] = useState<{ linha: string; mensagem: string } | null>(null)
  const linhaARevisar = revisar && items.some((i) => i.id === revisar.linha) ? revisar : null
  /** Compra que ESTA aba está enviando (o botão fica travado e o clique duplo não envia de novo). */
  const [enviandoId, setEnviandoId] = useState<string | null>(null)
  const enviandoRef = useRef<string | null>(null)
  /** Valores do servidor depois de "os valores mudaram", para o cliente confirmar. */
  const [novosValores, setNovosValores] = useState<{ chave: string; valores: ValoresCentavos; itens: PrecoDaLinha[] } | null>(null)
  /** PIX por compra: só o que o servidor acabou de devolver (nunca guardado no aparelho). */
  const [pix, setPix] = useState<Record<string, Pix>>({})
  const [consulta, setConsulta] = useState<Record<string, "carregando" | "erro" | undefined>>({})
  const [copied, setCopied] = useState(false)
  /** Compra sem confirmação que a consulta não encontrou (passado o prazo): avisa, em vez de sumir calada. */
  const [descartada, setDescartada] = useState<string | null>(null)
  /** Aviso da sacola que não é de compra (ex.: peça que não pode ser alterada agora). */
  const [avisoDaSacola, setAvisoDaSacola] = useState<string | null>(null)
  /** A última peça removida, para "Desfazer" (dentro da gaveta: fora dela, a página fica inerte). */
  const [removida, setRemovida] = useState<{ item: CartItem; indice: number } | null>(null)
  const resolvendo = useRef(false)
  const conteudoRef = useRef<HTMLDivElement>(null)
  const tituloRef = useRef<HTMLHeadingElement>(null)

  // Compras deste aparelho: carrega, acompanha as outras abas e resolve as pendentes.
  useEffect(() => {
    carregarCompras()
    const pararSacola = sincronizarAbas()
    const pararCompras = sincronizarCompras()
    void resolverPendentes()
    return () => {
      pararSacola()
      pararCompras()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (isOpen) void resolverPendentes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  // Ao fechar, volta para a lista (a compra continua guardada: o aviso no topo leva de volta).
  useEffect(() => {
    if (!isOpen) {
      const timer = setTimeout(() => {
        setView("items")
        setErrors({})
        setSubmitError(null)
        setAvisoDaSacola(null)
        setRemovida(null)
      }, 300)
      return () => clearTimeout(timer)
    }
  }, [isOpen, setView])

  // UI-13: cada tela da gaveta (sacola, finalizar, pagamento) começa no topo, e o
  // foco vai para o título dela (quem usa leitor de tela ouve a tela nova). A
  // abertura fica com a janela (Base UI), que leva o foco para dentro sozinha.
  const telaAnterior = useRef<string | null>(null)
  useEffect(() => {
    const tela = isOpen ? `${view}:${compraAtiva ?? ""}` : null
    const mudou = telaAnterior.current !== null && tela !== null && telaAnterior.current !== tela
    telaAnterior.current = tela
    if (!tela) return
    conteudoRef.current?.scrollTo({ top: 0 })
    if (mudou) tituloRef.current?.focus({ preventScroll: true })
  }, [isOpen, view, compraAtiva])

  useEffect(() => {
    const missingImageProductIds = items
      .filter((item) => !item.imageSrc && item.wizardState.productId)
      .map((item) => item.wizardState.productId as string)
      .filter((productId) => !(productId in productImages))

    if (missingImageProductIds.length === 0) return

    let isCurrent = true
    getCartProductImages(missingImageProductIds).then((images) => {
      if (!isCurrent) return
      setProductImages((current) => ({ ...current, ...images }))
    })

    return () => {
      isCurrent = false
    }
  }, [items, productImages])

  /** Pergunta ao servidor pelo pedido de uma compra e atualiza o registro. */
  async function consultar(c: Compra): Promise<void> {
    setConsulta((m) => ({ ...m, [c.id]: "carregando" }))
    // Antes de perguntar: o prazo conta até a leitura no banco, que vem depois.
    const inicio = Date.now()
    let r: ResultadoConsulta
    try {
      r = await consultarCompra(c.linhas)
    } catch {
      r = { estado: "erro" }
    }
    if (r.estado === "encontrado") {
      const { pix: p, ...pedido } = r.pedido
      const outros = (r.outros ?? []).map(semPix)
      if (emAberto(c) || outros.length > 0) {
        marcarCriado(c, pedido, null, outros)
        removerLinhas([pedido, ...outros].flatMap((x) => x.linhas.map((l) => l.linha)))
      } else {
        atualizarPedido(c.id, pedido)
      }
      setPix((m) => ({ ...m, [c.id]: p }))
      setConsulta((m) => ({ ...m, [c.id]: undefined }))
    } else if (r.estado === "nao_encontrado") {
      if (semPedido(c, inicio) === "descartada") {
        const naSacola = c.linhas.some((l) => useCartStore.getState().items.some((i) => i.id === l))
        setDescartada(
          "Não encontramos pedido registrado para a compra que estava sem confirmação." +
            (naSacola ? " As peças continuam na sacola: se você confirmar de novo e o pedido existir, mostramos o mesmo pedido." : "")
        )
      }
      setConsulta((m) => ({ ...m, [c.id]: undefined }))
    } else {
      // A verificação falhou: o PIX obtido antes sai da tela (pode estar
      // desatualizado; item 39c-2b). Volta depois de uma verificação certa.
      setPix((m) => {
        const resto = { ...m }
        delete resto[c.id]
        return resto
      })
      setConsulta((m) => ({ ...m, [c.id]: "erro" }))
    }
  }

  /** Compras sem resposta e pedidos aguardando pagamento: consulta o servidor (com folga entre consultas). */
  async function resolverPendentes() {
    if (resolvendo.current) return
    resolvendo.current = true
    try {
      const agora = Date.now()
      for (const c of useComprasStore.getState().compras) {
        if (c.id === enviandoRef.current) continue
        // "enviando" recente pode estar em andamento em outra aba.
        if (c.estado === "enviando" && agora - c.ultimoEnvioEm < 60_000) continue
        if (!emAberto(c) && !(aguardandoPagamento(c) && agora - (c.consultadoEm ?? 0) > 120_000)) continue
        await consultar(c)
      }
    } finally {
      resolvendo.current = false
    }
  }

  async function loadCustomerData() {
    if (hasLoadedCustomerData) return
    setIsLoadingCustomerData(true)

    try {
      const savedData = await getCheckoutCustomerData()
      if (savedData) {
        setCustomerData((current) => ({
          ...current,
          name: current.name || savedData.name || "",
          phone: current.phone || savedData.phone || "",
          email: current.email || savedData.email || "",
        }))
      }
    } finally {
      setIsLoadingCustomerData(false)
      setHasLoadedCustomerData(true)
    }
  }

  // Compra sem resposta com alguma destas peças (ex.: depois de recarregar a página).
  const compraPendente = compras.find((c) => emAberto(c) && c.linhas.some((l) => items.some((i) => i.id === l)))

  function handleCheckout() {
    setView("checkout")
    if (demonstracao) {
      // Demonstração: sempre os dados de exemplo, sem buscar os dados salvos de ninguém;
      // uma entrega pelos Correios guardada antes (com outro CEP) vira a de exemplo.
      setCustomerData({ ...CLIENTE_DE_EXEMPLO })
      if (delivery.type === "correios" && delivery.cep !== ENDERECO_DE_EXEMPLO.cep) setDelivery(entregaDeExemplo(delivery, shippingOptions))
      return
    }
    // Retomando uma compra sem resposta: os mesmos dados, para ser a mesma compra.
    const anterior = compraPendente?.envio?.cliente
    if (anterior && !customerData.name && !customerData.phone) setCustomerData(anterior)
    void loadCustomerData()
  }

  // Uma compra = um pedido, com um frete só (COE-13). A sacola é uma estimativa;
  // o servidor recalcula e, se mudou, mostra os valores novos para confirmar.
  const itemsSubtotal = items.reduce((sum, i) => sum + i.totalPrice, 0)
  const fee = shippingFee(delivery, shippingOptions)
  const totals = calculateOrderTotals(itemsSubtotal, fee ?? 0)
  const chaveAtual = chaveDosValores(items.map((i) => i.id), delivery)
  const valoresDoServidor = novosValores?.chave === chaveAtual ? novosValores : null
  const valores: ValoresCentavos = valoresDoServidor?.valores ?? valoresEmCentavos(totals)
  const precoDe = (item: CartItem) =>
    valoresDoServidor?.itens.find((x) => x.linha === item.id)?.precoCentavos ?? centavos(item.totalPrice)
  const production = {
    min: Math.max(0, ...items.map((i) => i.productionDays?.min ?? 3)),
    max: Math.max(0, ...items.map((i) => i.productionDays?.max ?? 5)),
  }
  const shipName = shippingOptions.find((s) => s.id === delivery.shippingOptionId)?.name ?? ""

  function validate(): boolean {
    const newErrors: Record<string, string> = {}
    if (!customerData.name.trim()) newErrors.name = "Nome é obrigatório"
    if (!customerData.phone.trim()) newErrors.phone = "Telefone é obrigatório"
    else if (customerData.phone.replace(/\D/g, "").length < 10)
      newErrors.phone = "Telefone inválido"
    if (customerData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerData.email))
      newErrors.email = "E-mail inválido"
    const deliveryError = deliveryProblem(delivery, shippingOptions)
    if (deliveryError) newErrors.delivery = deliveryError
    setErrors(newErrors)
    // UI-17: o botão fica no fim de um formulário longo; o foco vai ao primeiro
    // campo com erro, na ordem da tela (entrega, nome, telefone, e-mail).
    const primeiro = (["delivery", "name", "phone", "email"] as const).find((k) => newErrors[k])
    if (primeiro) {
      const alvo = document.getElementById(primeiro === "delivery" ? "entrega-da-compra" : `cart-${primeiro}`)
      requestAnimationFrame(() => {
        alvo?.focus({ preventScroll: true })
        alvo?.scrollIntoView({ block: "center", behavior: "auto" })
      })
    }
    return Object.keys(newErrors).length === 0
  }

  async function handleSubmit() {
    if (enviandoRef.current || items.length === 0) return
    if (!validate()) return
    // A compra é gravada no aparelho ANTES do envio: se a página fechar no meio,
    // ela volta como "pode ter sido registrada", e não some.
    const envio: EnvioCompra = {
      itens: items.map((i) => ({ linha: i.id, peca: i.wizardState })),
      entrega: delivery,
      // Demonstração: nenhum dado pessoal sai do navegador, só os de exemplo.
      cliente: demonstracao ? { ...CLIENTE_DE_EXEMPLO } : customerData,
      // O preço de cada peça como a tela mostra (§17.6): o servidor confere peça a peça.
      exibido: { ...exibidos(valores), itens: items.map((i) => ({ linha: i.id, precoCentavos: precoDe(i) })) },
    }
    if (demonstracao) {
      await simular(envio)
      return
    }
    // Se a gravação falhar, a compra segue: o pedido e o PIX ficam no servidor e
    // repetir continua seguro. Só a volta à tela depois de recarregar se perde;
    // a store fica com persistente = false e a tela de pagamento pede para anotar o código.
    const { compra } = registrarEnvio(envio, {
      itens: items.map((i) => ({ linha: i.id, nome: i.displayName })),
      entrega: shipName,
    })
    setDescartada(null)
    await enviar(compra, envio)
  }

  /**
   * Modo demonstração: as mesmas validações e valores do servidor, sem gravar
   * pedido, sem PIX e sem registrar a compra no aparelho.
   */
  async function simular(envio: EnvioCompra) {
    if (enviandoRef.current) return
    enviandoRef.current = "demonstracao"
    setEnviandoId("demonstracao")
    setSubmitError(null)
    let r: ResultadoSimulacao
    try {
      r = await simularCompra(envio)
    } catch {
      r = { estado: "recusado", motivo: "temporario", mensagem: "Não foi possível simular a compra agora. Tente de novo em instantes." }
    } finally {
      enviandoRef.current = null
      setEnviandoId(null)
    }
    switch (r.estado) {
      case "simulado":
        setPedidoSimulado(r.pedido)
        // Como na compra real, as peças saem da sacola.
        removerLinhas(envio.itens.map((i) => i.linha))
        setNovosValores(null)
        setView("payment")
        break
      case "valores_mudaram":
        setNovosValores({
          chave: chaveDosValores(envio.itens.map((i) => i.linha), envio.entrega),
          valores: r.valores,
          itens: r.itens,
        })
        setSubmitError(r.mensagem)
        break
      case "recusado":
        setSubmitError(r.mensagem)
        if (r.linha) {
          setRevisar({ linha: r.linha, mensagem: r.mensagem })
          setView("items")
        }
        break
    }
  }

  async function enviar(compra: Compra, envio: EnvioCompra) {
    if (enviandoRef.current) return
    const id = compra.id
    enviandoRef.current = id
    setEnviandoId(id)
    setSubmitError(null)
    let r: ResultadoCompra
    try {
      r = await finalizarCompra(envio)
    } catch {
      r = { estado: "incerto", mensagem: SEM_RESPOSTA }
    } finally {
      enviandoRef.current = null
      setEnviandoId(null)
    }
    aplicar(compra, envio, r)
  }

  function aplicar(compra: Compra, envio: EnvioCompra, r: ResultadoCompra) {
    const id = compra.id
    switch (r.estado) {
      case "criado":
      case "ja_comprado": {
        const { pix: p, ...pedido } = r.pedido
        const outros = r.estado === "ja_comprado" ? (r.outros ?? []).map(semPix) : []
        marcarCriado(compra, pedido, r.estado === "ja_comprado" ? r.mensagem : null, outros)
        // Saem da sacola só as peças que estão em pedido: o que foi posto depois fica.
        removerLinhas([pedido, ...outros].flatMap((x) => x.linhas.map((l) => l.linha)))
        setPix((m) => ({ ...m, [id]: p }))
        setNovosValores(null)
        abrirCompra(id)
        break
      }
      case "incerto":
        marcarIncerto(compra, r.mensagem)
        abrirCompra(id)
        break
      case "valores_mudaram":
        resolverRecusa(compra, r.mensagem)
        setNovosValores({
          chave: chaveDosValores(envio.itens.map((i) => i.linha), envio.entrega),
          valores: r.valores,
          itens: r.itens,
        })
        setSubmitError(r.mensagem)
        setView("checkout")
        break
      case "recusado":
        resolverRecusa(compra, r.mensagem)
        setSubmitError(r.mensagem)
        if (r.linha) {
          setRevisar({ linha: r.linha, mensagem: r.mensagem })
          setView("items")
        } else if (useCartStore.getState().view === "payment") setView("checkout")
        break
    }
  }

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  function handleCustomize() {
    closeCart()
    router.push("/pedido/novo")
  }

  function handleContinueShopping() {
    closeCart()
    router.push("/")
  }

  /**
   * Alterar uma peça (UI-14): a montagem recebe a peça e a linha que ela vai
   * substituir ao salvar. Peça numa compra enviada e ainda sem resposta não se
   * altera: a versão nova ficaria fora da compra que talvez vire pedido.
   */
  function handleReviewItem(item: CartItem) {
    if (comprasDoAparelho().some((c) => emAberto(c) && c.linhas.includes(item.id))) {
      setAvisoDaSacola(AVISO_EM_COMPRA)
      return
    }
    const current = useWizardStore.getState()
    useWizardStore.setState({
      ...item.wizardState,
      // Peça de antes do bloco F não tem respostas: a montagem a converte (legado.ts).
      respostas: (item.wizardState as { respostas?: Respostas }).respostas ?? undefined,
      step: LAST_STEP,
      hasHydrated: current.hasHydrated,
      productDrafts: current.productDrafts,
      edicao: { linha: item.id },
    })
    closeCart()
    router.push("/pedido/novo?fromCart=1")
  }

  function removerPeca(item: CartItem) {
    const indice = useCartStore.getState().items.findIndex((i) => i.id === item.id)
    removeItem(item.id)
    setRemovida({ item, indice })
  }

  function desfazerRemocao() {
    if (!removida) return
    // A peça pode ter virado pedido em outra aba depois da remoção (a compra dela já
    // estava em andamento): uma peça que é pedido não volta para a sacola.
    const jaEmPedido = comprasDoAparelho().some((c) => c.estado === "criado" && c.linhas.includes(removida.item.id))
    setRemovida(null)
    if (jaEmPedido) return setAvisoDaSacola(AVISO_JA_EM_PEDIDO)
    useCartStore.getState().restaurarItem(removida.item, removida.indice)
  }

  const viewTitle: Record<View, string> = {
    items: "Minha Sacola",
    checkout: "Finalizar Pedido",
    payment: "Pagamento",
  }

  const compraDaTela = compras.find((c) => c.id === compraAtiva) ?? null
  // Pendências para o aviso no topo da sacola: compras sem resposta e pedidos aguardando pagamento.
  const pendencias = compras
    .filter((c) => emAberto(c) || aguardandoPagamento(c))
    .filter((c, i, todas) => !c.pedido || todas.findIndex((x) => x.pedido?.codigo === c.pedido!.codigo) === i)

  return (
    <Sheet open={isOpen} onOpenChange={(aberto) => { if (!aberto) closeCart() }}>
      {/* A sacola é uma janela (UI-15): foco preso dentro, Esc fecha, a página não rola por trás e o foco volta de onde veio. */}
      <SheetContent
        side="right"
        showCloseButton={false}
        data-testid="sacola"
        aria-modal="true"
        overlayClassName="bg-black/40 supports-backdrop-filter:backdrop-blur-sm"
        className="gap-0 bg-background text-base text-foreground shadow-xl data-[side=right]:w-full data-[side=right]:sm:max-w-md data-[side=right]:border-l-0 data-[side=right]:data-starting-style:translate-x-full data-[side=right]:data-ending-style:translate-x-full"
      >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div className="flex items-center gap-2">
                {view !== "items" && (
                  <button
                    type="button"
                    onClick={() => setView("items")}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    title="Voltar à sacola"
                    aria-label="Voltar à sacola"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <Dialog.Title ref={tituloRef} tabIndex={-1} className="font-display text-lg font-semibold text-foreground outline-none">
                  {viewTitle[view]}
                </Dialog.Title>
                {view === "items" && items.length > 0 && (
                  <span className="text-sm text-muted-foreground">
                    ({items.length} {items.length === 1 ? "item" : "itens"})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={closeCart}
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title="Fechar"
                aria-label="Fechar a sacola"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Content */}
            <div ref={conteudoRef} className="flex-1 overflow-y-auto" data-testid="conteudo-da-sacola">
              {view !== "payment" && descartada && <Aviso texto={descartada} onFechar={() => setDescartada(null)} />}
              {view === "items" && avisoDaSacola && <Aviso texto={avisoDaSacola} onFechar={() => setAvisoDaSacola(null)} />}
              {view === "items" && removida && (
                <div role="status" data-testid="peca-removida" className="flex items-center gap-3 border-b border-border bg-muted/60 px-6 py-3 text-sm text-foreground">
                  <span className="flex-1">Peça removida: {removida.item.displayName}</span>
                  <button type="button" onClick={desfazerRemocao} className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1.5 font-semibold text-primary underline-offset-2 hover:underline">
                    <Undo2 className="h-4 w-4" aria-hidden />
                    Desfazer
                  </button>
                </div>
              )}
              {view === "items" && (
                <>
                  <Pendencias compras={pendencias} onAbrir={abrirCompra} />
                  <ItemsView
                    items={items}
                    itemsSubtotal={itemsSubtotal}
                    productImages={productImages}
                    onRemove={removerPeca}
                    onCheckout={handleCheckout}
                    onContinueShopping={handleContinueShopping}
                    onCustomize={handleCustomize}
                    onReviewItem={handleReviewItem}
                    revisar={linhaARevisar}
                  />
                </>
              )}
              {view === "checkout" && <Pendencias compras={pendencias} onAbrir={abrirCompra} />}
              {view === "checkout" && items.length === 0 && (
                <p className="px-6 py-10 text-center text-sm text-muted-foreground">
                  Sua sacola está vazia. Se as peças viraram pedido (nesta ou em outra aba), o pagamento está no aviso
                  acima.
                </p>
              )}
              {view === "checkout" && items.length > 0 && (
                <CheckoutView
                  items={items}
                  valores={valores}
                  precoDe={precoDe}
                  valoresAtualizados={!!valoresDoServidor}
                  hasShippingFee={fee !== null}
                  deliveryLabels={estimateDelivery(production, delivery)}
                  delivery={delivery}
                  setDelivery={setDelivery}
                  shippingOptions={shippingOptions}
                  customerData={customerData}
                  setCustomerData={setCustomerData}
                  errors={errors}
                  isSubmitting={enviandoId !== null}
                  isLoadingCustomerData={isLoadingCustomerData}
                  submitError={submitError}
                  compraPendente={!!compraPendente}
                  semArmazenamento={!persistente}
                  demonstracao={demonstracao}
                  onSubmit={handleSubmit}
                />
              )}
              {view === "payment" && demonstracao && (
                <PagamentoSimulado
                  pedido={pedidoSimulado}
                  onFinish={() => {
                    setPedidoSimulado(null)
                    closeCart()
                  }}
                />
              )}
              {view === "payment" && !demonstracao && (
                <PaymentView
                  compra={compraDaTela}
                  descartada={descartada}
                  semArmazenamento={!persistente}
                  enviandoAqui={!!compraDaTela && enviandoId === compraDaTela.id}
                  pix={compraDaTela ? pix[compraDaTela.id] ?? null : null}
                  temPix={!!compraDaTela && compraDaTela.id in pix}
                  consulta={compraDaTela ? consulta[compraDaTela.id] : undefined}
                  copied={copied}
                  onCopy={handleCopy}
                  onVerificar={() => compraDaTela && void consultar(compraDaTela)}
                  onTentarDeNovo={() => compraDaTela?.envio && void enviar(compraDaTela, compraDaTela.envio)}
                  onRever={() => setView("checkout")}
                  onWhatsApp={() => compraDaTela && window.open(storeWhatsAppUrl(mensagemWhatsApp(compraDaTela)), "_blank")}
                  onFinish={closeCart}
                />
              )}
            </div>
      </SheetContent>
    </Sheet>
  )
}

/* ===== Sub-views ===== */

/** Aviso informativo no topo da gaveta, que o cliente pode fechar. */
function Aviso({ texto, onFechar }: { texto: string; onFechar: () => void }) {
  return (
    <div role="status" className="flex items-start gap-2 border-b border-border bg-muted/60 px-6 py-3 text-xs text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <span className="flex-1">{texto}</span>
      <button type="button" onClick={onFechar} className="shrink-0 text-muted-foreground hover:text-foreground" title="Fechar aviso">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

/** Aviso no topo da sacola: compras sem resposta e pedidos aguardando pagamento. */
function Pendencias({ compras, onAbrir }: { compras: Compra[]; onAbrir: (id: string) => void }) {
  if (compras.length === 0) return null
  return (
    <ul className="space-y-2 border-b border-border px-6 py-4">
      {compras.map((c) => (
        <li
          key={c.id}
          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2.5 text-sm"
        >
          <span className="flex min-w-0 items-center gap-2 text-foreground">
            <Clock className="h-4 w-4 shrink-0 text-warning" />
            <span className="truncate">
              {c.pedido ? `Pedido ${c.pedido.codigo} aguardando pagamento` : "Compra aguardando confirmação"}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onAbrir(c.id)}
            className="shrink-0 text-sm font-semibold text-primary hover:underline"
          >
            {c.pedido ? "Ver pagamento" : "Ver"}
          </button>
        </li>
      ))}
    </ul>
  )
}

function ItemsView({
  items,
  itemsSubtotal,
  productImages,
  onRemove,
  onCheckout,
  onContinueShopping,
  onCustomize,
  onReviewItem,
  revisar,
}: {
  revisar: { linha: string; mensagem: string } | null
  items: CartItem[]
  itemsSubtotal: number
  productImages: Record<string, string | null>
  onRemove: (item: CartItem) => void
  onCheckout: () => void
  onContinueShopping: () => void
  onCustomize: () => void
  onReviewItem: (item: CartItem) => void
}) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 px-6 py-20 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
          <ShoppingBag className="h-8 w-8 text-muted-foreground" />
        </div>
        <div>
          <p className="font-display text-lg font-semibold text-foreground">
            Sua sacola está vazia
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Monte um produto personalizado e adicione aqui
          </p>
        </div>
        <button
          type="button"
          onClick={onCustomize}
          className="mt-2 inline-flex items-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
        >
          Personalizar agora
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {/* Item list */}
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-4 px-6 py-5">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)] bg-primary/10">
              {(() => {
                const imageSrc =
                  item.imageSrc ??
                  (item.wizardState.productId
                    ? productImages[item.wizardState.productId]
                    : null)

                return imageSrc ? (
                <Image
                  src={imageSrc}
                  alt={item.displayName}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              ) : (
                <ShoppingBag className="h-5 w-5 text-primary" />
              )
              })()}
            </div>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onReviewItem(item)}
                className="block max-w-full truncate text-left text-sm font-medium text-foreground transition-colors hover:text-primary hover:underline"
                aria-label={`Alterar ${item.displayName}`}
                title="Alterar esta peça"
              >
                {item.displayName}
              </button>
              <p className="text-xs text-muted-foreground">{item.categoryName}</p>
              <p className="mt-1 text-sm font-semibold text-primary">
                {formatBRL(item.totalPrice)}
              </p>
              {revisar?.linha === item.id && (
                <div className="mt-2 rounded-[var(--radius-md)] bg-destructive/10 px-3 py-2" data-testid="peca-a-revisar">
                  <p className="text-xs text-destructive">{revisar.mensagem}</p>
                  <button
                    type="button"
                    onClick={() => onReviewItem(item)}
                    className="mt-1 text-xs font-semibold text-destructive underline"
                  >
                    Revisar esta peça
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onRemove(item)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              title="Remover item"
              aria-label={`Remover ${item.displayName} da sacola`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>

      {/* Summary + CTA */}
      <div className="sticky bottom-0 border-t border-border bg-background px-6 py-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Peças</span>
          <span className="text-lg font-bold text-foreground">
            {formatBRL(itemsSubtotal)}
          </span>
        </div>
        <p className="rounded-[var(--radius-md)] bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          Entrega e frete você escolhe ao finalizar: um frete só para todas as peças.
        </p>
        <button
          type="button"
          onClick={onCheckout}
          className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-soft transition-all hover:bg-primary-hover active:scale-[0.98]"
        >
          Finalizar Pedido
        </button>
        <button
          type="button"
          onClick={onContinueShopping}
          className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          Continuar comprando
        </button>
      </div>
    </div>
  )
}

function CheckoutView({
  items,
  valores,
  precoDe,
  valoresAtualizados,
  hasShippingFee,
  deliveryLabels,
  delivery,
  setDelivery,
  shippingOptions,
  customerData,
  setCustomerData,
  errors,
  isSubmitting,
  isLoadingCustomerData,
  submitError,
  compraPendente,
  semArmazenamento,
  demonstracao,
  onSubmit,
}: {
  items: CartItem[]
  valores: ValoresCentavos
  precoDe: (item: CartItem) => number
  valoresAtualizados: boolean
  hasShippingFee: boolean
  deliveryLabels: { shippingLabel: string; deliveryLabel: string }
  delivery: Delivery
  setDelivery: (data: Partial<Delivery>) => void
  shippingOptions: ShippingOption[]
  customerData: DadosCliente
  setCustomerData: React.Dispatch<React.SetStateAction<DadosCliente>>
  errors: Record<string, string>
  isSubmitting: boolean
  isLoadingCustomerData: boolean
  submitError: string | null
  compraPendente: boolean
  semArmazenamento: boolean
  /** Modo demonstração (portfólio): aviso e pagamento simulado. */
  demonstracao: boolean
  onSubmit: () => void
}) {
  const shipName = shippingOptions.find((s) => s.id === delivery.shippingOptionId)?.name
  const shippingValue = !hasShippingFee
    ? "Escolha a entrega"
    : delivery.type === "transportadora"
    ? "A combinar"
    : valores.frete === 0
    ? "Sem frete"
    : reais(valores.frete)

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      {demonstracao && (
        <p data-testid="checkout-demonstracao" className="flex items-start gap-2 rounded-[var(--radius-md)] bg-muted px-3 py-2.5 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          {COMPRA_EM_DEMONSTRACAO}
        </p>
      )}
      {compraPendente && (
        <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2.5 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          Uma compra anterior com estas peças ainda não foi confirmada. Ao confirmar, se ela já tiver sido
          registrada, mostramos o pedido existente: nenhuma peça vira dois pedidos.
        </p>
      )}

      {/* Itens */}
      <div className="rounded-[var(--radius-xl)] border border-border bg-card p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Resumo ({items.length} {items.length === 1 ? "item" : "itens"})
        </p>
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between text-sm">
              <span className="truncate text-foreground">{item.displayName}</span>
              <span className="ml-2 shrink-0 font-medium text-foreground">
                {reais(precoDe(item))}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Entrega: uma vez para a compra inteira (COE-13) */}
      <div
        id="entrega-da-compra"
        role="group"
        tabIndex={-1}
        aria-labelledby="entrega-da-compra-titulo"
        aria-describedby={errors.delivery ? "entrega-da-compra-erro" : undefined}
        className="space-y-3 outline-none"
      >
        <p id="entrega-da-compra-titulo" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          <Truck className="h-4 w-4" aria-hidden />
          Entrega
        </p>
        <DeliveryForm
          delivery={delivery}
          setDelivery={setDelivery}
          shippingOptions={shippingOptions}
        />
        {errors.delivery && <p id="entrega-da-compra-erro" className="text-xs text-destructive">{errors.delivery}</p>}
      </div>

      {/* Customer form */}
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Seus dados
        </p>
        {isLoadingCustomerData && (
          <p className="text-xs text-muted-foreground">
            Buscando seus dados salvos...
          </p>
        )}

        <DrawerFormField
          id="cart-name"
          label="Nome completo"
          icon={<User className="h-4 w-4" />}
          autoComplete="name"
          required
          value={customerData.name}
          readOnly={demonstracao}
          onChange={(v) => setCustomerData((d) => ({ ...d, name: v }))}
          error={errors.name}
          placeholder="Seu nome"
        />
        <DrawerFormField
          id="cart-phone"
          label="WhatsApp / Telefone"
          icon={<Phone className="h-4 w-4" />}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          required
          value={customerData.phone}
          readOnly={demonstracao}
          onChange={(v) =>
            setCustomerData((d) => ({
              ...d,
              phone: v.replace(/\D/g, "").slice(0, 11),
            }))
          }
          error={errors.phone}
          placeholder="(11) 99999-9999"
        />
        <DrawerFormField
          id="cart-email"
          label="E-mail (opcional)"
          icon={<Mail className="h-4 w-4" />}
          type="email"
          autoComplete="email"
          value={customerData.email}
          readOnly={demonstracao}
          onChange={(v) => setCustomerData((d) => ({ ...d, email: v }))}
          error={errors.email}
          placeholder="seu@email.com"
        />
        <div className="space-y-2">
          <label
            htmlFor="cart-notes"
            className="flex items-center gap-2 text-sm font-medium text-foreground"
          >
            <FileText className="h-4 w-4 text-muted-foreground" />
            Observações (opcional)
          </label>
          <textarea
            id="cart-notes"
            value={customerData.notes}
            readOnly={demonstracao}
            onChange={(e) =>
              setCustomerData((d) => ({ ...d, notes: e.target.value }))
            }
            placeholder="Alguma instrução especial?"
            rows={2}
            className="flex w-full rounded-[var(--radius-md)] border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      {/* Totais da compra: peças + um frete */}
      <div
        className={cn(
          "rounded-[var(--radius-xl)] border bg-card p-4",
          valoresAtualizados ? "border-warning" : "border-border"
        )}
      >
        {valoresAtualizados && (
          <p className="mb-3 text-xs font-semibold text-warning">Valores atualizados pela loja</p>
        )}
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Peças</span>
            <span className="font-medium text-foreground">{reais(valores.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Frete{shipName ? ` (${shipName})` : ""}</span>
            <span className="font-medium text-foreground">{shippingValue}</span>
          </div>
        </div>
        <Separator className="my-3" />
        <div className="flex items-center justify-between text-sm font-semibold">
          <span>Total</span>
          <span className="text-primary" data-testid="total-checkout">{reais(valores.total)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between rounded-[var(--radius-md)] bg-primary/5 px-3 py-2 text-xs">
          <span className="text-muted-foreground">Entrada (50%)</span>
          <span className="font-semibold text-primary">{reais(valores.entrada)}</span>
        </div>
        {hasShippingFee && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            Previsão: {deliveryLabels.deliveryLabel}
          </p>
        )}
      </div>

      {/* Pagamento */}
      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-border bg-primary/5 px-3 py-2.5">
        <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        {demonstracao ? (
          <p className="text-xs text-muted-foreground">
            Na loja real, o pagamento é por <span className="font-semibold text-foreground">PIX</span>: a entrada (50%)
            em até {PRAZO_PAGAMENTO_HORAS} horas. Na demonstração, a próxima etapa mostra como seria, sem gerar PIX.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Pagamento via <span className="font-semibold text-foreground">PIX</span> — o QR Code
            e o copia-e-cola da entrada (50%) aparecem na próxima etapa. O prazo para pagar a entrada é de{" "}
            {PRAZO_PAGAMENTO_HORAS} horas.
          </p>
        )}
      </div>

      {semArmazenamento && (
        <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2.5 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          Seu navegador não está guardando dados deste site. A compra funciona, mas, se a página for
          fechada ou recarregada, a tela de pagamento não volta: anote o código do pedido.
        </p>
      )}

      {submitError && (
        <p role="alert" className="rounded-[var(--radius-md)] bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {submitError}
        </p>
      )}

      <button
        type="button"
        onClick={onSubmit}
        disabled={isSubmitting}
        className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-soft transition-all hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
            Enviando...
          </>
        ) : (
          <>
            <Check className="h-4 w-4" />
            {valoresAtualizados ? "Confirmar com os novos valores" : "Confirmar e pagar"}
            {demonstracao && " (simulação)"}
          </>
        )}
      </button>
    </div>
  )
}

function PaymentView({
  compra,
  descartada,
  semArmazenamento,
  enviandoAqui,
  pix,
  temPix,
  consulta,
  copied,
  onCopy,
  onVerificar,
  onTentarDeNovo,
  onRever,
  onWhatsApp,
  onFinish,
}: {
  compra: Compra | null
  descartada: string | null
  /** O navegador não está guardando as compras: a tela não volta depois de recarregar. */
  semArmazenamento: boolean
  enviandoAqui: boolean
  pix: Pix
  /** O servidor já respondeu nesta visita (com ou sem PIX)? */
  temPix: boolean
  consulta: "carregando" | "erro" | undefined
  copied: boolean
  onCopy: (text: string) => void
  onVerificar: () => void
  onTentarDeNovo: () => void
  onRever: () => void
  onWhatsApp: () => void
  onFinish: () => void
}) {
  // Sem resposta do servidor ainda nesta visita: consulta antes de mostrar o QR.
  const precisaConsultar = !!compra?.pedido && !temPix && consulta === undefined
  useEffect(() => {
    if (precisaConsultar) onVerificar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precisaConsultar, compra?.id])

  // Ao voltar para a página (por exemplo, do app do banco), confere de novo o
  // pedido que aguarda pagamento (item 39c-2b): um pagamento registrado pela loja,
  // parcial ou total, ou uma aplicação de valor, muda o que a tela mostra. No
  // máximo uma consulta a cada 15 s.
  const ultimaVerificacao = useRef(0)
  const aguardando = compra?.pedido?.status === "pending_payment"
  useEffect(() => {
    if (!aguardando) return
    function aoVoltar() {
      if (document.visibilityState !== "visible") return
      const agora = Date.now()
      if (agora - ultimaVerificacao.current < 15000) return
      ultimaVerificacao.current = agora
      onVerificar()
    }
    document.addEventListener("visibilitychange", aoVoltar)
    window.addEventListener("focus", aoVoltar)
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar)
      window.removeEventListener("focus", aoVoltar)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aguardando, compra?.id])

  if (!compra) {
    return (
      <div className="px-6 py-10 text-center text-sm text-muted-foreground">
        {descartada ??
          "Esta compra não está mais guardada neste aparelho. Se você fez o pedido, o código está na mensagem enviada à loja; fale com a gente no WhatsApp."}
      </div>
    )
  }

  const avisoArmazenamento = semArmazenamento && (
    <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2.5 text-xs text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      {compra.pedido
        ? "Seu navegador não está guardando dados deste site: se a página for fechada ou recarregada, esta tela não volta. Anote o código do pedido."
        : "Seu navegador não está guardando dados deste site: não feche nem recarregue a página até confirmar o pedido."}
    </p>
  )

  if (enviandoAqui) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center text-sm text-muted-foreground">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
        Registrando o pedido...
      </div>
    )
  }

  // Sem resposta do servidor: pode ter sido registrado.
  if (!compra.pedido) {
    return (
      <div className="space-y-5 px-6 py-6">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warning/10">
            <AlertTriangle className="h-7 w-7 text-warning" />
          </div>
          <h3 className="mt-4 font-display text-xl font-semibold text-foreground">
            Não conseguimos confirmar o pedido
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Ele pode ter sido registrado. Tente de novo: se já existir, mostramos o mesmo pedido, sem criar
            outro.
          </p>
        </div>
        {compra.aviso && (
          <p role="alert" className="rounded-[var(--radius-md)] bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {compra.aviso}
          </p>
        )}
        {avisoArmazenamento}
        <div className="flex flex-col gap-3">
          {compra.envio ? (
            <button
              type="button"
              onClick={onTentarDeNovo}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
            >
              <RefreshCw className="h-4 w-4" />
              Tentar de novo
            </button>
          ) : (
            <button
              type="button"
              onClick={onVerificar}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
            >
              <RefreshCw className="h-4 w-4" />
              Verificar de novo
            </button>
          )}
          <button
            type="button"
            onClick={onRever}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
          >
            Rever a compra
          </button>
        </div>
      </div>
    )
  }

  const pedido = compra.pedido
  const status = pedido.status
  const titulo =
    status === "pending_payment"
      ? "Pedido criado!"
      : status === "cancelled"
      ? "Pedido cancelado"
      : ORDER_STATUS[status]

  return (
    <div className="px-6 py-6 space-y-6">
      <div className="text-center">
        <div
          className={cn(
            "mx-auto flex h-14 w-14 items-center justify-center rounded-full",
            status === "cancelled" ? "bg-destructive/10" : "bg-success/10"
          )}
        >
          {status === "cancelled" ? (
            <X className="h-7 w-7 text-destructive" />
          ) : (
            <Check className="h-7 w-7 text-success" />
          )}
        </div>
        <h3 className="mt-4 font-display text-xl font-semibold text-foreground">{titulo}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {status === "pending_payment"
            ? "Pague a entrada via PIX para confirmar."
            : status === "cancelled"
            ? "Este pedido foi cancelado. Em caso de dúvida, fale com a loja."
            : "O pagamento da entrada já foi confirmado."}
        </p>
      </div>

      {compra.aviso && (
        <p className="rounded-[var(--radius-md)] bg-warning/10 px-4 py-3 text-xs text-foreground">{compra.aviso}</p>
      )}
      {avisoArmazenamento}

      {/* Código para acompanhar o pedido (quem compra sem login só tem o código) */}
      <div className="rounded-[var(--radius-lg)] border border-border p-4 text-center">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Código do pedido
        </p>
        <div className="mt-2 flex justify-center">
          <span className="rounded-[var(--radius-md)] bg-muted px-3 py-1.5 font-mono text-sm font-semibold tracking-wider text-foreground">
            {pedido.codigo}
          </span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Guarde para acompanhar em &ldquo;Acompanhar pedido&rdquo;, no menu do site.
        </p>
      </div>

      {status === "pending_payment" && (
        <>
          <Separator />
          <div className="rounded-[var(--radius-lg)] bg-primary/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Banknote className="h-4 w-4 text-primary" />
                Entrada (50%)
              </div>
              <span className="text-lg font-bold text-primary">{reais(pedido.valores.entrada)}</span>
            </div>
            {/* Só com a situação verificada nesta visita (a guardada no aparelho pode estar desatualizada). */}
            {pedido.pagarAte && temPix && consulta !== "carregando" && !pedido.pagamentoIndisponivel && (pedido.pagamentoRegistrado?.falta ?? 1) > 0 && (
              <p data-testid="prazo-pagamento" className="text-xs text-foreground">
                {pedido.pagamentoRegistrado ? "Complete a entrada até" : "Pague a entrada até"}{" "}
                <span className="font-semibold">{formatDateTime(pedido.pagarAte)}</span>. Se precisar de mais tempo, fale com a gente.
              </p>
            )}

            {consulta === "carregando" || (!temPix && consulta === undefined) ? (
              <p className="text-xs text-muted-foreground">Verificando o pedido...</p>
            ) : consulta === "erro" && !temPix ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Não foi possível verificar o pedido agora. O QR aparece depois da verificação.
                </p>
                <button type="button" onClick={onVerificar} className="text-xs font-semibold text-primary hover:underline">
                  Verificar de novo
                </button>
              </div>
            ) : pedido.pagamentoIndisponivel ? (
              // Livro financeiro (39c-2b): sem saber se já há pagamento, nada de PIX da entrada inteira.
              <div data-testid="pagamento-indisponivel" className="space-y-2">
                <p className="text-xs text-foreground">
                  Não foi possível verificar o pagamento deste pedido agora. Para não cobrar de novo o que já pode ter sido pago, o PIX
                  aparece depois da verificação.
                </p>
                <button type="button" onClick={onVerificar} className="text-xs font-semibold text-primary hover:underline">
                  Verificar de novo
                </button>
              </div>
            ) : pedido.pagamentoRegistrado ? (
              // Livro financeiro (item 39c-2a): já há pagamento registrado. Sem o PIX
              // da entrada inteira, para não pagar de novo.
              <p data-testid="pagamento-registrado" className="text-xs text-foreground">
                {pedido.pagamentoRegistrado.falta > 0 ? (
                  <>
                    Recebemos <span className="font-semibold">{reais(pedido.pagamentoRegistrado.recebido)}</span> da entrada. Faltam{" "}
                    <span className="font-semibold">{reais(pedido.pagamentoRegistrado.falta)}</span>: não pague a entrada inteira de novo.
                    Fale com a loja pelo WhatsApp para receber o PIX só do valor que falta.
                  </>
                ) : (
                  <>Recebemos o pagamento da entrada. A confirmação do pedido aparece aqui em breve.</>
                )}
              </p>
            ) : pix ? (
              <div className="space-y-3">
                <div className="flex justify-center">
                  <div className="rounded-[var(--radius-md)] border border-border bg-white p-3">
                    <QRCode value={pix.copiaECola} size={148} />
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-3 py-2">
                  <code data-testid="pix-copia-e-cola" className="flex-1 break-all text-xs font-medium text-foreground line-clamp-2">
                    {pix.copiaECola}
                  </code>
                  <button
                    type="button"
                    onClick={() => onCopy(pix.copiaECola)}
                    className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
                    title="Copiar código PIX"
                  >
                    {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <QrCode className="h-3.5 w-3.5 shrink-0" />
                  Escaneie o QR Code ou use o copia-e-cola no app do seu banco.
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Combine o pagamento da entrada via WhatsApp e envie o comprovante.
              </p>
            )}
          </div>
        </>
      )}

      {/* Actions */}
      <div className="flex flex-col gap-3">
        {status === "pending_payment" && (
          <button
            type="button"
            onClick={onWhatsApp}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-[#25D366] px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#1da851]"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar comprovante no WhatsApp
          </button>
        )}
        <button
          type="button"
          onClick={onFinish}
          className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          Voltar à loja
        </button>
        {status === "pending_payment" && (
          <p className="text-center text-[11px] text-muted-foreground">
            O pagamento continua disponível aqui na sacola até ser confirmado.
          </p>
        )}
      </div>
    </div>
  )
}

/* ===== Form field helper ===== */

function DrawerFormField({
  id,
  label,
  icon,
  required,
  value,
  onChange,
  error,
  placeholder,
  readOnly,
  type = "text",
  inputMode,
  autoComplete,
}: {
  id: string
  label: string
  icon: React.ReactNode
  required?: boolean
  value: string
  onChange: (v: string) => void
  error?: string
  placeholder: string
  readOnly?: boolean
  type?: "text" | "tel" | "email"
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]
  autoComplete?: string
}) {
  // UI-17: o erro fica ligado ao campo (o leitor de tela lê os dois juntos).
  const idDoErro = error ? `${id}-erro` : undefined
  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="flex items-center gap-2 text-sm font-medium text-foreground"
      >
        <span className="text-muted-foreground" aria-hidden>{icon}</span>
        {label}
        {required && <span className="text-destructive" aria-hidden>*</span>}
      </label>
      <input
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        readOnly={readOnly}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={idDoErro}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "flex h-10 w-full rounded-[var(--radius-md)] border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          error ? "border-destructive" : "border-input",
          readOnly && "bg-muted/40"
        )}
      />
      {error && <p id={idDoErro} className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
