/**
 * Mensagens prontas que a administradora envia ao cliente pelo WhatsApp (item
 * 39a). Nada é enviado sozinho: o painel só abre o WhatsApp com o texto, e ela
 * revisa e envia. Pelas regras aprovadas, nenhuma mensagem diz que o PIX expira
 * ou que o pedido será cancelado automaticamente.
 */

import { formatBRL, formatDateTime } from "@/lib/format"

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome.trim()

/**
 * Lembrete de pagamento (manual e opcional), antes ou depois do prazo. Com
 * entrada parcial registrada no livro (item 39c-2a), diz quanto já foi recebido
 * e quanto falta, e o PIX é só do valor que falta: o cliente não é orientado a
 * pagar a entrada inteira de novo.
 */
export function mensagemLembrete(p: {
  nome: string
  codigo: string
  entrada: number
  pagarAte: Date
  vencido: boolean
  pix: string | null
  complemento?: { recebido: number; falta: number; pix: string | null } | null
}): string {
  const prazo = `${p.vencido ? "O prazo combinado era" : "O prazo para pagar é"} até ${formatDateTime(p.pagarAte)}.`
  if (p.complemento) {
    const c = p.complemento
    const comoCompletar = c.pix
      ? `Para completar, este é o PIX copia e cola só do valor que falta (${formatBRL(c.falta)}):\n\n${c.pix}`
      : `Para completar, me avise que envio o PIX do valor que falta (${formatBRL(c.falta)}).`
    return (
      `Olá, ${primeiroNome(p.nome)}! Aqui é da Essência & Arte. Recebemos *${formatBRL(c.recebido)}* da entrada do seu pedido ` +
      `*${p.codigo}*; faltam *${formatBRL(c.falta)}* para completar a entrada de ${formatBRL(p.entrada)}. ${prazo}\n\n` +
      `Não é preciso pagar a entrada inteira de novo. ${comoCompletar}\n\n` +
      `Se você já completou, pode me mandar o comprovante por aqui? Qualquer dúvida, é só responder. ❤️`
    )
  }
  const comoPagar = p.pix
    ? `Se ainda não pagou, este é o PIX copia e cola do pedido:\n\n${p.pix}`
    : "Se ainda não pagou, me avise que envio o PIX do pedido."
  return (
    `Olá, ${primeiroNome(p.nome)}! Aqui é da Essência & Arte. Seu pedido *${p.codigo}* está aguardando o pagamento ` +
    `da entrada de *${formatBRL(p.entrada)}*. ${prazo}\n\n` +
    `Se você já pagou, pode me mandar o comprovante por aqui? ${comoPagar}\n\nQualquer dúvida, é só responder. ❤️`
  )
}

/**
 * Aviso de cancelamento de um pedido ainda não pago: o PIX estático não expira,
 * então o cliente precisa saber que não deve mais usá-lo.
 */
export function mensagemCancelamentoNaoPago(p: { nome: string; codigo: string }): string {
  return (
    `Olá, ${primeiroNome(p.nome)}. O pedido *${p.codigo}* da Essência & Arte foi cancelado. ` +
    `Como o pagamento da entrada não tinha sido confirmado, *por favor não use mais o PIX deste pedido*. ` +
    `Se você já pagou, me mande o comprovante por aqui que resolvemos. Se quiser, é só fazer um novo pedido no site.`
  )
}
