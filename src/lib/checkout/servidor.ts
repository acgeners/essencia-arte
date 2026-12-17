/**
 * Regras da compra que rodam só no servidor (item 38): identificação pelas
 * linhas da sacola, resumo do conteúdo, código do pedido e validação das peças
 * contra o catálogo. Tudo o que vem do navegador passa por aqui antes do banco.
 */

import { createHash, randomBytes } from "node:crypto"
import type { DadosCliente, EntradaCompra } from "@/lib/checkout/tipos"
import { MAX_ITEMS_PER_ORDER } from "@/lib/delivery"
import type { FullCatalog } from "@/server/queries/catalog"
import { conteudoDaCompra } from "@/lib/checkout/conteudo"
import { avaliarPeca } from "@/lib/montagem/peca"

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

/** O resumo da compra (orders.conteudo_hash): versão 1 para peças de antes, 2 para as novas (§4.5). */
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
 * Confere uma peça contra o catálogo e a configuração do produto (bloco F; motor
 * estrito). O servidor é o único caminho para criar pedidos (S3): nada do
 * navegador é aceito sem passar por aqui. Peça de antes do bloco F é convertida
 * na memória. Devolve a mensagem do problema (a peça é indicada para revisão, D2), ou null.
 */
export function problemaDaPeca(peca: unknown, catalog: FullCatalog): string | null {
  const a = avaliarPeca(peca, catalog, { estrito: true })
  if (!a.ok) return a.mensagem
  const p = a.problemas[0]
  return p ? `Uma peça da sacola precisa de revisão: ${p.mensagem}` : null
}
