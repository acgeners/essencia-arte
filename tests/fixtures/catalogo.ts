// Catálogo fictício para os testes, no formato de getFullCatalog(). Nomes,
// preços e ids são inventados; a estrutura imita a da loja (opção sem produtos
// vinculados vale para todos; opção com vínculos, só para os listados).
import type { FullCatalog } from "@/server/queries/catalog"
import type { WizardState } from "@/stores/wizard-store"
import { EMPTY_DELIVERY, type Delivery } from "@/lib/delivery"

export const ID = {
  caneta: "00000000-0000-4000-8000-000000000001",
  chaveiro: "00000000-0000-4000-8000-000000000002",
  corRosa: "00000000-0000-4000-8000-000000000011",
  corAzul: "00000000-0000-4000-8000-000000000012",
  corSoChaveiro: "00000000-0000-4000-8000-000000000013",
  glitterPrata: "00000000-0000-4000-8000-000000000021",
  tasselBranco: "00000000-0000-4000-8000-000000000031",
  pompom: "00000000-0000-4000-8000-000000000041",
  folhaOuro: "00000000-0000-4000-8000-000000000042",
  extraSoChaveiro: "00000000-0000-4000-8000-000000000043",
  pac: "00000000-0000-4000-8000-000000000051",
  sedex: "00000000-0000-4000-8000-000000000052",
  retirada: "00000000-0000-4000-8000-000000000053",
  transportadora: "00000000-0000-4000-8000-000000000054",
} as const

const todos: string[] = []

export const catalogo: FullCatalog = {
  versaoCatalogo: 1,
  categories: [
    { id: "c1", slug: "canetas", name: "Canetas" },
    { id: "c2", slug: "chaveiros", name: "Chaveiros" },
  ],
  products: [
    { id: ID.caneta, name: "Caneta Teste", basePrice: 12, productionDaysMin: 3, productionDaysMax: 5, images: [], categorySlug: "canetas" },
    { id: ID.chaveiro, name: "Chaveiro Teste", basePrice: 15.5, productionDaysMin: 4, productionDaysMax: 7, images: [], categorySlug: "chaveiros" },
  ],
  colors: [
    { id: ID.corRosa, name: "Rosa", price: 0, allowedProducts: todos, inStock: true },
    { id: ID.corAzul, name: "Azul", price: 0, allowedProducts: todos, inStock: true },
    { id: ID.corSoChaveiro, name: "Dourado", price: 0, allowedProducts: [ID.chaveiro], inStock: true },
  ],
  glitters: [{ id: ID.glitterPrata, name: "Prata", price: 0, allowedProducts: todos, inStock: true }],
  tasselColors: [{ id: ID.tasselBranco, name: "Branco", price: 0, allowedProducts: todos, inStock: true }],
  extras: [
    { id: ID.pompom, name: "Pompom", price: 3, allowedProducts: todos, inStock: true },
    { id: ID.folhaOuro, name: "Folha de ouro", price: 4.25, allowedProducts: todos, inStock: true },
    { id: ID.extraSoChaveiro, name: "Argola extra", price: 2, allowedProducts: [ID.chaveiro], inStock: true },
  ],
  shippingOptions: [
    { id: ID.pac, name: "PAC", price: 0, allowedProducts: todos },
    { id: ID.sedex, name: "SEDEX", price: 0, allowedProducts: todos },
    { id: ID.retirada, name: "Retirada", price: 0, allowedProducts: todos },
    { id: ID.transportadora, name: "Transportadora", price: 0, allowedProducts: todos },
  ],
}

export const formasDeEnvio = catalogo.shippingOptions.map(({ id, name, price }) => ({ id, name, price }))

/** Uma peça montada no wizard. */
export function peca(over: {
  productId?: string
  primaryId?: string | null
  secondaryId?: string | null
  glitterId?: string | null
  tasselColorId?: string | null
  extras?: string[]
  nome?: string | null
} = {}): WizardState {
  return {
    step: 3,
    categorySlug: "canetas",
    productId: over.productId ?? ID.caneta,
    modelId: null,
    personalization: { enabled: over.nome != null, name: over.nome ?? "" },
    colors: {
      primaryId: over.primaryId === undefined ? ID.corRosa : over.primaryId,
      secondaryEnabled: !!over.secondaryId,
      secondaryId: over.secondaryId ?? null,
    },
    glitter: {
      enabled: !!(over.glitterId || over.tasselColorId),
      glitterId: over.glitterId ?? null,
      tasselColorId: over.tasselColorId ?? null,
    },
    extras: over.extras ?? [],
    packaging: { type: "self", optionId: null, message: "" },
    idempotencyKey: "teste",
    productDrafts: {},
    hasHydrated: true,
  }
}

/** Entrega pelos Correios com endereço completo (Paulínia/SP, perto da loja). */
export function entregaCorreios({ numero, ...over }: Partial<Delivery> & { numero?: string } = {}): Delivery {
  return {
    ...EMPTY_DELIVERY,
    type: "correios",
    shippingOptionId: ID.pac,
    cep: "13140735",
    address: {
      street: " Rua das Flores ",
      number: numero ?? "12",
      complement: "",
      district: "Centro",
      city: "Paulínia",
      state: "SP",
    },
    ...over,
  }
}

export const retirada: Delivery = { ...EMPTY_DELIVERY, type: "pickup", shippingOptionId: ID.retirada }
