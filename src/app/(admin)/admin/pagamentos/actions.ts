"use server"

import { revalidatePath } from "next/cache"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { podeTerGravado } from "@/lib/supabase/erros"
import {
  CONFIRMAVEIS,
  LIVRO_DESATUALIZADO,
  MEIOS_RECEBIMENTO,
  MEIOS_SAIDA,
  ROTULO_MEIO_CONSENTIMENTO,
  mensagemDoMotivo,
  type Meio,
  type MeioConsentimento,
  type MotivoSaida,
  type Movimento,
} from "@/lib/pagamentos/livro"

const MEIOS_CONSENTIMENTO = Object.keys(ROTULO_MEIO_CONSENTIMENTO) as MeioConsentimento[]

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
  | { success: false; error: string; motivo?: string; confirmavel?: boolean; uncertain?: boolean; desatualizado?: boolean }

type Admin = NonNullable<Awaited<ReturnType<typeof requireAdmin>>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/
const INCERTO =
  "Não foi possível confirmar o lançamento (falha de comunicação). O formulário guardou o envio: confira a lista e, se ele não aparecer, envie de novo; o mesmo envio nunca é registrado duas vezes."

/**
 * HIG-19: nenhuma operação financeira com base numa tela desatualizada. O livro
 * só cresce (anulação é lançamento novo), então o número de lançamentos do
 * pedido é a versão do que a tela mostrou. Se ele mudou, nada é enviado ao
 * banco, e a tela se atualiza para quem opera conferir de novo. A repetição de
 * um envio já gravado (resposta perdida, mesma chave) passa: o banco devolve o
 * mesmo resultado pela chave, sem duplicar.
 */
async function livroDesatualizado(admin: Admin, pedido: string, versaoLivro: number, chave: string): Promise<boolean> {
  if (!Number.isSafeInteger(versaoLivro) || versaoLivro < 0) return true
  const atual = await admin.supabase.from("movimentos_do_pedido").select("id", { count: "exact", head: true }).eq("order_id", pedido)
  if (atual.error || atual.count === null) return true // sem conferir, não grava
  if (atual.count === versaoLivro) return false
  const [mov, conf] = await Promise.all([
    admin.supabase.from("movimentos_do_pedido").select("id", { count: "exact", head: true }).eq("chave", chave),
    admin.supabase.from("confirmacoes_do_pedido").select("id", { count: "exact", head: true }).eq("chave", chave),
  ])
  return !((mov.count ?? 0) > 0 || (conf.count ?? 0) > 0)
}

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
  /** HIG-19: o número de lançamentos do pedido que a tela mostrou. */
  versaoLivro: number
  confirmoRepetido?: boolean
}

export type EntradaSaida = EntradaRecebimento & {
  motivo: MotivoSaida
  devolve: string | null
  confirmoInconsistencia?: boolean
}

export type EntradaAnulacao = {
  pedido: string
  movimento: string
  motivo: string
  chave: string
  /** HIG-19: o número de lançamentos do pedido que a tela mostrou. */
  versaoLivro: number
  confirmoInconsistencia?: boolean
}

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
  return lancar(admin, e.pedido, e.chave, e.versaoLivro, () =>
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
  return lancar(admin, e.pedido, e.chave, e.versaoLivro, () =>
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
  return lancar(admin, e.pedido, e.chave, e.versaoLivro, () =>
    admin.supabase.rpc("anular_movimento", {
      p_movimento: e.movimento,
      p_motivo: motivo,
      p_chave: e.chave,
      p_confirmo_inconsistencia: e.confirmoInconsistencia === true,
    })
  )
}

type Resposta = { data: unknown; error: { code?: string; message?: string; hint?: string | null; details?: string | null } | null }

async function lancar(
  admin: Admin,
  pedido: string,
  chave: string,
  versaoLivro: number,
  chamada: () => PromiseLike<Resposta>
): Promise<ResultadoLancamento> {
  if (await livroDesatualizado(admin, pedido, versaoLivro, chave)) {
    return { success: false, desatualizado: true, error: LIVRO_DESATUALIZADO }
  }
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

/* ===== Item 39c-2b: confirmações pelo livro e aplicação entre pedidos ===== */

/** O recebimento que a administradora informa na confirmação (nunca presumido). */
export type RecebimentoInformado = {
  valorCentavos: number
  data: string
  meio: Meio
  idTransacao: string | null
  observacao: string | null
}

/**
 * Resultado de confirmar pagamento ou entrega:
 *   - success: confirmado (ou já estava, com esta chave: `repetido`);
 *   - conflict: o pedido mudou depois que a tela abriu; nada foi feito;
 *   - confirmavel: lançamento igual a outro; reenviar com a confirmação e a mesma chave;
 *   - uncertain: a resposta se perdeu; `currentStatus` diz como o pedido está agora;
 *   - outros: recusado; nada foi gravado (nem o recebimento informado).
 */
export type ResultadoConfirmacao =
  | { success: true; status: string; repetido: boolean; saldo: number }
  | {
      success: false
      error: string
      motivo?: string
      detalhe?: string
      confirmavel?: boolean
      uncertain?: boolean
      conflict?: boolean
      currentStatus?: string
      desatualizado?: boolean
    }

function recebimentoJson(r: RecebimentoInformado | null) {
  if (!r) return null
  return {
    valor: reais(r.valorCentavos),
    data: r.data,
    meio: r.meio,
    id_transacao: texto(r.idTransacao, 64),
    observacao: texto(r.observacao, 500),
  }
}

function recebimentoInvalido(r: RecebimentoInformado | null): string | null {
  if (!r) return null
  if (!Number.isSafeInteger(r.valorCentavos) || r.valorCentavos <= 0 || r.valorCentavos > 9_999_999_999) return mensagemDoMotivo("valor_invalido")
  if (typeof r.data !== "string" || !DATA.test(r.data)) return mensagemDoMotivo("data_invalida")
  if (!MEIOS_RECEBIMENTO.includes(r.meio)) return mensagemDoMotivo("meio_invalido")
  return null
}

export async function confirmarPagamento(e: {
  pedido: string
  statusEsperado: string
  recebimento: RecebimentoInformado | null
  chave: string
  /** HIG-19: o número de lançamentos do pedido que a tela mostrou. */
  versaoLivro: number
  confirmoRepetido?: boolean
}): Promise<ResultadoConfirmacao> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!UUID.test(e.pedido) || !UUID.test(e.chave)) return { success: false, error: "Pedido ou envio inválido. Recarregue a página." }
  const invalido = recebimentoInvalido(e.recebimento)
  if (invalido) return { success: false, error: invalido }
  return confirmar(admin, e.pedido, e.chave, e.versaoLivro, "pagamento", "payment_confirmed", () =>
    admin.supabase.rpc("confirmar_pagamento", {
      p_pedido: e.pedido,
      p_status_esperado: e.statusEsperado,
      p_recebimento: recebimentoJson(e.recebimento) ?? undefined,
      p_chave: e.chave,
      p_confirmo_repetido: e.confirmoRepetido === true,
    })
  )
}

export async function confirmarEntrega(e: {
  pedido: string
  statusEsperado: string
  recebimento: RecebimentoInformado | null
  chave: string
  /** HIG-19: o número de lançamentos do pedido que a tela mostrou. */
  versaoLivro: number
  confirmoSaldo?: boolean
  /** Entrega sem quitação (exceção): por que foi feita assim. Obrigatória com o saldo declarado. */
  declaracao?: string | null
  confirmoRepetido?: boolean
}): Promise<ResultadoConfirmacao> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!UUID.test(e.pedido) || !UUID.test(e.chave)) return { success: false, error: "Pedido ou envio inválido. Recarregue a página." }
  const invalido = recebimentoInvalido(e.recebimento)
  if (invalido) return { success: false, error: invalido }
  const declaracao = texto(e.declaracao, 500)
  if (e.confirmoSaldo === true && (declaracao?.length ?? 0) < 10) return { success: false, error: mensagemDoMotivo("declaracao_obrigatoria") }
  return confirmar(admin, e.pedido, e.chave, e.versaoLivro, "entrega", "delivered", () =>
    admin.supabase.rpc("confirmar_entrega", {
      p_pedido: e.pedido,
      p_status_esperado: e.statusEsperado,
      p_recebimento: recebimentoJson(e.recebimento) ?? undefined,
      p_chave: e.chave,
      p_confirmo_saldo: e.confirmoSaldo === true,
      p_confirmo_repetido: e.confirmoRepetido === true,
      p_declaracao: e.confirmoSaldo === true ? declaracao ?? undefined : undefined,
    })
  )
}

async function confirmar(
  admin: Admin,
  pedido: string,
  chave: string,
  versaoLivro: number,
  tipo: "pagamento" | "entrega",
  destino: string,
  chamada: () => PromiseLike<Resposta>
): Promise<ResultadoConfirmacao> {
  if (await livroDesatualizado(admin, pedido, versaoLivro, chave)) {
    return { success: false, desatualizado: true, error: LIVRO_DESATUALIZADO }
  }
  let resposta: Resposta
  try {
    resposta = await chamada()
  } catch (error: unknown) {
    console.error("Exceção ao confirmar pelo livro:", error instanceof Error ? error.message : "erro")
    return resolverConfirmacao(admin, pedido, chave, tipo)
  }
  const { data, error } = resposta
  if (error) {
    if (podeTerGravado(error)) {
      console.error("Erro sem garantia de que nada foi gravado ao confirmar:", error.code, error.message)
      return resolverConfirmacao(admin, pedido, chave, tipo)
    }
    if (error.code === "42501") return NAO_AUTORIZADO
    if (error.code === "P0002") return { success: false, error: "Pedido não encontrado." }
    if (error.code === "EA007") {
      const atual = error.details ?? ""
      return {
        success: false,
        conflict: true,
        currentStatus: atual,
        error: "Este pedido mudou depois que a página foi aberta. Nada foi confirmado nem gravado; confira o pedido antes de agir.",
      }
    }
    if (error.code === "55P03") return { success: false, error: "O pedido está ocupado por outra operação. Nada foi gravado; tente de novo em instantes." }
    if (error.code === "22023") {
      const motivo = error.hint ?? undefined
      return {
        success: false,
        motivo,
        detalhe: error.details ?? undefined,
        confirmavel: motivo === "lancamento_igual",
        error: mensagemDoMotivo(motivo, error.details),
      }
    }
    console.error("Recusa do banco ao confirmar:", error.code, error.message)
    return { success: false, error: "O banco recusou a confirmação; nada foi gravado. Tente de novo." }
  }
  revalidarPedido(pedido)
  const r = (data ?? {}) as { status?: string; repetido?: boolean; saldo?: number }
  return { success: true, status: r.status ?? destino, repetido: r.repetido === true, saldo: Number(r.saldo ?? 0) }
}

/**
 * A resposta se perdeu. A confirmação desta chave, deste pedido e desta
 * operação, gravada na mesma transação da mudança de status, prova que esta
 * solicitação confirmou. Um recebimento com a chave não prova (pode ter sido
 * registrado à parte); sem a confirmação: incerto, dizendo como o pedido está.
 */
async function resolverConfirmacao(admin: Admin, pedido: string, chave: string, tipo: "pagamento" | "entrega"): Promise<ResultadoConfirmacao> {
  revalidarPedido(pedido)
  let atual: string | undefined
  try {
    const { data } = await admin.supabase.from("orders").select("status").eq("id", pedido).maybeSingle()
    atual = data?.status ?? undefined
    const c = await admin.supabase.from("confirmacoes_do_pedido").select("order_id, tipo, status_anterior, saldo_declarado").eq("chave", chave).maybeSingle()
    if (!c.error && c.data && c.data.order_id === pedido && c.data.tipo === tipo) {
      return { success: true, status: tipo === "pagamento" ? "payment_confirmed" : "delivered", repetido: true, saldo: Number(c.data.saldo_declarado ?? 0) }
    }
  } catch {
    // segue para incerto
  }
  return {
    success: false,
    uncertain: true,
    currentStatus: atual,
    error: `Não foi possível confirmar se a mudança foi feita (falha de comunicação).${atual ? ` Neste momento o pedido está como "${atual}".` : ""} Recarregue e confira antes de agir de novo; o mesmo envio nunca é registrado duas vezes.`,
  }
}

function revalidarPedido(pedido: string) {
  try {
    revalidatePath("/admin/pedidos")
    revalidatePath(`/admin/pedidos/${pedido}`)
    revalidatePath("/admin/pagamentos")
    revalidatePath("/admin/financeiro")
  } catch (error: unknown) {
    console.error("Erro ao revalidar as páginas:", error)
  }
}

export type ConsentimentoInformado = { meio: MeioConsentimento; data: string; descricao: string; clienteConcordou: boolean }

/**
 * Aplica um valor disponível de um pedido em outro (39c-2b), com o
 * consentimento do cliente registrado e a confirmação da administradora. Os
 * dois lados são gravados juntos; reenviar com a mesma chave não duplica.
 */
export async function aplicarValor(e: {
  origem: string
  destino: string
  valorCentavos: number
  consentimento: ConsentimentoInformado
  chave: string
  /** HIG-19: o número de lançamentos do pedido de origem que a tela mostrou. */
  versaoLivro: number
  confirmoTitularesDiferentes?: boolean
}): Promise<ResultadoLancamento> {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  if (!UUID.test(e.origem) || !UUID.test(e.destino) || !UUID.test(e.chave)) return { success: false, error: "Pedido ou envio inválido. Recarregue a página." }
  if (e.origem === e.destino) return { success: false, error: mensagemDoMotivo("mesmo_pedido") }
  if (!Number.isSafeInteger(e.valorCentavos) || e.valorCentavos <= 0) return { success: false, error: mensagemDoMotivo("valor_invalido") }
  const c = e.consentimento
  if (!c || c.clienteConcordou !== true || !MEIOS_CONSENTIMENTO.includes(c.meio) || !DATA.test(c.data) || (c.descricao ?? "").trim().length < 10) {
    return { success: false, error: mensagemDoMotivo("consentimento_obrigatorio") }
  }
  const r = await lancar(admin, e.origem, e.chave, e.versaoLivro, () =>
    admin.supabase.rpc("aplicar_valor", {
      p_origem: e.origem,
      p_destino: e.destino,
      p_valor: reais(e.valorCentavos),
      p_consentimento: { meio: c.meio, data: c.data, descricao: c.descricao.trim().slice(0, 500), cliente_concordou: true },
      p_chave: e.chave,
      p_confirmo_titulares_diferentes: e.confirmoTitularesDiferentes === true,
    })
  )
  revalidarPedido(e.destino)
  if (r.success) {
    const par = r.movimento as unknown as { saida?: Movimento; repetido?: boolean }
    return { success: true, movimento: par.saida ?? r.movimento, repetido: par.repetido === true || r.repetido }
  }
  return r
}

export type PedidoParaAplicacao = {
  id: string
  codigo: string
  status: string
  cliente: string
  telefone: string | null
  total: number
  falta: number
}

/** O pedido de destino de uma aplicação, pelo código, para a administradora conferir antes de aplicar. */
export async function buscarPedidoParaAplicacao(codigo: string): Promise<{ ok: true; pedido: PedidoParaAplicacao } | { ok: false; error: string }> {
  const admin = await requireAdmin()
  if (!admin) return { ok: false, error: NAO_AUTORIZADO.error }
  const cod = (codigo ?? "").trim().toUpperCase()
  if (!/^PED-[A-Z0-9]{8}$/.test(cod)) return { ok: false, error: "Informe o código do pedido de destino (PED-XXXXXXXX)." }
  const { data, error } = await admin.supabase.from("orders").select("id, code, status, customer_name, customer_phone, total").eq("code", cod).maybeSingle()
  if (error) return { ok: false, error: "Não foi possível buscar o pedido agora." }
  if (!data) return { ok: false, error: "Pedido não encontrado." }
  const sit = await admin.supabase.from("situacao_financeira").select("liquido").eq("order_id", data.id).maybeSingle()
  const liquido = Number(sit.data?.liquido ?? 0)
  return {
    ok: true,
    pedido: {
      id: data.id,
      codigo: data.code,
      status: data.status,
      cliente: data.customer_name,
      telefone: data.customer_phone,
      total: Number(data.total),
      falta: Math.max(Math.round((Number(data.total) - liquido) * 100) / 100, 0),
    },
  }
}
