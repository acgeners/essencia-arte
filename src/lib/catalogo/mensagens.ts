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
  | "mudar_situacao"
  | "salvar_padrao"
  | "seguir_padrao"

export const CATEGORIA_COM_PRODUTOS =
  "Esta categoria tem produtos (contando rascunhos e arquivados). Mova-os para outra categoria ou exclua-os antes. Nada foi alterado."
/** Bloco F: a opção é material de uma escolha ou está numa condição da personalização de um produto. */
export const OPCAO_EM_USO =
  "Esta opção é usada na personalização de um produto (como material ou numa condição). Ajuste a personalização antes. Nada foi alterado."
export const PRODUTO_COM_PEDIDOS =
  "Este produto já tem pedidos e não pode ser excluído: o histórico dos pedidos depende dele. Ele pode ficar arquivado. Nada foi alterado."
/** Onda 3: a regra da tabela (products_publicado_com_imagem). */
export const PUBLICADO_SEM_IMAGEM =
  "Produto publicado precisa de pelo menos uma imagem. Para tirar todas, arquive o produto antes. Nada foi alterado."
/** Onda 4: a personalização de um seguidor só muda pelo padrão (EA012). */
export const SEGUE_O_PADRAO =
  "Este produto segue o padrão de personalização da categoria: a personalização e as opções dela mudam no editor do padrão (vale para todos os produtos que o seguem). Para mudar só este, torne-o independente. Nada foi alterado."
export const PADRAO_EM_OUTRA_TELA =
  "O padrão desta categoria mudou em outra tela (ou aba) depois que você abriu esta. Recarregue a página e confira antes de continuar. Nada foi alterado."
export const HERANCA_EM_OUTRA_TELA =
  "Este produto passou a seguir (ou deixou de seguir) o padrão em outra tela. Recarregue a página para ver a situação atual. Nada foi alterado."
export const SITUACAO_EM_OUTRA_TELA =
  "O produto mudou em outra tela. Atualize a página para ver a situação atual. Nada foi alterado."

const NADA_ALTERADO: Record<OperacaoCatalogo, string> = {
  excluir_produto: "Não foi possível excluir o produto agora. Nada foi alterado; tente de novo em instantes.",
  excluir_categoria: "Não foi possível excluir a categoria agora. Nada foi alterado; tente de novo em instantes.",
  salvar_produto: "Não foi possível salvar o produto agora. Nada foi alterado; tente de novo em instantes.",
  salvar_categoria: "Não foi possível salvar a categoria agora. Nada foi alterado; tente de novo em instantes.",
  salvar_opcao: "Não foi possível salvar a opção agora. Nada foi alterado; tente de novo em instantes.",
  vincular_opcoes: "Não foi possível atualizar os produtos desta opção agora. Nada foi alterado; tente de novo em instantes.",
  salvar_estoque: "Não foi possível atualizar o estoque agora. Nada foi alterado; tente de novo em instantes.",
  mudar_situacao: "Não foi possível mudar a situação do produto agora. Nada foi alterado; tente de novo em instantes.",
  salvar_padrao: "Não foi possível salvar o padrão agora. Nada foi alterado; tente de novo em instantes.",
  seguir_padrao: "Não foi possível mudar o padrão deste produto agora. Nada foi alterado; tente de novo em instantes.",
}

/** A recusa do banco, numa frase para o painel. */
export function mensagemDoCatalogo(erro: ErroBanco | null | undefined, operacao: OperacaoCatalogo): string {
  const codigo = typeof erro?.code === "string" ? erro.code : ""
  console.error(`catálogo (${operacao}):`, codigo || "sem código")
  const texto = `${erro?.message ?? ""} ${erro?.details ?? ""}`
  switch (codigo) {
    case "23503": // chave estrangeira
      // Bloco F (§4.2): o índice de referências da personalização protege a opção.
      if (/personalizacao_referencias|padrao_referencias/.test(texto)) return OPCAO_EM_USO
      if (operacao === "excluir_produto" || erro?.hint === "produto_com_pedido") return PRODUTO_COM_PEDIDOS
      if (operacao === "excluir_categoria") return CATEGORIA_COM_PRODUTOS
      if (operacao === "salvar_produto") return "A categoria ou uma opção escolhida não existe mais. Atualize a página e escolha de novo. Nada foi alterado."
      return "Um item relacionado não existe mais. Atualize a página e tente de novo. Nada foi alterado."
    case "23505": // único
      if (operacao === "salvar_categoria") return "Já existe uma categoria com esse nome. Nada foi alterado."
      if (operacao === "salvar_opcao") return "Já existe uma opção igual. Nada foi alterado."
      return "Já existe um item igual. Nada foi alterado."
    case "23514": { // regra de valor (CHECK)
      // COE-36: a restrição de preço tem nome próprio; o resto é prazo.
      if (erro?.hint === "personalizacao_invalida" || erro?.hint === "personalizacao_versao") {
        return "A configuração de personalização deste produto é inválida. Nada foi alterado."
      }
      // Onda 3: produto publicado tem imagem (products_publicado_com_imagem).
      if (/products_publicado_com_imagem/.test(texto)) return PUBLICADO_SEM_IMAGEM
      // F4a: a cor da amostra é obrigatória nas cores (options_cor_obrigatoria).
      if (/options_cor_obrigatoria/.test(texto)) return "Escolha a cor da amostra (no seletor ou no formato #RRGGBB). Nada foi alterado."
      const preco = /base_price|price_valido|preco/i.test(texto)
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
    case "EA009":
      // Onda 4: o padrão ou o vínculo de herança mudaram em outra tela.
      if (erro?.hint === "padrao_alterado") return PADRAO_EM_OUTRA_TELA
      if (erro?.hint === "vinculo_alterado") return HERANCA_EM_OUTRA_TELA
      if (operacao === "mudar_situacao" || operacao === "excluir_produto") return SITUACAO_EM_OUTRA_TELA
      return "O produto foi alterado em outra tela. Recarregue a página antes de salvar. Nada foi alterado."
    case "EA012":
      return SEGUE_O_PADRAO
    case "EA011":
      return "O tipo e o \"físico\" de uma opção não mudam depois de criada. Nada foi alterado."
    case "22023":
      if (erro?.hint === "vinculo_invalido") return "Uma opção escolhida não existe mais. Atualize a página e escolha de novo. Nada foi alterado."
      // Onda 3 (situação do produto).
      if (erro?.hint === "sem_imagem") return "Para publicar, o produto precisa de pelo menos uma imagem. Adicione uma em Editar. Nada foi alterado."
      if (erro?.hint === "transicao_invalida") return "Essa mudança de situação não é permitida. Atualize a página para ver a situação atual. Nada foi alterado."
      if (erro?.hint === "arquivar_antes") return "Produto publicado não se exclui: arquive-o antes. Nada foi alterado."
      // Onda 4.
      if (erro?.hint === "mapa_invalido") return "A correspondência dos campos com o padrão não foi aceita. Recarregue a página e abra a prévia de novo. Nada foi alterado."
      if (erro?.hint === "escolha_seguir") return "Escolha se o produto passa a seguir o padrão ou continua independente. Nada foi alterado."
      return "Algum valor está em formato inválido. Confira os campos. Nada foi alterado."
    case "P0002":
      return "Não encontrado (pode ter sido excluído). Atualize a página. Nada foi alterado."
    default:
      return NADA_ALTERADO[operacao]
  }
}
