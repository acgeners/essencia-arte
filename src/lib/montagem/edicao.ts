/**
 * Alteração de uma peça da sacola (UI-14; docs/PROPOSTA-ACABAMENTO-UX.md, entrega 1).
 *
 * Antes, "Revisar" levava a peça para a montagem e salvar acrescentava uma linha
 * nova: a original ficava na sacola (duas peças; depois de uma recusa do servidor,
 * a recusada continuava lá). Agora a montagem sabe qual linha está alterando, e
 * salvar troca essa linha, no mesmo lugar.
 *
 * Regras puras, sem React nem armazenamento, para a tela e os testes.
 */
import type { EdicaoDaSacola } from "@/stores/wizard-store"

export type SituacaoDaEdicao =
  /** Peça nova: salvar acrescenta uma linha. */
  | "nenhuma"
  /** A linha está na sacola e pode ser trocada. */
  | "ativa"
  /** A linha não está mais na sacola (removida ou comprada, nesta ou em outra aba). */
  | "linha_ausente"
  /**
   * A linha está numa compra enviada e ainda sem resposta. Trocá-la agora deixaria
   * a peça alterada fora da compra que talvez vire pedido: espera a resposta.
   */
  | "em_compra"

export const AVISO_EM_COMPRA =
  "Esta peça está numa compra que ainda espera a resposta da loja. Aguarde a resposta antes de alterá-la."
export const AVISO_JA_EM_PEDIDO =
  "Esta peça já virou pedido (em outra aba ou janela), por isso não voltou para a sacola. O pedido aparece no aviso acima."
export const AVISO_LINHA_AUSENTE =
  "A peça original não está mais na sacola: foi removida ou comprada (nesta ou em outra aba). Você pode adicionar esta versão como uma peça nova ou descartar as alterações."

export function situacaoDaEdicao({
  edicao,
  linhasDaSacola,
  linhasEmCompraAberta,
  sacolaCarregada,
}: {
  edicao: EdicaoDaSacola | null | undefined
  linhasDaSacola: ReadonlyArray<string>
  /** Linhas das compras enviadas e ainda sem resposta (compras-store, emAberto). */
  linhasEmCompraAberta: ReadonlyArray<string>
  /** Enquanto a sacola não carregou do aparelho, a ausência da linha não quer dizer nada. */
  sacolaCarregada: boolean
}): SituacaoDaEdicao {
  if (!edicao?.linha) return "nenhuma"
  if (linhasEmCompraAberta.includes(edicao.linha)) return "em_compra"
  if (!sacolaCarregada || linhasDaSacola.includes(edicao.linha)) return "ativa"
  return "linha_ausente"
}

/**
 * A peça que vai para a sacola, a partir do estado da montagem: sem o que é só da
 * tela (a alteração em curso, a marca de carregamento e as ações da store). O resto
 * fica como antes, para não mudar o que as sacolas gravadas e o servidor já conhecem.
 */
export function pecaDaMontagem(estado: object): Record<string, unknown> {
  const peca: Record<string, unknown> = {}
  for (const [chave, valor] of Object.entries(estado)) {
    if (chave === "edicao" || chave === "hasHydrated" || typeof valor === "function") continue
    peca[chave] = valor
  }
  return peca
}
