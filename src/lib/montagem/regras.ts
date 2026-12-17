/**
 * Regras da montagem de uma peça, num lugar só, usadas pela tela (wizard) e pelo
 * servidor (problemaDaPeca). O banco continua a autoridade final (estoque com
 * EA002, preços e restrições), e as regras daqui só antecipam o que ele faria.
 *
 * - COE-35: disponibilidade igual à do banco, para todos os tipos de opção.
 * - COE-39: escolha ligada tem de ser feita ("2 cores" com a 2ª cor; glitter
 *   com o glitter).
 *
 * Bloco F: a configuração por produto (RO-16, RO-28) está no motor
 * (src/lib/montagem/motor.ts). Daqui ficam opcaoDisponivel (usada pelo catálogo)
 * e escolhasIncompletas (usada na conversão das peças de antes, legado.ts).
 */

/**
 * COE-35: a mesma regra da criação do pedido no banco. Opção física só está
 * disponível com linha de estoque e quantidade maior que zero; opção não física,
 * sempre. Antes, o catálogo calculava isso só para os adicionais e tratava o
 * item físico sem linha de estoque como disponível, e o banco o recusava.
 */
export function opcaoDisponivel(opcao: {
  is_tangible?: boolean | null
  inventory?: { quantity: number | null } | null
}): boolean {
  if (!opcao.is_tangible) return true
  return (opcao.inventory?.quantity ?? 0) > 0
}

export type Escolha = {
  colors?: { primaryId?: string | null; secondaryEnabled?: boolean; secondaryId?: string | null } | null
  glitter?: { enabled?: boolean; glitterId?: string | null } | null
}

export type ProblemaDeEscolha = { campo: "segunda_cor" | "glitter"; mensagem: string }

/** COE-39: escolhas ligadas e não feitas. Vazio quando a peça está completa nesse aspecto. */
export function escolhasIncompletas(e: Escolha): ProblemaDeEscolha[] {
  const problemas: ProblemaDeEscolha[] = []
  if (e.colors?.secondaryEnabled && !e.colors.secondaryId) {
    problemas.push({ campo: "segunda_cor", mensagem: "Escolha a 2ª cor ou desmarque \"2 cores\"." })
  }
  if (e.glitter?.enabled && !e.glitter.glitterId) {
    problemas.push({ campo: "glitter", mensagem: "Escolha o glitter ou desligue \"Glitter & Efeitos\"." })
  }
  return problemas
}

/** Mensagem do servidor para uma peça da sacola com escolha incompleta. */
export const ESCOLHA_INCOMPLETA =
  "Uma peça da sacola tem uma escolha incompleta (2ª cor ou glitter ligados sem escolha). Remova-a e monte de novo."
