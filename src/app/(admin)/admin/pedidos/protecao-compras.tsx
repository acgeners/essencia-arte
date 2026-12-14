import { AlertTriangle, ShieldCheck } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { configuracaoDaOrigem } from "@/lib/checkout/origem"
import { avaliarLimpeza, type EstadoLimpeza } from "@/lib/checkout/protecao"

type Situacao = "ok" | "sem_configuracao" | "sem_ip" | "app_anterior"
type Estado = EstadoLimpeza & {
  pedidos_24h: Partial<Record<Situacao, number>>
  recusas_24h: Partial<Record<"telefone" | "origem", number>>
}

/**
 * Estado da proteção contra pedidos abusivos (item 39b), para a administradora.
 * Distingue: configuração ausente (conferida no servidor, sem depender de
 * pedidos); pedidos recentes sem proteção por origem, por motivo (sem IP, sem
 * configuração, versão anterior do site); a rotina de limpeza (aguardando a
 * primeira execução, comprovada, falha ou atraso); e o funcionamento normal.
 * As horas são as do banco. A loja vende em todos os casos: sem origem, vale o
 * limite por telefone.
 */
export async function ProtecaoCompras() {
  const conf = configuracaoDaOrigem()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("estado_protecao_compras")
  const estado = error ? null : (data as unknown as Estado)

  const alertas: string[] = []
  let tipo: "sem_configuracao" | "falha_identificacao" | "sem_protecao" | "falha_limpeza" | "sem_estado" | null = null
  if (!conf.ok) {
    tipo = "sem_configuracao"
    alertas.push(`Proteção por origem desligada: ${conf.problemas.join("; ")}. A loja continua vendendo, com o limite por telefone.`)
  }
  let limpeza: ReturnType<typeof avaliarLimpeza> | null = null
  let semProtecao = ""
  if (!estado) {
    tipo ??= "sem_estado"
    alertas.push("Não foi possível ler o estado da proteção contra abuso. Recarregue a página.")
  } else {
    const p = estado.pedidos_24h
    const semIp = p.sem_ip ?? 0
    const semConf = p.sem_configuracao ?? 0
    const anterior = p.app_anterior ?? 0
    const total = semIp + semConf + anterior
    if (total > 0) {
      semProtecao = `${total} ${total === 1 ? "pedido" : "pedidos"} das últimas 24 h sem proteção por origem (sem IP: ${semIp}; sem configuração: ${semConf}; versão anterior do site: ${anterior}).`
    }
    if (semIp > 0) {
      tipo ??= "falha_identificacao"
      alertas.push(
        `Falha ao identificar a origem em ${semIp} ${semIp === 1 ? "pedido" : "pedidos"} nas últimas 24 h: confira o cabeçalho de origem da hospedagem (ORIGEM_CABECALHO). ${semProtecao}`
      )
    } else if (semConf > 0 || anterior > 0) {
      tipo ??= "sem_protecao"
      alertas.push(`${semProtecao} Se o site já está atualizado e configurado, isso deixa de aparecer em 24 h.`)
    }
    limpeza = avaliarLimpeza(estado)
    if (limpeza.situacao === "falha") {
      tipo ??= "falha_limpeza"
      alertas.push(limpeza.texto)
    }
  }

  const recusas = estado ? `${estado.recusas_24h.telefone ?? 0} por telefone, ${estado.recusas_24h.origem ?? 0} por origem` : "—"
  if (alertas.length === 0) {
    return (
      <div data-testid="protecao-compras" data-estado="normal" data-limpeza={limpeza?.situacao} className="space-y-0.5 text-xs text-muted-foreground">
        <p className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-success" />
          Proteção contra pedidos abusivos ativa. Recusas por limite nas últimas 24 h: {recusas}.
        </p>
        {limpeza && <p className="pl-6">{limpeza.texto}</p>}
      </div>
    )
  }
  return (
    <div
      role="alert"
      data-testid="protecao-compras"
      data-estado={tipo ?? "falha"}
      data-limpeza={limpeza?.situacao}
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
        {limpeza && limpeza.situacao !== "falha" && <p className="text-xs text-muted-foreground">{limpeza.texto}</p>}
        <p className="text-xs text-muted-foreground">Recusas por limite nas últimas 24 h: {recusas}.</p>
      </div>
    </div>
  )
}
