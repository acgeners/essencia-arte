import { createClient } from "@/lib/supabase/server"
import {
  SITUACOES_PENDENTES,
  type Confirmacao,
  type LinhaConciliacao,
  type Movimento,
  type PixDevolvivel,
  type SituacaoFinanceira,
} from "@/lib/pagamentos/livro"

/*
 * Leituras do livro financeiro (itens 39c-2a e 39c-2b), com a sessão da
 * administração: o RLS e as funções só deixam a administração ler.
 *
 * Totais e listas que podem crescer vêm de funções do banco que devolvem UM
 * valor (jsonb): o limite de linhas da API (max_rows, 1000) não os trunca.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

export type LivroDoPedido = {
  situacao: SituacaoFinanceira | null
  movimentos: Movimento[]
  /** Códigos dos pedidos ligados por aplicação (para mostrar e linkar). */
  codigos: Record<string, string>
  devolviveis: PixDevolvivel[]
  /** Confirmações de pagamento e de entrega (com a declaração de saldo, se houver). */
  confirmacoes: Confirmacao[]
}

/** Situação, lançamentos (os anulados também, para a auditoria) e PIX devolvíveis de um pedido. */
export async function getLivroDoPedido(orderId: string): Promise<LivroDoPedido> {
  if (!UUID.test(orderId)) return { situacao: null, movimentos: [], codigos: {}, devolviveis: [], confirmacoes: [] }
  const supabase = await createClient()
  const [sit, movs, dev, conf] = await Promise.all([
    supabase.from("situacao_financeira").select("*").eq("order_id", orderId).maybeSingle(),
    supabase.from("movimentos_do_pedido").select("*").eq("order_id", orderId).order("registrado_em", { ascending: true }),
    supabase.rpc("pix_devolviveis", { p_pedido: orderId }),
    supabase.from("confirmacoes_do_pedido").select("*").eq("order_id", orderId).order("registrado_em", { ascending: true }),
  ])
  if (sit.error) throw sit.error
  if (movs.error) throw movs.error
  if (dev.error) throw dev.error
  if (conf.error) throw conf.error
  const movimentos = (movs.data ?? []) as unknown as Movimento[]
  const relacionados = [...new Set(movimentos.map((m) => m.pedido_relacionado).filter((x): x is string => !!x))]
  let codigos: Record<string, string> = {}
  if (relacionados.length > 0) {
    const { data, error } = await supabase.from("orders").select("id, code").in("id", relacionados)
    if (error) throw error
    codigos = Object.fromEntries((data ?? []).map((o) => [o.id, o.code]))
  }
  return {
    situacao: (sit.data as unknown as SituacaoFinanceira) ?? null,
    movimentos,
    codigos,
    devolviveis: (dev.data ?? []) as unknown as PixDevolvivel[],
    confirmacoes: (conf.data ?? []) as unknown as Confirmacao[],
  }
}

/** Pedidos com alguma pendência financeira (a devolver, excedente, entrada parcial, inconsistente, sem lançamento...). */
export async function getPendenciasFinanceiras(): Promise<SituacaoFinanceira[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("pendencias_financeiras", { p_situacoes: SITUACOES_PENDENTES })
  if (error) throw error
  return (data ?? []) as unknown as SituacaoFinanceira[]
}

/**
 * Recebimentos e saídas (externos) pela data no banco, no período (inclusive),
 * para conferir contra o extrato. Os anulados vêm marcados. Aplicações entre
 * pedidos não entram: não passam pelo banco.
 */
export async function getConciliacao(de: string, ate: string): Promise<LinhaConciliacao[]> {
  if (!DATA.test(de) || !DATA.test(ate)) return []
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("conciliacao", { p_de: de, p_ate: ate })
  if (error) throw error
  return (data ?? []) as unknown as LinhaConciliacao[]
}

export type ResumoFinanceiro = {
  periodo: { de: string; ate: string }
  caixa: {
    recebido: number
    reembolsos: number
    estornos: number
    lancamentos: number
    por_meio: Record<string, { entradas: number; saidas: number }>
  }
  interno: { aplicado: number; aplicacoes: number }
  posicao: Record<string, { pedidos: number; valor: number }>
  pedidos: { em_andamento: { pedidos: number; valor: number }; entregues: { pedidos: number; valor: number } }
}

/** Fluxo de caixa do período, transferências internas, posição atual e valor dos pedidos (agregados no banco). */
export async function getResumoFinanceiro(de: string, ate: string): Promise<ResumoFinanceiro> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("resumo_financeiro", { p_de: de, p_ate: ate })
  if (error) throw error
  return data as unknown as ResumoFinanceiro
}
