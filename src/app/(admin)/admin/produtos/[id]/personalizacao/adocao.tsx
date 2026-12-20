"use client"

/**
 * Seguir o padrão da categoria, com a prévia (onda 4; docs/MELHORIAS-PAINEL.md §9):
 * o que fica, o que muda, o que entra e o que sai, nos campos e nas opções, antes
 * de confirmar. A confirmação vai com o mapa mostrado e as versões do produto e do
 * padrão desta prévia: se algum dos dois mudou depois, nada muda e a janela pede
 * para recarregar.
 */
import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { Janela } from "@/components/ui/dialog"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { casarComPadrao, mudancasDeVinculos, type CampoDaPrevia } from "@/lib/montagem/padrao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"
import { seguirPadrao } from "./actions"

const ROTULO: Record<CampoDaPrevia["situacao"], string> = {
  mantido: "Ficam iguais",
  alterado: "Mudam",
  novo: "Entram (vêm do padrão)",
  removido: "Saem (só existem neste produto)",
}

export function DialogoDeAdocao({
  produto, gravada, vinculos, padrao, categoria, opcoes, onFechar, onAdotado, onRecarregar,
}: {
  produto: { id: string; name: string }
  gravada: Configuracao
  vinculos: string[]
  padrao: { config: Configuracao; vinculos: string[] }
  categoria: string
  opcoes: OpcaoDoPainel[]
  onFechar: () => void
  onAdotado: () => void
  onRecarregar: () => void
}) {
  const nome = (id: string) => opcoes.find((o) => o.id === id)?.name
  // Calculado uma vez por abertura: o mapa confirmado é o desta prévia (os ids novos das colisões não mudam).
  const [casamento] = useState(() => casarComPadrao(padrao.config, gravada, nome))
  const [vinc] = useState(() => mudancasDeVinculos(new Set(vinculos), new Set(padrao.vinculos), new Map(opcoes.map((o) => [o.id, o.type])), nome))
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<{ mensagem: string; conflito: boolean } | null>(null)
  const grupos = (["mantido", "alterado", "novo", "removido"] as const).map((s) => ({ s, campos: casamento.campos.filter((c) => c.situacao === s) }))
  const nadaMuda = grupos.every((g) => g.s === "mantido" || g.campos.length === 0) && !casamento.ordemMuda && vinc.entram.length === 0 && vinc.saem.length === 0

  async function confirmar() {
    setEnviando(true)
    setErro(null)
    try {
      const r = await seguirPadrao({ produtoId: produto.id, versaoProduto: gravada.versao, versaoPadrao: padrao.config.versao, mapa: casamento.mapa })
      if (r.ok) return onAdotado()
      setErro({ mensagem: r.erro, conflito: !!r.conflito })
    } catch {
      setErro({ mensagem: "Falha de comunicação: não deu para confirmar. Recarregue a página para ver a situação atual.", conflito: true })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Janela titulo={`Seguir o padrão de "${categoria}"?`} aoFechar={onFechar} ocupado={enviando} className="max-w-2xl">
      <div className="space-y-4 text-sm" data-testid="previa-adocao">
        <p className="text-muted-foreground">
          &quot;{produto.name}&quot; passa a usar a personalização do padrão da categoria e a receber as mudanças futuras dele.
          Depois, ela só se edita pelo padrão (os demais dados do produto continuam editáveis).
        </p>
        {nadaMuda ? (
          <p className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-foreground" data-testid="adocao-sem-mudanca">
            A personalização continua exatamente a mesma: nada muda na loja nem nas peças já na sacola.
          </p>
        ) : (
          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Peças já na sacola continuam valendo nos campos que ficam iguais. Nos que mudam ou saem, valem as regras de sempre: o preço é
            recalculado e, se uma escolha não valer mais, o cliente revisa a peça.
          </p>
        )}
        {grupos.filter((g) => g.campos.length > 0).map((g) => (
          <section key={g.s} data-testid={`adocao-${g.s}`}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{ROTULO[g.s]} ({g.campos.length})</h3>
            <ul className="mt-1 space-y-1">
              {g.campos.map((c) => (
                <li key={`${g.s}-${c.id}`} className="rounded-md border border-border px-3 py-1.5">
                  <span className="font-medium text-foreground">{c.rotulo}</span>
                  {c.mudancas.length > 0 && (
                    <ul className="mt-0.5 list-disc pl-5 text-xs text-muted-foreground">
                      {c.mudancas.map((m, k) => <li key={k}>{m}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {casamento.ordemMuda && <p className="text-xs text-muted-foreground">Os campos que ficam passam a seguir a ordem do padrão.</p>}
        {casamento.ambiguos.length > 0 && (
          <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-xs text-foreground" data-testid="adocao-ambiguos">
            Sem correspondência segura (há mais de um com o mesmo nome): {casamento.ambiguos.map((a) => `"${a}"`).join(", ")}. Esses entram
            como novos, e os deste produto saem.
          </p>
        )}
        {(vinc.entram.length > 0 || vinc.saem.length > 0) && (
          <section data-testid="adocao-opcoes">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opções oferecidas</h3>
            {vinc.entram.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Passam a ser oferecidas: {vinc.entram.join(", ")}.</p>}
            {vinc.saem.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Deixam de ser oferecidas: {vinc.saem.join(", ")}.</p>}
          </section>
        )}
        {erro && (
          <div role="alert" className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" data-testid="erro-adocao">
            <p className="font-medium">{erro.mensagem}</p>
            {erro.conflito && (
              <button type="button" onClick={onRecarregar} className="flex items-center gap-1 rounded-md border border-destructive/40 px-3 py-1.5 text-xs font-medium hover:bg-destructive/10">
                <RefreshCw className="h-3.5 w-3.5" /> Recarregar a versão atual
              </button>
            )}
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button type="button" onClick={onFechar} disabled={enviando} className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted">Cancelar</button>
        <button type="button" onClick={confirmar} disabled={enviando}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
          {enviando ? "Aplicando..." : "Seguir o padrão"}
        </button>
      </div>
    </Janela>
  )
}
