"use client"

/**
 * O editor de fotos com IA, aberto pelo botão "IA" de uma foto real no formulário
 * do produto (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.6 e §5.8; o desenho aprovado no
 * protótipo). A original e a versão escolhida lado a lado, com zoom sincronizado; as
 * versões da sessão numa tira, só na memória da janela; o estilo, o fundo e as
 * instruções adicionais na lateral; e "Gerar", que diz quanto usa da cota.
 *
 * Nada vai ao Storage nem ao banco antes de salvar o produto: "Adicionar ao produto"
 * põe a versão no formulário, logo depois da original. Cada versão exige a
 * conferência a 100% antes de ser adicionada (a aprovação humana de cada imagem).
 */
import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group"
import { Radio as RadioPrimitive } from "@base-ui/react/radio"
import { toast } from "sonner"
import { AlertTriangle, Check, ChevronDown, CircleCheck, Loader2, Sparkles, Trash2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { prepararImagem } from "@/lib/catalogo/preparar-imagem"
import type { Cota } from "@/lib/ia/fotos/custos"
import { AJUDA_DAS_INSTRUCOES, LIMITE_INSTRUCOES, NOTA_DE_PRIVACIDADE, avisosDasInstrucoes, normalizarInstrucoes, tamanhoDasInstrucoes } from "@/lib/ia/fotos/instrucoes"
import { TEXTO_DA_CONFERENCIA, mensagemDoSalvamento, textoDaCota, type RespostaDaCota, type RespostaDaGeracao } from "@/lib/ia/fotos/mensagens"
import type { Situacao } from "@/lib/catalogo/situacao"
import { MODOS, ORDEM_DAS_PALETAS, ORDEM_DOS_MODOS, PALETAS, PALETA_PADRAO, nomeDoEstilo, type Modo, type Paleta } from "@/lib/ia/fotos/presets"
import { criarVista } from "./vista"

const ROTA = "/api/admin/ia/fotos"
/** O limite de memória da sessão: cerca de 200 KB por versão em WebP. */
const MAXIMO_DE_VERSOES = 8

type Versao = { id: string; n: number; modo: Modo; paleta: Paleta | null; instrucoes: string | null; file: File; url: string; conferida: boolean; adicionada: boolean }
type Pedido = { n: number; modo: Modo; paleta: Paleta | null; instrucoes: string | null }
type Falha = { titulo: string; mensagem: string }

export type OrigemDaEdicao = { src: string; file: File | null }

const CELULAR = "(max-width: 767px)"
const celular = () => typeof window !== "undefined" && window.matchMedia(CELULAR).matches

/** Se a tela é de celular agora (acompanha a mudança de tamanho ou de orientação). */
function useCelular() {
  return React.useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(CELULAR)
      m.addEventListener("change", avisar)
      return () => m.removeEventListener("change", avisar)
    },
    celular,
    () => false,
  )
}

function bytesDoBase64(b64: string): Uint8Array {
  const s = atob(b64)
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i)
  return b
}

/** A foto que vai ao servidor: a nova já vem preparada; a salva é baixada e preparada do mesmo jeito. */
async function fotoParaEnviar(origem: OrigemDaEdicao): Promise<{ ok: true; file: File } | { ok: false; erro: string }> {
  if (origem.file) return { ok: true, file: origem.file }
  let blob: Blob
  try {
    const r = await fetch(origem.src, { cache: "no-store" })
    if (!r.ok) throw new Error(String(r.status))
    blob = await r.blob()
  } catch {
    return { ok: false, erro: "Não deu para carregar a foto do armazenamento. Recarregue a página e tente de novo." }
  }
  const preparada = await prepararImagem(new File([blob], "foto", { type: blob.type }))
  return preparada.ok ? { ok: true, file: preparada.file } : { ok: false, erro: preparada.erro }
}

type CotaLida = { cota: Cota | null; simulado: boolean; erro: string | null }

async function lerCotaDoServidor(): Promise<CotaLida> {
  try {
    const r = await fetch(ROTA, { cache: "no-store" })
    const j = (await r.json().catch(() => null)) as RespostaDaCota | { error?: string } | null
    if (!r.ok || !j || !("ok" in j) || !j.ok) {
      const erro = r.status === 401 ? "A sessão de administração expirou ou não foi verificada. Entre de novo para continuar."
        : j && "mensagem" in j ? j.mensagem : "Não deu para ler a cota do mês."
      return { cota: null, simulado: false, erro }
    }
    return { cota: j.cota, simulado: j.simulado, erro: j.disponivel ? null : "A edição com IA está desligada." }
  } catch {
    return { cota: null, simulado: false, erro: "Sem resposta do servidor ao ler a cota do mês." }
  }
}

/**
 * Referências fixas de cada estilo, em public/ia/estilos: a mesma peça fictícia (um
 * chaveiro de resina) nos três cenários, criada no ChatGPT para esta finalidade e
 * aprovada pela Ana em 2026-12-29. São exemplos ilustrativos, não prévias do produto,
 * e nada as liga ao catálogo nem à API: são arquivos estáticos de 168 px (3× os 56 px
 * exibidos).
 */
const REFERENCIA_DO_ESTILO: Record<Modo, string> = {
  aprimorar: "/ia/estilos/aprimorar.webp",
  estudio: "/ia/estilos/estudio.webp",
  decorativo: "/ia/estilos/decorativo.webp",
}

function notaDaCotaEsgotada(c: Cota): React.ReactNode {
  if (c.motivo === "revisao") return <><strong className="font-semibold text-foreground">A edição com IA está pausada.</strong> Uma geração custou mais que o previsto e precisa ser conferida antes de outra.</>
  if (c.motivo === "dolares") return <><strong className="font-semibold text-foreground">A cota do mês acabou.</strong> O limite de custo foi atingido antes das {c.limite} gerações. Renova no dia 1º. As versões já geradas continuam aqui.</>
  return <><strong className="font-semibold text-foreground">A cota do mês acabou.</strong> Renova no dia 1º. As versões já geradas continuam aqui.</>
}

export function EditorDeFotoIA({
  origem,
  produtoId,
  nomeDoProduto,
  situacao,
  aoAdicionar,
  aoFechar,
}: {
  origem: OrigemDaEdicao
  produtoId: string | null
  nomeDoProduto: string
  /** A situação do produto (null: produto novo), para dizer o que salvar faz. */
  situacao: Situacao | null
  aoAdicionar: (versao: { file: File; url: string }) => void
  aoFechar: () => void
}) {
  const [confirmar, confirmacao] = useConfirmacao()
  const [vista] = React.useState(criarVista)
  /** O ref das duas imagens da comparação (liga ao zoom sincronizado e devolve a limpeza). */
  const ligarImagem = React.useCallback((el: HTMLImageElement | null) => vista.ligar(el), [vista])
  const montado = React.useRef(true)
  const proximo = React.useRef(0)

  const [cota, setCota] = React.useState<Cota | null>(null)
  const [simulado, setSimulado] = React.useState(false)
  const [erroDaCota, setErroDaCota] = React.useState<string | null>(null)
  const [foto, setFoto] = React.useState<File | null>(null)
  const [erroDaFoto, setErroDaFoto] = React.useState<string | null>(null)
  const [modo, setModo] = React.useState<Modo>("estudio")
  const [paleta, setPaleta] = React.useState<Paleta>(PALETA_PADRAO)
  const [instrucoes, setInstrucoes] = React.useState("")
  const [instrucoesAbertas, setInstrucoesAbertas] = React.useState(false)
  const [versoes, setVersoes] = React.useState<Versao[]>([])
  const [selecionada, setSelecionada] = React.useState<string | null>(null)
  const [gerando, setGerando] = React.useState<Pedido | null>(null)
  const [falha, setFalha] = React.useState<Falha | null>(null)
  const [visao, setVisao] = React.useState<"lado" | "alternar">("lado")
  const emCelular = useCelular()
  const [mostra, setMostra] = React.useState<"original" | "versao">("versao")
  const [cartaoDaVersao, setCartaoDaVersao] = React.useState<string | null>(null)
  const quadrosRef = React.useRef<HTMLDivElement>(null)
  const campoRef = React.useRef<HTMLTextAreaElement>(null)

  // Os endereços blob: das versões não adicionadas são liberados ao fechar (as
  // adicionadas passam a ser arquivos do formulário). Os descartados, depois do "Desfazer".
  const versoesRef = React.useRef<Versao[]>([])
  React.useEffect(() => {
    versoesRef.current = versoes
  }, [versoes])
  const pendentes = React.useRef(new Map<string, { url: string; timer: ReturnType<typeof setTimeout> }>())

  const aplicarCota = React.useCallback((lida: CotaLida) => {
    if (!montado.current) return
    setErroDaCota(lida.erro)
    if (lida.cota) setCota(lida.cota)
    setSimulado(lida.simulado)
  }, [])
  const carregarCota = React.useCallback(() => lerCotaDoServidor().then(aplicarCota), [aplicarCota])

  React.useEffect(() => {
    montado.current = true
    void lerCotaDoServidor().then(aplicarCota)
    void fotoParaEnviar(origem).then((r) => {
      if (!montado.current) return
      if (r.ok) setFoto(r.file)
      else setErroDaFoto(r.erro)
    })
    const lista = pendentes.current
    return () => {
      montado.current = false
      for (const v of versoesRef.current) if (!v.adicionada) URL.revokeObjectURL(v.url)
      for (const { url, timer } of lista.values()) { clearTimeout(timer); URL.revokeObjectURL(url) }
      lista.clear()
    }
    // A origem não muda enquanto o editor está aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const versao = versoes.find((v) => v.id === selecionada) ?? null
  const textoDasInstrucoes = normalizarInstrucoes(instrucoes)
  const tamanho = tamanhoDasInstrucoes(textoDasInstrucoes)
  const longas = tamanho > LIMITE_INSTRUCOES
  const comPaleta = MODOS[modo].paleta
  const avisos = avisosDasInstrucoes(textoDasInstrucoes, modo, comPaleta ? PALETAS[paleta].nome : null)
  const semCota = !!cota && cota.disponiveis === 0
  const cheia = versoes.length >= MAXIMO_DE_VERSOES
  const indisponivel = !!erroDaCota && !cota
  const podeGerar = !gerando && !!foto && !semCota && !cheia && !longas && !indisponivel && !!cota

  async function pedirParaFechar() {
    if (gerando) {
      const sair = await confirmar({
        titulo: "Fechar durante a geração?",
        descricao: "A geração continua e conta na cota, mas o resultado se perde.",
        confirmar: "Fechar mesmo assim",
        cancelar: "Continuar aqui",
        destrutiva: true,
      })
      if (!sair) return
    } else if (versoes.some((v) => !v.adicionada)) {
      const sair = await confirmar({
        titulo: versoes.filter((v) => !v.adicionada).length > 1 ? "Descartar as versões não adicionadas?" : "Descartar a versão não adicionada?",
        descricao: "Elas não ficam guardadas em lugar nenhum, e a cota usada não volta.",
        confirmar: "Descartar e fechar",
        cancelar: "Continuar aqui",
        destrutiva: true,
      })
      if (!sair) return
    }
    aoFechar()
  }

  async function gerar() {
    if (!podeGerar || !foto) return
    const pedido: Pedido = { n: proximo.current + 1, modo, paleta: comPaleta ? paleta : null, instrucoes: textoDasInstrucoes }
    const anterior = selecionada
    setFalha(null)
    setGerando(pedido)
    setSelecionada(null)
    setMostra("versao")
    if (celular()) quadrosRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })
    const dados = new FormData()
    dados.set("foto", foto)
    dados.set("modo", pedido.modo)
    if (pedido.paleta) dados.set("paleta", pedido.paleta)
    if (pedido.instrucoes) dados.set("instrucoes", pedido.instrucoes)
    dados.set("chave", crypto.randomUUID())
    if (produtoId) dados.set("produto", produtoId)
    let resposta: RespostaDaGeracao | null = null
    let recusaDoServidor: Falha | null = null
    try {
      const r = await fetch(ROTA, { method: "POST", body: dados })
      const j = (await r.json().catch(() => null)) as (RespostaDaGeracao & { error?: string }) | null
      if (r.status === 401) recusaDoServidor = { titulo: "Sessão expirada", mensagem: "A sessão de administração expirou ou não foi verificada. Entre de novo para continuar. Nada foi enviado." }
      else if (!r.ok || !j || !("ok" in j)) recusaDoServidor = { titulo: "Pedido recusado", mensagem: `${j?.error ?? "O servidor recusou o pedido."} Nada foi enviado.` }
      else resposta = j
    } catch {
      resposta = null
    }
    if (!montado.current) return
    setGerando(null)
    // Sem versão nova, o palco volta à que estava escolhida (ou à última).
    if (!resposta?.ok) setSelecionada((atual) => atual ?? anterior ?? versoesRef.current.at(-1)?.id ?? null)
    if (recusaDoServidor) {
      setFalha(recusaDoServidor)
      return
    }
    if (!resposta) {
      setFalha({ titulo: "Sem resposta do servidor", mensagem: "A geração pode ter sido feita e cobrada, mas o resultado não chegou. Confira a cota antes de tentar de novo." })
      void carregarCota()
      return
    }
    if (resposta.cota) setCota(resposta.cota)
    if (!resposta.ok) {
      setFalha({ titulo: resposta.titulo, mensagem: resposta.mensagem })
      return
    }
    const bytes = bytesDoBase64(resposta.imagem.base64)
    const extensao = resposta.imagem.tipo === "image/png" ? "png" : resposta.imagem.tipo === "image/jpeg" ? "jpg" : "webp"
    const file = new File([bytes as BlobPart], `versao-${pedido.n}.${extensao}`, { type: resposta.imagem.tipo })
    proximo.current = pedido.n
    const nova: Versao = { id: `v${pedido.n}`, ...pedido, file, url: URL.createObjectURL(file), conferida: false, adicionada: false }
    setVersoes((vs) => [...vs, nova])
    setSelecionada(nova.id)
  }

  function descartar(v: Versao) {
    const i = versoes.findIndex((x) => x.id === v.id)
    const restantes = versoes.filter((x) => x.id !== v.id)
    setVersoes(restantes)
    setSelecionada((restantes[i] ?? restantes[i - 1])?.id ?? null)
    const timer = setTimeout(() => {
      URL.revokeObjectURL(v.url)
      pendentes.current.delete(v.id)
    }, 8000)
    pendentes.current.set(v.id, { url: v.url, timer })
    toast(`Versão ${v.n} descartada.`, {
      duration: 7000,
      action: {
        label: "Desfazer",
        onClick: () => {
          const p = pendentes.current.get(v.id)
          if (!montado.current || !p) return
          clearTimeout(p.timer)
          pendentes.current.delete(v.id)
          setVersoes((vs) => {
            const c = [...vs]
            c.splice(Math.min(i, c.length), 0, v)
            return c
          })
          setSelecionada(v.id)
        },
      },
    })
  }

  function adicionar(v: Versao) {
    aoAdicionar({ file: v.file, url: v.url })
    setVersoes((vs) => vs.map((x) => (x.id === v.id ? { ...x, adicionada: true } : x)))
    toast.success(`Imagem adicionada ao formulário, ao lado da original. ${mensagemDoSalvamento(situacao)}`)
  }

  function marcarConferida(v: Versao, conferida: boolean) {
    setVersoes((vs) => vs.map((x) => (x.id === v.id ? { ...x, conferida } : x)))
  }

  // No celular, só Alternar (o seletor nem aparece): uma imagem por vez, na tela inteira.
  const ladoALado = visao === "lado" && !emCelular
  const mostraOriginal = mostra === "original" || (!versao && !gerando)
  const geracaoNoPalco = !!gerando && (!versao || selecionada === null)

  return (
    <DialogPrimitive.Root
      open
      disablePointerDismissal
      onOpenChange={(aberto) => {
        if (!aberto) void pedirParaFechar()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 supports-backdrop-filter:backdrop-blur-sm" />
        <DialogPrimitive.Popup
          data-testid="editor-ia"
          className="fixed inset-0 z-50 flex h-dvh w-full flex-col overflow-hidden bg-card text-sm text-foreground shadow-xl outline-none md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(900px,calc(100dvh-2rem))] md:w-[min(1280px,calc(100%-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl"
        >
          {/* Cabeçalho: o título, o produto e a cota do mês. No celular, a cota desce para
              uma segunda linha: ao lado do título ela não cabia e passava por baixo do Fechar. */}
          <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border py-3 pr-3 pl-4 md:flex-nowrap md:pl-5">
            <span className="grid size-9 flex-none place-items-center rounded-[10px] bg-primary/12 text-primary-hover">
              <Sparkles className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 md:flex-initial">
              <DialogPrimitive.Title className="font-heading text-[17px] leading-tight font-semibold">Editar foto com IA</DialogPrimitive.Title>
              <DialogPrimitive.Description className="truncate text-[13px] text-muted-foreground">
                {nomeDoProduto || "Produto novo"}
                {simulado && <span className="ml-2 rounded-full bg-warning/15 px-2 py-px text-[11px] font-semibold text-[#8a5a2b]" data-testid="selo-simulado">Simulado: sem IA</span>}
              </DialogPrimitive.Description>
            </div>
            {/* A cota: as gerações usadas no mês (a barra começa vazia e avança) e, se não
                dá para gerar, o porquê. Nunca "restantes": o custo pode encerrar antes das 40. */}
            <div className="order-last flex min-w-0 basis-full items-center gap-2 pl-12 text-[12.5px] text-muted-foreground md:order-none md:ml-auto md:basis-auto md:pl-0" aria-live="polite" data-testid="cota-ia"
              title={cota ? `Limite mensal de ${cota.limite} gerações. O limite de custo pode encerrar a cota antes disso.` : undefined}>
              {cota ? (() => {
                const t = textoDaCota(cota)
                const usado = Math.min(100, Math.round((cota.usadas / cota.limite) * 100))
                return (
                  <>
                    <span className="h-1.5 w-14 flex-none overflow-hidden rounded-full bg-muted" role="meter" aria-label="Gerações utilizadas no mês" aria-valuemin={0} aria-valuemax={cota.limite} aria-valuenow={Math.min(cota.usadas, cota.limite)}>
                      <span data-testid="barra-cota" className={cn("block h-full rounded-full", t.motivo ? "bg-warning" : usado >= 80 ? "bg-warning" : "bg-primary")} style={{ width: `${usado}%` }} />
                    </span>
                    <span className="hidden whitespace-nowrap md:inline">{t.usadas}{t.motivo && <strong className="font-semibold text-[#8a5a2b]"> — {t.motivo}</strong>}</span>
                    <span className="whitespace-nowrap md:hidden">{cota.usadas}/{cota.limite} usadas</span>
                    {t.motivo && <span className="rounded-full bg-warning/15 px-1.5 py-px text-[11px] font-semibold whitespace-nowrap text-[#8a5a2b] md:hidden">indisponível</span>}
                  </>
                )
              })() : erroDaCota ? <span className="text-destructive">Edição com IA indisponível</span> : <span>Lendo a cota…</span>}
            </div>
            <button type="button" onClick={() => void pedirParaFechar()} aria-label="Fechar o editor" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
              <X className="size-5" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[minmax(0,1fr)_330px] md:overflow-hidden xl:grid-cols-[minmax(0,1fr)_384px]" style={{ scrollPaddingBottom: 120 }}>
            {/* O palco: a original e a versão escolhida. */}
            <section className="flex min-h-0 min-w-0 flex-col gap-3 p-3 md:p-4" aria-label="Comparação">
              <div className="flex flex-wrap items-center gap-2">
                <div className="hidden rounded-[10px] bg-muted p-[3px] md:inline-flex" role="group" aria-label="Como comparar">
                  {(["lado", "alternar"] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={visao === v} onClick={() => setVisao(v)}
                      className={cn("rounded-lg px-3 py-1 text-[13px] text-muted-foreground", visao === v && "bg-card font-semibold text-foreground shadow-sm")}>
                      {v === "lado" ? "Lado a lado" : "Alternar"}
                    </button>
                  ))}
                </div>
                {!ladoALado && (
                  <div className="inline-flex rounded-[10px] bg-muted p-[3px]" role="group" aria-label="O que mostrar">
                    {(["original", "versao"] as const).map((v) => (
                      <button key={v} type="button" aria-pressed={v === "original" ? mostraOriginal : !mostraOriginal} disabled={v === "versao" && !versao && !gerando}
                        onClick={() => setMostra(v)}
                        className={cn("rounded-lg px-3 py-1 text-[13px] text-muted-foreground disabled:opacity-40", (v === "original" ? mostraOriginal : !mostraOriginal) && "bg-card font-semibold text-foreground shadow-sm")}>
                        {v === "original" ? "Original" : "Versão"}
                      </button>
                    ))}
                  </div>
                )}
                <div className="ml-auto flex gap-1.5">
                  {[["Ajustar", () => vista.ajustar()], ["100%", () => vista.pixelReal()], ["200%", () => vista.dobro()]].map(([rotulo, acao]) => (
                    <button key={rotulo as string} type="button" onClick={acao as () => void} className="rounded-lg border border-border bg-card px-2.5 py-1 text-[13px] hover:bg-muted">
                      {rotulo as string}
                    </button>
                  ))}
                </div>
              </div>

              <div ref={quadrosRef} className={cn("grid h-[56vh] flex-none gap-3 md:h-auto md:min-h-0 md:flex-1", ladoALado ? "md:grid-cols-2" : "grid-cols-1")}>
                <figure className={cn("m-0 flex min-h-0 min-w-0 flex-col gap-1.5", !ladoALado && !mostraOriginal && "hidden")}>
                  <figcaption className="flex min-h-5 items-baseline gap-2 text-[13px] md:h-5">
                    <span className="font-semibold whitespace-nowrap">Original</span>
                    <span className="text-muted-foreground">a fonte de todas as versões</span>
                  </figcaption>
                  <div className="relative min-h-[220px] flex-1 cursor-grab touch-none overflow-hidden rounded-xl bg-[#f3f2f0]">
                    {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) ou do Storage, dentro do painel */}
                    <img ref={ligarImagem} src={origem.src} alt="Foto original" draggable={false} className="absolute top-0 left-0 max-w-none origin-top-left select-none" />
                  </div>
                </figure>

                <figure className={cn("m-0 flex min-h-0 min-w-0 flex-col gap-1.5", !ladoALado && mostraOriginal && "hidden")}>
                  <figcaption className="flex min-h-5 flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px] md:h-5 md:flex-nowrap">
                    {geracaoNoPalco && gerando ? (
                      <>
                        <span className="font-semibold whitespace-nowrap">Versão {gerando.n}</span>
                        <span className="min-w-0 text-muted-foreground md:truncate">{nomeDoEstilo(gerando.modo, gerando.paleta)}{gerando.instrucoes ? " · com instruções" : ""}</span>
                      </>
                    ) : versao ? (
                      <>
                        <span className="font-semibold whitespace-nowrap">Versão {versao.n}</span>
                        <span className="min-w-0 text-muted-foreground md:truncate" title={nomeDoEstilo(versao.modo, versao.paleta)}>{nomeDoEstilo(versao.modo, versao.paleta)}</span>
                        {versao.instrucoes && (
                          <button type="button" aria-expanded={cartaoDaVersao === versao.id} aria-controls="cartao-instrucoes-versao" data-testid="chip-instrucoes"
                            onClick={() => setCartaoDaVersao(cartaoDaVersao === versao.id ? null : versao.id)}
                            className="inline-flex flex-none items-center gap-0.5 self-center rounded-full border border-primary/35 px-2 text-[12px] leading-4 font-semibold whitespace-nowrap text-primary-hover hover:bg-muted">
                            <ChevronDown className={cn("size-3 transition-transform", cartaoDaVersao === versao.id && "rotate-180")} aria-hidden /> com instruções
                          </button>
                        )}
                        {versao.adicionada && (
                          <span className="ml-auto inline-flex flex-none items-center gap-1 text-[12.5px] font-semibold whitespace-nowrap text-success"><CircleCheck className="size-4" aria-hidden /> No formulário</span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">Versão</span>
                        <span className="text-muted-foreground">ainda nenhuma</span>
                      </>
                    )}
                  </figcaption>
                  <div className="relative min-h-[220px] flex-1 cursor-grab touch-none overflow-hidden rounded-xl bg-[#f3f2f0]">
                    {versao && !geracaoNoPalco && (
                      // eslint-disable-next-line @next/next/no-img-element -- versão gerada na sessão (blob:), dentro do painel
                      <img key={versao.id} ref={ligarImagem} src={versao.url} alt={`Versão ${versao.n}: ${nomeDoEstilo(versao.modo, versao.paleta)}`} draggable={false}
                        className="absolute top-0 left-0 max-w-none origin-top-left select-none" data-testid="imagem-versao" />
                    )}
                    {geracaoNoPalco ? (
                      <div className="absolute inset-0 grid animate-pulse place-items-center bg-[#f3f2f0] p-6 text-center" role="status">
                        <div className="flex flex-col items-center gap-2">
                          <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
                          <p className="font-semibold">Gerando a versão…</p>
                          <p className="text-[13px] text-muted-foreground">Cerca de 30 segundos; pode chegar a 2 minutos.</p>
                        </div>
                      </div>
                    ) : !versao ? (
                      <div className="absolute inset-0 grid place-items-center p-6 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <span className="grid size-12 place-items-center rounded-xl bg-primary/12 text-primary-hover"><Sparkles className="size-6" aria-hidden /></span>
                          <p className="font-semibold">Escolha o estilo e gere a primeira versão</p>
                          <p className="text-[13px] text-muted-foreground">Ela aparece aqui, ao lado da original, para comparar.</p>
                        </div>
                      </div>
                    ) : null}
                    {versao && versao.instrucoes && cartaoDaVersao === versao.id && !geracaoNoPalco && (
                      <div id="cartao-instrucoes-versao" data-sem-arrasto data-testid="cartao-instrucoes"
                        className="absolute right-2.5 bottom-2.5 left-2.5 z-10 flex max-h-[60%] cursor-default flex-col gap-1.5 overflow-y-auto rounded-xl border border-border bg-card/95 py-2 pr-2.5 pl-3 text-[13px] shadow-md">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="font-semibold">Instruções desta versão</strong>
                          <button type="button" onClick={() => setCartaoDaVersao(null)} aria-label="Fechar as instruções" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted">
                            <X className="size-4" />
                          </button>
                        </div>
                        <p className="[overflow-wrap:anywhere]" data-testid="texto-instrucoes-versao">“{versao.instrucoes}”</p>
                        <button type="button" disabled={!!gerando} onClick={() => { setInstrucoes(versao.instrucoes ?? ""); setInstrucoesAbertas(true); requestAnimationFrame(() => campoRef.current?.focus()) }}
                          className="self-start rounded-lg border border-border px-2.5 py-1 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50">
                          Usar no campo
                        </button>
                      </div>
                    )}
                  </div>
                </figure>
              </div>

              {/* A tira das versões e as ações da escolhida. */}
              <div className="flex min-h-[78px] flex-col gap-3 border-t border-border pt-2.5 md:flex-row md:items-center md:gap-4">
                <div className="flex min-w-0 items-center gap-2 overflow-x-auto" role="listbox" aria-label="Versões desta sessão" data-testid="tira-versoes">
                  {versoes.map((v) => (
                    <button key={v.id} type="button" role="option" aria-selected={v.id === selecionada} data-versao={v.id}
                      aria-label={`Versão ${v.n}: ${nomeDoEstilo(v.modo, v.paleta)}${v.instrucoes ? ", com instruções" : ""}${v.adicionada ? ", adicionada ao formulário" : ""}`}
                      onClick={() => { setSelecionada(v.id); setMostra("versao") }}
                      className="group flex flex-none flex-col items-center gap-1 rounded-lg">
                      <span className={cn("relative grid size-14 place-items-center overflow-hidden rounded-xl border-2 border-transparent bg-[#f3f2f0] shadow-[0_0_0_1px_var(--color-border)]", v.id === selecionada && "border-card shadow-[0_0_0_2px_var(--color-primary)]")}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- miniatura da versão (blob:) */}
                        <img src={v.url} alt="" className="size-full object-cover" />
                        {v.adicionada && <span className="absolute right-0.5 bottom-0.5 grid size-4 place-items-center rounded-full bg-success text-white"><Check className="size-3" aria-hidden /></span>}
                      </span>
                      <span className={cn("text-[11px] font-semibold text-muted-foreground", v.id === selecionada && "text-primary-hover")}>V{v.n}</span>
                    </button>
                  ))}
                  {gerando && (
                    <div className="flex flex-none flex-col items-center gap-1" aria-hidden>
                      <span className="grid size-14 place-items-center rounded-xl bg-[#f3f2f0] text-primary shadow-[0_0_0_1px_var(--color-border)]"><Loader2 className="size-5 animate-spin" /></span>
                      <span className="text-[11px] font-semibold text-muted-foreground">V{gerando.n}</span>
                    </div>
                  )}
                  {versoes.length === 0 && !gerando && <p className="text-[13px] text-muted-foreground">As versões desta sessão aparecem aqui.</p>}
                </div>
                {versao && (
                  versao.adicionada ? (
                    <p className="flex items-center gap-1.5 text-[13px] font-medium text-success md:ml-auto"><CircleCheck className="size-[18px] flex-none" aria-hidden /> <span data-testid="versao-adicionada">Adicionada ao formulário. {mensagemDoSalvamento(situacao)}</span></p>
                  ) : (
                    <div className="flex flex-col gap-3 md:ml-auto md:flex-row md:flex-wrap md:items-center md:justify-end xl:flex-nowrap">
                      <label className="flex max-w-none cursor-pointer items-start gap-2 text-[12.5px] leading-snug text-[#5a443b] xl:max-w-[330px]">
                        <Checkbox checked={versao.conferida} onCheckedChange={(c) => marcarConferida(versao, c === true)} className="mt-0.5" data-testid="conferi" />
                        <span>{TEXTO_DA_CONFERENCIA}</span>
                      </label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => descartar(versao)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#5a443b] hover:bg-muted md:flex-none">
                          <Trash2 className="size-4" aria-hidden /> Descartar
                        </button>
                        <button type="button" disabled={!versao.conferida} onClick={() => adicionar(versao)} data-testid="adicionar-versao"
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50 md:flex-none">
                          <Check className="size-4" aria-hidden /> Adicionar ao produto
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </section>

            {/* A lateral: estilo, fundo, instruções e gerar. */}
            <aside className="flex min-h-0 flex-col border-t border-border md:border-t-0 md:border-l" aria-label="Configuração">
              <div className="flex flex-col gap-5 px-4 pt-4 pb-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-5 md:pt-[18px] md:pb-4">
                <div>
                  <div className="mb-2.5 flex items-baseline justify-between gap-2">
                    <h3 id="rotulo-estilo" className="text-sm font-semibold">Estilo</h3>
                    <p className="text-[12px] text-muted-foreground" data-testid="nota-referencias">Exemplos ilustrativos</p>
                  </div>
                  <RadioGroupPrimitive value={modo} onValueChange={(v) => setModo(v as Modo)} disabled={!!gerando} aria-labelledby="rotulo-estilo" className="flex flex-col gap-2">
                    {/* O nome do rádio é só o do estilo (aria-labelledby); a descrição vem à parte e a
                        imagem, ilustrativa, fica fora da leitura (alt vazio). */}
                    {ORDEM_DOS_MODOS.map((m) => (
                      <RadioPrimitive.Root key={m} value={m} data-modo={m} aria-labelledby={`nome-${m}`} aria-describedby={`descricao-${m}`}
                        className="group flex items-start gap-3 rounded-xl border border-border bg-card p-2.5 pr-3 text-left outline-none hover:border-primary/55 focus-visible:ring-2 focus-visible:ring-primary/40 data-disabled:opacity-60 data-disabled:hover:border-border data-checked:border-primary data-checked:bg-[#fdf6f4] data-checked:shadow-[0_0_0_1px_var(--color-primary)]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- referência estática de 168 px, já no tamanho final */}
                        <img src={REFERENCIA_DO_ESTILO[m]} alt="" width={56} height={56} draggable={false} data-testid="referencia-estilo"
                          className="size-14 flex-none rounded-lg bg-muted object-cover shadow-[0_0_0_1px_var(--color-border)] select-none" />
                        <span className="min-w-0 flex-1 pt-0.5">
                          <span id={`nome-${m}`} className="block text-[13.5px] leading-tight font-semibold">{MODOS[m].nome}</span>
                          <span id={`descricao-${m}`} className="mt-1 block text-[12.5px] leading-snug text-muted-foreground">{MODOS[m].descricao}</span>
                        </span>
                        <span className="mt-0.5 grid size-[18px] flex-none place-items-center rounded-full border border-input group-data-checked:border-primary group-data-checked:bg-primary" aria-hidden>
                          <Check className="hidden size-3 text-white group-data-checked:block" strokeWidth={3} />
                        </span>
                      </RadioPrimitive.Root>
                    ))}
                  </RadioGroupPrimitive>
                </div>

                {comPaleta && (
                  <div data-testid="bloco-fundo">
                    <h3 id="rotulo-fundo" className="mb-2.5 text-sm font-semibold">Fundo</h3>
                    <RadioGroupPrimitive value={paleta} onValueChange={(v) => setPaleta(v as Paleta)} disabled={!!gerando} aria-labelledby="rotulo-fundo" className="grid grid-cols-4 gap-1">
                      {ORDEM_DAS_PALETAS.map((p) => (
                        <RadioPrimitive.Root key={p} value={p} data-paleta={p}
                          className="group flex flex-col items-center gap-1.5 rounded-xl px-0.5 pt-2 pb-1.5 outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-primary/40 data-disabled:opacity-60 data-disabled:hover:bg-transparent data-checked:bg-[#fdf6f4]">
                          <span className="grid size-10 place-items-center rounded-full border border-black/15 group-data-checked:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--color-primary)]" style={{ background: PALETAS[p].cor }}>
                            <Check className="size-4 opacity-0 group-data-checked:opacity-80" strokeWidth={3} aria-hidden />
                          </span>
                          <span className="text-center text-[12px] leading-tight text-[#5a443b] group-data-checked:font-semibold group-data-checked:text-foreground">{PALETAS[p].nome}</span>
                        </RadioPrimitive.Root>
                      ))}
                    </RadioGroupPrimitive>
                  </div>
                )}

                {/* Instruções adicionais (§5.8): recolhidas por padrão; o selo diz quando há texto em uso. */}
                <div data-testid="bloco-instrucoes">
                  <button type="button" aria-expanded={instrucoesAbertas} aria-controls="corpo-instrucoes" data-testid="abrir-instrucoes"
                    onClick={() => { const abrir = !instrucoesAbertas; setInstrucoesAbertas(abrir); if (abrir) requestAnimationFrame(() => campoRef.current?.focus()) }}
                    className="flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-left font-semibold hover:bg-muted">
                    <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", !instrucoesAbertas && "-rotate-90")} aria-hidden />
                    <span className="flex-1">Instruções adicionais</span>
                    <span data-testid="selo-instrucoes" className={cn("rounded-full px-2 py-px text-[11.5px] font-semibold",
                      !textoDasInstrucoes ? "bg-muted text-muted-foreground" : avisos.length ? "bg-warning/15 text-[#8a5a2b]" : "bg-success/15 text-[#4d6b5e]")}>
                      {!textoDasInstrucoes ? "opcional" : avisos.length ? "revisar" : "em uso"}
                    </span>
                  </button>
                  {instrucoesAbertas && (
                    <div id="corpo-instrucoes" className="mt-2.5 flex flex-col gap-2">
                      <textarea ref={campoRef} rows={3} value={instrucoes} disabled={!!gerando} onChange={(e) => setInstrucoes(e.target.value)}
                        aria-label="Instruções adicionais" aria-describedby="ajuda-instrucoes contador-instrucoes nota-instrucoes" aria-invalid={longas || undefined}
                        placeholder={AJUDA_DAS_INSTRUCOES[modo].exemplo} data-testid="campo-instrucoes"
                        className={cn("min-h-[76px] w-full resize-y rounded-[10px] border bg-card px-2.5 py-2 text-[13.5px] leading-snug placeholder:text-[#b39a92] focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none disabled:bg-muted disabled:text-muted-foreground", longas ? "border-destructive" : "border-input")} />
                      <div className="-mt-0.5 flex items-center justify-between">
                        <span id="contador-instrucoes" data-testid="contador-instrucoes" className={cn("text-[12px] tabular-nums", longas ? "font-semibold text-destructive" : "text-muted-foreground")}>
                          {tamanho}/{LIMITE_INSTRUCOES}
                        </span>
                        <button type="button" disabled={!!gerando || !instrucoes} onClick={() => { setInstrucoes(""); campoRef.current?.focus() }}
                          className="rounded-md px-2 py-0.5 text-[12.5px] font-medium text-[#5a443b] hover:bg-muted disabled:opacity-40">
                          Limpar
                        </button>
                      </div>
                      {avisos.length > 0 && (
                        <div className="flex flex-col gap-1.5" data-testid="avisos-instrucoes">
                          {avisos.map((a) => (
                            <div key={a.id} data-aviso={a.id} className="flex items-start gap-2 rounded-[10px] border border-warning/30 bg-warning/8 px-2.5 py-2 text-[12.5px] leading-snug text-[#6e4a24]">
                              <AlertTriangle className="mt-px size-4 flex-none text-warning" aria-hidden />
                              <div>
                                <p>{a.texto}</p>
                                {a.trocarPara && (
                                  <button type="button" disabled={!!gerando} onClick={() => setModo(a.trocarPara as Modo)}
                                    className="mt-1.5 rounded-lg border border-warning/45 bg-card px-2.5 py-0.5 text-[12.5px] font-medium hover:bg-muted">
                                    Usar {MODOS[a.trocarPara].nome}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <p id="ajuda-instrucoes" className="text-[12.5px] leading-snug text-muted-foreground">{AJUDA_DAS_INSTRUCOES[modo].ajuda}</p>
                      <p id="nota-instrucoes" className="text-[12.5px] leading-snug text-muted-foreground" data-testid="nota-privacidade">{NOTA_DE_PRIVACIDADE}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Gerar: o que custa, de onde parte e quanto demora. Fica à vista (rodapé fixo). */}
              <div className="sticky bottom-0 z-10 flex-none border-t border-border bg-card px-4 pt-4 pb-3 md:static md:mx-5 md:px-0 md:pb-[18px]">
                {(falha || erroDaFoto || (indisponivel && erroDaCota)) && (
                  <div role="alert" data-testid="falha-ia" className="mb-3 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/6 px-3 py-2.5 text-[13px] text-[#7d2f2f]">
                    <AlertTriangle className="mt-px size-[18px] flex-none" aria-hidden />
                    <div>
                      <strong className="font-semibold">{falha?.titulo ?? (erroDaFoto ? "Não deu para preparar a foto" : "Edição com IA indisponível")}</strong>
                      <p className="mt-0.5 text-[#8a4a4a]">{falha?.mensagem ?? erroDaFoto ?? erroDaCota}</p>
                    </div>
                  </div>
                )}
                <button type="button" onClick={() => void gerar()} disabled={!podeGerar} data-testid="gerar-versao"
                  className="flex h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
                  {gerando ? <><Loader2 className="size-[18px] animate-spin" aria-hidden /> Gerando…</> : <><Sparkles className="size-[18px]" aria-hidden /> {falha ? "Tentar de novo" : versoes.length ? "Gerar outra versão" : "Gerar versão"}</>}
                </button>
                <p className="mt-2 text-center text-[12.5px] text-muted-foreground" data-testid="nota-gerar">
                  {semCota && cota ? notaDaCotaEsgotada(cota)
                    : cheia ? `Limite de ${MAXIMO_DE_VERSOES} versões por sessão: descarte uma para gerar outra.`
                    : longas ? <><strong className="font-semibold text-foreground">As instruções passam de {LIMITE_INSTRUCOES} caracteres.</strong> Encurte o texto para gerar.</>
                    : !foto && !erroDaFoto ? "Preparando a foto…"
                    : <><strong className="font-semibold text-[#5a443b]">Usa 1 da cota.</strong>{textoDasInstrucoes ? " Com as instruções adicionais." : ""} Sempre a partir da original · cerca de 30 s.</>}
                </p>
              </div>
            </aside>
          </div>
          {confirmacao}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
