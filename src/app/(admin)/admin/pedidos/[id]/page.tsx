import Link from "next/link"
import { StatusBadge } from "@/components/ui/status-badge"
import { formatBRL, formatDateTime } from "@/lib/format"
import { Separator } from "@/components/ui/separator"
import {
  ArrowLeft,
  User,
  ShoppingBag,
  MessageCircle,
  AlertTriangle,
  MapPin,
  QrCode
} from "lucide-react"
import { getNextStatuses, getNomesDasOpcoes, getOrderById } from "@/server/queries/orders"
import { DevolucaoDoPedido } from "./devolucao-do-pedido"
import type { Devolucao } from "@/lib/pedidos/devolucao"
import { StatusActions } from "./status-actions"
import { PixDoPedido } from "./pix-do-pedido"
import { PrazoDoPedido } from "./prazo-do-pedido"
import { PagamentosDoPedido } from "./pagamentos-do-pedido"
import { getLivroDoPedido } from "@/server/queries/pagamentos"
import { diaEmSaoPaulo } from "@/lib/pagamentos/livro"
import { AtualizacaoDoPedido } from "./atualizacao"
import { conferirConfiguracaoPix, gerarPix } from "@/lib/pix"
import { emDemonstracao } from "@/lib/demonstracao"
import { agoraDoServidor } from "@/server/agora"
import { cancelavelDesde, situacaoDoPrazo } from "@/lib/pedidos/prazo"
import { formatZipCode } from "@/lib/address"
import { isCorreiosOption } from "@/lib/pricing/freight"
import { customerWhatsAppUrl } from "@/lib/whatsapp"

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function AdminOrderDetailPage({ params }: PageProps) {
  // No Next 16, params é uma Promise (o acesso síncrono foi removido).
  const { id } = await params
  const order = await getOrderById(id)

  if (!order) {
    return <div>Pedido não encontrado.</div>
  }

  // Botões de status: a matriz do banco (item 37), a mesma que o banco confere.
  const nextStatuses = await getNextStatuses(order.status)

  // Livro financeiro (item 39c-2a): situação calculada pelo banco e lançamentos.
  // Se não der para ler (banco sem o livro, falha), o resto da página continua.
  let livro: Awaited<ReturnType<typeof getLivroDoPedido>> | null = null
  try {
    livro = await getLivroDoPedido(order.id)
  } catch (e: unknown) {
    console.error("Leitura do livro financeiro:", e instanceof Error ? e.message : "erro")
  }
  const sitFin = livro?.situacao ?? null
  // Entrada parcial: o lembrete leva o que falta e um PIX só desse valor, para o
  // cliente não pagar a entrada inteira de novo.
  let complemento: { recebido: number; falta: number; pix: string | null } | null = null
  if (order.status === "pending_payment" && sitFin?.situacao === "entrada_parcial" && sitFin.valor_pendente) {
    const faltaCentavos = Math.round(Number(sitFin.valor_pendente) * 100)
    const cfg = conferirConfiguracaoPix()
    let pix: string | null = null
    try {
      pix = cfg.ok && order.pix_txid ? gerarPix(cfg.config, faltaCentavos, order.pix_txid) : null
    } catch {
      pix = null
    }
    complemento = { recebido: Number(sitFin.liquido), falta: faltaCentavos / 100, pix }
  }

  // Prazo de pagamento (item 39a), com o horário do servidor.
  const agora = agoraDoServidor()
  const criadoEm = order.status === "pending_payment" ? order.created_at : null
  const prazo = criadoEm
    ? { situacao: situacaoDoPrazo(criadoEm, agora), cancelavelDesde: formatDateTime(cancelavelDesde(criadoEm)) }
    : null

  // Materiais reservados e devolução no cancelamento (item 39c-1). Sem registro
  // da reserva (pedido antigo): null, e nada volta automaticamente.
  const reservado = order.estoque_reservado as Record<string, number> | null
  const devolucao = order.devolucao_estoque as Devolucao | null
  const nomesDosMateriais = await getNomesDasOpcoes([
    ...Object.keys(reservado ?? {}),
    ...Object.keys(devolucao?.materiais ?? {}),
    ...Object.keys(devolucao?.nao_devolvidos ?? {}),
  ])
  const materiais = reservado
    ? Object.entries(reservado).map(([id, n]) => ({
        id,
        nome: nomesDosMateriais[id] ?? "Material removido do catálogo",
        reservado: Number(n),
        removido: !Object.hasOwn(nomesDosMateriais, id),
      }))
    : null

  // Entrega (COE-9): forma escolhida no item e endereço gravado no pedido.
  const shippingName: string | null = order.order_items?.[0]?.shipping?.name ?? null
  const isCorreios = !!shippingName && isCorreiosOption(shippingName)
  const hasAddress = !!order.shipping_zip_code

  return (
    <AtualizacaoDoPedido>
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/pedidos"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
          <span className="sr-only">Voltar</span>
        </Link>
        <div>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Pedido #{order.code}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Realizado em {order.created_at ? formatDateTime(order.created_at) : "—"}
          </p>
        </div>
        <div className="ml-auto">
          <StatusBadge status={order.status as any} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Coluna Principal - Detalhes do Pedido */}
        <div className="space-y-6 lg:col-span-2">
          {/* Card Itens do Pedido */}
          <div className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
            <div className="flex items-center gap-2 border-b border-border p-6">
              <ShoppingBag className="h-5 w-5 text-primary" />
              <h2 className="font-display text-lg font-semibold text-foreground">
                Itens do Pedido
              </h2>
            </div>
            <div className="p-6">
              {order.order_items?.map((item: any) => (
                <div key={item.id} className="flex flex-col gap-4 sm:flex-row">
                  {/* Placeholder Imagem */}
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-primary/10 text-primary">
                    <ShoppingBag className="h-8 w-8" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-foreground">
                          {item.products?.name || "Produto"}
                        </h3>
                      </div>
                      <p className="font-semibold text-foreground">
                        {formatBRL(item.price || 0)}
                      </p>
                    </div>

                    {/* Especificações */}
                    <div className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
                      {item.personalization_name && (
                        <div>
                          <span className="text-muted-foreground">Nome:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.personalization_name}
                          </span>
                        </div>
                      )}
                      {item.primary_color?.name && (
                        <div>
                          <span className="text-muted-foreground">Cor principal:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.primary_color.name}
                          </span>
                        </div>
                      )}
                      {item.secondary_color?.name && (
                        <div>
                          <span className="text-muted-foreground">2ª cor:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.secondary_color.name}
                          </span>
                        </div>
                      )}
                      {item.glitter?.name && (
                        <div>
                          <span className="text-muted-foreground">Glitter:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.glitter.name}
                          </span>
                        </div>
                      )}
                      {item.tassel_color?.name && (
                        <div>
                          <span className="text-muted-foreground">Tassel:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.tassel_color.name}
                          </span>
                        </div>
                      )}
                      {item.order_item_extras && item.order_item_extras.length > 0 && (
                        <div className="col-span-2">
                          <span className="text-muted-foreground">Adicionais:</span>{" "}
                          <span className="font-medium text-foreground">
                            {item.order_item_extras.map((e: any) => e.extra?.name).join(", ")}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              <Separator className="my-6" />

              <div className="flex justify-end">
                <div className="w-full max-w-sm space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">{formatBRL(order.subtotal || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">
                      {order.shipping_cost === 0 ? "Grátis" : formatBRL(order.shipping_cost || 0)}
                    </span>
                  </div>
                  <Separator className="my-2" />
                  <div className="flex justify-between text-base font-semibold">
                    <span>Total do Pedido</span>
                    <span className="text-primary">{formatBRL(order.total || 0)}</span>
                  </div>
                  <div className="mt-4 rounded-[var(--radius-md)] bg-muted/50 p-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Entrada Fixa (50%)</span>
                      <span className="font-medium text-foreground">{formatBRL(order.deposit || 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">A receber na entrega</span>
                      <span className="font-medium text-foreground">{formatBRL(order.balance || 0)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna Lateral - Cliente, Ações, Histórico */}
        <div className="space-y-6">
          {criadoEm && <PrazoDoPedido order={{ ...order, created_at: criadoEm }} agora={agora} complemento={complemento} />}

          {/* Card Ações Rápidas (Mudar Status) */}
          <div className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
            <div className="border-b border-border p-5">
              <h2 className="font-display text-lg font-semibold text-foreground">
                Mudar Status
              </h2>
            </div>
            <div className="p-5">
              <StatusActions
                orderId={order.id}
                currentStatus={order.status}
                nextStatuses={nextStatuses}
                customerName={order.customer_name}
                customerPhone={order.customer_phone ?? ""}
                orderCode={order.code}
                prazo={prazo}
                materiais={materiais}
                financeiro={
                  sitFin
                    ? {
                        liquido: Number(sitFin.liquido),
                        situacao: sitFin.situacao,
                        entrada: Number(sitFin.deposit),
                        total: Number(sitFin.total),
                        // HIG-19: o livro só cresce; o número de lançamentos é a versão mostrada.
                        versaoLivro: livro?.movimentos.length ?? 0,
                      }
                    : null
                }
                pixTxid={order.pix_txid ?? null}
                hoje={diaEmSaoPaulo(agora)}
              />
            </div>
          </div>

          {devolucao && <DevolucaoDoPedido devolucao={devolucao} nomes={nomesDosMateriais} />}

          {livro ? (
            <PagamentosDoPedido
              pedido={{ id: order.id, codigo: order.code, txid: order.pix_txid ?? null, cliente: order.customer_name, telefone: order.customer_phone ?? null }}
              situacao={sitFin}
              movimentos={livro.movimentos}
              codigos={livro.codigos}
              devolviveis={livro.devolviveis}
              confirmacoes={livro.confirmacoes}
              hoje={diaEmSaoPaulo(agora)}
            />
          ) : (
            <section data-testid="pagamentos-do-pedido" data-situacao="" className="rounded-[var(--radius-xl)] border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
              Não foi possível ler os pagamentos deste pedido agora. Recarregue a página em instantes.
            </section>
          )}

          {/* Card Pagamento: o PIX gravado no pedido (item 38) */}
          <div className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
            <div className="flex items-center gap-2 border-b border-border p-5">
              <QrCode className="h-5 w-5 text-primary" />
              <h2 className="font-display text-lg font-semibold text-foreground">
                Pagamento (PIX)
              </h2>
            </div>
            <div className="p-5">
              {order.pix_copia_e_cola && order.pix_txid ? (
                <PixDoPedido
                  copiaECola={order.pix_copia_e_cola}
                  txid={order.pix_txid}
                  aguardando={order.status === "pending_payment"}
                />
              ) : emDemonstracao() ? (
                <p data-testid="pix-oculto-demonstracao" className="text-sm text-muted-foreground">
                  Modo demonstração: o PIX gravado neste pedido não é exibido.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Pedido anterior ao PIX gravado: combine o pagamento pelo WhatsApp.
                </p>
              )}
            </div>
          </div>

          {/* Card Cliente */}
          <div className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
            <div className="flex items-center gap-2 border-b border-border p-5">
              <User className="h-5 w-5 text-primary" />
              <h2 className="font-display text-lg font-semibold text-foreground">
                Cliente
              </h2>
            </div>
            <div className="p-5">
              <div className="space-y-4">
                <div>
                  <p className="font-medium text-foreground">{order.customer_name}</p>
                  <p className="text-sm text-muted-foreground">{order.customer_email || "Sem e-mail"}</p>
                </div>
                <button
                  onClick={undefined} // No SSR on onClick
                  className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[#25D366]/10 px-4 py-2.5 text-sm font-medium text-[#1da851] transition-colors hover:bg-[#25D366]/20"
                >
                  <Link href={customerWhatsAppUrl(order.customer_phone)} target="_blank" className="flex items-center gap-2 w-full justify-center">
                    <MessageCircle className="h-4 w-4" />
                    {order.customer_phone}
                  </Link>
                </button>
                
                {order.customer_notes && (
                  <div className="rounded-[var(--radius-md)] bg-warning/10 p-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-warning">
                      <AlertTriangle className="h-4 w-4" />
                      Observações
                    </div>
                    <p className="mt-1 text-sm text-warning/90">{order.customer_notes}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card Entrega */}
          <div className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
            <div className="flex items-center gap-2 border-b border-border p-5">
              <MapPin className="h-5 w-5 text-primary" />
              <h2 className="font-display text-lg font-semibold text-foreground">
                Entrega
              </h2>
            </div>
            <div className="space-y-2 p-5 text-sm">
              <p className="font-medium text-foreground">{shippingName ?? "Não informada"}</p>
              {hasAddress ? (
                <address className="not-italic leading-relaxed text-foreground">
                  {order.shipping_street}, {order.shipping_number}
                  {order.shipping_complement && <>, {order.shipping_complement}</>}
                  <br />
                  {order.shipping_district}
                  <br />
                  {order.shipping_city}/{order.shipping_state}
                  <br />
                  CEP {formatZipCode(order.shipping_zip_code)}
                </address>
              ) : isCorreios ? (
                <p className="text-muted-foreground">
                  Endereço não registrado (pedido feito antes de o site gravar o endereço). Confirme com o cliente pelo WhatsApp.
                </p>
              ) : shippingName === "Retirar pessoalmente" ? (
                <p className="text-muted-foreground">Combinar data e horário da retirada pelo WhatsApp.</p>
              ) : (
                <p className="text-muted-foreground">Endereço, valor e prazo combinados pelo WhatsApp.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    </AtualizacaoDoPedido>
  )
}
