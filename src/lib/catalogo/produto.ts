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
 */
import { lerPreco } from "./preco"

export type CampoDoProduto = "nome" | "preco" | "prazoMinimo" | "prazoMaximo" | "categoria"

/** Ordem dos campos na tela (o foco vai para o primeiro com erro). */
export const CAMPOS_DO_PRODUTO: readonly CampoDoProduto[] = ["nome", "preco", "prazoMinimo", "prazoMaximo", "categoria"]

export type EntradaDoProduto = Record<CampoDoProduto, unknown>

export type DadosDoProdutoValidos = {
  name: string
  base_price: number
  production_days_min: number
  production_days_max: number
  category_id: string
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

  if (Object.keys(erros).length > 0) return { ok: false, erros }
  return {
    ok: true,
    dados: { name, base_price: (preco as { valor: number }).valor, production_days_min: minimo!, production_days_max: maximo!, category_id: categoria },
  }
}

/** Uma mensagem para o servidor devolver (os campos, na ordem da tela). */
export function mensagemDosErros(erros: Partial<Record<CampoDoProduto, string>>): string {
  const lista = CAMPOS_DO_PRODUTO.flatMap((c) => (erros[c] ? [erros[c]] : []))
  return `${lista.join(" ")} Nada foi alterado.`
}
