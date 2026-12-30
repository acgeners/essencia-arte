/**
 * As mensagens da sugestão de descrição (a tela e a rota). Funções puras, como as das
 * fotos (fotos/mensagens.ts), com o vocabulário da descrição.
 */
import type { Cota } from "@/lib/ia/fotos/custos"
import type { AvisoDaSugestao } from "./avisos"

export type MotivoDaRecusa =
  | "desligada"
  | "entrada"
  | "instrucoes"
  | "grande"
  | "dados"
  | "repetida"
  | "em_andamento"
  | "cota_geracoes"
  | "cota_dolares"
  | "revisao"
  | "registro"
  | "recusada"
  | "incerta"
  | "indisponivel"
  | "incompleta"

export type RespostaDaCota =
  | { ok: true; disponivel: false; simulado: false; cota: null }
  | { ok: true; disponivel: true; simulado: boolean; cota: Cota }
  | { ok: false; mensagem: string }

export type RespostaDosDados =
  | { ok: true; dados: string; resumo: { campos: number; adicionais: number; descricaoAtual: boolean; instrucoes: boolean; personalizacao: boolean } }
  | { ok: false; motivo: MotivoDaRecusa; titulo: string; mensagem: string }

export type RespostaDaSugestao =
  | { ok: true; descricao: string; faltou: string[]; dados: string; avisos: AvisoDaSugestao[]; cota: Cota | null }
  | { ok: false; motivo: MotivoDaRecusa; titulo: string; mensagem: string; contaNaCota: boolean; cota: Cota | null }

/** O indicador da cota: as sugestões usadas no mês, de um limite em número (nunca "restantes"). */
export function textoDaCota(c: Cota): { usadas: string; motivo: string | null } {
  const motivo = c.motivo === "dolares" ? "limite de custo atingido" : c.motivo === "geracoes" ? "cota do mês esgotada" : c.motivo === "revisao" ? "pausada para revisão" : null
  return { usadas: `${c.usadas} de ${c.limite} sugestões utilizadas`, motivo }
}

export function mensagemDaRecusa(motivo: MotivoDaRecusa, detalhe?: string): { titulo: string; mensagem: string } {
  switch (motivo) {
    case "desligada":
      return { titulo: "A sugestão com IA está desligada", mensagem: "Nada foi enviado." }
    case "entrada":
      return { titulo: "Não deu para montar o pedido", mensagem: detalhe ?? "Confira o nome do produto e tente de novo. Nada foi enviado." }
    case "instrucoes":
      return { titulo: "Instruções longas demais", mensagem: `${detalhe ?? "Encurte as instruções."} Nada foi enviado.` }
    case "grande":
      return { titulo: "Dados demais para uma sugestão", mensagem: "Encurte a descrição atual ou as instruções. Nada foi enviado." }
    case "dados":
      return { titulo: "Não deu para ler os dados do produto", mensagem: "Tente de novo em instantes. Nada foi enviado." }
    case "repetida":
      return { titulo: "Este pedido já foi feito", mensagem: "Gere de novo para uma sugestão nova." }
    case "em_andamento":
      return { titulo: "Outra sugestão está sendo gerada", mensagem: "Aguarde alguns segundos e tente de novo. Nada foi enviado." }
    case "cota_geracoes":
      return { titulo: "A cota do mês acabou", mensagem: "As sugestões do mês acabaram. Renova no dia 1º." }
    case "cota_dolares":
      return { titulo: "A cota do mês acabou", mensagem: "O limite de custo foi atingido antes do número de sugestões. Renova no dia 1º." }
    case "revisao":
      return { titulo: "A sugestão com IA está pausada", mensagem: "Uma sugestão custou mais que o previsto e precisa ser conferida antes de outra. Nada foi enviado." }
    case "registro":
      return { titulo: "Não deu para registrar a sugestão", mensagem: "Nada foi enviado nem contado na cota. Tente de novo em instantes." }
    case "recusada":
      return { titulo: "A OpenAI recusou o pedido", mensagem: "Nenhum texto foi gerado. A tentativa conta na cota, porque pode ter sido cobrada. Se as instruções pediam algo fora das regras, reformule-as." }
    case "incerta":
      return { titulo: "Sem resposta da OpenAI", mensagem: "A sugestão pode ter sido gerada e cobrada, mas não chegou. Conta na cota; tente de novo em instantes." }
    case "indisponivel":
      return { titulo: "A sugestão com IA está indisponível", mensagem: "A configuração precisa de revisão. Nada foi cobrado." }
    case "incompleta":
      return { titulo: "A resposta veio sem um texto utilizável", mensagem: "Tente de novo; a tentativa conta na cota." }
  }
}

/** Depois de "Usar": o texto está no campo, e só o "Salvar" grava. */
export const AVISO_DEPOIS_DE_USAR = "A descrição do formulário foi trocada. Salve o produto para guardá-la."

export const NOTA_DE_PRIVACIDADE_DA_DESCRICAO =
  "Não inclua dados pessoais. As instruções vão à OpenAI só para esta sugestão e não são guardadas no painel."
