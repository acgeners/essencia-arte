/**
 * Mensagens do catálogo no painel (COE-32, validação de 2026-12-15). As
 * restrições continuam no banco (produto com pedido não sai; categoria com
 * produto não sai, COE-31; nomes únicos; prazos válidos); aqui só se traduz a
 * recusa para quem usa o painel, sem o texto técnico do banco em inglês. O
 * detalhe técnico vai para o log do servidor, sem dados pessoais.
 */
import type { ErroBanco } from "@/lib/supabase/erros"

export type OperacaoCatalogo =
  | "excluir_produto"
  | "excluir_categoria"
  | "salvar_produto"
  | "salvar_categoria"
  | "salvar_opcao"
  | "vincular_opcoes"
  | "salvar_estoque"

export const CATEGORIA_COM_PRODUTOS =
  "Esta categoria tem produtos. Mova-os para outra categoria ou exclua-os antes. Nada foi alterado."
export const PRODUTO_COM_PEDIDOS =
  "Este produto já tem pedidos e não pode ser excluído: o histórico dos pedidos depende dele. Nada foi alterado."

const NADA_ALTERADO: Record<OperacaoCatalogo, string> = {
  excluir_produto: "Não foi possível excluir o produto agora. Nada foi alterado; tente de novo em instantes.",
  excluir_categoria: "Não foi possível excluir a categoria agora. Nada foi alterado; tente de novo em instantes.",
  salvar_produto: "Não foi possível salvar o produto agora. Nada foi alterado; tente de novo em instantes.",
  salvar_categoria: "Não foi possível salvar a categoria agora. Nada foi alterado; tente de novo em instantes.",
  salvar_opcao: "Não foi possível salvar a opção agora. Nada foi alterado; tente de novo em instantes.",
  vincular_opcoes: "Não foi possível atualizar os produtos desta opção agora. Tente de novo em instantes.",
  salvar_estoque: "Não foi possível atualizar o estoque agora. Nada foi alterado; tente de novo em instantes.",
}

/** A recusa do banco, numa frase para o painel. */
export function mensagemDoCatalogo(erro: ErroBanco | null | undefined, operacao: OperacaoCatalogo): string {
  const codigo = typeof erro?.code === "string" ? erro.code : ""
  console.error(`catálogo (${operacao}):`, codigo || "sem código")
  switch (codigo) {
    case "23503": // chave estrangeira
      if (operacao === "excluir_produto") return PRODUTO_COM_PEDIDOS
      if (operacao === "excluir_categoria") return CATEGORIA_COM_PRODUTOS
      if (operacao === "salvar_produto") return "A categoria ou uma opção escolhida não existe mais. Atualize a página e escolha de novo. Nada foi alterado."
      return "Um item relacionado não existe mais. Atualize a página e tente de novo. Nada foi alterado."
    case "23505": // único
      if (operacao === "salvar_categoria") return "Já existe uma categoria com esse nome. Nada foi alterado."
      if (operacao === "salvar_opcao") return "Já existe uma opção igual. Nada foi alterado."
      return "Já existe um item igual. Nada foi alterado."
    case "23514": { // regra de valor (CHECK)
      // COE-36: a restrição de preço tem nome próprio; o resto é prazo.
      const preco = /base_price|price_valido|preco/i.test(`${erro?.message ?? ""} ${erro?.details ?? ""}`)
      if (preco) return "Preço inválido: o do produto tem de ser maior que zero, o da opção não pode ser negativo, e os dois vão até R$ 99.999,99. Nada foi alterado."
      if (operacao === "salvar_produto") return "Prazo inválido: o mínimo deve ser maior que zero e não pode passar do máximo. Nada foi alterado."
      if (operacao === "salvar_estoque") return "Quantidade inválida: o estoque não pode ser negativo. Nada foi alterado."
      return "Algum valor está fora do permitido. Nada foi alterado."
    }
    case "22P02":
    case "22003":
      return "Algum valor está em formato inválido. Confira os campos. Nada foi alterado."
    case "42501":
      return "Sem permissão para esta operação. Entre de novo como administradora."
    default:
      return NADA_ALTERADO[operacao]
  }
}
