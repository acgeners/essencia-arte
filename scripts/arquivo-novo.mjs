// Nome de arquivo novo para registros com data (linha de base, HIG-17): a data
// vai até os segundos e o nome nunca é o de um arquivo existente nem o da
// referência de uma comparação. Sem isto, duas linhas de base no mesmo minuto
// tinham o mesmo nome, e a comparação gravava por cima da referência e a
// comparava com ela mesma ("nada mudou").

import { existsSync } from "node:fs"
import { join, resolve } from "node:path"

/**
 * @param {string} pasta
 * @param {string} prefixo ex.: "linha-de-base"
 * @param {string} criadoEm data ISO (ex.: new Date().toISOString())
 * @param {{ referencia?: string | null, existe?: (caminho: string) => boolean }} [opcoes]
 * @returns {string} caminho absoluto que ainda não existe e não é a referência
 */
export function arquivoNovo(pasta, prefixo, criadoEm, { referencia = null, existe = existsSync } = {}) {
  const base = join(resolve(pasta), `${prefixo}-${criadoEm.slice(0, 19).replace(/[:T]/g, "-")}`)
  const ref = referencia ? resolve(referencia) : null
  let arquivo = `${base}.json`
  for (let n = 2; existe(arquivo) || arquivo === ref; n++) arquivo = `${base}-${n}.json`
  return arquivo
}
