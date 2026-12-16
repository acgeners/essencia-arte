import type { OrderStatus } from "@/lib/constants"
import { PAGINA_DEMONSTRACAO, emDemonstracao } from "@/lib/demonstracao"

/**
 * Número da loja no WhatsApp: só dígitos, com DDI e DDD (ex.: 5511912345678).
 * Vem da Vercel e entra no código no build: mudou o número, refaça o deploy.
 * Sem ele, o link abre o WhatsApp pedindo para escolher o contato, em vez de
 * mandar os dados do cliente para um número fictício.
 */
export const STORE_WHATSAPP_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "")

/**
 * Link de conversa no WhatsApp, com mensagem opcional.
 * Usa api.whatsapp.com/send, e não wa.me: o redirecionamento do wa.me troca
 * cada emoji por "�" no texto da mensagem (verificado em 2026-12-09).
 */
export function whatsappUrl(phone: string, text?: string): string {
  // Modo demonstração (portfólio): nenhuma mensagem para contatos reais, nem
  // para o número da loja nem para telefones de clientes (que podem existir).
  if (emDemonstracao()) return `${PAGINA_DEMONSTRACAO}#whatsapp`
  const params = [phone ? `phone=${phone}` : "", text ? `text=${encodeURIComponent(text)}` : ""]
  return `https://api.whatsapp.com/send?${params.filter(Boolean).join("&")}`
}

/** Conversa com a loja. */
export function storeWhatsAppUrl(text?: string): string {
  return whatsappUrl(STORE_WHATSAPP_NUMBER, text)
}

/** Número do cliente com DDI 55, aceitando o telefone com ou sem ele. */
function customerNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  return digits.startsWith("55") ? digits : `55${digits}`
}

/** Conversa com o cliente, com mensagem pronta opcional. */
export function customerWhatsAppUrl(phone: string, text?: string): string {
  return whatsappUrl(customerNumber(phone), text)
}

const templates: Record<OrderStatus, (name: string, code: string) => string> = {
  pending_payment: (name, code) =>
    `Olá ${name}! 👋 Recebemos seu pedido *#${code}*. Para confirmarmos, precisamos do pagamento da entrada via Pix. Qualquer dúvida, é só falar! ❤️ Essência & Arte`,

  payment_confirmed: (name, code) =>
    `Olá ${name}! ✅ Seu pagamento do pedido *#${code}* foi confirmado. Em breve iniciaremos a produção com muito carinho. ❤️ Essência & Arte`,

  // COE-38: sem número fixo. O prazo vale o que foi informado na compra (produção
  // dos itens e envio); a previsão gravada no pedido fica para o portão comercial.
  in_production: (name, code) =>
    `Olá ${name}! ✨ Seu pedido *#${code}* está em produção! Cuidaremos de cada detalhe, dentro do prazo informado na compra. ❤️ Essência & Arte`,

  ready: (name, code) =>
    `Olá ${name}! 🎉 Seu pedido *#${code}* está pronto! Entre em contato para combinarmos a entrega ou retirada. ❤️ Essência & Arte`,

  shipped: (name, code) =>
    `Olá ${name}! 📦 Seu pedido *#${code}* foi enviado! Em breve você receberá o código de rastreamento. ❤️ Essência & Arte`,

  delivered: (name, code) =>
    `Olá ${name}! 💕 Seu pedido *#${code}* foi entregue! Esperamos que você ame cada detalhe. Nos manda uma foto? 😍 ❤️ Essência & Arte`,

  cancelled: (name, code) =>
    `Olá ${name}. Informamos que o pedido *#${code}* foi cancelado. Em caso de dúvidas, estamos à disposição. Essência & Arte`,
}

export function buildWhatsAppUrl(
  phone: string,
  status: OrderStatus,
  customerName: string,
  orderCode: string
): string {
  const message = templates[status]?.(customerName, orderCode) ?? ""
  return whatsappUrl(customerNumber(phone), message)
}
