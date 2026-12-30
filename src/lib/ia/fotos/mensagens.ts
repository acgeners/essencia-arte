/**
 * As respostas da geração de uma versão, com as mensagens da tela (as mesmas no
 * servidor e no navegador). Puras.
 */
import type { Cota } from "./custos"
import type { Situacao } from "@/lib/catalogo/situacao"

/**
 * O que acontece ao salvar, pela situação real do produto (revisão visual da Ana,
 * 2026-12-29): adicionar põe a imagem no formulário; salvar a guarda; só um produto
 * publicado passa a mostrá-la na loja. O produto novo (null) nasce rascunho.
 */
export function mensagemDoSalvamento(situacao: Situacao | null): string {
  if (situacao === "publicado") return "Salve o produto para guardar as alterações. Como ele está publicado, a loja passa a mostrar a imagem."
  if (situacao === "arquivado") return "Salve o produto para guardar as alterações. Ele continua arquivado, fora da loja."
  if (situacao === "rascunho") return "Salve o produto para guardar as alterações. Ele continua em rascunho, fora da loja."
  return "Salve o produto para guardar as alterações. O produto novo começa em rascunho, fora da loja."
}

/** O texto da conferência obrigatória de cada versão (a aprovação humana). */
export const TEXTO_DA_CONFERENCIA = "Conferi que a foto representa fielmente o produto original, sem elementos inventados, removidos ou reconstruídos."

/**
 * O indicador da cota (revisão visual da Ana): as gerações usadas no mês, de um limite
 * em número, e, quando a ferramenta não pode gerar, o porquê. Nunca "restantes": o
 * limite de custo pode encerrar a cota antes das 40.
 */
export function textoDaCota(c: Cota): { usadas: string; motivo: string | null } {
  const motivo = c.motivo === "dolares" ? "limite de custo atingido" : c.motivo === "geracoes" ? "cota do mês esgotada" : c.motivo === "revisao" ? "pausada para revisão" : null
  return { usadas: `${c.usadas} de ${c.limite} gerações utilizadas`, motivo }
}

export type MotivoDaRecusa =
  | "desligada"
  | "entrada"
  | "instrucoes"
  | "foto"
  | "repetida"
  | "em_andamento"
  | "cota_geracoes"
  | "cota_dolares"
  | "revisao"
  | "registro"
  | "recusada"
  | "incerta"
  | "indisponivel"

export type RespostaDaGeracao =
  | { ok: true; imagem: { base64: string; tipo: string }; cota: Cota | null }
  | { ok: false; motivo: MotivoDaRecusa; titulo: string; mensagem: string; contaNaCota: boolean; cota: Cota | null }

export type RespostaDaCota = { ok: true; disponivel: boolean; simulado: boolean; cota: Cota | null } | { ok: false; mensagem: string }

/** O título e o texto de cada recusa. Quando houve instruções, a recusa do provedor sugere revê-las. */
export function mensagemDaRecusa(motivo: MotivoDaRecusa, { comInstrucoes = false, detalhe }: { comInstrucoes?: boolean; detalhe?: string } = {}): { titulo: string; mensagem: string } {
  switch (motivo) {
    case "desligada":
      return { titulo: "A edição com IA está desligada", mensagem: "Nada foi enviado." }
    case "entrada":
      return { titulo: "Pedido inválido", mensagem: "Recarregue a página e tente de novo. Nada foi enviado nem contado na cota." }
    case "instrucoes":
      return { titulo: "Instruções adicionais longas demais", mensagem: detalhe ?? "Encurte o texto e tente de novo. Nada foi enviado." }
    case "foto":
      return { titulo: "Não deu para usar esta foto", mensagem: `${detalhe ?? "A foto não pôde ser conferida."} Nada foi enviado nem contado na cota.` }
    case "repetida":
      return { titulo: "Este pedido já foi feito", mensagem: "O mesmo pedido não sai duas vezes. Gere de novo para uma versão nova." }
    case "em_andamento":
      return { titulo: "Outra geração está em andamento", mensagem: "Uma por vez na loja. Espere terminar (até 2 minutos) e tente de novo. Nada foi contado na cota." }
    case "cota_geracoes":
      return { titulo: "A cota do mês acabou", mensagem: "Renova no dia 1º. As versões já geradas continuam aqui." }
    case "cota_dolares":
      return { titulo: "A cota do mês acabou", mensagem: "O limite de custo foi atingido antes do número de gerações. Renova no dia 1º. As versões já geradas continuam aqui." }
    case "revisao":
      return { titulo: "A edição com IA está pausada", mensagem: "Uma geração custou mais que o previsto e precisa ser conferida antes de outra. Nada foi enviado." }
    case "registro":
      return { titulo: "Não deu para registrar a geração", mensagem: "Nada foi enviado nem contado na cota. Tente de novo em instantes." }
    case "recusada":
      return comInstrucoes
        ? { titulo: "A OpenAI recusou o pedido", mensagem: "Nenhuma imagem foi gerada. A tentativa conta na cota, porque pode ter sido cobrada. Se a recusa veio das instruções adicionais, reformule ou apague o texto antes de tentar de novo." }
        : { titulo: "A OpenAI recusou esta foto", mensagem: "Nenhuma imagem foi gerada. A tentativa conta na cota, porque pode ter sido cobrada." }
    case "incerta":
      return { titulo: "Sem resposta da OpenAI", mensagem: "A geração pode ter sido feita e cobrada, mas o resultado não chegou. Conta na cota; tente de novo em instantes." }
    case "indisponivel":
      return { titulo: "A edição com IA está indisponível", mensagem: "A configuração precisa de revisão. Nada foi cobrado." }
  }
}
