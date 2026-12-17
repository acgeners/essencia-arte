"use client"

/**
 * Pré-visualização (§7.1): o MESMO componente e o mesmo motor da montagem da loja,
 * sobre o rascunho (configuração e vínculos ainda não gravados). Mostra o preço da
 * peça e o que ainda falta, como a loja mostraria.
 */
import { useMemo, useState } from "react"
import { Eye, RotateCcw } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { CamposDaPersonalizacao } from "@/components/public/wizard/campos-personalizacao"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { precoDaPeca, problemasDaPeca, resolver, type OpcaoDoCatalogo, type Respostas } from "@/lib/montagem/motor"

export function Previa({
  config, valida, produtoId, precoBase, opcoes,
}: {
  config: Configuracao
  /** Sem problemas de configuração (a prévia só roda sobre configuração válida). */
  valida: boolean
  produtoId: string
  precoBase: number
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>
}) {
  const [respostas, setRespostas] = useState<Respostas>({})
  const resolucao = useMemo(() => (valida ? resolver(config, produtoId, opcoes, respostas) : null), [valida, config, produtoId, opcoes, respostas])
  const preco = resolucao ? precoDaPeca(precoBase, resolucao) : null
  const pendencias = valida ? problemasDaPeca(config, produtoId, opcoes, respostas, { conferirEstoque: true }) : []
  const algumVisivel = resolucao?.campos.some((c) => c.aplicavel) ?? false

  return (
    <aside className="rounded-[var(--radius-lg)] border border-border bg-background p-4" data-testid="previa-personalizacao" aria-label="Prévia na loja">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-foreground"><Eye className="h-4 w-4" /> Prévia na loja</h2>
        <button type="button" onClick={() => setRespostas({})} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <RotateCcw className="h-3 w-3" /> Limpar
        </button>
      </div>
      <p className="mb-4 text-[11px] text-muted-foreground">Como o cliente verá, com o que está nesta tela (mesmo antes de salvar). Teste à vontade: nada é gravado.</p>
      {!valida ? (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Corrija os pontos em vermelho para ver a prévia.</p>
      ) : (
        <>
          {algumVisivel ? (
            <CamposDaPersonalizacao config={config} produtoId={produtoId} opcoes={opcoes} respostas={respostas} onChange={setRespostas} />
          ) : (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              {config.campos.length === 0 ? "Sem campos: o cliente compra o produto sem personalização." : "Nenhum campo aparece agora (desativados, sem opções ou com condição)."}
            </p>
          )}
          <div className="mt-5 space-y-1 border-t border-border pt-3 text-sm">
            <div className="flex justify-between text-muted-foreground"><span>Produto</span><span>{formatBRL(precoBase)}</span></div>
            {preco?.porCampo.filter((x) => x.centavos > 0).map((x) => (
              <div key={x.campo} className="flex justify-between text-muted-foreground"><span>{x.rotulo}</span><span>+{formatBRL(x.centavos / 100)}</span></div>
            ))}
            <div className="flex justify-between font-bold text-foreground">
              <span>Preço da peça</span><span data-testid="preco-previa">{formatBRL((preco?.totalCentavos ?? Math.round(precoBase * 100)) / 100)}</span>
            </div>
          </div>
          {pendencias.length > 0 && (
            <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground" data-testid="pendencias-previa">
              {pendencias.map((p, k) => <li key={k}>• {p.mensagem}</li>)}
            </ul>
          )}
        </>
      )}
    </aside>
  )
}
