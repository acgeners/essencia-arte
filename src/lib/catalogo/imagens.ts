/**
 * Imagens dos produtos no Storage (onda 3, docs/MELHORIAS-PAINEL.md §8): o nome
 * do arquivo enviado e o que fazer com ele pelo resultado da gravação. Só funções
 * puras; o que sai do Storage é decidido no banco (fila imagens_descartadas,
 * reserva sob a trava da versão do catálogo; caminho_da_imagem: só a pasta
 * products/) e executado em src/server/catalogo/imagens.ts.
 */

import { podeTerGravado, type ErroBanco } from "@/lib/supabase/erros"

export const PASTA_DO_APP = "products/"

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
