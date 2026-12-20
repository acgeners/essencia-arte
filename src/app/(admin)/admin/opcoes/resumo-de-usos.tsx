"use client"

/**
 * Resumo de onde uma opção é usada (onda 1b, item 8), na janela "Onde é usada" e na
 * confirmação de desativar: produtos agrupados por categoria e, dentro dela, pelos
 * mesmos usos (menos repetição); o tipo de cada uso; as proteções (condição e
 * material não deixam excluir; condição não deixa desmarcar).
 */
import Link from "next/link"
import { AlertTriangle, ShieldCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { agruparUsos, descreverUso, separarUsos, temEfeitoNaLoja, textoDaContagem, type TipoDeUso, type Uso, type UsoNoProduto } from "@/lib/catalogo/usos"

const ESTILO: Record<TipoDeUso, string> = {
  campo: "bg-primary/10 text-primary",
  material: "bg-warning/15 text-warning",
  condicao: "bg-warning/15 text-warning",
  sem_campo: "bg-muted text-muted-foreground",
  envio: "bg-muted text-muted-foreground",
  embalagem: "bg-muted text-muted-foreground",
}
const PROTECAO: Partial<Record<TipoDeUso, string>> = {
  material: "Protegida: usada como material, não pode ser excluída.",
  condicao: "Protegida: usada numa condição, não pode ser excluída nem desmarcada deste produto.",
}

function Selo({ uso }: { uso: Uso }) {
  const protecao = PROTECAO[uso.tipo]
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", ESTILO[uso.tipo])} title={protecao}>
      {protecao && <ShieldCheck className="h-3 w-3" aria-hidden />}
      {descreverUso(uso)}
      {protecao && <span className="sr-only"> ({protecao})</span>}
    </span>
  )
}

/** "Usada em N produtos (M na loja)" e a contagem por tipo de uso. Onda 4: os padrões de categoria à parte. */
export function ContagemDeUsos({ lista }: { lista: UsoNoProduto[] }) {
  const { produtos } = separarUsos(lista)
  const naLoja = produtos.filter((p) => p.usos.some(temEfeitoNaLoja)).length
  const conta = (t: TipoDeUso) => produtos.filter((p) => p.usos.some((u) => u.tipo === t)).length
  const itens: [string, number][] = [
    ["em campos", conta("campo")],
    ["como material", conta("material")],
    ["em condições", conta("condicao")],
    ["marcada sem campo", conta("sem_campo")],
    ["como forma de envio", conta("envio")],
    ["como embalagem", conta("embalagem")],
  ]
  return (
    <div className="space-y-1.5" data-testid="contagem-de-usos">
      <p className="text-sm text-foreground">
        Usada <strong>{textoDaContagem(lista)}</strong>
        {naLoja !== produtos.length && <> ({naLoja} com efeito na loja)</>}.
      </p>
      <p className="text-xs text-muted-foreground">
        {itens.filter(([, n]) => n > 0).map(([t, n]) => `${n} ${t}`).join(" · ")}
      </p>
    </div>
  )
}

export function ResumoDeUsos({
  lista,
  comLinks = true,
  comAvisosDeDesativar = false,
}: {
  lista: UsoNoProduto[]
  /** Links para a personalização de cada produto (não na confirmação, para não sair no meio da decisão). */
  comLinks?: boolean
  /** Destaca o que muda na loja se a opção for desativada. */
  comAvisosDeDesativar?: boolean
}) {
  const categorias = agruparUsos(lista)
  if (comAvisosDeDesativar) {
    // Na confirmação de desativar, o que muda na loja vem primeiro (a ordenação é estável:
    // entre os demais, fica a ordem alfabética).
    const comAviso = (g: { produtos: UsoNoProduto[] }) => g.produtos.some((p) => p.aoDesativar.length > 0)
    for (const c of categorias) c.grupos.sort((a, b) => Number(comAviso(b)) - Number(comAviso(a)))
    categorias.sort((a, b) => Number(b.grupos.some(comAviso)) - Number(a.grupos.some(comAviso)))
  }
  return (
    <div className="space-y-4" data-testid="resumo-de-usos">
      {categorias.map(({ categoria, grupos }) => {
        // Onda 4: numa categoria há no máximo um padrão; ele não conta como produto.
        const { produtos, padroes } = separarUsos(grupos.flatMap((g) => g.produtos))
        const partes = [
          produtos.length > 0 || padroes.length === 0 ? `${produtos.length} produto${produtos.length === 1 ? "" : "s"}` : null,
          padroes.length > 0 ? "padrão da categoria" : null,
        ].filter(Boolean)
        return (
          <section key={categoria} aria-label={`Categoria ${categoria}`}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {categoria} · {partes.join(" · ")}
            </h3>
            <ul className="mt-1.5 space-y-2">
              {grupos.map((g, k) => {
                const avisos = comAvisosDeDesativar ? g.produtos.flatMap((p) => p.aoDesativar.map((m) => ({ produto: p.produto, m }))) : []
                return (
                  <li key={k} className="rounded-md border border-border p-2.5">
                    <p className="text-sm font-medium text-foreground">
                      {g.produtos.map((p, i) => (
                        <span key={p.produtoId}>
                          {i > 0 && ", "}
                          {comLinks ? (
                            <Link href={p.padrao ? `/admin/categorias/${p.padrao.categoria}/personalizacao` : `/admin/produtos/${p.produtoId}/personalizacao`} className="hover:text-primary hover:underline">{p.produto}</Link>
                          ) : (
                            p.produto
                          )}
                          {/* Onda 3: fora da loja, a opção não tem efeito ali até publicar. */}
                          {p.situacao && p.situacao !== "publicado" && (
                            <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground" data-testid="situacao-no-uso">
                              {p.situacao === "rascunho" ? "rascunho" : "arquivado"}
                            </span>
                          )}
                        </span>
                      ))}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {g.usos.map((u, j) => <Selo key={j} uso={u} />)}
                    </div>
                    {avisos.length > 0 && (
                      <ul className="mt-2 space-y-1" data-testid="avisos-desativar">
                        {avisos.map((a, j) => (
                          <li key={j} className="flex items-start gap-1.5 text-xs font-medium text-destructive">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span>{g.produtos.length > 1 && <>{a.produto}: </>}{a.m}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
