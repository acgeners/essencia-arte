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
 * Envio confiável das imagens (2026-12-22; docs/PROPOSTA-FERRAMENTAS-IA.md §5).
 * Camadas, da tela ao Storage:
 *   1. o navegador reduz cada foto (lado maior de até LADO_MAXIMO px) e a grava
 *      de novo (WebP, ou JPEG onde o navegador não grava WebP), o que tira os
 *      metadados da câmera (aparelho, data e, se houver, localização);
 *   2. a tela não envia mais que ENVIO_MAXIMO_BYTES de imagens novas numa
 *      gravação: a Vercel recusa corpos acima de 4,5 MB (o bodySizeLimit do
 *      next.config.ts fica abaixo disso);
 *   3. o servidor confere cada arquivo antes de enviar qualquer um: o tipo pelos
 *      bytes (JPEG, PNG ou WebP; o tipo e o nome informados pelo navegador não
 *      valem) e o tamanho (IMAGEM_MAXIMA_BYTES);
 *   4. o bucket recusa outros tipos e arquivos acima de 5 MiB (migration
 *      20261228000001), também para a service role.
 * Uma recusa em qualquer camada aparece na tela, e o produto não é gravado sem o
 * arquivo (antes, a imagem recusada pelo Storage sumia sem aviso).
 */
export const LADO_MAXIMO = 2000
export const IMAGEM_ALVO_BYTES = 1_500_000
export const IMAGEM_MAXIMA_BYTES = 3 * 1024 * 1024
export const ENVIO_MAXIMO_BYTES = 3.5 * 1024 * 1024
export const IMAGENS_POR_ENVIO = 12

export type TipoDeImagem = "image/jpeg" | "image/png" | "image/webp"
export const EXTENSAO_DO_TIPO: Record<TipoDeImagem, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }

/** O tipo da imagem pelos primeiros bytes (assinatura do formato), ou null. */
export function tipoPelosBytes(b: Uint8Array): TipoDeImagem | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png"
  const ascii = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0))
  if (b.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp"
  return null
}

const mb = (n: number) => (n / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })

export type ConferenciaDaImagem = { ok: true; tipo: TipoDeImagem } | { ok: false; erro: string }

/** A conferência do servidor, arquivo por arquivo (o nome só entra na mensagem). */
export function conferirImagem(nome: string, tamanho: number, inicio: Uint8Array): ConferenciaDaImagem {
  const rotulo = `A imagem "${nome.slice(0, 80)}"`
  if (tamanho <= 0) return { ok: false, erro: `${rotulo} está vazia.` }
  if (tamanho > IMAGEM_MAXIMA_BYTES) return { ok: false, erro: `${rotulo} tem ${mb(tamanho)} MB; o limite é ${mb(IMAGEM_MAXIMA_BYTES)} MB por imagem.` }
  const tipo = tipoPelosBytes(inicio)
  if (!tipo) return { ok: false, erro: `${rotulo} não é JPG, PNG nem WEBP.` }
  return { ok: true, tipo }
}

/**
 * Caminho do arquivo enviado: aleatório (o id), na pasta do app, com a extensão
 * do tipo conferido pelos bytes. O nome aleatório evita sobrescrever um envio
 * simultâneo e adivinhar endereços; não é controle de acesso (o bucket é
 * público pelo endereço).
 *
 * Uma imagem gerada pela edição com IA leva o prefixo ia- (gerada = true). Quem
 * decide é o servidor, pela impressão digital registrada na geração ou pelo
 * manifesto da OpenAI (src/server/ia/procedencia.ts); o nome que vem do navegador
 * nunca conta.
 */
export function caminhoDoArquivoNovo(tipo: TipoDeImagem, id: string, gerada = false): string {
  return `${PASTA_DO_APP}${gerada ? PREFIXO_DAS_GERADAS : ""}${id}.${EXTENSAO_DO_TIPO[tipo]}`
}

export const PREFIXO_DAS_GERADAS = "ia-"

/** Se a imagem salva foi gerada pela edição com IA (o caminho que só o servidor decide). */
export const ehImagemGerada = (url: string) => {
  try {
    return new URL(url).pathname.includes(`/${PASTA_DO_APP}${PREFIXO_DAS_GERADAS}`)
  } catch {
    return false
  }
}

/**
 * A ordem das imagens na gravação, como a tela mostra (capa primeiro). O formulário
 * manda uma marca por imagem ("existente" ou "nova"), na ordem da tela; as
 * existentes e as novas chegam em listas separadas. Antes (até 2026-12-29), as novas
 * iam sempre para o fim, mesmo que a tela as tivesse posto antes; a versão gerada
 * pela IA entra logo depois da original. Sem a ordem, ou com uma ordem que não bate
 * com as listas (app anterior), vale a de antes.
 */
export function ordenarImagens(ordem: readonly unknown[], existentes: readonly string[], novas: readonly string[]): string[] {
  const antes = [...existentes, ...novas]
  if (ordem.length !== antes.length) return antes
  const e = [...existentes]
  const n = [...novas]
  const lista: string[] = []
  for (const marca of ordem) {
    const proxima = marca === "existente" ? e.shift() : marca === "nova" ? n.shift() : undefined
    if (proxima === undefined) return antes
    lista.push(proxima)
  }
  return lista
}

/** As dimensões depois da redução (sem ampliar), com o lado maior até `ladoMaximo`. */
export function dimensoesReduzidas(largura: number, altura: number, ladoMaximo = LADO_MAXIMO): { largura: number; altura: number } {
  const maior = Math.max(largura, altura)
  if (maior <= ladoMaximo) return { largura, altura }
  const f = ladoMaximo / maior
  return { largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) }
}

/** O total das imagens novas cabe numa gravação? Senão, a mensagem. */
export function conferirEnvio(tamanhos: readonly number[]): string | null {
  if (tamanhos.length > IMAGENS_POR_ENVIO) {
    return `São ${tamanhos.length} imagens novas; o limite é ${IMAGENS_POR_ENVIO} por gravação. Salve com menos e acrescente as outras depois.`
  }
  const total = tamanhos.reduce((a, b) => a + b, 0)
  if (total > ENVIO_MAXIMO_BYTES) {
    return `As imagens novas somam ${mb(total)} MB; o limite é ${mb(ENVIO_MAXIMO_BYTES)} MB por gravação. Salve com menos imagens novas e acrescente as outras depois.`
  }
  return null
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
