/**
 * O conteúdo da compra, normalizado, para o resumo (`orders.conteudo_hash`): é o
 * que separa "a mesma compra" (repetição, devolve o pedido) de "compra sobreposta"
 * (EA001). Não é o que impede pedido duplicado: isso é a linha da sacola
 * (`linha_hash`, único). Bloco F, §4.5:
 *   - todas as peças no formato de antes: versão 1, IDÊNTICA à de antes (uma compra
 *     enviada antes da publicação e repetida depois continua a mesma compra);
 *   - senão, versão 2: cada peça no PRÓPRIO formato (campos de antes ou respostas),
 *     sem depender da configuração atual do produto (mudar a configuração entre
 *     duas tentativas não muda o resumo).
 * SEM preços e sem o total exibido: a repetição de uma compra já registrada
 * continua sendo a mesma compra mesmo que o preço tenha mudado depois.
 */

import type { EntradaCompra } from "@/lib/checkout/tipos"
import { ehPecaLegada, nomeDoLegado, type PecaLegada } from "@/lib/montagem/legado"
import { textoNormalizado, type Respostas } from "@/lib/montagem/motor"

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const digitos = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "") : "")
const ref = (v: unknown) => (typeof v === "string" && v ? v : null)

/** Uma peça de antes, como a versão 1 a descrevia (congelado: não mudar). */
function pecaV1(linha: unknown, peca: PecaLegada | undefined) {
  return {
    linha: String(linha).toLowerCase(),
    produto: ref(peca?.productId),
    nome: peca ? nomeDoLegado(peca) : null,
    cor: ref(peca?.colors?.primaryId),
    cor2: peca?.colors?.secondaryEnabled ? ref(peca.colors.secondaryId) : null,
    glitter: peca?.glitter?.enabled ? ref(peca.glitter.glitterId) : null,
    borla: peca?.glitter?.enabled ? ref(peca.glitter.tasselColorId) : null,
    adicionais: (Array.isArray(peca?.extras) ? peca.extras : []).map(String).sort(),
  }
}

/** As respostas normalizadas: campos em ordem de id; texto como fica gravado; escolhas na ordem. */
function respostasNormalizadas(r: unknown): Record<string, { texto?: string; escolhas?: string[] }> {
  const saida: Record<string, { texto?: string; escolhas?: string[] }> = {}
  if (!r || typeof r !== "object" || Array.isArray(r)) return saida
  for (const id of Object.keys(r).sort()) {
    const v = (r as Respostas)[id]
    if (!v || typeof v !== "object") continue
    if (typeof v.texto === "string") {
      const t = textoNormalizado(v.texto)
      if (t) saida[id] = { texto: t }
    } else if (Array.isArray(v.escolhas) && v.escolhas.length > 0) {
      saida[id] = { escolhas: v.escolhas.map(String) }
    }
  }
  return saida
}

function entregaECliente(entrada: Pick<EntradaCompra, "entrega" | "cliente">) {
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
  return {
    entrega: { opcao: ref(e?.shippingOptionId), cep: digitos(e?.cep), endereco },
    cliente: {
      nome: texto(c?.name),
      telefone: digitos(c?.phone),
      email: texto(c?.email).toLowerCase(),
      observacoes: texto(c?.notes),
    },
  }
}

const porLinha = <T extends { linha: string }>(a: T, b: T) => (a.linha < b.linha ? -1 : a.linha > b.linha ? 1 : 0)

export function conteudoDaCompra(entrada: Pick<EntradaCompra, "itens" | "entrega" | "cliente">): string {
  const todasAntigas = entrada.itens.every(({ peca }) => !peca || ehPecaLegada(peca))
  if (todasAntigas) {
    // Versão 1, exatamente como antes do bloco F.
    const itens = entrada.itens.map(({ linha, peca }) => pecaV1(linha, peca as PecaLegada | undefined)).sort(porLinha)
    return JSON.stringify({ v: 1, itens, ...entregaECliente(entrada) })
  }
  const itens = entrada.itens
    .map(({ linha, peca }) =>
      ehPecaLegada(peca)
        ? { formato: "antes", ...pecaV1(linha, peca) }
        : {
            linha: String(linha).toLowerCase(),
            produto: ref((peca as { productId?: unknown } | undefined)?.productId),
            respostas: respostasNormalizadas((peca as { respostas?: unknown } | undefined)?.respostas),
          }
    )
    .sort(porLinha)
  return JSON.stringify({ v: 2, itens, ...entregaECliente(entrada) })
}
