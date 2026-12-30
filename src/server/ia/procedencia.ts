/**
 * A procedência das imagens geradas, ao salvar o produto (docs/PROPOSTA-FERRAMENTAS-IA.md,
 * §5.7, ponto 4): o servidor decide quais arquivos novos são versões geradas pela
 * edição com IA, sem confiar no nome que vem do navegador.
 *
 *   1. a impressão digital (SHA-256) do arquivo bate com uma geração concluída da
 *      mesma conta (gravada no registro ao concluir): bytes iguais, o mesmo arquivo;
 *   2. senão, o arquivo traz o manifesto C2PA da OpenAI (a leitura dos blocos, sem
 *      validar a assinatura).
 * Essas recebem o caminho products/ia-<uuid>; depois da gravação, o caminho fica
 * ligado à geração no registro. Uma falha aqui nunca impede o salvamento: o arquivo
 * vai com o nome comum, e o log registra.
 *
 * Só no servidor, depois de requireAdmin (nas ações do produto).
 */
import { createHash } from "node:crypto"
import { procedenciaNaImagem } from "@/lib/ia/fotos/procedencia"
import { impressoesConhecidas, registrarCaminho } from "./registro"

export type Reconhecimento = { gerada: boolean; sha256: string; registrada: boolean }

export async function reconhecerGeradas(conta: string, files: readonly File[], { consultarRegistro }: { consultarRegistro: boolean }): Promise<Reconhecimento[]> {
  if (files.length === 0) return []
  try {
    const lidos = await Promise.all(files.map(async (f) => {
      const bytes = new Uint8Array(await f.arrayBuffer())
      return { sha256: createHash("sha256").update(bytes).digest("hex"), c2pa: procedenciaNaImagem(bytes).openai }
    }))
    let conhecidas = new Set<string>()
    // Com a ferramenta desligada, o registro não é consultado (pode nem existir ainda
    // no banco); o manifesto continua valendo.
    if (consultarRegistro) {
      try {
        conhecidas = await impressoesConhecidas(conta, [...new Set(lidos.map((l) => l.sha256))])
      } catch (e) {
        console.error("ia: não deu para conferir as impressões digitais ao salvar:", e instanceof Error ? e.message : "erro")
      }
    }
    return lidos.map((l) => ({ sha256: l.sha256, registrada: conhecidas.has(l.sha256), gerada: conhecidas.has(l.sha256) || l.c2pa }))
  } catch (e) {
    console.error("ia: reconhecimento das imagens geradas interrompido:", e instanceof Error ? e.message : "erro")
    return files.map(() => ({ gerada: false, sha256: "", registrada: false }))
  }
}

/** Depois da gravação: liga cada arquivo gerado (com geração registrada) ao caminho salvo. */
export async function registrarGeradas(conta: string, caminhos: readonly string[], reconhecidas: readonly Reconhecimento[]): Promise<void> {
  for (const [i, r] of reconhecidas.entries()) {
    const caminho = caminhos[i]
    if (r.registrada && caminho) await registrarCaminho(conta, r.sha256, caminho)
  }
}
