/**
 * Configuração da personalização de um produto (bloco F; docs/PROPOSTA-PERSONALIZACAO.md
 * §5.2 e §5.3): o documento `products.personalizacao`.
 *
 * `problemasDaConfiguracao` é o ESPELHO de `public.personalizacao_problemas` (migration
 * 20261222000000): mesmos códigos, mesmas regras. Os casos de
 * tests/fixtures/personalizacao/ rodam nos dois (`pnpm test` e
 * `node tests/compat/personalizacao-paridade.mjs`). Mudou uma regra aqui, muda lá.
 *
 * Códigos: "documento", "tamanho", "formato", "versao", "campos_demais", "id_repetido",
 * "legado_repetido" e, por campo (i) ou escolha de lista (i.j), "<código>@<onde>".
 */

export const FORMATO = 1

export const LIMITES = {
  campos: 30,
  lista: 100,
  rotulo: 60,
  ajuda: 200,
  texto: 200,
  quantidade: 100,
  documento: 65536,
} as const

export const TIPOS_BIBLIOTECA = ["color", "glitter", "tassel_color", "extra", "material"] as const
export type TipoBiblioteca = (typeof TIPOS_BIBLIOTECA)[number]

export const LEGADOS = ["cores", "glitter", "cor_tassel", "nome", "adicionais"] as const
export type Legado = (typeof LEGADOS)[number]

export const OPERADORES = ["preenchido", "vazio", "inclui", "nao_inclui"] as const
export type Operador = (typeof OPERADORES)[number]

export interface Condicao {
  campo: string
  operador: Operador
  escolhas?: string[]
}

export interface EscolhaDeLista {
  id: string
  rotulo?: string
  /** Opção da biblioteca que dá o estoque (e, sem rótulo ou preço, o nome e o preço). */
  material?: string
  preco?: number
  ativo: boolean
  condicao?: Condicao
}

interface CampoBase {
  id: string
  rotulo: string
  ajuda?: string
  ativo: boolean
  condicao?: Condicao
  legado?: Legado
}

export interface CampoTexto extends CampoBase {
  tipo: "texto"
  obrigatorio: boolean
  limite: number
  preco: number
}

export interface CampoEscolha extends CampoBase {
  tipo: "escolha"
  origem: { biblioteca: TipoBiblioteca } | { lista: EscolhaDeLista[] }
  min: number
  max: number | null
}

export type Campo = CampoTexto | CampoEscolha

export interface Configuracao {
  formato: typeof FORMATO
  versao: number
  campos: Campo[]
}

/** id da opção → tipo, para toda a biblioteca (inclusive inativas). */
export type TiposDaBiblioteca = ReadonlyMap<string, string>

// ---------------------------------------------------------------------------
// Peças puras (as mesmas de public.personalizacao_inteiro, _preco, _texto, _uuid)
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** Controles C0 (e o nulo), DEL, C1 e os separadores de linha Unicode. */
const CONTROLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/
const PRECO = /^\d+(\.\d{1,2})?$/

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

export function ehInteiro(v: unknown, minimo: number, maximo: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= minimo && v <= maximo
}

/** Preço em reais: de 0 a 99.999,99, com no máximo 2 casas (pela escrita decimal, sem erro de ponto flutuante). */
export function ehPreco(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 99999.99 && PRECO.test(String(Math.abs(v)))
}

/** Quantidade de caracteres Unicode (como char_length no Postgres). */
export const caracteres = (s: string) => [...s].length
/** Sem os espaços (U+0020) das pontas, como btrim(s, ' '). */
export const semEspacosNasPontas = (s: string) => s.replace(/^ +| +$/g, "")

/** Texto de uma linha: até `maximo` caracteres, pelo menos `minimo` sem os espaços das pontas, sem controles. */
export function ehTexto(v: unknown, minimo: number, maximo: number): v is string {
  return (
    typeof v === "string" &&
    caracteres(v) <= maximo &&
    caracteres(semEspacosNasPontas(v)) >= minimo &&
    !CONTROLE.test(v)
  )
}

export const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v)

/** Tamanho do documento como `length(jsonb::text)` no Postgres (", " e ": " entre os itens). */
export function tamanhoComoNoBanco(v: unknown): number {
  if (v === null) return 4
  if (typeof v === "boolean") return v ? 4 : 5
  if (typeof v === "number") return String(v).length
  if (typeof v === "string") return caracteres(JSON.stringify(v))
  if (Array.isArray(v)) return 2 + v.reduce<number>((s, x) => s + tamanhoComoNoBanco(x), 0) + Math.max(0, v.length - 1) * 2
  if (ehObjeto(v)) {
    const chaves = Object.keys(v)
    return 2 + chaves.reduce((s, k) => s + caracteres(JSON.stringify(k)) + 2 + tamanhoComoNoBanco(v[k]), 0) + Math.max(0, chaves.length - 1) * 2
  }
  return 0
}

// ---------------------------------------------------------------------------
// Validação (espelho de public.personalizacao_problemas e _condicao_problemas)
// ---------------------------------------------------------------------------

type Visto = { tipo: "texto" | "escolha"; biblioteca: unknown; lista: string[] | null }

const CHAVES_COMUNS = ["id", "tipo", "rotulo", "ajuda", "ativo", "condicao", "legado"]
const CHAVES_TEXTO = ["obrigatorio", "limite", "preco"]
const CHAVES_ESCOLHA = ["origem", "min", "max"]
const CHAVES_ESCOLHA_DE_LISTA = ["id", "rotulo", "material", "preco", "ativo", "condicao"]
const TIPOS_DE_MATERIAL = new Set<string>(TIPOS_BIBLIOTECA)

function problemasDaCondicao(cond: unknown, vistos: Map<string, Visto>, onde: string, tipos: TiposDaBiblioteca): string[] {
  if (
    !ehObjeto(cond) ||
    Object.keys(cond).some((k) => !["campo", "operador", "escolhas"].includes(k)) ||
    !("campo" in cond) ||
    !("operador" in cond)
  ) {
    return [`condicao@${onde}`]
  }
  const p: string[] = []
  const op = typeof cond.operador === "string" && (OPERADORES as readonly string[]).includes(cond.operador) ? cond.operador : null
  if (op === null) p.push(`condicao_operador@${onde}`)

  const ref = typeof cond.campo === "string" ? vistos.get(cond.campo) ?? null : null
  if (ref === null) p.push(`condicao_campo@${onde}`)

  if (op === "inclui" || op === "nao_inclui") {
    const escolhas = cond.escolhas
    if (
      !Array.isArray(escolhas) ||
      escolhas.length < 1 ||
      escolhas.length > LIMITES.lista ||
      escolhas.some((x) => !ehUuid(x)) ||
      new Set(escolhas).size !== escolhas.length
    ) {
      p.push(`condicao_escolhas@${onde}`)
    } else if (ref !== null) {
      if (ref.tipo !== "escolha") p.push(`condicao_tipo@${onde}`)
      else if (ref.lista !== null) {
        if (escolhas.some((x) => !ref.lista!.includes(x as string))) p.push(`condicao_escolha@${onde}`)
      } else if (typeof ref.biblioteca === "string") {
        if (escolhas.some((x) => tipos.get(x as string) !== ref.biblioteca)) p.push(`condicao_escolha@${onde}`)
      } else {
        p.push(`condicao_escolha@${onde}`)
      }
    }
  } else if ("escolhas" in cond) {
    p.push(`condicao_escolhas@${onde}`)
  }
  return p
}

/**
 * Problemas de uma configuração (vazio = válida). `tipos` é a biblioteca inteira
 * (id → tipo), para conferir materiais e escolhas citadas em condições.
 */
export function problemasDaConfiguracao(doc: unknown, tipos: TiposDaBiblioteca): string[] {
  if (!ehObjeto(doc)) return ["documento"]
  if (
    Object.keys(doc).some((k) => !["formato", "versao", "campos"].includes(k)) ||
    !("formato" in doc && "versao" in doc && "campos" in doc) ||
    !Array.isArray(doc.campos)
  ) {
    return ["documento"]
  }
  const p: string[] = []
  if (tamanhoComoNoBanco(doc) > LIMITES.documento) p.push("tamanho")
  if (doc.formato !== FORMATO) p.push("formato")
  if (!ehInteiro(doc.versao, 1, 2147483647)) p.push("versao")
  const campos = doc.campos as unknown[]
  if (campos.length > LIMITES.campos) return [...p, "campos_demais"]

  const ids: string[] = []
  const legados: string[] = []
  const vistos = new Map<string, Visto>()

  campos.forEach((c, i) => {
    if (!ehObjeto(c)) {
      p.push(`campo@${i}`)
      return
    }
    const tipo = c.tipo === "texto" || c.tipo === "escolha" ? c.tipo : null
    if (tipo === null) p.push(`tipo@${i}`)

    const chaves = [...CHAVES_COMUNS, ...(tipo === "texto" ? CHAVES_TEXTO : tipo === "escolha" ? CHAVES_ESCOLHA : [])]
    if (Object.keys(c).some((k) => !chaves.includes(k))) p.push(`campo@${i}`)

    if (ehUuid(c.id)) ids.push(c.id)
    else p.push(`id@${i}`)
    if (!ehTexto(c.rotulo, 1, LIMITES.rotulo)) p.push(`rotulo@${i}`)
    if ("ajuda" in c && !ehTexto(c.ajuda, 0, LIMITES.ajuda)) p.push(`ajuda@${i}`)
    if (typeof c.ativo !== "boolean") p.push(`ativo@${i}`)

    if ("legado" in c) {
      if (
        typeof c.legado !== "string" ||
        !(LEGADOS as readonly string[]).includes(c.legado) ||
        (c.legado === "nome") !== (tipo === "texto") ||
        tipo === null
      ) {
        p.push(`legado@${i}`)
      } else {
        legados.push(c.legado)
      }
    }

    let listaIds: string[] | null = null
    let origem: unknown = undefined
    if (tipo === "texto") {
      if (typeof c.obrigatorio !== "boolean") p.push(`obrigatorio@${i}`)
      if (!ehInteiro(c.limite, 1, LIMITES.texto)) p.push(`limite@${i}`)
      if (!ehPreco(c.preco)) p.push(`preco@${i}`)
    } else if (tipo === "escolha") {
      let min: number | null = ehInteiro(c.min, 0, LIMITES.quantidade) ? c.min : null
      if (min === null) p.push(`min@${i}`)
      if (!("max" in c) || !(c.max === null || (ehInteiro(c.max, 1, LIMITES.quantidade) && (min === null || c.max >= min)))) {
        p.push(`max@${i}`)
      }
      origem = c.origem
      if (!ehObjeto(origem) || Object.keys(origem).length !== 1 || !("biblioteca" in origem || "lista" in origem)) {
        p.push(`origem@${i}`)
      } else if ("biblioteca" in origem) {
        if (typeof origem.biblioteca !== "string" || !TIPOS_DE_MATERIAL.has(origem.biblioteca)) p.push(`biblioteca@${i}`)
      } else if (!Array.isArray(origem.lista) || origem.lista.length < 1 || origem.lista.length > LIMITES.lista) {
        p.push(`lista@${i}`)
      } else {
        listaIds = []
        if (min !== null && min > origem.lista.length) p.push(`min@${i}`)
        origem.lista.forEach((e: unknown, j: number) => {
          const onde = `${i}.${j}`
          if (!ehObjeto(e)) {
            p.push(`escolha@${onde}`)
            return
          }
          if (Object.keys(e).some((k) => !CHAVES_ESCOLHA_DE_LISTA.includes(k))) p.push(`escolha@${onde}`)
          if (ehUuid(e.id)) {
            ids.push(e.id)
            listaIds!.push(e.id)
          } else {
            p.push(`escolha_id@${onde}`)
          }
          if ("rotulo" in e && !ehTexto(e.rotulo, 1, LIMITES.rotulo)) p.push(`escolha_rotulo@${onde}`)
          if ("material" in e && !(ehUuid(e.material) && TIPOS_DE_MATERIAL.has(tipos.get(e.material) ?? ""))) {
            p.push(`material@${onde}`)
          }
          if ("preco" in e && !ehPreco(e.preco)) p.push(`escolha_preco@${onde}`)
          if (typeof e.ativo !== "boolean") p.push(`escolha_ativo@${onde}`)
          if (!("rotulo" in e) && !("material" in e)) p.push(`escolha_sem_rotulo@${onde}`)
          if (!("preco" in e) && !("material" in e)) p.push(`escolha_sem_preco@${onde}`)
          if ("condicao" in e) p.push(...problemasDaCondicao(e.condicao, vistos, onde, tipos))
        })
        min = null
      }
    }

    if ("condicao" in c) p.push(...problemasDaCondicao(c.condicao, vistos, String(i), tipos))

    if (ehUuid(c.id) && tipo !== null) {
      vistos.set(c.id, {
        tipo,
        biblioteca: tipo === "escolha" && ehObjeto(origem) ? origem.biblioteca : undefined,
        lista: listaIds,
      })
    }
  })

  if (new Set(ids).size !== ids.length) p.push("id_repetido")
  if (new Set(legados).size !== legados.length) p.push("legado_repetido")
  return p
}

/** A configuração, se válida (para o motor). Inválida ou de formato desconhecido: null. */
export function configuracaoValida(doc: unknown, tipos: TiposDaBiblioteca): Configuracao | null {
  return problemasDaConfiguracao(doc, tipos).length === 0 ? (doc as Configuracao) : null
}
