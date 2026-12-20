/**
 * Padrão de personalização por categoria (onda 4; docs/MELHORIAS-PAINEL.md §9).
 *
 * O padrão vive na categoria; cada produto que o segue guarda a própria cópia
 * derivada (a configuração do padrão com os ids trocados pelo mapa do produto:
 * id do padrão → id do produto). A loja, a sacola e o pedido continuam lendo o
 * produto.
 *
 *   - `remapearConfiguracao` e `problemasDoMapa` são o ESPELHO de
 *     public.personalizacao_remapeada e public.padrao_mapa_problemas (migration
 *     20261227000000): mesmos resultados. Os casos de tests/fixtures/padrao/ rodam
 *     nos dois (`pnpm test` e `node tests/compat/padroes-paridade.mjs`);
 *   - `casarComPadrao` calcula o mapa da adoção. Preserva o id do produto só com
 *     equivalência inequívoca, nesta ordem:
 *       1. o mesmo id, com o mesmo tipo (o produto veio do padrão);
 *       2. a marca da configuração inicial (`legado`), com o mesmo tipo;
 *       3. o mesmo tipo, a mesma origem e o mesmo nome (sem diferença de maiúsculas
 *          e espaços), único dos dois lados.
 *     Nas escolhas de uma lista casada: o mesmo id, ou o nome e o material juntos
 *     (sem material, o nome), únicos dos dois lados. Nome igual com tipo, origem
 *     ou material diferente não casa; dois candidatos com a mesma assinatura não
 *     casam (ambíguo, e a prévia diz qual). Um id do padrão que o produto já usa
 *     para outra coisa ganha um id novo (colisão). O resultado sempre passa em
 *     `problemasDoMapa`;
 *   - a prévia da adoção (campos mantidos, alterados, novos e removidos) e o efeito
 *     de uma gravação do padrão em cada seguidor.
 *
 * A sacola guarda as respostas pelo id do campo e da escolha de lista: com os ids
 * preservados e o conteúdo igual, a peça guardada continua válida; uma mudança de
 * conteúdo (preço, obrigatoriedade, limite, opções) segue as regras de sempre do
 * motor (src/lib/montagem/motor.ts).
 */

import { formatBRL } from "@/lib/format"
import { ehUuid, TIPOS_BIBLIOTECA, type Campo, type Condicao, type Configuracao, type EscolhaDeLista } from "@/lib/montagem/configuracao"
import { novoId } from "@/lib/montagem/editor"

/** id do padrão → id do produto. O que não está no mapa fica igual. */
export type Mapa = Record<string, string>

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const copia = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

// ---------------------------------------------------------------------------
// Remapeamento (espelho de public.personalizacao_remapeada)
// ---------------------------------------------------------------------------

const remapearId = (v: unknown, mapa: Mapa): unknown => (typeof v === "string" && Object.hasOwn(mapa, v) ? mapa[v] : v)

function remapearCondicao(cond: unknown, mapa: Mapa): unknown {
  if (!ehObjeto(cond)) return cond
  return {
    ...cond,
    ...("campo" in cond ? { campo: remapearId(cond.campo, mapa) } : {}),
    ...(Array.isArray(cond.escolhas) ? { escolhas: cond.escolhas.map((x) => remapearId(x, mapa)) } : {}),
  }
}

/** A configuração com os ids trocados (campos, escolhas de lista e condições). A versão fica a mesma. */
export function remapearConfiguracao<T extends Configuracao>(config: T, mapa: Mapa): T {
  if (!ehObjeto(config) || !Array.isArray(config.campos)) return config
  const campos = (config.campos as unknown[]).map((c) => {
    if (!ehObjeto(c)) return c
    let n: Record<string, unknown> = { ...c }
    if ("id" in n) n = { ...n, id: remapearId(n.id, mapa) }
    if ("condicao" in n) n = { ...n, condicao: remapearCondicao(n.condicao, mapa) }
    const origem = n.origem
    if (ehObjeto(origem) && Array.isArray(origem.lista)) {
      const lista = origem.lista.map((e: unknown) => {
        if (!ehObjeto(e)) return e
        let x: Record<string, unknown> = { ...e }
        if ("id" in x) x = { ...x, id: remapearId(x.id, mapa) }
        if ("condicao" in x) x = { ...x, condicao: remapearCondicao(x.condicao, mapa) }
        return x
      })
      n = { ...n, origem: { ...origem, lista } }
    }
    return n
  })
  return copia({ ...config, campos }) as T
}

/** A configuração do seguidor: a do padrão com o mapa, na versão indicada. */
export function derivada(padrao: Configuracao, mapa: Mapa, versao: number): Configuracao {
  return { ...remapearConfiguracao(padrao, mapa), versao }
}

// ---------------------------------------------------------------------------
// Papéis dos ids e problemas do mapa (espelho de public.personalizacao_papeis e
// public.padrao_mapa_problemas)
// ---------------------------------------------------------------------------

type Papel = { id: string; papel: "campo" | "escolha"; tipo: string | null; campo: string | null }

/** Tipo de um campo para a equivalência: texto, lista ou biblioteca:<tipo>. */
export function tipoDoCampo(c: unknown): string {
  if (!ehObjeto(c)) return "outro"
  if (c.tipo === "texto") return "texto"
  const origem = c.origem
  if (ehObjeto(origem) && Array.isArray(origem.lista)) return "lista"
  if (ehObjeto(origem) && typeof origem.biblioteca === "string") return `biblioteca:${origem.biblioteca}`
  return "outro"
}

function papeis(config: unknown): { lista: Papel[]; porId: Map<string, Papel> } {
  const lista: Papel[] = []
  const campos = ehObjeto(config) && Array.isArray(config.campos) ? (config.campos as unknown[]) : []
  for (const c of campos) {
    if (!ehObjeto(c)) continue
    if (typeof c.id === "string") lista.push({ id: c.id, papel: "campo", tipo: tipoDoCampo(c), campo: null })
    const origem = c.origem
    if (ehObjeto(origem) && Array.isArray(origem.lista)) {
      for (const e of origem.lista) {
        if (ehObjeto(e) && typeof e.id === "string") lista.push({ id: e.id, papel: "escolha", tipo: null, campo: typeof c.id === "string" ? c.id : null })
      }
    }
  }
  const porId = new Map<string, Papel>()
  for (const p of lista) if (!porId.has(p.id)) porId.set(p.id, p)
  return { lista, porId }
}

/**
 * Problemas do mapa da adoção (vazio = aceito). Códigos: "mapa", "mapa_chave@<chave>",
 * "mapa_papel@<id do padrão>" e "mapa_repetido" (ver a função do banco).
 */
export function problemasDoMapa(padrao: Configuracao, mapa: unknown, atual: Configuracao): string[] {
  if (!ehObjeto(mapa) || Object.entries(mapa).some(([k, v]) => !ehUuid(k) || !ehUuid(v))) return ["mapa"]
  const m = mapa as Mapa
  const p: string[] = []
  const doPadrao = papeis(padrao)
  const doAtual = papeis(atual)
  for (const k of Object.keys(m).sort()) if (!doPadrao.porId.has(k)) p.push(`mapa_chave@${k}`)
  const imagem = (id: string) => (Object.hasOwn(m, id) ? m[id]! : id)
  for (const r of doPadrao.lista) {
    const a = doAtual.porId.get(imagem(r.id))
    if (!a) continue
    const errado = r.papel === "campo"
      ? a.papel !== "campo" || a.tipo !== r.tipo
      : a.papel !== "escolha" || a.campo !== (r.campo === null ? null : imagem(r.campo))
    if (errado) p.push(`mapa_papel@${r.id}`)
  }
  const imagens = doPadrao.lista.map((r) => imagem(r.id))
  if (new Set(imagens).size !== imagens.length) p.push("mapa_repetido")
  return p
}

/** O mapa só com os ids do padrão atual (o que saiu do padrão sai do mapa), como o banco faz na propagação. */
export function podarMapa(padrao: Configuracao, mapa: Mapa): Mapa {
  const ids = papeis(padrao).porId
  return Object.fromEntries(Object.entries(mapa).filter(([k]) => ids.has(k)))
}

// ---------------------------------------------------------------------------
// Casamento na adoção e a prévia
// ---------------------------------------------------------------------------

export type SituacaoDoCampo = "mantido" | "alterado" | "novo" | "removido"

export interface CampoDaPrevia {
  /** O id que o campo terá no produto (removido: o que tinha). */
  id: string
  rotulo: string
  situacao: SituacaoDoCampo
  /** O que muda num campo alterado, em palavras. */
  mudancas: string[]
}

export interface Casamento {
  mapa: Mapa
  /** Os campos do padrão (na ordem dele) e, no fim, os do produto que saem. */
  campos: CampoDaPrevia[]
  /** Nomes que não casaram por haver mais de um candidato (campo, ou "campo: opção"). */
  ambiguos: string[]
  /** Os campos mantidos mudam de ordem. */
  ordemMuda: boolean
}

/** Nome para comparar: sem diferença de maiúsculas, espaços nas pontas e repetidos. */
export const nomeComparavel = (s: unknown) =>
  typeof s === "string" ? s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR") : ""

const lista = (c: Campo): EscolhaDeLista[] => (c.tipo === "escolha" && "lista" in c.origem ? c.origem.lista : [])

/**
 * Casa os campos e as escolhas do padrão com os do produto. Equivalência só quando
 * inequívoca (ver o cabeçalho). `gerarId` dá os ids novos das colisões.
 */
export function casarComPadrao(
  padrao: Configuracao,
  atual: Configuracao,
  nomeDaOpcao: (id: string) => string | undefined = () => undefined,
  gerarId: () => string = novoId
): Casamento {
  const mapa: Mapa = {}
  const ambiguos = new Set<string>()
  const camposA = atual.campos
  const usados = new Set<string>()
  const casados = new Map<string, Campo>()
  const casar = (p: Campo, a: Campo) => { casados.set(p.id, a); usados.add(a.id) }

  // 1. O mesmo id, com o mesmo tipo.
  for (const p of padrao.campos) {
    const a = camposA.find((x) => x.id === p.id)
    if (a && tipoDoCampo(a) === tipoDoCampo(p)) casar(p, a)
  }
  // 2. A marca da configuração inicial, com o mesmo tipo.
  for (const p of padrao.campos) {
    if (casados.has(p.id) || !p.legado) continue
    const a = camposA.find((x) => !usados.has(x.id) && x.legado === p.legado && tipoDoCampo(x) === tipoDoCampo(p))
    if (a) casar(p, a)
  }
  // 3. Tipo, origem e nome, únicos dos dois lados.
  const assinatura = (c: Campo) => `${tipoDoCampo(c)}|${nomeComparavel(c.rotulo)}`
  const restantesP = padrao.campos.filter((p) => !casados.has(p.id))
  const restantesA = camposA.filter((a) => !usados.has(a.id))
  for (const p of restantesP) {
    const s = assinatura(p)
    const doPadrao = restantesP.filter((x) => assinatura(x) === s)
    const doProduto = restantesA.filter((x) => assinatura(x) === s && !usados.has(x.id))
    if (doPadrao.length === 1 && doProduto.length === 1) casar(p, doProduto[0]!)
    else if (doProduto.length > 0) ambiguos.add(p.rotulo.trim())
  }

  // As escolhas das listas casadas.
  const escolhasCasadas = new Map<string, string>()
  for (const p of padrao.campos) {
    const a = casados.get(p.id)
    if (!a) continue
    if (a.id !== p.id) mapa[p.id] = a.id
    if (tipoDoCampo(p) !== "lista") continue
    const itensP = lista(p)
    const itensA = lista(a)
    const usadosItens = new Set<string>()
    for (const e of itensP) {
      const x = itensA.find((y) => y.id === e.id)
      if (x) { escolhasCasadas.set(e.id, x.id); usadosItens.add(x.id) }
    }
    const nomeEfetivo = (e: EscolhaDeLista) => nomeComparavel(e.rotulo ?? (e.material ? nomeDaOpcao(e.material) : ""))
    const assE = (e: EscolhaDeLista) => `${e.material ?? ""}|${nomeEfetivo(e)}`
    const restP = itensP.filter((e) => !escolhasCasadas.has(e.id))
    const restA = itensA.filter((x) => !usadosItens.has(x.id))
    for (const e of restP) {
      const s = assE(e)
      const doPadrao = restP.filter((x) => assE(x) === s)
      const doProduto = restA.filter((x) => assE(x) === s && !usadosItens.has(x.id))
      if (doPadrao.length === 1 && doProduto.length === 1) {
        escolhasCasadas.set(e.id, doProduto[0]!.id)
        usadosItens.add(doProduto[0]!.id)
      } else if (doProduto.length > 0) {
        ambiguos.add(`${p.rotulo.trim()}: ${(e.rotulo ?? (e.material ? nomeDaOpcao(e.material) : undefined) ?? "sem nome").trim()}`)
      }
    }
    for (const [de, para] of escolhasCasadas) if (itensP.some((e) => e.id === de) && de !== para) mapa[de] = para
  }

  // Colisões: o id do padrão que fica igual não pode ser usado pelo produto para outra coisa.
  const idsDoAtual = new Set(papeis(atual).lista.map((r) => r.id))
  for (const r of papeis(padrao).lista) {
    if (Object.hasOwn(mapa, r.id)) continue
    const casadoConsigo = r.papel === "campo" ? casados.get(r.id)?.id === r.id : escolhasCasadas.get(r.id) === r.id
    if (!casadoConsigo && idsDoAtual.has(r.id)) mapa[r.id] = gerarId()
  }

  // A prévia.
  const d = remapearConfiguracao(padrao, mapa)
  const campos: CampoDaPrevia[] = padrao.campos.map((p, i) => {
    const novo = d.campos[i]!
    const a = casados.get(p.id)
    if (!a) return { id: novo.id, rotulo: novo.rotulo, situacao: "novo" as const, mudancas: [] }
    const mudancas = diferencasDoCampo(a, novo, nomeDaOpcao)
    return { id: novo.id, rotulo: novo.rotulo, situacao: mudancas.length > 0 ? ("alterado" as const) : ("mantido" as const), mudancas }
  })
  for (const a of camposA) if (!usados.has(a.id)) campos.push({ id: a.id, rotulo: a.rotulo, situacao: "removido", mudancas: [] })

  const ordemNoAtual = (id: string) => camposA.findIndex((x) => x.id === id)
  const mantidos = d.campos.map((c) => ordemNoAtual(c.id)).filter((i) => i >= 0)
  const ordemMuda = mantidos.some((v, i) => i > 0 && v < mantidos[i - 1]!)

  return { mapa, campos, ambiguos: [...ambiguos], ordemMuda }
}

// ---------------------------------------------------------------------------
// O que muda num campo (para a prévia)
// ---------------------------------------------------------------------------

/** JSON com as chaves em ordem (para comparar o conteúdo, como o jsonb do banco). */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`
  if (ehObjeto(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`).join(",")}}`
  return JSON.stringify(v) ?? "null"
}
const semVersao = (c: Configuracao) => canonico({ ...c, versao: 0 })
/** O conteúdo de duas configurações é o mesmo (a versão não conta)? */
export const mesmoConteudo = (a: Configuracao, b: Configuracao) => semVersao(a) === semVersao(b)

const brl = (v: unknown) => (typeof v === "number" ? formatBRL(v) : "sem preço próprio")
const textoDaCondicao = (c: Condicao | undefined) => (c ? "com condição" : "sem condição")

function diferencasDaEscolha(antes: EscolhaDeLista, depois: EscolhaDeLista, nome: (id: string) => string | undefined): string[] {
  const m: string[] = []
  const nomeDe = (e: EscolhaDeLista) => e.rotulo ?? (e.material ? nome(e.material) : undefined) ?? "sem nome"
  const n = `opção "${nomeDe(depois)}"`
  if ((antes.rotulo ?? null) !== (depois.rotulo ?? null)) m.push(`${n}: nome "${nomeDe(antes)}" → "${nomeDe(depois)}"`)
  if ((antes.preco ?? null) !== (depois.preco ?? null)) m.push(`${n}: preço ${brl(antes.preco)} → ${brl(depois.preco)}`)
  if ((antes.material ?? null) !== (depois.material ?? null)) m.push(`${n}: material muda`)
  if (antes.ativo !== depois.ativo) m.push(`${n}: ${depois.ativo ? "passa a ficar ativa" : "passa a ficar desativada"}`)
  if (canonico(antes.condicao ?? null) !== canonico(depois.condicao ?? null)) m.push(`${n}: condição muda (${textoDaCondicao(depois.condicao)})`)
  return m
}

/** As diferenças entre o campo do produto e o derivado do padrão, em palavras (vazio = igual). */
export function diferencasDoCampo(antes: Campo, depois: Campo, nome: (id: string) => string | undefined = () => undefined): string[] {
  if (canonico(antes) === canonico(depois)) return []
  const m: string[] = []
  if (antes.rotulo !== depois.rotulo) m.push(`nome: "${antes.rotulo}" → "${depois.rotulo}"`)
  if ((antes.ajuda ?? "") !== (depois.ajuda ?? "")) m.push("texto de ajuda muda")
  if (antes.ativo !== depois.ativo) m.push(depois.ativo ? "passa a ficar ativo" : "passa a ficar desativado")
  if (canonico(antes.condicao ?? null) !== canonico(depois.condicao ?? null)) m.push(`condição muda (${textoDaCondicao(depois.condicao)})`)
  if (antes.tipo === "texto" && depois.tipo === "texto") {
    if (antes.obrigatorio !== depois.obrigatorio) m.push(depois.obrigatorio ? "passa a ser obrigatório" : "deixa de ser obrigatório")
    if (antes.limite !== depois.limite) m.push(`limite: ${antes.limite} → ${depois.limite} caracteres`)
    if (antes.preco !== depois.preco) m.push(`preço: ${brl(antes.preco)} → ${brl(depois.preco)}`)
  }
  if (antes.tipo === "escolha" && depois.tipo === "escolha") {
    if (antes.min !== depois.min) m.push(`mínimo: ${antes.min} → ${depois.min}`)
    if (antes.max !== depois.max) m.push(`máximo: ${antes.max ?? "sem limite"} → ${depois.max ?? "sem limite"}`)
    const la = lista(antes)
    const ld = lista(depois)
    for (const e of ld) {
      const x = la.find((y) => y.id === e.id)
      if (!x) m.push(`entra a opção "${e.rotulo ?? (e.material ? nome(e.material) : undefined) ?? "sem nome"}"`)
      else m.push(...diferencasDaEscolha(x, e, nome))
    }
    for (const x of la) if (!ld.some((e) => e.id === x.id)) m.push(`sai a opção "${x.rotulo ?? (x.material ? nome(x.material) : undefined) ?? "sem nome"}"`)
    const ordemA = la.map((x) => x.id).filter((id) => ld.some((e) => e.id === id))
    const ordemD = ld.map((x) => x.id).filter((id) => la.some((e) => e.id === id))
    if (ordemA.join() !== ordemD.join()) m.push("as opções mudam de ordem")
  }
  if ((antes.legado ?? null) !== (depois.legado ?? null)) m.push("ajuste interno (marca da configuração inicial)")
  return m.length > 0 ? m : ["outros ajustes"]
}

// ---------------------------------------------------------------------------
// Vínculos e efeito nos seguidores
// ---------------------------------------------------------------------------

const daBiblioteca = (id: string, tipoDe: ReadonlyMap<string, string>) => (TIPOS_BIBLIOTECA as readonly string[]).includes(tipoDe.get(id) ?? "")

/** Os vínculos de um seguidor: os da personalização vêm do padrão; envio e embalagem ficam. */
export function vinculosDoSeguidor(atuais: ReadonlySet<string>, doPadrao: ReadonlySet<string>, tipoDe: ReadonlyMap<string, string>): Set<string> {
  return new Set([...[...atuais].filter((id) => !daBiblioteca(id, tipoDe)), ...doPadrao])
}

/** As opções da personalização que entram e saem do produto (por nome, em ordem). */
export function mudancasDeVinculos(
  atuais: ReadonlySet<string>,
  doPadrao: ReadonlySet<string>,
  tipoDe: ReadonlyMap<string, string>,
  nome: (id: string) => string | undefined = (id) => id
): { entram: string[]; saem: string[] } {
  const ordem = (l: string[]) => l.map((id) => nome(id) ?? id).sort((a, b) => a.localeCompare(b, "pt-BR"))
  return {
    entram: ordem([...doPadrao].filter((id) => !atuais.has(id))),
    saem: ordem([...atuais].filter((id) => daBiblioteca(id, tipoDe) && !doPadrao.has(id))),
  }
}

export interface Seguidor {
  id: string
  nome: string
  situacao: string
  config: Configuracao
  mapa: Mapa
  vinculos: string[]
}

export interface EfeitoNoSeguidor {
  id: string
  nome: string
  situacao: string
  /** A gravação regrava este produto (a configuração ou os vínculos mudam). */
  muda: boolean
  configuracaoMuda: boolean
  vinculos: { entram: string[]; saem: string[] }
}

/** O que uma gravação do padrão faz em cada seguidor (a mesma regra da propagação no banco). */
export function efeitoNosSeguidores(
  padrao: Configuracao,
  vinculosDoPadrao: readonly string[],
  seguidores: readonly Seguidor[],
  tipoDe: ReadonlyMap<string, string>,
  nome?: (id: string) => string | undefined
): EfeitoNoSeguidor[] {
  const doPadrao = new Set(vinculosDoPadrao)
  return seguidores.map((s) => {
    const configuracaoMuda = !mesmoConteudo(derivada(padrao, podarMapa(padrao, s.mapa), s.config.versao), s.config)
    const vinculos = mudancasDeVinculos(new Set(s.vinculos), doPadrao, tipoDe, nome)
    return {
      id: s.id, nome: s.nome, situacao: s.situacao, configuracaoMuda, vinculos,
      muda: configuracaoMuda || vinculos.entram.length > 0 || vinculos.saem.length > 0,
    }
  })
}
