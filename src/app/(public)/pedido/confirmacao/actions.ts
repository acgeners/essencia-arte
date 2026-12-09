"use server"

import { getFullCatalog } from "@/server/queries/catalog"
import { calculatePrice } from "@/lib/pricing/calculate"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { generatePixPayload } from "@/lib/pix"
import { correiosPrice, isCorreiosOption } from "@/lib/pricing/freight"
import { addressProblem, wizardAddress } from "@/lib/address"
import type { FullCatalog } from "@/server/queries/catalog"
import type { WizardState } from "@/stores/wizard-store"

interface CustomerData {
  name: string
  phone: string
  email: string
  notes: string
  cpfCnpj: string
}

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

const ITEM_INDISPONIVEL =
  "Um item da sacola não está mais disponível. Remova-o e monte de novo."

/**
 * Confere, contra o catálogo do banco, tudo o que vai ser gravado no pedido.
 * O servidor é o único caminho para criar pedidos (Fase S / S3), então nada do
 * que vem do navegador é aceito sem passar por aqui. Devolve a mensagem de erro,
 * ou null se estiver tudo certo.
 */
function validateOrderState(state: WizardState, catalog: FullCatalog): string | null {
  const productId = state.productId
  if (!productId || !catalog.products.some((p) => p.id === productId)) {
    return "Produto não encontrado."
  }

  // Mesma regra do wizard: opção sem produtos vinculados vale para todos.
  type Opt = { id: string; allowedProducts: (string | null)[] }
  const allowed = (list: Opt[], id: string | null | undefined) => {
    const opt = list.find((o) => o.id === id)
    return !!opt && (opt.allowedProducts.length === 0 || opt.allowedProducts.includes(productId))
  }

  // Valida exatamente o que o payload do RPC grava (ver createOrderAction).
  if (state.colors.primaryId && !allowed(catalog.colors, state.colors.primaryId)) return ITEM_INDISPONIVEL
  if (state.colors.secondaryEnabled && state.colors.secondaryId && !allowed(catalog.colors, state.colors.secondaryId)) {
    return ITEM_INDISPONIVEL
  }
  if (state.glitter.enabled) {
    if (state.glitter.glitterId && !allowed(catalog.glitters, state.glitter.glitterId)) return ITEM_INDISPONIVEL
    if (state.glitter.tasselColorId && !allowed(catalog.tasselColors, state.glitter.tasselColorId)) return ITEM_INDISPONIVEL
  }
  if (state.extras.some((id) => !allowed(catalog.extras, id))) return ITEM_INDISPONIVEL

  const ship = catalog.shippingOptions.find((s) => s.id === state.delivery.shippingOptionId)
  if (!ship) return "Escolha uma forma de entrega."
  if (
    isCorreiosOption(ship.name) &&
    correiosPrice(ship.name, state.delivery.cep, state.delivery.address?.state) === null
  ) {
    return "Informe um CEP válido para calcular o frete."
  }
  // Envio pelos Correios precisa do endereço completo (COE-9). Itens que
  // entraram na sacola antes desta regra não têm número: o cliente refaz.
  if (isCorreiosOption(ship.name)) {
    const problem = addressProblem(wizardAddress(state.delivery))
    if (problem) {
      return `${problem} Se o item já estava na sacola, remova-o e monte de novo.`
    }
  }

  return null
}

/** Endereço para gravar no pedido: só nos envios pelos Correios (já validado). */
function shippingAddressPayload(state: WizardState, catalog: FullCatalog) {
  const ship = catalog.shippingOptions.find((s) => s.id === state.delivery.shippingOptionId)
  const address = wizardAddress(state.delivery)
  if (!ship || !isCorreiosOption(ship.name) || !address) return null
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

export async function createOrderAction(
  state: WizardState,
  customerData: CustomerData
) {
  try {
    const catalog = await getFullCatalog()

    // 1. Validar os dados do comprador (as mesmas regras da sacola), o pedido
    //    contra o catálogo e recalcular o preço no servidor
    if (!customerData.name?.trim() || customerData.name.length > 120) {
      return { success: false, error: "Informe seu nome." }
    }
    const phoneDigits = (customerData.phone ?? "").replace(/\D/g, "")
    if (phoneDigits.length < 10 || phoneDigits.length > 13) {
      return { success: false, error: "Telefone inválido." }
    }
    if ((customerData.email?.length ?? 0) > 254 || (customerData.notes?.length ?? 0) > 2000) {
      return { success: false, error: "Dados do pedido grandes demais." }
    }
    const invalid = validateOrderState(state, catalog)
    if (invalid) return { success: false, error: invalid }
    const pricing = calculatePrice(state, catalog)

    const supabase = await createClient()

    // 2. O pedido só é ligado a uma conta quando o comprador está logado (SEC-8).
    //    Antes, o checkout procurava a conta pelo e-mail digitado (ou criava uma
    //    em silêncio, com senha aleatória). Como o cadastro não verifica o e-mail,
    //    quem cadastrasse antes o e-mail de outra pessoa receberia os pedidos dela;
    //    e a conta criada em silêncio impedia o comprador de se cadastrar depois.
    //    Quem compra sem login acompanha o pedido pelo código.
    const {
      data: { user },
    } = await supabase.auth.getUser()
    const customerId = user?.id ?? null

    // Preparar extras como JSONB (todos validados acima; preço do catálogo)
    const extras = state.extras.map((extraId) => ({
      id: extraId,
      price: catalog.extras.find((e) => e.id === extraId)?.price ?? 0,
    }))

    const admin = createAdminClient()

    // 3. Chamar a RPC para criar o pedido e descontar estoque. Desde o S3 ela só
    //    é executável pela service role: os valores são sempre os calculados aqui.
    const payload = {
      p_customer_name: customerData.name,
      p_customer_phone: customerData.phone,
      p_customer_email: customerData.email || null,
      p_customer_notes: customerData.notes || null,
      p_subtotal: pricing.subtotal,
      p_shipping_cost: pricing.shippingFee,
      p_total: pricing.total,
      p_deposit: pricing.deposit,
      p_balance: pricing.balance,
      p_product_id: state.productId,
      p_personalization_name: state.personalization.enabled ? state.personalization.name : null,
      p_primary_color_id: state.colors.primaryId || null,
      p_secondary_color_id: state.colors.secondaryEnabled ? state.colors.secondaryId : null,
      p_glitter_id: state.glitter.enabled ? state.glitter.glitterId : null,
      p_tassel_color_id: state.glitter.enabled ? state.glitter.tasselColorId : null,
      p_packaging_id: null,
      p_shipping_id: state.delivery.shippingOptionId || null,
      p_item_price: pricing.subtotal,
      p_extras: extras,
      p_customer_id: customerId,
      p_shipping_address: shippingAddressPayload(state, catalog),
    }

    const { data, error } = await admin.rpc("create_order_with_stock_check", payload as never)

    if (error) {
      console.error("RPC Error:", error)
      if (error.message.includes("fora de estoque")) {
        return { success: false, error: "Desculpe, um ou mais itens acabaram de esgotar do nosso estoque." }
      }
      return { success: false, error: "Ocorreu um erro ao salvar o pedido." }
    }

    const orderId = data as string

    // CPF/CNPJ: não é persistido. As colunas (customer_cpf_cnpj/cpf_cnpj) vinham da
    // migration do Asaas, que nunca foi aplicada; as gravações falhavam em silêncio.
    // Decisão pendente no DIAGNOSTICO-E-PLANO.md (COE-7).

    // Código para o cliente acompanhar o pedido. Visitantes não leem a tabela
    // orders (S2), então a leitura é feita pelo servidor.
    const { data: order } = await admin
      .from("orders")
      .select("code")
      .eq("id", orderId)
      .single()

    return { success: true, orderId, code: order?.code ?? null, deposit: pricing.deposit }
  } catch (err: unknown) {
    console.error("Action Error:", err)
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erro desconhecido ao processar o pedido.",
    }
  }
}

/**
 * Gera o payload PIX estático (copia-e-cola) para o valor da entrada.
 * Os dados do recebedor são públicos e vêm do .env. Retorna payload null se a
 * chave PIX não estiver configurada (nesse caso o pagamento é combinado via WhatsApp).
 */
export async function createPixPayload(
  amount: number
): Promise<{ payload: string | null }> {
  const key = process.env.PIX_KEY
  if (!key || !Number.isFinite(amount) || amount <= 0) {
    return { payload: null }
  }

  const payload = generatePixPayload({
    key,
    merchantName: process.env.PIX_MERCHANT_NAME || "Essencia e Arte",
    merchantCity: process.env.PIX_MERCHANT_CITY || "BRASIL",
    amount,
  })

  return { payload }
}
