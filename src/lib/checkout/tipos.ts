/**
 * Tipos da compra (item 38), usados pelo navegador e pelo servidor.
 *
 * Uma compra é identificada pelas LINHAS da sacola que ela leva: cada peça
 * ganha um id aleatório quando entra na sacola (CartItem.id), que nunca muda.
 * Repetir a compra com as mesmas linhas devolve o mesmo pedido; comprar as
 * mesmas peças de novo, de propósito, exige pô-las de novo na sacola (linhas
 * novas). O banco garante que uma linha vira no máximo um item de pedido.
 */

import type { OrderStatus } from "@/lib/constants"
import type { Delivery } from "@/lib/delivery"
import type { PecaDaSacola } from "@/lib/montagem/peca"

export interface DadosCliente {
  name: string
  phone: string
  email: string
  notes: string
}

/** Valores em centavos inteiros (a mesma conta dos dois lados, sem arredondamento de reais). */
export interface ValoresCentavos {
  subtotal: number
  frete: number
  total: number
  entrada: number
  saldo: number
}

/**
 * O que a tela de confirmação mostrou ao cliente no "Confirmar e pagar" (o saldo
 * não aparece). Bloco F (§17.6): também o preço de CADA peça, comparado peça a
 * peça no servidor; sem ele (envio de antes), "valores mudaram" e o cliente confirma de novo.
 */
export type ValoresExibidos = Omit<ValoresCentavos, "saldo"> & { itens?: PrecoDaLinha[] }

export interface ItemDaCompra {
  /** Id da linha da sacola: identifica a peça nesta compra. */
  linha: string
  peca: PecaDaSacola
}

export interface EntradaCompra {
  itens: ItemDaCompra[]
  entrega: Delivery
  cliente: DadosCliente
  exibido: ValoresExibidos
}

export interface PrecoDaLinha {
  linha: string
  precoCentavos: number
}

export interface PedidoDaCompra {
  codigo: string
  status: OrderStatus
  valores: ValoresCentavos
  /** Só com o pedido aguardando pagamento: o PIX gravado no pedido. */
  pix: { copiaECola: string; txid: string } | null
  /** As linhas enviadas que estão neste pedido, com o preço gravado de cada uma. */
  linhas: PrecoDaLinha[]
  /** Quantas peças o pedido tem ao todo (pode ter peças de outra compra, se as compras se sobrepuseram). */
  pecas: number
  /** Só com o pedido aguardando pagamento: até quando pagar a entrada (ISO, calculado no servidor; item 39a). */
  pagarAte: string | null
  /**
   * Só com o pedido aguardando pagamento e algum pagamento já registrado no livro
   * financeiro (item 39c-2a), em centavos. Nesse caso o PIX da entrada inteira não
   * vem: a tela diz quanto falta. Ausente em pedidos guardados antes do livro.
   */
  pagamentoRegistrado?: { recebido: number; falta: number } | null
  /** Só com o pedido aguardando pagamento: a leitura do livro falhou (sem o PIX; verificar de novo). */
  pagamentoIndisponivel?: boolean
}

/** "limite": pedidos demais aguardando pagamento por telefone ou por origem (item 39b). */
export type MotivoRecusa = "dados" | "esgotado" | "pagamento_indisponivel" | "temporario" | "limite"

/**
 * Resultado de finalizarCompra. "recusado" e "valores_mudaram" são definitivos
 * para ESTE envio: nada foi gravado por ele. "incerto": o servidor chamou o
 * banco e não soube o resultado; a mesma compra pode ser repetida com segurança.
 */
export type ResultadoCompra =
  | { estado: "criado"; pedido: PedidoDaCompra; repeticao: boolean }
  /** `outros`: outros pedidos com linhas desta compra (compras sobrepostas), para nenhum ficar escondido. */
  | { estado: "ja_comprado"; pedido: PedidoDaCompra; outros: PedidoDaCompra[]; mensagem: string }
  | { estado: "valores_mudaram"; valores: ValoresCentavos; itens: PrecoDaLinha[]; mensagem: string }
  /** `linha`: a peça da sacola a revisar (D2), quando a recusa é de uma peça. */
  | { estado: "recusado"; motivo: MotivoRecusa; mensagem: string; linha?: string }
  | { estado: "incerto"; mensagem: string }

/**
 * Resultado de simularCompra (modo demonstração, portfólio): as mesmas
 * validações e valores da compra de verdade, mas nada é gravado e não há PIX.
 * O "pedido" existe só na tela, com código DEMO-.
 */
export type ResultadoSimulacao =
  | { estado: "simulado"; pedido: PedidoDaCompra }
  | Extract<ResultadoCompra, { estado: "valores_mudaram" | "recusado" }>

export type ResultadoConsulta =
  | { estado: "encontrado"; pedido: PedidoDaCompra; outros: PedidoDaCompra[] }
  | { estado: "nao_encontrado" }
  | { estado: "erro" }
