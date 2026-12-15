"use client"

import { useState } from "react"
import { toast } from "sonner"
import { useAtualizacaoDoPedido } from "./atualizacao"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { MEIOS_RECEBIMENTO, ROTULO_MEIO, lerLancamento, lerValor, type CamposLancamento, type Meio } from "@/lib/pagamentos/livro"
import { apagarRascunho, guardarRascunho, lerRascunho, novaChave } from "@/lib/pagamentos/rascunho"
import {
  confirmarEntrega,
  confirmarPagamento,
  registrarRecebimento,
  type RecebimentoInformado,
  type ResultadoConfirmacao,
} from "../../pagamentos/actions"

const VAZIO: CamposLancamento = { valor: "", data: "", meio: "", idTransacao: "", observacao: "" }

/**
 * Confirmar pagamento ou entrega pelo livro financeiro (item 39c-2b). Mostra o
 * que já está registrado e quanto falta; pede o recebimento que de fato
 * aconteceu (nada vem preenchido). Pagamento: só com a entrada coberta. Entrega:
 * com o restante registrado, ou declarando que ficou saldo a receber. O
 * recebimento e o status são gravados juntos, ou nada.
 */
export function ConfirmacaoFinanceira({
  tipo,
  pedido,
  financeiro,
  hoje,
  onConcluido,
  onFechar,
}: {
  tipo: "pagamento" | "entrega"
  pedido: { id: string; codigo: string; txid: string | null; status: string }
  /** versaoLivro (HIG-19): o número de lançamentos do pedido que esta tela mostra. */
  financeiro: { liquido: number; entrada: number; total: number; versaoLivro: number }
  hoje: string
  onConcluido: (status: string) => void
  onFechar: () => void
}) {
  const { atualizando, atualizar } = useAtualizacaoDoPedido()
  const rascunhoTipo = tipo === "pagamento" ? "confirmar_pagamento" : "confirmar_entrega"
  const [inicial] = useState(() => lerRascunho(pedido.id, rascunhoTipo))
  const [chave] = useState(() => inicial?.chave ?? novaChave())
  const [campos, setCampos] = useState<CamposLancamento>({ ...VAZIO, ...(inicial?.campos ?? {}) })
  const [declaroSaldo, setDeclaroSaldo] = useState(inicial?.campos.declaroSaldo === "sim")
  const [declaracao, setDeclaracao] = useState(inicial?.campos.declaracao ?? "")
  const [erros, setErros] = useState<Partial<Record<keyof CamposLancamento, string>>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [confirmarIgual, setConfirmarIgual] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const alvo = tipo === "pagamento" ? financeiro.entrada : financeiro.total
  const faltaCentavos = Math.max(Math.round((alvo - financeiro.liquido) * 100), 0)
  const coberto = faltaCentavos === 0
  const preenchido = campos.valor.trim() !== "" || campos.data !== "" || campos.meio !== ""
  const valorCentavos = lerValor(campos.valor) ?? 0
  const naoCompleta = preenchido && valorCentavos > 0 && valorCentavos < faltaCentavos

  function mudar(campo: keyof CamposLancamento, valor: string) {
    const novos = { ...campos, [campo]: valor }
    setCampos(novos)
    setConfirmarIgual(null)
    guardarRascunho({ chave, pedido: pedido.id, tipo: rascunhoTipo, campos: { ...novos, declaroSaldo: declaroSaldo ? "sim" : "" }, estado: lerRascunho(pedido.id, rascunhoTipo)?.estado ?? "editando" })
  }

  function lerRecebimento(): RecebimentoInformado | null | false {
    if (!preenchido) return null
    const lido = lerLancamento(campos, { meios: MEIOS_RECEBIMENTO, hoje, pedido: { codigo: pedido.codigo, txid: pedido.txid } })
    if (!lido.ok) {
      setErros(lido.erros)
      return false
    }
    setErros({})
    return { valorCentavos: lido.valorCentavos, data: lido.data, meio: lido.meio, idTransacao: lido.idTransacao, observacao: lido.observacao }
  }

  async function tratar(r: ResultadoConfirmacao | null) {
    if (r?.success) {
      apagarRascunho(pedido.id, rascunhoTipo)
      toast.success(r.repetido ? "Esta confirmação já estava registrada: nada foi duplicado." : tipo === "pagamento" ? "Pagamento confirmado." : "Entrega confirmada.")
      onConcluido(r.status)
      atualizar()
      return
    }
    if (!r || r.uncertain) {
      guardarRascunho({ chave, pedido: pedido.id, tipo: rascunhoTipo, campos: { ...campos, declaroSaldo: declaroSaldo ? "sim" : "", declaracao }, estado: "incerto" })
      toast.error(r?.error ?? "Não foi possível confirmar (falha de conexão). Recarregue e confira; reenviar usa o mesmo envio.", { duration: 10000 })
      atualizar()
      return
    }
    if (r.desatualizado) {
      // HIG-19: o livro mudou desde que a tela foi aberta; nada foi gravado. A tela
      // se atualiza com os valores novos, e o envio (mesma chave) pode ser refeito.
      setErro(r.error)
      atualizar()
      return
    }
    if (r.conflict) {
      apagarRascunho(pedido.id, rascunhoTipo)
      toast.error(r.error, { duration: 10000 })
      onFechar()
      atualizar()
      return
    }
    if (r.confirmavel && r.motivo) setConfirmarIgual(r.error)
    else setErro(r.error)
  }

  async function confirmar(confirmoIgual: boolean) {
    const rec = lerRecebimento()
    if (rec === false) return
    if (tipo === "pagamento" && !coberto && !rec) {
      setErro(`Falta ${formatBRL(faltaCentavos / 100)} da entrada. Registre o recebimento que aconteceu.`)
      return
    }
    if (tipo === "pagamento" && rec && rec.valorCentavos < faltaCentavos) {
      setErro("Esse valor não completa a entrada. Registre-o só como recebimento (o pedido continua aguardando o complemento).")
      return
    }
    const comSaldo = tipo === "entrega" && !coberto && (!rec || rec.valorCentavos < faltaCentavos)
    if (comSaldo && !declaroSaldo) {
      setErro("Registre o restante recebido ou declare que ficou saldo a receber.")
      return
    }
    if (comSaldo && declaracao.trim().length < 10) {
      setErro("Justifique a entrega sem quitação (pelo menos 10 caracteres): fica registrada com a confirmação.")
      return
    }
    setErro(null)
    setEnviando(true)
    let r: ResultadoConfirmacao | null = null
    try {
      r =
        tipo === "pagamento"
          ? await confirmarPagamento({ pedido: pedido.id, statusEsperado: pedido.status, recebimento: rec, chave, versaoLivro: financeiro.versaoLivro, confirmoRepetido: confirmoIgual })
          : await confirmarEntrega({
              pedido: pedido.id,
              statusEsperado: pedido.status,
              recebimento: rec,
              chave,
              versaoLivro: financeiro.versaoLivro,
              confirmoSaldo: comSaldo && declaroSaldo,
              declaracao: comSaldo && declaroSaldo ? declaracao : null,
              confirmoRepetido: confirmoIgual,
            })
    } catch {
      r = null
    } finally {
      setEnviando(false)
    }
    await tratar(r)
  }

  async function soRegistrar() {
    const rec = lerRecebimento()
    if (!rec) return
    setEnviando(true)
    let r = null
    try {
      r = await registrarRecebimento({ pedido: pedido.id, ...rec, chave, versaoLivro: financeiro.versaoLivro })
    } catch {
      r = null
    } finally {
      setEnviando(false)
    }
    if (r?.success) {
      apagarRascunho(pedido.id, rascunhoTipo)
      toast.success("Recebimento registrado. O pedido continua aguardando o complemento da entrada.")
      onFechar()
      atualizar()
    } else if (r && !r.success && r.desatualizado) {
      setErro(r.error)
      atualizar()
    } else if (!r || r.uncertain) {
      guardarRascunho({ chave, pedido: pedido.id, tipo: rascunhoTipo, campos, estado: "incerto" })
      toast.error(r?.error ?? "Não foi possível confirmar o registro (falha de conexão).", { duration: 10000 })
      atualizar()
    } else setErro(r.error)
  }

  const entrada = "rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5 text-sm"
  return (
    <div data-testid="confirmacao-financeira" data-tipo={tipo} className="rounded-[var(--radius-lg)] border border-primary/30 bg-primary/5 p-4 text-sm">
      <p className="font-medium text-foreground">{tipo === "pagamento" ? "Confirmar o pagamento da entrada" : "Confirmar a entrega"}</p>
      <p className="mt-1 text-xs text-muted-foreground" data-testid="registrado">
        Registrado no livro: <span className="font-semibold text-foreground">{formatBRL(financeiro.liquido)}</span>{" "}
        {tipo === "pagamento" ? `(entrada ${formatBRL(financeiro.entrada)})` : `de ${formatBRL(financeiro.total)}`}
        {coberto ? " · coberto" : <> · falta <span className="font-semibold text-foreground">{formatBRL(faltaCentavos / 100)}</span></>}
      </p>
      {lerRascunho(pedido.id, rascunhoTipo)?.estado === "incerto" && (
        <p className="mt-2 rounded-[var(--radius-sm)] bg-warning/10 px-2 py-1 text-xs">
          Um envio anterior ficou sem confirmação: confira o pedido. Enviar de novo usa o mesmo envio (nunca duplica).
        </p>
      )}
      {coberto && !preenchido ? (
        <p className="mt-2 text-xs text-foreground">
          {tipo === "pagamento" ? "A entrada já está coberta pelo que foi registrado." : "O pedido está quitado pelo que foi registrado."} Se houve
          outro recebimento, registre-o abaixo.
        </p>
      ) : (
        <p className="mt-2 text-xs text-foreground">
          Registre o recebimento que aconteceu (valor, data no banco e meio). Nada vem preenchido; o que falta não é presumido.
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <label className="space-y-1">
          <span>Valor recebido (R$)</span>
          <input name="valor" inputMode="decimal" placeholder="0,00" value={campos.valor} onChange={(e) => mudar("valor", e.target.value)} className={cn(entrada, "w-full")} />
          {erros.valor && <span className="block text-destructive">{erros.valor}</span>}
        </label>
        <label className="space-y-1">
          <span>Data no banco</span>
          <input name="data" type="date" max={hoje} value={campos.data} onChange={(e) => mudar("data", e.target.value)} className={cn(entrada, "w-full")} />
          {erros.data && <span className="block text-destructive">{erros.data}</span>}
        </label>
      </div>
      <label className="mt-2 block space-y-1 text-xs">
        <span>Meio</span>
        <select name="meio" value={campos.meio} onChange={(e) => mudar("meio", e.target.value)} className={cn(entrada, "w-full")}>
          <option value="">Escolha</option>
          {MEIOS_RECEBIMENTO.map((m: Meio) => (
            <option key={m} value={m}>{ROTULO_MEIO[m]}</option>
          ))}
        </select>
        {erros.meio && <span className="block text-destructive">{erros.meio}</span>}
      </label>
      <label className="mt-2 block space-y-1 text-xs">
        <span>Identificador da transação (opcional; não é o código do pedido)</span>
        <input name="idTransacao" value={campos.idTransacao} onChange={(e) => mudar("idTransacao", e.target.value)} className={cn(entrada, "w-full font-mono")} />
        {erros.idTransacao && <span className="block text-destructive">{erros.idTransacao}</span>}
      </label>
      <label className="mt-2 block space-y-1 text-xs">
        <span>Observação {campos.meio === "outro" ? "(descreva o meio)" : "(opcional)"}</span>
        <input name="observacao" value={campos.observacao} onChange={(e) => mudar("observacao", e.target.value)} className={cn(entrada, "w-full")} />
        {erros.observacao && <span className="block text-destructive">{erros.observacao}</span>}
      </label>
      {tipo === "entrega" && !coberto && (
        <label className="mt-2 flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            name="declaroSaldo"
            checked={declaroSaldo}
            onChange={(e) => {
              setDeclaroSaldo(e.target.checked)
              guardarRascunho({ chave, pedido: pedido.id, tipo: rascunhoTipo, campos: { ...campos, declaroSaldo: e.target.checked ? "sim" : "" }, estado: lerRascunho(pedido.id, rascunhoTipo)?.estado ?? "editando" })
            }}
          />
          <span>O restante não foi pago na entrega: o pedido fica como entregue com saldo a receber (nenhum lançamento é criado).</span>
        </label>
      )}
      {tipo === "entrega" && !coberto && declaroSaldo && (
        <div className="mt-2 space-y-1 text-xs" data-testid="declaracao-saldo">
          <p className="text-warning">
            Exceção: registra uma entrega já realizada sem quitação. Não é venda a prazo; o saldo continua como pendência a receber.
          </p>
          <label className="block space-y-1">
            <span>Justificativa (obrigatória; fica registrada com a confirmação)</span>
            <textarea
              name="declaracao"
              rows={2}
              value={declaracao}
              onChange={(e) => {
                setDeclaracao(e.target.value)
                guardarRascunho({ chave, pedido: pedido.id, tipo: rascunhoTipo, campos: { ...campos, declaroSaldo: "sim", declaracao: e.target.value }, estado: lerRascunho(pedido.id, rascunhoTipo)?.estado ?? "editando" })
              }}
              className={cn(entrada, "w-full")}
            />
          </label>
        </div>
      )}
      {tipo === "pagamento" && naoCompleta && (
        <p className="mt-2 text-xs text-warning" data-testid="nao-completa">
          Esse valor não completa a entrada (faltariam {formatBRL((faltaCentavos - valorCentavos) / 100)}). O pedido não é confirmado; você
          pode registrá-lo como recebimento parcial.
        </p>
      )}
      {erro && <p className="mt-2 text-xs text-destructive">{erro}</p>}
      {confirmarIgual && (
        <div className="mt-2 rounded-[var(--radius-sm)] bg-warning/10 p-2 text-xs">
          <p>{confirmarIgual} Confirme só se foi outro pagamento de fato.</p>
          <button type="button" disabled={enviando || atualizando} onClick={() => confirmar(true)} className="mt-1 rounded-[var(--radius-sm)] bg-warning px-2 py-1 font-semibold disabled:opacity-50">
            Registrar mesmo assim
          </button>
        </div>
      )}
      {atualizando && (
        <p data-testid="atualizando" className="mt-2 text-xs text-muted-foreground">Atualizando os valores do pedido...</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {tipo === "pagamento" && naoCompleta ? (
          <button type="button" disabled={enviando || atualizando} onClick={soRegistrar} className="flex-1 rounded-[var(--radius-md)] border border-border bg-background px-3 py-2 text-xs font-semibold disabled:opacity-50">
            Registrar só o recebimento
          </button>
        ) : (
          <button type="button" disabled={enviando || atualizando} onClick={() => confirmar(false)} className="flex-1 rounded-[var(--radius-md)] bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {preenchido ? "Registrar e confirmar" : tipo === "pagamento" ? "Confirmar pagamento" : "Confirmar entrega"}
          </button>
        )}
        <button type="button" onClick={onFechar} className="flex-1 rounded-[var(--radius-md)] border border-border px-3 py-2 text-xs">
          Voltar
        </button>
      </div>
    </div>
  )
}
