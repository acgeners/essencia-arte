"use client"

/**
 * Confirmação própria do sistema, no lugar do confirm() do navegador (onda 1a,
 * item 6): título com o que vai acontecer, as consequências, um botão que diz a
 * ação ("Excluir produto", nunca "OK") e "Cancelar".
 *
 * Acessibilidade (Base UI AlertDialog): papel "alertdialog", título e descrição
 * ligados, foco preso e devolvido a quem abriu, Esc cancela. O clique fora não
 * fecha (decisão explícita). O foco começa em "Cancelar": Enter sem querer não
 * apaga nada.
 *
 * Uso:
 *   const [confirmar, confirmacao] = useConfirmacao()
 *   if (!(await confirmar({ titulo, confirmar: "Remover campo", destrutiva: true }))) return
 *   ...
 *   return <>{...}{confirmacao}</>
 *
 * Com `executar`, a ação roda com a janela aberta ("Excluindo..."); se ela
 * devolver uma mensagem de erro, a janela continua aberta e mostra a mensagem.
 */
import * as React from "react"
import { AlertDialog } from "@base-ui/react/alert-dialog"
import { AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"

export type PedidoDeConfirmacao = {
  titulo: string
  descricao?: React.ReactNode
  /** Consequências ou a lista do que é afetado (opcional). */
  detalhes?: React.ReactNode
  /** Texto do botão que confirma (a ação, no infinitivo). */
  confirmar: string
  cancelar?: string
  destrutiva?: boolean
  /** Roda a ação com a janela aberta; devolve a mensagem de erro, ou nada se deu certo. */
  executar?: () => Promise<string | null | void>
  /** Texto do botão enquanto `executar` roda. */
  executando?: string
}

const FALHA = "Falha de comunicação: não deu para confirmar. Recarregue a página para ver a situação atual."

export function useConfirmacao(): [(pedido: PedidoDeConfirmacao) => Promise<boolean>, React.ReactNode] {
  const [pedido, setPedido] = React.useState<PedidoDeConfirmacao | null>(null)
  const [aberto, setAberto] = React.useState(false)
  const [ocupado, setOcupado] = React.useState(false)
  const [erro, setErro] = React.useState<string | null>(null)
  const resolver = React.useRef<((v: boolean) => void) | null>(null)
  const cancelarRef = React.useRef<HTMLButtonElement>(null)

  const fechar = React.useCallback((resposta: boolean) => {
    resolver.current?.(resposta)
    resolver.current = null
    setAberto(false)
    setOcupado(false)
  }, [])

  const confirmar = React.useCallback((novo: PedidoDeConfirmacao) => {
    // Um pedido por vez: um anterior ainda aberto conta como cancelado.
    resolver.current?.(false)
    setPedido(novo)
    setErro(null)
    setOcupado(false)
    setAberto(true)
    return new Promise<boolean>((r) => { resolver.current = r })
  }, [])

  // Desmontado com a janela aberta (ex.: saiu da página): conta como cancelado.
  React.useEffect(() => () => resolver.current?.(false), [])

  async function aoConfirmar() {
    if (!pedido) return
    if (!pedido.executar) return fechar(true)
    setOcupado(true)
    setErro(null)
    let mensagem: string | null | void
    try {
      mensagem = await pedido.executar()
    } catch {
      mensagem = FALHA
    }
    if (mensagem) {
      setErro(mensagem)
      setOcupado(false)
      return
    }
    fechar(true)
  }

  const elemento = (
    <AlertDialog.Root
      open={aberto}
      onOpenChange={(abrir) => { if (!abrir && !ocupado) fechar(false) }}
      onOpenChangeComplete={(abrir) => { if (!abrir) { setPedido(null); setErro(null) } }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-[60] bg-black/50 duration-100 supports-backdrop-filter:backdrop-blur-sm data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <AlertDialog.Popup
          initialFocus={cancelarRef}
          data-testid="confirmacao"
          aria-busy={ocupado}
          className="fixed top-1/2 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 text-sm text-foreground shadow-xl outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          {pedido && (
            <>
              <div className="flex items-start gap-3">
                {pedido.destrutiva && (
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive" aria-hidden>
                    <AlertTriangle className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <AlertDialog.Title className="text-lg font-bold text-foreground">{pedido.titulo}</AlertDialog.Title>
                  {pedido.descricao && (
                    <AlertDialog.Description className="text-sm text-muted-foreground">{pedido.descricao}</AlertDialog.Description>
                  )}
                  {pedido.detalhes && <div className="text-sm text-foreground">{pedido.detalhes}</div>}
                  {erro && (
                    <p role="alert" data-testid="erro-confirmacao" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm font-medium text-destructive">
                      {erro}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  ref={cancelarRef}
                  type="button"
                  disabled={ocupado}
                  onClick={() => fechar(false)}
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                >
                  {pedido.cancelar ?? "Cancelar"}
                </button>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={aoConfirmar}
                  className={cn(
                    "rounded-md px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60",
                    pedido.destrutiva
                      ? "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive"
                      : "bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:ring-primary"
                  )}
                >
                  {ocupado ? (pedido.executando ?? "Aguarde...") : pedido.confirmar}
                </button>
              </div>
            </>
          )}
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )

  return [confirmar, elemento]
}
