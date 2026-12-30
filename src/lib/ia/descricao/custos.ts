/**
 * Custos e cota da sugestão de descrição (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1).
 * Funções puras. Os mesmos três valores das fotos (fotos/custos.ts): a RESERVA antes
 * de cada envio, o CUSTO EFETIVO pelo uso devolvido e a COBRANÇA OFICIAL, no painel
 * da OpenAI (num projeto próprio, com limite rígido de US$ 1).
 *
 * O custo é de frações de centavo: os limites servem contra defeito ou abuso.
 */
import { SAIDA_MAXIMA } from "./pedido"

/** Preços do gpt-6-luna em US$ por 1 milhão de tokens (Standard; conferidos em 2026-12-30). */
export const PRECOS_TEXTO = { entrada: 0.1, saida: 0.5 } as const

/** O tamanho máximo do pedido (as instruções do modelo e os dados), conferido no servidor. */
export const BYTES_MAXIMOS_DO_PEDIDO = 16_384

export const RESERVA_DA_SUGESTAO = 0.003
export const COTA_DAS_SUGESTOES = { geracoes: 100, dolares: 0.5 } as const

const porMilhao = (tokens: number, preco: number) => (tokens * preco) / 1_000_000
const tokens = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null)

/**
 * O custo efetivo pelo uso da resposta, ou null quando o uso não permite calcular com
 * segurança (aí vale a reserva). A saída já inclui o raciocínio; o desconto de entrada
 * em cache é ignorado (a conta fica por cima).
 */
export function custoDoUso(uso: unknown): number | null {
  if (!uso || typeof uso !== "object") return null
  const u = uso as { input_tokens?: unknown; output_tokens?: unknown; total_tokens?: unknown }
  const entrada = tokens(u.input_tokens)
  const saida = tokens(u.output_tokens)
  if (!entrada || !saida) return null
  if (u.total_tokens !== undefined && tokens(u.total_tokens) !== entrada + saida) return null
  return porMilhao(entrada, PRECOS_TEXTO.entrada) + porMilhao(saida, PRECOS_TEXTO.saida)
}

/**
 * O pior caso de uma sugestão: o pedido inteiro contado como um token por byte (num
 * tokenizador por bytes, cada token tem pelo menos um byte) e o teto de saída.
 */
export const piorCasoDaSugestao = (bytes = BYTES_MAXIMOS_DO_PEDIDO, saida = SAIDA_MAXIMA) =>
  porMilhao(bytes, PRECOS_TEXTO.entrada) + porMilhao(saida, PRECOS_TEXTO.saida)
