"use client"

import { useState } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { Plus, Power, Link as LinkIcon, Pencil, MapPin } from "lucide-react"
import { formatBRL } from "@/lib/format"
import { COR_SEM_AMOSTRA } from "@/lib/colors"
import { toggleOptionActive, updateOptionProducts } from "./actions"
import { toast } from "sonner"
import { OptionForm } from "./option-form"
import { Janela } from "@/components/ui/dialog"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { protegidaPorCondicao, separarUsos, temEfeitoNaLoja, type UsosDasOpcoes } from "@/lib/catalogo/usos"
import { ContagemDeUsos, ResumoDeUsos } from "./resumo-de-usos"

type Option = {
  id: string
  name: string
  type: string
  price: number | null
  is_tangible: boolean | null
  is_active: boolean | null
  cor_hex: string | null
  product_options: { product_id: string }[]
  inventory?: { quantity: number | null } | { quantity: number | null }[] | null
}

type Product = {
  id: string
  name: string
  /** Onda 4: segue o padrão da categoria; o vínculo das opções da personalização muda só pelo padrão. */
  padrao?: { categoria: string; nome: string } | null
}

const COM_COR = new Set(["color", "tassel_color"])
const mesmoConjunto = (a: ReadonlySet<string>, b: readonly string[]) => a.size === new Set(b).size && b.every((x) => a.has(x))

/** Amostra de cor ao lado do nome (cores e cores do tassel). */
function Amostra({ opt }: { opt: Option }) {
  if (!COM_COR.has(opt.type)) return null
  return <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-border align-middle" style={{ backgroundColor: opt.cor_hex ?? COR_SEM_AMOSTRA }} />
}

/** Quantidade em estoque de uma opção física (a relação pode vir como objeto ou lista). */
const quantidade = (o: Option) => (Array.isArray(o.inventory) ? o.inventory[0]?.quantity : o.inventory?.quantity) ?? 0

export function OptionsList({ options, products, usos }: { options: Option[], products: Product[], usos: UsosDasOpcoes }) {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editando, setEditando] = useState<Option | null>(null)
  const [vendoUsos, setVendoUsos] = useState<Option | null>(null)
  const usosDe = (id: string) => usos[id] ?? []
  /** Produtos em que a opção está numa condição: não pode ser desvinculada deles. */
  const presaEm = (id: string) => new Set(usosDe(id).filter(protegidaPorCondicao).map((u) => u.produtoId))
  const [linkingOption, setLinkingOption] = useState<Option | null>(null)
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set())
  const [confirmar, confirmacao] = useConfirmacao()

  // Agrupar por tipo
  const TYPE_LABELS: Record<string, string> = {
    color: "Cores",
    glitter: "Glitters",
    tassel_color: "Cores do tassel",
    extra: "Adicionais",
    material: "Materiais",
    packaging: "Embalagens",
    shipping: "Formas de envio",
    outros: "Outros",
  }
  const groupedOptions = options.reduce((acc, opt) => {
    const t = opt.type || "outros"
    if (!acc[t]) acc[t] = []
    acc[t].push(opt)
    return acc
  }, {} as Record<string, Option[]>)

  const handleToggle = async (id: string, currentStatus: boolean) => {
    // Desativar: a opção some da loja. Mostra antes onde ela é usada (§4.2) e, pela
    // regra dos avisos do editor, o que muda em cada produto (onda 1b, item 8).
    const lista = usosDe(id).filter((u) => u.usos.some(temEfeitoNaLoja))
    if (currentStatus && lista.length > 0) {
      const nome = options.find((o) => o.id === id)?.name ?? ""
      const afetados = lista.filter((u) => u.aoDesativar.length > 0).length
      // Onda 4: o padrão de uma categoria não é produto (não conta no "some da loja").
      const { produtos, padroes } = separarUsos(lista)
      const naLoja = produtos.length > 0
        ? `Ela some da loja em ${produtos.length} produto${produtos.length === 1 ? "" : "s"}.`
        : "Nenhum produto a oferece na loja agora."
      const noPadrao = padroes.length > 0
        ? ` Ela também está no padrão de ${padroes.length === 1 ? "1 categoria" : `${padroes.length} categorias`}: enquanto desativada, não aparece nos produtos que seguem o padrão.`
        : ""
      const ok = await confirmar({
        titulo: `Desativar "${nome}"?`,
        descricao: `${naLoja}${noPadrao} A opção fica cadastrada, e dá para reativar depois.`,
        detalhes: (
          <div className="space-y-2">
            {afetados > 0 && (
              <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive" data-testid="alerta-desativar">
                Em {afetados} produto{afetados === 1 ? "" : "s"}, a personalização muda além de a opção sumir (detalhes abaixo). Num campo obrigatório sem opção, a loja não deixa concluir a peça.
              </p>
            )}
            <div className="max-h-[40vh] overflow-y-auto rounded-md bg-muted/40 p-3" data-testid="desativar-onde">
              <ResumoDeUsos lista={lista} comLinks={false} comAvisosDeDesativar />
            </div>
          </div>
        ),
        confirmar: "Desativar opção",
        destrutiva: true,
      })
      if (!ok) return
    }
    try {
      const result = await toggleOptionActive(id, currentStatus)
      if (result.success) {
        toast.success(currentStatus ? "Opção desativada" : "Opção ativada")
      } else {
        toast.error(result.error || "Erro ao alterar status")
      }
    } catch {
      toast.error("Falha de comunicação: não deu para confirmar. Recarregue a página para ver a situação atual.")
    }
  }

  const openLinkModal = (option: Option) => {
    setLinkingOption(option)
    setSelectedProducts(new Set(option.product_options.map(p => p.product_id)))
  }

  const [gravandoVinculos, setGravandoVinculos] = useState(false)
  const saveLinks = async () => {
    if (!linkingOption) return
    setGravandoVinculos(true)
    try {
      // Só a diferença em relação ao que a tela leu: o banco a aplica sobre os vínculos de agora.
      const result = await updateOptionProducts(linkingOption.id, linkingOption.product_options.map((p) => p.product_id), Array.from(selectedProducts))
      if (result.success) {
        toast.success("Vínculos atualizados!")
        setLinkingOption(null)
      } else {
        toast.error(result.error || "Erro ao salvar vínculos")
      }
    } catch {
      toast.error("Falha de comunicação: não deu para confirmar. Recarregue a página para ver os vínculos atuais.")
    } finally {
      setGravandoVinculos(false)
    }
  }

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground">Gerenciar Opções</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Ative, desative e controle quais opções aparecem em quais produtos.
          </p>
        </div>
        <button
          onClick={() => setIsFormOpen(true)}
          className="flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" />
          Nova Opção
        </button>
      </div>

      <div className="grid gap-8">
        {Object.entries(groupedOptions).map(([type, opts]) => (
          <div key={type} className="rounded-md border border-border bg-card overflow-hidden">
            <div className="bg-muted/50 px-4 py-3 border-b border-border sm:px-6">
              <h2 className="font-bold text-foreground uppercase tracking-wider text-sm">{TYPE_LABELS[type] ?? type}</h2>
              {type === "packaging" && (
                <p data-testid="embalagem-fora-da-loja" className="mt-1 text-xs text-muted-foreground">
                  Não usadas na loja (OPS-9): a embalagem saiu da montagem. Os cadastros e os vínculos ficam guardados, sem efeito, até a decisão de voltar a oferecê-la.
                </p>
              )}
            </div>
            <div className="grid gap-3 p-3 md:hidden">
              {opts.map((opt) => (
                <article key={opt.id} className="rounded-[var(--radius-lg)] border border-border bg-background p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 truncate text-sm font-semibold text-foreground"><Amostra opt={opt} />{opt.name}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {opt.price ? formatBRL(opt.price) : "Sem adicional"}
                      </p>
                    </div>
                    <button
                      onClick={() => handleToggle(opt.id, opt.is_active || false)}
                      className={`inline-flex shrink-0 items-center justify-center p-2 rounded-md transition-colors ${
                        opt.is_active 
                        ? "bg-success/15 text-success hover:bg-success/25"
                        : "bg-destructive/10 text-destructive hover:bg-destructive/20"
                      }`}
                      title={opt.is_active ? "Desativar" : "Ativar"}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                      Estoque: {opt.is_tangible ? "Sim" : "Não"}
                    </span>
                    <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${opt.is_active ? "bg-success/15 text-success" : "bg-destructive/10 text-destructive"}`}>
                      {opt.is_active ? "Ativa" : "Inativa"}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setEditando(opt)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted" title="Editar">
                      <Pencil className="h-4 w-4" /> Editar
                    </button>
                    <button onClick={() => setVendoUsos(opt)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted" title="Onde é usada">
                      <MapPin className="h-4 w-4" /> Onde é usada
                    </button>
                  </div>
                  {opt.type !== "packaging" && (
                    <button
                      onClick={() => openLinkModal(opt)}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-primary hover:bg-primary/5"
                    >
                      <LinkIcon className="h-4 w-4" />
                      {opt.product_options.length === 0 ? "Nenhum produto" : `${opt.product_options.length} produtos`}
                    </button>
                  )}
                </article>
              ))}
            </div>
            <table className="hidden w-full text-sm text-left text-muted-foreground md:table">
              <thead className="text-xs uppercase bg-background text-foreground border-b border-border">
                <tr>
                  <th className="px-6 py-3 font-semibold">Nome</th>
                  <th className="px-6 py-3 font-semibold">Preço</th>
                  <th className="px-6 py-3 font-semibold text-center">Controle Estoque?</th>
                  <th className="px-6 py-3 font-semibold text-center">Status</th>
                  <th className="px-6 py-3 font-semibold text-right">Vínculo de Produto</th>
                  <th className="px-6 py-3 font-semibold text-right"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {opts.map((opt) => (
                  <tr key={opt.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                    <td className="px-6 py-4 font-medium text-foreground">
                      <span className="flex items-center gap-2"><Amostra opt={opt} />{opt.name}</span>
                    </td>
                    <td className="px-6 py-4">
                      {opt.price ? formatBRL(opt.price) : "-"}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {opt.is_tangible ? (
                        <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">Sim</span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">Não</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        onClick={() => handleToggle(opt.id, opt.is_active || false)}
                        className={`inline-flex items-center justify-center p-1.5 rounded-md transition-colors ${
                          opt.is_active 
                          ? "bg-success/15 text-success hover:bg-success/25"
                          : "bg-destructive/10 text-destructive hover:bg-destructive/20"
                        }`}
                        title={opt.is_active ? "Desativar" : "Ativar"}
                      >
                        <Power className="h-4 w-4" />
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {opt.type === "packaging" ? (
                        <span className="text-xs text-muted-foreground">Fora da loja</span>
                      ) : (
                        <button
                          onClick={() => openLinkModal(opt)}
                          className="inline-flex items-center gap-1.5 text-primary hover:text-primary-hover font-medium"
                        >
                          <LinkIcon className="h-4 w-4" />
                          {opt.product_options.length === 0 ? "Nenhum produto" : `${opt.product_options.length} produtos`}
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => setVendoUsos(opt)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" title="Onde é usada" aria-label={`Onde ${opt.name} é usada`}>
                          <MapPin className="h-4 w-4" />
                        </button>
                        <button onClick={() => setEditando(opt)} className="rounded-md p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary" title="Editar" aria-label={`Editar ${opt.name}`}>
                          <Pencil className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {isFormOpen && <OptionForm onClose={() => setIsFormOpen(false)} />}
      {editando && <OptionForm opcao={editando} onClose={() => setEditando(null)} />}

      {/* Onde é usada (bloco F, F3): vínculos e o índice de referências da personalização. */}
      {vendoUsos && (
        <Janela titulo={<>Onde &quot;{vendoUsos.name}&quot; é usada</>} aoFechar={() => setVendoUsos(null)} className="max-w-xl" data-testid="onde-e-usada">
            {/* A opção: amostra, tipo, preço, estoque e situação (onda 1b, item 8). */}
            <div className="mb-4 flex items-center gap-3 rounded-md bg-muted/40 p-3" data-testid="cabecalho-da-opcao">
              {COM_COR.has(vendoUsos.type) && (
                <span className="h-8 w-8 shrink-0 rounded-full border border-border" style={{ backgroundColor: vendoUsos.cor_hex ?? COR_SEM_AMOSTRA }} aria-hidden />
              )}
              <div className="min-w-0 text-xs text-muted-foreground">
                <p className="text-sm font-semibold text-foreground">{vendoUsos.name}</p>
                <p>
                  {TYPE_LABELS[vendoUsos.type] ?? vendoUsos.type} · {vendoUsos.price ? `+ ${formatBRL(vendoUsos.price)}` : "sem adicional"} ·{" "}
                  {vendoUsos.is_tangible ? `estoque: ${quantidade(vendoUsos)}` : "sem controle de estoque"} ·{" "}
                  <span className={vendoUsos.is_active ? "text-success" : "text-destructive"}>{vendoUsos.is_active ? "ativa" : "inativa"}</span>
                </p>
              </div>
            </div>
            {usosDe(vendoUsos.id).length === 0 ? (
              <p className="text-sm text-muted-foreground">Não é usada em nenhum produto nem em padrão de categoria.</p>
            ) : (
              <div className="space-y-4">
                <ContagemDeUsos lista={usosDe(vendoUsos.id)} />
                <div className="max-h-[50vh] overflow-y-auto pr-1">
                  <ResumoDeUsos lista={usosDe(vendoUsos.id)} />
                </div>
              </div>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              Usada como material ou numa condição, a opção não pode ser excluída; numa condição, também não pode ser desvinculada daquele produto. Desativar é permitido: ela some da loja.
            </p>
        </Janela>
      )}

      {/* Vincular produtos: Esc com marcações mudadas pergunta antes de fechar (onda 1a). */}
      {linkingOption && (
        <Janela
          titulo={<>Vincular: {linkingOption.name}</>}
          aoFechar={() => setLinkingOption(null)}
          alterado={!mesmoConjunto(selectedProducts, linkingOption.product_options.map((p) => p.product_id))}
          ocupado={gravandoVinculos}
          className="max-w-lg"
        >
            <p className="text-sm text-muted-foreground mb-6">
              Marque os produtos que oferecem esta opção. Sem nenhum produto marcado, ela não aparece em nenhum.
            </p>

            <div className="max-h-[300px] overflow-y-auto space-y-2 border border-border rounded-md p-2">
              {products.map(p => {
                // Onda 4: envio e embalagem não vêm do padrão; as opções da personalização, sim.
                const herdado = !!p.padrao && !["shipping", "packaging"].includes(linkingOption.type)
                return (
                <label key={p.id} className={cn("flex items-center gap-3 p-2 rounded-md", herdado ? "cursor-not-allowed opacity-80" : "cursor-pointer hover:bg-muted")} data-testid={herdado ? "produto-segue-padrao" : undefined}>
                  <input
                    type="checkbox"
                    disabled={herdado}
                    checked={selectedProducts.has(p.id)}
                    onChange={(e) => {
                      const newSet = new Set(selectedProducts)
                      if (e.target.checked) newSet.add(p.id)
                      else newSet.delete(p.id)
                      setSelectedProducts(newSet)
                    }}
                    className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                  />
                  <span className="text-sm font-medium text-foreground">{p.name}</span>
                  {herdado ? (
                    <span className="ml-auto text-right text-[11px] text-muted-foreground">
                      segue o padrão de &quot;{p.padrao!.nome}&quot;:{" "}
                      <Link href={`/admin/categorias/${p.padrao!.categoria}/personalizacao`} className="text-primary hover:underline">altere no padrão</Link>
                    </span>
                  ) : presaEm(linkingOption.id).has(p.id) && (
                    <span className="ml-auto text-[11px] text-warning">usada numa condição: não pode ser desmarcada</span>
                  )}
                </label>
                )
              })}
            </div>

            <div className="flex justify-end gap-3 pt-6">
              <button
                type="button"
                onClick={() => setLinkingOption(null)}
                className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveLinks}
                disabled={gravandoVinculos}
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                {gravandoVinculos ? "Salvando..." : "Salvar Vínculos"}
              </button>
            </div>
        </Janela>
      )}
      {confirmacao}
    </div>
  )
}
