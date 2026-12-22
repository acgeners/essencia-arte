// Catálogo fictício para os testes, no formato de getFullCatalog(). Nomes,
// preços e ids são inventados; a estrutura imita a da loja. Bloco F: cada opção
// lista os produtos vinculados (sem vínculo, nenhum produto: T4), e cada produto
// tem a configuração inicial da personalização.
import type { FullCatalog } from "@/server/queries/catalog"
import type { Configuracao } from "@/lib/montagem/configuracao"
import type { OpcaoDoCatalogo, Respostas } from "@/lib/montagem/motor"
import type { PecaDaSacola } from "@/lib/montagem/peca"
import { EMPTY_DELIVERY, type Delivery } from "@/lib/delivery"

export const ID = {
  caneta: "00000000-0000-4000-8000-000000000001",
  chaveiro: "00000000-0000-4000-8000-000000000002",
  /** Produto sem nenhum vínculo (nem cores): a configuração inicial não se conclui nele. */
  semVinculos: "00000000-0000-4000-8000-000000000003",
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

const todos: string[] = [ID.caneta, ID.chaveiro]

/**
 * A configuração inicial do bloco F (a mesma de public.personalizacao_padrao), com
 * ids fixos por produto: cores (1 a 2), glitter, cor do tassel (com glitter), nome
 * (15 caracteres, R$ 2) e adicionais. O que cada produto oferece vem dos vínculos.
 */
export function configuracaoPadrao(prefixo: string): Configuracao {
  const id = (n: number) => `${prefixo}-0000-4000-8000-00000000000${n}`
  return {
    formato: 1,
    versao: 1,
    campos: [
      { id: id(1), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true, legado: "cores" },
      { id: id(2), tipo: "escolha", rotulo: "Glitter", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true, legado: "glitter" },
      { id: id(3), tipo: "escolha", rotulo: "Cor do tassel", origem: { biblioteca: "tassel_color" }, min: 0, max: 1, ativo: true, legado: "cor_tassel",
        condicao: { campo: id(2), operador: "preenchido" } },
      { id: id(4), tipo: "texto", rotulo: "Nome personalizado", obrigatorio: false, limite: 15, preco: 2, ativo: true, legado: "nome" },
      { id: id(5), tipo: "escolha", rotulo: "Adicionais", origem: { biblioteca: "extra" }, min: 0, max: null, ativo: true, legado: "adicionais" },
    ],
  }
}
/** Ids dos campos da configuração padrão da caneta (para montar respostas). */
export const CAMPO = { cores: "cccccccc-0000-4000-8000-000000000001", glitter: "cccccccc-0000-4000-8000-000000000002",
  tassel: "cccccccc-0000-4000-8000-000000000003", nome: "cccccccc-0000-4000-8000-000000000004", adicionais: "cccccccc-0000-4000-8000-000000000005" }

const opcao = (id: string, name: string, type: string, price: number, allowedProducts: string[], over: Partial<OpcaoDoCatalogo> = {}): OpcaoDoCatalogo =>
  ({ id, name, type, price, isTangible: false, inStock: true, corHex: null, allowedProducts, ...over })

export const catalogo: FullCatalog = {
  versaoCatalogo: 1,
  categories: [
    { id: "c1", slug: "canetas", name: "Canetas" },
    { id: "c2", slug: "chaveiros", name: "Chaveiros" },
  ],
  products: [
    { id: ID.caneta, name: "Caneta Teste", basePrice: 12, productionDaysMin: 3, productionDaysMax: 5, images: [], categorySlug: "canetas",
      personalizacao: configuracaoPadrao("cccccccc"), descricao: "" },
    { id: ID.chaveiro, name: "Chaveiro Teste", basePrice: 15.5, productionDaysMin: 4, productionDaysMax: 7, images: [], categorySlug: "chaveiros",
      personalizacao: configuracaoPadrao("dddddddd"), descricao: "" },
    { id: ID.semVinculos, name: "Marcador Teste", basePrice: 8, productionDaysMin: 2, productionDaysMax: 3, images: [], categorySlug: "chaveiros",
      personalizacao: configuracaoPadrao("aaaaaaaa"), descricao: "" },
  ],
  opcoes: [
    opcao(ID.corRosa, "Rosa", "color", 0, todos),
    opcao(ID.corAzul, "Azul", "color", 0, todos),
    opcao(ID.corSoChaveiro, "Dourado", "color", 0, [ID.chaveiro]),
    opcao(ID.glitterPrata, "Prata", "glitter", 0, todos),
    opcao(ID.tasselBranco, "Branco", "tassel_color", 0, todos),
    opcao(ID.pompom, "Pompom", "extra", 3, todos, { isTangible: true }),
    opcao(ID.folhaOuro, "Folha de ouro", "extra", 4.25, todos, { isTangible: true }),
    opcao(ID.extraSoChaveiro, "Argola extra", "extra", 2, [ID.chaveiro], { isTangible: true }),
  ],
  shippingOptions: [
    { id: ID.pac, name: "PAC", price: 0, allowedProducts: todos },
    { id: ID.sedex, name: "SEDEX", price: 0, allowedProducts: todos },
    { id: ID.retirada, name: "Retirada", price: 0, allowedProducts: todos },
    { id: ID.transportadora, name: "Transportadora", price: 0, allowedProducts: todos },
  ],
}

export const formasDeEnvio = catalogo.shippingOptions.map(({ id, name, price }) => ({ id, name, price }))

/**
 * Uma peça montada ANTES do bloco F (campos fixos), como as sacolas antigas: o
 * servidor a converte pela configuração do produto (src/lib/montagem/legado.ts).
 */
export function peca(over: {
  productId?: string
  primaryId?: string | null
  secondaryId?: string | null
  glitterId?: string | null
  tasselColorId?: string | null
  extras?: string[]
  nome?: string | null
} = {}): PecaDaSacola {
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

/** Uma peça montada no bloco F: respostas por campo (da caneta, por padrão). */
export function pecaNova(respostas: Respostas, productId: string = ID.caneta): PecaDaSacola {
  return { step: 3, categorySlug: "canetas", productId, modelId: null, respostas, idempotencyKey: "teste", productDrafts: {}, hasHydrated: true }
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
