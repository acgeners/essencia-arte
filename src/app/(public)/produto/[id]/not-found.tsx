import Link from "next/link"
import { PackageX } from "lucide-react"

/**
 * Produto fora da loja (onda 3, docs/MELHORIAS-PAINEL.md §8): rascunho, arquivado,
 * excluído ou endereço errado, a mesma página, sem dizer qual (a loja não conta
 * se o produto existe fora dela). Dentro do layout da loja: o cabeçalho, a busca
 * e a sacola continuam à mão.
 *
 * Status: a loja tem loading.tsx, então a resposta começa em streaming e sai com
 * 200; o Next põe <meta name="robots" content="noindex"> (a página não entra nos
 * buscadores). Um 404 de verdade exigiria consultar o banco no proxy a cada visita.
 */
export default function ProdutoIndisponivel() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24" data-testid="produto-indisponivel">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
        <PackageX className="h-7 w-7 text-primary" aria-hidden />
      </div>
      <h1 className="mt-5 font-display text-2xl font-semibold text-foreground">Este produto não está disponível</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ele pode ter saído da loja ou o endereço pode estar errado. Veja as outras peças: todas são feitas à mão e personalizadas.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-[var(--radius-lg)] bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          Ver a loja
        </Link>
        <Link
          href="/pedido/novo"
          className="inline-flex items-center justify-center rounded-[var(--radius-lg)] border border-border px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          Montar uma peça
        </Link>
      </div>
    </div>
  )
}
