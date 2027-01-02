"use client"

/**
 * A sugestão de descrição por IA, abaixo do campo Descrição do formulário do produto
 * (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1): um botão e um painel, sem janela.
 *
 *   - "Dados usados": o bloco que vai ao modelo, montado pelo servidor (sem custo);
 *   - as instruções adicionais, opcionais (tom, extensão, estilo e fatos da peça);
 *   - "Gerar sugestão": o resultado num campo editável, com os avisos (refeitos a cada
 *     edição) e "Pode melhorar com";
 *   - "Usar esta descrição" troca o texto do campo (e "Desfazer" devolve o anterior);
 *     "Descartar" apaga a sugestão e fecha o painel sem tocar no campo;
 *   - o X do canto só recolhe (etapa 5, entrega 4): a sugestão, as instruções, a última
 *     falha e um pedido em andamento continuam guardados para quando o painel for
 *     reaberto, e reabrir não gera de novo. Recolhido, o aviso ao lado do botão acompanha
 *     o pedido (gerando, pronta ou com falha). Antes, o X descartava sem perguntar uma
 *     sugestão que já tinha contado na cota.
 *
 * Nada é salvo aqui: o texto só vai ao banco pelo "Salvar" do produto. Uma resposta
 * atrasada nunca é aplicada: cada pedido tem um número, só o último vale, e o pedido
 * em andamento é cancelado ao fechar o formulário (o componente sai da tela) ou ao
 * trocar de produto (o formulário remonta o componente pela chave).
 */
import * as React from "react"
import { Check, ChevronDown, Loader2, RefreshCw, Sparkles, Undo2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { DESCRICAO_MAXIMA, tamanhoDaDescricao } from "@/lib/catalogo/produto"
import { avisosDaSugestao } from "@/lib/ia/descricao/avisos"
import { AVISO_DEPOIS_DE_USAR, NOTA_DE_PRIVACIDADE_DA_DESCRICAO, textoDaCota, type RespostaDaCota, type RespostaDaSugestao, type RespostaDosDados } from "@/lib/ia/descricao/mensagens"
import { LIMITE_INSTRUCOES, tamanhoDasInstrucoes } from "@/lib/ia/fotos/instrucoes"

const ROTA = "/api/admin/ia/descricao"

/** Os valores do formulário no momento do pedido (podem ainda não estar salvos). */
export type ValoresDoFormulario = { nome: string; categoria: string; descricao: string; modo: string | null }

type Falha = { titulo: string; mensagem: string }
type Sugestao = { texto: string; faltou: string[]; dados: string }
type Previa = { estado: "lendo" } | { estado: "pronta"; texto: string; atualizando?: boolean } | { estado: "erro"; mensagem: string }

const SESSAO_EXPIRADA: Falha = { titulo: "Sessão expirada", mensagem: "A sessão de administração expirou ou não foi verificada. Entre de novo para continuar. Nada foi enviado." }
const SEM_COMUNICACAO: Falha = { titulo: "Sem comunicação com o servidor", mensagem: "Confira a conexão e tente de novo." }

async function postar(corpo: Record<string, unknown>, signal?: AbortSignal): Promise<{ status: number; json: unknown }> {
  const r = await fetch(ROTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal })
  return { status: r.status, json: await r.json().catch(() => null) }
}

export function SugestaoDeDescricao({
  produtoId,
  lerFormulario,
  aplicar,
}: {
  produtoId: string | null
  lerFormulario: () => ValoresDoFormulario
  aplicar: (texto: string) => void
}) {
  const [aberto, setAberto] = React.useState(false)
  const [cota, setCota] = React.useState<RespostaDaCota | null>(null)
  const [instrucoes, setInstrucoes] = React.useState("")
  const [previa, setPrevia] = React.useState<Previa | null>(null)
  const [gerando, setGerando] = React.useState(false)
  const [sugestao, setSugestao] = React.useState<Sugestao | null>(null)
  const [falha, setFalha] = React.useState<Falha | null>(null)
  const [informacao, setInformacao] = React.useState<string | null>(null)
  /** O texto do campo antes de "Usar", para "Desfazer" (até a próxima troca). */
  const [anterior, setAnterior] = React.useState<string | null>(null)
  /** Mudanças no formulário com o painel aberto: refazem "Dados usados", se estiver expandido. */
  const [mudancas, setMudancas] = React.useState(0)
  /** O que o leitor de tela anuncia (início e fim da geração). */
  const [anuncio, setAnuncio] = React.useState("")
  /** O resultado de "Usar" ou "Desfazer", ao lado do campo (com o painel fechado). */
  const [estadoDoCampo, setEstadoDoCampo] = React.useState<string | null>(null)
  /** Fechado pelo X: ao lado do botão, o resumo do que ficou guardado (e do pedido que continua). */
  const [recolhido, setRecolhido] = React.useState(false)

  const raiz = React.useRef<HTMLDivElement>(null)
  const botao = React.useRef<HTMLButtonElement>(null)
  const titulo = React.useRef<HTMLHeadingElement>(null)
  const dadosAbertos = React.useRef(false)
  const jaAbriu = React.useRef(false)
  /** Os valores mais recentes, para os pedidos feitos depois de uma espera (a prévia). */
  const atuais = React.useRef({ lerFormulario, produtoId, instrucoes })
  React.useLayoutEffect(() => { atuais.current = { lerFormulario, produtoId, instrucoes } })
  const montado = React.useRef(true)
  const pedidoAtual = React.useRef(0)
  const previaAtual = React.useRef(0)
  const controlador = React.useRef<AbortController | null>(null)
  React.useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      controlador.current?.abort()
    }
  }, [])

  const corpoDoFormulario = React.useCallback(() => {
    const { lerFormulario: ler, produtoId: produto, instrucoes: texto } = atuais.current
    const v = ler()
    return { produto, nome: v.nome, categoria: v.categoria || null, descricao: v.descricao, modo: v.modo, instrucoes: texto }
  }, [])

  const carregarCota = React.useCallback(async () => {
    try {
      const r = await fetch(ROTA, { cache: "no-store" })
      const j = (await r.json().catch(() => null)) as RespostaDaCota | null
      if (montado.current) setCota(r.ok && j ? j : { ok: false, mensagem: "Não deu para ler a cota do mês." })
    } catch {
      if (montado.current) setCota({ ok: false, mensagem: "Não deu para ler a cota do mês." })
    }
  }, [])

  const carregarPrevia = React.useCallback(async () => {
    const meu = ++previaAtual.current
    // Ao refazer, o texto anterior continua à vista, com "atualizando".
    setPrevia((p) => (p?.estado === "pronta" ? { ...p, atualizando: true } : { estado: "lendo" }))
    try {
      const { status, json } = await postar({ ...corpoDoFormulario(), previa: true })
      if (!montado.current || meu !== previaAtual.current) return
      const j = json as RespostaDosDados | null
      if (status === 401) setPrevia({ estado: "erro", mensagem: SESSAO_EXPIRADA.mensagem })
      else if (j?.ok) setPrevia({ estado: "pronta", texto: j.dados })
      else setPrevia({ estado: "erro", mensagem: j && !j.ok ? `${j.titulo}. ${j.mensagem}` : "Não deu para montar os dados." })
    } catch {
      if (montado.current && meu === previaAtual.current) setPrevia({ estado: "erro", mensagem: SEM_COMUNICACAO.mensagem })
    }
  }, [corpoDoFormulario])

  // O foco vai ao título do painel ao abrir e volta ao botão ao fechar (o botão some
  // enquanto o painel está aberto; sem isso, o foco do teclado se perderia).
  React.useEffect(() => {
    if (aberto) {
      jaAbriu.current = true
      titulo.current?.focus()
    } else if (jaAbriu.current) {
      botao.current?.focus()
    }
  }, [aberto])

  // Com o painel aberto, uma mudança em qualquer campo do formulário (fora do painel)
  // pode mudar os dados: o nome, a categoria, a personalização do produto novo, a descrição.
  React.useEffect(() => {
    if (!aberto) return
    const form = raiz.current?.closest("form")
    if (!form) return
    const aoMudar = (e: Event) => { if (!raiz.current?.contains(e.target as Node)) setMudancas((n) => n + 1) }
    form.addEventListener("input", aoMudar)
    form.addEventListener("change", aoMudar)
    return () => {
      form.removeEventListener("input", aoMudar)
      form.removeEventListener("change", aoMudar)
    }
  }, [aberto])

  // "Dados usados" expandido acompanha as mudanças (do formulário e das instruções), com uma espera curta.
  React.useEffect(() => {
    if (!dadosAbertos.current) return
    const t = setTimeout(() => void carregarPrevia(), 400)
    return () => clearTimeout(t)
  }, [mudancas, instrucoes, carregarPrevia])

  function abrir() {
    setAberto(true)
    // A falha fica: se o pedido falhou com o painel recolhido, ela aparece ao reabrir
    // (some ao gerar de novo, descartar ou usar).
    setRecolhido(false)
    setInformacao(null)
    setEstadoDoCampo(null)
    void carregarCota()
  }

  async function gerar() {
    if (gerando) return
    const meu = ++pedidoAtual.current
    controlador.current?.abort()
    const c = new AbortController()
    controlador.current = c
    setGerando(true)
    setFalha(null)
    setInformacao(null)
    setAnuncio("Gerando a sugestão.")
    try {
      const { status, json } = await postar({ ...corpoDoFormulario(), chave: crypto.randomUUID() }, c.signal)
      if (!montado.current || meu !== pedidoAtual.current) return
      const j = json as RespostaDaSugestao | null
      if (status === 401) setFalha(SESSAO_EXPIRADA)
      else if (!j || !("ok" in j)) setFalha({ titulo: "Pedido recusado", mensagem: `${(json as { error?: string } | null)?.error ?? "O servidor recusou o pedido."} Nada foi enviado.` })
      else if (j.ok) {
        setSugestao({ texto: j.descricao, faltou: j.faltou, dados: j.dados })
        setAnuncio("Sugestão pronta. Revise e edite o texto antes de usar.")
      }
      else setFalha({ titulo: j.titulo, mensagem: j.mensagem })
      if (j && "cota" in j && j.cota) setCota((atual) => (atual && atual.ok && atual.disponivel ? { ...atual, cota: j.cota! } : atual))
    } catch {
      // Cancelado (ou o formulário fechou): a resposta, se vier, é ignorada.
      if (montado.current && meu === pedidoAtual.current && !c.signal.aborted) setFalha(SEM_COMUNICACAO)
    } finally {
      if (montado.current && meu === pedidoAtual.current) setGerando(false)
    }
  }

  function cancelar() {
    pedidoAtual.current++
    controlador.current?.abort()
    setGerando(false)
    setInformacao("Cancelado. Se o pedido já tinha saído, ele conta na cota.")
    void carregarCota()
  }

  function usar() {
    if (!sugestao) return
    // "Desfazer" devolve o texto de antes da primeira troca (o da administração).
    const atual = lerFormulario().descricao
    setAnterior((a) => a ?? atual)
    aplicar(sugestao.texto)
    setMudancas((n) => n + 1)
    // A tarefa terminou: o painel fecha (o texto não fica repetido), e a confirmação
    // aparece ao lado do campo, com "Desfazer". As instruções e a sugestão continuam
    // guardadas para quando o painel for reaberto.
    setInformacao(null)
    setFalha(null)
    setEstadoDoCampo(AVISO_DEPOIS_DE_USAR)
    setAberto(false)
    dadosAbertos.current = false
  }

  function desfazer() {
    if (anterior === null) return
    aplicar(anterior)
    setAnterior(null)
    setMudancas((n) => n + 1)
    if (aberto) setInformacao("A descrição anterior voltou ao campo.")
    else {
      setRecolhido(false)
      setEstadoDoCampo("A descrição anterior voltou ao campo.")
    }
  }

  function recolher() {
    setAberto(false)
    setRecolhido(true)
    dadosAbertos.current = false
  }

  function descartar() {
    pedidoAtual.current++
    controlador.current?.abort()
    setGerando(false)
    setSugestao(null)
    setFalha(null)
    setAberto(false)
    dadosAbertos.current = false
  }

  // O tamanho tem a própria explicação, junto do botão desabilitado: fora da lista de avisos.
  const avisos = React.useMemo(() => (sugestao ? avisosDaSugestao(sugestao.texto, sugestao.dados).filter((a) => a.id !== "tamanho") : []), [sugestao])
  const cotaLida = cota && cota.ok && cota.disponivel ? cota.cota : null
  const semCota = !!cotaLida?.motivo
  const tamanhoDaSugestao = sugestao ? tamanhoDaDescricao(sugestao.texto) : 0
  const tamanhoInstrucoes = tamanhoDasInstrucoes(instrucoes.trim() || null)
  // Recolhido, o resumo segue o estado atual: muda sozinho quando o pedido termina.
  const resumoRecolhido = gerando ? "A sugestão continua sendo gerada. Abra de novo para ver."
    : falha ? `A sugestão não foi gerada (${falha.titulo}). Abra de novo para ver os detalhes.`
    : sugestao ? "A sugestão ficou pronta e guardada. Abra de novo para ver."
    : null

  return (
    // As instruções e a sugestão não são campos do produto: as mudanças nelas não marcam o
    // formulário como alterado (o onChange do <form> não as recebe).
    <div ref={raiz} className="mt-2" data-testid="sugestao-descricao" onChange={(e) => e.stopPropagation()}>
      <span className="sr-only" aria-live="polite">{anuncio}</span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {!aberto && (
          <button
            ref={botao}
            type="button"
            onClick={abrir}
            data-testid="sugerir-descricao"
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <Sparkles className="size-4 text-primary" aria-hidden /> Sugerir com IA
          </button>
        )}
        {anterior !== null && (
          <button
            type="button"
            onClick={desfazer}
            data-testid="desfazer-descricao"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <Undo2 className="size-4" aria-hidden /> Desfazer a troca
          </button>
        )}
        <span aria-live="polite" data-testid="estado-da-descricao" className="text-xs text-muted-foreground">
          {!aberto && (recolhido ? resumoRecolhido : estadoDoCampo)}
        </span>
      </div>

      {aberto && (
        <section aria-labelledby="titulo-sugestao" data-testid="painel-sugestao" className="mt-2 rounded-lg border border-border bg-muted/30 p-3">
          {/* O Fechar fica sempre no canto; no celular, a cota desce para a linha de baixo do título. */}
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 pt-1">
              <h3 ref={titulo} tabIndex={-1} id="titulo-sugestao" className="flex items-center gap-1.5 text-sm font-semibold text-foreground focus:outline-none">
                <Sparkles className="size-4 text-primary" aria-hidden /> Sugestão de descrição
                {cota?.ok && cota.disponivel && cota.simulado && (
                  <span data-testid="selo-simulado-descricao" className="rounded-full bg-warning/15 px-2 py-px text-xs font-semibold text-warning">simulado</span>
                )}
              </h3>
              <span data-testid="cota-sugestao" className="text-xs text-muted-foreground">
                {cotaLida ? (() => { const t = textoDaCota(cotaLida); return <>{t.usadas}{t.motivo && <strong className="font-semibold text-warning"> — {t.motivo}</strong>}</> })()
                  : cota && !cota.ok ? cota.mensagem : cota?.ok && !cota.disponivel ? "Indisponível" : "Lendo a cota…"}
              </span>
            </div>
            <button type="button" onClick={recolher} aria-label="Recolher a sugestão" title="Recolher (a sugestão fica guardada)" data-testid="recolher-sugestao" className="grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <details
            className="group mt-2 rounded-md border border-border bg-background"
            data-testid="dados-usados"
            onToggle={(e) => {
              dadosAbertos.current = (e.currentTarget as HTMLDetailsElement).open
              if (dadosAbertos.current) void carregarPrevia()
            }}
          >
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-1 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <ChevronDown className="size-3.5 self-center transition-transform group-open:rotate-180" aria-hidden /> Dados usados
              </span>
              <span className="font-normal">(o que vai à IA, com os valores atuais do formulário)</span>
            </summary>
            <div className="border-t border-border px-2.5 py-2">
              {previa?.estado === "pronta" ? (
                <>
                  <pre data-testid="texto-dados-usados" aria-busy={previa.atualizando ? true : undefined} className={cn("max-h-56 overflow-auto font-sans text-xs whitespace-pre-wrap text-foreground/90", previa.atualizando && "opacity-60")}>{previa.texto}</pre>
                  {previa.atualizando && <p className="mt-1 text-xs text-muted-foreground">Atualizando com as mudanças do formulário…</p>}
                </>
              ) : previa?.estado === "erro" ? (
                <p className="text-xs text-destructive">{previa.mensagem}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Lendo os dados…</p>
              )}
            </div>
          </details>

          <div className="mt-2">
            <label htmlFor="instrucoes-sugestao" className="mb-1 flex items-baseline justify-between text-xs font-medium text-foreground">
              <span>Instruções adicionais <span className="font-normal text-muted-foreground">(opcional)</span></span>
              <span className={cn("font-normal", tamanhoInstrucoes > LIMITE_INSTRUCOES ? "text-destructive" : "text-muted-foreground")}>
                {tamanhoInstrucoes}/{LIMITE_INSTRUCOES}
              </span>
            </label>
            <textarea
              id="instrucoes-sugestao"
              data-testid="instrucoes-sugestao"
              rows={2}
              value={instrucoes}
              onChange={(e) => setInstrucoes(e.target.value)}
              placeholder="Ex.: tom mais delicado; texto curto; a peça é de resina e mede cerca de 14 cm."
              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            />
            <p className="mt-0.5 text-xs text-muted-foreground">Tom, extensão, estilo ou fatos da peça. {NOTA_DE_PRIVACIDADE_DA_DESCRICAO}</p>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void gerar()}
              disabled={gerando || semCota || !cotaLida || tamanhoInstrucoes > LIMITE_INSTRUCOES}
              data-testid="gerar-sugestao"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none",
                // Antes da primeira sugestão, gerar é a ação principal; depois, é "Usar esta descrição".
                sugestao ? "border border-border bg-background text-foreground hover:bg-muted" : "bg-primary text-primary-foreground hover:bg-primary-hover",
              )}
            >
              {gerando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : sugestao ? <RefreshCw className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              {gerando ? "Gerando…" : sugestao ? "Gerar outra" : "Gerar sugestão"}
            </button>
            {gerando && (
              <button type="button" onClick={cancelar} data-testid="cancelar-sugestao" className="rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                Cancelar
              </button>
            )}
            {sugestao && !gerando && <span className="text-xs text-muted-foreground">Cada sugestão conta na cota.</span>}
          </div>

          <div aria-live="polite">
            {falha && (
              <div data-testid="falha-sugestao" role="alert" className="mt-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-sm">
                <p className="font-semibold text-destructive">{falha.titulo}</p>
                <p className="text-foreground/80">{falha.mensagem}</p>
              </div>
            )}
            {informacao && <p data-testid="informacao-sugestao" className="mt-2 text-xs text-muted-foreground">{informacao}</p>}
          </div>

          {sugestao && (
            <div className="mt-3" data-testid="resultado-sugestao">
              <label htmlFor="texto-sugestao" className="mb-1 flex items-baseline justify-between text-xs font-medium text-foreground">
                <span>Sugestão <span className="font-normal text-muted-foreground">(edite à vontade antes de usar)</span></span>
                <span className={cn("font-normal", tamanhoDaSugestao > DESCRICAO_MAXIMA ? "text-destructive" : "text-muted-foreground")}>
                  {tamanhoDaSugestao.toLocaleString("pt-BR")}/{DESCRICAO_MAXIMA.toLocaleString("pt-BR")}
                </span>
              </label>
              <textarea
                id="texto-sugestao"
                data-testid="texto-sugestao"
                rows={6}
                value={sugestao.texto}
                onChange={(e) => setSugestao({ ...sugestao, texto: e.target.value })}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
              />
              {avisos.length > 0 && (
                <ul data-testid="avisos-sugestao" className="mt-1.5 space-y-0.5 text-xs text-warning">
                  {avisos.map((a) => <li key={a.id} data-aviso={a.id}>⚠ {a.texto}</li>)}
                </ul>
              )}
              <p className="mt-1.5 text-xs text-muted-foreground">Confira se tudo corresponde à peça antes de usar: a IA pode errar.</p>
              {sugestao.faltou.length > 0 && (
                <div data-testid="faltou-sugestao" className="mt-1.5 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/80">Pode melhorar com:</span> {sugestao.faltou.join("; ")}.
                </div>
              )}
              {tamanhoDaSugestao > DESCRICAO_MAXIMA && (
                <p id="limite-sugestao" data-testid="limite-sugestao" className="mt-1.5 text-xs text-destructive">
                  Encurte o texto para até {DESCRICAO_MAXIMA.toLocaleString("pt-BR")} caracteres para poder usá-lo.
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={usar}
                  disabled={!sugestao.texto.trim() || tamanhoDaSugestao > DESCRICAO_MAXIMA}
                  aria-describedby={tamanhoDaSugestao > DESCRICAO_MAXIMA ? "limite-sugestao" : undefined}
                  data-testid="usar-sugestao"
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  <Check className="size-4" aria-hidden /> Usar esta descrição
                </button>
                <button type="button" onClick={descartar} data-testid="descartar-sugestao" className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  Descartar
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
