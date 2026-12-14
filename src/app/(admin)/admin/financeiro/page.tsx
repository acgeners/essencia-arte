import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, Repeat, Scale } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { agoraDoServidor } from "@/server/agora"
import { getResumoFinanceiro } from "@/server/queries/pagamentos"
import { ROTULO_MEIO, ROTULO_SITUACAO, diaEmSaoPaulo, type Meio, type Situacao } from "@/lib/pagamentos/livro"

export const metadata = {
  title: "Financeiro | Admin",
}

const DATA = /^\d{4}-\d{2}-\d{2}$/
const dataBr = (d: string) => d.split("-").reverse().join("/")

/**
 * Financeiro pelo livro (item 39c-2b), agregado no banco (sem truncar):
 *   - caixa do período: só dinheiro externo (recebimentos e saídas), pela data no banco;
 *   - transferências internas (aplicações entre pedidos): à parte, não são dinheiro novo;
 *   - posição agora: o que falta receber, a devolver, excedentes, inconsistências e sem registro;
 *   - valor dos pedidos: NÃO é caixa. Lucro não é calculado: o sistema não conhece os custos.
 */
export default async function AdminFinancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams
  const hoje = diaEmSaoPaulo(agoraDoServidor())
  const ate = params.ate && DATA.test(params.ate) ? params.ate : hoje
  const de = params.de && DATA.test(params.de) ? params.de : `${hoje.slice(0, 8)}01`
  const r = await getResumoFinanceiro(de, ate)
  const caixa = r.caixa
  const saidas = Number(caixa.reembolsos) + Number(caixa.estornos)
  const pos = (s: Situacao) => r.posicao[s] ?? { pedidos: 0, valor: 0 }

  const linhasPosicao: { s: Situacao; rotulo: string; mostraValor: boolean }[] = [
    { s: "aguardando_entrada", rotulo: "Entradas aguardadas (pedidos aguardando pagamento)", mostraValor: true },
    { s: "entrada_parcial", rotulo: "Entradas parciais: falta receber", mostraValor: true },
    { s: "entrada_recebida", rotulo: "Entradas recebidas, aguardando confirmar o pedido", mostraValor: false },
    { s: "restante_a_receber", rotulo: "Restante a receber (pedidos em andamento)", mostraValor: true },
    { s: "restante_nao_registrado", rotulo: "Entregues com saldo a receber", mostraValor: true },
    { s: "a_devolver", rotulo: "A devolver (cancelados com valor recebido)", mostraValor: true },
    { s: "excedente", rotulo: "Pago a mais (excedente)", mostraValor: true },
    { s: "inconsistente", rotulo: "Inconsistentes: a recuperar", mostraValor: true },
    { s: "confirmado_sem_lancamento", rotulo: ROTULO_SITUACAO.confirmado_sem_lancamento.titulo, mostraValor: false },
    { s: "entregue_sem_lancamento", rotulo: ROTULO_SITUACAO.entregue_sem_lancamento.titulo, mostraValor: false },
    { s: "anterior_ao_registro", rotulo: "Anteriores ao registro financeiro (sem conclusão)", mostraValor: false },
  ]

  const cartoes = [
    { label: "Recebido no período", value: formatBRL(Number(caixa.recebido)), hint: `${caixa.lancamentos} ${Number(caixa.lancamentos) === 1 ? "lançamento externo" : "lançamentos externos"}`, icon: ArrowDownRight },
    { label: "Reembolsos e estornos", value: formatBRL(saidas), hint: `${formatBRL(Number(caixa.reembolsos))} reembolsos · ${formatBRL(Number(caixa.estornos))} estornos`, icon: ArrowUpRight },
    { label: "Saldo de caixa do período", value: formatBRL(Number(caixa.recebido) - saidas), hint: "Recebido menos saídas, pela data no banco", icon: Scale },
    { label: "Aplicado entre pedidos", value: formatBRL(Number(r.interno.aplicado)), hint: `${r.interno.aplicacoes} ${Number(r.interno.aplicacoes) === 1 ? "aplicação" : "aplicações"} · interno, não é dinheiro novo`, icon: Repeat },
  ]

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Financeiro</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pelo livro financeiro: o caixa é o que foi registrado como recebido ou devolvido; o valor dos pedidos aparece à parte e não é
          dinheiro recebido. Lucro não é calculado (o sistema não conhece os custos).
        </p>
        <form className="mt-3 flex flex-wrap items-end gap-3 text-sm" method="get">
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">De</span>
            <input type="date" name="de" defaultValue={de} max={hoje} className="rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5" />
          </label>
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">Até</span>
            <input type="date" name="ate" defaultValue={ate} max={hoje} className="rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5" />
          </label>
          <button type="submit" className="rounded-[var(--radius-md)] border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">
            Ver período
          </button>
          <span className="text-xs text-muted-foreground">{dataBr(de)} a {dataBr(ate)}</span>
        </form>
      </div>

      <section data-testid="caixa" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cartoes.map((c) => (
          <div key={c.label} className="rounded-[var(--radius-lg)] border border-border bg-card p-5 shadow-soft">
            <div className="flex items-center gap-2">
              <c.icon className="h-4 w-4 text-primary" />
              <p className="text-sm font-medium text-muted-foreground">{c.label}</p>
            </div>
            <p className="mt-2 text-2xl font-bold text-foreground" data-cartao={c.label}>{c.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>
          </div>
        ))}
      </section>

      {Object.keys(caixa.por_meio).length > 0 && (
        <section className="rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:px-6">
          <h2 className="font-display text-lg font-semibold text-foreground">Caixa por meio</h2>
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1">Meio</th><th>Entradas</th><th>Saídas</th></tr>
            </thead>
            <tbody>
              {Object.entries(caixa.por_meio).map(([meio, v]) => (
                <tr key={meio} className="border-t border-border">
                  <td className="py-1">{ROTULO_MEIO[meio as Meio] ?? meio}</td>
                  <td>{formatBRL(Number(v.entradas))}</td>
                  <td>{formatBRL(Number(v.saidas))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section data-testid="posicao" className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft">
        <h2 className="border-b border-border p-4 font-display text-lg font-semibold text-foreground sm:px-6">Posição agora</h2>
        <ul className="divide-y divide-border text-sm">
          {linhasPosicao.map(({ s, rotulo, mostraValor }) => (
            <li key={s} data-situacao={s} className="flex items-center justify-between gap-3 px-4 py-2 sm:px-6">
              <span className="text-foreground">{rotulo}</span>
              <span className="text-right">
                {mostraValor && <span className="font-semibold text-foreground">{formatBRL(Number(pos(s).valor))} · </span>}
                <span className="text-muted-foreground">{pos(s).pedidos} {pos(s).pedidos === 1 ? "pedido" : "pedidos"}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-6">
          A lista de cada situação está em <Link href="/admin/pagamentos" className="text-primary hover:underline">Pagamentos</Link>.
        </p>
      </section>

      <section data-testid="valor-pedidos" className="rounded-[var(--radius-xl)] border border-border bg-card p-4 shadow-soft sm:px-6">
        <h2 className="font-display text-lg font-semibold text-foreground">Valor dos pedidos (não é caixa)</h2>
        <p className="mt-1 text-xs text-muted-foreground">O total dos pedidos, recebido ou não. Serve para acompanhar vendas, não o dinheiro em conta.</p>
        <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <p>Em andamento: <span className="font-semibold">{formatBRL(Number(r.pedidos.em_andamento.valor))}</span> ({r.pedidos.em_andamento.pedidos} pedidos)</p>
          <p>Entregues: <span className="font-semibold">{formatBRL(Number(r.pedidos.entregues.valor))}</span> ({r.pedidos.entregues.pedidos} pedidos)</p>
        </div>
      </section>
    </div>
  )
}
