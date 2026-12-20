"use client"

/**
 * Editor da personalização de um produto (bloco F, F3; docs/PROPOSTA-PERSONALIZACAO.md
 * §7.1). Lista ordenada de campos, cada um com o resumo e a edição; pré-visualização
 * com o motor da loja; cópia de outro produto; um envio só, tudo ou nada.
 *
 * As regras de edição ficam em src/lib/montagem/editor.ts; a validação é a mesma do
 * banco (configuracao.ts), mostrada no campo enquanto se edita, e o banco confere
 * de novo ao gravar.
 *
 * Gravação (revisão do PR #75): durante o envio, a edição fica travada (campos,
 * inclusão, remoção, ordem, cópia e descarte), então nada digitado se perde. O
 * editor não remonta depois de salvar: passa a partir do produto como ficou no
 * banco (devolvido pela gravação). Falha de comunicação ou demora (prazo): a
 * edição destrava, com o aviso de conferir o que ficou gravado.
 *
 * Saída com alterações não salvas (onda 1a): links internos, o "Voltar" do
 * navegador e a barra lateral perguntam pela janela própria; fechar ou recarregar
 * a aba continua com o aviso do navegador (aviso-de-saida.ts).
 */
import Link from "next/link"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ArrowLeft, Copy, Eye, Plus, Save, Undo2, CircleAlert, RefreshCw } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { LIMITES, TIPOS_BIBLIOTECA, problemasDaConfiguracao, type Campo, type Configuracao, type TipoBiblioteca } from "@/lib/montagem/configuracao"
import type { Respostas } from "@/lib/montagem/motor"
import {
  NOMES_DA_BIBLIOTECA,
  avisosDaConfiguracao,
  campoDeEscolha,
  campoDeTexto,
  comPrazo,
  catalogoDaPrevia,
  copiarConfiguracao,
  explicarProblemas,
  moverCampo,
  moverEscolha,
  paraGravar,
  podeDesvincular,
  removerCampo,
  removerEscolha,
  substituirCampo,
  tiposDasOpcoes,
  tiposUsados,
  trocarOrigem,
  vinculosDaCopia,
  type Apontamento,
  type Resultado,
} from "@/lib/montagem/editor"
import type { DadosDoEditor, ProdutoParaCopia } from "@/server/queries/admin/personalizacao"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { useAvisoDeSaida } from "@/components/admin/aviso-de-saida"
import { salvarPersonalizacao, type ResultadoDaGravacao } from "./actions"
import { CartaoDoCampo, type AcoesDoCampo } from "./campo"
import { DialogoDeCopia } from "./copiar"
import { Previa, gravarRecolhida, usePrevia, useRecolhida, useTelaLarga, type DadosDaPrevia } from "./previa"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

const mesmoConjunto = (a: ReadonlySet<string>, b: readonly string[]) => a.size === new Set(b).size && b.every((x) => a.has(x))
/** Quanto a tela espera a gravação antes de destravar (a gravação em si leva menos de 1 s). */
export const PRAZO_DA_GRAVACAO = 30_000
const INCERTO = "Ela pode ter sido feita ou não: recarregue a página para conferir antes de continuar."

export function EditorDaPersonalizacao({ dados }: { dados: DadosDoEditor }) {
  const { produto, opcoes, outros } = dados
  const tipos = useMemo(() => tiposDasOpcoes(opcoes), [opcoes])
  const nomes = useMemo(() => new Map(opcoes.map((o) => [o.id, o.name])), [opcoes])

  /** O produto como está gravado (no início, o que a página leu; depois, o que a gravação devolveu). */
  const [base, setBase] = useState<{ config: Configuracao; vinculos: string[] }>(() => ({ config: produto.personalizacao, vinculos: dados.vinculos }))
  const gravada = base.config
  const [config, setConfig] = useState<Configuracao>(produto.personalizacao)
  const [vinculos, setVinculos] = useState<Set<string>>(() => new Set(dados.vinculos))
  /** Muda quando a configuração vem de fora (cópia, descartar, gravação): as entradas remontam. */
  const [geracao, setGeracao] = useState(0)
  /** Só cópia e descarte zeram a prévia (depois de gravar, ela continua como estava). */
  const [geracaoDaPrevia, setGeracaoDaPrevia] = useState(0)
  /** O que se testou na prévia: aqui, para a barra do celular e a gaveta mostrarem o mesmo preço (onda 1b). */
  const [respostas, setRespostas] = useState<Respostas>({})
  const telaLarga = useTelaLarga()
  const previaRecolhida = useRecolhida()
  const [previaNaGaveta, setPreviaNaGaveta] = useState(false)
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const [invalidos, setInvalidos] = useState<Set<string>>(new Set())
  const [estado, setEstado] = useState<{ conflito: boolean; mensagem: string; problemas?: Apontamento[] } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [copiando, setCopiando] = useState(false)
  /** Recarregar de propósito (conflito): sem a pergunta de sair com alterações. */
  const sairSemPerguntar = useRef(false)
  const [confirmar, confirmacao] = useConfirmacao()

  const problemas = explicarProblemas(problemasDaConfiguracao(paraGravar(config, gravada.versao + 1), tipos), config)
  const avisos = avisosDaConfiguracao(config, opcoes, vinculos)
  const entradasInvalidas = [...invalidos].filter((k) => config.campos.some((c) => k.startsWith(`${c.id}:`)))
  const mudou = JSON.stringify(config) !== JSON.stringify(gravada) || !mesmoConjunto(vinculos, base.vinculos)
  const catalogo = useMemo(() => catalogoDaPrevia(opcoes, vinculos, produto.id), [opcoes, vinculos, produto.id])
  const dadosDaPrevia: DadosDaPrevia = { config, valida: problemas.length === 0, produtoId: produto.id, precoBase: produto.base_price, opcoes: catalogo, respostas }
  const { total: precoDaPrevia } = usePrevia(dadosDaPrevia)

  // Sair com alterações não salvas: pergunta antes (links, "Voltar", barra lateral; a aba, pelo navegador).
  // `recarregar` recarrega de propósito, sem deixar a entrada extra do aviso no histórico.
  const recarregar = useAvisoDeSaida(
    mudou,
    () => confirmar({
      titulo: "Sair sem salvar?",
      descricao: "As alterações nesta personalização ainda não foram salvas. Se sair agora, elas serão perdidas.",
      confirmar: "Sair sem salvar",
      cancelar: "Continuar editando",
      destrutiva: true,
    }),
    sairSemPerguntar
  )

  const aplicar = (r: Resultado) => (r.ok ? setConfig(r.config) : toast.error(r.motivo, { duration: 8000 }))
  const abrir = (id: string) => setAbertos((s) => new Set(s).add(id))
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  function acoesDo(i: number): AcoesDoCampo {
    return {
      mudar: (c: Campo) => setConfig((cfg) => substituirCampo(cfg, i, c)),
      mover: (d) => aplicar(moverCampo(config, i, d)),
      remover: async () => {
        const r = removerCampo(config, i, nomes)
        if (!r.ok) return aplicar(r)
        const nome = config.campos[i]!.rotulo.trim() || gravada.campos.find((c) => c.id === config.campos[i]!.id)?.rotulo || "sem nome"
        const ok = await confirmar({
          titulo: `Remover o campo "${nome}"?`,
          descricao: "O campo sai desta personalização quando você salvar. Até lá, \"Descartar\" desfaz.",
          confirmar: "Remover campo",
          destrutiva: true,
        })
        // A janela bloqueia a tela até a resposta: a configuração é a mesma do clique.
        if (ok) setConfig(r.config)
      },
      trocarOrigem: (o) => aplicar(trocarOrigem(config, i, o, nomes)),
      vincular: (id, marcar) => {
        if (!marcar) {
          const pode = podeDesvincular(config, id, nomes.get(id) ?? "")
          if (!pode.ok) return toast.error(pode.motivo, { duration: 8000 })
        }
        setVinculos((v) => { const n = new Set(v); if (marcar) n.add(id); else n.delete(id); return n })
      },
      vincularTodas: (tipo: TipoBiblioteca, marcar) => {
        const doTipo = opcoes.filter((o) => o.type === tipo)
        const presas = marcar ? [] : doTipo.filter((o) => !podeDesvincular(config, o.id, o.name).ok)
        setVinculos((v) => {
          const n = new Set(v)
          for (const o of doTipo) if (marcar) n.add(o.id); else if (!presas.includes(o)) n.delete(o.id)
          return n
        })
        if (presas.length > 0) toast.warning(`Ficaram marcadas por causa de condições: ${presas.map((o) => o.name).join(", ")}.`, { duration: 8000 })
      },
      removerEscolha: (j) => aplicar(removerEscolha(config, i, j, nomes)),
      moverEscolha: (j, d) => aplicar(moverEscolha(config, i, j, d)),
      validade: (chave, ok) => setInvalidos((s) => { const n = new Set(s); if (ok) n.delete(chave); else n.add(chave); return n }),
    }
  }

  function adicionar(campo: Campo) {
    if (config.campos.length >= LIMITES.campos) return toast.error(`Um produto pode ter até ${LIMITES.campos} campos.`)
    setConfig((cfg) => ({ ...cfg, campos: [...cfg.campos, campo] }))
    abrir(campo.id)
  }

  function copiar(p: ProdutoParaCopia) {
    setConfig(copiarConfiguracao(p.personalizacao, gravada.versao))
    setVinculos((v) => vinculosDaCopia(v, new Set(p.vinculos), tiposUsados(p.personalizacao), tipos))
    setInvalidos(new Set())
    setAbertos(new Set())
    setGeracao((g) => g + 1)
    setGeracaoDaPrevia((g) => g + 1)
    setRespostas({})
    setCopiando(false)
    toast.success(`Personalização de "${p.name}" copiada. Confira e clique em Salvar.`)
  }

  async function descartar() {
    const ok = await confirmar({
      titulo: "Descartar as alterações?",
      descricao: "Tudo o que foi mudado desde a última gravação volta a ser como está salvo.",
      confirmar: "Descartar alterações",
      destrutiva: true,
    })
    if (!ok) return
    setConfig(gravada)
    setVinculos(new Set(base.vinculos))
    setInvalidos(new Set())
    setGeracao((g) => g + 1)
    setGeracaoDaPrevia((g) => g + 1)
    setRespostas({})
    setEstado(null)
  }

  async function salvar() {
    setSalvando(true)
    setEstado(null)
    let r: ResultadoDaGravacao
    try {
      r = await comPrazo(
        salvarPersonalizacao({
          produtoId: produto.id,
          versaoCarregada: gravada.versao,
          configuracao: config,
          vinculosAntes: base.vinculos,
          vinculosDepois: [...vinculos],
        }),
        PRAZO_DA_GRAVACAO
      )
    } catch (e) {
      // Sem resposta (rede, servidor) ou demora: a tela destrava. A gravação pode ter
      // acontecido; se aconteceu, a próxima tentativa recebe "alterado em outra tela".
      const prazo = e instanceof Error && e.message === "prazo"
      r = {
        ok: false,
        conflito: true,
        erro: prazo ? `A gravação não respondeu a tempo. ${INCERTO}` : `Falha de comunicação: não deu para confirmar a gravação. ${INCERTO}`,
      }
    }
    setSalvando(false)
    if (r.ok) {
      if (!r.gravado) {
        // Gravado, mas a releitura falhou: recarrega (a edição estava travada; nada pendente).
        sairSemPerguntar.current = true
        recarregar()
        return
      }
      setBase({ config: r.gravado.configuracao, vinculos: r.gravado.vinculos })
      setConfig(r.gravado.configuracao)
      setVinculos(new Set(r.gravado.vinculos))
      setInvalidos(new Set())
      setGeracao((g) => g + 1)
      toast.success("Personalização salva. A loja já mostra a nova versão.")
      return
    }
    setEstado({ conflito: !!r.conflito, mensagem: r.erro, problemas: r.problemas })
    toast.error(r.erro, { duration: 8000 })
  }

  const podeSalvar = mudou && problemas.length === 0 && entradasInvalidas.length === 0 && !salvando

  return (
    <div className={cn("mx-auto max-w-7xl space-y-5 p-0 sm:p-6", !telaLarga && "pb-24")}>
      <div>
        <Link href="/admin/produtos" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Produtos
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-foreground">Personalização: {produto.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Os campos que o cliente preenche ao montar a peça, na ordem em que aparecem. Preço do produto: {formatBRL(produto.base_price)}.
        </p>
        {/* Onda 3: rascunho e arquivado ficam fora da loja; publicar é na lista de produtos. */}
        {produto.situacao !== "publicado" && (
          <p className="mt-3 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm text-foreground" data-testid="aviso-rascunho">
            {produto.situacao === "arquivado"
              ? "Este produto está arquivado: fora da loja. Para voltar a vendê-lo, restaure-o e publique de novo na "
              : "Este produto é um rascunho: só aparece na loja depois de publicado, na "}
            <Link href={`/admin/produtos?situacao=${produto.situacao}`} className="font-medium text-primary hover:underline">lista de produtos</Link>.
            {produto.situacao === "rascunho" ? " Para publicar, ele precisa de pelo menos uma imagem." : ""}
          </p>
        )}
      </div>

      {/* Presa no topo ao rolar, no computador. No celular fica no lugar: presa, ocuparia
          duas linhas da tela, e o preço já fica na barra do pé (onda 1b). */}
      <div className="z-20 -mx-1 flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-card/95 p-3 backdrop-blur lg:sticky lg:top-0">
        <button type="button" onClick={() => setCopiando(true)} disabled={salvando} className="flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-40">
          <Copy className="h-4 w-4" /> Copiar de outro produto
        </button>
        <span className="ml-auto text-xs text-muted-foreground" data-testid="situacao-editor">
          {salvando ? "Salvando... (a edição fica travada até terminar)" : mudou ? "Alterações não salvas" : "Tudo salvo"}
        </span>
        <button type="button" onClick={descartar} disabled={!mudou || salvando} className="flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-40">
          <Undo2 className="h-4 w-4" /> Descartar
        </button>
        <button type="button" onClick={salvar} disabled={!podeSalvar} className="flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
          <Save className="h-4 w-4" /> Salvar
        </button>
      </div>

      {estado && (
        <div role="alert" data-testid={estado.conflito ? "conflito-editor" : "erro-editor"} className="space-y-2 rounded-[var(--radius-lg)] border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          <p className="flex items-start gap-2 font-medium"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {estado.mensagem}</p>
          {estado.problemas?.map((p, k) => <p key={k} className="pl-6 text-xs">• {p.mensagem}</p>)}
          {estado.conflito && (
            <button type="button" onClick={() => { sairSemPerguntar.current = true; recarregar() }} className="ml-6 flex items-center gap-1 rounded-md border border-destructive/40 px-3 py-1.5 text-xs font-medium hover:bg-destructive/10">
              <RefreshCw className="h-3.5 w-3.5" /> Recarregar a versão atual
            </button>
          )}
        </div>
      )}
      {(problemas.length > 0 || entradasInvalidas.length > 0) && !estado && (
        <p className="text-xs font-medium text-destructive" data-testid="resumo-problemas">
          Para salvar, corrija os pontos em vermelho ({problemas.length + entradasInvalidas.length}).
        </p>
      )}

      <div className={cn("grid items-start gap-6", previaRecolhida ? "xl:grid-cols-[minmax(0,1fr)_15rem]" : "xl:grid-cols-[minmax(0,1fr)_24rem]")}>
        {/* Durante a gravação, tudo o que edita fica desabilitado (fieldset): nada se perde. */}
        <fieldset
          disabled={salvando}
          aria-busy={salvando}
          data-testid="area-de-edicao"
          className={cn("m-0 min-w-0 space-y-3 border-0 p-0", salvando && "cursor-wait opacity-60")}
        >
          {config.campos.length === 0 && (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid="sem-campos">
              Este produto ainda não tem personalização: na loja, o cliente compra só o produto.
              <br />Adicione um campo abaixo ou copie de outro produto.
            </div>
          )}
          {config.campos.map((c, i) => (
            <CartaoDoCampo
              key={`${geracao}-${c.id}`}
              campo={c}
              salvo={gravada.campos.find((x) => x.id === c.id)}
              indice={i}
              total={config.campos.length}
              anteriores={config.campos.slice(0, i)}
              opcoes={opcoes}
              vinculos={vinculos}
              problemas={problemas}
              avisos={avisos}
              aberto={abertos.has(c.id)}
              onAlternar={() => alternar(c.id)}
              acoes={acoesDo(i)}
            />
          ))}
          <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-border p-3" data-testid="adicionar-campo">
            <span className="text-xs font-semibold text-muted-foreground">Adicionar campo:</span>
            <button type="button" onClick={() => adicionar(campoDeTexto())} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">
              <Plus className="h-3.5 w-3.5" /> Texto
            </button>
            <button type="button" onClick={() => adicionar(campoDeEscolha("lista"))} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">
              <Plus className="h-3.5 w-3.5" /> Escolha numa lista própria
            </button>
            <select
              aria-label="Escolha da biblioteca"
              value=""
              onChange={(e) => e.target.value && adicionar(campoDeEscolha(e.target.value as TipoBiblioteca))}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
            >
              <option value="">+ Escolha da biblioteca...</option>
              {TIPOS_BIBLIOTECA.map((t) => <option key={t} value={t}>{NOMES_DA_BIBLIOTECA[t].plural}</option>)}
            </select>
          </div>
        </fieldset>
        {/* Computador: ao lado, presa abaixo da barra de ações, com rolagem própria (onda 1b). */}
        {telaLarga && (
          <div className="sticky top-20 self-start">
            <Previa key={geracaoDaPrevia} dados={dadosDaPrevia} onRespostas={setRespostas} modo="lateral"
              recolhida={previaRecolhida} onAlternar={() => gravarRecolhida(!previaRecolhida)} />
          </div>
        )}
      </div>

      {/* Celular e telas até 1279 px: barra fixa com o preço; a prévia abre numa gaveta (onda 1b). */}
      {!telaLarga && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:left-64" data-testid="barra-previa">
            <div className="mx-auto flex max-w-7xl items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-muted-foreground">Prévia na loja · preço da peça</p>
                <p className="text-base font-bold text-foreground" data-testid="preco-barra-previa">
                  {problemas.length === 0 ? formatBRL(precoDaPrevia) : "corrija os pontos em vermelho"}
                </p>
              </div>
              <button type="button" onClick={() => setPreviaNaGaveta(true)} aria-haspopup="dialog"
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted">
                <Eye className="h-4 w-4" aria-hidden /> Ver prévia
              </button>
            </div>
          </div>
          <Sheet open={previaNaGaveta} onOpenChange={setPreviaNaGaveta}>
            <SheetContent side="bottom" className="max-h-[85dvh] gap-0 rounded-t-xl p-0 pt-2">
              <SheetTitle className="sr-only">Prévia na loja</SheetTitle>
              <Previa key={geracaoDaPrevia} dados={dadosDaPrevia} onRespostas={setRespostas} modo="gaveta" />
            </SheetContent>
          </Sheet>
        </>
      )}

      {copiando && <DialogoDeCopia produtos={outros} onCopiar={copiar} onFechar={() => setCopiando(false)} />}
      {confirmacao}
    </div>
  )
}
