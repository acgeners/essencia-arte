import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * O cabeçalho comum das páginas do painel (etapa 5, entrega 4). Antes havia dois padrões
 * de título (a fonte da marca em 30 px e a Inter em negrito, 24 px) e títulos que não
 * batiam com o menu ("Gerenciar Produtos", "Controle de Estoque"). Agora toda página
 * abre com o mesmo título, a descrição opcional e as ações à direita.
 *
 * - `voltar`: um link de volta, à esquerda do título (ex.: a página de um pedido);
 * - `acima`: uma linha pequena acima do título (ex.: o caminho até a página);
 * - `selo`: ao lado do título (ex.: a situação do pedido);
 * - `acoes`: botões e filtros, à direita no computador e abaixo no celular.
 */
export function CabecalhoDaPagina({
  titulo,
  descricao,
  voltar,
  acima,
  selo,
  acoes,
  className,
}: {
  titulo: ReactNode
  descricao?: ReactNode
  voltar?: ReactNode
  acima?: ReactNode
  selo?: ReactNode
  acoes?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between", className)} data-testid="cabecalho-da-pagina">
      <div className="flex min-w-0 items-start gap-3">
        {voltar}
        <div className="min-w-0 flex-1">
          {acima && <div className="mb-1 text-xs text-muted-foreground">{acima}</div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 break-words font-display text-2xl font-semibold text-foreground sm:text-3xl">{titulo}</h1>
            {selo}
          </div>
          {descricao && <div className="mt-1 max-w-3xl text-sm text-muted-foreground">{descricao}</div>}
        </div>
      </div>
      {acoes && <div className="flex min-w-0 flex-wrap items-center gap-2 lg:justify-end">{acoes}</div>}
    </div>
  )
}
