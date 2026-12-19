"use client"

/**
 * Janelas (modais) do sistema, sobre o Dialog do Base UI: foco preso dentro da
 * janela e devolvido ao fechar, Esc fecha, a página atrás não rola e o leitor de
 * tela recebe o título e a descrição. O visual segue o do painel (cartão com
 * borda, título em negrito, botão "Fechar").
 *
 * Para formulários, use `Janela` (abaixo): fora da janela, o clique não fecha, e
 * Esc pergunta antes de descartar o que foi preenchido.
 */
import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { useConfirmacao } from "@/components/ui/confirmacao"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/50 duration-100 supports-backdrop-filter:backdrop-blur-sm data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onFechar,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  /** Botão "Fechar" controlado (sem ele, o botão fecha pelo próprio Dialog). */
  onFechar?: () => void
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto rounded-xl border border-border bg-card p-6 text-sm text-foreground shadow-xl outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton &&
          (onFechar ? (
            <button type="button" onClick={onFechar} aria-label="Fechar" className={classeDoFechar}>
              <XIcon className="h-5 w-5" />
            </button>
          ) : (
            <DialogPrimitive.Close data-slot="dialog-close" aria-label="Fechar" className={classeDoFechar}>
              <XIcon className="h-5 w-5" />
            </DialogPrimitive.Close>
          ))}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

const classeDoFechar =
  "absolute top-5 right-5 rounded-md p-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("mb-4 flex flex-col gap-1 pr-8", className)} {...props} />
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3", className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn("text-xl font-bold text-foreground", className)} {...props} />
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return <DialogPrimitive.Description data-slot="dialog-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
}

/** Motivos de fechamento que não foram um pedido explícito (botão Fechar ou Cancelar). */
const SEM_QUERER = new Set(["escape-key", "outside-press", "focus-out"])

/**
 * Janela do painel, sempre aberta enquanto montada (quem a usa decide quando
 * montar). Com `alterado`, o clique fora não fecha e Esc pergunta antes de
 * descartar; o botão "Fechar" e o "Cancelar" do formulário fecham direto
 * (pedido explícito, como antes).
 */
function Janela({
  titulo,
  descricao,
  aoFechar,
  alterado = false,
  ocupado = false,
  className,
  children,
  ...props
}: Omit<DialogPrimitive.Popup.Props, "title" | "children"> & {
  titulo: React.ReactNode
  descricao?: React.ReactNode
  aoFechar: () => void
  /** Há algo preenchido que se perderia ao fechar. */
  alterado?: boolean
  /** Gravando: nada fecha a janela até terminar. */
  ocupado?: boolean
  children?: React.ReactNode
}) {
  const [confirmar, confirmacao] = useConfirmacao()
  async function pedirParaFechar(motivo: string) {
    if (ocupado) return
    if (alterado && SEM_QUERER.has(motivo)) {
      const sair = await confirmar({
        titulo: "Fechar sem salvar?",
        descricao: "O que foi preenchido ou mudado nesta janela ainda não foi salvo e será perdido.",
        confirmar: "Fechar sem salvar",
        cancelar: "Continuar editando",
        destrutiva: true,
      })
      if (!sair) return
    }
    aoFechar()
  }
  return (
    <Dialog
      open
      disablePointerDismissal={alterado || ocupado}
      onOpenChange={(aberto, detalhes) => {
        if (!aberto) void pedirParaFechar(detalhes.reason)
      }}
    >
      <DialogContent className={className} onFechar={() => !ocupado && aoFechar()} {...props}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {descricao && <DialogDescription>{descricao}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
      {confirmacao}
    </Dialog>
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  Janela,
}
