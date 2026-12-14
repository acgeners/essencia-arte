import Link from "next/link"
import { StatusBadge } from "@/components/ui/status-badge"
import { formatBRL } from "@/lib/format"
import type { OrderStatus } from "@/lib/constants"
import { agoraDoServidor } from "@/server/agora"
import { getConciliacao, getPendenciasFinanceiras } from "@/server/queries/pagamentos"
import {
  ROTULO_MEIO,
  ROTULO_MOTIVO_SAIDA,
  ROTULO_SITUACAO,
  SITUACOES_PENDENTES,
  diaEmSaoPaulo,
  resumoDaConciliacao,
  type Meio,
} from "@/lib/pagamentos/livro"

export const metadata = {
  title: "Pagamentos | Admin",
}

const DATA = /^\d{4}-\d{2}-\d{2}$/
const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "")
const reais = (centavos: number) => formatBRL(centavos / 100)

/**
 * Pagamentos (item 39c-2a): pendências do livro financeiro e a conciliação
 * manual com o extrato. Só leitura; os lançamentos são feitos no pedido.
 */
export default async function AdminPagamentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams
  const hoje = diaEmSaoPaulo(agoraDoServidor())
  const ate = params.ate && DATA.test(params.ate) ? params.ate : hoje
  const de = params.de && DATA.test(params.de) ? params.de : `${hoje.slice(0, 8)}01`
  const soSemId = params.sem_id === "1"

  const [pendencias, linhas] = await Promise.all([getPendenciasFinanceiras(), getConciliacao(de, ate)])
  const resumo = resumoDaConciliacao(linhas)
  const visiveis = linhas.filter((l) => !l.anulado && (!soSemId || !l.id_transacao))
  const anulados = linhas.filter((l) => l.anulado)
  const grupos = SITUACOES_PENDENTES.map((s) => ({ s, pedidos: pendencias.filter((p) => p.situacao === s) })).filter((g) => g.pedidos.length > 0)

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Pagamentos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          O livro financeiro dos pedidos: o que foi recebido e o que saiu, registrado no pedido. Mostra só o que foi registrado:
          pedidos anteriores ao registro podem ter valores que não aparecem aqui.
        </p>
      </div>

      <section data-testid="pendencias-financeiras" className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
        <h2 className="border-b border-border p-4 font-display text-lg font-semibold text-foreground sm:px-6">Pendências</h2>
        {grupos.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">Nenhuma pendência financeira.</p>
        ) : (
          <div className="divide-y divide-border">
            {grupos.map(({ s, pedidos }) => (
              <div key={s} data-situacao={s} className="p-4 sm:px-6">
                <h3 className="text-sm font-semibold text-foreground">
                  {ROTULO_SITUACAO[s].titulo} ({pedidos.length})
                </h3>
                <ul className="mt-2 space-y-1">
                  {pedidos.map((p) => (
                    <li key={p.order_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <Link href={`/admin/pedidos/${p.order_id}`} className="font-mono font-medium text-primary hover:underline">
                        {p.code}
                      </Link>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.customer_name}</span>
                      <StatusBadge status={p.status as OrderStatus} />
                      {p.valor_pendente !== null && <span className="font-semibold text-foreground">{formatBRL(Number(p.valor_pendente))}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section data-testid="conciliacao" className="min-w-0 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
        <div className="border-b border-border p-4 sm:px-6">
          <h2 className="font-display text-lg font-semibold text-foreground">Conciliação com o extrato</h2>
          <form className="mt-3 flex flex-wrap items-end gap-3 text-sm" method="get">
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">De</span>
              <input type="date" name="de" defaultValue={de} max={hoje} className="rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5" />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">Até</span>
              <input type="date" name="ate" defaultValue={ate} max={hoje} className="rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5" />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="sem_id" value="1" defaultChecked={soSemId} />
              Só os sem identificador da transação
            </label>
            <button type="submit" className="rounded-[var(--radius-md)] border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">
              Ver período
            </button>
          </form>
        </div>
        <div className="space-y-6 p-4 text-sm sm:px-6">
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Cada PIX do extrato no período aparece aqui (pelo identificador, ou por valor e data).</li>
            <li>Cada lançamento daqui aparece no extrato.</li>
            <li>Diferença: registre o que falta, ou anule no pedido o que está errado, com o motivo.</li>
          </ol>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="totais-conciliacao">
            <p>Entradas: <span className="font-semibold text-success" data-total="entradas">{reais(resumo.entradas)}</span></p>
            <p>Saídas: <span className="font-semibold text-destructive" data-total="saidas">{reais(resumo.saidas)}</span></p>
            <p>Sem identificador: <span className="font-semibold">{resumo.semIdentificador}</span></p>
          </div>

          {resumo.porDia.length > 0 && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="py-1">Dia</th><th>Entradas</th><th>Saídas</th></tr>
                </thead>
                <tbody>
                  {resumo.porDia.map((d) => (
                    <tr key={d.dia} className="border-t border-border"><td className="py-1">{dataBr(d.dia)}</td><td>{reais(d.entradas)}</td><td>{reais(d.saidas)}</td></tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="py-1">Meio</th><th>Entradas</th><th>Saídas</th></tr>
                </thead>
                <tbody>
                  {resumo.porMeio.map((m) => (
                    <tr key={m.meio} className="border-t border-border"><td className="py-1">{ROTULO_MEIO[m.meio as Meio] ?? m.meio}</td><td>{reais(m.entradas)}</td><td>{reais(m.saidas)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {visiveis.length === 0 ? (
            <p className="text-center text-muted-foreground">Nenhum lançamento no período.</p>
          ) : (
            <table className="w-full text-xs" data-testid="lancamentos-conciliacao">
              <thead className="text-left text-muted-foreground">
                <tr><th className="py-1">Data</th><th>Pedido</th><th>Tipo</th><th>Meio</th><th>Identificador</th><th className="text-right">Valor</th></tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.id} className="border-t border-border">
                    <td className="py-1">{dataBr(l.data_no_banco)}</td>
                    <td><Link href={`/admin/pedidos/${l.order_id}`} className="font-mono text-primary hover:underline">{l.codigo}</Link></td>
                    <td>{l.tipo === "recebimento" ? "Recebimento" : ROTULO_MOTIVO_SAIDA[l.motivo ?? "reembolso"]}</td>
                    <td>{l.meio ? ROTULO_MEIO[l.meio] : ""}</td>
                    <td className="max-w-[12rem] truncate font-mono">{l.id_transacao ?? "—"}</td>
                    <td className={l.tipo === "recebimento" ? "text-right text-success" : "text-right text-destructive"}>
                      {l.tipo === "recebimento" ? "+" : "−"} {formatBRL(Number(l.valor))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {anulados.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground">Anulados no período (fora dos totais)</h3>
              <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                {anulados.map((l) => (
                  <li key={l.id} className="line-through">
                    {dataBr(l.data_no_banco)} · {l.codigo} · {l.tipo === "recebimento" ? "+" : "−"} {formatBRL(Number(l.valor))}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
