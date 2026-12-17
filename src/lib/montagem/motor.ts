/**
 * Motor da personalização (bloco F; docs/PROPOSTA-PERSONALIZACAO.md §5): o mesmo
 * na montagem, no servidor e na pré-visualização do painel.
 *
 * A partir da configuração do produto (`products.personalizacao`), do catálogo e
 * das respostas do cliente, diz:
 *   - quais campos e escolhas se aplicam (condições só sobre campos anteriores);
 *   - o que falta ou está errado (problemas, com o campo);
 *   - o preço, em centavos inteiros, com o detalhamento por campo;
 *   - o instantâneo do contratado, que vai para o pedido.
 *
 * O banco continua a autoridade final do estoque (EA002) e confere a versão do
 * catálogo, o formato do instantâneo, a soma dos preços e os materiais.
 */

import { FORMATO, type Campo, type CampoEscolha, type Condicao, type Configuracao } from "@/lib/montagem/configuracao"
import { caracteres } from "@/lib/montagem/configuracao"

/** Uma opção ATIVA da biblioteca, como a loja a lê. */
export interface OpcaoDoCatalogo {
  id: string
  name: string
  /** Preço padrão, em reais. */
  price: number
  type: string
  isTangible: boolean
  /** COE-35: física só está disponível com estoque > 0. */
  inStock: boolean
  corHex: string | null
  /** Produtos vinculados (product_options). Sem vínculo = nenhum produto (T4). */
  allowedProducts: string[]
}

export type Resposta = { texto?: string; escolhas?: string[] }
export type Respostas = Record<string, Resposta>

export interface EscolhaResolvida {
  id: string
  rotulo: string
  precoCentavos: number
  /** Opção da biblioteca que dá o estoque (null = escolha de lista sem material). */
  opcao: string | null
  disponivel: boolean
  corHex: string | null
}

export interface CampoResolvido {
  campo: Campo
  /**
   * Ativo e com a condição cumprida. Escolha opcional (min 0) sem nenhuma opção
   * fica oculta, como a seção vazia de antes; escolha OBRIGATÓRIA sem opções
   * continua aplicável (aparece, diz que não há opção e impede a conclusão).
   */
  aplicavel: boolean
  /** As escolhas que se aplicam agora (ativas e com a condição cumprida). */
  escolhas: EscolhaResolvida[]
  obrigatorio: boolean
  /** Escolhas de cor (amostras). */
  amostras: boolean
}

export type CodigoDoProblema =
  | "formato"
  | "campo_desconhecido"
  | "nao_aplicavel"
  | "resposta_invalida"
  | "texto_invalido"
  | "texto_longo"
  | "obrigatorio"
  | "sem_opcao"
  | "poucas"
  | "demais"
  | "repetida"
  | "fora_da_lista"
  | "esgotada"

export interface ProblemaDoCampo {
  campo: string | null
  codigo: CodigoDoProblema
  mensagem: string
}

const centavosDe = (reais: number) => Math.round(reais * 100)
const UMA_LINHA = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

/** Texto como fica gravado: Unicode normalizado (NFC), sem espaços nas pontas. Vazio = sem resposta. */
export function textoNormalizado(t: unknown): string {
  return typeof t === "string" ? t.normalize("NFC").trim() : ""
}

/** A configuração é de um formato que este motor entende? */
export function formatoConhecido(c: unknown): c is Configuracao {
  return !!c && typeof c === "object" && (c as Configuracao).formato === FORMATO && Array.isArray((c as Configuracao).campos)
}

function preenchida(r: Resposta | undefined): boolean {
  return !!r && ((typeof r.texto === "string" && r.texto.length > 0) || (Array.isArray(r.escolhas) && r.escolhas.length > 0))
}

/** Uma condição, sobre as respostas JÁ podadas dos campos anteriores. */
export function condicaoCumprida(cond: Condicao | undefined, efetivas: Respostas): boolean {
  if (!cond) return true
  const r = efetivas[cond.campo]
  const escolhidas = r?.escolhas ?? []
  switch (cond.operador) {
    case "preenchido":
      return preenchida(r)
    case "vazio":
      return !preenchida(r)
    case "inclui":
      return escolhidas.some((e) => cond.escolhas?.includes(e))
    case "nao_inclui":
      return !escolhidas.some((e) => cond.escolhas?.includes(e))
    default:
      return false
  }
}

function escolhasDoCampo(
  campo: CampoEscolha,
  produtoId: string,
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>,
  efetivas: Respostas
): EscolhaResolvida[] {
  if ("biblioteca" in campo.origem) {
    const tipo = campo.origem.biblioteca
    const lista: EscolhaResolvida[] = []
    for (const o of opcoes.values()) {
      if (o.type !== tipo || !o.allowedProducts.includes(produtoId)) continue
      lista.push({ id: o.id, rotulo: o.name, precoCentavos: centavosDe(o.price), opcao: o.id, disponivel: o.inStock, corHex: o.corHex })
    }
    return lista
  }
  const lista: EscolhaResolvida[] = []
  for (const e of campo.origem.lista) {
    if (!e.ativo || !condicaoCumprida(e.condicao, efetivas)) continue
    const material = e.material ? opcoes.get(e.material) : undefined
    // Material inativo (fora do catálogo da loja): a escolha some.
    if (e.material && !material) continue
    lista.push({
      id: e.id,
      rotulo: e.rotulo ?? material?.name ?? "",
      precoCentavos: centavosDe(e.preco ?? material?.price ?? 0),
      opcao: material?.id ?? null,
      disponivel: material ? material.inStock : true,
      corHex: material?.corHex ?? null,
    })
  }
  return lista
}

export interface Resolucao {
  campos: CampoResolvido[]
  /** As respostas que valem (sem as de campos ou escolhas que não se aplicam). */
  efetivas: Respostas
  /** Campos cuja resposta foi retirada por não se aplicar mais. */
  retiradas: string[]
}

/**
 * Resolve a configuração para o produto e as respostas: campo a campo, na ordem,
 * avaliando as condições com as respostas já podadas dos campos anteriores.
 */
export function resolver(
  config: Configuracao,
  produtoId: string,
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>,
  respostas: Respostas
): Resolucao {
  const efetivas: Respostas = {}
  const retiradas: string[] = []
  const campos: CampoResolvido[] = []
  for (const campo of config.campos) {
    const condicaoOk = condicaoCumprida(campo.condicao, efetivas)
    const escolhas = campo.tipo === "escolha" && campo.ativo && condicaoOk ? escolhasDoCampo(campo, produtoId, opcoes, efetivas) : []
    // Três casos distintos: oculto por configuração ou condição (não se aplica);
    // opcional sem opções (oculto, não se aplica); obrigatório sem opções (aplica-se
    // e fica pendente: "sem_opcao" em problemasDaPeca, na tela e no servidor).
    const aplicavel = campo.ativo && condicaoOk && (campo.tipo === "texto" || escolhas.length > 0 || campo.min >= 1)
    const resposta = respostas[campo.id]
    if (aplicavel) {
      if (campo.tipo === "texto") {
        const t = textoNormalizado(resposta?.texto)
        if (t) efetivas[campo.id] = { texto: t }
      } else {
        const validas = new Set(escolhas.map((e) => e.id))
        const vistas = new Set<string>()
        const ficam = (Array.isArray(resposta?.escolhas) ? resposta!.escolhas : []).filter(
          (id) => typeof id === "string" && validas.has(id) && !vistas.has(id) && !!vistas.add(id)
        )
        if (ficam.length > 0) efetivas[campo.id] = { escolhas: ficam }
        if (ficam.length !== (resposta?.escolhas?.length ?? 0)) retiradas.push(campo.id)
      }
    } else if (preenchida(resposta)) {
      retiradas.push(campo.id)
    }
    campos.push({
      campo,
      aplicavel,
      escolhas,
      obrigatorio: aplicavel && (campo.tipo === "texto" ? campo.obrigatorio : campo.min >= 1),
      amostras: campo.tipo === "escolha" && "biblioteca" in campo.origem && ["color", "tassel_color"].includes(campo.origem.biblioteca),
    })
  }
  return { campos, efetivas, retiradas }
}

const nomeDoCampo = (c: Campo) => c.rotulo

/**
 * Problemas da peça. Na montagem, `conferirEstoque` avisa a escolha esgotada; no
 * servidor fica com o banco (EA002), que confere sob trava.
 *
 * `estrito`: o servidor recusa resposta a campo desconhecido ou que não se aplica
 * (a montagem as poda antes de enviar; vindo assim, a sacola foi alterada ou ficou
 * para trás da configuração: a peça é indicada para revisão, D2).
 */
export function problemasDaPeca(
  config: unknown,
  produtoId: string,
  opcoes: ReadonlyMap<string, OpcaoDoCatalogo>,
  respostas: unknown,
  { conferirEstoque = false, estrito = false }: { conferirEstoque?: boolean; estrito?: boolean } = {}
): ProblemaDoCampo[] {
  if (!formatoConhecido(config)) {
    return [{ campo: null, codigo: "formato", mensagem: "Este produto está indisponível no momento." }]
  }
  if (!respostas || typeof respostas !== "object" || Array.isArray(respostas)) {
    return [{ campo: null, codigo: "resposta_invalida", mensagem: "Personalização ilegível. Monte a peça de novo." }]
  }
  const r = respostas as Record<string, unknown>
  const p: ProblemaDoCampo[] = []
  const ids = new Set(config.campos.map((c) => c.id))
  if (estrito) {
    for (const id of Object.keys(r)) {
      if (!ids.has(id)) p.push({ campo: id, codigo: "campo_desconhecido", mensagem: "A personalização deste produto mudou. Revise a peça." })
    }
  }
  // Forma das respostas.
  for (const c of config.campos) {
    const resp = r[c.id]
    if (resp === undefined) continue
    const ok =
      !!resp && typeof resp === "object" && !Array.isArray(resp) &&
      (c.tipo === "texto"
        ? Object.keys(resp).every((k) => k === "texto") && typeof (resp as Resposta).texto === "string"
        : Object.keys(resp).every((k) => k === "escolhas") && Array.isArray((resp as Resposta).escolhas) &&
          (resp as Resposta).escolhas!.every((e) => typeof e === "string"))
    if (!ok) p.push({ campo: c.id, codigo: "resposta_invalida", mensagem: `${nomeDoCampo(c)}: resposta ilegível.` })
  }
  if (p.length > 0) return p

  const { campos, efetivas } = resolver(config, produtoId, opcoes, r as Respostas)
  for (const rc of campos) {
    const c = rc.campo
    const resp = (r as Respostas)[c.id]
    if (!rc.aplicavel) {
      if (estrito && preenchida(resp)) {
        p.push({ campo: c.id, codigo: "nao_aplicavel", mensagem: `${nomeDoCampo(c)} não se aplica mais a esta peça. Revise a peça.` })
      }
      continue
    }
    if (c.tipo === "texto") {
      const bruto = typeof resp?.texto === "string" ? resp.texto : ""
      const t = textoNormalizado(bruto)
      if (UMA_LINHA.test(bruto)) p.push({ campo: c.id, codigo: "texto_invalido", mensagem: `${nomeDoCampo(c)}: use uma linha, sem caracteres especiais de controle.` })
      else if (caracteres(t) > c.limite) p.push({ campo: c.id, codigo: "texto_longo", mensagem: `${nomeDoCampo(c)}: até ${c.limite} caracteres.` })
      else if (c.obrigatorio && !t) p.push({ campo: c.id, codigo: "obrigatorio", mensagem: `Preencha ${nomeDoCampo(c)}.` })
      continue
    }
    const enviadas = resp?.escolhas ?? []
    if (new Set(enviadas).size !== enviadas.length) {
      p.push({ campo: c.id, codigo: "repetida", mensagem: `${nomeDoCampo(c)}: a mesma opção foi escolhida duas vezes.` })
      continue
    }
    const validas = new Set(rc.escolhas.map((e) => e.id))
    if (estrito && enviadas.some((e) => !validas.has(e))) {
      p.push({ campo: c.id, codigo: "fora_da_lista", mensagem: `${nomeDoCampo(c)}: uma opção escolhida não está mais disponível. Revise a peça.` })
      continue
    }
    const escolhidas = efetivas[c.id]?.escolhas ?? []
    const n = escolhidas.length
    if (n < c.min) {
      // Sem vínculo, tudo inativo, tudo esgotado ou menos opções disponíveis que o
      // mínimo: a peça não tem como ser concluída agora (não é falta do cliente).
      const disponiveis = rc.escolhas.filter((e) => e.disponivel).length
      p.push(
        disponiveis === 0
          ? { campo: c.id, codigo: "sem_opcao", mensagem: `Nenhuma opção de ${nomeDoCampo(c)} está disponível no momento.` }
          : disponiveis < c.min
          ? { campo: c.id, codigo: "sem_opcao", mensagem: `${nomeDoCampo(c)}: não há opções disponíveis suficientes no momento (são necessárias ${c.min}).` }
          : n === 0
            ? { campo: c.id, codigo: "obrigatorio", mensagem: c.min === 1 ? `Escolha ${nomeDoCampo(c)}.` : `Escolha ${c.min} opções em ${nomeDoCampo(c)}.` }
            : { campo: c.id, codigo: "poucas", mensagem: `${nomeDoCampo(c)}: escolha pelo menos ${c.min}.` }
      )
    } else if (c.max !== null && n > c.max) {
      p.push({ campo: c.id, codigo: "demais", mensagem: `${nomeDoCampo(c)}: escolha no máximo ${c.max}.` })
    }
    if (conferirEstoque) {
      const esgotada = rc.escolhas.find((e) => escolhidas.includes(e.id) && !e.disponivel)
      if (esgotada) p.push({ campo: c.id, codigo: "esgotada", mensagem: `${esgotada.rotulo} está sem estoque.` })
    }
  }
  return p
}

export interface PrecoDaPeca {
  totalCentavos: number
  baseCentavos: number
  porCampo: { campo: string; rotulo: string; centavos: number }[]
}

/** Preço da peça (sem frete): base + texto preenchido + escolhas feitas. */
export function precoDaPeca(precoBase: number, resolucao: Resolucao): PrecoDaPeca {
  const baseCentavos = centavosDe(precoBase)
  const porCampo: PrecoDaPeca["porCampo"] = []
  for (const rc of resolucao.campos) {
    if (!rc.aplicavel) continue
    const r = resolucao.efetivas[rc.campo.id]
    if (!r) continue
    const centavos =
      rc.campo.tipo === "texto"
        ? r.texto
          ? centavosDe(rc.campo.preco)
          : 0
        : rc.escolhas.filter((e) => r.escolhas?.includes(e.id)).reduce((s, e) => s + e.precoCentavos, 0)
    porCampo.push({ campo: rc.campo.id, rotulo: rc.campo.rotulo, centavos })
  }
  return { baseCentavos, porCampo, totalCentavos: baseCentavos + porCampo.reduce((s, x) => s + x.centavos, 0) }
}

/** O instantâneo do contratado (order_items.personalizacao; formato de public.instantaneo_valido). */
export interface Instantaneo {
  v: 1
  config_versao: number
  catalogo_versao: number
  produto: { id: string; nome: string; preco_base: number }
  campos: (
    | { id: string; rotulo: string; tipo: "texto"; preco: number; texto: string }
    | { id: string; rotulo: string; tipo: "escolha"; preco: number; escolhas: { id: string; rotulo: string; opcao: string | null; preco: number }[] }
  )[]
}

/** Monta o instantâneo de uma peça JÁ validada (sem problemas). Preços em reais com 2 casas. */
export function instantaneo(
  config: Configuracao,
  produto: { id: string; nome: string; precoBase: number },
  resolucao: Resolucao,
  catalogoVersao: number
): Instantaneo {
  const reais = (c: number) => c / 100
  const campos: Instantaneo["campos"] = []
  for (const rc of resolucao.campos) {
    const r = resolucao.efetivas[rc.campo.id]
    if (!rc.aplicavel || !r) continue
    const c = rc.campo
    if (c.tipo === "texto") {
      if (!r.texto) continue
      campos.push({ id: c.id, rotulo: c.rotulo, tipo: "texto", preco: reais(centavosDe(c.preco)), texto: r.texto })
    } else {
      // Na ordem da escolha (D1: a 1ª cor é a principal).
      const escolhas = (r.escolhas ?? [])
        .map((id) => rc.escolhas.find((e) => e.id === id))
        .filter((e): e is EscolhaResolvida => !!e)
        .map((e) => ({ id: e.id, rotulo: e.rotulo, opcao: e.opcao, preco: reais(e.precoCentavos) }))
      if (escolhas.length === 0) continue
      const total = escolhas.reduce((s, e) => s + Math.round(e.preco * 100), 0)
      campos.push({ id: c.id, rotulo: c.rotulo, tipo: "escolha", preco: reais(total), escolhas })
    }
  }
  return {
    v: 1,
    config_versao: config.versao,
    catalogo_versao: catalogoVersao,
    produto: { id: produto.id, nome: produto.nome, preco_base: produto.precoBase },
    campos,
  }
}
