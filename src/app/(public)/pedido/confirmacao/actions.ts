"use server"

import { getFullCatalog } from "@/server/queries/catalog"
import { calculatePrice } from "@/lib/pricing/calculate"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { generatePixPayload } from "@/lib/pix"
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

export async function createOrderAction(
  state: WizardState,
  customerData: CustomerData
) {
  try {
    const catalog = await getFullCatalog()

    // 1. Validar e Recalcular Preço no Servidor
    const pricing = calculatePrice(state, catalog)

    if (!state.productId) {
      throw new Error("Produto não selecionado")
    }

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

    // Preparar extras como JSONB
    const extras = state.extras.map((extraId) => {
      const extra = catalog.extras.find((e) => e.id === extraId)
      return {
        id: extraId,
        price: extra?.price ?? 0,
      }
    })

    // 3. Chamar a RPC para criar o pedido e descontar estoque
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
      p_customer_id: customerId // Novo parâmetro vinculado
    }

    const { data, error } = await supabase.rpc("create_order_with_stock_check", payload as never)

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
    const { data: order } = await createAdminClient()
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
