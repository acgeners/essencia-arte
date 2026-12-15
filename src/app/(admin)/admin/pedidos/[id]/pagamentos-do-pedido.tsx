"use client"

import { useMemo, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { Wallet } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  MEIOS_RECEBIMENTO,
  MEIOS_SAIDA,
  ROTULO_MEIO,
  ROTULO_MOTIVO_SAIDA,
  ROTULO_SITUACAO,
  ROTULO_MEIO_CONSENTIMENTO,
  anulados,
  lerLancamento,
  disponivelParaAplicar,
  type CamposLancamento,
  type Meio,
  type MotivoSaida,
  type Confirmacao,
  type Movimento,
  type PixDevolvivel,
  type SituacaoFinanceira,
} from "@/lib/pagamentos/livro"
import {
  apagarRascunho,
  assinarRascunhos,
  guardarRascunho,
  lerRascunho,
  novaChave,
  rascunhosIncertos,
  type TipoRascunho,
} from "@/lib/pagamentos/rascunho"
import { anularMovimento, registrarRecebimento, registrarSaida, type ResultadoLancamento } from "../../pagamentos/actions"
import { AplicacaoDeValor } from "./aplicacao-de-valor"
import { useAtualizacaoDoPedido } from "./atualizacao"
import Link from "next/link"

type Formulario = "recebimento" | "saida"
type Campos = CamposLancamento & { motivo: string; devolve: string }
const VAZIO: Campos = { valor: "", data: "", meio: "", idTransacao: "", observacao: "", motivo: "", devolve: "" }

const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "")
const reais = (v: number | null) => formatBRL(Number(v ?? 0))

/**
 * Pagamentos do pedido (item 39c-2a): o livro financeiro e a situação calculada
 * pelo banco. Lançar e anular: só a administração; nada vem preenchido; a chave
 * do envio fica guardada até o resultado ser certo (resposta perdida e página
 * recarregada não duplicam o lançamento).
 */
export function PagamentosDoPedido({
  pedido,
  situacao,
  movimentos,
  codigos = {},
  devolviveis = [],
  confirmacoes = [],
  hoje,
}: {
  pedido: { id: string; codigo: string; txid: string | null; cliente?: string; telefone?: string | null }
  situacao: SituacaoFinanceira | null
  movimentos: Movimento[]
  /** Códigos dos pedidos ligados por aplicação (39c-2b). */
  codigos?: Record<string, string>
  /** PIX que ainda podem ser devolvidos (os deste pedido e os da origem de uma aplicação), lidos do banco. */
  devolviveis?: PixDevolvivel[]
  /** Confirmações de pagamento e de entrega registradas (39c-2b). */
  confirmacoes?: Confirmacao[]
  hoje: string
}) {
  // HIG-19: o livro só cresce; o número de lançamentos é a versão que esta tela mostra.
  const versaoLivro = movimentos.length
  const { atualizando, atualizar } = useAtualizacaoDoPedido()
  const [aberto, setAberto] = useState<Formulario | null>(null)
  const [campos, setCampos] = useState<Campos>(VAZIO)
  const [chave, setChave] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [errosCampos, setErrosCampos] = useState<Partial<Record<keyof Campos, string>>>({})
  const [confirmar, setConfirmar] = useState<{ motivo: string; mensagem: string } | null>(null)
  // Confirmações já dadas neste envio (um lançamento pode precisar de mais de uma).
  const [confirmados, setConfirmados] = useState<string[]>([])
  const [anulando, setAnulando] = useState<{ id: string; motivo: string; chave: string; confirmar: string | null } | null>(null)

  const fora = useMemo(() => anulados(movimentos), [movimentos])
  const anulacaoDe = useMemo(
    () => new Map(movimentos.filter((m) => m.tipo === "anulacao").map((m) => [m.anula_id as string, m])),
    [movimentos]
  )
  const lancamentos = movimentos.filter((m) => m.tipo !== "anulacao")
  const [aplicando, setAplicando] = useState(false)
  const disponivel = situacao ? disponivelParaAplicar(situacao) : 0

  // Envio sem resposta (agora ou numa visita anterior): o rascunho guardado no
  // navegador diz. Lido como fonte externa: no servidor, nenhum.
  const tipos: TipoRascunho[] = ["recebimento", "saida", ...lancamentos.map((m) => `anulacao:${m.id}` as TipoRascunho)]
  const incertos = useSyncExternalStore(
    assinarRascunhos,
    () => rascunhosIncertos(pedido.id, tipos).map((r) => r.tipo).join("|"),
    () => ""
  )

  function abrir(f: Formulario) {
    const r = lerRascunho(pedido.id, f)
    setAberto(f)
    setChave(r?.chave ?? novaChave())
    setCampos({ ...VAZIO, ...(r?.campos ?? {}) })
    setErro(null)
    setErrosCampos({})
    setConfirmar(null)
    setConfirmados([])
  }

  function mudar(campo: keyof Campos, valor: string) {
    if (!aberto) return
    const novos = { ...campos, [campo]: valor }
    setCampos(novos)
    setConfirmar(null)
    setConfirmados([])
    const atual = lerRascunho(pedido.id, aberto)
    guardarRascunho({ chave, pedido: pedido.id, tipo: aberto, campos: novos, estado: atual?.estado ?? "editando" })
  }

  function fechar() {
    if (aberto && lerRascunho(pedido.id, aberto)?.estado !== "incerto") apagarRascunho(pedido.id, aberto)
    setAberto(null)
    setCampos(VAZIO)
    setConfirmar(null)
    setErro(null)
  }

  async function tratar(resultado: ResultadoLancamento | null, tipo: TipoRascunho, camposGuardados: Record<string, string>, chaveUsada: string) {
    if (resultado?.success) {
      apagarRascunho(pedido.id, tipo)
      toast.success(resultado.repetido ? "Este envio já estava registrado: nada foi duplicado." : "Lançamento registrado.")
      atualizar()
      return true
    }
    if (resultado && !resultado.success && resultado.desatualizado) {
      // HIG-19: o livro mudou depois que a tela foi aberta; nada foi gravado. A tela
      // se atualiza, e quem envia mostra a mensagem (o envio pode ser refeito).
      atualizar()
      return false
    }
    if (!resultado || resultado.uncertain) {
      guardarRascunho({ chave: chaveUsada, pedido: pedido.id, tipo, campos: camposGuardados, estado: "incerto" })
      toast.error(resultado?.error ?? "Não foi possível confirmar o lançamento (falha de conexão). Confira a lista; reenviar usa o mesmo envio.", { duration: 10000 })
      atualizar()
      return false
    }
    return false
  }

  async function enviar(novaConfirmacao: string | null) {
    if (!aberto) return
    const conf = novaConfirmacao && !confirmados.includes(novaConfirmacao) ? [...confirmados, novaConfirmacao] : confirmados
    setConfirmados(conf)
    const lido = lerLancamento(campos, { meios: aberto === "recebimento" ? MEIOS_RECEBIMENTO : MEIOS_SAIDA, hoje, pedido: { codigo: pedido.codigo, txid: pedido.txid } })
    const errosExtra: Partial<Record<keyof Campos, string>> = {}
    if (aberto === "saida" && campos.motivo !== "reembolso" && campos.motivo !== "estorno_banco") errosExtra.motivo = "Escolha o motivo."
    if (aberto === "saida" && campos.meio === "devolucao_pix" && !campos.devolve) errosExtra.devolve = "Escolha o PIX que está sendo devolvido."
    if (!lido.ok || Object.keys(errosExtra).length > 0) {
      setErrosCampos({ ...(lido.ok ? {} : lido.erros), ...errosExtra })
      return
    }
    setErrosCampos({})
    setErro(null)
    setEnviando(true)
    const tipo = aberto
    const base = { pedido: pedido.id, valorCentavos: lido.valorCentavos, data: lido.data, meio: lido.meio, idTransacao: lido.idTransacao, observacao: lido.observacao, chave, versaoLivro }
    let r: ResultadoLancamento | null = null
    try {
      r =
        tipo === "recebimento"
          ? await registrarRecebimento({ ...base, confirmoRepetido: conf.includes("lancamento_igual") })
          : await registrarSaida({
              ...base,
              motivo: campos.motivo as MotivoSaida,
              devolve: lido.meio === "devolucao_pix" ? campos.devolve : null,
              confirmoRepetido: conf.includes("lancamento_igual"),
              confirmoInconsistencia: conf.includes("saida_maior_que_liquido"),
            })
    } catch {
      r = null
    } finally {
      setEnviando(false)
    }
    if (await tratar(r, tipo, campos, chave)) {
      setAberto(null)
      setCampos(VAZIO)
      setConfirmar(null)
      setConfirmados([])
      return
    }
    if (r && !r.success && !r.uncertain) {
      if (r.confirmavel && r.motivo) setConfirmar({ motivo: r.motivo, mensagem: r.error })
      else setErro(r.error)
    }
  }

  function abrirAnulacao(m: Movimento) {
    const tipo = `anulacao:${m.id}` as TipoRascunho
    const r = lerRascunho(pedido.id, tipo)
    setAnulando({ id: m.id, motivo: r?.campos.motivo ?? "", chave: r?.chave ?? novaChave(), confirmar: null })
  }

  async function anular(confirmado: boolean) {
    if (!anulando) return
    const tipo = `anulacao:${anulando.id}` as TipoRascunho
    if (anulando.motivo.trim().length < 5) {
      setAnulando({ ...anulando, confirmar: null })
      toast.error("Informe o motivo da anulação (pelo menos 5 caracteres).")
      return
    }
    guardarRascunho({ chave: anulando.chave, pedido: pedido.id, tipo, campos: { motivo: anulando.motivo }, estado: lerRascunho(pedido.id, tipo)?.estado ?? "editando" })
    setEnviando(true)
    let r: ResultadoLancamento | null = null
    try {
      r = await anularMovimento({ pedido: pedido.id, movimento: anulando.id, motivo: anulando.motivo, chave: anulando.chave, versaoLivro, confirmoInconsistencia: confirmado })
    } catch {
      r = null
    } finally {
      setEnviando(false)
    }
    if (await tratar(r, tipo, { motivo: anulando.motivo }, anulando.chave)) {
      setAnulando(null)
      return
    }
    if (r && !r.success && !r.uncertain) {
      if (r.confirmavel) setAnulando({ ...anulando, confirmar: r.error })
      else toast.error(r.error, { duration: 8000 })
    }
  }

  const rotulo = situacao ? ROTULO_SITUACAO[situacao.situacao] : null
  const entrada = "rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5 text-sm"

  return (
    <section
      data-testid="pagamentos-do-pedido"
      data-situacao={situacao?.situacao ?? ""}
      className="rounded-[var(--radius-xl)] border border-border bg-card shadow-soft"
    >
      <div className="flex items-center gap-2 border-b border-border p-5">
        <Wallet className="h-5 w-5 text-primary" />
        <h2 className="font-display text-lg font-semibold text-foreground">Pagamentos</h2>
      </div>
      <div className="space-y-4 p-5 text-sm">
        {situacao && rotulo && (
          <div className="space-y-1">
            <p className={cn("font-medium", rotulo.pendencia ? "text-warning" : "text-foreground")} data-testid="situacao-financeira">
              {rotulo.titulo}
              {rotulo.valor && situacao.valor_pendente !== null && (
                <>
                  {": "}
                  <span className="font-semibold">{reais(situacao.valor_pendente)}</span> {rotulo.valor !== "a devolver" && rotulo.valor !== "faltam" ? `(${rotulo.valor})` : ""}
                </>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Recebido {reais(situacao.recebido)} · saídas {reais(situacao.saidas)}
              {Number(situacao.aplicado_entrada) > 0 && <> · aplicado de outro pedido {reais(situacao.aplicado_entrada)}</>}
              {Number(situacao.aplicado_saida) > 0 && <> · aplicado em outro pedido {reais(situacao.aplicado_saida)}</>} · líquido{" "}
              {reais(situacao.liquido)}
            </p>
            {situacao.anterior_ao_livro && (
              <p className="text-xs text-muted-foreground">
                Pedido anterior ao registro financeiro: valores recebidos antes dele podem não estar aqui.
              </p>
            )}
          </div>
        )}

        {confirmacoes.length > 0 && (
          <ul data-testid="confirmacoes" className="space-y-1 rounded-[var(--radius-md)] bg-muted/40 p-2 text-xs">
            {confirmacoes.map((c) => (
              <li key={c.id} data-tipo={c.tipo} data-saldo={c.saldo_declarado ? "sim" : "nao"}>
                <span className="font-medium text-foreground">
                  {c.tipo === "pagamento" ? "Pagamento confirmado" : "Entrega confirmada"} em {dataBr(c.registrado_em.slice(0, 10))}
                </span>{" "}
                <span className="text-muted-foreground">(registrado no livro: {reais(c.liquido)})</span>
                {c.saldo_declarado !== null && (
                  <span className="block text-warning">
                    Entregue com saldo de {reais(c.saldo_declarado)} a receber (exceção, não venda a prazo): {c.declaracao}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {incertos !== "" && (
          <p data-testid="lancamento-incerto" className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-foreground">
            Um lançamento ficou sem confirmação. Confira a lista abaixo: se ele não aparece, abra o formulário e envie de novo. O mesmo
            envio nunca é registrado duas vezes.
          </p>
        )}

        {lancamentos.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum lançamento.</p>
        ) : (
          <ul className="divide-y divide-border">
            {lancamentos.map((m) => {
              const anulado = fora.has(m.id)
              const anulacao = anulacaoDe.get(m.id)
              return (
                <li key={m.id} data-testid="lancamento" data-tipo={m.tipo} data-anulado={anulado ? "sim" : "nao"} className="py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className={cn("min-w-0", anulado && "line-through opacity-60")}>
                      {m.tipo === "aplicacao_entrada" || m.tipo === "aplicacao_saida" ? (
                        <>
                          <p className="text-foreground">
                            {dataBr(m.registrado_em.slice(0, 10))} · {m.tipo === "aplicacao_entrada" ? "Aplicado do pedido " : "Aplicado no pedido "}
                            {m.pedido_relacionado ? (
                              <Link href={`/admin/pedidos/${m.pedido_relacionado}`} className="font-mono text-primary hover:underline">
                                {codigos[m.pedido_relacionado] ?? "outro pedido"}
                              </Link>
                            ) : null}{" "}
                            <span className="text-xs text-muted-foreground">(interno, não é dinheiro novo)</span>
                          </p>
                          {m.consentimento && (
                            <p className="text-xs text-muted-foreground">
                              Consentimento: {ROTULO_MEIO_CONSENTIMENTO[m.consentimento.meio] ?? m.consentimento.meio}, {dataBr(m.consentimento.data)}: {m.consentimento.descricao}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-foreground">
                          {dataBr(m.data_no_banco)} · {m.tipo === "recebimento" ? "Recebimento" : ROTULO_MOTIVO_SAIDA[m.motivo ?? "reembolso"]}
                          {m.meio && ` · ${ROTULO_MEIO[m.meio]}`}
                        </p>
                      )}
                      {m.id_transacao && <p className="truncate font-mono text-[11px] text-muted-foreground">{m.id_transacao}</p>}
                      {m.observacao && <p className="text-xs text-muted-foreground">{m.observacao}</p>}
                    </div>
                    <span
                      className={cn(
                        "shrink-0 font-semibold",
                        m.tipo === "recebimento" || m.tipo === "aplicacao_entrada" ? "text-success" : "text-destructive",
                        anulado && "line-through opacity-60"
                      )}
                    >
                      {m.tipo === "recebimento" || m.tipo === "aplicacao_entrada" ? "+" : "−"} {reais(m.valor)}
                    </span>
                  </div>
                  {anulado && anulacao && (
                    <p className="mt-1 text-xs text-muted-foreground">Anulado: {anulacao.observacao}</p>
                  )}
                  {!anulado && anulando?.id !== m.id && (
                    <button type="button" onClick={() => abrirAnulacao(m)} className="mt-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                      Anular
                    </button>
                  )}
                  {anulando?.id === m.id && (
                    <div data-testid="form-anulacao" className="mt-2 space-y-2 rounded-[var(--radius-md)] border border-border p-3">
                      {m.par_id && (
                        <p className="text-xs text-warning">A anulação de uma aplicação desfaz os dois lados (este pedido e o outro).</p>
                      )}
                      <label className="block text-xs text-foreground">
                        Motivo da anulação (o lançamento continua visível, riscado)
                        <input
                          name="motivoAnulacao"
                          value={anulando.motivo}
                          onChange={(e) => {
                            setAnulando({ ...anulando, motivo: e.target.value, confirmar: null })
                            guardarRascunho({ chave: anulando.chave, pedido: pedido.id, tipo: `anulacao:${m.id}`, campos: { motivo: e.target.value }, estado: lerRascunho(pedido.id, `anulacao:${m.id}`)?.estado ?? "editando" })
                          }}
                          className={cn(entrada, "mt-1 w-full")}
                        />
                      </label>
                      {anulando.confirmar && (
                        <p className="text-xs text-warning">{anulando.confirmar} Confirme só se isso aconteceu de fato.</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={enviando || atualizando}
                          onClick={() => anular(!!anulando.confirmar)}
                          className="rounded-[var(--radius-md)] bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground disabled:opacity-50"
                        >
                          {anulando.confirmar ? "Anular mesmo assim" : "Confirmar anulação"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (lerRascunho(pedido.id, `anulacao:${m.id}`)?.estado !== "incerto") apagarRascunho(pedido.id, `anulacao:${m.id}`)
                            setAnulando(null)
                          }}
                          className="rounded-[var(--radius-md)] border border-border px-3 py-1.5 text-xs"
                        >
                          Voltar
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {aplicando ? (
          <AplicacaoDeValor
            origem={{ id: pedido.id, codigo: pedido.codigo, cliente: pedido.cliente ?? "", telefone: pedido.telefone ?? null }}
            disponivel={disponivel}
            versaoLivro={versaoLivro}
            hoje={hoje}
            onFechar={() => setAplicando(false)}
          />
        ) : !aberto ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => abrir("recebimento")} className="rounded-[var(--radius-md)] border border-border px-3 py-2 text-xs font-medium hover:bg-muted">
              Registrar recebimento
            </button>
            <button type="button" onClick={() => abrir("saida")} className="rounded-[var(--radius-md)] border border-border px-3 py-2 text-xs font-medium hover:bg-muted">
              Registrar reembolso ou estorno
            </button>
            {disponivel > 0 && (
              <button type="button" onClick={() => setAplicando(true)} className="rounded-[var(--radius-md)] border border-border px-3 py-2 text-xs font-medium hover:bg-muted">
                Aplicar em outro pedido
              </button>
            )}
          </div>
        ) : (
          <form
            data-testid="form-lancamento"
            data-tipo={aberto}
            onSubmit={(e) => {
              e.preventDefault()
              enviar(null)
            }}
            className="space-y-3 rounded-[var(--radius-lg)] border border-border p-4"
          >
            <p className="text-sm font-medium text-foreground">
              {aberto === "recebimento" ? "Registrar recebimento" : "Registrar reembolso ou estorno"}
            </p>
            {aberto === "saida" && (
              <fieldset className="space-y-1 text-xs">
                {(["reembolso", "estorno_banco"] as MotivoSaida[]).map((mo) => (
                  <label key={mo} className="flex items-center gap-2">
                    <input type="radio" name="motivo" value={mo} checked={campos.motivo === mo} onChange={() => mudar("motivo", mo)} />
                    {ROTULO_MOTIVO_SAIDA[mo]}
                  </label>
                ))}
                {errosCampos.motivo && <p className="text-destructive">{errosCampos.motivo}</p>}
              </fieldset>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span>Valor (R$)</span>
                <input name="valor" inputMode="decimal" placeholder="0,00" value={campos.valor} onChange={(e) => mudar("valor", e.target.value)} className={cn(entrada, "w-full")} />
                {errosCampos.valor && <span className="block text-destructive">{errosCampos.valor}</span>}
              </label>
              <label className="space-y-1">
                <span>Data no banco</span>
                <input name="data" type="date" max={hoje} value={campos.data} onChange={(e) => mudar("data", e.target.value)} className={cn(entrada, "w-full")} />
                {errosCampos.data && <span className="block text-destructive">{errosCampos.data}</span>}
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span>Meio</span>
              <select name="meio" value={campos.meio} onChange={(e) => mudar("meio", e.target.value)} className={cn(entrada, "w-full")}>
                <option value="">Escolha</option>
                {(aberto === "recebimento" ? MEIOS_RECEBIMENTO : MEIOS_SAIDA).map((m: Meio) => (
                  <option key={m} value={m}>
                    {ROTULO_MEIO[m]}
                  </option>
                ))}
              </select>
              {errosCampos.meio && <span className="block text-destructive">{errosCampos.meio}</span>}
            </label>
            {aberto === "saida" && campos.meio === "devolucao_pix" && (
              <label className="block space-y-1 text-xs">
                <span>PIX original que está sendo devolvido</span>
                <select name="devolve" value={campos.devolve} onChange={(e) => mudar("devolve", e.target.value)} className={cn(entrada, "w-full")}>
                  <option value="">Escolha</option>
                  {devolviveis.map((d) => (
                    <option key={d.id} value={d.id}>
                      {dataBr(d.data)} · {reais(d.valor)}
                      {d.proprio ? "" : ` · do pedido ${d.pedido}`} (pode devolver até {reais(d.resta)})
                    </option>
                  ))}
                </select>
                {devolviveis.length === 0 && <span className="block text-muted-foreground">Nenhum recebimento por PIX a devolver neste pedido.</span>}
                {errosCampos.devolve && <span className="block text-destructive">{errosCampos.devolve}</span>}
              </label>
            )}
            <label className="block space-y-1 text-xs">
              <span>Identificador da transação (opcional)</span>
              <input name="idTransacao" value={campos.idTransacao} onChange={(e) => mudar("idTransacao", e.target.value)} className={cn(entrada, "w-full font-mono")} />
              <span className="block text-muted-foreground">
                O do comprovante (no PIX, 32 caracteres começando por uma letra). Não é o código do pedido ({pedido.txid ?? pedido.codigo}),
                que é o mesmo em todo pagamento.
              </span>
              {errosCampos.idTransacao && <span className="block text-destructive">{errosCampos.idTransacao}</span>}
            </label>
            <label className="block space-y-1 text-xs">
              <span>Observação {campos.meio === "outro" ? "(descreva o meio)" : "(opcional; sem dados pessoais)"}</span>
              <input name="observacao" value={campos.observacao} onChange={(e) => mudar("observacao", e.target.value)} className={cn(entrada, "w-full")} />
              {errosCampos.observacao && <span className="block text-destructive">{errosCampos.observacao}</span>}
            </label>
            {erro && <p className="text-xs text-destructive">{erro}</p>}
            {confirmar && (
              <div data-testid="confirmar-lancamento" className="rounded-[var(--radius-md)] bg-warning/10 p-3 text-xs text-foreground">
                <p>{confirmar.mensagem} Confirme só se isso aconteceu de fato (por exemplo, dois pagamentos iguais no mesmo dia).</p>
                <button type="button" disabled={enviando || atualizando} onClick={() => enviar(confirmar.motivo)} className="mt-2 rounded-[var(--radius-md)] bg-warning px-3 py-1.5 font-semibold text-foreground disabled:opacity-50">
                  Registrar mesmo assim
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={enviando || atualizando} className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                Registrar
              </button>
              <button type="button" onClick={fechar} className="rounded-[var(--radius-md)] border border-border px-4 py-2 text-xs">
                Voltar
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
