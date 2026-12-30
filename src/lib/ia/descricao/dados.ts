/**
 * Os dados que a sugestão de descrição envia ao modelo (docs/PROPOSTA-FERRAMENTAS-IA.md,
 * §4.1): um bloco de texto rotulado, montado no servidor, que a tela mostra igual em
 * "Dados usados". Função pura.
 *
 * Separa, como a Ana pediu, o produto base, a personalização (o que o cliente escolhe),
 * os adicionais opcionais e o que depende de outra escolha. Ficam de fora o preço, os
 * acréscimos, os prazos, o estoque, a situação, as fotos, os ids e qualquer dado de
 * cliente: só o necessário para descrever a peça (minimização; produtos novos,
 * rascunhos e instruções não são públicos).
 */
import type { Campo, Condicao, Configuracao, EscolhaDeLista, TipoBiblioteca } from "@/lib/montagem/configuracao"

/** Uma opção da biblioteca, como a tela da personalização a lê (só o que serve ao texto). */
export type OpcaoDaBiblioteca = { id: string; nome: string; tipo: string; ativa: boolean; disponivel: boolean }

export type EntradaDosDados = {
  nome: string
  categoria: string | null
  descricaoAtual: string | null
  /** A personalização salva do produto, ou o padrão da categoria no produto novo. */
  personalizacao: Configuracao | null
  opcoes: readonly OpcaoDaBiblioteca[]
  /** As opções da biblioteca vinculadas ao produto (ou ao padrão). */
  vinculos: ReadonlySet<string>
  /** As instruções adicionais, já conferidas (podem trazer fatos da peça). */
  instrucoes: string | null
}

/**
 * Os fatos gerais da loja, confirmados pela Ana em 2026-12-30. São contexto: o texto
 * não precisa repetir todos em toda descrição (as instruções do modelo pedem o mesmo).
 */
export const FATOS_DA_LOJA = [
  "Os produtos são confeccionados artesanalmente.",
  "Os produtos são personalizados sob encomenda.",
  "As personalizações são escolhidas conforme as opções disponíveis para cada produto.",
  "Pequenas variações entre peças podem ocorrer devido ao processo artesanal.",
] as const

/** Quantos exemplos de opções vão por campo: o texto não deve virar uma lista. */
export const EXEMPLOS_POR_CAMPO = 3

const NOME_DO_TIPO: Record<TipoBiblioteca, string> = {
  color: "cores",
  glitter: "glitter",
  tassel_color: "cores de tassel",
  extra: "adicionais",
  material: "materiais",
}

const aspas = (t: string) => `“${t.trim()}”`
const limpar = (t: string | undefined | null, max: number) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, max)

function nomeDoItem(item: EscolhaDeLista, opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>): string {
  return limpar(item.rotulo, 80) || limpar(item.material ? opcoes.get(item.material)?.nome : "", 80)
}

/** Os nomes que uma condição cita (itens de lista ou opções da biblioteca do campo de origem). */
function nomesDasEscolhas(ids: readonly string[] | undefined, origem: Campo | undefined, opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>): string[] {
  if (!ids?.length || !origem || origem.tipo !== "escolha") return []
  const lista = "lista" in origem.origem ? origem.origem.lista : null
  return ids
    .map((id) => {
      if (!lista) return limpar(opcoes.get(id)?.nome, 80)
      const item = lista.find((i) => i.id === id)
      return item ? nomeDoItem(item, opcoes) : ""
    })
    .filter(Boolean)
}

function frasesDaCondicao(c: Condicao | undefined, campos: readonly Campo[], opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>): string | null {
  if (!c) return null
  const origem = campos.find((x) => x.id === c.campo)
  if (!origem) return null
  const rotulo = aspas(limpar(origem.rotulo, 60))
  const nomes = nomesDasEscolhas(c.escolhas, origem, opcoes).map(aspas).join(" ou ")
  switch (c.operador) {
    case "preenchido": return `só aparece quando ${rotulo} é preenchido`
    case "vazio": return `só aparece quando ${rotulo} fica vazio`
    case "inclui": return nomes ? `só aparece quando ${rotulo} inclui ${nomes}` : `depende da escolha em ${rotulo}`
    case "nao_inclui": return nomes ? `só aparece quando ${rotulo} não inclui ${nomes}` : `depende da escolha em ${rotulo}`
    default: return `depende da escolha em ${rotulo}`
  }
}

function quantidade(min: number, max: number | null): string {
  if (min <= 0) return max === 1 ? "opcional, até 1" : max ? `opcional, até ${max}` : "opcional"
  if (max === min) return min === 1 ? "obrigatória, 1 escolha" : `obrigatória, ${min} escolhas`
  return max ? `obrigatória, de ${min} a ${max}` : `obrigatória, ao menos ${min}`
}

/**
 * As escolhas que a loja de fato oferece num campo, pela regra do motor da loja
 * (src/lib/montagem/motor.ts, escolhasDoCampo): da biblioteca, as opções ativas
 * vinculadas ao produto; da lista, os itens ativos cujo material, se houver, está
 * ativo. Sem nenhuma, o campo não se aplica na loja e fica fora dos dados.
 */
function escolhasAplicaveis(campo: Extract<Campo, { tipo: "escolha" }>, e: EntradaDosDados, opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>) {
  if ("lista" in campo.origem) {
    return campo.origem.lista
      .filter((i) => i.ativo && (!i.material || opcoes.get(i.material)?.ativa === true))
      .map((i) => ({ nome: nomeDoItem(i, opcoes), disponivel: i.material ? opcoes.get(i.material)?.disponivel !== false : true, condicionada: !!i.condicao }))
      .filter((x) => x.nome)
  }
  const tipo = campo.origem.biblioteca
  return e.opcoes
    .filter((o) => o.tipo === tipo && o.ativa && e.vinculos.has(o.id))
    .map((o) => ({ nome: limpar(o.nome, 60), disponivel: o.disponivel, condicionada: false }))
    .filter((x) => x.nome)
}

/** Os exemplos: as com estoque e sem condição primeiro, no máximo EXEMPLOS_POR_CAMPO, sem preço nem contagem. */
function exemplos(campo: Extract<Campo, { tipo: "escolha" }>, e: EntradaDosDados, opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>): string[] {
  return escolhasAplicaveis(campo, e, opcoes)
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => Number(b.disponivel) - Number(a.disponivel) || Number(a.condicionada) - Number(b.condicionada) || a.i - b.i)
    .map((x) => x.nome)
    .slice(0, EXEMPLOS_POR_CAMPO)
}

function linhaDoCampo(campo: Campo, e: EntradaDosDados, opcoes: ReadonlyMap<string, OpcaoDaBiblioteca>, campos: readonly Campo[]): string {
  const partes: string[] = []
  if (campo.tipo === "texto") {
    partes.push(`texto ${campo.obrigatorio ? "obrigatório" : "opcional"}, até ${campo.limite} caracteres`)
  } else {
    const origem = "lista" in campo.origem ? "lista própria" : NOME_DO_TIPO[campo.origem.biblioteca] ?? "opções"
    partes.push(`escolha ${quantidade(campo.min, campo.max)} (${origem})`)
    const ex = exemplos(campo, e, opcoes)
    if (ex.length) partes.push(`exemplos de opções, não todas: ${ex.join(", ")}`)
  }
  const ajuda = limpar(campo.ajuda, 200)
  if (ajuda) partes.push(`orientação ao cliente: ${aspas(ajuda)}`)
  const condicao = frasesDaCondicao(campo.condicao, campos, opcoes)
  if (condicao) partes.push(condicao)
  return `- ${aspas(limpar(campo.rotulo, 60))}: ${partes.join("; ")}.`
}

/**
 * Os campos que a loja aplica (ativos e, nos de escolha, com ao menos uma opção
 * oferecida), separados entre a personalização e os adicionais. Usado pelos dados e
 * pelo texto do simulado.
 */
export function camposAplicaveis(e: EntradaDosDados): { personalizacao: Campo[]; adicionais: Campo[] } {
  const opcoes = new Map(e.opcoes.map((o) => [o.id, o]))
  const campos = (e.personalizacao?.campos ?? [])
    .filter((c) => c.ativo && (c.tipo === "texto" || escolhasAplicaveis(c, e, opcoes).length > 0))
    .slice(0, 30)
  const ehAdicional = (c: Campo) => c.tipo === "escolha" && "biblioteca" in c.origem && c.origem.biblioteca === "extra"
  return { personalizacao: campos.filter((c) => !ehAdicional(c)), adicionais: campos.filter(ehAdicional) }
}

export type Dados = {
  /** O bloco enviado ao modelo (e mostrado em "Dados usados"). */
  texto: string
  /** Um resumo para a tela, antes de abrir "Dados usados". */
  resumo: { campos: number; adicionais: number; descricaoAtual: boolean; instrucoes: boolean; personalizacao: boolean }
}

export function montarDados(e: EntradaDosDados): Dados {
  const opcoes = new Map(e.opcoes.map((o) => [o.id, o]))
  // Só os campos que a loja aplica: ativos e, nos de escolha, com ao menos uma opção oferecida.
  const { personalizacao: daPersonalizacao, adicionais } = camposAplicaveis(e)
  const campos = [...daPersonalizacao, ...adicionais]
  const descricaoAtual = (e.descricaoAtual ?? "").trim()

  const linhas: string[] = []
  linhas.push("PRODUTO BASE")
  linhas.push(`- Nome: ${limpar(e.nome, 120)}`)
  if (e.categoria) linhas.push(`- Categoria: ${limpar(e.categoria, 80)}`)
  linhas.push(descricaoAtual ? `- Descrição atual, escrita pela administração:\n${descricaoAtual}` : "- Descrição atual: nenhuma")
  linhas.push("")
  linhas.push("FATOS GERAIS DA LOJA (contexto; use só quando ajudar, sem repetir fórmulas)")
  for (const f of FATOS_DA_LOJA) linhas.push(`- ${f}`)
  linhas.push("")
  if (daPersonalizacao.length) {
    linhas.push("PERSONALIZAÇÃO (o cliente escolhe; nada disto vem incluído por padrão)")
    for (const c of daPersonalizacao) linhas.push(linhaDoCampo(c, e, opcoes, campos))
  } else {
    linhas.push("PERSONALIZAÇÃO: nenhuma configurada")
  }
  if (adicionais.length) {
    linhas.push("")
    linhas.push("ADICIONAIS OPCIONAIS (o cliente pode acrescentar; não vêm com o produto)")
    for (const c of adicionais) linhas.push(linhaDoCampo(c, e, opcoes, campos))
  }
  if (e.instrucoes) {
    linhas.push("")
    linhas.push("INSTRUÇÕES DA ADMINISTRAÇÃO (podem trazer fatos da peça e orientações de tom, estilo e extensão)")
    linhas.push(`<<<\n${e.instrucoes}\n>>>`)
  }
  return {
    texto: linhas.join("\n"),
    resumo: { campos: daPersonalizacao.length, adicionais: adicionais.length, descricaoAtual: !!descricaoAtual, instrucoes: !!e.instrucoes, personalizacao: campos.length > 0 },
  }
}
