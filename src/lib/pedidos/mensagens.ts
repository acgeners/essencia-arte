/**
 * Mensagens prontas que a administradora envia ao cliente pelo WhatsApp (item
 * 39a). Nada é enviado sozinho: o painel só abre o WhatsApp com o texto, e ela
 * revisa e envia. Pelas regras aprovadas, nenhuma mensagem diz que o PIX expira
 * ou que o pedido será cancelado automaticamente.
 */

import { formatBRL, formatDateTime } from "@/lib/format"

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome.trim()

/** Lembrete de pagamento (manual e opcional), antes ou depois do prazo. */
export function mensagemLembrete(p: {
  nome: string
  codigo: string
  entrada: number
  pagarAte: Date
  vencido: boolean
  pix: string | null
}): string {
  const prazo = `${p.vencido ? "O prazo combinado era" : "O prazo para pagar é"} até ${formatDateTime(p.pagarAte)}.`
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
