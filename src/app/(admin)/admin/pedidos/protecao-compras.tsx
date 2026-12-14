import { AlertTriangle, ShieldCheck } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { configuracaoDaOrigem } from "@/lib/checkout/origem"
import { formatDateTime } from "@/lib/format"

type Estado = {
  agora: string
  pedidos_24h: Partial<Record<"ok" | "sem_configuracao" | "sem_ip" | "app_anterior", number>>
  recusas_24h: Partial<Record<"telefone" | "origem", number>>
  registro_mais_antigo: string | null
  limpeza: { tarefa: boolean; ativa?: boolean; ultimo_sucesso?: string | null; ultima_falha?: string | null }
}

const H = 3_600_000

/**
 * Estado da proteção contra pedidos abusivos (item 39b), para a administradora.
 * Distingue: configuração ausente (conferida no servidor, sem depender de
 * pedidos), falha na identificação da origem (pedidos recentes sem IP) e
 * funcionamento normal; e a saúde da limpeza dos dados de origem. As horas são
 * as do banco. A loja vende em todos os casos: sem origem, vale o limite por telefone.
 */
export async function ProtecaoCompras() {
  const conf = configuracaoDaOrigem()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("estado_protecao_compras")
  const estado = error ? null : (data as unknown as Estado)

  const alertas: string[] = []
  let tipo: "sem_configuracao" | "falha_identificacao" | "falha_limpeza" | "sem_estado" | null = null
  if (!conf.ok) {
    tipo = "sem_configuracao"
    alertas.push(`Proteção por origem desligada: ${conf.problemas.join("; ")}. A loja continua vendendo, com o limite por telefone.`)
  }
  if (!estado) {
    tipo ??= "sem_estado"
    alertas.push("Não foi possível ler o estado da proteção contra abuso. Recarregue a página.")
  } else {
    const semIp = estado.pedidos_24h.sem_ip ?? 0
    if (semIp > 0) {
      tipo ??= "falha_identificacao"
      alertas.push(
        `Falha ao identificar a origem em ${semIp} ${semIp === 1 ? "pedido" : "pedidos"} nas últimas 24 h: confira o cabeçalho de origem da hospedagem (ORIGEM_CABECALHO).`
      )
    }
    const agora = Date.parse(estado.agora)
    const l = estado.limpeza
    const sucesso = l.ultimo_sucesso ? Date.parse(l.ultimo_sucesso) : null
    const falha = l.ultima_falha ? Date.parse(l.ultima_falha) : null
    const maisAntigo = estado.registro_mais_antigo ? Date.parse(estado.registro_mais_antigo) : null
    if (!l.tarefa || l.ativa === false) {
      tipo ??= "falha_limpeza"
      alertas.push("A rotina de limpeza dos dados de origem não está agendada ou está desligada no banco.")
    } else if (falha && (!sucesso || falha > sucesso)) {
      tipo ??= "falha_limpeza"
      alertas.push(`A última limpeza dos dados de origem falhou (${formatDateTime(new Date(falha))}).`)
    } else if (sucesso && agora - sucesso > 2 * H) {
      tipo ??= "falha_limpeza"
      alertas.push(`A limpeza dos dados de origem está atrasada: último sucesso em ${formatDateTime(new Date(sucesso))}.`)
    }
    if (maisAntigo && agora - maisAntigo > 74 * H) {
      tipo ??= "falha_limpeza"
      alertas.push("Há dados de origem com mais de 72 horas: a limpeza não está acontecendo.")
    }
  }

  const recusas = estado ? `${estado.recusas_24h.telefone ?? 0} por telefone, ${estado.recusas_24h.origem ?? 0} por origem` : "—"
  if (alertas.length === 0) {
    return (
      <p data-testid="protecao-compras" data-estado="normal" className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 text-success" />
        Proteção contra pedidos abusivos ativa. Recusas por limite nas últimas 24 h: {recusas}.
      </p>
    )
  }
  return (
    <div
      role="alert"
      data-testid="protecao-compras"
      data-estado={tipo ?? "falha"}
      className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-warning/50 bg-warning/10 p-4 text-sm"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <div className="space-y-1 text-foreground">
        <p className="font-semibold">Proteção contra pedidos abusivos precisa de atenção</p>
        <ul className="list-disc space-y-1 pl-4">
          {alertas.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Recusas por limite nas últimas 24 h: {recusas}.</p>
      </div>
    </div>
  )
}
