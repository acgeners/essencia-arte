/**
 * A configuração da edição de fotografias com IA. Só no servidor: a chave nunca
 * sai daqui (não vai para o navegador, para logs nem para mensagens de erro).
 *
 * Uma variável só liga a ferramenta e diz o provedor (lida em tempo de execução):
 *   - IA_FOTOS=openai: o provedor real, com OPENAI_API_KEY. Só vale com a trava do
 *     código liberada (CHAMADAS_REAIS, abaixo);
 *   - IA_FOTOS=simulado: o provedor simulado, sem rede (desenvolvimento e testes).
 *     Recusado no ambiente Production da Vercel;
 *   - ausente ou qualquer outro valor: desligada (o botão "IA" nem aparece).
 * A chave sozinha não liga nada: o .env.local pode ter a chave da prova de conceito,
 * e o `pnpm dev:local` fixa IA_FOTOS=simulado e a chave vazia.
 *
 * IA_FOTOS_EXEMPLOS (só no simulado e fora do build de produção): uma pasta local com
 * resultados já existentes para devolver no lugar da foto, por produto, modo e paleta
 * (a avaliação visual no painel local; src/server/ia/simulado.ts).
 */

/**
 * A trava das chamadas reais, como a da prova de conceito: enquanto `liberadas` for
 * false, IA_FOTOS=openai não chama a OpenAI, nem com a chave configurada. Liberar é
 * uma mudança no código, com a autorização da Ana para a validação mínima com a API
 * real (§5.7, etapa 8).
 */
export const CHAMADAS_REAIS = {
  liberadas: false,
  motivo: "as chamadas reais aguardam a autorização da validação mínima com a API real (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.7, etapa 8)",
} as const

export type ConfiguracaoDasFotos =
  | { estado: "desligada"; motivo: string }
  | { estado: "simulado"; exemplos: string | null }
  | { estado: "openai"; chave: string }

const FORMATO_DA_CHAVE = /^sk-[A-Za-z0-9_-]{20,}$/

export function lerConfiguracaoDasFotos(env: Record<string, string | undefined> = process.env, travas: { liberadas: boolean } = CHAMADAS_REAIS): ConfiguracaoDasFotos {
  const valor = env.IA_FOTOS?.trim()
  if (valor === "simulado") {
    if (env.VERCEL_ENV === "production") return { estado: "desligada", motivo: "o simulado não roda no ambiente Production" }
    const exemplos = env.NODE_ENV !== "production" ? env.IA_FOTOS_EXEMPLOS?.trim() || null : null
    return { estado: "simulado", exemplos }
  }
  if (valor === "openai") {
    if (!travas.liberadas) return { estado: "desligada", motivo: "chamadas reais bloqueadas no código" }
    const chave = env.OPENAI_API_KEY?.trim() ?? ""
    if (!FORMATO_DA_CHAVE.test(chave)) return { estado: "desligada", motivo: "a chave da OpenAI está ausente ou fora do formato" }
    return { estado: "openai", chave }
  }
  return { estado: "desligada", motivo: "IA_FOTOS não está ligada" }
}

/** Se o botão "IA" aparece no formulário do produto. */
export const ferramentaDasFotosLigada = () => lerConfiguracaoDasFotos().estado !== "desligada"
