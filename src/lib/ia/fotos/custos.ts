/**
 * Custos e cota da edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md,
 * §5.7, ponto 1, e §5.8). Funções puras.
 *
 * Três valores diferentes, que não se confundem:
 *   - a RESERVA: o valor separado na cota antes de cada envio. Fica contabilizado
 *     enquanto a chamada está em andamento e, no fim, nas que não trazem o uso
 *     (incertas, recusadas, concluídas sem uso): é o pior caso, para a conta nunca
 *     ficar abaixo do que pode ter sido cobrado;
 *   - o CUSTO EFETIVO: calculado no servidor pelo uso que o provedor devolveu e
 *     pelos preços abaixo. É o que a cota soma nas concluídas;
 *   - a COBRANÇA OFICIAL: a do painel da OpenAI, conferida à mão (§5.7).
 *
 * A reserva subiu de US$ 0,10 para US$ 0,12 (ressalva 2 da Ana, 2026-12-29): com as
 * instruções no tamanho máximo, o pior caso estrito passa de US$ 0,10 (conta em
 * piorCasoDaGeracao); com US$ 0,12, ele fica coberto com folga, e as 40 gerações
 * típicas (cerca de US$ 0,066 cada) continuam cabendo nos US$ 3.
 */

/** Preços em US$ por 1 milhão de tokens (Standard, sem lote; conferidos em 2026-12-27). */
export const PRECOS = { textoEntrada: 5, imagemEntrada: 8, imagemSaida: 30 } as const

/** A saída é sempre 1024×1024 em qualidade alta: 1.756 tokens publicados (medidos nas 11 chamadas da prova). */
export const TOKENS_DE_SAIDA = 1756

export const RESERVA_POR_GERACAO = 0.12
export const COTA_MENSAL = { geracoes: 40, dolares: 3 } as const

const porMilhao = (tokens: number, preco: number) => (tokens * preco) / 1_000_000

export type Uso = {
  input_tokens?: unknown
  output_tokens?: unknown
  total_tokens?: unknown
  input_tokens_details?: { text_tokens?: unknown; image_tokens?: unknown } | null
}

const tokens = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null)

/**
 * O custo efetivo de uma chamada concluída, pelo uso da resposta, ou null quando o uso
 * não permite calcular com segurança: aí vale a reserva (o banco soma a reserva nas
 * concluídas sem custo efetivo), e a conta nunca fica abaixo do que pode ter sido cobrado.
 *
 *   - null: sem o uso; entrada ou saída ausentes, inválidas ou zeradas (uma geração
 *     concluída sempre tem as duas); ou o total diferente da soma delas;
 *   - o detalhe da entrada só vale completo e coerente (texto + imagem = entrada). Sem
 *     ele, parcial ou incoerente, toda a entrada é cobrada como imagem, a mais cara, pelo
 *     maior número que o uso indica;
 *   - o desconto de entrada em cache é ignorado (a conta fica por cima).
 */
export function custoDoUso(uso: Uso | null | undefined): number | null {
  if (!uso || typeof uso !== "object") return null
  const entrada = tokens(uso.input_tokens)
  const saida = tokens(uso.output_tokens)
  if (!entrada || !saida) return null
  if (uso.total_tokens !== undefined && tokens(uso.total_tokens) !== entrada + saida) return null
  const det = uso.input_tokens_details && typeof uso.input_tokens_details === "object" ? uso.input_tokens_details : null
  const texto = tokens(det?.text_tokens)
  const imagem = tokens(det?.image_tokens)
  const doEntrada = texto !== null && imagem !== null && texto + imagem === entrada
    ? porMilhao(texto, PRECOS.textoEntrada) + porMilhao(imagem, PRECOS.imagemEntrada)
    : porMilhao(Math.max(entrada, (texto ?? 0) + (imagem ?? 0)), PRECOS.imagemEntrada)
  return doEntrada + porMilhao(saida, PRECOS.imagemSaida)
}

/**
 * Os tokens da foto de entrada pela regra de blocos de 32 px (coincide com as medidas
 * da prova, §5.7). Sem o limite de 1.536 blocos, para a conta ficar por cima.
 */
export const tokensDaFoto = (largura: number, altura: number) => Math.ceil(largura / 32) * Math.ceil(altura / 32)

/**
 * O pior caso de uma geração: o texto pelo número de bytes do pedido (num tokenizador
 * por bytes, cada token tem pelo menos um byte), a foto no maior tamanho que o preparo
 * permite e a saída publicada.
 */
export function piorCasoDaGeracao({ bytesDoTexto, ladoMaximoDaFoto }: { bytesDoTexto: number; ladoMaximoDaFoto: number }): number {
  return (
    porMilhao(bytesDoTexto, PRECOS.textoEntrada) +
    porMilhao(tokensDaFoto(ladoMaximoDaFoto, ladoMaximoDaFoto), PRECOS.imagemEntrada) +
    porMilhao(TOKENS_DE_SAIDA, PRECOS.imagemSaida)
  )
}

/** O resumo do mês, como o banco devolve (ia_resumo_do_mes). */
export type ResumoDoMes = { geracoes: number; comprometido: number; em_andamento: boolean; revisao_pendente: boolean }

export type Cota = {
  disponiveis: number
  limite: number
  usadas: number
  /** Por que acabou, quando acabou: o número, os dólares ou a revisão de uma chamada acima da reserva. */
  motivo: "geracoes" | "dolares" | "revisao" | null
  emAndamento: boolean
}

/**
 * As gerações disponíveis, um número só para os dois limites (§5.7, ponto 5): o que
 * sobra do número de gerações, enquanto os dólares cobrirem mais uma reserva; quando
 * não cobrem, zero, com o motivo. É a mesma regra com que ia_reservar recusa.
 *
 * Correção do desenho anterior (2026-12-29): dividir o que sobra em dólares pela
 * reserva supunha que cada geração futura custaria a reserva inteira; com o custo
 * típico (cerca de US$ 0,066), a tela mostraria 22 de 40 depois de só 4 gerações.
 */
export function cotaDoMes(resumo: ResumoDoMes, cota: { geracoes: number; dolares: number } = COTA_MENSAL, reserva: number = RESERVA_POR_GERACAO): Cota {
  const usadas = Math.max(0, Math.trunc(Number(resumo.geracoes) || 0))
  const comprometido = Math.max(0, Number(resumo.comprometido) || 0)
  const base = { limite: cota.geracoes, usadas, emAndamento: !!resumo.em_andamento }
  if (resumo.revisao_pendente) return { ...base, disponiveis: 0, motivo: "revisao" }
  const porNumero = Math.max(0, cota.geracoes - usadas)
  if (porNumero === 0) return { ...base, disponiveis: 0, motivo: "geracoes" }
  if (comprometido + reserva > cota.dolares + 1e-9) return { ...base, disponiveis: 0, motivo: "dolares" }
  return { ...base, disponiveis: porNumero, motivo: null }
}
