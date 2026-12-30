/**
 * O registro das chamadas e a cota, no banco (migration 20261229000000), pela
 * service role. Só no servidor, e só depois de requireAdmin: a rota da ferramenta e
 * as ações do produto conferem a administração antes de chegar aqui. As funções do
 * banco só executam com a service role (o navegador não tem acesso).
 */
import { createAdminClient } from "@/lib/supabase/admin"
import type { ResumoDoMes } from "@/lib/ia/fotos/custos"
import type { EstadoFinal } from "@/lib/ia/fotos/pedido"
import type { Modo, Paleta } from "@/lib/ia/fotos/presets"

export type Reserva = { ok: true; id: number } | { ok: false; motivo: "repetida" | "em_andamento" | "cota_geracoes" | "cota_dolares" | "revisao" }

export type PedidoDeReserva = {
  conta: string
  produto: string | null
  chave: string
  modelo: string
  /** Só nas fotos; a descrição não tem modo nem paleta. */
  modo: Modo | null
  paleta: Paleta | null
  presetsVersao: string
  comInstrucoes: boolean
  reserva: number
  limiteDolares: number
  limiteGeracoes: number
}

export type Conclusao = {
  id: number
  conta: string
  estado: EstadoFinal
  custoReal: number | null
  uso: Record<string, unknown> | null
  pedido: string | null
  erro: string | null
  sha256: string | null
}

/** O que a geração precisa do banco (os testes trocam por um registro em memória). */
export type Registro = {
  reservar(p: PedidoDeReserva): Promise<Reserva>
  concluir(c: Conclusao): Promise<boolean>
  resumo(): Promise<ResumoDoMes>
}

/** As ferramentas do registro (a migration 20261230000000 acrescentou a descrição). */
export type Ferramenta = "fotos" | "descricao"
const MOTIVOS = new Set(["repetida", "em_andamento", "cota_geracoes", "cota_dolares", "revisao"])

/** O registro de uma ferramenta: a cota, o andamento e a revisão de cada uma ficam separados no banco. */
export const registroDaFerramenta = (ferramenta: Ferramenta): Registro => ({
  async reservar(p) {
    const { data, error } = await createAdminClient().rpc("ia_reservar", {
      p_ferramenta: ferramenta,
      p_conta: p.conta,
      p_produto: p.produto as string,
      p_chave: p.chave,
      p_modelo: p.modelo,
      p_modo: p.modo as string,
      p_paleta: p.paleta as string,
      p_presets_versao: p.presetsVersao,
      p_com_instrucoes: p.comInstrucoes,
      p_reserva: p.reserva,
      p_limite_dolares: p.limiteDolares,
      p_limite_geracoes: p.limiteGeracoes,
    })
    if (error) throw new Error(`ia_reservar: ${error.code ?? error.message}`)
    const r = data as { ok?: boolean; id?: number; motivo?: string } | null
    if (r?.ok === true && typeof r.id === "number") return { ok: true, id: r.id }
    if (r?.ok === false && typeof r.motivo === "string" && MOTIVOS.has(r.motivo)) return { ok: false, motivo: r.motivo as Exclude<Reserva, { ok: true }>["motivo"] }
    throw new Error("ia_reservar: resposta inesperada")
  },
  async concluir(c) {
    const { data, error } = await createAdminClient().rpc("ia_concluir", {
      p_id: c.id,
      p_conta: c.conta,
      p_estado: c.estado,
      p_custo_real: c.custoReal as number,
      p_uso: (c.uso ?? null) as never,
      p_pedido: c.pedido as string,
      p_erro: c.erro as string,
      p_sha256: c.sha256 as string,
    })
    if (error) throw new Error(`ia_concluir: ${error.code ?? error.message}`)
    return data === true
  },
  async resumo() {
    const { data, error } = await createAdminClient().rpc("ia_resumo_do_mes", { p_ferramenta: ferramenta })
    if (error) throw new Error(`ia_resumo_do_mes: ${error.code ?? error.message}`)
    const r = (data ?? {}) as Partial<ResumoDoMes>
    return { geracoes: Number(r.geracoes) || 0, comprometido: Number(r.comprometido) || 0, em_andamento: r.em_andamento === true, revisao_pendente: r.revisao_pendente === true }
  },
})

/** O registro da edição de fotografias (o mesmo de antes da descrição). */
export const registroDoBanco: Registro = registroDaFerramenta("fotos")

/** Das impressões digitais dadas, as de gerações concluídas da conta. Falha: lança (quem chama decide). */
export async function impressoesConhecidas(conta: string, sha256: string[]): Promise<Set<string>> {
  if (sha256.length === 0) return new Set()
  const { data, error } = await createAdminClient().rpc("ia_impressoes_conhecidas", { p_conta: conta, p_sha256: sha256 })
  if (error) throw new Error(`ia_impressoes_conhecidas: ${error.code ?? error.message}`)
  return new Set((data ?? []) as string[])
}

/** Liga o arquivo salvo à geração. Falha: só o log (o prefixo ia- do arquivo já marca a origem). */
export async function registrarCaminho(conta: string, sha256: string, caminho: string): Promise<void> {
  const { error } = await createAdminClient().rpc("ia_registrar_caminho", { p_conta: conta, p_sha256: sha256, p_caminho: caminho })
  if (error) console.error("ia: não deu para ligar o arquivo salvo à geração:", error.code ?? error.message)
}
