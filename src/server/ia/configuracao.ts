/**
 * A configuração da edição de fotografias com IA. Só no servidor: a chave nunca
 * sai daqui (não vai para o navegador, para logs nem para mensagens de erro).
 *
 * Uma variável só liga a ferramenta e diz o provedor (lida em tempo de execução):
 *   - IA_FOTOS=openai: o provedor real, com OPENAI_API_KEY. Só vale com a trava do
 *     código liberada (CHAMADAS_REAIS, abaixo) e só no ambiente Production da Vercel:
 *     um build de produção com VERCEL_ENV=production (noProductionDaVercel). O
 *     `next dev`, os testes, as prévias e um `next start` local nunca chamam a API,
 *     nem com a trava liberada e a chave (requisito da etapa 8, decisão da Ana em
 *     2026-12-30). O cliente da OpenAI repete a mesma regra (provedores.ts);
 *   - IA_FOTOS=simulado: o provedor simulado, sem rede. Só em desenvolvimento e testes
 *     (fora de qualquer build de produção e do Production da Vercel);
 *   - ausente ou qualquer outro valor: desligada (o botão "IA" nem aparece).
 *
 * As prévias da Vercel (VERCEL_ENV=preview) ficam sempre desligadas, seja qual for a
 * configuração: elas usam o banco de produção (o registro, a cota e o Storage), e uma
 * variável marcada para todos os ambientes não pode ligar a ferramenta nelas. Num build
 * de produção sem VERCEL_ENV (as variáveis de sistema da Vercel não expostas, ou um
 * `next start` local), nada liga: na dúvida, desligada.
 *
 * A chave sozinha não liga nada: o .env.local pode ter a chave da prova de conceito,
 * e o `pnpm dev:local` fixa IA_FOTOS=simulado e a chave vazia. Com a regra acima, nem
 * IA_FOTOS=openai no .env.local chama a API fora do Production da Vercel.
 *
 * IA_FOTOS_EXEMPLOS (só no simulado e fora do build de produção): uma pasta local com
 * resultados já existentes para devolver no lugar da foto, por produto, modo e paleta
 * (a avaliação visual no painel local; src/server/ia/simulado.ts).
 */

/**
 * A trava das chamadas reais, como a da prova de conceito: com `liberadas` em false,
 * IA_FOTOS=openai não chama a OpenAI, nem com a chave configurada.
 *
 * Liberada na etapa 8 (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.10), com a autorização da
 * Ana. Mesmo liberada, só o ambiente Production da Vercel chama a API
 * (noProductionDaVercel, abaixo). O desligamento de emergência é o revert deste
 * commit, que fecha a trava de novo (pré-autorizado pela Ana para problemas de
 * segurança, cobrança ou integridade); o imediato é revogar a chave na OpenAI.
 */
export const CHAMADAS_REAIS = {
  liberadas: true,
  motivo: "liberadas na etapa 8, só no ambiente Production da Vercel (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.10)",
} as const

export type ConfiguracaoDasFotos =
  | { estado: "desligada"; motivo: string }
  | { estado: "simulado"; exemplos: string | null }
  | { estado: "openai"; chave: string }

const FORMATO_DA_CHAVE = /^sk-[A-Za-z0-9_-]{20,}$/

/**
 * O único ambiente em que a API real pode ser chamada: um build de produção no
 * ambiente Production da Vercel. As duas condições juntas: o `next dev` com
 * VERCEL_ENV=production (por exemplo, um `vercel env pull` do Production) continua
 * fora, e um build de produção sem VERCEL_ENV (um `next start` local) também.
 */
export const noProductionDaVercel = (env: Record<string, string | undefined> = process.env) =>
  env.NODE_ENV === "production" && env.VERCEL_ENV === "production"

export function lerConfiguracaoDasFotos(env: Record<string, string | undefined> = process.env, travas: { liberadas: boolean } = CHAMADAS_REAIS): ConfiguracaoDasFotos {
  const valor = env.IA_FOTOS?.trim()
  const buildDeProducao = env.NODE_ENV === "production"
  if (env.VERCEL_ENV === "preview") return { estado: "desligada", motivo: "as prévias da Vercel não usam a ferramenta (usam o banco de produção)" }
  if (valor === "simulado") {
    if (buildDeProducao || env.VERCEL_ENV === "production") return { estado: "desligada", motivo: "o simulado só roda em desenvolvimento e testes" }
    return { estado: "simulado", exemplos: env.IA_FOTOS_EXEMPLOS?.trim() || null }
  }
  if (valor === "openai") {
    if (!travas.liberadas) return { estado: "desligada", motivo: "chamadas reais bloqueadas no código" }
    if (!noProductionDaVercel(env)) return { estado: "desligada", motivo: "o provedor real só roda no ambiente Production da Vercel" }
    const chave = env.OPENAI_API_KEY?.trim() ?? ""
    if (!FORMATO_DA_CHAVE.test(chave)) return { estado: "desligada", motivo: "a chave da OpenAI está ausente ou fora do formato" }
    return { estado: "openai", chave }
  }
  return { estado: "desligada", motivo: "IA_FOTOS não está ligada" }
}

/** Se o botão "IA" aparece no formulário do produto. */
export const ferramentaDasFotosLigada = () => lerConfiguracaoDasFotos().estado !== "desligada"
