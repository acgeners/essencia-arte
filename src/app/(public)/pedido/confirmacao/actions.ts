"use server"

import { getFullCatalog } from "@/server/queries/catalog"
import { calculateOrderTotals, calculatePrice } from "@/lib/pricing/calculate"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { conferirConfiguracaoPix, gerarPix } from "@/lib/pix"
import { deliveryAddress } from "@/lib/address"
import { MAX_ITEMS_PER_ORDER, deliveryProblem, isCorreiosDelivery, shippingFee, type Delivery } from "@/lib/delivery"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import { nomePersonalizado } from "@/lib/personalizacao"
import {
  gerarCodigoPedido,
  linhaHash,
  linhasDaCompra,
  problemaDaPeca,
  problemaDoCliente,
  resumoDoConteudo,
  txidDoCodigo,
} from "@/lib/checkout/servidor"
import { centavos, exibidos, mesmosValores, valoresEmCentavos } from "@/lib/checkout/valores"
import type {
  EntradaCompra,
  PedidoDaCompra,
  ResultadoCompra,
  ResultadoConsulta,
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

  return Object.fromEntries(
    (data ?? []).map((product) => [product.id, product.images?.[0] ?? null])
  ) as Record<string, string | null>
}

/* ===== Compra (item 38) ===== */

type Admin = ReturnType<typeof createAdminClient>

const INCERTO =
  "Não conseguimos confirmar se o pedido foi registrado. Tente de novo: se ele já existir, mostramos o mesmo pedido, sem criar outro."
const TEMPORARIO = "Não foi possível registrar o pedido agora. Nada foi gravado: tente de novo em instantes."
const PAGAMENTO_INDISPONIVEL =
  "O pagamento pelo site está indisponível no momento. Nada foi gravado: fale com a gente no WhatsApp para fazer o pedido."
const JA_COMPRADO =
  "Estas peças já estavam num pedido registrado. Mostramos esse pedido; alterações feitas depois não foram aplicadas. Se precisar mudar algo, fale com a loja."

const recusa = (motivo: Extract<ResultadoCompra, { estado: "recusado" }>["motivo"], mensagem: string): ResultadoCompra => ({
  estado: "recusado",
  motivo,
  mensagem,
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
  "id, code, status, subtotal, shipping_cost, total, deposit, balance, conteudo_hash, pix_copia_e_cola, pix_txid, order_items (linha_hash, price)"

type LinhaPedido = {
  id: string
  code: string
  status: string
  subtotal: number | null
  shipping_cost: number | null
  total: number | null
  deposit: number | null
  balance: number | null
  conteudo_hash: string | null
  pix_copia_e_cola: string | null
  pix_txid: string | null
  order_items: { linha_hash: string | null; price: number | null }[] | null
}

/**
 * O pedido como o cliente pode vê-lo: código, status, valores e, só se ainda
 * aguarda pagamento, o PIX gravado. Sem nome, telefone nem endereço (o
 * navegador já os tem). `linhas`: as linhas da compra que estão nele.
 */
function pedidoDaCompra(p: LinhaPedido, linhas: string[]): PedidoDaCompra {
  const precoPorHash = new Map((p.order_items ?? []).map((i) => [i.linha_hash, centavos(Number(i.price ?? 0))]))
  const status = (Object.hasOwn(ORDER_STATUS, p.status) ? p.status : "pending_payment") as OrderStatus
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
    pix:
      status === "pending_payment" && p.pix_copia_e_cola && p.pix_txid
        ? { copiaECola: p.pix_copia_e_cola, txid: p.pix_txid }
        : null,
    linhas: linhas
      .filter((l) => precoPorHash.has(linhaHash(l)))
      .map((l) => ({ linha: l, precoCentavos: precoPorHash.get(linhaHash(l)) ?? 0 })),
  }
}

async function lerPedido(admin: Admin, id: string): Promise<LinhaPedido> {
  const { data, error } = await admin.from("orders").select(COLUNAS_PEDIDO).eq("id", id).single()
  if (error || !data) throw new Error(`leitura do pedido: ${error?.code ?? "sem dados"}`)
  return data as unknown as LinhaPedido
}

/** O pedido que já tem alguma destas linhas, ou null. Lança em falha de leitura. */
async function pedidoComAsLinhas(admin: Admin, linhas: string[]): Promise<LinhaPedido | null> {
  const { data, error } = await admin
    .from("order_items")
    .select("order_id, created_at")
    .in("linha_hash", linhas.map(linhaHash))
    .order("created_at")
    .limit(1)
  if (error) throw new Error(`busca da compra: ${error.code}`)
  const id = data?.[0]?.order_id
  return id ? lerPedido(admin, id) : null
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

function compraExistente(p: LinhaPedido, linhas: string[], conteudoHash: string): ResultadoCompra {
  return mesmaCompra(p, linhas, conteudoHash)
    ? { estado: "criado", pedido: pedidoDaCompra(p, linhas), repeticao: true }
    : { estado: "ja_comprado", pedido: pedidoDaCompra(p, linhas), mensagem: JA_COMPRADO }
}

function exibidoValido(v: unknown): v is ValoresExibidos {
  const o = v as ValoresExibidos | null
  return !!o && [o.subtotal, o.frete, o.total, o.entrada].every((n) => Number.isSafeInteger(n) && n >= 0)
}

/** Erros do banco em que repetir a chamada é seguro e pode dar certo. */
const TRANSITORIOS = new Set(["40P01", "40001", "55P03", "57014", "53300", "57P01", "08000", "08003", "08006"])

type ErroBanco = { code?: string; message?: string; details?: string; hint?: string }

/**
 * Sem SQLSTATE (falha de rede, tempo esgotado no gateway, resposta ilegível):
 * a chamada pode ter sido executada e confirmada. Com SQLSTATE ou erro do
 * PostgREST (PGRST...): o banco respondeu, e a transação foi desfeita.
 */
function resultadoDesconhecido(e: ErroBanco): boolean {
  const code = e.code ?? ""
  return !/^[0-9A-Z]{5}$/.test(code) && !code.startsWith("PGRST")
}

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
export async function finalizarCompra(entrada: EntradaCompra): Promise<ResultadoCompra> {
  // Até aqui nada foi enviado ao banco para gravar: falha = nada gravado.
  let chamouBanco = false
  try {
    const itens = Array.isArray(entrada?.itens) ? entrada.itens : []
    if (itens.length === 0) return recusa("dados", "Sua sacola está vazia.")
    if (itens.length > MAX_ITEMS_PER_ORDER) {
      return recusa("dados", `Uma compra pode ter até ${MAX_ITEMS_PER_ORDER} peças. Para mais, fale com a gente no WhatsApp.`)
    }
    const linhas = linhasDaCompra(itens.map((i) => i?.linha))
    if (!linhas) {
      return recusa("dados", "Não foi possível identificar as peças da sacola. Recarregue a página e tente de novo.")
    }
    const conteudoHash = resumoDoConteudo(entrada)
    const admin = createAdminClient()

    // 2. Compra já registrada?
    let existente: LinhaPedido | null
    try {
      existente = await pedidoComAsLinhas(admin, linhas)
    } catch (err) {
      console.error("finalizarCompra: busca da compra falhou:", err instanceof Error ? err.message : "erro")
      return recusa("temporario", TEMPORARIO)
    }
    if (existente) return compraExistente(existente, linhas, conteudoHash)

    // 3. PIX: sem configuração válida, nenhum pedido (decisão da Ana, item 38).
    //    Antes dos valores: não adianta pedir nova confirmação de valores e depois recusar.
    const pix = conferirConfiguracaoPix()
    if (!pix.ok) {
      console.error("finalizarCompra: configuração do PIX inválida:", pix.problemas.join("; "))
      return recusa("pagamento_indisponivel", PAGAMENTO_INDISPONIVEL)
    }

    // 4. Validação e valores do servidor
    const catalog = await getFullCatalog()
    const problemaCliente = problemaDoCliente(entrada.cliente)
    if (problemaCliente) return recusa("dados", problemaCliente)
    for (const { peca } of itens) {
      const problema = problemaDaPeca(peca, catalog)
      if (problema) return recusa("dados", problema)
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
    if (!exibidoValido(entrada.exibido) || !mesmosValores(entrada.exibido, exibidos(valores))) {
      return {
        estado: "valores_mudaram",
        valores,
        itens: linhas.map((linha, i) => ({ linha, precoCentavos: centavos(precos[i]!) })),
        mensagem: "Os valores foram atualizados desde que você montou a sacola. Confira e confirme de novo.",
      }
    }

    // Quem compra logado tem o pedido ligado à conta (SEC-8); sem login, acompanha pelo código.
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const base = {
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
      p_items: itens.map(({ peca }, i) => ({
        product_id: peca.productId,
        personalization_name: nomePersonalizado(peca),
        primary_color_id: peca.colors.primaryId || null,
        secondary_color_id: peca.colors.secondaryEnabled ? peca.colors.secondaryId : null,
        glitter_id: peca.glitter.enabled ? peca.glitter.glitterId : null,
        tassel_color_id: peca.glitter.enabled ? peca.glitter.tasselColorId : null,
        packaging_id: null,
        price: precos[i],
        linha_hash: linhaHash(linhas[i]!),
        extras: peca.extras.map((id) => ({ id, price: catalog.extras.find((e) => e.id === id)?.price ?? 0 })),
      })),
      p_conteudo_hash: conteudoHash,
    }

    // 5. Banco, com o PIX montado com o código. Cada tentativa leva um código novo (e o PIX dele): se a mesma
    //    compra já tiver sido gravada por uma tentativa anterior, o banco devolve
    //    aquele pedido e ignora o código desta.
    let codigo = ""
    let ultimoErro: ErroBanco | null = null
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      codigo = gerarCodigoPedido()
      const txid = txidDoCodigo(codigo)
      const payload = {
        ...base,
        p_code: codigo,
        p_pix_txid: txid,
        p_pix_copia_e_cola: gerarPix(pix.config, valores.entrada, txid),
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
        if (pedido.code === codigo) return { estado: "criado", pedido: pedidoDaCompra(pedido, linhas), repeticao: false }
        return compraExistente(pedido, linhas, conteudoHash)
      }

      ultimoErro = error ?? { message: "resposta sem id" }
      const code = ultimoErro.code ?? ""
      console.error("finalizarCompra: banco:", code || "sem código", ultimoErro.message ?? "")

      if (code === "EA001") {
        // As linhas já estão em outro pedido, com outro conteúdo ou junto com outras peças.
        try {
          return compraExistente(await lerPedido(admin, String(ultimoErro.details ?? "")), linhas, conteudoHash)
        } catch {
          return { estado: "incerto", mensagem: INCERTO }
        }
      }
      if (code === "EA002") {
        const nomes = (() => {
          try {
            return (JSON.parse(ultimoErro.details ?? "[]") as { opcao: string }[]).map((f) => f.opcao).join(", ")
          } catch {
            return ""
          }
        })()
        return recusa(
          "esgotado",
          `Desculpe, acabou o estoque${nomes ? ` de: ${nomes}` : " de um item"}. Nada foi gravado: ajuste a sacola e tente de novo.`
        )
      }
      if (code === "EA003") continue // código já usado: outro código, outro PIX
      if (code === "22023" && ultimoErro.hint === "adicional_repetido") {
        return recusa("dados", "Uma peça da sacola tem um adicional repetido. Remova-a e monte de novo.")
      }
      if (TRANSITORIOS.has(code) || resultadoDesconhecido(ultimoErro)) {
        if (tentativa < 4) await espera(150 * tentativa)
        continue
      }
      // Recusa definitiva do banco (a transação foi desfeita): nada gravado.
      return recusa("temporario", TEMPORARIO)
    }

    // Esgotaram as tentativas. Sem resposta do banco em alguma delas: incerto.
    return ultimoErro && resultadoDesconhecido(ultimoErro)
      ? { estado: "incerto", mensagem: INCERTO }
      : recusa("temporario", TEMPORARIO)
  } catch (err) {
    console.error("finalizarCompra:", err instanceof Error ? err.message : "erro")
    // Antes do banco, nada foi gravado. Depois de chamá-lo, não dá para saber.
    return chamouBanco ? { estado: "incerto", mensagem: INCERTO } : recusa("temporario", TEMPORARIO)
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
    const pedido = await pedidoComAsLinhas(createAdminClient(), linhas)
    return pedido ? { estado: "encontrado", pedido: pedidoDaCompra(pedido, linhas) } : { estado: "nao_encontrado" }
  } catch (err) {
    console.error("consultarCompra:", err instanceof Error ? err.message : "erro")
    return { estado: "erro" }
  }
}
