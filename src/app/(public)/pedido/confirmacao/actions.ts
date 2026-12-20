"use server"

import { headers } from "next/headers"
import { NA_LOJA, getFullCatalog, lerCatalogo } from "@/server/queries/catalog"
import { calculateOrderTotals, calculatePrice } from "@/lib/pricing/calculate"
import { podeTerGravado, type ErroBanco } from "@/lib/supabase/erros"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { conferirConfiguracaoPix, gerarPix } from "@/lib/pix"
import { deliveryAddress } from "@/lib/address"
import { MAX_ITEMS_PER_ORDER, deliveryProblem, isCorreiosDelivery, shippingFee, type Delivery } from "@/lib/delivery"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import { PRODUTO_FORA_DA_LOJA, avaliarPeca, instantaneoDaPeca } from "@/lib/montagem/peca"
import { prazoDePagamento } from "@/lib/pedidos/prazo"
import { origemDaRequisicao } from "@/lib/checkout/origem"
import { CLIENTE_DE_EXEMPLO, ENDERECO_DE_EXEMPLO, PEDIDOS_EM_DEMONSTRACAO, emDemonstracao } from "@/lib/demonstracao"
import {
  gerarCodigoPedido,
  linhaHash,
  linhasDaCompra,
  problemaDaPeca,
  problemaDoCliente,
  resumoDoConteudo,
  txidDoCodigo,
} from "@/lib/checkout/servidor"
import { centavos, exibidos, mesmosPrecosPorLinha, mesmosValores, valoresEmCentavos } from "@/lib/checkout/valores"
import type {
  EntradaCompra,
  PedidoDaCompra,
  ResultadoCompra,
  ResultadoConsulta,
  ResultadoSimulacao,
  ValoresCentavos,
  ValoresExibidos,
} from "@/lib/checkout/tipos"
import type { FullCatalog } from "@/server/queries/catalog"

export async function getCheckoutCustomerData() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: customer } = await supabase
    .from("customers")
    .select("full_name, phone, email")
    .eq("id", user.id)
    .maybeSingle()

  return {
    name:
      customer?.full_name ??
      (typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : ""),
    phone:
      customer?.phone ??
      (typeof user.user_metadata?.phone === "string"
        ? user.user_metadata.phone
        : ""),
    email: customer?.email ?? user.email ?? "",
  }
}

export async function getCartProductImages(productIds: string[]) {
  const uniqueProductIds = Array.from(new Set(productIds.filter(Boolean)))
  if (uniqueProductIds.length === 0) return {}

  const supabase = await createClient()
  const { data } = await supabase
    .from("products")
    .select("id, images")
    .in("id", uniqueProductIds)
    .eq("situacao", NA_LOJA)

  return Object.fromEntries(
    (data ?? []).map((product) => [product.id, product.images?.[0] ?? null])
  ) as Record<string, string | null>
}

/* ===== Compra (item 38) ===== */

type Admin = ReturnType<typeof createAdminClient>

const INCERTO =
  "Não conseguimos confirmar se o pedido foi registrado. Tente de novo: se ele já existir, mostramos o mesmo pedido, sem criar outro."
const INCERTO_DEPOIS_DE_RECUSA =
  "Não conseguimos confirmar se o pedido foi registrado: uma tentativa ficou sem resposta e a seguinte foi recusada. Tente de novo: se ele já existir, mostramos o mesmo pedido, sem criar outro."
/** Bloco F (§4.1): o catálogo mudou duas vezes durante a compra. Nada foi gravado. */
const CATALOGO_MUDANDO =
  "A loja acabou de atualizar o catálogo. Nada foi gravado: confira a sacola e confirme de novo."
const TEMPORARIO = "Não foi possível registrar o pedido agora. Nada foi gravado: tente de novo em instantes."
const PAGAMENTO_INDISPONIVEL =
  "O pagamento pelo site está indisponível no momento. Nada foi gravado: fale com a gente no WhatsApp para fazer o pedido."
// Limites contra abuso (item 39b), mensagens aprovadas em 2026-12-13.
const LIMITE_TELEFONE =
  "Você já tem 3 pedidos aguardando pagamento. Pague a entrada de um deles ou fale com a gente no WhatsApp."
const LIMITE_ORIGEM =
  "Recebemos muitos pedidos desta conexão em pouco tempo. Tente de novo mais tarde ou fale com a gente no WhatsApp."
const JA_COMPRADO =
  "Estas peças já estavam num pedido registrado. Mostramos esse pedido; alterações feitas depois não foram aplicadas. Se precisar mudar algo, fale com a loja."

const recusa = (motivo: Extract<ResultadoCompra, { estado: "recusado" }>["motivo"], mensagem: string, linha?: string): ResultadoCompra => ({
  estado: "recusado",
  motivo,
  mensagem,
  ...(linha ? { linha } : {}),
})

/** Endereço para gravar no pedido: só nos envios pelos Correios (já validado). */
function shippingAddressPayload(delivery: Delivery, catalog: FullCatalog) {
  const address = deliveryAddress(delivery)
  if (!isCorreiosDelivery(delivery, catalog.shippingOptions) || !address) return null
  return {
    zip_code: address.zipCode,
    street: address.street.trim(),
    number: address.number.trim(),
    complement: address.complement.trim(),
    district: address.district.trim(),
    city: address.city.trim(),
    state: address.state,
  }
}

const COLUNAS_PEDIDO =
  "id, code, status, created_at, subtotal, shipping_cost, total, deposit, balance, conteudo_hash, pix_copia_e_cola, pix_txid, order_items (linha_hash, price)"

type LinhaPedido = {
  id: string
  code: string
  status: string
  created_at: string | null
  subtotal: number | null
  shipping_cost: number | null
  total: number | null
  deposit: number | null
  balance: number | null
  conteudo_hash: string | null
  pix_copia_e_cola: string | null
  pix_txid: string | null
  order_items: { linha_hash: string | null; price: number | null }[] | null
  /** Livro financeiro (item 39c-2a), só para pedido aguardando pagamento: o líquido recebido e o que falta da entrada. */
  recebido?: number | null
  falta_entrada?: number | null
  /** A leitura do livro falhou: não dá para saber se já há pagamento (39c-2b). */
  pagamento_indisponivel?: boolean
}

/**
 * O pedido como o cliente pode vê-lo: código, status, valores e, só se ainda
 * aguarda pagamento, o PIX gravado. Sem nome, telefone nem endereço (o
 * navegador já os tem). `linhas`: as linhas da compra que estão nele; `pecas`:
 * quantas peças ele tem ao todo (mostrar a lista como parcial quando sobram).
 */
function pedidoDaCompra(p: LinhaPedido, linhas: string[]): PedidoDaCompra {
  const precoPorHash = new Map((p.order_items ?? []).map((i) => [i.linha_hash, centavos(Number(i.price ?? 0))]))
  const status = (Object.hasOwn(ORDER_STATUS, p.status) ? p.status : "pending_payment") as OrderStatus
  // Já há pagamento registrado (item 39c-2a): não mostrar o PIX da entrada inteira,
  // para o cliente não pagar de novo; a tela diz quanto falta.
  const pagamentoRegistrado =
    status === "pending_payment" && Number(p.recebido ?? 0) > 0
      ? { recebido: centavos(Number(p.recebido)), falta: centavos(Number(p.falta_entrada ?? 0)) }
      : null
  // Sem saber se já há pagamento, o PIX da entrada inteira não aparece (39c-2b):
  // a tela pede para verificar de novo.
  const pagamentoIndisponivel = status === "pending_payment" && p.pagamento_indisponivel === true
  return {
    codigo: p.code,
    status,
    valores: {
      subtotal: centavos(Number(p.subtotal ?? 0)),
      frete: centavos(Number(p.shipping_cost ?? 0)),
      total: centavos(Number(p.total ?? 0)),
      entrada: centavos(Number(p.deposit ?? 0)),
      saldo: centavos(Number(p.balance ?? 0)),
    },
    // Modo demonstração: nem o PIX já gravado num pedido antigo aparece (nada pagável na tela).
    pix:
      !emDemonstracao() && status === "pending_payment" && !pagamentoRegistrado && !pagamentoIndisponivel && p.pix_copia_e_cola && p.pix_txid
        ? { copiaECola: p.pix_copia_e_cola, txid: p.pix_txid }
        : null,
    pagamentoRegistrado,
    pagamentoIndisponivel,
    linhas: linhas
      .filter((l) => precoPorHash.has(linhaHash(l)))
      .map((l) => ({ linha: l, precoCentavos: precoPorHash.get(linhaHash(l)) ?? 0 })),
    pecas: (p.order_items ?? []).length,
    pagarAte: status === "pending_payment" && p.created_at ? prazoDePagamento(p.created_at).toISOString() : null,
  }
}

async function lerPedido(admin: Admin, id: string): Promise<LinhaPedido> {
  const { data, error } = await admin.from("orders").select(COLUNAS_PEDIDO).eq("id", id).single()
  if (error || !data) throw new Error(`leitura do pedido: ${error?.code ?? "sem dados"}`)
  return data as unknown as LinhaPedido
}

/**
 * Os pedidos que têm alguma destas linhas (cada linha está em no máximo um
 * pedido; compras sobrepostas podem espalhar as linhas por mais de um). Primeiro
 * os que aguardam pagamento, depois o mais antigo. Lança em falha de leitura.
 */
async function pedidosComAsLinhas(admin: Admin, linhas: string[]): Promise<LinhaPedido[]> {
  const itens = await admin.from("order_items").select("order_id").in("linha_hash", linhas.map(linhaHash))
  if (itens.error) throw new Error(`busca da compra: ${itens.error.code}`)
  const ids = [...new Set((itens.data ?? []).map((i) => i.order_id).filter((id): id is string => !!id))]
  if (ids.length === 0) return []
  const { data, error } = await admin.from("orders").select(COLUNAS_PEDIDO).in("id", ids).order("created_at")
  if (error || !data || data.length !== ids.length) throw new Error(`leitura dos pedidos: ${error?.code ?? "incompleta"}`)
  const pedidos = await comPagamentos(admin, data as unknown as LinhaPedido[])
  return [...pedidos.filter((p) => p.status === "pending_payment"), ...pedidos.filter((p) => p.status !== "pending_payment")]
}

/**
 * Anexa o que o livro financeiro (itens 39c-2a e 39c-2b) já registrou nos
 * pedidos que aguardam pagamento. Se a leitura falhar, os pedidos vão marcados
 * como "pagamento indisponível": a tela não mostra o PIX da entrada inteira
 * (pode já haver pagamento parcial ou aplicação) e pede para verificar de novo.
 */
async function comPagamentos(admin: Admin, pedidos: LinhaPedido[]): Promise<LinhaPedido[]> {
  const codigos = pedidos.filter((p) => p.status === "pending_payment").map((p) => p.code)
  if (codigos.length === 0) return pedidos
  try {
    const { data, error } = await admin.rpc("entrada_recebida", { p_codigos: codigos })
    if (error) throw new Error(error.code)
    const porCodigo = new Map((data ?? []).map((r) => [r.codigo, r]))
    return pedidos.map((p) => {
      if (p.status !== "pending_payment") return p
      const r = porCodigo.get(p.code)
      // Fora da resposta: não verificado (nunca "sem pagamento").
      return r ? { ...p, recebido: Number(r.recebido), falta_entrada: Number(r.falta_entrada) } : { ...p, pagamento_indisponivel: true }
    })
  } catch (e) {
    console.error("entrada_recebida:", e instanceof Error ? e.message : "erro")
    return pedidos.map((p) => (p.status === "pending_payment" ? { ...p, pagamento_indisponivel: true } : p))
  }
}

/** Mesma compra (exatamente as mesmas linhas e o mesmo conteúdo) que a do pedido? */
function mesmaCompra(p: LinhaPedido, linhas: string[], conteudoHash: string): boolean {
  const doPedido = new Set((p.order_items ?? []).map((i) => i.linha_hash))
  return (
    p.conteudo_hash === conteudoHash &&
    doPedido.size === linhas.length &&
    linhas.every((l) => doPedido.has(linhaHash(l)))
  )
}

/** Já existe pedido com linhas desta compra: o mesmo (repetição) ou outro (compras sobrepostas). */
function compraExistente(pedidos: LinhaPedido[], linhas: string[], conteudoHash: string): ResultadoCompra {
  const [p, ...resto] = pedidos
  if (pedidos.length === 1 && mesmaCompra(p!, linhas, conteudoHash)) {
    return { estado: "criado", pedido: pedidoDaCompra(p!, linhas), repeticao: true }
  }
  return {
    estado: "ja_comprado",
    pedido: pedidoDaCompra(p!, linhas),
    outros: resto.map((o) => pedidoDaCompra(o, linhas)),
    mensagem: JA_COMPRADO,
  }
}

function exibidoValido(v: unknown): v is ValoresExibidos {
  const o = v as ValoresExibidos | null
  return (
    !!o &&
    [o.subtotal, o.frete, o.total, o.entrada].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    (o.itens === undefined ||
      (Array.isArray(o.itens) && o.itens.every((i) => !!i && typeof i.linha === "string" && Number.isSafeInteger(i.precoCentavos))))
  )
}

/** Recusas passageiras do banco (nada gravado): repetir pode dar certo. */
const TRANSITORIOS = new Set(["40P01", "40001", "55P03", "57014", "53300", "57P03", "PGRST000", "PGRST002", "PGRST003"])

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Cria o pedido da compra (COE-13, COE-19, COE-21, COE-22, COE-25).
 *
 * Ordem (docs/PROPOSTA-ITEM-38.md, §2):
 *   1. linhas e conteúdo da compra;
 *   2. se já existe pedido com estas linhas, devolve-o (antes de recalcular:
 *      repetir uma compra já feita não depende do preço ou do estoque de agora);
 *   3. confere a configuração do PIX (sem ela, nenhum pedido);
 *   4. valida contra o catálogo, recalcula e compara com o que a tela mostrou;
 *   5. chama o banco (uma transação), repetindo em falhas passageiras: é seguro,
 *      porque a mesma compra nunca vira dois pedidos.
 * Nunca registra em log a linha, o PIX ou dados pessoais.
 */
/** Passo 1 (também na simulação): as peças e as linhas da sacola. */
function pecasDaCompra(entrada: EntradaCompra): { itens: EntradaCompra["itens"]; linhas: string[] } | ResultadoCompra {
  const itens = Array.isArray(entrada?.itens) ? entrada.itens : []
  if (itens.length === 0) return recusa("dados", "Sua sacola está vazia.")
  if (itens.length > MAX_ITEMS_PER_ORDER) {
    return recusa("dados", `Uma compra pode ter até ${MAX_ITEMS_PER_ORDER} peças. Para mais, fale com a gente no WhatsApp.`)
  }
  const linhas = linhasDaCompra(itens.map((i) => i?.linha))
  if (!linhas) {
    return recusa("dados", "Não foi possível identificar as peças da sacola. Recarregue a página e tente de novo.")
  }
  return { itens, linhas }
}

/** A avaliação de uma peça JÁ validada (problemaDaPeca passou): para montar o instantâneo. */
function avaliacao(peca: unknown, catalog: FullCatalog) {
  const a = avaliarPeca(peca, catalog, { estrito: true })
  if (!a.ok || a.problemas.length > 0) throw new Error("peça validada ficou inválida")
  return a
}

type CompraValidada = {
  catalog: FullCatalog
  delivery: Delivery
  precos: number[]
  totais: ReturnType<typeof calculateOrderTotals>
  valores: ValoresCentavos
}

/**
 * Passo 4 (também na simulação): valida contra o catálogo, recalcula e compara
 * com o que a tela mostrou: os totais e o preço de cada peça (§17.6). Só lê o
 * catálogo. A comparação é sempre com o que o CLIENTE viu, também depois de um
 * EA010 (o catálogo relido nunca vira a referência).
 */
async function validarEValorar(
  entrada: EntradaCompra,
  itens: EntradaCompra["itens"],
  linhas: string[],
  catalogoRelido?: FullCatalog
): Promise<CompraValidada | ResultadoCompra> {
  const catalog = catalogoRelido ?? (await getFullCatalog())
  const problemaCliente = problemaDoCliente(entrada.cliente)
  if (problemaCliente) return recusa("dados", problemaCliente)
  for (const { linha, peca } of itens) {
    // D2: a peça com problema é indicada na sacola, para revisão (nada é ajustado em silêncio).
    const problema = problemaDaPeca(peca, catalog)
    if (problema) return recusa("dados", problema, linha)
  }
  const delivery = entrada.entrega
  const problemaEntrega = deliveryProblem(delivery, catalog.shippingOptions)
  if (problemaEntrega) return recusa("dados", problemaEntrega)

  const precos = itens.map(({ peca }) => calculatePrice(peca, catalog).subtotal)
  const totais = calculateOrderTotals(
    precos.reduce((s, p) => s + p, 0),
    shippingFee(delivery, catalog.shippingOptions) ?? 0
  )
  const valores = valoresEmCentavos(totais)
  const porLinha = linhas.map((linha, i) => ({ linha, precoCentavos: centavos(precos[i]!) }))
  if (
    !exibidoValido(entrada.exibido) ||
    !mesmosValores(entrada.exibido, exibidos(valores)) ||
    !mesmosPrecosPorLinha(entrada.exibido, porLinha)
  ) {
    return {
      estado: "valores_mudaram",
      valores,
      itens: porLinha,
      mensagem: "Os valores foram atualizados desde que você montou a sacola. Confira e confirme de novo.",
    }
  }
  return { catalog, delivery, precos, totais, valores }
}

export async function finalizarCompra(entrada: EntradaCompra): Promise<ResultadoCompra> {
  // Modo demonstração (portfólio): nenhuma compra real, venha de onde vier a
  // chamada. Antes de tudo, sem nenhuma leitura ou escrita no banco.
  if (emDemonstracao()) return recusa("pagamento_indisponivel", PEDIDOS_EM_DEMONSTRACAO)
  // Até aqui nada foi enviado ao banco para gravar: falha = nada gravado.
  let chamouBanco = false
  try {
    const pecas = pecasDaCompra(entrada)
    if ("estado" in pecas) return pecas
    const { itens, linhas } = pecas
    const conteudoHash = resumoDoConteudo(entrada)
    const admin = createAdminClient()

    // 2. Compra já registrada?
    let existentes: LinhaPedido[]
    try {
      existentes = await pedidosComAsLinhas(admin, linhas)
    } catch (err) {
      console.error("finalizarCompra: busca da compra falhou:", err instanceof Error ? err.message : "erro")
      return recusa("temporario", TEMPORARIO)
    }
    if (existentes.length > 0) return compraExistente(existentes, linhas, conteudoHash)

    // 3. PIX: sem configuração válida, nenhum pedido (decisão da Ana, item 38).
    //    Antes dos valores: não adianta pedir nova confirmação de valores e depois recusar.
    const pix = conferirConfiguracaoPix()
    if (!pix.ok) {
      console.error("finalizarCompra: configuração do PIX inválida:", pix.problemas.join("; "))
      return recusa("pagamento_indisponivel", PAGAMENTO_INDISPONIVEL)
    }

    // 4. Validação e valores do servidor
    let validada = await validarEValorar(entrada, itens, linhas)
    if ("estado" in validada) return validada
    // Bloco F (§4.1): sem a versão do catálogo, o banco não aceita o instantâneo.
    if (validada.catalog.versaoCatalogo === null) return recusa("temporario", TEMPORARIO)

    // Origem da conexão para os limites (item 39b): HMAC do IP, ou o motivo de não
    // haver. O IP em claro não sai de origemDaRequisicao; nem ele nem o HMAC vão para log.
    const origem = origemDaRequisicao(await headers())

    // Quem compra logado tem o pedido ligado à conta (SEC-8); sem login, acompanha pelo código.
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    // Os argumentos da criação do pedido a partir da compra validada (refeitos se o
    // catálogo mudar no meio: EA010).
    const chamada = ({ catalog, delivery, precos, totais }: CompraValidada) => ({
      p_customer_name: entrada.cliente.name.trim(),
      p_customer_phone: entrada.cliente.phone.trim(),
      p_customer_email: entrada.cliente.email?.trim() || null,
      p_customer_notes: entrada.cliente.notes?.trim() || null,
      p_customer_id: user?.id ?? null,
      p_subtotal: totais.subtotal,
      p_shipping_cost: totais.shippingFee,
      p_total: totais.total,
      p_deposit: totais.deposit,
      p_balance: totais.balance,
      p_shipping_id: delivery.shippingOptionId,
      p_shipping_address: shippingAddressPayload(delivery, catalog),
      // Bloco F (§5.7): cada peça vai com o instantâneo do contratado (o banco confere
      // a versão do catálogo, o formato, a soma dos preços e os materiais).
      p_items: itens.map(({ peca }, i) => ({
        product_id: peca.productId,
        price: precos[i],
        linha_hash: linhaHash(linhas[i]!),
        personalizacao: instantaneoDaPeca(avaliacao(peca, catalog), catalog.versaoCatalogo!),
      })),
      p_conteudo_hash: conteudoHash,
      p_origem: origem.hash ? { situacao: origem.situacao, hash: origem.hash } : { situacao: origem.situacao },
      // Bloco F (§4.1): a versão do catálogo lida antes da validação.
      p_catalogo_versao: catalog.versaoCatalogo,
    })
    let base = chamada(validada)
    let releuCatalogo = false

    // 5. Banco, com o PIX montado com o código. Cada tentativa leva um código novo (e o PIX dele): se a mesma
    //    compra já tiver sido gravada por uma tentativa anterior, o banco devolve
    //    aquele pedido e ignora o código desta.
    //    Uma tentativa sem resposta deixa a compra incerta até o fim: uma recusa
    //    numa tentativa seguinte não prova que a anterior não gravou (ela pode
    //    ainda estar em andamento no banco).
    let codigo = ""
    let semResposta = false
    const recusaDepois = (motivo: Parameters<typeof recusa>[0], mensagem: string): ResultadoCompra =>
      semResposta ? { estado: "incerto", mensagem: INCERTO_DEPOIS_DE_RECUSA } : recusa(motivo, mensagem)
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      codigo = gerarCodigoPedido()
      const txid = txidDoCodigo(codigo)
      const payload = {
        ...base,
        p_code: codigo,
        p_pix_txid: txid,
        p_pix_copia_e_cola: gerarPix(pix.config, validada.valores.entrada, txid),
      }
      chamouBanco = true
      const { data, error } = await admin.rpc("create_order_from_cart", payload as never)

      if (!error && typeof data === "string") {
        let pedido: LinhaPedido
        try {
          pedido = await lerPedido(admin, data)
        } catch {
          // O pedido existe, mas não deu para ler: repetir a compra o encontra.
          return { estado: "incerto", mensagem: INCERTO }
        }
        if (pedido.code === codigo) {
          return { estado: "criado", pedido: pedidoDaCompra(pedido, linhas), repeticao: false }
        }
        try {
          return compraExistente(await pedidosComAsLinhas(admin, linhas), linhas, conteudoHash)
        } catch {
          return { estado: "incerto", mensagem: INCERTO }
        }
      }

      const erro: ErroBanco = error ?? { message: "resposta sem id" }
      const code = typeof erro.code === "string" ? erro.code : ""
      console.error("finalizarCompra: banco:", code || "sem código", erro.message ?? "")

      if (code === "EA001") {
        // As linhas já estão em pedido (outro conteúdo, outras peças junto, ou mais de um pedido).
        try {
          const pedidos = await pedidosComAsLinhas(admin, linhas)
          if (pedidos.length > 0) return compraExistente(pedidos, linhas, conteudoHash)
        } catch {
          // segue para incerto
        }
        return { estado: "incerto", mensagem: INCERTO }
      }
      if (code === "EA002") {
        const nomes = (() => {
          try {
            return (JSON.parse(erro.details ?? "[]") as { opcao: string }[]).map((f) => f.opcao).join(", ")
          } catch {
            return ""
          }
        })()
        return recusaDepois(
          "esgotado",
          `Desculpe, acabou o estoque${nomes ? ` de: ${nomes}` : " de um item"}. Nada foi gravado: ajuste a sacola e tente de novo.`
        )
      }
      if (code === "EA003") continue // código já usado: outro código, outro PIX
      if (code === "EA010") {
        // O catálogo mudou entre a validação e a gravação (nada foi gravado nesta
        // tentativa). Valida de novo com o catálogo relido, comparando com o que o
        // cliente VIU: se nada mudou para esta compra, tenta UMA vez mais; se mudou,
        // o cliente confirma de novo.
        if (releuCatalogo) return recusaDepois("temporario", CATALOGO_MUDANDO)
        releuCatalogo = true
        const nova = await validarEValorar(entrada, itens, linhas, await lerCatalogo())
        if ("estado" in nova) return semResposta ? { estado: "incerto", mensagem: INCERTO } : nova
        if (nova.catalog.versaoCatalogo === null) return recusaDepois("temporario", TEMPORARIO)
        validada = nova
        base = chamada(validada)
        continue
      }
      if (code === "EA008") {
        // Modo demonstração ligado no banco (configuracao_loja): a transação foi desfeita.
        return recusaDepois("pagamento_indisponivel", PEDIDOS_EM_DEMONSTRACAO)
      }
      if (code === "EA005" || code === "EA006") {
        // Limite contra abuso (item 39b): nada foi gravado. O contador (sem dados
        // pessoais) é gravado à parte, porque a recusa desfez a transação.
        const tipo = code === "EA005" ? "telefone" : "origem"
        await Promise.resolve(admin.rpc("registrar_recusa_limite", { p_tipo: tipo })).catch(() => undefined)
        return recusaDepois("limite", code === "EA005" ? LIMITE_TELEFONE : LIMITE_ORIGEM)
      }
      if (code === "22023" && erro.hint === "produto_indisponivel") {
        // Onda 3: um produto saiu da loja entre a validação e a gravação, sem mudar a
        // versão do catálogo (não acontece pelo painel; fecha um defeito). Nada
        // gravado; a peça é indicada na sacola (o detalhe traz a linha).
        return recusa("dados", PRODUTO_FORA_DA_LOJA, linhas.find((l) => linhaHash(l) === erro.details))
      }
      if (code === "22023" && erro.hint === "adicional_repetido") {
        // Mesmo conteúdo em todas as tentativas: a anterior também foi recusada.
        return recusa("dados", "Uma peça da sacola tem um adicional repetido. Remova-a e monte de novo.")
      }
      // Repetir é sempre seguro (a mesma compra nunca vira dois pedidos); a dúvida
      // só muda o que se diz ao cliente.
      if (podeTerGravado(erro)) semResposta = true
      if (semResposta || TRANSITORIOS.has(code)) {
        if (tentativa < 4) await espera(150 * tentativa)
        continue
      }
      // Recusa definitiva do banco (a transação foi desfeita): nada gravado.
      return recusa("temporario", TEMPORARIO)
    }

    // Esgotaram as tentativas. Alguma sem resposta: incerto.
    return semResposta ? { estado: "incerto", mensagem: INCERTO } : recusa("temporario", TEMPORARIO)
  } catch (err) {
    console.error("finalizarCompra:", err instanceof Error ? err.message : "erro")
    // Antes do banco, nada foi gravado. Depois de chamá-lo, não dá para saber.
    return chamouBanco ? { estado: "incerto", mensagem: INCERTO } : recusa("temporario", TEMPORARIO)
  }
}

/**
 * A compra com os dados pessoais trocados pelos de exemplo: o cliente sempre, e
 * o endereço quando a entrega é pelos Correios (CEP e endereço de exemplo).
 */
function comDadosDeExemplo(entrada: EntradaCompra): EntradaCompra {
  const entrega = entrada?.entrega
  const pelosCorreios = !!entrega && entrega.type === "correios"
  return {
    ...entrada,
    cliente: { ...CLIENTE_DE_EXEMPLO },
    entrega: pelosCorreios
      ? { ...entrega, cep: ENDERECO_DE_EXEMPLO.cep, address: { ...ENDERECO_DE_EXEMPLO.address } }
      : entrega,
  }
}

/** Uma recusa ou "valores mudaram" da compra, como resultado da simulação. */
function paraSimulacao(r: ResultadoCompra): ResultadoSimulacao {
  if (r.estado === "recusado" || r.estado === "valores_mudaram") return r
  return { estado: "recusado", motivo: "temporario", mensagem: SIMULACAO_INDISPONIVEL }
}

const SIMULACAO_INDISPONIVEL = "Não foi possível simular a compra agora. Tente de novo em instantes."

/**
 * Compra simulada do modo demonstração (portfólio). Faz os passos 1 e 4 da
 * compra de verdade (peças, catálogo, preços, entrega e os valores mostrados) e
 * mais nada: não procura nem grava pedido, não gera PIX e não usa dados
 * pessoais: o cliente e o endereço são sempre os de exemplo, seja o que for que
 * o navegador mande. Fora do modo demonstração, recusa.
 */
export async function simularCompra(recebida: EntradaCompra): Promise<ResultadoSimulacao> {
  if (!emDemonstracao()) {
    return { estado: "recusado", motivo: "dados", mensagem: "A simulação só existe na loja de demonstração." }
  }
  try {
    const entrada = comDadosDeExemplo(recebida)
    const pecas = pecasDaCompra(entrada)
    if ("estado" in pecas) return paraSimulacao(pecas)
    const validada = await validarEValorar(entrada, pecas.itens, pecas.linhas)
    if ("estado" in validada) return paraSimulacao(validada)
    return {
      estado: "simulado",
      pedido: {
        codigo: gerarCodigoPedido().replace(/^PED-/, "DEMO-"),
        status: "pending_payment",
        valores: validada.valores,
        pix: null,
        linhas: pecas.linhas.map((linha, i) => ({ linha, precoCentavos: centavos(validada.precos[i]!) })),
        pecas: pecas.itens.length,
        pagarAte: prazoDePagamento(new Date().toISOString()).toISOString(),
      },
    }
  } catch (err) {
    console.error("simularCompra:", err instanceof Error ? err.message : "erro")
    return { estado: "recusado", motivo: "temporario", mensagem: SIMULACAO_INDISPONIVEL }
  }
}

/**
 * O pedido de uma compra feita neste aparelho, pelas linhas da sacola (que só o
 * navegador do cliente tem). Só leitura. O PIX volta só se o pedido ainda
 * aguarda pagamento. O código público de acompanhamento NÃO dá acesso a isto.
 */
export async function consultarCompra(linhasInformadas: string[]): Promise<ResultadoConsulta> {
  const linhas = linhasDaCompra(linhasInformadas)
  if (!linhas) return { estado: "erro" }
  try {
    const [pedido, ...outros] = await pedidosComAsLinhas(createAdminClient(), linhas)
    return pedido
      ? { estado: "encontrado", pedido: pedidoDaCompra(pedido, linhas), outros: outros.map((o) => pedidoDaCompra(o, linhas)) }
      : { estado: "nao_encontrado" }
  } catch (err) {
    console.error("consultarCompra:", err instanceof Error ? err.message : "erro")
    return { estado: "erro" }
  }
}
