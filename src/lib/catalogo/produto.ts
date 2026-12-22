/**
 * Campos obrigatórios do produto (onda 1b, item 4), conferidos do mesmo jeito na
 * tela (mensagem em cada campo) e no servidor (antes do banco):
 *   - nome, sem contar espaços (antes, "   " passava);
 *   - preço base maior que zero (COE-36, `lerPreco`);
 *   - prazos inteiros em dias úteis: mínimo a partir de 1, máximo igual ou maior
 *     (antes, o servidor truncava "3,5" para 3);
 *   - categoria.
 * Imagens e personalização não são exigidas no cadastro. A imagem passa a ser
 * exigida para publicar (onda 3, decisão da Ana); a entrega por produto não tem
 * efeito na loja (COE-13) e não é exigida.
 *
 * A descrição (2026-12-22) é opcional: texto simples, até 1.000 caracteres (a
 * mesma regra do banco, products.descricao), com as quebras de linha normalizadas.
 */
import { lerPreco } from "./preco"

export type CampoDoProduto = "nome" | "preco" | "prazoMinimo" | "prazoMaximo" | "categoria" | "descricao"

/** Ordem dos campos na tela (o foco vai para o primeiro com erro). */
export const CAMPOS_DO_PRODUTO: readonly CampoDoProduto[] = ["nome", "preco", "prazoMinimo", "prazoMaximo", "categoria", "descricao"]

/** A descrição é opcional: sem ela, o produto fica sem descrição. */
export type EntradaDoProduto = Record<Exclude<CampoDoProduto, "descricao">, unknown> & { descricao?: unknown }

export const DESCRICAO_MAXIMA = 1000

/**
 * A descrição como o banco a guarda: quebras de linha "\n" (também as de outros
 * sistemas e os separadores U+2028/U+2029), sem caracteres de controle, sem
 * espaços nas pontas das linhas e do texto, e no máximo uma linha em branco
 * seguida. O tamanho é contado em caracteres, como no Postgres (char_length).
 */
export function normalizarDescricao(v: unknown): string {
  if (typeof v !== "string") return ""
  return v
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    // Os caracteres de controle saem (menos a quebra de linha).
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .split("\n")
    .map((linha) => linha.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Caracteres da descrição como o Postgres conta (pontos de código, não UTF-16). */
export const tamanhoDaDescricao = (t: string) => Array.from(t).length

export type DadosDoProdutoValidos = {
  name: string
  base_price: number
  production_days_min: number
  production_days_max: number
  category_id: string
  descricao: string
}

export type ValidacaoDoProduto =
  | { ok: true; dados: DadosDoProdutoValidos }
  | { ok: false; erros: Partial<Record<CampoDoProduto, string>> }

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "")
const diasInteiros = (v: unknown): number | null => {
  const t = texto(v)
  return /^\d{1,4}$/.test(t) ? Number(t) : null
}

export function validarProduto(e: EntradaDoProduto): ValidacaoDoProduto {
  const erros: Partial<Record<CampoDoProduto, string>> = {}
  const name = texto(e.nome)
  if (!name) erros.nome = "Dê um nome ao produto."

  const preco = lerPreco(e.preco, { permiteZero: false })
  if (!preco.ok) erros.preco = preco.erro.replace(/ Nada foi alterado\.$/, "")

  const minimo = diasInteiros(e.prazoMinimo)
  if (minimo === null || minimo < 1) erros.prazoMinimo = "Prazo mínimo: um número inteiro de dias úteis, a partir de 1."
  const maximo = diasInteiros(e.prazoMaximo)
  if (maximo === null || maximo < 1 || (minimo !== null && minimo >= 1 && maximo < minimo)) {
    erros.prazoMaximo = "Prazo máximo: um número inteiro de dias úteis, igual ou maior que o mínimo."
  }

  const categoria = texto(e.categoria)
  if (!categoria) erros.categoria = "Escolha a categoria."

  const descricao = normalizarDescricao(e.descricao)
  const tamanho = tamanhoDaDescricao(descricao)
  if (tamanho > DESCRICAO_MAXIMA) erros.descricao = `A descrição pode ter até 1.000 caracteres (tem ${tamanho.toLocaleString("pt-BR")}).`

  if (Object.keys(erros).length > 0) return { ok: false, erros }
  return {
    ok: true,
    dados: {
      name, base_price: (preco as { valor: number }).valor, production_days_min: minimo!, production_days_max: maximo!, category_id: categoria, descricao,
    },
  }
}

/** Uma mensagem para o servidor devolver (os campos, na ordem da tela). */
export function mensagemDosErros(erros: Partial<Record<CampoDoProduto, string>>): string {
  const lista = CAMPOS_DO_PRODUTO.flatMap((c) => (erros[c] ? [erros[c]] : []))
  return `${lista.join(" ")} Nada foi alterado.`
}
