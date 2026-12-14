"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { podeTerGravado } from "@/lib/supabase/erros"
import {
  CONFIRMAVEIS,
  MEIOS_RECEBIMENTO,
  MEIOS_SAIDA,
  mensagemDoMotivo,
  type Meio,
  type MotivoSaida,
  type Movimento,
} from "@/lib/pagamentos/livro"

/**
 * Lançamentos do livro financeiro (item 39c-2a). As regras ficam no banco; aqui
 * se confere a entrada e se traduz a resposta.
 *
 * O que cada resposta garante:
 *   - success: gravado (ou já estava gravado com esta chave: `repetido`);
 *   - confirmavel: um fato que o banco registra só com confirmação explícita
 *     (lançamento igual, saída maior que o recebido). Nada foi gravado; reenviar
 *     com a confirmação e a MESMA chave;
 *   - uncertain: a resposta se perdeu e o lançamento não foi encontrado pela
 *     chave. Pode estar sendo gravado: reenviar com a MESMA chave é seguro;
 *   - outros erros: recusado; nada foi gravado.
 */
export type ResultadoLancamento =
  | { success: true; movimento: Movimento; repetido: boolean }
  | { success: false; error: string; motivo?: string; confirmavel?: boolean; uncertain?: boolean }

type Admin = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/
const INCERTO =
  "Não foi possível confirmar o lançamento (falha de comunicação). O formulário guardou o envio: confira a lista e, se ele não aparecer, envie de novo; o mesmo envio nunca é registrado duas vezes."

const reais = (centavos: number) => centavos / 100
const texto = (t: unknown, max: number) => (typeof t === "string" ? t.trim().slice(0, max) || null : null)

export type EntradaRecebimento = {
  pedido: string
  valorCentavos: number
  data: string
  meio: Meio
  idTransacao: string | null
  observacao: string | null
  chave: string
  confirmoRepetido?: boolean
}

export type EntradaSaida = EntradaRecebimento & {
  motivo: MotivoSaida
  devolve: string | null
  confirmoInconsistencia?: boolean
}

export type EntradaAnulacao = { pedido: string; movimento: string; motivo: string; chave: string; confirmoInconsistencia?: boolean }

function conferirComum(e: EntradaRecebimento, meios: Meio[]): string | null {
  if (!UUID.test(e.pedido) || !UUID.test(e.chave)) return "Pedido ou envio inválido. Recarregue a página."
  if (!Number.isSafeInteger(e.valorCentavos) || e.valorCentavos <= 0 || e.valorCentavos > 9_999_999_999) return mensagemDoMotivo("valor_invalido")
  if (typeof e.data !== "string" || !DATA.test(e.data)) return mensagemDoMotivo("data_invalida")
  if (!meios.includes(e.meio)) return mensagemDoMotivo("meio_invalido")
  return null
}

export async function registrarRecebimento(e: EntradaRecebimento): Promise<ResultadoLancamento> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const invalido = conferirComum(e, MEIOS_RECEBIMENTO)
  if (invalido) return { success: false, error: invalido }
  return lancar(admin, e.pedido, e.chave, () =>
    admin.supabase.rpc("registrar_recebimento", {
      p_pedido: e.pedido,
      p_valor: reais(e.valorCentavos),
      p_data: e.data,
      p_meio: e.meio,
      p_id_transacao: texto(e.idTransacao, 64) ?? undefined,
      p_observacao: texto(e.observacao, 500) ?? undefined,
      p_chave: e.chave,
      p_confirmo_repetido: e.confirmoRepetido === true,
    })
  )
}

export async function registrarSaida(e: EntradaSaida): Promise<ResultadoLancamento> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const invalido = conferirComum(e, MEIOS_SAIDA)
  if (invalido) return { success: false, error: invalido }
  if (e.motivo !== "reembolso" && e.motivo !== "estorno_banco") return { success: false, error: mensagemDoMotivo("motivo_invalido") }
  if (e.devolve !== null && !UUID.test(e.devolve)) return { success: false, error: mensagemDoMotivo("devolucao_sem_original") }
  return lancar(admin, e.pedido, e.chave, () =>
    admin.supabase.rpc("registrar_saida", {
      p_pedido: e.pedido,
      p_motivo: e.motivo,
      p_valor: reais(e.valorCentavos),
      p_data: e.data,
      p_meio: e.meio,
      p_id_transacao: texto(e.idTransacao, 64) ?? undefined,
      p_devolve: e.devolve ?? undefined,
      p_observacao: texto(e.observacao, 500) ?? undefined,
      p_chave: e.chave,
      p_confirmo_repetido: e.confirmoRepetido === true,
      p_confirmo_inconsistencia: e.confirmoInconsistencia === true,
    })
  )
}

export async function anularMovimento(e: EntradaAnulacao): Promise<ResultadoLancamento> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!UUID.test(e.pedido) || !UUID.test(e.movimento) || !UUID.test(e.chave)) {
    return { success: false, error: "Lançamento ou envio inválido. Recarregue a página." }
  }
  const motivo = texto(e.motivo, 500)
  if (!motivo || motivo.length < 5) return { success: false, error: mensagemDoMotivo("motivo_obrigatorio") }
  return lancar(admin, e.pedido, e.chave, () =>
    admin.supabase.rpc("anular_movimento", {
      p_movimento: e.movimento,
      p_motivo: motivo,
      p_chave: e.chave,
      p_confirmo_inconsistencia: e.confirmoInconsistencia === true,
    })
  )
}

type Resposta = { data: unknown; error: { code?: string; message?: string; hint?: string | null; details?: string | null } | null }

async function lancar(admin: Admin, pedido: string, chave: string, chamada: () => PromiseLike<Resposta>): Promise<ResultadoLancamento> {
  let resposta: Resposta
  try {
    resposta = await chamada()
  } catch (error: unknown) {
    console.error("Exceção ao lançar no livro financeiro:", error instanceof Error ? error.message : "erro")
    return resolverPelaChave(admin, pedido, chave)
  }
  const { data, error } = resposta
  if (error) {
    if (podeTerGravado(error)) {
      console.error("Erro sem garantia de que nada foi gravado no livro:", error.code, error.message)
      return resolverPelaChave(admin, pedido, chave)
    }
    if (error.code === "42501") return NAO_AUTORIZADO
    if (error.code === "P0002") return { success: false, error: "Pedido ou lançamento não encontrado. Recarregue a página." }
    if (error.code === "55P03") return { success: false, error: "O pedido está ocupado por outra operação. Nada foi gravado; tente de novo em instantes." }
    if (error.code === "22023") {
      const motivo = error.hint ?? undefined
      return {
        success: false,
        motivo,
        confirmavel: !!motivo && (CONFIRMAVEIS as readonly string[]).includes(motivo),
        error: mensagemDoMotivo(motivo, error.details),
      }
    }
    console.error("Recusa do banco ao lançar no livro:", error.code, error.message)
    return { success: false, error: "O banco recusou o lançamento; nada foi gravado. Tente de novo." }
  }
  revalidar(pedido)
  const r = (data ?? {}) as Movimento & { repetido?: boolean }
  return { success: true, movimento: r, repetido: r.repetido === true }
}

/**
 * A resposta se perdeu: procura o lançamento pela chave. Achou, foi gravado.
 * Não achou, pode estar sendo gravado: incerto (reenviar com a mesma chave).
 */
async function resolverPelaChave(admin: Admin, pedido: string, chave: string): Promise<ResultadoLancamento> {
  revalidar(pedido)
  try {
    const { data, error } = await admin.supabase.from("movimentos_do_pedido").select("*").eq("chave", chave).maybeSingle()
    if (!error && data) return { success: true, movimento: data as unknown as Movimento, repetido: true }
  } catch {
    // segue para incerto
  }
  return { success: false, uncertain: true, error: INCERTO }
}

function revalidar(pedido: string) {
  try {
    revalidatePath(`/admin/pedidos/${pedido}`)
    revalidatePath("/admin/pagamentos")
  } catch (error: unknown) {
    console.error("Erro ao revalidar as páginas de pagamentos:", error)
  }
}
