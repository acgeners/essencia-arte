/**
 * As respostas da geração de uma versão, com as mensagens da tela (as mesmas no
 * servidor e no navegador). Puras.
 */
import type { Cota } from "./custos"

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
