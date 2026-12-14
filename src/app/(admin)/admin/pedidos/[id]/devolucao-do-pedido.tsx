import { PackageCheck } from "lucide-react"
import { formatDateTime } from "@/lib/format"
import type { Devolucao } from "@/lib/pedidos/devolucao"

const MODO: Record<Devolucao["modo"], string> = {
  integral: "Devolução integral (cancelado antes da produção)",
  decisao: "Devolução decidida no cancelamento (pedido em produção ou pronto)",
  sem_materiais: "O pedido não reservou materiais",
  sem_registro: "Pedido antigo, sem registro da reserva: nada voltou ao estoque automaticamente",
}

/**
 * O que voltou ao estoque no cancelamento (item 39c-1): o registro gravado pelo
 * banco na mesma transação, que não muda depois. Só leitura.
 */
export function DevolucaoDoPedido({ devolucao, nomes }: { devolucao: Devolucao; nomes: Record<string, string> }) {
  const nome = (id: string) => nomes[id] ?? "Material removido do catálogo"
  const materiais = Object.entries(devolucao.materiais)
  const naoDevolvidos = Object.entries(devolucao.nao_devolvidos)
  return (
    <section data-testid="devolucao-do-pedido" data-modo={devolucao.modo} className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
      <div className="flex items-center gap-2 border-b border-border p-5">
        <PackageCheck className="h-5 w-5 text-primary" />
        <h2 className="font-display text-lg font-semibold text-foreground">Devolução ao estoque</h2>
      </div>
      <div className="space-y-3 p-5 text-sm">
        <p className="text-foreground">{MODO[devolucao.modo]}</p>
        {materiais.length > 0 && (
          <ul className="space-y-1">
            {materiais.map(([id, n]) => (
              <li key={id} className="flex justify-between gap-3" data-material={id}>
                <span className="text-muted-foreground">{nome(id)}</span>
                <span className="font-medium text-foreground">{n === 0 ? "nada voltou" : n === 1 ? "1 voltou ao estoque" : `${n} voltaram ao estoque`}</span>
              </li>
            ))}
          </ul>
        )}
        {naoDevolvidos.length > 0 && (
          <p className="text-xs text-warning">
            Sem estoque para onde voltar (material removido do catálogo):{" "}
            {naoDevolvidos.map(([id, n]) => `${n} de ${nome(id)}`).join(", ")}.
          </p>
        )}
        <p className="text-xs text-muted-foreground">Registrado em {formatDateTime(devolucao.em)}. Este registro não muda.</p>
      </div>
    </section>
  )
}
