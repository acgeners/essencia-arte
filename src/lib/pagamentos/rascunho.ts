/**
 * Rascunho de um lançamento do livro financeiro (item 39c-2a), guardado no
 * navegador com a CHAVE do envio. A chave nasce quando o formulário abre e só é
 * descartada quando o resultado é certo (gravado, ou recusado sem gravar).
 *
 * Por quê: se a resposta se perde (rede, servidor, página recarregada no meio),
 * o próximo envio leva a MESMA chave, e o banco devolve o lançamento já gravado
 * em vez de criar outro. Uma chave nova a cada tentativa duplicaria o registro.
 *
 * Sem armazenamento (modo privado, bloqueio), tudo continua funcionando, só que
 * a chave vive enquanto a página estiver aberta; o aviso de lançamento igual e o
 * identificador da transação continuam como defesa no banco.
 */

export type TipoRascunho = "recebimento" | "saida" | "aplicacao" | "confirmar_pagamento" | "confirmar_entrega" | `anulacao:${string}`

export type Rascunho = {
  chave: string
  pedido: string
  tipo: TipoRascunho
  campos: Record<string, string>
  /** "incerto": um envio ficou sem resposta; o próximo usa a mesma chave. */
  estado: "editando" | "incerto"
  atualizadoEm: number
}

const PREFIXO = "essencia:livro:"

type Armazenamento = Pick<Storage, "getItem" | "setItem" | "removeItem">

const TESTE = `${PREFIXO}teste`

// A sondagem (gravar e apagar uma chave de teste) acontece UMA vez por página.
// Antes ela rodava a cada leitura; como toda gravação no localStorage dispara o
// evento "storage" nas outras abas, e cada aba relia os rascunhos ao recebê-lo,
// duas abas de pedido abertas ficavam se provocando sem fim e travavam o
// navegador (HIG-23, achado pelo teste de duas abas do HIG-19).
let sondado: Armazenamento | null | undefined

function armazenamento(): Armazenamento | null {
  if (typeof window === "undefined") return null
  if (sondado !== undefined) return sondado
  try {
    if (!window.localStorage) return (sondado = null)
    window.localStorage.setItem(TESTE, "1")
    window.localStorage.removeItem(TESTE)
    return (sondado = window.localStorage)
  } catch {
    return (sondado = null)
  }
}

const nome = (pedido: string, tipo: TipoRascunho) => `${PREFIXO}${pedido}:${tipo}`
const EVENTO = "essencia:livro-rascunho"

/** Só interessa a mudança de um rascunho (ou a limpeza geral), nunca a sondagem. */
export function mudouRascunho(chave: string | null): boolean {
  return chave === null || (chave.startsWith(PREFIXO) && chave !== TESTE)
}

function avisar() {
  try {
    window.dispatchEvent(new Event(EVENTO))
  } catch {
    // fora do navegador
  }
}

/** Para useSyncExternalStore: avisa quando um rascunho muda (nesta aba ou em outra). */
export function assinarRascunhos(aviso: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const deOutraAba = (e: StorageEvent) => {
    if (mudouRascunho(e.key)) aviso()
  }
  window.addEventListener(EVENTO, aviso)
  window.addEventListener("storage", deOutraAba)
  return () => {
    window.removeEventListener(EVENTO, aviso)
    window.removeEventListener("storage", deOutraAba)
  }
}

export function novaChave(): string {
  return crypto.randomUUID()
}

export function lerRascunho(pedido: string, tipo: TipoRascunho, a: Armazenamento | null = armazenamento()): Rascunho | null {
  if (!a) return null
  try {
    const bruto = a.getItem(nome(pedido, tipo))
    if (!bruto) return null
    const r = JSON.parse(bruto) as Rascunho
    const valido =
      typeof r?.chave === "string" && /^[0-9a-f-]{36}$/i.test(r.chave) && r.pedido === pedido && r.tipo === tipo &&
      (r.estado === "editando" || r.estado === "incerto") && typeof r.campos === "object" && r.campos !== null
    return valido ? r : null
  } catch {
    return null
  }
}

/** Guarda o rascunho (com o horário de agora); devolve false se não há onde guardar. */
export function guardarRascunho(r: Omit<Rascunho, "atualizadoEm">, a: Armazenamento | null = armazenamento()): boolean {
  if (!a) return false
  try {
    a.setItem(nome(r.pedido, r.tipo), JSON.stringify({ ...r, atualizadoEm: Date.now() }))
    avisar()
    return true
  } catch {
    return false
  }
}

export function apagarRascunho(pedido: string, tipo: TipoRascunho, a: Armazenamento | null = armazenamento()): void {
  try {
    a?.removeItem(nome(pedido, tipo))
    avisar()
  } catch {
    // sem armazenamento: nada a apagar
  }
}

/** Rascunhos com envio sem resposta deste pedido (para avisar ao abrir a página). */
export function rascunhosIncertos(pedido: string, tipos: TipoRascunho[], a: Armazenamento | null = armazenamento()): Rascunho[] {
  return tipos.map((t) => lerRascunho(pedido, t, a)).filter((r): r is Rascunho => r?.estado === "incerto")
}
