"use client"

import { lerPreco, PADRAO_PRECO } from "@/lib/catalogo/preco"
import { CAMPOS_DO_PRODUTO, DESCRICAO_MAXIMA, normalizarDescricao, tamanhoDaDescricao, validarProduto, type CampoDoProduto } from "@/lib/catalogo/produto"
import { PUBLICADO_SEM_IMAGEM } from "@/lib/catalogo/mensagens"
import { ROTULO_DA_SITUACAO, type Situacao } from "@/lib/catalogo/situacao"
import { conferirEnvio, ehImagemGerada } from "@/lib/catalogo/imagens"
import { prepararImagem } from "@/lib/catalogo/preparar-imagem"
import { useCallback, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createProduct, updateProduct, createCategory } from "./actions"
import { toast } from "sonner"
import { X, Plus, ChevronRight, ChevronLeft, Star, SlidersHorizontal, Truck, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import { Janela } from "@/components/ui/dialog"
import { EditorDeFotoIA } from "./editor-ia/editor-de-foto"
import { SugestaoDeDescricao } from "./sugestao-descricao"
import { mensagemDoSalvamento } from "@/lib/ia/fotos/mensagens"

type Product = {
  id: string
  name: string
  base_price: number
  production_days_min: number | null
  production_days_max: number | null
  category_id: string | null
  images: string[] | null
  /** Descrição na loja (2026-12-22): texto simples, opcional. */
  descricao?: string | null
  /** Só a versão: vai junto na gravação (EA009 se outra tela gravou depois). */
  personalizacao: { versao: number } | null
  /** Onda 3: publicado exige imagem; a situação muda na lista. */
  situacao: Situacao
  /** Onda 4: segue o padrão da categoria (mudar de categoria o deixa independente). */
  heranca?: "padrao" | "propria" | null
}

/** Onda 4: como a personalização do produto novo começa, numa categoria com padrão. */
type ModoDaPersonalizacao = "seguir" | "copiar" | "vazio"
const MODOS: { modo: ModoDaPersonalizacao; titulo: string; dica: string }[] = [
  { modo: "seguir", titulo: "Seguir o padrão da categoria (recomendado)", dica: "Usa os campos e as opções do padrão e recebe as mudanças futuras dele." },
  { modo: "copiar", titulo: "Copiar o padrão e editar à parte", dica: "Começa igual ao padrão, com personalização própria: as mudanças do padrão não valem para ele." },
  { modo: "vazio", titulo: "Começar sem personalização", dica: "Sem campos; você configura depois, ou adota o padrão." },
]

const NOTA_DA_SITUACAO: Record<Situacao, string> = {
  publicado: "Está na loja: o que você salvar aparece lá. Para tirá-lo da loja, arquive na lista de produtos.",
  rascunho: "Fora da loja até ser publicado (na lista de produtos). Para publicar, ele precisa de pelo menos uma imagem.",
  arquivado: "Fora da loja. Para voltar a vendê-lo, restaure e publique de novo na lista de produtos.",
}

type Category = { id: string; name: string; padrao?: { versao: number; campos: number } | null }

/**
 * Uma imagem do formulário. `gerada`: versão da edição com IA ainda não salva (o
 * servidor confirma a origem ao salvar, pela impressão digital); `origem`: o id da
 * foto de onde ela saiu (as versões entram logo depois dela).
 */
type Preview = { id: string } & (
  | { src: string; isExisting: true }
  | { src: string; isExisting: false; file: File; gerada?: boolean; origem?: string }
)

let contadorDeImagens = 0
const novoId = () => `imagem-${++contadorDeImagens}`

type Erros = Partial<Record<CampoDoProduto, string>>

/** Campo do formulário → id do elemento (para o foco e a mensagem). */
const ID_DO_CAMPO: Record<CampoDoProduto, string> = {
  nome: "name",
  preco: "basePrice",
  prazoMinimo: "productionDaysMin",
  prazoMaximo: "productionDaysMax",
  categoria: "product-category",
  descricao: "descricao",
}
const CAMPO_DO_ID = Object.fromEntries(Object.entries(ID_DO_CAMPO).map(([c, id]) => [id, c])) as Record<string, CampoDoProduto>

const classeEntrada = (erro?: string) =>
  cn(
    "w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary",
    erro ? "border-destructive" : "border-input"
  )

/** Marca de obrigatório (a legenda no topo do formulário explica). */
const Obrigatorio = () => <span className="ml-0.5 text-destructive" aria-hidden>*</span>

function MensagemDoCampo({ campo, erros }: { campo: CampoDoProduto; erros: Erros }) {
  if (!erros[campo]) return null
  return (
    <p id={`erro-${ID_DO_CAMPO[campo]}`} className="mt-1 text-xs font-medium text-destructive" data-testid="erro-campo-produto">
      {erros[campo]}
    </p>
  )
}

/** Atributos de acessibilidade de um campo obrigatório, com a mensagem ligada. */
const acessivel = (campo: CampoDoProduto, erros: Erros) => ({
  required: true,
  "aria-invalid": erros[campo] ? true : undefined,
  "aria-describedby": erros[campo] ? `erro-${ID_DO_CAMPO[campo]}` : undefined,
})

export function ProductForm({
  product,
  categories,
  onClose,
  iaFotos = false,
  iaDescricoes = false,
}: {
  product: Product | null
  categories: Category[]
  onClose: () => void
  /** A edição de fotografias com IA está ligada (o servidor decide; sem ela, o botão "IA" não aparece). */
  iaFotos?: boolean
  /** A sugestão de descrição com IA está ligada (o servidor decide; sem ela, o botão "Sugerir com IA" não aparece). */
  iaDescricoes?: boolean
}) {
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  /** Imagens novas sendo preparadas no navegador (redução, sem metadados). */
  const [preparando, setPreparando] = useState(0)
  const [previews, setPreviews] = useState<Preview[]>(
    (product?.images ?? []).filter(Boolean).map((src) => ({ id: novoId(), src, isExisting: true }))
  )
  /** A foto aberta no editor com IA (o id da imagem do formulário). */
  const [editorIA, setEditorIA] = useState<string | null>(null)
  const [localCategories, setLocalCategories] = useState<Category[]>(categories)
  // Uma categoria por produto (COE-6), a mesma que a loja usa. Antes eram
  // várias caixinhas gravadas noutra tabela, que a loja não lia.
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(product?.category_id ?? "")
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [isAddingCategory, setIsAddingCategory] = useState(false)
  /** Algo foi preenchido ou mudado: Esc pergunta antes de fechar (onda 1a). */
  const [alterado, setAlterado] = useState(false)
  /** Mensagens por campo (onda 1b): as mesmas regras da tela e do servidor. */
  const [erros, setErros] = useState<Erros>({})
  /** Onda 4: a personalização do produto novo, se a categoria tiver padrão. */
  const [modo, setModo] = useState<ModoDaPersonalizacao>("seguir")
  /** Caracteres da descrição como o banco conta (depois da normalização). */
  const [tamanhoDescricao, setTamanhoDescricao] = useState(() => tamanhoDaDescricao(normalizarDescricao(product?.descricao ?? "")))
  const padraoDaCategoria = localCategories.find((c) => c.id === selectedCategoryId)?.padrao ?? null
  /** Os campos não controlados que a sugestão de descrição lê e troca. */
  const nomeRef = useRef<HTMLInputElement>(null)
  const descricaoRef = useRef<HTMLTextAreaElement>(null)
  const valoresParaSugestao = useCallback(() => ({
    nome: nomeRef.current?.value ?? "",
    categoria: selectedCategoryId,
    descricao: descricaoRef.current?.value ?? "",
    modo: !product && padraoDaCategoria ? modo : null,
  }), [selectedCategoryId, product, padraoDaCategoria, modo])
  /** "Usar esta descrição" e "Desfazer": troca o texto do campo, como se a administração digitasse (sem salvar). */
  const aplicarDescricao = useCallback((texto: string) => {
    if (!descricaoRef.current) return
    descricaoRef.current.value = texto
    setTamanhoDescricao(tamanhoDaDescricao(normalizarDescricao(texto)))
    setAlterado(true)
  }, [])
  const saiDoPadrao = product?.heranca === "padrao" && !!selectedCategoryId && selectedCategoryId !== product.category_id
  /**
   * A proporção de cada imagem (largura ÷ altura), lida da própria prévia ao carregar
   * (etapa 5, entrega 4): o cartão da vitrine é quadrado e recorta o centro da foto; a
   * página do produto a mostra inteira. Vale para as novas e para as já salvas.
   */
  const [proporcoes, setProporcoes] = useState<Record<string, number>>({})
  const naoQuadradas = previews.flatMap((p, i) => (proporcoes[p.id] !== undefined && Math.abs(proporcoes[p.id]! - 1) > 0.02 ? [i + 1] : []))

  function mostrarErros(novos: Erros) {
    setErros(novos)
    const primeiro = CAMPOS_DO_PRODUTO.find((c) => novos[c])
    if (primeiro) document.getElementById(ID_DO_CAMPO[primeiro])?.focus()
  }
  function limparErro(id: string) {
    const campo = CAMPO_DO_ID[id]
    if (!campo || !erros[campo]) return
    setErros((atuais) => {
      const resto = { ...atuais }
      delete resto[campo]
      return resto
    })
  }

  // ── Imagens ──────────────────────────────────────────────────────────────

  /**
   * Cada foto escolhida é preparada aqui antes de entrar na lista (2026-12-22):
   * reduzida a até 2.000 px no lado maior e gravada de novo, sem os metadados da
   * câmera. A que não abrir (formato que o navegador não lê) fica de fora, com a
   * mensagem.
   */
  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ""
    if (!files.length) return
    setAlterado(true)
    setPreparando((n) => n + files.length)
    for (const original of files) {
      const r = await prepararImagem(original)
      setPreparando((n) => n - 1)
      if (!r.ok) {
        toast.error(r.erro)
        continue
      }
      setPreviews((prev) => [...prev, { id: novoId(), src: URL.createObjectURL(r.file), isExisting: false, file: r.file }])
    }
  }

  /**
   * A versão gerada entra logo depois da foto de origem (e das versões dela já
   * adicionadas); a capa não muda. Ela só vai para o Storage quando o produto é salvo.
   */
  function adicionarVersao(origem: string, versao: { file: File; url: string }) {
    setAlterado(true)
    setPreviews((prev) => {
      const ultima = prev.findLastIndex((p) => p.id === origem || (!p.isExisting && p.origem === origem))
      const nova: Preview = { id: novoId(), src: versao.url, isExisting: false, file: versao.file, gerada: true, origem }
      return ultima < 0 ? [...prev, nova] : [...prev.slice(0, ultima + 1), nova, ...prev.slice(ultima + 1)]
    })
  }

  function removePreview(index: number) {
    setAlterado(true)
    setPreviews((prev) => prev.filter((_, i) => i !== index))
  }

  /** "Tornar capa" (etapa 5, entrega 4): a imagem vai para o primeiro lugar num clique; a ordem das outras se mantém. */
  function tornarCapa(index: number) {
    if (index <= 0) return
    setAlterado(true)
    setPreviews((prev) => [prev[index]!, ...prev.slice(0, index), ...prev.slice(index + 1)])
  }

  function movePreview(index: number, direction: -1 | 1) {
    setAlterado(true)
    setPreviews((prev) => {
      const next = [...prev]
      const target = index + direction
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
  }

  // ── Categorias ───────────────────────────────────────────────────────────

  async function handleAddCategory() {
    if (!newCategoryName.trim()) return
    setIsAddingCategory(true)
    const result = await createCategory(newCategoryName.trim())
    if (result.success) {
      setLocalCategories((prev) =>
        [...prev, result.category].sort((a, b) => a.name.localeCompare(b.name))
      )
      setSelectedCategoryId(result.category.id)
      limparErro(ID_DO_CAMPO.categoria)
      setAlterado(true)
      setNewCategoryName("")
      setShowNewCategory(false)
      toast.success("Categoria criada!")
    } else {
      toast.error(result.error || "Erro ao criar categoria")
    }
    setIsAddingCategory(false)
  }

  // ── Submit ───────────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    formData.set("categoryId", selectedCategoryId)

    // As mesmas regras do servidor, com a mensagem em cada campo e o foco no primeiro.
    const lido = validarProduto({
      nome: formData.get("name"),
      preco: formData.get("basePrice"),
      prazoMinimo: formData.get("productionDaysMin"),
      prazoMaximo: formData.get("productionDaysMax"),
      categoria: selectedCategoryId,
      descricao: formData.get("descricao"),
    })
    if (!lido.ok) {
      mostrarErros(lido.erros)
      return
    }
    if (preparando > 0) {
      toast.error("Espere as imagens terminarem de ser preparadas.")
      return
    }
    // A Vercel recusa corpos acima de 4,5 MB: as imagens novas de uma gravação têm limite.
    const excesso = conferirEnvio(previews.flatMap((p) => (p.isExisting ? [] : [p.file.size])))
    if (excesso) {
      toast.error(excesso)
      document.getElementById("botao-adicionar-imagem")?.focus()
      return
    }
    // Onda 3: o banco recusa publicado sem imagem; aqui, antes de enviar qualquer arquivo.
    if (product?.situacao === "publicado" && previews.length === 0) {
      toast.error(PUBLICADO_SEM_IMAGEM)
      document.getElementById("botao-adicionar-imagem")?.focus()
      return
    }
    setErros({})
    setIsLoading(true)

    // Imagens na ordem atual: existentes → URLs, novas → Files, e a ordem da tela
    // (o servidor junta as duas listas nela: src/lib/catalogo/imagens.ts, ordenarImagens).
    previews.forEach((p) => {
      if (p.isExisting) {
        formData.append("existingImageUrls", p.src)
      } else {
        formData.append("imageFiles", p.file)
      }
      formData.append("ordemImagens", p.isExisting ? "existente" : "nova")
    })
    if (product) formData.append("versaoPersonalizacao", String(product.personalizacao?.versao ?? ""))
    // Onda 4: na criação, numa categoria com padrão, como a personalização começa.
    if (!product && padraoDaCategoria) {
      formData.append("modoPersonalizacao", modo)
      formData.append("versaoDoPadrao", String(padraoDaCategoria.versao))
    }

    let result: { success: boolean; error?: string; id?: string | null; erros?: Erros }
    try {
      result = product ? await updateProduct(product.id, formData) : await createProduct(formData)
    } catch {
      // Falha de comunicação: o botão destrava; a gravação pode ter acontecido.
      toast.error("Falha de comunicação: não deu para confirmar a gravação. Recarregue a página para conferir antes de tentar de novo.")
      setIsLoading(false)
      return
    }

    if (result.success) {
      if (!product && result.id) {
        // D3: o produto novo começa sem personalização; segue para configurá-la.
        toast.success(padraoDaCategoria && modo === "seguir"
          ? "Produto criado, seguindo o padrão da categoria. Confira a personalização."
          : padraoDaCategoria && modo === "copiar"
            ? "Produto criado com uma cópia do padrão. Confira e ajuste a personalização."
            : "Produto criado! Agora configure a personalização (ou copie de outro produto).")
        router.push(`/admin/produtos/${result.id}/personalizacao`)
        return
      }
      toast.success(product ? "Produto atualizado!" : "Produto criado!")
      onClose()
    } else {
      if (result.erros) mostrarErros(result.erros)
      toast.error(result.error || "Ocorreu um erro")
      setIsLoading(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <Janela titulo={product ? "Editar Produto" : "Novo Produto"} aoFechar={onClose} alterado={alterado} ocupado={isLoading} className="max-w-3xl">
        <form
          onSubmit={handleSubmit}
          noValidate
          onChange={(e) => {
            setAlterado(true)
            limparErro((e.target as HTMLElement).id)
          }}
          className="space-y-6"
        >
          <p className="-mt-2 text-xs text-muted-foreground" data-testid="legenda-obrigatorios">
            <span className="text-destructive" aria-hidden>*</span> Obrigatório.
          </p>
          <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground" data-testid="situacao-no-formulario">
            <span className="font-medium text-foreground">{product ? ROTULO_DA_SITUACAO[product.situacao] : "Rascunho"}:</span>{" "}
            {product ? NOTA_DA_SITUACAO[product.situacao] : "o produto novo nasce fora da loja. Para publicar, ele precisa de pelo menos uma imagem."}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Coluna esquerda */}
            <div className="space-y-4">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-foreground mb-1">
                  Nome do Produto<Obrigatorio />
                </label>
                <input
                  ref={nomeRef}
                  type="text"
                  id="name"
                  name="name"
                  defaultValue={product?.name}
                  {...acessivel("nome", erros)}
                  className={classeEntrada(erros.nome)}
                />
                <MensagemDoCampo campo="nome" erros={erros} />
              </div>

              <div>
                <label htmlFor="basePrice" className="block text-sm font-medium text-foreground mb-1">
                  Preço Base (R$)<Obrigatorio />
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  id="basePrice"
                  name="basePrice"
                  defaultValue={product?.base_price != null ? product.base_price.toFixed(2).replace(".", ",") : ""}
                  placeholder="0,00"
                  {...acessivel("preco", erros)}
                  pattern={PADRAO_PRECO}
                  onInput={(e) => {
                    // COE-36: o campo fica inválido na hora com a mesma regra do servidor
                    // (a mensagem aparece no campo ao salvar; o formulário usa noValidate).
                    const lido = lerPreco(e.currentTarget.value, { permiteZero: false })
                    e.currentTarget.setCustomValidity(lido.ok ? "" : lido.erro)
                  }}
                  onBlur={(e) => {
                    // COE-36: só formata o que o servidor aceitaria; o resto fica para a mensagem.
                    const lido = lerPreco(e.target.value, { permiteZero: false })
                    if (lido.ok) e.target.value = lido.valor.toFixed(2).replace(".", ",")
                  }}
                  className={classeEntrada(erros.preco)}
                />
                <MensagemDoCampo campo="preco" erros={erros} />
              </div>

              <fieldset>
                <legend className="block text-sm font-medium text-foreground mb-1">
                  Prazo de produção<Obrigatorio />
                </legend>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="productionDaysMin" className="mb-1 block text-xs text-muted-foreground">Mínimo (dias úteis)</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      id="productionDaysMin"
                      name="productionDaysMin"
                      defaultValue={product?.production_days_min ?? 3}
                      {...acessivel("prazoMinimo", erros)}
                      className={classeEntrada(erros.prazoMinimo)}
                    />
                  </div>
                  <div>
                    <label htmlFor="productionDaysMax" className="mb-1 block text-xs text-muted-foreground">Máximo (dias úteis)</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      id="productionDaysMax"
                      name="productionDaysMax"
                      defaultValue={product?.production_days_max ?? 5}
                      {...acessivel("prazoMaximo", erros)}
                      className={classeEntrada(erros.prazoMaximo)}
                    />
                  </div>
                </div>
                <MensagemDoCampo campo="prazoMinimo" erros={erros} />
                <MensagemDoCampo campo="prazoMaximo" erros={erros} />
              </fieldset>

              {/* Imagens */}
              <div>
                <p className="block text-sm font-medium text-foreground mb-1">
                  Imagens do Produto{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    {product?.situacao === "publicado" ? "(pelo menos uma, enquanto publicado)" : "(pelo menos uma para publicar)"}
                  </span>
                  {previews.length > 0 && (
                    <span className="ml-2 text-xs text-muted-foreground font-normal">
                      — a primeira é a capa (“Capa” numa imagem a leva para o primeiro lugar)
                    </span>
                  )}
                </p>

                {previews.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 mb-2">
                    {previews.map((p, i) => (
                      <div key={p.id} className="relative group" data-testid="imagem-do-formulario">
                        {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) e do Storage, no painel */}
                        <img
                          src={p.src}
                          alt={`Imagem ${i + 1}`}
                          className="aspect-square w-full object-cover rounded-lg border border-border"
                          onLoad={(e) => {
                            const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                            if (w > 0 && h > 0) setProporcoes((atual) => (atual[p.id] === w / h ? atual : { ...atual, [p.id]: w / h }))
                          }}
                        />
                        {/* Indicador de capa */}
                        {i === 0 && (
                          <span className="absolute bottom-1 left-1 flex items-center gap-0.5 bg-primary text-primary-foreground text-xs font-bold px-1.5 py-0.5 rounded">
                            <Star className="h-2.5 w-2.5" /> Capa
                          </span>
                        )}
                        {/* Edição com IA: o selo das geradas; o botão só nas fotos reais (a edição parte sempre da original). */}
                        {(p.isExisting ? ehImagemGerada(p.src) : p.gerada) ? (
                          <span className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-foreground/80 px-1.5 py-0.5 text-xs font-bold text-white" data-testid="selo-ia">
                            <Sparkles className="h-2.5 w-2.5" /> {p.isExisting ? "IA" : "IA · nova"}
                          </span>
                        ) : iaFotos && (
                          <button
                            type="button"
                            onClick={() => setEditorIA(p.id)}
                            aria-label={`Editar a imagem ${i + 1} com IA`}
                            data-testid="editar-com-ia"
                            className="absolute right-1 bottom-1 z-[1] flex items-center gap-0.5 rounded-full border border-primary/35 bg-white/95 py-0.5 pr-2 pl-1.5 text-xs font-bold text-primary-hover shadow-sm hover:border-primary hover:bg-white focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                          >
                            <Sparkles className="h-3 w-3" /> IA
                          </button>
                        )}
                        {/* Controles: aparecem ao passar o mouse e com o foco do teclado; no celular e no toque, sempre (sem passar o mouse, ficariam invisíveis) */}
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 pointer-coarse:opacity-100 transition-opacity" data-testid="controles-da-imagem">
                          <button
                            type="button"
                            onClick={() => movePreview(i, -1)}
                            disabled={i === 0}
                            aria-label={`Mover a imagem ${i + 1} para a esquerda`}
                            className="pointer-events-auto h-6 w-6 flex items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          {i > 0 && (
                            <button
                              type="button"
                              onClick={() => tornarCapa(i)}
                              aria-label={`Tornar a imagem ${i + 1} a capa`}
                              title="Tornar esta imagem a capa do produto"
                              data-testid="tornar-capa"
                              className="pointer-events-auto flex h-6 items-center gap-0.5 rounded-full bg-black/70 px-2 text-xs font-semibold text-white hover:bg-black/85"
                            >
                              <Star className="h-3 w-3" aria-hidden /> Capa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => movePreview(i, 1)}
                            disabled={i === previews.length - 1}
                            aria-label={`Mover a imagem ${i + 1} para a direita`}
                            className="pointer-events-auto h-6 w-6 flex items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePreview(i)}
                          aria-label={`Remover a imagem ${i + 1}`}
                          className="absolute top-1 right-1 h-5 w-5 flex items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 pointer-coarse:opacity-100 transition-opacity"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {naoQuadradas.length > 0 && (
                  <p className="mb-2 text-xs text-muted-foreground" data-testid="aviso-nao-quadrada">
                    {naoQuadradas.length === 1 ? `A imagem ${naoQuadradas[0]} não é quadrada` : `As imagens ${naoQuadradas.slice(0, -1).join(", ")} e ${naoQuadradas.at(-1)} não são quadradas`}:
                    no cartão da vitrine (e na prévia acima), aparecem recortadas no centro; na página do produto, inteiras.
                  </p>
                )}

                {previews.some((p) => !p.isExisting && p.gerada) && (
                  <p className="mb-2 text-xs text-muted-foreground" data-testid="nota-versoes-ia">
                    Imagens geradas com IA ainda não salvas. {mensagemDoSalvamento(product?.situacao ?? null)}
                  </p>
                )}

                <button
                  type="button"
                  id="botao-adicionar-imagem"
                  className="flex flex-col items-center justify-center w-full rounded-lg border-2 border-dashed border-input bg-muted/20 hover:bg-muted/40 cursor-pointer transition-colors py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={() => document.getElementById("imageFileInput")?.click()}
                >
                  <Plus className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground mt-1">
                    {previews.length > 0 ? "Adicionar mais imagens" : "Clique para selecionar imagens"}
                  </span>
                  <span className="text-xs text-muted-foreground">JPG, PNG, WEBP (reduzidas a até 2.000 px, sem os dados da câmera)</span>
                </button>
                <input
                  id="imageFileInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>

              {/* Categorias */}
              <div>
                <label htmlFor="product-category" className="block text-sm font-medium text-foreground mb-1">
                  Categoria<Obrigatorio />
                </label>
                <select
                  id="product-category"
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  {...acessivel("categoria", erros)}
                  className={classeEntrada(erros.categoria)}
                >
                  <option value="" disabled>Escolha a categoria</option>
                  {localCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <MensagemDoCampo campo="categoria" erros={erros} />
                {saiDoPadrao && (
                  <p className="mt-1 rounded-md bg-warning/10 px-2 py-1.5 text-xs text-foreground" data-testid="aviso-troca-categoria">
                    Este produto segue o padrão da categoria atual. Na outra categoria, ele fica independente, com a personalização que tem
                    agora (depois, pode seguir o padrão da nova categoria, se ela tiver).
                  </p>
                )}

                {showNewCategory ? (
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="text"
                      placeholder="Nome da categoria"
                      aria-label="Nome da nova categoria"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") { e.preventDefault(); handleAddCategory() }
                      }}
                      autoFocus
                      className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={handleAddCategory}
                      disabled={isAddingCategory || !newCategoryName.trim()}
                      className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                    >
                      {isAddingCategory ? "..." : "Adicionar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowNewCategory(false); setNewCategoryName("") }}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNewCategory(true)}
                    className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    Nova categoria
                  </button>
                )}
              </div>
            </div>

            {/* Coluna direita */}
            <div className="space-y-4">
              {/* Personalização (F3): cores, glitters, adicionais e os demais campos. */}
              {!product && padraoDaCategoria && (
                <fieldset className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3" data-testid="modo-personalizacao">
                  <legend className="px-1 text-sm font-medium text-foreground">Personalização do produto novo</legend>
                  <p className="text-xs text-muted-foreground">
                    A categoria tem um padrão de personalização ({padraoDaCategoria.campos === 1 ? "1 campo" : `${padraoDaCategoria.campos} campos`}).
                  </p>
                  {MODOS.map((m) => (
                    <label key={m.modo} className={cn("flex cursor-pointer items-start gap-2 rounded-md border bg-background p-2 text-sm", modo === m.modo ? "border-primary" : "border-border")}>
                      <input type="radio" name="modo" value={m.modo} checked={modo === m.modo} onChange={() => setModo(m.modo)} className="mt-0.5" />
                      <span>
                        <span className="font-medium text-foreground">{m.titulo}</span>
                        <span className="block text-xs text-muted-foreground">{m.dica}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="rounded-md border border-border bg-muted/30 p-3" data-testid="aviso-personalizacao">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <SlidersHorizontal className="h-4 w-4" /> Personalização <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Cores, glitters, adicionais, nome e os demais campos que o cliente escolhe ficam na Personalização do produto.
                  {product ? "" : " Depois de criar o produto, você segue direto para ela."}
                </p>
                {product && (
                  <Link href={`/admin/produtos/${product.id}/personalizacao`} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                    Abrir a personalização deste produto
                  </Link>
                )}
              </div>

              {/* Entrega (onda 1b, item 4): sem efeito por produto hoje (COE-13); só a nota. */}
              <div className="rounded-md border border-border bg-muted/30 p-3" data-testid="nota-entrega">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <Truck className="h-4 w-4" /> Entrega
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Hoje a loja oferece todas as formas de envio ativas, escolhidas para a sacola inteira, e não por produto.
                  Por isso, a entrega não se marca aqui. As marcações por produto já gravadas ficam guardadas, sem efeito,
                  até essa regra mudar.
                </p>
              </div>
            </div>
          </div>

          {/* Descrição (2026-12-22): na página do produto e para os buscadores. */}
          <div>
            <label htmlFor="descricao" className="mb-1 flex items-baseline justify-between text-sm font-medium text-foreground">
              <span>
                Descrição <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
              </span>
              <span
                className={cn("text-xs font-normal", tamanhoDescricao > DESCRICAO_MAXIMA ? "text-destructive" : "text-muted-foreground")}
                data-testid="tamanho-descricao"
              >
                {tamanhoDescricao.toLocaleString("pt-BR")}/{DESCRICAO_MAXIMA.toLocaleString("pt-BR")}
              </span>
            </label>
            <textarea
              ref={descricaoRef}
              id="descricao"
              name="descricao"
              rows={5}
              defaultValue={product?.descricao ?? ""}
              onInput={(e) => setTamanhoDescricao(tamanhoDaDescricao(normalizarDescricao(e.currentTarget.value)))}
              aria-invalid={erros.descricao ? true : undefined}
              aria-describedby={erros.descricao ? "erro-descricao" : "dica-descricao"}
              className={classeEntrada(erros.descricao)}
            />
            <p id="dica-descricao" className="mt-1 text-xs text-muted-foreground">
              Aparece na página do produto. Texto simples: descreva a peça, os materiais e o que o cliente personaliza. Preço,
              prazo e entrega já aparecem na loja.
            </p>
            {iaDescricoes && (
              <SugestaoDeDescricao key={product?.id ?? "novo"} produtoId={product?.id ?? null} lerFormulario={valoresParaSugestao} aplicar={aplicarDescricao} />
            )}
            <MensagemDoCampo campo="descricao" erros={erros} />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading || preparando > 0}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {isLoading ? "Salvando..." : preparando > 0 ? "Preparando imagens..." : "Salvar"}
            </button>
          </div>
        </form>
        {editorIA && (() => {
          const p = previews.find((x) => x.id === editorIA)
          if (!p) return null
          return (
            <EditorDeFotoIA
              origem={{ src: p.src, file: p.isExisting ? null : p.file }}
              produtoId={product?.id ?? null}
              nomeDoProduto={product?.name ?? ""}
              situacao={product?.situacao ?? null}
              aoAdicionar={(v) => adicionarVersao(p.id, v)}
              aoFechar={() => setEditorIA(null)}
            />
          )
        })()}
    </Janela>
  )
}
