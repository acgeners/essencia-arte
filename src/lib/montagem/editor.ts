/**
 * Editor da personalização no painel (bloco F, F3; docs/PROPOSTA-PERSONALIZACAO.md
 * §7.1). Só regras de edição, sem tela: o formato e a validação continuam em
 * configuracao.ts (espelho do banco) e a aplicabilidade e o preço no motor.
 *
 *   - criação de campos e de escolhas de lista;
 *   - dependências: mover um campo para antes daquele de que depende, remover um
 *     campo ou uma escolha usados numa condição, desvincular uma opção citada numa
 *     condição ou trocar a origem de um campo citado: recusados, com o dependente;
 *   - cópia de outro produto, com ids novos e as condições remapeadas;
 *   - os códigos do validador em mensagens para quem não é técnico;
 *   - avisos que não bloqueiam (§5.6);
 *   - vínculos enviados como diferença (o banco a aplica sobre os atuais, sob a
 *     trava da versão do catálogo: nada que outra tela gravou é desfeito);
 *   - o catálogo da pré-visualização, com os vínculos do rascunho.
 */

import { opcaoDisponivel } from "@/lib/montagem/regras"
import {
  FORMATO,
  LIMITES,
  TIPOS_BIBLIOTECA,
  type Campo,
  type CampoEscolha,
  type CampoTexto,
  type Condicao,
  type Configuracao,
  type EscolhaDeLista,
  type TipoBiblioteca,
} from "@/lib/montagem/configuracao"
import type { OpcaoDoCatalogo } from "@/lib/montagem/motor"

export const novoId = (): string => globalThis.crypto.randomUUID()

/** Configuração de produto novo (D3): sem campos. */
export const configuracaoVazia = (): Configuracao => ({ formato: FORMATO, versao: 1, campos: [] })

export const NOMES_DA_BIBLIOTECA: Record<TipoBiblioteca, { plural: string; campo: string }> = {
  color: { plural: "Cores", campo: "Cores" },
  glitter: { plural: "Glitters", campo: "Glitter" },
  tassel_color: { plural: "Cores do tassel", campo: "Cor do tassel" },
  extra: { plural: "Adicionais", campo: "Adicionais" },
  material: { plural: "Materiais", campo: "Material" },
}

export function campoDeTexto(): CampoTexto {
  return { id: novoId(), tipo: "texto", rotulo: "Texto personalizado", obrigatorio: false, limite: 20, preco: 0, ativo: true }
}

export function escolhaDeLista(rotulo = "Nova opção"): EscolhaDeLista {
  return { id: novoId(), rotulo, preco: 0, ativo: true }
}

export function campoDeEscolha(origem: TipoBiblioteca | "lista"): CampoEscolha {
  if (origem === "lista") {
    return { id: novoId(), tipo: "escolha", rotulo: "Escolha", origem: { lista: [escolhaDeLista("Opção 1"), escolhaDeLista("Opção 2")] }, min: 0, max: 1, ativo: true }
  }
  return { id: novoId(), tipo: "escolha", rotulo: NOMES_DA_BIBLIOTECA[origem].campo, origem: { biblioteca: origem }, min: 0, max: 1, ativo: true }
}

// ---------------------------------------------------------------------------
// Dependências
// ---------------------------------------------------------------------------

const aspas = (s: string) => `"${s}"`
export const nomeDoCampo = (c: Campo) => aspas(c.rotulo.trim() || "sem nome")
const nomeDaEscolha = (e: EscolhaDeLista, nomes: ReadonlyMap<string, string>) =>
  aspas((e.rotulo ?? (e.material ? nomes.get(e.material) : undefined) ?? "sem nome").trim() || "sem nome")

export type Dependente = { campo: string; escolha: string | null; descricao: string }

/** Todas as condições da configuração, com quem as tem. */
function condicoes(config: Configuracao, nomes: ReadonlyMap<string, string> = new Map()) {
  const lista: { cond: Condicao; dono: Dependente; indice: number }[] = []
  config.campos.forEach((c, i) => {
    if (c.condicao) lista.push({ cond: c.condicao, dono: { campo: c.id, escolha: null, descricao: `o campo ${nomeDoCampo(c)}` }, indice: i })
    if (c.tipo === "escolha" && "lista" in c.origem) {
      for (const e of c.origem.lista) {
        if (e.condicao) {
          lista.push({ cond: e.condicao, dono: { campo: c.id, escolha: e.id, descricao: `a opção ${nomeDaEscolha(e, nomes)} do campo ${nomeDoCampo(c)}` }, indice: i })
        }
      }
    }
  })
  return lista
}

/** Quem depende de um campo, de uma escolha de lista ou de uma opção da biblioteca (numa condição). */
export function dependentes(
  config: Configuracao,
  alvo: { campo: string } | { valor: string; campo: string },
  nomes: ReadonlyMap<string, string> = new Map()
): Dependente[] {
  return condicoes(config, nomes)
    .filter(({ cond }) => ("valor" in alvo ? cond.campo === alvo.campo && (cond.escolhas ?? []).includes(alvo.valor) : cond.campo === alvo.campo))
    .map(({ dono }) => dono)
}

const juntar = (d: Dependente[]) => [...new Set(d.map((x) => x.descricao))].join(", ")

export type Resultado = { ok: true; config: Configuracao } | { ok: false; motivo: string }

const comCampos = (config: Configuracao, campos: Campo[]): Configuracao => ({ ...config, campos })

/** Toda condição aponta para um campo anterior? (A ordem de verdade é a do validador.) */
function ordemValida(campos: Campo[]): { ok: true } | { ok: false; dono: string; ref: string } {
  const posicao = new Map(campos.map((c, i) => [c.id, i]))
  for (const { cond, dono, indice } of condicoes({ formato: FORMATO, versao: 1, campos })) {
    const p = posicao.get(cond.campo)
    if (p !== undefined && p >= indice) return { ok: false, dono: dono.descricao, ref: nomeDoCampo(campos[p]!) }
  }
  return { ok: true }
}

export function moverCampo(config: Configuracao, i: number, direcao: -1 | 1): Resultado {
  const j = i + direcao
  if (j < 0 || j >= config.campos.length) return { ok: false, motivo: "Este campo já está na ponta." }
  const campos = [...config.campos]
  ;[campos[i], campos[j]] = [campos[j]!, campos[i]!]
  const ordem = ordemValida(campos)
  if (!ordem.ok) {
    return { ok: false, motivo: `Não dá para mover: ${ordem.dono} depende de ${ordem.ref}, que precisa vir antes.` }
  }
  return { ok: true, config: comCampos(config, campos) }
}

export function removerCampo(config: Configuracao, i: number, nomes: ReadonlyMap<string, string> = new Map()): Resultado {
  const c = config.campos[i]
  if (!c) return { ok: false, motivo: "Campo não encontrado." }
  const d = dependentes(config, { campo: c.id }, nomes).filter((x) => x.campo !== c.id)
  if (d.length > 0) return { ok: false, motivo: `Não dá para remover ${nomeDoCampo(c)}: ${juntar(d)} depende dele. Ajuste a condição antes.` }
  return { ok: true, config: comCampos(config, config.campos.filter((_, k) => k !== i)) }
}

export function substituirCampo(config: Configuracao, i: number, campo: Campo): Configuracao {
  return comCampos(config, config.campos.map((c, k) => (k === i ? campo : c)))
}

/** Troca a origem de um campo de escolha. Recusada se alguma condição cita escolhas dele. */
export function trocarOrigem(config: Configuracao, i: number, origem: TipoBiblioteca | "lista", nomes: ReadonlyMap<string, string> = new Map()): Resultado {
  const c = config.campos[i]
  if (!c || c.tipo !== "escolha") return { ok: false, motivo: "Campo não encontrado." }
  const citado = condicoes(config, nomes).filter(({ cond }) => cond.campo === c.id && (cond.escolhas?.length ?? 0) > 0).map((x) => x.dono)
  if (citado.length > 0) {
    return { ok: false, motivo: `Não dá para trocar de onde vêm as opções de ${nomeDoCampo(c)}: ${juntar(citado)} testa opções dele. Ajuste a condição antes.` }
  }
  const novo = campoDeEscolha(origem)
  return { ok: true, config: substituirCampo(config, i, { ...c, origem: novo.origem, min: Math.min(c.min, origem === "lista" ? 2 : c.min) }) }
}

export function removerEscolha(config: Configuracao, i: number, j: number, nomes: ReadonlyMap<string, string> = new Map()): Resultado {
  const c = config.campos[i]
  if (!c || c.tipo !== "escolha" || !("lista" in c.origem)) return { ok: false, motivo: "Escolha não encontrada." }
  const e = c.origem.lista[j]
  if (!e) return { ok: false, motivo: "Escolha não encontrada." }
  if (c.origem.lista.length === 1) return { ok: false, motivo: "A lista precisa de pelo menos uma opção. Para tirar o campo da loja, desative-o ou remova o campo." }
  const d = dependentes(config, { campo: c.id, valor: e.id }, nomes)
  if (d.length > 0) return { ok: false, motivo: `Não dá para remover ${nomeDaEscolha(e, nomes)}: ${juntar(d)} depende dela. Ajuste a condição antes.` }
  const lista = c.origem.lista.filter((_, k) => k !== j)
  return { ok: true, config: substituirCampo(config, i, { ...c, origem: { lista }, min: Math.min(c.min, lista.length) }) }
}

export function moverEscolha(config: Configuracao, i: number, j: number, direcao: -1 | 1): Resultado {
  const c = config.campos[i]
  if (!c || c.tipo !== "escolha" || !("lista" in c.origem)) return { ok: false, motivo: "Escolha não encontrada." }
  const k = j + direcao
  if (k < 0 || k >= c.origem.lista.length) return { ok: false, motivo: "Esta opção já está na ponta." }
  const lista = [...c.origem.lista]
  ;[lista[j], lista[k]] = [lista[k]!, lista[j]!]
  return { ok: true, config: substituirCampo(config, i, { ...c, origem: { lista } }) }
}

/** Opções da biblioteca citadas em condições sobre campos de biblioteca: precisam continuar vinculadas. */
export function opcoesEmCondicoes(config: Configuracao): Map<string, Dependente[]> {
  const porId = new Map(config.campos.map((c) => [c.id, c]))
  const m = new Map<string, Dependente[]>()
  for (const { cond, dono } of condicoes(config)) {
    const ref = porId.get(cond.campo)
    if (ref?.tipo !== "escolha" || !("biblioteca" in ref.origem)) continue
    for (const id of cond.escolhas ?? []) m.set(id, [...(m.get(id) ?? []), dono])
  }
  return m
}

/** Desmarcar uma opção da biblioteca: recusado se uma condição a cita. */
export function podeDesvincular(config: Configuracao, opcao: string, nomeDaOpcao: string): { ok: true } | { ok: false; motivo: string } {
  const d = opcoesEmCondicoes(config).get(opcao) ?? []
  return d.length > 0
    ? { ok: false, motivo: `Não dá para desmarcar "${nomeDaOpcao}": ${juntar(d)} depende dela. Ajuste a condição antes.` }
    : { ok: true }
}

// ---------------------------------------------------------------------------
// Cópia de outro produto
// ---------------------------------------------------------------------------

/**
 * A configuração de outro produto, com ids NOVOS (campos e escolhas de lista) e as
 * condições remapeadas para eles. Ids de opções da biblioteca ficam (são globais).
 * As marcas `legado` vêm junto: só existem nos campos da configuração inicial, que
 * significam o mesmo em qualquer produto.
 */
export function copiarConfiguracao(origem: Configuracao, versao: number): Configuracao {
  const mapa = new Map<string, string>()
  for (const c of origem.campos) {
    mapa.set(c.id, novoId())
    if (c.tipo === "escolha" && "lista" in c.origem) for (const e of c.origem.lista) mapa.set(e.id, novoId())
  }
  const remapear = (cond: Condicao | undefined): Condicao | undefined =>
    cond && {
      campo: mapa.get(cond.campo) ?? cond.campo,
      operador: cond.operador,
      ...(cond.escolhas ? { escolhas: cond.escolhas.map((x) => mapa.get(x) ?? x) } : {}),
    }
  const campos = origem.campos.map((c): Campo => {
    const base = { ...c, id: mapa.get(c.id)!, ...(c.condicao ? { condicao: remapear(c.condicao)! } : {}) }
    if (c.tipo === "escolha" && "lista" in c.origem) {
      return {
        ...(base as CampoEscolha),
        origem: {
          lista: c.origem.lista.map((e) => ({ ...e, id: mapa.get(e.id)!, ...(e.condicao ? { condicao: remapear(e.condicao)! } : {}) })),
        },
      }
    }
    return base as Campo
  })
  return { formato: FORMATO, versao, campos: JSON.parse(JSON.stringify(campos)) as Campo[] }
}

/** Tipos da biblioteca usados por campos de uma configuração. */
export function tiposUsados(config: Configuracao): Set<TipoBiblioteca> {
  const s = new Set<TipoBiblioteca>()
  for (const c of config.campos) if (c.tipo === "escolha" && "biblioteca" in c.origem) s.add(c.origem.biblioteca)
  return s
}

/**
 * Vínculos depois de copiar: para cada tipo usado pelos campos copiados, os do
 * produto de origem (o que as condições citam continua vinculado); os demais
 * tipos ficam como estão.
 */
export function vinculosDaCopia(
  atuais: ReadonlySet<string>,
  daOrigem: ReadonlySet<string>,
  tipos: ReadonlySet<TipoBiblioteca>,
  tipoDe: ReadonlyMap<string, string>
): Set<string> {
  const usado = (id: string) => tipos.has(tipoDe.get(id) as TipoBiblioteca)
  return new Set([...[...atuais].filter((id) => !usado(id)), ...[...daOrigem].filter(usado)])
}

// ---------------------------------------------------------------------------
// Vínculos: enviados como diferença
// ---------------------------------------------------------------------------

/**
 * O que a tela marcou e desmarcou em relação ao que ela leu. O BANCO aplica a
 * diferença sobre os vínculos de agora (salvar_produto e alterar_vinculos_da_opcao,
 * migration 20261223000000), sob a trava da versão do catálogo: uma mudança feita
 * por outra tela, a qualquer momento, não é desfeita.
 */
export function diferenca(antes: Iterable<string>, depois: Iterable<string>): { adicionar: string[]; remover: string[] } {
  const a = new Set(antes)
  const d = new Set(depois)
  return { adicionar: [...d].filter((id) => !a.has(id)).sort(), remover: [...a].filter((id) => !d.has(id)).sort() }
}

/**
 * A promessa, ou recusa com Error("prazo") depois de `ms`: a tela nunca fica
 * presa esperando uma resposta que não vem (o resultado que chegar depois é ignorado).
 */
export function comPrazo<T>(promessa: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, falha) => {
    const t = setTimeout(() => falha(new Error("prazo")), ms)
    promessa.then(
      (v) => { clearTimeout(t); ok(v) },
      (e) => { clearTimeout(t); falha(e) }
    )
  })
}

// ---------------------------------------------------------------------------
// Antes de gravar
// ---------------------------------------------------------------------------

const limparTexto = <T,>(s: T): T => (typeof s === "string" ? (s.replace(/^ +| +$/g, "") as T) : s)
const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/**
 * Rótulos e ajudas sem espaços nas pontas; ajuda vazia sai. Tolera entrada
 * malformada (vinda do navegador): o que não for do formato fica como está, e o
 * validador aponta.
 */
export function paraGravar(config: Configuracao, versao: number): Configuracao {
  const campos = (Array.isArray(config?.campos) ? config.campos : []).map((c): Campo => {
    if (!ehObjeto(c)) return c
    const { ajuda, ...resto } = c
    const ajudaLimpa = limparTexto(ajuda)
    const base = { ...resto, rotulo: limparTexto(c.rotulo), ...(ajudaLimpa ? { ajuda: ajudaLimpa } : ajuda !== undefined && typeof ajuda !== "string" ? { ajuda } : {}) } as Campo
    const origem = (base as { origem?: unknown }).origem
    if (base.tipo === "escolha" && ehObjeto(origem) && Array.isArray(origem.lista)) {
      return { ...base, origem: { lista: origem.lista.map((e: unknown) => (ehObjeto(e) && "rotulo" in e ? { ...e, rotulo: limparTexto(e.rotulo) } : e)) } } as Campo
    }
    return base
  })
  return { formato: FORMATO, versao, campos }
}

// ---------------------------------------------------------------------------
// Mensagens do validador (configuracao.ts) para o painel
// ---------------------------------------------------------------------------

export type Apontamento = {
  campo: string | null
  escolha: string | null
  mensagem: string
  /**
   * Identidade estruturada do aviso (onda 1b): o tipo, o dono e os dados que o causam
   * (ex.: quais opções citadas numa condição estão desativadas). Serve para comparar
   * avisos de antes e de depois sem depender do texto, que pode se repetir.
   */
  chave?: string
}

const RECARREGUE = "Recarregue a página e tente de novo."
const MENSAGENS: Record<string, string> = {
  documento: `A personalização não pôde ser lida. ${RECARREGUE}`,
  formato: `A personalização está num formato desconhecido. ${RECARREGUE}`,
  versao: `A versão da personalização é inválida. ${RECARREGUE}`,
  tamanho: "A personalização ficou grande demais. Reduza os campos, as opções ou os textos.",
  campos_demais: `Um produto pode ter até ${LIMITES.campos} campos.`,
  id_repetido: `Há itens repetidos na personalização. ${RECARREGUE}`,
  legado_repetido: `Há dois campos com a mesma marca da configuração inicial. ${RECARREGUE}`,
  campo: `Este campo está num formato inesperado. ${RECARREGUE}`,
  tipo: `Este campo está num formato inesperado. ${RECARREGUE}`,
  id: `Este campo está num formato inesperado. ${RECARREGUE}`,
  ativo: `Este campo está num formato inesperado. ${RECARREGUE}`,
  obrigatorio: `Este campo está num formato inesperado. ${RECARREGUE}`,
  legado: `A marca da configuração inicial deste campo é inválida. ${RECARREGUE}`,
  rotulo: `Dê um nome ao campo: de 1 a ${LIMITES.rotulo} caracteres, numa linha.`,
  ajuda: `O texto de ajuda vai até ${LIMITES.ajuda} caracteres, numa linha.`,
  limite: `O limite de caracteres vai de 1 a ${LIMITES.texto}.`,
  preco: "Preço inválido: de R$ 0,00 a R$ 99.999,99, com até duas casas.",
  min: `O mínimo vai de 0 a ${LIMITES.quantidade} e não pode passar do número de opções da lista.`,
  max: `O máximo vai de 1 a ${LIMITES.quantidade} e não pode ser menor que o mínimo (ou deixe sem limite).`,
  origem: "Escolha de onde vêm as opções deste campo.",
  biblioteca: "Escolha de onde vêm as opções deste campo.",
  lista: `A lista precisa de 1 a ${LIMITES.lista} opções.`,
  escolha: `Esta opção está num formato inesperado. ${RECARREGUE}`,
  escolha_id: `Esta opção está num formato inesperado. ${RECARREGUE}`,
  escolha_ativo: `Esta opção está num formato inesperado. ${RECARREGUE}`,
  escolha_rotulo: `Dê um nome à opção: de 1 a ${LIMITES.rotulo} caracteres, numa linha.`,
  escolha_preco: "Preço inválido: de R$ 0,00 a R$ 99.999,99, com até duas casas.",
  material: "O material escolhido não pode ser usado (foi excluído ou é de envio ou embalagem). Escolha outro.",
  escolha_sem_rotulo: "Dê um nome à opção ou escolha um material (que dá o nome).",
  escolha_sem_preco: "Informe o preço da opção ou escolha um material (que dá o preço).",
  condicao: "A condição está incompleta.",
  condicao_operador: "Escolha como a condição testa o campo.",
  condicao_campo: "A condição precisa apontar para um campo que vem antes deste.",
  condicao_escolhas: "Marque pelo menos uma opção na condição.",
  condicao_tipo: "Um campo de texto só pode ser testado como \"preenchido\" ou \"vazio\".",
  condicao_escolha: "A condição cita uma opção que o outro campo não tem mais. Marque de novo.",
}

/** Os códigos de problemasDaConfiguracao, cada um com o campo e a escolha a que se refere. */
export function explicarProblemas(codigos: string[], config: Configuracao): Apontamento[] {
  const vistos = new Set<string>()
  const saida: Apontamento[] = []
  for (const codigo of codigos) {
    const [nome, onde] = codigo.split("@") as [string, string | undefined]
    let campo: string | null = null
    let escolha: string | null = null
    if (onde !== undefined) {
      const [i, j] = onde.split(".").map(Number)
      const c = config.campos[i!]
      campo = c?.id ?? null
      if (j !== undefined && c?.tipo === "escolha" && "lista" in c.origem) escolha = c.origem.lista[j]?.id ?? null
    }
    const mensagem = MENSAGENS[nome] ?? `Há um problema na personalização (${nome}). ${RECARREGUE}`
    const chave = `${campo}|${escolha}|${mensagem}`
    if (vistos.has(chave)) continue
    vistos.add(chave)
    saida.push({ campo, escolha, mensagem })
  }
  return saida
}

// ---------------------------------------------------------------------------
// Catálogo da pré-visualização e avisos (não bloqueiam; §5.6)
// ---------------------------------------------------------------------------

/** Uma opção como o painel a lê (todas, ativas ou não, de qualquer tipo). */
export interface OpcaoDoPainel {
  id: string
  name: string
  type: string
  price: number | null
  is_tangible: boolean | null
  is_active: boolean | null
  cor_hex: string | null
  inventory: { quantity: number | null } | null
}

/** O catálogo como a loja o veria com estes vínculos: só opções ativas da biblioteca. */
export function catalogoDaPrevia(opcoes: OpcaoDoPainel[], vinculos: ReadonlySet<string>, produtoId: string): Map<string, OpcaoDoCatalogo> {
  const m = new Map<string, OpcaoDoCatalogo>()
  for (const o of opcoes) {
    if (!o.is_active || !(TIPOS_BIBLIOTECA as readonly string[]).includes(o.type)) continue
    m.set(o.id, {
      id: o.id,
      name: o.name,
      price: o.price ?? 0,
      type: o.type,
      isTangible: !!o.is_tangible,
      inStock: opcaoDisponivel(o),
      corHex: o.cor_hex,
      allowedProducts: vinculos.has(o.id) ? [produtoId] : [],
    })
  }
  return m
}

/**
 * Avisos sobre a configuração e os vínculos do rascunho, que não impedem gravar:
 *   - campo de biblioteca sem opção marcada ativa (opcional: some da loja;
 *     obrigatório: a loja não deixa concluir a peça);
 *   - menos opções disponíveis que o mínimo;
 *   - condição que cita opção desativada (nunca se cumpre por ela).
 */
export function avisosDaConfiguracao(config: Configuracao, opcoes: OpcaoDoPainel[], vinculos: ReadonlySet<string>): Apontamento[] {
  const porId = new Map(opcoes.map((o) => [o.id, o]))
  const saida: Apontamento[] = []
  const campos = new Map(config.campos.map((c) => [c.id, c]))
  for (const c of config.campos) {
    if (!c.ativo || c.tipo !== "escolha") continue
    let disponiveis: number
    if ("biblioteca" in c.origem) {
      const tipo = c.origem.biblioteca
      const marcadas = opcoes.filter((o) => o.type === tipo && vinculos.has(o.id) && o.is_active)
      disponiveis = marcadas.filter((o) => opcaoDisponivel(o)).length
      if (marcadas.length === 0) {
        saida.push({
          campo: c.id,
          escolha: null,
          mensagem: c.min >= 1
            ? "Nenhuma opção ativa marcada: o campo é obrigatório, e a loja não vai deixar concluir a peça."
            : "Nenhuma opção ativa marcada: o campo não vai aparecer na loja.",
          chave: `sem_opcao|${c.id}`,
        })
        continue
      }
    } else {
      const ativas = c.origem.lista.filter((e) => e.ativo && (!e.material || porId.get(e.material)?.is_active))
      disponiveis = ativas.filter((e) => !e.material || opcaoDisponivel(porId.get(e.material)!)).length
      if (ativas.length === 0) {
        saida.push({
          campo: c.id,
          escolha: null,
          mensagem: c.min >= 1
            ? "Nenhuma opção ativa: o campo é obrigatório, e a loja não vai deixar concluir a peça."
            : "Nenhuma opção ativa: o campo não vai aparecer na loja.",
          chave: `sem_opcao|${c.id}`,
        })
        continue
      }
    }
    if (c.min >= 1 && disponiveis < c.min) {
      saida.push({
        campo: c.id,
        escolha: null,
        mensagem: `Há só ${disponiveis} opção(ões) disponível(is) agora (com estoque), e o mínimo é ${c.min}: a loja não vai deixar concluir a peça.`,
        chave: `abaixo_do_minimo|${c.id}|${disponiveis}`,
      })
    }
  }
  for (const { cond, dono } of condicoes(config)) {
    const ref = campos.get(cond.campo)
    if (ref?.tipo !== "escolha" || !cond.escolhas) continue
    const inativas = cond.escolhas.filter((x) =>
      "lista" in ref.origem ? ref.origem.lista.some((e) => e.id === x && !e.ativo) : porId.get(x) && !porId.get(x)!.is_active
    )
    if (inativas.length > 0) {
      saida.push({
        campo: dono.campo,
        escolha: dono.escolha,
        mensagem: "A condição cita uma opção desativada: por ela, a condição nunca se cumpre.",
        // Quais opções citadas estão desativadas: desativar mais uma é uma mudança nova, mesmo com o mesmo texto.
        chave: `condicao_inativa|${dono.campo}|${dono.escolha ?? ""}|${[...inativas].sort().join(",")}`,
      })
    }
  }
  return saida
}

/** id → tipo de toda a biblioteca (para o validador). */
export const tiposDasOpcoes = (opcoes: { id: string; type: string }[]): Map<string, string> => new Map(opcoes.map((o) => [o.id, o.type]))

/**
 * Dica do nome (onda 1a, item 3): apagado o nome de um campo ou de uma opção já
 * salvos, a dica em cinza mostra o nome salvo, como referência visual. É só dica:
 * o valor continua vazio, e a validação ("Dê um nome...") continua impedindo salvar.
 */
export function dicaDoNome(salvo: string | undefined, exemplo: string): string {
  return salvo?.trim() || exemplo
}
