import { createClient } from "@/lib/supabase/server"
import {
  SITUACOES_PENDENTES,
  type LinhaConciliacao,
  type Movimento,
  type SituacaoFinanceira,
} from "@/lib/pagamentos/livro"

/*
 * Leituras do livro financeiro (item 39c-2a), com a sessão da administração:
 * o RLS só deixa a administração ler o livro e a situação.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Situação e lançamentos de um pedido (os anulados também, para a auditoria). */
export async function getLivroDoPedido(orderId: string): Promise<{ situacao: SituacaoFinanceira | null; movimentos: Movimento[] }> {
  if (!UUID.test(orderId)) return { situacao: null, movimentos: [] }
  const supabase = await createClient()
  const [sit, movs] = await Promise.all([
    supabase.from("situacao_financeira").select("*").eq("order_id", orderId).maybeSingle(),
    supabase.from("movimentos_do_pedido").select("*").eq("order_id", orderId).order("registrado_em", { ascending: true }),
  ])
  if (sit.error) throw sit.error
  if (movs.error) throw movs.error
  return { situacao: (sit.data as unknown as SituacaoFinanceira) ?? null, movimentos: (movs.data ?? []) as unknown as Movimento[] }
}

/** Pedidos com alguma pendência financeira (a devolver, excedente, entrada parcial, inconsistente, sem lançamento...). */
export async function getPendenciasFinanceiras(): Promise<SituacaoFinanceira[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("situacao_financeira")
    .select("*")
    .in("situacao", SITUACOES_PENDENTES)
    .order("created_at", { ascending: true })
  if (error) throw error
  return (data ?? []) as unknown as SituacaoFinanceira[]
}

/**
 * Recebimentos e saídas pela data no banco, no período (inclusive), para
 * conferir contra o extrato. Os anulados vêm marcados.
 */
export async function getConciliacao(de: string, ate: string): Promise<LinhaConciliacao[]> {
  if (!DATA.test(de) || !DATA.test(ate)) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("movimentos_do_pedido")
    .select("*, orders(code)")
    .in("tipo", ["recebimento", "saida"])
    .gte("data_no_banco", de)
    .lte("data_no_banco", ate)
    .order("data_no_banco", { ascending: true })
    .order("registrado_em", { ascending: true })
  if (error) throw error
  const linhas = (data ?? []) as unknown as (Movimento & { orders: { code: string } | null })[]
  if (linhas.length === 0) return []
  const { data: anul, error: e2 } = await supabase
    .from("movimentos_do_pedido")
    .select("anula_id")
    .eq("tipo", "anulacao")
    .in("anula_id", linhas.map((l) => l.id))
  if (e2) throw e2
  const fora = new Set((anul ?? []).map((a) => a.anula_id as string))
  return linhas.map(({ orders, ...m }) => ({ ...m, codigo: orders?.code ?? "?", anulado: fora.has(m.id) }))
}
