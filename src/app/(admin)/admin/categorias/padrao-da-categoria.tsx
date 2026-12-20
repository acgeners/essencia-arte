"use client"

/**
 * O padrão de personalização na lista de categorias (onda 4; docs/MELHORIAS-PAINEL.md
 * §9): quantos campos e quantos produtos o seguem; criar (do zero ou a partir de um
 * produto da categoria, com a escolha explícita de ele seguir ou não), editar e
 * remover (os seguidores ficam independentes, com o que têm).
 */
import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Layers, Plus, Trash2 } from "lucide-react"
import { Janela } from "@/components/ui/dialog"
import { useConfirmacao } from "@/components/ui/confirmacao"
import { cn } from "@/lib/utils"
import type { ProdutoDaCategoria } from "@/server/queries/admin/categories"
import { criarPadraoDoProduto, removerPadrao } from "./actions"

export type CategoriaComPadrao = {
  id: string
  name: string
  padrao: { versao: number; campos: number; seguidores: number } | null
  produtos: ProdutoDaCategoria[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function PadraoDaCategoria({ categoria }: { categoria: CategoriaComPadrao }) {
  const [criando, setCriando] = useState(false)
  const [confirmar, confirmacao] = useConfirmacao()
  const { padrao } = categoria
  const editor = `/admin/categorias/${categoria.id}/personalizacao`

  async function remover() {
    if (!padrao) return
    await confirmar({
      titulo: `Remover o padrão de "${categoria.name}"?`,
      descricao: padrao.seguidores > 0
        ? `${plural(padrao.seguidores, "produto segue", "produtos seguem")} o padrão. Eles ficam independentes, com a personalização e as opções que têm agora: a loja não muda.`
        : "Nenhum produto segue o padrão agora. A loja não muda.",
      detalhes: <p className="text-xs text-muted-foreground">O padrão em si (os campos e as opções da categoria) não pode ser recuperado depois.</p>,
      confirmar: "Remover padrão",
      executando: "Removendo...",
      destrutiva: true,
      executar: async () => {
        const r = await removerPadrao(categoria.id, padrao.versao)
        if (!r.success) return r.error || "Não foi possível remover o padrão. Nada foi alterado."
        toast.success("Padrão removido. Os produtos que o seguiam ficaram independentes.")
        return null
      },
    })
  }

  return (
    <div className="flex flex-col items-start gap-1.5" data-testid="padrao-da-categoria">
      {padrao ? (
        <>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary" data-testid="resumo-padrao">
            <Layers className="h-3 w-3" aria-hidden /> Padrão · {plural(padrao.campos, "campo", "campos")} · {padrao.seguidores} de {categoria.produtos.length} seguem
          </span>
          <span className="flex flex-wrap gap-2">
            <Link href={editor} className="text-xs font-medium text-primary hover:underline">Editar padrão</Link>
            <button type="button" onClick={remover} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive">
              <Trash2 className="h-3 w-3" aria-hidden /> Remover
            </button>
          </span>
        </>
      ) : (
        <>
          <span className="text-xs text-muted-foreground">Sem padrão</span>
          <button type="button" onClick={() => setCriando(true)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <Plus className="h-3 w-3" aria-hidden /> Criar padrão
          </button>
        </>
      )}
      {criando && <CriarPadrao categoria={categoria} onFechar={() => setCriando(false)} />}
      {confirmacao}
    </div>
  )
}

function CriarPadrao({ categoria, onFechar }: { categoria: CategoriaComPadrao; onFechar: () => void }) {
  const router = useRouter()
  const [origem, setOrigem] = useState<"zero" | "produto">(categoria.produtos.length > 0 ? "produto" : "zero")
  const [produtoId, setProdutoId] = useState(categoria.produtos[0]?.id ?? "")
  /** A escolha explícita (complemento 5): sem valor inicial. */
  const [seguir, setSeguir] = useState<boolean | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const produto = categoria.produtos.find((p) => p.id === produtoId)
  const editor = `/admin/categorias/${categoria.id}/personalizacao`

  async function criar() {
    if (!produto || seguir === null) return
    setEnviando(true)
    setErro(null)
    try {
      const r = await criarPadraoDoProduto(produto.id, produto.versao, seguir)
      if (!r.success) {
        setErro(r.error || "Não foi possível criar o padrão. Nada foi alterado.")
        return
      }
      toast.success(seguir ? `Padrão criado. "${produto.name}" passou a segui-lo.` : `Padrão criado. "${produto.name}" continua independente.`)
      router.push(editor)
    } catch {
      setErro("Falha de comunicação: não deu para confirmar. Recarregue a página para ver a situação atual.")
    } finally {
      setEnviando(false)
    }
  }

  const opcao = (ativa: boolean) => cn("flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm", ativa ? "border-primary bg-primary/5" : "border-border")

  return (
    <Janela titulo={`Criar o padrão de "${categoria.name}"`} aoFechar={onFechar} ocupado={enviando} alterado={seguir !== null} className="max-w-lg">
      <p className="mb-4 text-sm text-muted-foreground">
        O padrão é a personalização da categoria. Os produtos que o seguem recebem os campos e as opções dele, e as mudanças
        futuras. Cada produto continua podendo ter a personalização própria.
      </p>
      <fieldset className="space-y-2" disabled={enviando}>
        <legend className="mb-1 text-xs font-semibold text-foreground">Como começar</legend>
        <label className={opcao(origem === "produto")}>
          <input type="radio" name="origem" checked={origem === "produto"} disabled={categoria.produtos.length === 0} onChange={() => setOrigem("produto")} className="mt-0.5" />
          <span>
            <span className="font-medium text-foreground">A partir de um produto da categoria</span>
            <span className="block text-xs text-muted-foreground">
              {categoria.produtos.length === 0 ? "A categoria ainda não tem produtos." : "O padrão começa com os campos e as opções marcadas dele."}
            </span>
          </span>
        </label>
        <label className={opcao(origem === "zero")}>
          <input type="radio" name="origem" checked={origem === "zero"} onChange={() => setOrigem("zero")} className="mt-0.5" />
          <span>
            <span className="font-medium text-foreground">Do zero</span>
            <span className="block text-xs text-muted-foreground">O editor do padrão abre vazio; nada é gravado até você salvar, e nenhum produto passa a segui-lo sozinho.</span>
          </span>
        </label>
      </fieldset>

      {origem === "produto" && produto && (
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="produto-do-padrao" className="mb-1 block text-xs font-semibold text-foreground">Produto</label>
            <select id="produto-do-padrao" value={produtoId} disabled={enviando}
              onChange={(e) => { setProdutoId(e.target.value); setSeguir(null) }}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
              {categoria.produtos.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({plural(p.campos, "campo", "campos")}{p.situacao !== "publicado" ? `, ${p.situacao}` : ""})</option>
              ))}
            </select>
          </div>
          <fieldset className="space-y-2" disabled={enviando} data-testid="escolha-seguir">
            <legend className="mb-1 text-xs font-semibold text-foreground">&quot;{produto.name}&quot; passa a seguir o padrão?</legend>
            <label className={opcao(seguir === true)}>
              <input type="radio" name="seguir" checked={seguir === true} onChange={() => setSeguir(true)} className="mt-0.5" />
              <span>
                <span className="font-medium text-foreground">Sim, passa a seguir</span>
                <span className="block text-xs text-muted-foreground">A personalização dele não muda agora. As mudanças futuras do padrão valem para ele, e ela só se edita pelo padrão.</span>
              </span>
            </label>
            <label className={opcao(seguir === false)}>
              <input type="radio" name="seguir" checked={seguir === false} onChange={() => setSeguir(false)} className="mt-0.5" />
              <span>
                <span className="font-medium text-foreground">Não, continua independente</span>
                <span className="block text-xs text-muted-foreground">O padrão nasce como cópia da personalização dele; ele continua com a própria e não recebe as mudanças do padrão.</span>
              </span>
            </label>
          </fieldset>
          {seguir !== null && (
            <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground" data-testid="resumo-criar-padrao">
              Ao criar: o padrão começa com {plural(produto.campos, "campo", "campos")} e as opções marcadas de &quot;{produto.name}&quot;.{" "}
              <strong className="text-foreground">{seguir ? `"${produto.name}" passa a seguir o padrão.` : `"${produto.name}" continua independente.`}</strong>{" "}
              Os demais produtos da categoria continuam como estão; cada um pode seguir o padrão depois, na personalização dele.
            </p>
          )}
        </div>
      )}

      {erro && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{erro}</p>}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button type="button" onClick={onFechar} disabled={enviando} className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted">Cancelar</button>
        {origem === "zero" ? (
          <Link href={editor} className="rounded-md bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground hover:bg-primary-hover">
            Abrir o editor do padrão
          </Link>
        ) : (
          <button type="button" onClick={criar} disabled={!produto || seguir === null || enviando}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
            {enviando ? "Criando..." : "Criar padrão"}
          </button>
        )}
      </div>
    </Janela>
  )
}
