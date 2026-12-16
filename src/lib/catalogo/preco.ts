/**
 * COE-36: preço do catálogo lido de um jeito só, na tela e no servidor. Antes,
 * `parseFloat` aceitava "12abc" (virava 12), negativo e, na opção, transformava
 * texto inválido em zero sem avisar. O banco também confere
 * (migration 20261220000000): produto maior que zero, opção maior ou igual a
 * zero, os dois até PRECO_MAXIMO e nunca NaN.
 */

export const PRECO_MAXIMO = 99999.99

export type LeituraDePreco = { ok: true; valor: number } | { ok: false; erro: string }

/** Até 5 dígitos inteiros e até 2 decimais, com vírgula ou ponto; sem sinal, sem milhar, sem expoente. */
const FORMATO = /^\d{1,5}(?:[.,]\d{1,2})?$/

export const PRECO_INVALIDO =
  "Preço inválido: use só números, com até duas casas decimais (ex.: 12,50). Nada foi alterado."

/**
 * Lê um preço digitado (texto do formulário) ou recebido (número).
 *   - produto: `permiteZero: false` (o preço tem de ser maior que zero);
 *   - opção: `permiteZero: true` e `vazioVale: 0` (o campo é opcional e vazio é grátis).
 * Nulo, vazio (sem `vazioVale`), NaN, infinito, negativo, expoente, milhar e
 * texto com sobra ("12abc") são recusados.
 */
export function lerPreco(
  bruto: unknown,
  opcoes: { permiteZero: boolean; vazioVale?: number }
): LeituraDePreco {
  let texto: string
  if (typeof bruto === "number") {
    if (!Number.isFinite(bruto)) return { ok: false, erro: PRECO_INVALIDO }
    texto = String(bruto)
  } else if (typeof bruto === "string") {
    texto = bruto.trim()
  } else if (bruto === null || bruto === undefined) {
    texto = ""
  } else {
    return { ok: false, erro: PRECO_INVALIDO }
  }
  if (texto === "") {
    if (opcoes.vazioVale !== undefined) return { ok: true, valor: opcoes.vazioVale }
    return { ok: false, erro: "Informe o preço. Nada foi alterado." }
  }
  if (!FORMATO.test(texto)) return { ok: false, erro: PRECO_INVALIDO }
  const [inteiro, decimais = ""] = texto.split(/[.,]/)
  const centavos = Number(inteiro) * 100 + Number(decimais.padEnd(2, "0"))
  const valor = centavos / 100
  if (!Number.isFinite(valor) || valor > PRECO_MAXIMO) {
    return { ok: false, erro: `Preço acima do permitido (até R$ ${PRECO_MAXIMO.toFixed(2).replace(".", ",")}). Nada foi alterado.` }
  }
  if (valor === 0 && !opcoes.permiteZero) return { ok: false, erro: "O preço do produto tem de ser maior que zero. Nada foi alterado." }
  return { ok: true, valor }
}

/** Mesmo padrão do servidor, para o atributo `pattern` dos campos de preço. */
export const PADRAO_PRECO = "\\d{1,5}([.,]\\d{1,2})?"
