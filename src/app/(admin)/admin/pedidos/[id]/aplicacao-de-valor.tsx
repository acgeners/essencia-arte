"use client"

import { useState } from "react"
import { toast } from "sonner"
import { useAtualizacaoDoPedido } from "./atualizacao"
import { formatBRL } from "@/lib/format"
import { cn } from "@/lib/utils"
import { ROTULO_MEIO_CONSENTIMENTO, lerValor, type MeioConsentimento } from "@/lib/pagamentos/livro"
import { apagarRascunho, guardarRascunho, lerRascunho, novaChave } from "@/lib/pagamentos/rascunho"
import { ORDER_STATUS, type OrderStatus } from "@/lib/constants"
import { aplicarValor, buscarPedidoParaAplicacao, type PedidoParaAplicacao } from "../../pagamentos/actions"

type Campos = { codigo: string; valor: string; meio: string; data: string; descricao: string }
const VAZIO: Campos = { codigo: "", valor: "", meio: "", data: "", descricao: "" }
const soDigitos = (t: string | null) => (t ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")

/**
 * Aplicar um valor disponível deste pedido em outro (item 39c-2b): com o
 * consentimento do cliente registrado (meio, data, descrição) e a confirmação da
 * administradora. Telefone igual não prova que é a mesma pessoa: titulares
 * diferentes pedem uma confirmação a mais. Interno: não é dinheiro novo.
 */
export function AplicacaoDeValor({
  origem,
  disponivel,
  versaoLivro,
  hoje,
  onFechar,
}: {
  origem: { id: string; codigo: string; cliente: string; telefone: string | null }
  disponivel: number
  /** HIG-19: o número de lançamentos do pedido de origem que a tela mostra. */
  versaoLivro: number
  hoje: string
  onFechar: () => void
}) {
  const { atualizando, atualizar } = useAtualizacaoDoPedido()
  const [inicial] = useState(() => lerRascunho(origem.id, "aplicacao"))
  const [chave] = useState(() => inicial?.chave ?? novaChave())
  const [campos, setCampos] = useState<Campos>({ ...VAZIO, ...(inicial?.campos ?? {}) })
  const [destino, setDestino] = useState<PedidoParaAplicacao | null>(null)
  const [concordou, setConcordou] = useState(false)
  const [titulares, setTitulares] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const diferentes =
    !!destino &&
    (destino.cliente.trim().toLowerCase() !== origem.cliente.trim().toLowerCase() || soDigitos(destino.telefone) !== soDigitos(origem.telefone))

  function mudar(campo: keyof Campos, valor: string) {
    const novos = { ...campos, [campo]: valor }
    setCampos(novos)
    setErro(null)
    guardarRascunho({ chave, pedido: origem.id, tipo: "aplicacao", campos: novos, estado: lerRascunho(origem.id, "aplicacao")?.estado ?? "editando" })
  }

  async function buscar() {
    setErro(null)
    setDestino(null)
    const r = await buscarPedidoParaAplicacao(campos.codigo).catch(() => null)
    if (!r) return setErro("Não foi possível buscar o pedido agora.")
    if (!r.ok) return setErro(r.error)
    if (r.pedido.id === origem.id) return setErro("Escolha outro pedido: a aplicação precisa de dois pedidos diferentes.")
    setDestino(r.pedido)
  }

  async function aplicar() {
    if (!destino) return setErro("Busque o pedido de destino.")
    const valorCentavos = lerValor(campos.valor)
    if (valorCentavos === null) return setErro("Informe o valor (por exemplo, 25,00).")
    if (valorCentavos > Math.round(disponivel * 100)) return setErro(`O disponível neste pedido é ${formatBRL(disponivel)}.`)
    if (valorCentavos > Math.round(destino.falta * 100)) return setErro(`No pedido de destino faltam ${formatBRL(destino.falta)}.`)
    if (!campos.meio || !/^\d{4}-\d{2}-\d{2}$/.test(campos.data) || campos.descricao.trim().length < 10 || !concordou) {
      return setErro("Registre como o cliente concordou (meio, data e descrição de pelo menos 10 caracteres) e marque a confirmação.")
    }
    if (diferentes && !titulares) return setErro("Os titulares são diferentes: confirme que o dono do valor autorizou.")
    setEnviando(true)
    let r = null
    try {
      r = await aplicarValor({
        origem: origem.id,
        destino: destino.id,
        valorCentavos,
        consentimento: { meio: campos.meio as MeioConsentimento, data: campos.data, descricao: campos.descricao, clienteConcordou: true },
        chave,
        versaoLivro,
        confirmoTitularesDiferentes: titulares,
      })
    } catch {
      r = null
    } finally {
      setEnviando(false)
    }
    if (r?.success) {
      apagarRascunho(origem.id, "aplicacao")
      toast.success(r.repetido ? "Esta aplicação já estava registrada: nada foi duplicado." : `Valor aplicado no pedido ${destino.codigo}.`)
      onFechar()
      atualizar()
      return
    }
    if (!r || r.uncertain) {
      guardarRascunho({ chave, pedido: origem.id, tipo: "aplicacao", campos, estado: "incerto" })
      toast.error(r?.error ?? "Não foi possível confirmar a aplicação (falha de conexão). Confira os dois pedidos; reenviar usa o mesmo envio.", { duration: 10000 })
      atualizar()
      return
    }
    if (r.desatualizado) {
      // HIG-19: o livro da origem mudou; nada foi gravado. A tela se atualiza.
      atualizar()
      return setErro(r.error)
    }
    if (r.motivo === "titulares_diferentes") setTitulares(false)
    setErro(r.error)
  }

  const entrada = "rounded-[var(--radius-sm)] border border-border bg-background px-2 py-1.5 text-sm"
  return (
    <div data-testid="form-aplicacao" className="space-y-3 rounded-[var(--radius-lg)] border border-border p-4 text-xs">
      <p className="text-sm font-medium text-foreground">Aplicar em outro pedido</p>
      <p className="text-muted-foreground">
        Disponível neste pedido: <span className="font-semibold text-foreground">{formatBRL(disponivel)}</span>. É uma transferência
        interna: não é dinheiro novo e não entra no caixa nem na conciliação.
      </p>
      <div className="flex gap-2">
        <input name="codigoDestino" placeholder="PED-XXXXXXXX" value={campos.codigo} onChange={(e) => mudar("codigo", e.target.value.toUpperCase())} className={cn(entrada, "flex-1 font-mono")} />
        <button type="button" onClick={buscar} className="rounded-[var(--radius-md)] border border-border px-3 py-1.5 font-medium">Buscar</button>
      </div>
      {destino && (
        <div data-testid="destino-aplicacao" className="rounded-[var(--radius-md)] bg-muted/40 p-2">
          <p className="font-medium text-foreground">{destino.codigo} · {ORDER_STATUS[destino.status as OrderStatus] ?? destino.status}</p>
          <p>Cliente: {destino.cliente} · {destino.telefone ?? "sem telefone"}</p>
          <p>Origem: {origem.cliente} · {origem.telefone ?? "sem telefone"}</p>
          <p>Falta no destino: <span className="font-semibold">{formatBRL(destino.falta)}</span></p>
        </div>
      )}
      <label className="block space-y-1">
        <span>Valor (R$)</span>
        <input name="valorAplicacao" inputMode="decimal" placeholder="0,00" value={campos.valor} onChange={(e) => mudar("valor", e.target.value)} className={cn(entrada, "w-full")} />
      </label>
      <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-border p-2">
        <legend className="px-1 font-medium">Consentimento do cliente</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span>Como concordou</span>
            <select name="meioConsentimento" value={campos.meio} onChange={(e) => mudar("meio", e.target.value)} className={cn(entrada, "w-full")}>
              <option value="">Escolha</option>
              {(Object.keys(ROTULO_MEIO_CONSENTIMENTO) as MeioConsentimento[]).map((m) => (
                <option key={m} value={m}>{ROTULO_MEIO_CONSENTIMENTO[m]}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span>Quando</span>
            <input name="dataConsentimento" type="date" max={hoje} value={campos.data} onChange={(e) => mudar("data", e.target.value)} className={cn(entrada, "w-full")} />
          </label>
        </div>
        <label className="block space-y-1">
          <span>Descrição (o que o cliente pediu; sem dados pessoais além do necessário)</span>
          <textarea name="descricaoConsentimento" rows={2} value={campos.descricao} onChange={(e) => mudar("descricao", e.target.value)} className={cn(entrada, "w-full")} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="clienteConcordou" checked={concordou} onChange={(e) => setConcordou(e.target.checked)} />
          <span>O cliente concordou com esta aplicação, como registrado acima.</span>
        </label>
        {diferentes && (
          <label className="flex items-start gap-2 text-warning">
            <input type="checkbox" name="titularesDiferentes" checked={titulares} onChange={(e) => setTitulares(e.target.checked)} />
            <span>Os titulares são diferentes: confirmo que o dono do valor autorizou aplicá-lo neste outro pedido.</span>
          </label>
        )}
      </fieldset>
      {erro && <p className="text-destructive">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={enviando || atualizando} onClick={aplicar} className="flex-1 rounded-[var(--radius-md)] bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50">
          Aplicar
        </button>
        <button type="button" onClick={onFechar} className="flex-1 rounded-[var(--radius-md)] border border-border px-3 py-2">Voltar</button>
      </div>
    </div>
  )
}
