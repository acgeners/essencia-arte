import { formatDateTime } from "@/lib/format"

/** O que a avaliação da limpeza lê do estado da proteção (estado_protecao_compras, item 39b). */
export type EstadoLimpeza = {
  agora: string
  registro_mais_antigo: string | null
  limpeza: {
    tarefa: boolean
    ativa?: boolean
    agendador?: boolean
    execucoes?: number
    ultimo_sucesso?: string | null
    ultima_falha?: string | null
  }
}

/** Situação da rotina de limpeza dos dados de origem. */
export type SituacaoLimpeza = "comprovada" | "aguardando_primeira" | "falha"

const H = 3_600_000

/**
 * Avalia a rotina de limpeza (item 39b): "aguardando_primeira" só enquanto ela
 * nunca rodou, está agendada e o agendador do pg_cron está ativo; "comprovada"
 * com uma execução bem-sucedida nas últimas 2 h e nenhuma falha depois; o resto
 * é falha ou atraso, com o motivo. Dados com mais de 72 h são sempre falha.
 */
export function avaliarLimpeza(e: EstadoLimpeza): {
  situacao: SituacaoLimpeza
  texto: string
} {
  const agora = Date.parse(e.agora)
  const l = e.limpeza
  const sucesso = l.ultimo_sucesso ? Date.parse(l.ultimo_sucesso) : null
  const falha = l.ultima_falha ? Date.parse(l.ultima_falha) : null
  const maisAntigo = e.registro_mais_antigo ? Date.parse(e.registro_mais_antigo) : null
  const velho = maisAntigo !== null && agora - maisAntigo > 74 * H
  if (!l.tarefa || l.ativa === false) return { situacao: "falha", texto: "A rotina de limpeza dos dados de origem não está agendada ou está desligada no banco." }
  if (l.agendador === false) return { situacao: "falha", texto: "O agendador de rotinas do banco (pg_cron) não está rodando: a limpeza não acontece." }
  if (falha && (!sucesso || falha > sucesso)) return { situacao: "falha", texto: `A última limpeza dos dados de origem falhou (${formatDateTime(new Date(falha))}).` }
  if (velho) return { situacao: "falha", texto: "Há dados de origem com mais de 72 horas: a limpeza não está acontecendo." }
  if (!sucesso) {
    return (l.execucoes ?? 0) === 0
      ? { situacao: "aguardando_primeira", texto: "Limpeza dos dados de origem: aguardando a primeira execução (de hora em hora, no minuto 7)." }
      : { situacao: "falha", texto: "A limpeza dos dados de origem rodou, mas nunca terminou com sucesso." }
  }
  if (agora - sucesso > 2 * H) return { situacao: "falha", texto: `A limpeza dos dados de origem está atrasada: último sucesso em ${formatDateTime(new Date(sucesso))}.` }
  return { situacao: "comprovada", texto: `Limpeza dos dados de origem funcionando: último sucesso em ${formatDateTime(new Date(sucesso))}.` }
}

