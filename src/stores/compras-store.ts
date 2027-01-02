"use client"

/**
 * Compras feitas neste aparelho (item 38): o que a gaveta precisa para voltar
 * à tela de pagamento depois de fechar, recarregar ou voltar do app do banco,
 * e para repetir com segurança uma compra cujo resultado ficou incerto.
 *
 * Guarda o mínimo:
 *   - enquanto a compra não se resolve ("enviando" ou "incerto"): o envio
 *     exato (peças, entrega e dados de contato), para repetir IGUAL;
 *   - depois de criada: só as linhas, o código, o status, os valores e os nomes
 *     das peças. Os dados pessoais saem. O PIX não é guardado: vem sempre do
 *     servidor, junto com o status.
 *
 * Um registro sem resposta só sai quando a consulta encontra o pedido (vira
 * "criado") ou quando não o encontra passado PRAZO_INCERTO_MS do último envio;
 * nesse caso a tela avisa. A integridade não depende desse prazo: as peças
 * continuam na sacola, e confirmar de novo devolve o pedido, se ele existir.
 * Uma resposta atrasada nunca apaga nem faz regredir um registro que já sabe
 * mais (pedido criado, ou envio mais novo).
 *
 * Várias abas: o registro de uma compra tem o id derivado das linhas (duas
 * abas com a mesma sacola usam o mesmo registro). Cada mudança parte do que
 * está gravado JUNTO com o que a aba sabe, e muda só o seu registro; as outras
 * abas se atualizam pelo evento "storage". A leitura do armazenamento entre
 * abas pode chegar atrasada (milissegundos), então a junção nunca anda para
 * trás: "criado" vale mais que "incerto", que vale mais que "enviando"; um
 * pedido conhecido nunca se perde; e a aba que sabe mais regrava.
 */

import { create } from "zustand"
import type { DadosCliente, PedidoDaCompra, ValoresExibidos } from "@/lib/checkout/tipos"
import type { Delivery } from "@/lib/delivery"
import type { PecaDaSacola } from "@/lib/montagem/peca"

export const CHAVE_COMPRAS = "essencia-arte-compras"
const VERSAO = 1

/** Máximo de compras resolvidas guardadas (as sem resposta e as aguardando pagamento não saem pelo corte). */
export const LIMITE_COMPRAS = 5
/** Compras resolvidas (pagas, canceladas...) ficam guardadas por até 30 dias. */
export const RETENCAO_MS = 30 * 24 * 60 * 60 * 1000
/**
 * Referência operacional, não prova absoluta: passado este tempo do último
 * envio, "não encontrado" é tratado como "não registrado". Base: nenhuma
 * chamada daquele envio ainda pode gravar. A função do servidor dura no máximo
 * 300 s (padrão da Vercel; o teto configurável é 800 s), a espera por conexão
 * no PostgREST no máximo 10 s, e a transação no banco no máximo 8 s
 * (statement_timeout). Total abaixo de 14 minutos (docs/PROPOSTA-ITEM-38.md, §9.2).
 */
export const PRAZO_INCERTO_MS = 15 * 60 * 1000

export type EstadoCompra = "enviando" | "incerto" | "criado"

export interface EnvioCompra {
  itens: { linha: string; peca: PecaDaSacola }[]
  entrega: Delivery
  cliente: DadosCliente
  exibido: ValoresExibidos
}

export type PedidoGuardado = Omit<PedidoDaCompra, "pix">

export interface Compra {
  id: string
  /** Linhas da sacola desta compra: identificam a compra no servidor. */
  linhas: string[]
  estado: EstadoCompra
  criadaEm: number
  ultimoEnvioEm: number
  /** Quando ficou incerta pela primeira vez (uma recusa depois disso não prova nada sobre o 1º envio). */
  incertoDesde: number | null
  /** Só enquanto não se resolve: o envio exato, para repetir igual. Tem dados pessoais. */
  envio: EnvioCompra | null
  /** Para mostrar e para a mensagem de WhatsApp, sem dados pessoais. */
  resumo: { itens: { linha: string; nome: string }[]; entrega: string }
  pedido: PedidoGuardado | null
  consultadoEm: number | null
  aviso: string | null
}

interface ComprasState {
  compras: Compra[]
  /** false se a última gravação falhou (armazenamento bloqueado ou cheio). */
  persistente: boolean
}

export const useComprasStore = create<ComprasState>(() => ({ compras: [], persistente: true }))

/** Em alguns navegadores (dados do site bloqueados), só LER window.localStorage já lança. */
function disponivel(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage
  } catch {
    return false
  }
}

function lerGravado(): Compra[] | null {
  if (!disponivel()) return null
  try {
    const bruto = window.localStorage.getItem(CHAVE_COMPRAS)
    if (!bruto) return []
    const v = JSON.parse(bruto) as { versao?: number; compras?: Compra[] }
    return v.versao === VERSAO && Array.isArray(v.compras) ? v.compras : null
  } catch {
    return null
  }
}

function gravar(compras: Compra[]): boolean {
  if (!disponivel()) return false
  try {
    if (compras.length === 0) window.localStorage.removeItem(CHAVE_COMPRAS)
    else window.localStorage.setItem(CHAVE_COMPRAS, JSON.stringify({ versao: VERSAO, compras }))
    return true
  } catch {
    return false
  }
}

const ORDEM: Record<EstadoCompra, number> = { enviando: 0, incerto: 1, criado: 2 }
const momento = (c: Compra) => Math.max(c.ultimoEnvioEm, c.consultadoEm ?? 0)

/** Das duas versões de um registro, a mais adiantada (estado; depois, a mais recente). */
function maisAdiantada(a: Compra, b: Compra): Compra {
  if (ORDEM[a.estado] !== ORDEM[b.estado]) return ORDEM[a.estado] > ORDEM[b.estado] ? a : b
  return momento(b) > momento(a) ? b : a
}

/**
 * Junta o gravado com o que esta aba sabe, sem andar para trás. Um registro só
 * desta aba fica se for de pedido criado (um pedido conhecido nunca se perde);
 * os outros, se sumiram do disco, foram resolvidos por outra aba.
 */
export function juntar(gravado: Compra[], memoria: Compra[]): Compra[] {
  const porId = new Map(gravado.map((c) => [c.id, c]))
  for (const m of memoria) {
    const g = porId.get(m.id)
    if (g) porId.set(m.id, maisAdiantada(g, m))
    else if (m.estado === "criado") porId.set(m.id, m)
  }
  return [...porId.values()].sort((a, b) => b.criadaEm - a.criadaEm || (a.id < b.id ? -1 : 1))
}

/** Aplica uma mudança a partir do que está gravado junto com o que esta aba sabe. */
function mudar(f: (compras: Compra[]) => Compra[]): boolean {
  const gravado = lerGravado()
  const memoria = useComprasStore.getState().compras
  const base = gravado ? juntar(gravado, memoria) : memoria
  const novas = podar(f(base), Date.now())
  const ok = gravar(novas)
  useComprasStore.setState({ compras: novas, persistente: ok })
  return ok
}

/** Id do registro de uma compra: as linhas, em ordem (duas abas, mesma compra, mesmo registro). */
export const idDaCompra = (linhas: string[]) => "c:" + [...linhas].sort().join(",")

const mesmasLinhas = (a: string[], b: string[]) => a.length === b.length && a.every((l) => b.includes(l))

export const emAberto = (c: Compra) => c.estado !== "criado"
export const aguardandoPagamento = (c: Compra) => c.estado === "criado" && c.pedido?.status === "pending_payment"

/**
 * Retenção: só as compras resolvidas (pagas, canceladas, entregues) saem, pela
 * idade (30 dias) ou pelo corte (acima de LIMITE_COMPRAS, as mais antigas antes).
 * Compras sem resposta e pedidos aguardando pagamento nunca saem por aqui.
 */
export function podar(compras: Compra[], agora: number): Compra[] {
  const resolvida = (c: Compra) => !emAberto(c) && !aguardandoPagamento(c)
  let lista = compras.filter((c) => !resolvida(c) || agora - c.criadaEm <= RETENCAO_MS)
  const resolvidas = lista
    .filter(resolvida)
    .sort((a, b) => a.criadaEm - b.criadaEm)
  let excesso = lista.length - LIMITE_COMPRAS
  for (const c of resolvidas) {
    if (excesso <= 0) break
    lista = lista.filter((x) => x.id !== c.id)
    excesso--
  }
  return lista
}

/**
 * As compras como estão no aparelho agora: as gravadas, juntas com as desta aba. É
 * para decisões que não podem esperar o evento storage de outra aba (alterar uma peça
 * da sacola ou desfazer uma remoção, UI-14): outra aba pode ter acabado de gravar uma
 * compra, e o aviso dela ainda não chegou. Atualiza esta aba com o que leu.
 */
export function comprasDoAparelho(): Compra[] {
  const memoria = useComprasStore.getState().compras
  const gravado = lerGravado()
  if (!gravado) return memoria
  const juntas = podar(juntar(gravado, memoria), Date.now())
  if (JSON.stringify(juntas) !== JSON.stringify(memoria)) useComprasStore.setState({ compras: juntas })
  return juntas
}

/** Lê o que está gravado (ao abrir a página). */
export function carregarCompras(): void {
  useComprasStore.setState({ compras: podar(lerGravado() ?? [], Date.now()), persistente: armazenamentoFunciona() })
}

/**
 * Atualiza esta aba quando outra muda as compras: junta sem andar para trás e,
 * se esta aba sabia mais (a outra gravou a partir de uma leitura atrasada),
 * regrava. Devolve a função que desliga.
 */
export function sincronizarCompras(): () => void {
  if (!disponivel()) return () => {}
  const aoMudar = (e: StorageEvent) => {
    if (e.key !== CHAVE_COMPRAS && e.key !== null) return
    const gravado = lerGravado() ?? []
    const juntas = podar(juntar(gravado, useComprasStore.getState().compras), Date.now())
    useComprasStore.setState({ compras: juntas })
    if (JSON.stringify(juntas) !== JSON.stringify(gravado)) gravar(juntas)
  }
  window.addEventListener("storage", aoMudar)
  return () => window.removeEventListener("storage", aoMudar)
}

/**
 * Grava a compra ANTES de enviá-la. Mesmas linhas = mesmo registro (o id vem
 * delas): uma compra sem resposta tem o envio atualizado; uma já criada fica
 * como está (as peças já viraram pedido, e o servidor vai devolvê-lo).
 * Um registro ainda "enviando" é um envio de que esta aba não sabe o resultado
 * (outra aba, ou página fechada no meio): o novo envio o marca como incerto, e
 * uma recusa depois disso não apaga o registro.
 * Devolve o registro e se a gravação deu certo. Se não deu, a compra segue (o
 * pedido e o PIX ficam no servidor, e repetir continua seguro), mas a tela não
 * volta depois de recarregar: a store fica com persistente = false e a tela
 * pede para anotar o código.
 */
export function registrarEnvio(envio: EnvioCompra, resumo: Compra["resumo"]): { compra: Compra; gravou: boolean } {
  const linhas = envio.itens.map((i) => i.linha)
  const agora = Date.now()
  let registro: Compra | null = null
  const id = idDaCompra(linhas)
  const gravou = mudar((compras) => {
    const mesma = compras.find((c) => c.id === id) ?? compras.find((c) => emAberto(c) && mesmasLinhas(c.linhas, linhas))
    if (mesma && !emAberto(mesma)) {
      registro = mesma
      return compras
    }
    if (mesma) {
      const incertoDesde = mesma.incertoDesde ?? (mesma.estado === "enviando" ? mesma.ultimoEnvioEm : null)
      registro = { ...mesma, estado: "enviando", envio, resumo, ultimoEnvioEm: agora, incertoDesde, aviso: null }
      return compras.map((c) => (c.id === mesma.id ? registro! : c))
    }
    const nova: Compra = {
      id,
      linhas,
      estado: "enviando",
      criadaEm: agora,
      ultimoEnvioEm: agora,
      incertoDesde: null,
      envio,
      resumo,
      pedido: null,
      consultadoEm: null,
      aviso: null,
    }
    registro = nova
    return [nova, ...compras]
  })
  return { compra: registro!, gravou }
}

/**
 * Muda o registro `base` a partir do que está gravado. Se outra aba gravou ao
 * mesmo tempo e o registro sumiu do disco, ele volta (a partir de `base`).
 */
function mudarRegistro(base: Compra, f: (c: Compra) => Compra | null): void {
  mudar((compras) => {
    const atual = compras.find((c) => c.id === base.id)
    const novo = f(atual ?? base)
    if (!atual) return novo ? [novo, ...compras] : compras
    return novo ? compras.map((c) => (c.id === base.id ? novo : c)) : compras.filter((c) => c.id !== base.id)
  })
}

export function marcarIncerto(base: Compra, aviso: string | null = null): void {
  const agora = Date.now()
  mudarRegistro(base, (c) => (emAberto(c) ? { ...c, estado: "incerto", incertoDesde: c.incertoDesde ?? agora, aviso } : c))
}

/** O registro como compra criada com este pedido: só as linhas e os nomes das peças que estão nele. */
function comoCriado(alvo: Compra, pedido: PedidoGuardado, aviso: string | null, agora: number): Compra {
  const linhas = pedido.linhas.map((l) => l.linha)
  return {
    ...alvo,
    linhas: linhas.length > 0 ? linhas : alvo.linhas,
    estado: "criado",
    envio: null,
    resumo: { ...alvo.resumo, itens: alvo.resumo.itens.filter((i) => linhas.length === 0 || linhas.includes(i.linha)) },
    pedido,
    consultadoEm: agora,
    incertoDesde: null,
    aviso,
  }
}

/**
 * O servidor devolveu o pedido (novo ou já existente). Os dados pessoais saem.
 * Se as linhas da compra estão em mais de um pedido (`outros`), cada um ganha
 * o seu registro: nenhum pagamento pendente fica escondido atrás do primeiro.
 */
export function marcarCriado(
  base: Compra,
  pedido: PedidoGuardado,
  aviso: string | null = null,
  outros: PedidoGuardado[] = []
): void {
  const agora = Date.now()
  const id = base.id
  mudar((compras) => {
    const gravado = compras.find((c) => c.id === id)
    const alvo = gravado ?? base
    if (!gravado) compras = [base, ...compras]
    let lista = compras.map((c) => (c.id === id ? comoCriado(alvo, pedido, aviso, agora) : c))
    for (const p of outros) {
      const idOutro = idDaCompra(p.linhas.map((l) => l.linha))
      const existente = lista.find((c) => c.id === idOutro)
      const novo = comoCriado(existente ?? { ...alvo, id: idOutro }, p, existente?.aviso ?? null, agora)
      lista = existente ? lista.map((c) => (c.id === idOutro ? novo : c)) : [novo, ...lista]
    }
    return lista
  })
}

/** Status e valores consultados agora. */
export function atualizarPedido(id: string, pedido: PedidoGuardado): void {
  const agora = Date.now()
  mudar((compras) => compras.map((c) => (c.id === id ? { ...c, pedido, consultadoEm: agora } : c)))
}

/**
 * Recusa definitiva DESTE envio (`base`: nada foi gravado por ele). Resposta
 * atrasada não apaga nem faz regredir: se o registro já é de pedido criado
 * (outra aba, consulta) ou teve um envio mais novo, fica como está. Se a compra
 * já estava incerta, um envio anterior pode ainda ter criado o pedido: ela
 * continua incerta, com o aviso. Senão, sai.
 */
export function resolverRecusa(base: Compra, aviso: string): void {
  mudarRegistro(base, (c) => {
    if (!emAberto(c) || c.ultimoEnvioEm !== base.ultimoEnvioEm) return c
    return c.incertoDesde ? { ...c, estado: "incerto", aviso } : null
  })
}

/**
 * A consulta (iniciada em `inicio`, com o registro como estava em `base`) não
 * achou pedido com estas linhas. Devolve o que fez:
 *   - "descartada": compra sem resposta, passado PRAZO_INCERTO_MS do último
 *     envio, sem envio novo desde então (a tela avisa; as peças continuam na sacola);
 *   - "incerta": dentro do prazo, um envio sem resposta pode ainda estar em
 *     andamento (registro "enviando" vira "incerto");
 *   - "pedido_removido": o pedido conhecido deixou de existir (foi apagado na loja);
 *   - "nada": o registro mudou enquanto a consulta andava (pedido criado por
 *     outra aba, envio novo): a resposta é velha e não vale.
 */
export function semPedido(base: Compra, inicio: number): "descartada" | "incerta" | "pedido_removido" | "nada" {
  let feito: "descartada" | "incerta" | "pedido_removido" | "nada" = "nada"
  mudar((compras) => {
    const c = compras.find((x) => x.id === base.id)
    if (!c) return compras
    let novo: Compra | null = c
    if (!emAberto(base)) {
      if (!emAberto(c) && c.pedido?.codigo === base.pedido?.codigo) {
        feito = "pedido_removido"
        novo = null
      }
    } else if (emAberto(c) && c.ultimoEnvioEm === base.ultimoEnvioEm) {
      if (inicio - c.ultimoEnvioEm > PRAZO_INCERTO_MS) {
        feito = "descartada"
        novo = null
      } else if (c.estado === "enviando") {
        feito = "incerta"
        novo = { ...c, estado: "incerto", incertoDesde: c.incertoDesde ?? inicio }
      }
    }
    const final = novo
    if (final === c) return compras
    return final ? compras.map((x) => (x.id === c.id ? final : x)) : compras.filter((x) => x.id !== c.id)
  })
  return feito
}

/** Grava e apaga um valor de teste: o armazenamento está funcionando? */
export function armazenamentoFunciona(): boolean {
  if (!disponivel()) return false
  try {
    const chave = `${CHAVE_COMPRAS}-teste`
    window.localStorage.setItem(chave, "1")
    window.localStorage.removeItem(chave)
    return true
  } catch {
    return false
  }
}
