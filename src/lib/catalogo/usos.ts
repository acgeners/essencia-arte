/**
 * "Onde é usada" (onda 1b, item 8): os usos de cada opção, como dados, e não mais
 * como frases que a tela interpretava pelo começo do texto ("condição...",
 * "forma de envio..."). Fontes:
 *   - os vínculos (as opções que um produto oferece num campo da biblioteca);
 *   - o índice de referências do banco (material de uma opção de lista; condição),
 *     o mesmo que impede excluir ou desvincular.
 *
 * Para a confirmação de desativar, calcula também o que muda na loja em cada
 * produto, pela MESMA regra dos avisos do editor (avisosDaConfiguracao): campo
 * obrigatório que fica sem opção, ou com menos opções que o mínimo, e campo
 * opcional que some.
 */
import { configuracaoValida } from "@/lib/montagem/configuracao"
import { avisosDaConfiguracao, tiposDasOpcoes, type OpcaoDoPainel } from "@/lib/montagem/editor"

export type TipoDeUso = "campo" | "material" | "condicao" | "sem_campo" | "envio" | "embalagem"

export type Uso = {
  tipo: TipoDeUso
  /** Nome do campo (campo, material, condição). */
  campo?: string
  /** Opções de lista que usam o material. */
  escolhas?: string[]
}

export type UsoNoProduto = {
  produtoId: string
  produto: string
  categoria: string | null
  /** Onda 3: fora da loja (rascunho ou arquivado), a tela indica. */
  situacao?: string
  usos: Uso[]
  /** O que muda na loja se a opção for desativada (mensagens do editor, por campo). */
  aoDesativar: string[]
  /** Onda 4: o uso é do padrão de uma categoria (o link vai para o editor do padrão). */
  padrao?: { categoria: string }
}

export type UsosDasOpcoes = Record<string, UsoNoProduto[]>

export type LinhasDosUsos = {
  refs: { produto: string; opcao: string; uso: string; campo: string }[]
  produtos: { id: string; name: string; personalizacao: unknown; categoria: string | null; situacao?: string }[]
  vinculos: { product_id: string; option_id: string }[]
  opcoes: OpcaoDoPainel[]
  /** Onda 4: os padrões das categorias (vínculos e referências próprias). */
  padroes?: { categoria: string; nome: string; personalizacao: unknown; vinculos: string[]; refs: { opcao: string; uso: string; campo: string }[] }[]
}

type CampoLido = { id: string; rotulo: string; origem?: { biblioteca?: string; lista?: { id: string; rotulo?: string; material?: string }[] } }

/** Usos com efeito na loja (os que a desativação mexe). Envio e embalagem não têm efeito por produto. */
export const temEfeitoNaLoja = (u: Uso) => u.tipo === "campo" || u.tipo === "material" || u.tipo === "condicao"
/**
 * Onda 4: os usos de produtos e os de padrões de categoria, separados. O padrão não é
 * produto: não entra nas contagens de produtos nem no "some da loja" (só os produtos
 * que o seguem, que já aparecem como produtos). Um padrão sem seguidores aparece
 * aqui do mesmo jeito.
 */
export function separarUsos(lista: UsoNoProduto[]): { produtos: UsoNoProduto[]; padroes: UsoNoProduto[] } {
  return { produtos: lista.filter((u) => !u.padrao), padroes: lista.filter((u) => !!u.padrao) }
}
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
/** "em N produtos" e "no padrão de K categorias", na ordem e só o que houver (depois de "Usada"). */
export function textoDaContagem(lista: UsoNoProduto[]): string {
  const { produtos, padroes } = separarUsos(lista)
  return [produtos.length > 0 || padroes.length === 0 ? `em ${plural(produtos.length, "produto", "produtos")}` : null,
    padroes.length > 0 ? `no padrão de ${plural(padroes.length, "categoria", "categorias")}` : null].filter(Boolean).join(" e ")
}

/** A opção está numa condição deste produto: não pode ser desmarcada dele (o banco recusa). */
export const protegidaPorCondicao = (p: UsoNoProduto) => p.usos.some((u) => u.tipo === "condicao")

export function descreverUso(u: Uso): string {
  switch (u.tipo) {
    case "campo": return `opção do campo "${u.campo}"`
    case "material": return `material de ${(u.escolhas ?? []).map((e) => `"${e}"`).join(", ") || "uma opção"} no campo "${u.campo}"`
    case "condicao": return `condição no campo "${u.campo}"`
    case "sem_campo": return "marcada, mas sem campo deste tipo (não aparece na loja)"
    case "envio": return "forma de envio (sem efeito por produto)"
    case "embalagem": return "embalagem (fora da loja)"
  }
}

const chave = (u: Uso) => `${u.tipo}|${u.campo ?? ""}|${(u.escolhas ?? []).join(",")}`

export function montarUsos(l: LinhasDosUsos): UsosDasOpcoes {
  const tipoDe = new Map(l.opcoes.map((o) => [o.id, o.type]))
  const tipos = tiposDasOpcoes(l.opcoes)
  const produto = new Map(l.produtos.map((p) => [p.id, p]))
  const campos = (id: string): CampoLido[] => ((produto.get(id)?.personalizacao as { campos?: CampoLido[] } | null)?.campos ?? [])
  const vinculosDe = new Map<string, Set<string>>()
  for (const v of l.vinculos) {
    if (!vinculosDe.has(v.product_id)) vinculosDe.set(v.product_id, new Set())
    vinculosDe.get(v.product_id)!.add(v.option_id)
  }

  const usos = new Map<string, Map<string, Map<string, Uso>>>()
  const anotar = (opcao: string, produtoId: string, uso: Uso) => {
    if (!usos.has(opcao)) usos.set(opcao, new Map())
    const m = usos.get(opcao)!
    if (!m.has(produtoId)) m.set(produtoId, new Map())
    m.get(produtoId)!.set(chave(uso), uso)
  }

  for (const v of l.vinculos) {
    const tipo = tipoDe.get(v.option_id)
    if (tipo === "shipping") { anotar(v.option_id, v.product_id, { tipo: "envio" }); continue }
    if (tipo === "packaging") { anotar(v.option_id, v.product_id, { tipo: "embalagem" }); continue }
    const queUsam = campos(v.product_id).filter((c) => c.origem?.biblioteca === tipo)
    if (queUsam.length === 0) anotar(v.option_id, v.product_id, { tipo: "sem_campo" })
    for (const c of queUsam) anotar(v.option_id, v.product_id, { tipo: "campo", campo: c.rotulo })
  }
  for (const r of l.refs) {
    const c = campos(r.produto).find((x) => x.id === r.campo)
    const nome = c?.rotulo ?? "(campo)"
    if (r.uso === "material") {
      const escolhas = (c?.origem?.lista ?? []).filter((e) => e.material === r.opcao).map((e) => e.rotulo || "sem nome próprio")
      anotar(r.opcao, r.produto, { tipo: "material", campo: nome, escolhas })
    } else {
      anotar(r.opcao, r.produto, { tipo: "condicao", campo: nome })
    }
  }

  /**
   * O que muda na loja deste produto sem a opção (a regra dos avisos do editor).
   * Compara a identidade estruturada de cada aviso (`chave`), e não o texto: o aviso
   * de condição tem o mesmo texto com uma ou com várias opções citadas desativadas,
   * e desativar mais uma muda a loja (onda 1b, revisão). Inclui os avisos das opções
   * de lista (condição de uma opção), além dos de campo.
   */
  function aoDesativar(opcao: string, produtoId: string): string[] {
    const config = configuracaoValida(produto.get(produtoId)?.personalizacao, tipos)
    if (!config) return []
    const vinculos = vinculosDe.get(produtoId) ?? new Set<string>()
    const identidade = (a: { campo: string | null; escolha: string | null; mensagem: string; chave?: string }) =>
      a.chave ?? `${a.campo}|${a.escolha}|${a.mensagem}`
    const antes = new Set(avisosDaConfiguracao(config, l.opcoes, vinculos).map(identidade))
    const sem = l.opcoes.map((o) => (o.id === opcao ? { ...o, is_active: false } : o))
    const nomeDaOpcao = (id: string) => l.opcoes.find((o) => o.id === id)?.name ?? "?"
    return avisosDaConfiguracao(config, sem, vinculos)
      .filter((a) => !antes.has(identidade(a)))
      .map((a) => {
        const campo = config.campos.find((c) => c.id === a.campo)
        if (!a.escolha) return `Campo "${campo?.rotulo ?? "?"}": ${a.mensagem}`
        const e = campo?.tipo === "escolha" && "lista" in campo.origem ? campo.origem.lista.find((x) => x.id === a.escolha) : undefined
        const nomeDaEscolha = e?.rotulo || (e?.material ? nomeDaOpcao(e.material) : "?")
        return `Opção "${nomeDaEscolha}" do campo "${campo?.rotulo ?? "?"}": ${a.mensagem}`
      })
  }

  // Onda 4: os padrões, como "produtos" à parte (sem efeito direto na loja: os
  // seguidores aparecem como produtos, com os avisos deles).
  const chaveDoPadrao = (categoria: string) => `padrao:${categoria}`
  const padroes = new Map((l.padroes ?? []).map((p) => [chaveDoPadrao(p.categoria), p]))
  for (const p of l.padroes ?? []) {
    const camposDoPadrao = ((p.personalizacao as { campos?: CampoLido[] } | null)?.campos ?? [])
    const id = chaveDoPadrao(p.categoria)
    for (const opcao of p.vinculos) {
      const tipo = tipoDe.get(opcao)
      const queUsam = camposDoPadrao.filter((c) => c.origem?.biblioteca === tipo)
      if (queUsam.length === 0) anotar(opcao, id, { tipo: "sem_campo" })
      for (const c of queUsam) anotar(opcao, id, { tipo: "campo", campo: c.rotulo })
    }
    for (const r of p.refs) {
      const c = camposDoPadrao.find((x) => x.id === r.campo)
      const nome = c?.rotulo ?? "(campo)"
      if (r.uso === "material") {
        const escolhas = (c?.origem?.lista ?? []).filter((e) => e.material === r.opcao).map((e) => e.rotulo || "sem nome próprio")
        anotar(r.opcao, id, { tipo: "material", campo: nome, escolhas })
      } else {
        anotar(r.opcao, id, { tipo: "condicao", campo: nome })
      }
    }
  }

  return Object.fromEntries(
    [...usos.entries()].map(([opcao, m]) => [
      opcao,
      [...m.entries()]
        .map(([id, u]) => {
          const lista = [...u.values()]
          const doPadrao = padroes.get(id)
          if (doPadrao) {
            return { produtoId: id, produto: "Padrão da categoria", categoria: doPadrao.nome, usos: lista, aoDesativar: [], padrao: { categoria: doPadrao.categoria } }
          }
          return {
            produtoId: id,
            produto: produto.get(id)?.name ?? "(produto)",
            categoria: produto.get(id)?.categoria ?? null,
            situacao: produto.get(id)?.situacao,
            usos: lista,
            aoDesativar: lista.some((x) => x.tipo === "campo" || x.tipo === "material") ? aoDesativar(opcao, id) : [],
          }
        })
        .sort((a, b) => (a.categoria ?? "").localeCompare(b.categoria ?? "") || a.produto.localeCompare(b.produto)),
    ])
  )
}

/** Produtos agrupados por categoria e, dentro dela, pelos mesmos usos (menos repetição na tela). */
export function agruparUsos(lista: UsoNoProduto[]): { categoria: string; grupos: { produtos: UsoNoProduto[]; usos: Uso[] }[] }[] {
  const porCategoria = new Map<string, UsoNoProduto[]>()
  for (const p of lista) {
    const c = p.categoria ?? "Sem categoria"
    if (!porCategoria.has(c)) porCategoria.set(c, [])
    porCategoria.get(c)!.push(p)
  }
  return [...porCategoria.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([categoria, produtos]) => {
      const grupos = new Map<string, { produtos: UsoNoProduto[]; usos: Uso[] }>()
      for (const p of produtos) {
        const k = p.usos.map(chave).sort().join(";")
        if (!grupos.has(k)) grupos.set(k, { produtos: [], usos: p.usos })
        grupos.get(k)!.produtos.push(p)
      }
      return { categoria, grupos: [...grupos.values()] }
    })
}
