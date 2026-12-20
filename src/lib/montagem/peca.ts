/**
 * Uma peça da montagem ou da sacola avaliada contra o catálogo (bloco F): o mesmo
 * caminho na tela (preço, o que falta), no servidor (validação e instantâneo) e na
 * simulação da demonstração.
 *
 * A peça pode ser nova (`respostas`) ou de antes do bloco F (campos fixos): esta é
 * convertida na memória pela configuração atual do produto (legado.ts).
 */

import type { FullCatalog } from "@/server/queries/catalog"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { ehPecaLegada, respostasDoLegado, type PecaLegada } from "@/lib/montagem/legado"
import {
  formatoConhecido,
  instantaneo,
  precoDaPeca,
  problemasDaPeca,
  resolver,
  type Instantaneo,
  type OpcaoDoCatalogo,
  type PrecoDaPeca,
  type ProblemaDoCampo,
  type Resolucao,
  type Respostas,
} from "@/lib/montagem/motor"

/** A peça como a montagem nova a guarda. */
export interface PecaNova {
  productId: string | null
  respostas: Respostas
}

/** Uma peça da sacola: nova ou de antes do bloco F. */
export type PecaDaSacola = (PecaNova | PecaLegada) & Record<string, unknown>

type Produto = FullCatalog["products"][number]

const opcoesPorCatalogo = new WeakMap<object, Map<string, OpcaoDoCatalogo>>()

/** As opções da biblioteca por id (uma vez por catálogo). */
export function opcoesDoCatalogo(catalog: Pick<FullCatalog, "opcoes">): Map<string, OpcaoDoCatalogo> {
  let m = opcoesPorCatalogo.get(catalog)
  if (!m) {
    m = new Map(catalog.opcoes.map((o) => [o.id, o]))
    opcoesPorCatalogo.set(catalog, m)
  }
  return m
}

export type Avaliacao =
  | {
      ok: true
      produto: Produto
      config: Configuracao
      respostas: Respostas
      resolucao: Resolucao
      preco: PrecoDaPeca
      /** Vazio = a peça pode seguir. */
      problemas: ProblemaDoCampo[]
      legado: boolean
    }
  | { ok: false; mensagem: string; produto: Produto | null }

export const PRODUTO_INDISPONIVEL = "Este produto está indisponível no momento."
/**
 * Onda 3: a peça de um produto que não está na loja (arquivado, rascunho ou
 * excluído), como numa sacola antiga. A mesma frase para os três: a loja não
 * conta se o produto existe fora dela.
 */
export const PRODUTO_FORA_DA_LOJA = "Este produto não está mais disponível. Remova-o da sacola para continuar."

/**
 * Avalia a peça. `estrito` (servidor): resposta a campo desconhecido, que não se
 * aplica ou fora da lista é problema (a sacola mudou ou ficou para trás: D2).
 * `conferirEstoque` (tela): escolha esgotada é problema; no servidor, o banco
 * confere sob trava (EA002).
 */
export function avaliarPeca(
  peca: unknown,
  catalog: Pick<FullCatalog, "products" | "opcoes">,
  { estrito = false, conferirEstoque = false }: { estrito?: boolean; conferirEstoque?: boolean } = {}
): Avaliacao {
  const productId = (peca as { productId?: unknown } | null)?.productId
  const produto = typeof productId === "string" ? catalog.products.find((p) => p.id === productId) ?? null : null
  if (!produto) return { ok: false, mensagem: PRODUTO_FORA_DA_LOJA, produto: null }
  const config = produto.personalizacao
  if (!formatoConhecido(config)) return { ok: false, mensagem: PRODUTO_INDISPONIVEL, produto }

  const legado = ehPecaLegada(peca)
  let respostas: Respostas
  if (legado) {
    const conv = respostasDoLegado(peca as PecaLegada, config)
    if (!conv.ok) return { ok: false, mensagem: conv.mensagem, produto }
    respostas = conv.respostas
  } else {
    const r = (peca as { respostas?: unknown }).respostas
    respostas = r && typeof r === "object" && !Array.isArray(r) ? (r as Respostas) : {}
  }

  const opcoes = opcoesDoCatalogo(catalog)
  const problemas = problemasDaPeca(config, produto.id, opcoes, respostas, { estrito, conferirEstoque })
  const resolucao = resolver(config, produto.id, opcoes, respostas)
  return { ok: true, produto, config, respostas, resolucao, preco: precoDaPeca(produto.basePrice, resolucao), problemas, legado }
}

/** O instantâneo de uma peça avaliada sem problemas (o servidor o manda ao banco). */
export function instantaneoDaPeca(a: Extract<Avaliacao, { ok: true }>, catalogoVersao: number): Instantaneo {
  return instantaneo(a.config, { id: a.produto.id, nome: a.produto.name, precoBase: a.produto.basePrice }, a.resolucao, catalogoVersao)
}

export interface LinhaDoResumo {
  campo: string
  rotulo: string
  /** O que foi escolhido ou escrito (com mais de uma escolha, na ordem: 1ª, 2ª...). */
  detalhe: string
  centavos: number
}

/** O resumo da peça: os campos respondidos, na ordem da configuração. */
export function linhasDoResumo(a: Extract<Avaliacao, { ok: true }>): LinhaDoResumo[] {
  const linhas: LinhaDoResumo[] = []
  for (const rc of a.resolucao.campos) {
    const r = a.resolucao.efetivas[rc.campo.id]
    if (!rc.aplicavel || !r) continue
    const centavos = a.preco.porCampo.find((x) => x.campo === rc.campo.id)?.centavos ?? 0
    if (rc.campo.tipo === "texto") {
      if (r.texto) linhas.push({ campo: rc.campo.id, rotulo: rc.campo.rotulo, detalhe: r.texto, centavos })
      continue
    }
    const nomes = (r.escolhas ?? []).map((id) => rc.escolhas.find((e) => e.id === id)?.rotulo).filter((x): x is string => !!x)
    if (nomes.length === 0) continue
    const detalhe = nomes.length > 1 ? nomes.map((n, i) => `${n} (${i + 1}ª)`).join(", ") : nomes[0]!
    linhas.push({ campo: rc.campo.id, rotulo: rc.campo.rotulo, detalhe, centavos })
  }
  return linhas
}
