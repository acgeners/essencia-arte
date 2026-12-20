/**
 * Imagens dos produtos no Storage (onda 3, docs/MELHORIAS-PAINEL.md §8): envio,
 * registro dos possíveis órfãos e limpeza segura. Só no servidor (service role).
 *
 * A fonte da limpeza é a fila do banco (public.imagens_descartadas): o gatilho de
 * products a grava NA MESMA TRANSAÇÃO em que a imagem sai do produto (edição ou
 * exclusão). Por isso um salvamento de resultado incerto não precisa de palpite:
 * se gravou, a fila tem o caminho; se não gravou, a imagem continua no produto.
 *
 * Regras (na dúvida, o arquivo fica e a linha também):
 *   - só arquivos da pasta do app (products/); as fotos postas à mão em outras
 *     pastas nunca entram (caminho_da_imagem);
 *   - antes de remover, confere que nenhum produto, em nenhuma situação, usa o
 *     caminho (referência compartilhada); em uso, a linha sai da fila e o arquivo fica;
 *   - envio cujo salvamento ficou INCERTO: registrado e nunca removido sozinho (a
 *     linha sai se o produto passar a usá-lo; senão, o relatório o lista:
 *     pnpm imagens:orfas);
 *   - falha do Storage: a linha fica, com a tentativa e o erro; os dados do produto
 *     não dependem dela;
 *   - depois da remoção, confere de novo: uma referência nova (que nenhuma tela do
 *     painel cria: o endereço de um arquivo só existe no produto que o enviou, e
 *     uma tela desatualizada recebe EA009) é registrada como erro, não apagada.
 */
import { randomUUID } from "node:crypto"
import { createAdminClient } from "@/lib/supabase/admin"
import { caminhoDaImagem, nomeDoArquivoNovo, planoDeRemocao } from "@/lib/catalogo/imagens"

const BUCKET = "essencia_arte"
const LOTE = 100

type Motivo = "envio_sem_gravacao" | "envio_incerto"
export type ImagemEnviada = { url: string; caminho: string }

/** Envia um arquivo com nome aleatório, sem sobrescrever. null se o Storage recusou. */
export async function enviarImagem(file: File): Promise<ImagemEnviada | null> {
  const admin = createAdminClient()
  const caminho = nomeDoArquivoNovo(file.name, randomUUID())
  const { error } = await admin.storage.from(BUCKET).upload(caminho, file, { upsert: false, contentType: file.type || undefined })
  if (error) {
    console.error("imagens: envio recusado pelo Storage:", error.message)
    return null
  }
  return { url: admin.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl, caminho }
}

/** Registra envios que não chegaram a um produto (ou podem não ter chegado). Falha: só o log. */
export async function registrarEnvios(caminhos: string[], motivo: Motivo): Promise<void> {
  if (caminhos.length === 0) return
  const { error } = await createAdminClient()
    .from("imagens_descartadas")
    .upsert(caminhos.map((caminho) => ({ caminho, motivo })), { onConflict: "caminho", ignoreDuplicates: true })
  // O arquivo fica no Storage; o relatório (pnpm imagens:orfas) o encontra pela comparação com os produtos.
  if (error) console.error(`imagens: não deu para registrar ${caminhos.length} envio(s) (${motivo}):`, error.code ?? error.message)
}

/** Os caminhos do app que algum produto usa agora (qualquer situação). null se não deu para ler. */
async function caminhosEmUso(admin: ReturnType<typeof createAdminClient>): Promise<Set<string> | null> {
  const { data, error } = await admin.from("products").select("images")
  if (error || !data) return null
  return new Set(data.flatMap((p) => (p.images ?? []).map(caminhoDaImagem)).filter((c): c is string => !!c))
}

export type ResultadoDaLimpeza = { removidas: number; emUso: number; mantidas: number; falha: string | null }

/**
 * Processa a fila: remove do Storage o que nenhum produto usa. Chamada depois de
 * uma gravação do produto que terminou (sucesso ou recusa definitiva), em after():
 * não atrasa a resposta, e o que não terminar fica na fila para a próxima vez.
 */
export async function limparImagensDescartadas(): Promise<ResultadoDaLimpeza> {
  const admin = createAdminClient()
  const fila = await admin.from("imagens_descartadas").select("caminho, motivo, tentativas").order("registrada_em").limit(LOTE)
  if (fila.error) return { removidas: 0, emUso: 0, mantidas: 0, falha: `fila: ${fila.error.code ?? fila.error.message}` }
  const linhas = fila.data ?? []
  if (linhas.length === 0) return { removidas: 0, emUso: 0, mantidas: 0, falha: null }

  const emUso = await caminhosEmUso(admin)
  if (!emUso) return { removidas: 0, emUso: 0, mantidas: linhas.length, falha: "leitura dos produtos" }
  const plano = planoDeRemocao(linhas.map((l) => l.caminho), emUso)

  // Em uso: não é órfão (o produto passou a usar, ou o salvamento incerto gravou). A linha sai.
  for (const caminho of plano.emUso) await admin.from("imagens_descartadas").delete().eq("caminho", caminho)

  // Incerto: nunca removido sozinho.
  const incertos = new Set(linhas.filter((l) => l.motivo === "envio_incerto").map((l) => l.caminho))
  const remover = plano.remover.filter((c) => !incertos.has(c))
  if (remover.length === 0) return { removidas: 0, emUso: plano.emUso.length, mantidas: incertos.size, falha: null }

  const { data, error } = await admin.storage.from(BUCKET).remove(remover)
  if (error) {
    const tentativas = new Map(linhas.map((l) => [l.caminho, l.tentativas]))
    for (const caminho of remover) {
      await admin.from("imagens_descartadas")
        .update({ tentativas: (tentativas.get(caminho) ?? 0) + 1, ultimo_erro: `storage: ${error.message}`.slice(0, 300) })
        .eq("caminho", caminho)
    }
    console.error(`imagens: o Storage recusou a remoção de ${remover.length} arquivo(s); ficam na fila:`, error.message)
    return { removidas: 0, emUso: plano.emUso.length, mantidas: remover.length + incertos.size, falha: "storage" }
  }

  // Conferência depois: nenhuma referência nova a um arquivo removido.
  const depois = await caminhosEmUso(admin)
  const voltaram = depois ? remover.filter((c) => depois.has(c)) : []
  for (const caminho of remover) {
    if (voltaram.includes(caminho)) {
      await admin.from("imagens_descartadas").update({ ultimo_erro: "referencia_apos_remocao" }).eq("caminho", caminho)
    } else {
      // Removido agora, ou já não estava no Storage: resolvido.
      await admin.from("imagens_descartadas").delete().eq("caminho", caminho)
    }
  }
  if (voltaram.length) console.error(`imagens: ${voltaram.length} arquivo(s) removido(s) voltaram a ser usados por um produto; registrado na fila.`)
  return { removidas: (data ?? []).length, emUso: plano.emUso.length, mantidas: incertos.size, falha: voltaram.length ? "referencia_apos_remocao" : null }
}
