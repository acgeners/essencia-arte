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
export const noProductionDaVercel = (env: Record<string, string | undefined> = process.env): boolean =>
  env.NODE_ENV === "production" && env.VERCEL_ENV === "production"

type Env = Record<string, string | undefined>
type EstadoDaFerramenta = { estado: "desligada"; motivo: string } | { estado: "simulado" } | { estado: "openai"; chave: string }

/**
 * A regra comum às ferramentas (as mesmas condições, na mesma ordem): as prévias
 * sempre desligadas; o simulado só fora de qualquer build de produção e do Production
 * da Vercel; o provedor real só com a trava da ferramenta liberada, no Production da
 * Vercel e com a chave da ferramenta no formato. Cada ferramenta tem o próprio
 * interruptor, a própria chave e a própria trava.
 */
function estadoDaFerramenta(env: Env, nomes: { interruptor: string; chave: string }, travas: { liberadas: boolean }): EstadoDaFerramenta {
  const valor = env[nomes.interruptor]?.trim()
  const buildDeProducao = env.NODE_ENV === "production"
  if (env.VERCEL_ENV === "preview") return { estado: "desligada", motivo: "as prévias da Vercel não usam a ferramenta (usam o banco de produção)" }
  if (valor === "simulado") {
    if (buildDeProducao || env.VERCEL_ENV === "production") return { estado: "desligada", motivo: "o simulado só roda em desenvolvimento e testes" }
    return { estado: "simulado" }
  }
  if (valor === "openai") {
    if (!travas.liberadas) return { estado: "desligada", motivo: "chamadas reais bloqueadas no código" }
    if (!noProductionDaVercel(env)) return { estado: "desligada", motivo: "o provedor real só roda no ambiente Production da Vercel" }
    const chave = env[nomes.chave]?.trim() ?? ""
    if (!FORMATO_DA_CHAVE.test(chave)) return { estado: "desligada", motivo: "a chave da OpenAI está ausente ou fora do formato" }
    return { estado: "openai", chave }
  }
  return { estado: "desligada", motivo: `${nomes.interruptor} não está ligada` }
}

export function lerConfiguracaoDasFotos(env: Env = process.env, travas: { liberadas: boolean } = CHAMADAS_REAIS): ConfiguracaoDasFotos {
  const r = estadoDaFerramenta(env, { interruptor: "IA_FOTOS", chave: "OPENAI_API_KEY" }, travas)
  return r.estado === "simulado" ? { estado: "simulado", exemplos: env.IA_FOTOS_EXEMPLOS?.trim() || null } : r
}

/** Se o botão "IA" aparece no formulário do produto. */
export const ferramentaDasFotosLigada = () => lerConfiguracaoDasFotos().estado !== "desligada"

/**
 * A sugestão de descrição por IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1), com o
 * interruptor, a chave e a trava próprios, separados dos das fotos:
 *   - IA_DESCRICOES=openai: o provedor real (gpt-6-luna), com OPENAI_API_KEY_TEXTO, uma
 *     chave própria, restrita à API de respostas, no mesmo projeto da OpenAI das fotos
 *     (decisão da Ana em 2026-12-30). Só com CHAMADAS_REAIS_DESCRICOES liberada e só no
 *     Production da Vercel (a mesma regra das fotos);
 *   - IA_DESCRICOES=simulado: o simulado, sem rede, só em desenvolvimento e testes;
 *   - ausente ou outro valor: desligada (o botão "Sugerir com IA" nem aparece).
 * A chave das fotos nunca serve para o texto, e vice-versa.
 */
/**
 * Liberada em 2026-12-30, com a autorização da Ana para a validação final (§4.1).
 * O desligamento de emergência é o revert deste commit, que fecha a trava de novo; o
 * imediato é revogar a chave de texto na OpenAI (a das fotos continua).
 */
export const CHAMADAS_REAIS_DESCRICOES = {
  liberadas: true,
  motivo: "liberadas na validação final da sugestão de descrição, só no ambiente Production da Vercel (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1)",
} as const

export type ConfiguracaoDasDescricoes = EstadoDaFerramenta

export function lerConfiguracaoDasDescricoes(env: Env = process.env, travas: { liberadas: boolean } = CHAMADAS_REAIS_DESCRICOES): ConfiguracaoDasDescricoes {
  return estadoDaFerramenta(env, { interruptor: "IA_DESCRICOES", chave: "OPENAI_API_KEY_TEXTO" }, travas)
}

/** Se o botão "Sugerir com IA" aparece abaixo do campo Descrição. */
export const ferramentaDasDescricoesLigada = () => lerConfiguracaoDasDescricoes().estado !== "desligada"
