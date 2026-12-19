"use client"

/**
 * Pré-visualização (§7.1): o MESMO componente e o mesmo motor da montagem da loja,
 * sobre o rascunho (configuração e vínculos ainda não gravados). Mostra o preço da
 * peça e o que ainda falta, como a loja mostraria.
 *
 * Onda 1b (item 2), só a moldura do painel (o componente da loja não muda):
 *   - computador: altura limitada à janela, corpo com rolagem própria e o preço da
 *     peça num rodapé sempre visível; "Recolher" deixa só o preço, e a escolha fica
 *     guardada no navegador;
 *   - celular e telas até 1279 px: uma barra fixa com o preço e "Ver prévia", que
 *     abre a prévia numa gaveta (o editor monta uma ou outra).
 * As respostas ficam no editor: a barra e a gaveta mostram o mesmo preço.
 */
import { useId, useMemo, useSyncExternalStore } from "react"
import { Eye, PanelRightClose, PanelRightOpen, RotateCcw } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { CamposDaPersonalizacao } from "@/components/public/wizard/campos-personalizacao"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { precoDaPeca, problemasDaPeca, resolver, type OpcaoDoCatalogo, type Respostas } from "@/lib/montagem/motor"

export type DadosDaPrevia = {
  config: Configuracao
  /** Sem problemas de configuração (a prévia só roda sobre configuração válida). */
  valida: boolean
  produtoId: string
  precoBase: number
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>
  respostas: Respostas
}

/** O que a prévia calcula: o mesmo motor da loja. */
export function usePrevia({ config, valida, produtoId, precoBase, opcoes, respostas }: DadosDaPrevia) {
  const resolucao = useMemo(() => (valida ? resolver(config, produtoId, opcoes, respostas) : null), [valida, config, produtoId, opcoes, respostas])
  const preco = resolucao ? precoDaPeca(precoBase, resolucao) : null
  const pendencias = useMemo(
    () => (valida ? problemasDaPeca(config, produtoId, opcoes, respostas, { conferirEstoque: true }) : []),
    [valida, config, produtoId, opcoes, respostas]
  )
  const total = (preco?.totalCentavos ?? Math.round(precoBase * 100)) / 100
  return { resolucao, preco, pendencias, total, algumVisivel: resolucao?.campos.some((c) => c.aplicavel) ?? false }
}

// ── Preferências da tela (sem servidor: só o navegador) ───────────────────────

const CHAVE_RECOLHIDA = "essencia-arte:previa-recolhida"
const ouvintes = new Set<() => void>()
function lerRecolhida(): boolean {
  try { return window.localStorage.getItem(CHAVE_RECOLHIDA) === "1" } catch { return false }
}
export function gravarRecolhida(v: boolean) {
  try { window.localStorage.setItem(CHAVE_RECOLHIDA, v ? "1" : "0") } catch { /* navegação privada: só nesta tela */ }
  ouvintes.forEach((f) => f())
}
/** A prévia está recolhida (computador)? No servidor, aberta. */
export function useRecolhida(): boolean {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      const outraAba = (e: StorageEvent) => { if (e.key === CHAVE_RECOLHIDA) f() }
      window.addEventListener("storage", outraAba)
      return () => { ouvintes.delete(f); window.removeEventListener("storage", outraAba) }
    },
    lerRecolhida,
    () => false
  )
}

/**
 * Tela larga (o "xl" do Tailwind, 1280 px): prévia ao lado. Abaixo, barra e gaveta.
 * Em 1024 px, com o menu lateral e a prévia de 24 rem, a coluna de edição ficava com
 * uns 250 px e quebrava os nomes palavra por palavra. No servidor, larga.
 */
const LARGA = "(min-width: 1280px)"
export function useTelaLarga(): boolean {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(LARGA)
      m.addEventListener("change", f)
      return () => m.removeEventListener("change", f)
    },
    () => window.matchMedia(LARGA).matches,
    () => true
  )
}

// ── A prévia ─────────────────────────────────────────────────────────────────

export function Previa({
  dados,
  onRespostas,
  modo,
  recolhida = false,
  onAlternar,
}: {
  dados: DadosDaPrevia
  onRespostas: (r: Respostas) => void
  /** "lateral": ao lado do editor (computador); "gaveta": dentro da gaveta (celular). */
  modo: "lateral" | "gaveta"
  recolhida?: boolean
  onAlternar?: () => void
}) {
  const { config, valida, produtoId, precoBase, opcoes, respostas } = dados
  const { preco, pendencias, total, algumVisivel } = usePrevia(dados)
  const idCorpo = useId()
  const fechada = modo === "lateral" && recolhida

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-col rounded-[var(--radius-lg)] border border-border bg-background",
        // Computador: não passa da altura da janela (abaixo da barra de ações do editor).
        modo === "lateral" && "max-h-[calc(100dvh-7.5rem)]",
        modo === "gaveta" && "flex-1 border-0"
      )}
      data-testid="previa-personalizacao"
      data-recolhida={fechada ? "1" : undefined}
      aria-label="Prévia na loja"
    >
      <div className={cn("flex items-center justify-between gap-2 px-4 pt-4", fechada ? "pb-2" : "pb-3", modo === "gaveta" && "pr-12")}>
        <h2 className="flex items-center gap-2 text-sm font-bold text-foreground"><Eye className="h-4 w-4" aria-hidden /> Prévia na loja</h2>
        <div className="flex items-center gap-1">
          {!fechada && (
            <button type="button" onClick={() => onRespostas({})} className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
              <RotateCcw className="h-3 w-3" aria-hidden /> Limpar
            </button>
          )}
          {modo === "lateral" && onAlternar && (
            <button
              type="button"
              onClick={onAlternar}
              aria-expanded={!fechada}
              aria-controls={idCorpo}
              data-testid="alternar-previa"
              className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {fechada ? <PanelRightOpen className="h-3.5 w-3.5" aria-hidden /> : <PanelRightClose className="h-3.5 w-3.5" aria-hidden />}
              {fechada ? "Expandir" : "Recolher"}
            </button>
          )}
        </div>
      </div>

      {!fechada && (
        <div id={idCorpo} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4" data-testid="corpo-previa">
          <p className="mb-4 text-[11px] text-muted-foreground">Como o cliente verá, com o que está nesta tela (mesmo antes de salvar). Teste à vontade: nada é gravado.</p>
          {!valida ? (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Corrija os pontos em vermelho para ver a prévia.</p>
          ) : (
            <>
              {algumVisivel ? (
                <CamposDaPersonalizacao config={config} produtoId={produtoId} opcoes={opcoes} respostas={respostas} onChange={onRespostas} />
              ) : (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  {config.campos.length === 0 ? "Sem campos: o cliente compra o produto sem personalização." : "Nenhum campo aparece agora (desativados, sem opções ou com condição)."}
                </p>
              )}
              <div className="mt-5 space-y-1 border-t border-border pt-3 text-sm" data-testid="detalhe-preco-previa">
                <div className="flex justify-between text-muted-foreground"><span>Produto</span><span>{formatBRL(precoBase)}</span></div>
                {preco?.porCampo.filter((x) => x.centavos > 0).map((x) => (
                  <div key={x.campo} className="flex justify-between text-muted-foreground"><span>{x.rotulo}</span><span>+{formatBRL(x.centavos / 100)}</span></div>
                ))}
              </div>
              {pendencias.length > 0 && (
                <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground" data-testid="pendencias-previa">
                  {pendencias.map((p, k) => <li key={k}>• {p.mensagem}</li>)}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {/* O preço da peça, sempre visível (também recolhida). */}
      <div className="shrink-0 border-t border-border px-4 py-3" data-testid="rodape-previa">
        {valida ? (
          <>
            <div className="flex items-baseline justify-between gap-2 text-sm font-bold text-foreground">
              <span>Preço da peça</span><span data-testid="preco-previa">{formatBRL(total)}</span>
            </div>
            {pendencias.length > 0 && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Falta{pendencias.length === 1 ? "" : "m"} {pendencias.length} ponto{pendencias.length === 1 ? "" : "s"} para concluir a peça.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Sem prévia até corrigir os pontos em vermelho.</p>
        )}
      </div>
    </aside>
  )
}
