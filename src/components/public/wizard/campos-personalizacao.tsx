"use client"

/**
 * Os campos da personalização de um produto, desenhados a partir da configuração
 * (bloco F; docs/PROPOSTA-PERSONALIZACAO.md §7.2). O mesmo componente serve a
 * montagem da loja e, no F3, a pré-visualização do painel.
 *
 * Só aparecem os campos e as escolhas que se aplicam ao produto e às escolhas já
 * feitas (motor: src/lib/montagem/motor.ts). Uma resposta que deixa de se aplicar
 * é retirada, com aviso. Escolha esgotada aparece desabilitada; inativa, não aparece.
 */

import { useState } from "react"
import { AlertTriangle, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatBRL } from "@/lib/format"
import { ColorSwatch } from "@/components/ui/color-swatch"
import { COR_SEM_AMOSTRA } from "@/lib/colors"
import { caracteres, type Configuracao } from "@/lib/montagem/configuracao"
import {
  problemasDaPeca,
  resolver,
  type CampoResolvido,
  type OpcaoDoCatalogo,
  type Respostas,
} from "@/lib/montagem/motor"

const reais = (centavos: number) => formatBRL(centavos / 100)
/** Escolha única com mais opções que isto: lista suspensa (§7.2). */
const LIMITE_DE_BOTOES = 12

export function CamposDaPersonalizacao({
  config,
  produtoId,
  opcoes,
  respostas,
  onChange,
  mostrarPendencias = false,
}: {
  config: Configuracao
  produtoId: string
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>
  respostas: Respostas
  onChange: (respostas: Respostas) => void
  /**
   * Depois de uma tentativa de avançar (UI-16): o obrigatório ainda vazio também
   * mostra o que falta, ao lado do campo. Antes, só os outros problemas aparecem.
   */
  mostrarPendencias?: boolean
}) {
  const [aviso, setAviso] = useState<string | null>(null)
  const { campos } = resolver(config, produtoId, opcoes, respostas)
  const problemas = problemasDaPeca(config, produtoId, opcoes, respostas, { conferirEstoque: true })
  const problemaDe = (id: string) =>
    problemas.find((p) => p.campo === id && (mostrarPendencias || (p.codigo !== "obrigatorio" && p.codigo !== "poucas")))

  /** Aplica uma mudança e retira o que deixou de se aplicar, avisando. */
  function mudar(id: string, valor: Respostas[string] | undefined) {
    const novas: Respostas = { ...respostas }
    if (valor === undefined) delete novas[id]
    else novas[id] = valor
    const r = resolver(config, produtoId, opcoes, novas)
    const retiradas = r.retiradas.filter((x) => x !== id)
    setAviso(
      retiradas.length > 0
        ? `Retiramos ${retiradas.map((x) => config.campos.find((c) => c.id === x)?.rotulo ?? "uma escolha").join(", ")}: não se aplica mais à peça.`
        : null
    )
    // Guarda o que vale (sem o que não se aplica), mantendo o texto como digitado.
    const guardadas: Respostas = {}
    for (const c of r.campos) {
      if (!c.aplicavel) continue
      if (c.campo.tipo === "texto") {
        if (typeof novas[c.campo.id]?.texto === "string" && novas[c.campo.id]!.texto !== "") guardadas[c.campo.id] = { texto: novas[c.campo.id]!.texto }
      } else if (r.efetivas[c.campo.id]) {
        guardadas[c.campo.id] = r.efetivas[c.campo.id]!
      }
    }
    onChange(guardadas)
  }

  return (
    // @container: as colunas seguem a largura do espaço, não a da janela (a mesma
    // montagem serve à loja e à pré-visualização estreita do painel, F3).
    <div className="@container space-y-8">
      {aviso && (
        <p role="status" className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning" data-testid="aviso-retirada">
          {aviso}
        </p>
      )}
      {campos.filter((c) => c.aplicavel).map((c, i) => {
        const problema = problemaDe(c.campo.id)
        const idDoProblema = problema ? `problema-${c.campo.id}` : undefined
        return (
          <section
            key={c.campo.id}
            className={cn(i > 0 && "border-t border-border pt-8", "scroll-mt-48")}
            data-testid="campo-personalizacao"
            data-campo={c.campo.id}
          >
            {c.campo.tipo === "texto" ? (
              <CampoDeTexto
                c={c}
                valor={respostas[c.campo.id]?.texto ?? ""}
                onChange={(t) => mudar(c.campo.id, t === "" ? undefined : { texto: t })}
                idDoProblema={idDoProblema}
              />
            ) : (
              <CampoDeEscolha
                c={c}
                escolhidas={respostas[c.campo.id]?.escolhas ?? []}
                onChange={(lista) => mudar(c.campo.id, lista.length ? { escolhas: lista } : undefined)}
                idDoProblema={idDoProblema}
              />
            )}
            {problema && (
              <p id={idDoProblema} className="mt-2 text-xs font-medium text-destructive" data-testid="problema-campo">{problema.mensagem}</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function Rotulo({ c, htmlFor, detalhe }: { c: CampoResolvido; htmlFor?: string; detalhe?: string }) {
  return (
    <div className="mb-3">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-foreground">
        {c.campo.rotulo}
        {c.obrigatorio && <span className="text-destructive"> *</span>}
      </label>
      {(detalhe || c.campo.ajuda) && (
        <p className="mt-0.5 text-xs text-muted-foreground">{[detalhe, c.campo.ajuda].filter(Boolean).join(" · ")}</p>
      )}
    </div>
  )
}

function CampoDeTexto({ c, valor, onChange, idDoProblema }: { c: CampoResolvido; valor: string; onChange: (t: string) => void; idDoProblema?: string }) {
  if (c.campo.tipo !== "texto") return null
  const { limite, preco } = c.campo
  const id = `campo-${c.campo.id}`
  return (
    <div>
      <Rotulo c={c} htmlFor={id} detalhe={[preco > 0 ? `+${formatBRL(preco)}` : null, c.obrigatorio ? null : "opcional"].filter(Boolean).join(" · ")} />
      <div className="relative">
        <input
          id={id}
          type="text"
          value={valor}
          aria-invalid={idDoProblema ? true : undefined}
          aria-describedby={idDoProblema}
          onChange={(e) => {
            // Uma linha: quebras e controles não entram; o limite conta caracteres (D6).
            // Colado acima do limite: fica até o limite (como ao digitar).
            const t = e.target.value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "")
            onChange(caracteres(t) <= limite ? t : [...t].slice(0, limite).join(""))
          }}
          className="flex h-11 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 py-2 pr-16 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
          {caracteres(valor)}/{limite}
        </span>
      </div>
      <div className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p className="text-xs text-warning">
          <strong>Atenção:</strong> confira a escrita. Será produzida exatamente como digitada.
        </p>
      </div>
    </div>
  )
}

function CampoDeEscolha({
  c, escolhidas, onChange, idDoProblema,
}: { c: CampoResolvido; escolhidas: string[]; onChange: (lista: string[]) => void; idDoProblema?: string }) {
  if (c.campo.tipo !== "escolha") return null
  const { min, max } = c.campo
  const unica = max === 1
  const detalhe =
    unica ? (min === 0 ? "opcional" : undefined)
    : max === null ? (min === 0 ? "opcional; escolha quantas quiser" : `escolha pelo menos ${min}`)
    : min === max ? `escolha ${max}`
    : `escolha ${min === 0 ? "até" : `de ${min} a`} ${max}${c.amostras && max > 1 ? " (a 1ª é a principal)" : ""}`

  function alternar(id: string) {
    if (escolhidas.includes(id)) return onChange(escolhidas.filter((x) => x !== id))
    if (unica) return onChange([id])
    if (max !== null && escolhidas.length >= max) return
    onChange([...escolhidas, id])
  }
  const ordem = (id: string) => (max !== 1 && escolhidas.length > 1 ? escolhidas.indexOf(id) + 1 : 0)

  if (unica && !c.amostras && c.escolhas.length > LIMITE_DE_BOTOES) {
    const id = `campo-${c.campo.id}`
    return (
      <div>
        <Rotulo c={c} htmlFor={id} detalhe={detalhe} />
        <select
          id={id}
          value={escolhidas[0] ?? ""}
          aria-invalid={idDoProblema ? true : undefined}
          aria-describedby={idDoProblema}
          onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}
          className="flex h-11 w-full rounded-[var(--radius-md)] border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="">{min === 0 ? "Nenhuma" : "Escolha..."}</option>
          {c.escolhas.map((e) => (
            <option key={e.id} value={e.id} disabled={!e.disponivel}>
              {e.rotulo}{e.precoCentavos > 0 ? ` (+${reais(e.precoCentavos)})` : ""}{!e.disponivel ? " (sem estoque)" : ""}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div role="group" aria-label={c.campo.rotulo} aria-describedby={idDoProblema}>
      <Rotulo c={c} detalhe={detalhe} />
      {c.amostras ? (
        <div className="flex flex-wrap gap-2">
          {c.escolhas.map((e) => (
            <div key={e.id} className="relative flex flex-col items-center gap-1">
              <ColorSwatch
                color={e.corHex ?? COR_SEM_AMOSTRA}
                name={!e.disponivel ? `${e.rotulo} (sem estoque)` : e.rotulo}
                selected={escolhidas.includes(e.id)}
                disabled={!e.disponivel && !escolhidas.includes(e.id)}
                size="lg"
                onClick={() => (e.disponivel || escolhidas.includes(e.id)) && alternar(e.id)}
              />
              {ordem(e.id) > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                  {ordem(e.id)}ª
                </span>
              )}
              <span className="text-[10px] text-muted-foreground">{e.rotulo}</span>
              {e.precoCentavos > 0 && <span className="text-[9px] text-primary">+{reais(e.precoCentavos)}</span>}
              {!e.disponivel && <span className="text-[9px] font-medium text-destructive">Sem estoque</span>}
            </div>
          ))}
        </div>
      ) : (
        <div className={cn("grid gap-3", unica ? "grid-cols-2 @lg:grid-cols-4" : "grid-cols-1")}>
          {unica && min === 0 && (
            <Botao selecionado={escolhidas.length === 0} onClick={() => onChange([])} rotulo={`Sem ${c.campo.rotulo.toLowerCase()}`} />
          )}
          {c.escolhas.map((e) => (
            <Botao
              key={e.id}
              selecionado={escolhidas.includes(e.id)}
              desabilitado={!e.disponivel && !escolhidas.includes(e.id)}
              onClick={() => alternar(e.id)}
              rotulo={e.rotulo}
              preco={e.precoCentavos}
              esgotado={!e.disponivel}
              marcador={!unica}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function Botao({
  selecionado, desabilitado, onClick, rotulo, preco = 0, esgotado = false, marcador = false,
}: {
  selecionado: boolean
  desabilitado?: boolean
  onClick: () => void
  rotulo: string
  preco?: number
  esgotado?: boolean
  marcador?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={selecionado}
      disabled={desabilitado}
      onClick={onClick}
      className={cn(
        "flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border-2 px-4 py-3 text-left text-sm font-medium transition-all",
        selecionado ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30",
        desabilitado && "cursor-not-allowed opacity-50"
      )}
    >
      <span className="flex items-center gap-3">
        {marcador && (
          <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border-2", selecionado ? "border-primary bg-primary" : "border-border")}>
            {selecionado && <Check className="h-3 w-3 text-primary-foreground" />}
          </span>
        )}
        {rotulo}
        {esgotado && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">Sem estoque</span>}
      </span>
      {preco > 0 && <span className="text-sm font-semibold text-primary">+{reais(preco)}</span>}
    </button>
  )
}
