"use client"

/**
 * Um campo da personalização no editor: o resumo (fechado) e a edição (aberto).
 * As operações que dependem do resto da configuração (mover, remover, trocar a
 * origem, desmarcar opção, remover opção de lista) são decididas pelo editor
 * (editor.ts); aqui só se pede.
 */
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2, AlertTriangle, CircleAlert } from "lucide-react"
import { useState } from "react"
import { cn } from "@/lib/utils"
import { formatBRL } from "@/lib/format"
import { COR_SEM_AMOSTRA } from "@/lib/colors"
import { LIMITES, TIPOS_BIBLIOTECA, type Campo, type CampoEscolha, type EscolhaDeLista, type TipoBiblioteca } from "@/lib/montagem/configuracao"
import { NOMES_DA_BIBLIOTECA, dicaDoNome, escolhaDeLista, type Apontamento, type OpcaoDoPainel } from "@/lib/montagem/editor"
import { opcaoDisponivel } from "@/lib/montagem/regras"
import { EditorDeCondicao } from "./condicao"
import { Marcador, NumeroEntrada, PrecoEntrada, Rotulado, classeEntrada } from "./entradas"

export type AcoesDoCampo = {
  mudar: (c: Campo) => void
  mover: (direcao: -1 | 1) => void
  remover: () => void
  trocarOrigem: (o: TipoBiblioteca | "lista") => void
  vincular: (opcao: string, marcar: boolean) => void
  vincularTodas: (tipo: TipoBiblioteca, marcar: boolean) => void
  removerEscolha: (j: number) => void
  moverEscolha: (j: number, direcao: -1 | 1) => void
  validade: (chave: string, ok: boolean) => void
}

function quantidade(c: CampoEscolha): string {
  if (c.max === 1) return c.min === 0 ? "opcional, uma opção" : "obrigatório, uma opção"
  if (c.max === null) return c.min === 0 ? "opcional, quantas quiser" : `pelo menos ${c.min}`
  if (c.min === c.max) return `exatamente ${c.max}`
  return c.min === 0 ? `opcional, até ${c.max}` : `de ${c.min} a ${c.max}`
}

export function resumoDoCampo(c: Campo, opcoes: OpcaoDoPainel[], vinculos: ReadonlySet<string>): string {
  if (c.tipo === "texto") {
    return `Texto · ${c.obrigatorio ? "obrigatório" : "opcional"} · até ${c.limite} caracteres${c.preco > 0 ? ` · + ${formatBRL(c.preco)} se preenchido` : ""}`
  }
  if ("biblioteca" in c.origem) {
    const tipo = c.origem.biblioteca
    const n = opcoes.filter((o) => o.type === tipo && vinculos.has(o.id)).length
    return `${NOMES_DA_BIBLIOTECA[tipo].plural} da biblioteca · ${quantidade(c)} · ${n} marcada(s)`
  }
  return `Lista própria · ${quantidade(c)} · ${c.origem.lista.length} opção(ões)`
}

const Aviso = ({ a, tipo }: { a: Apontamento; tipo: "problema" | "aviso" }) => (
  <p
    data-testid={tipo === "problema" ? "problema-editor" : "aviso-editor"}
    className={cn("flex items-start gap-1.5 text-xs", tipo === "problema" ? "font-medium text-destructive" : "text-warning")}
  >
    {tipo === "problema" ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
    {a.mensagem}
  </p>
)

export function CartaoDoCampo({
  campo, salvo, indice, total, anteriores, opcoes, vinculos, problemas, avisos, aberto, onAlternar, acoes, somenteLeitura = false,
}: {
  campo: Campo
  /** O mesmo campo como está gravado (ausente num campo novo). */
  salvo?: Campo
  indice: number
  total: number
  anteriores: Campo[]
  opcoes: OpcaoDoPainel[]
  vinculos: ReadonlySet<string>
  problemas: Apontamento[]
  avisos: Apontamento[]
  aberto: boolean
  onAlternar: () => void
  acoes: AcoesDoCampo
  /** Onda 4: produto que segue o padrão da categoria. Dá para abrir e ver; nada se edita. */
  somenteLeitura?: boolean
}) {
  const doCampo = (lista: Apontamento[]) => lista.filter((a) => a.campo === campo.id && a.escolha === null)
  return (
    <section
      className={cn("rounded-[var(--radius-lg)] border bg-card", problemas.some((p) => p.campo === campo.id) ? "border-destructive/60" : "border-border")}
      data-testid="campo-editor"
      aria-label={`Campo ${campo.rotulo.trim() || "sem nome"}`}
    >
      <div className="flex items-start gap-3 p-4">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{indice + 1}</span>
        <button type="button" onClick={onAlternar} className="min-w-0 flex-1 text-left" aria-expanded={aberto}>
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">
              {campo.rotulo.trim() || (
                <>
                  (sem nome)
                  {salvo?.rotulo.trim() && <span className="ml-1 font-normal text-muted-foreground">· antes: {salvo.rotulo.trim()}</span>}
                </>
              )}
            </span>
            {!campo.ativo && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Desativado</span>}
            {campo.condicao && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">Com condição</span>}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{resumoDoCampo(campo, opcoes, vinculos)}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {!somenteLeitura && (<>
          <button type="button" title="Mover para cima" aria-label="Mover para cima" disabled={indice === 0} onClick={() => acoes.mover(-1)}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
          <button type="button" title="Mover para baixo" aria-label="Mover para baixo" disabled={indice === total - 1} onClick={() => acoes.mover(1)}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
          <button type="button" title="Remover campo" aria-label="Remover campo" onClick={acoes.remover}
            className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
          </>)}
          <button type="button" title={aberto ? "Fechar" : somenteLeitura ? "Ver" : "Editar"} aria-label={aberto ? "Fechar" : somenteLeitura ? "Ver" : "Editar"} onClick={onAlternar}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted">{aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
        </div>
      </div>
      {(doCampo(problemas).length > 0 || doCampo(avisos).length > 0) && (
        <div className="space-y-1 px-4 pb-3 pl-13">
          {doCampo(problemas).map((a, k) => <Aviso key={k} a={a} tipo="problema" />)}
          {doCampo(avisos).map((a, k) => <Aviso key={k} a={a} tipo="aviso" />)}
        </div>
      )}
      {aberto && (
        <fieldset disabled={somenteLeitura} className="m-0 min-w-0 space-y-4 border-0 border-t border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Rotulado rotulo="Nome do campo (aparece na loja)" htmlFor={`rotulo-${campo.id}`}>
              <input id={`rotulo-${campo.id}`} type="text" maxLength={LIMITES.rotulo} value={campo.rotulo}
                placeholder={dicaDoNome(salvo?.rotulo, campo.tipo === "texto" ? "Ex.: Nome na peça" : "Ex.: Cor da fita")}
                aria-invalid={!campo.rotulo.trim() || undefined}
                onChange={(e) => acoes.mudar({ ...campo, rotulo: e.target.value })} className={classeEntrada} />
            </Rotulado>
            <Rotulado rotulo="Texto de ajuda (opcional)" htmlFor={`ajuda-${campo.id}`}>
              <input id={`ajuda-${campo.id}`} type="text" maxLength={LIMITES.ajuda} value={campo.ajuda ?? ""}
                placeholder="Ex.: confira a grafia do nome"
                onChange={(e) => acoes.mudar({ ...campo, ajuda: e.target.value })} className={classeEntrada} />
            </Rotulado>
          </div>
          <Marcador rotulo="Mostrar na loja" marcado={campo.ativo} onChange={(v) => acoes.mudar({ ...campo, ativo: v })}
            dica="Desmarcado, o campo fica guardado aqui, mas some da loja." />

          {campo.tipo === "texto" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex items-end pb-2">
                <Marcador rotulo="Obrigatório" marcado={campo.obrigatorio} onChange={(v) => acoes.mudar({ ...campo, obrigatorio: v })} />
              </div>
              <NumeroEntrada rotulo="Limite de caracteres" valor={campo.limite} min={1} max={LIMITES.texto}
                onChange={(v) => v !== null && acoes.mudar({ ...campo, limite: v })} onValidade={(ok) => acoes.validade(`${campo.id}:limite`, ok)} />
              <PrecoEntrada rotulo="Preço quando preenchido" valor={campo.preco}
                onChange={(v) => v !== undefined && acoes.mudar({ ...campo, preco: v })} onValidade={(ok) => acoes.validade(`${campo.id}:preco`, ok)} />
            </div>
          ) : (
            <EdicaoDaEscolha campo={campo} salvo={salvo} opcoes={opcoes} vinculos={vinculos} anteriores={anteriores} problemas={problemas} acoes={acoes} />
          )}

          <EditorDeCondicao anteriores={anteriores} valor={campo.condicao} opcoes={opcoes} vinculos={vinculos} quem="este campo"
            onChange={(cond) => {
              const { condicao: _antiga, ...resto } = campo
              void _antiga
              acoes.mudar((cond ? { ...resto, condicao: cond } : resto) as Campo)
            }} />
          {campo.legado && (
            <p className="text-[11px] text-muted-foreground">Campo da configuração inicial: as sacolas montadas antes do bloco F usam este campo para as peças antigas.</p>
          )}
        </fieldset>
      )}
    </section>
  )
}

function EdicaoDaEscolha({
  campo, salvo, opcoes, vinculos, anteriores, problemas, acoes,
}: {
  campo: CampoEscolha
  salvo?: Campo
  opcoes: OpcaoDoPainel[]
  vinculos: ReadonlySet<string>
  anteriores: Campo[]
  problemas: Apontamento[]
  acoes: AcoesDoCampo
}) {
  const origem: TipoBiblioteca | "lista" = "biblioteca" in campo.origem ? campo.origem.biblioteca : "lista"
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Rotulado rotulo="As opções vêm de" htmlFor={`origem-${campo.id}`}>
          <select id={`origem-${campo.id}`} value={origem} onChange={(e) => acoes.trocarOrigem(e.target.value as TipoBiblioteca | "lista")} className={classeEntrada}>
            <option value="lista">Lista própria</option>
            {TIPOS_BIBLIOTECA.map((t) => <option key={t} value={t}>{NOMES_DA_BIBLIOTECA[t].plural} (biblioteca)</option>)}
          </select>
        </Rotulado>
        <NumeroEntrada rotulo="Mínimo de escolhas" valor={campo.min} min={0} max={LIMITES.quantidade}
          dica="0 = opcional"
          onChange={(v) => v !== null && acoes.mudar({ ...campo, min: v })} onValidade={(ok) => acoes.validade(`${campo.id}:min`, ok)} />
        <NumeroEntrada rotulo="Máximo de escolhas" valor={campo.max} min={1} max={LIMITES.quantidade} vazioPermitido placeholder="sem limite"
          dica="1 = uma opção só; vazio = sem limite"
          onChange={(v) => acoes.mudar({ ...campo, max: v })} onValidade={(ok) => acoes.validade(`${campo.id}:max`, ok)} />
      </div>
      {origem === "color" && (campo.max === null || campo.max > 1) && (
        <p className="text-[11px] text-muted-foreground">Com mais de uma cor, a 1ª escolhida pelo cliente é a principal.</p>
      )}
      {"biblioteca" in campo.origem ? (
        <ListaDaBiblioteca tipo={campo.origem.biblioteca} opcoes={opcoes} vinculos={vinculos} acoes={acoes} />
      ) : (
        <ListaPropria campo={campo} salvas={salvo?.tipo === "escolha" && "lista" in salvo.origem ? salvo.origem.lista : []} lista={campo.origem.lista} opcoes={opcoes} vinculos={vinculos} anteriores={anteriores} problemas={problemas} acoes={acoes} />
      )}
    </div>
  )
}

function ListaDaBiblioteca({ tipo, opcoes, vinculos, acoes }: { tipo: TipoBiblioteca; opcoes: OpcaoDoPainel[]; vinculos: ReadonlySet<string>; acoes: AcoesDoCampo }) {
  const doTipo = opcoes.filter((o) => o.type === tipo)
  const cor = tipo === "color" || tipo === "tassel_color"
  return (
    <fieldset className="rounded-md border border-border p-3" data-testid="opcoes-da-biblioteca">
      <legend className="px-1 text-xs font-semibold text-foreground">Opções oferecidas neste produto</legend>
      <p className="mb-2 text-[11px] text-muted-foreground">
        Valem para todos os campos de {NOMES_DA_BIBLIOTECA[tipo].plural.toLowerCase()} deste produto. Preço, nome e cor se editam em Opções.
      </p>
      {doTipo.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhuma opção deste tipo na biblioteca. Cadastre em Opções.</p>
      ) : (
        <>
          <div className="mb-2 flex gap-3 text-xs">
            <button type="button" className="text-primary hover:underline" onClick={() => acoes.vincularTodas(tipo, true)}>Marcar todas</button>
            <button type="button" className="text-primary hover:underline" onClick={() => acoes.vincularTodas(tipo, false)}>Desmarcar todas</button>
          </div>
          <div className="grid gap-1 sm:grid-cols-2">
            {doTipo.map((o) => (
              <label key={o.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted/60">
                <input type="checkbox" checked={vinculos.has(o.id)} onChange={(e) => acoes.vincular(o.id, e.target.checked)}
                  className="h-4 w-4 rounded border-input text-primary focus:ring-primary" />
                {cor && <span className="h-4 w-4 shrink-0 rounded-full border border-border" style={{ backgroundColor: o.cor_hex ?? COR_SEM_AMOSTRA }} />}
                <span className={cn(!o.is_active && "text-muted-foreground line-through")}>{o.name}</span>
                {(o.price ?? 0) > 0 && <span className="text-xs text-primary">+{formatBRL(o.price ?? 0)}</span>}
                {!o.is_active && <span className="text-[10px] text-muted-foreground">(desativada)</span>}
                {o.is_active && !opcaoDisponivel(o) && <span className="text-[10px] text-destructive">sem estoque</span>}
              </label>
            ))}
          </div>
        </>
      )}
    </fieldset>
  )
}

function ListaPropria({
  campo, salvas, lista, opcoes, vinculos, anteriores, problemas, acoes,
}: {
  campo: CampoEscolha
  /** As opções desta lista como estão gravadas (para a dica do nome). */
  salvas: EscolhaDeLista[]
  lista: EscolhaDeLista[]
  opcoes: OpcaoDoPainel[]
  vinculos: ReadonlySet<string>
  anteriores: Campo[]
  problemas: Apontamento[]
  acoes: AcoesDoCampo
}) {
  const [comCondicao, setComCondicao] = useState<Set<string>>(() => new Set(lista.filter((e) => e.condicao).map((e) => e.id)))
  const materiais = opcoes.filter((o) => (TIPOS_BIBLIOTECA as readonly string[]).includes(o.type))
  const mudarEscolha = (j: number, e: EscolhaDeLista) =>
    acoes.mudar({ ...campo, origem: { lista: lista.map((x, k) => (k === j ? e : x)) } })
  return (
    <fieldset className="space-y-3 rounded-md border border-border p-3" data-testid="lista-propria">
      <legend className="px-1 text-xs font-semibold text-foreground">Opções da lista</legend>
      {lista.map((e, j) => {
        const material = e.material ? opcoes.find((o) => o.id === e.material) : undefined
        const problemasDaEscolha = problemas.filter((p) => p.campo === campo.id && p.escolha === e.id)
        return (
          <div key={e.id} className="space-y-2 rounded-md bg-muted/30 p-3" data-testid="opcao-da-lista">
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_8rem_1fr_auto]">
              <Rotulado rotulo={`Opção ${j + 1}`} htmlFor={`escolha-${e.id}`}>
                <input id={`escolha-${e.id}`} type="text" maxLength={LIMITES.rotulo} value={e.rotulo ?? ""}
                  // Com material, o nome vazio é válido e a loja usa o do material: a dica é o valor efetivo.
                  placeholder={material ? `${material.name} (nome do material)` : dicaDoNome(salvas.find((x) => x.id === e.id)?.rotulo, "Nome da opção")}
                  onChange={(ev) => {
                    const { rotulo: _r, ...resto } = e
                    void _r
                    mudarEscolha(j, ev.target.value === "" && e.material ? resto : { ...e, rotulo: ev.target.value })
                  }}
                  className={classeEntrada} />
              </Rotulado>
              <PrecoEntrada rotulo="Preço" valor={e.preco} vazioPermitido={!!e.material}
                placeholder={material ? `${(material.price ?? 0).toFixed(2).replace(".", ",")} (material)` : "0,00"}
                onChange={(v) => {
                  const { preco: _p, ...resto } = e
                  void _p
                  mudarEscolha(j, v === undefined ? resto : { ...e, preco: v })
                }}
                onValidade={(ok) => acoes.validade(`${campo.id}:${e.id}:preco`, ok)} />
              <Rotulado rotulo="Material (estoque)" htmlFor={`material-${e.id}`}>
                <select id={`material-${e.id}`} value={e.material ?? ""} className={classeEntrada}
                  onChange={(ev) => {
                    const { material: _m, ...resto } = e
                    void _m
                    const id = ev.target.value
                    // Sem material, nome e preço passam a ser obrigatórios: mantém o que o material dava.
                    const antes = e.material ? opcoes.find((o) => o.id === e.material) : undefined
                    const base = id ? { ...resto, material: id } : { ...resto, rotulo: resto.rotulo ?? antes?.name ?? "Nova opção", preco: resto.preco ?? antes?.price ?? 0 }
                    mudarEscolha(j, base)
                  }}>
                  <option value="">Nenhum</option>
                  {TIPOS_BIBLIOTECA.map((t) => {
                    const doTipo = materiais.filter((o) => o.type === t)
                    return doTipo.length > 0 && (
                      <optgroup key={t} label={NOMES_DA_BIBLIOTECA[t].plural}>
                        {doTipo.map((o) => <option key={o.id} value={o.id}>{o.name}{o.is_tangible ? " (com estoque)" : ""}{o.is_active ? "" : " (desativada)"}</option>)}
                      </optgroup>
                    )
                  })}
                </select>
              </Rotulado>
              <div className="flex items-center gap-1 pb-1">
                <button type="button" title="Subir opção" aria-label="Subir opção" disabled={j === 0} onClick={() => acoes.moverEscolha(j, -1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" title="Descer opção" aria-label="Descer opção" disabled={j === lista.length - 1} onClick={() => acoes.moverEscolha(j, 1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" title="Remover opção" aria-label="Remover opção" onClick={() => acoes.removerEscolha(j)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Marcador rotulo="Ativa" marcado={e.ativo} onChange={(v) => mudarEscolha(j, { ...e, ativo: v })} />
              {!e.condicao && !comCondicao.has(e.id) && (
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => setComCondicao((s) => new Set(s).add(e.id))}>
                  + Condição para esta opção
                </button>
              )}
              {material && <span className="text-[11px] text-muted-foreground">Cada escolha desta opção usa 1 unidade de {material.name}{material.is_tangible ? "" : " (sem controle de estoque)"}.</span>}
            </div>
            {(e.condicao || comCondicao.has(e.id)) && (
              <EditorDeCondicao anteriores={anteriores} valor={e.condicao} opcoes={opcoes} vinculos={vinculos} quem="esta opção"
                onChange={(cond) => {
                  const { condicao: _c, ...resto } = e
                  void _c
                  mudarEscolha(j, cond ? { ...resto, condicao: cond } : resto)
                }} />
            )}
            {problemasDaEscolha.map((a, k) => <Aviso key={k} a={a} tipo="problema" />)}
          </div>
        )
      })}
      <button type="button" onClick={() => acoes.mudar({ ...campo, origem: { lista: [...lista, escolhaDeLista(`Opção ${lista.length + 1}`)] } })}
        disabled={lista.length >= LIMITES.lista}
        className="flex items-center gap-1 text-sm font-medium text-primary hover:underline disabled:opacity-40">
        <Plus className="h-4 w-4" /> Adicionar opção
      </button>
    </fieldset>
  )
}
