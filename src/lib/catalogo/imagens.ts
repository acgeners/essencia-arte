/**
 * Imagens dos produtos no Storage (onda 3, docs/MELHORIAS-PAINEL.md §8): o que é
 * arquivo do app, o que saiu de um produto e o que pode sair do Storage. Só
 * funções puras; a remoção de verdade está em src/server/catalogo/imagens.ts.
 *
 * Arquivo do app = um arquivo direto na pasta products/ do bucket essencia_arte
 * (onde o painel envia). As outras pastas (fotos postas à mão), outros buckets,
 * endereços externos e data: nunca são candidatos a remoção. A comparação é pelo
 * caminho, não pelo endereço inteiro: o mesmo arquivo pode chegar por outro host
 * (o mesmo critério da função caminho_da_imagem do banco).
 */

import { podeTerGravado, type ErroBanco } from "@/lib/supabase/erros"

export const PASTA_DO_APP = "products/"
const CAMINHO_DO_APP = /\/storage\/v1\/object\/public\/essencia_arte\/(products\/[^/?#]+)$/

/** O caminho do arquivo do app no bucket, ou null. */
export function caminhoDaImagem(url: string): string | null {
  return CAMINHO_DO_APP.exec(url)?.[1] ?? null
}

/** Os caminhos do app que estavam em `antes` e não estão em `depois`, sem repetição. */
export function caminhosRetirados(antes: readonly string[], depois: readonly string[]): string[] {
  const ficam = new Set(depois.map(caminhoDaImagem).filter((c): c is string => !!c))
  const saem = antes.map(caminhoDaImagem).filter((c): c is string => !!c && !ficam.has(c))
  return [...new Set(saem)]
}

/** Dos candidatos, os que nenhum produto usa (remover) e os que algum usa (ficam). */
export function planoDeRemocao(candidatos: readonly string[], emUso: ReadonlySet<string>): { remover: string[]; emUso: string[] } {
  const unicos = [...new Set(candidatos)]
  return { remover: unicos.filter((c) => !emUso.has(c)), emUso: unicos.filter((c) => emUso.has(c)) }
}

/**
 * Nome do arquivo enviado: aleatório (o id), na pasta do app, com a extensão do
 * original só se for simples (letras e números, até 5); senão, jpg. O nome
 * aleatório evita sobrescrever um envio simultâneo e adivinhar endereços; não é
 * controle de acesso (o bucket é público pelo endereço).
 */
export function nomeDoArquivoNovo(nomeOriginal: string, id: string): string {
  const partes = nomeOriginal.split(".")
  const ext = partes.length > 1 ? partes.pop()!.toLowerCase() : ""
  return `${PASTA_DO_APP}${id}.${/^[a-z0-9]{1,5}$/.test(ext) ? ext : "jpg"}`
}

/**
 * O que fazer com os arquivos enviados, pelo resultado da gravação do produto:
 *   - "no_produto": gravou; o produto os usa;
 *   - "envio_sem_gravacao": recusa definitiva do banco (a transação foi desfeita);
 *     nenhum produto os usa, e eles podem sair;
 *   - "envio_incerto": falha de comunicação ou erro que não prova que nada foi
 *     gravado (podeTerGravado); na dúvida, ficam, registrados como possíveis órfãos.
 */
export type DestinoDosEnvios = "no_produto" | "envio_sem_gravacao" | "envio_incerto"
export function destinoDosEnvios(erro: ErroBanco | null, incerto: boolean): DestinoDosEnvios {
  if (incerto) return "envio_incerto"
  if (!erro) return "no_produto"
  return podeTerGravado(erro) ? "envio_incerto" : "envio_sem_gravacao"
}
