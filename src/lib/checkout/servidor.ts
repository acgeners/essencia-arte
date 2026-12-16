/**
 * Regras da compra que rodam só no servidor (item 38): identificação pelas
 * linhas da sacola, resumo do conteúdo, código do pedido e validação das peças
 * contra o catálogo. Tudo o que vem do navegador passa por aqui antes do banco.
 */

import { ESCOLHA_INCOMPLETA, escolhasIncompletas } from "@/lib/montagem/regras"
import { createHash, randomBytes } from "node:crypto"
import type { DadosCliente, EntradaCompra } from "@/lib/checkout/tipos"
import { DEFAULT_NAME_CHAR_LIMIT } from "@/lib/constants"
import { MAX_ITEMS_PER_ORDER } from "@/lib/delivery"
import { nomePersonalizado } from "@/lib/personalizacao"
import type { FullCatalog } from "@/server/queries/catalog"
import type { WizardState } from "@/stores/wizard-store"

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function sha256(texto: string): string {
  return createHash("sha256").update(texto, "utf8").digest("hex")
}

/**
 * Resumo de uma linha da sacola: é o que o banco guarda (order_items.linha_hash).
 * O id da linha em si só existe no navegador do cliente; quem tem o resumo não
 * consegue consultar a compra (a consulta pede o id).
 */
export function linhaHash(linha: string): string {
  return sha256(`linha:${linha}`)
}

/**
 * As linhas da compra: de 1 a MAX_ITEMS_PER_ORDER ids no formato UUID, sem
 * repetição. null se o formato não servir.
 */
export function linhasDaCompra(valor: unknown): string[] | null {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > MAX_ITEMS_PER_ORDER) return null
  const linhas = valor.map((l) => (typeof l === "string" ? l.toLowerCase() : ""))
  if (linhas.some((l) => !UUID.test(l)) || new Set(linhas).size !== linhas.length) return null
  return linhas
}

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** Código do pedido (SEC-3): PED- e 8 caracteres sem I, O, 0 e 1. 256 é múltiplo de 32: sem viés. */
export function gerarCodigoPedido(): string {
  return "PED-" + Array.from(randomBytes(8), (b) => ALFABETO[b % 32]).join("")
}

/** txid do PIX: o código sem o hífen (11 caracteres, só letras e números). */
export function txidDoCodigo(codigo: string): string {
  return codigo.replace("-", "")
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const digitos = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "") : "")
const ref = (v: unknown) => (typeof v === "string" && v ? v : null)

/**
 * O conteúdo da compra como o cliente escolheu, normalizado: peças (pela linha),
 * entrega e dados de contato. SEM preços e sem o total exibido: a repetição de
 * uma compra já registrada continua sendo a mesma compra mesmo que o preço tenha
 * mudado depois (a busca pelo pedido vem antes de recalcular).
 */
export function conteudoDaCompra(entrada: Pick<EntradaCompra, "itens" | "entrega" | "cliente">): string {
  const itens = entrada.itens
    .map(({ linha, peca }) => ({
      linha: String(linha).toLowerCase(),
      produto: ref(peca?.productId),
      nome: peca ? nomePersonalizado(peca) : null,
      cor: ref(peca?.colors?.primaryId),
      cor2: peca?.colors?.secondaryEnabled ? ref(peca.colors.secondaryId) : null,
      glitter: peca?.glitter?.enabled ? ref(peca.glitter.glitterId) : null,
      borla: peca?.glitter?.enabled ? ref(peca.glitter.tasselColorId) : null,
      adicionais: (Array.isArray(peca?.extras) ? peca.extras : []).map(String).sort(),
    }))
    .sort((a, b) => (a.linha < b.linha ? -1 : a.linha > b.linha ? 1 : 0))
  const e = entrada.entrega
  const endereco = e?.address
    ? {
        rua: texto(e.address.street),
        numero: texto(e.address.number),
        complemento: texto(e.address.complement),
        bairro: texto(e.address.district),
        cidade: texto(e.address.city),
        uf: texto(e.address.state).toUpperCase(),
      }
    : null
  const c = entrada.cliente
  return JSON.stringify({
    v: 1,
    itens,
    entrega: { opcao: ref(e?.shippingOptionId), cep: digitos(e?.cep), endereco },
    cliente: {
      nome: texto(c?.name),
      telefone: digitos(c?.phone),
      email: texto(c?.email).toLowerCase(),
      observacoes: texto(c?.notes),
    },
  })
}

export function resumoDoConteudo(entrada: Pick<EntradaCompra, "itens" | "entrega" | "cliente">): string {
  return sha256(conteudoDaCompra(entrada))
}

/** Dados do comprador: as mesmas regras da tela. Mensagem do problema, ou null. */
export function problemaDoCliente(c: DadosCliente | undefined): string | null {
  const nome = texto(c?.name)
  if (!nome || nome.length > 120) return "Informe seu nome."
  const fone = digitos(c?.phone)
  if (fone.length < 10 || fone.length > 13) return "Telefone inválido."
  if (texto(c?.email).length > 254 || texto(c?.notes).length > 2000) return "Dados do pedido grandes demais."
  return null
}

export const ITEM_INDISPONIVEL = "Um item da sacola não está mais disponível. Remova-o e monte de novo."

/**
 * Confere uma peça contra o catálogo do banco. O servidor é o único caminho
 * para criar pedidos (S3): nada do navegador é aceito sem passar por aqui.
 */
export function problemaDaPeca(state: WizardState | undefined, catalog: FullCatalog): string | null {
  const productId = state?.productId
  if (!productId || !catalog.products.some((p) => p.id === productId)) return "Produto não encontrado."
  if (!state.colors || !state.glitter || !state.personalization) return ITEM_INDISPONIVEL

  // Mesma regra do wizard: opção sem produtos vinculados vale para todos.
  type Opt = { id: string; allowedProducts: (string | null)[] }
  const permitida = (lista: Opt[], id: string | null | undefined) => {
    const opt = lista.find((o) => o.id === id)
    return !!opt && (opt.allowedProducts.length === 0 || opt.allowedProducts.includes(productId))
  }

  // COE-24: o wizard sempre exige a cor principal; o servidor também.
  if (!state.colors.primaryId) return "Uma peça da sacola está sem a cor principal. Remova-a e monte de novo."
  if (!permitida(catalog.colors, state.colors.primaryId)) return ITEM_INDISPONIVEL
  if (state.colors.secondaryEnabled && state.colors.secondaryId && !permitida(catalog.colors, state.colors.secondaryId)) {
    return ITEM_INDISPONIVEL
  }
  if (state.glitter.enabled) {
    if (state.glitter.glitterId && !permitida(catalog.glitters, state.glitter.glitterId)) return ITEM_INDISPONIVEL
    if (state.glitter.tasselColorId && !permitida(catalog.tasselColors, state.glitter.tasselColorId)) return ITEM_INDISPONIVEL
  }
  // COE-39: mesma regra da montagem (src/lib/montagem/regras.ts).
  if (escolhasIncompletas(state).length > 0) return ESCOLHA_INCOMPLETA
  if (!Array.isArray(state.extras) || state.extras.some((id) => !permitida(catalog.extras, id))) return ITEM_INDISPONIVEL
  // COE-25: o wizard liga e desliga o adicional; repetido só vem de sacola alterada.
  if (new Set(state.extras).size !== state.extras.length) {
    return "Uma peça da sacola tem um adicional repetido. Remova-a e monte de novo."
  }
  // COE-23: o limite vale para o nome que será gravado (sem espaços nas pontas).
  if ((nomePersonalizado(state)?.length ?? 0) > DEFAULT_NAME_CHAR_LIMIT) return "Nome da personalização longo demais."
  return null
}
