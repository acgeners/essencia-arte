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
 *   - a reserva, no banco e sob a trava da versão do catálogo, só pega o que
 *     nenhum produto, em nenhuma situação, usa (referência compartilhada); em uso,
 *     a linha sai da fila e o arquivo fica; reservado ou removido, o gatilho
 *     recusa uma referência nova ao caminho;
 *   - envio cujo salvamento ficou INCERTO: registrado e nunca reservado (a linha
 *     sai se o produto passar a usá-lo; senão, o relatório o lista:
 *     pnpm imagens:orfas);
 *   - falha do Storage (resultado incerto: a remoção pode ter acontecido): a
 *     reserva fica, com a tentativa e o erro, e a referência ao caminho continua
 *     recusada; a nova tentativa vem com a reserva parada há mais de 10 minutos.
 *     Os dados do produto não dependem dela.
 */
import { randomUUID } from "node:crypto"
import { createAdminClient } from "@/lib/supabase/admin"
import { caminhoDoArquivoNovo, conferirImagem, type TipoDeImagem } from "@/lib/catalogo/imagens"

const BUCKET = "essencia_arte"
const LOTE = 100

type Motivo = "envio_sem_gravacao" | "envio_incerto"
export type ImagemEnviada = { url: string; caminho: string }

/**
 * Envia um arquivo já conferido, com nome aleatório e o tipo conferido pelos
 * bytes, sem sobrescrever. Na falha, o caminho volta junto: sem resposta do
 * Storage, o arquivo pode ter sido gravado mesmo assim.
 */
async function enviarImagem(file: File, tipo: TipoDeImagem, gerada: boolean): Promise<{ ok: true; imagem: ImagemEnviada } | { ok: false; caminho: string }> {
  const admin = createAdminClient()
  const caminho = caminhoDoArquivoNovo(tipo, randomUUID(), gerada)
  try {
    const { error } = await admin.storage.from(BUCKET).upload(caminho, file, { upsert: false, contentType: tipo })
    if (error) {
      console.error("imagens: envio recusado pelo Storage:", error.message)
      return { ok: false, caminho }
    }
  } catch (e) {
    console.error("imagens: envio sem resposta do Storage:", e instanceof Error ? e.message : "erro")
    return { ok: false, caminho }
  }
  return { ok: true, imagem: { url: admin.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl, caminho } }
}

export type EnvioDasImagens =
  | { ok: true; enviadas: ImagemEnviada[] }
  /**
   * orfas: os caminhos que podem estar no Storage (os enviados antes da recusa e
   * o da própria recusa, que pode ter sido gravado sem resposta). A gravação não
   * acontece, então nenhum produto os usa: são órfãos certos (envio_sem_gravacao).
   */
  | { ok: false; erro: string; orfas: string[] }

/**
 * As imagens novas de uma gravação do produto (2026-12-22): todas conferidas
 * antes de enviar a primeira (tipo pelos bytes e tamanho); depois, uma a uma.
 * Uma recusa interrompe: a gravação não segue sem o arquivo, e quem chamou
 * registra os órfãos para a limpeza (que só remove o que nenhum produto usa e,
 * se o arquivo não existir, só deixa a lápide). As geradas pela edição com IA
 * (reconhecidas pelo servidor, src/server/ia/procedencia.ts) recebem o prefixo ia-.
 */
export async function enviarImagens(files: File[], { geradas = [] }: { geradas?: readonly boolean[] } = {}): Promise<EnvioDasImagens> {
  const conferidas: { file: File; tipo: TipoDeImagem }[] = []
  for (const file of files) {
    const inicio = new Uint8Array(await file.slice(0, 16).arrayBuffer())
    const c = conferirImagem(file.name, file.size, inicio)
    if (!c.ok) return { ok: false, erro: `${c.erro} Nada foi gravado.`, orfas: [] }
    conferidas.push({ file, tipo: c.tipo })
  }
  const enviadas: ImagemEnviada[] = []
  for (const [i, { file, tipo }] of conferidas.entries()) {
    const r = await enviarImagem(file, tipo, geradas[i] === true)
    if (!r.ok) {
      return {
        ok: false,
        erro: `A imagem "${file.name.slice(0, 80)}" não foi enviada (o armazenamento recusou ou não respondeu). Nada foi gravado: tente de novo.`,
        orfas: [...enviadas.map((e) => e.caminho), r.caminho],
      }
    }
    enviadas.push(r.imagem)
  }
  return { ok: true, enviadas }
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

export type ResultadoDaLimpeza = { removidas: number; falha: string | null }

/**
 * Processa a fila: reserva no banco o que nenhum produto usa, remove do Storage e
 * deixa a lápide. A reserva é feita sob a trava da versão do catálogo, e o gatilho
 * de products recusa referência a um caminho reservado ou removido: nenhum arquivo
 * em uso é removido, nem por uma gravação concorrente (supabase/tests/situacao.sql
 * e tests/concorrencia/situacao.mjs). Chamada depois de uma gravação do produto que
 * terminou, em after(): não atrasa a resposta, e o que não terminar fica na fila
 * (uma reserva parada há mais de 10 minutos é refeita).
 */
export async function limparImagensDescartadas(): Promise<ResultadoDaLimpeza> {
  const admin = createAdminClient()
  const reserva = await admin.rpc("reservar_imagens_para_remocao", { p_limite: LOTE })
  if (reserva.error) return { removidas: 0, falha: `reserva: ${reserva.error.code ?? reserva.error.message}` }
  const reservadas = reserva.data ?? []
  if (reservadas.length === 0) return { removidas: 0, falha: null }
  const caminhos = reservadas.map((r) => r.caminho)

  // Erro do Storage, devolvido ou lançado: o resultado é incerto (a remoção pode ter
  // acontecido mesmo sem a resposta). A reserva FICA: a referência ao caminho
  // continua recusada, também durante as novas tentativas (a reserva parada há mais
  // de 10 minutos é refeita); só a tentativa e o erro são registrados.
  let erro: string | null = null
  try {
    const { error } = await admin.storage.from(BUCKET).remove(caminhos)
    if (error) erro = error.message
  } catch (e) {
    erro = e instanceof Error ? e.message : "falha de comunicação"
  }
  if (erro !== null) {
    for (const r of reservadas) {
      await admin.from("imagens_descartadas")
        .update({ tentativas: r.tentativas + 1, ultimo_erro: `storage: ${erro}`.slice(0, 300) })
        .eq("caminho", r.caminho)
    }
    console.error(`imagens: remoção de ${caminhos.length} arquivo(s) sem confirmação do Storage; seguem reservados:`, erro)
    return { removidas: 0, falha: "storage" }
  }
  // Removido agora, ou já não estava no Storage: lápide (a referência continua recusada).
  const { error: erroLapide } = await admin.from("imagens_descartadas")
    .update({ removida_em: new Date().toISOString(), ultimo_erro: null })
    .in("caminho", caminhos)
  // Sem a lápide, a reserva continua (a referência segue recusada) e a próxima rodada refaz.
  if (erroLapide) console.error("imagens: removidas, mas a lápide não foi gravada:", erroLapide.code ?? erroLapide.message)
  return { removidas: caminhos.length, falha: erroLapide ? "lapide" : null }
}
