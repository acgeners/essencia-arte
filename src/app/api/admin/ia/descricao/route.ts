/**
 * Sugestão de descrição por IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1).
 *
 *   GET:  se a ferramenta está ligada, se é o simulado e a cota do mês;
 *   POST: em JSON, com os valores do formulário (chave, produto, nome, categoria,
 *         descricao, instrucoes, modo):
 *           - { previa: true }: só os dados que iriam ao modelo ("Dados usados"),
 *             sem reserva nem envio;
 *           - sem a prévia: a sugestão.
 *
 * Uma rota, e não uma Server Action, pelo mesmo motivo da edição de fotos: o Next
 * despacha as Server Actions uma de cada vez por cliente, e a sugestão seguraria o
 * "Salvar" do formulário enquanto é gerada.
 *
 * Proteções, nesta ordem: a mesma origem, o tamanho do corpo, a administração
 * verificada (requireAdmin, aal2) e só então a configuração, a leitura dos dados (pela
 * sessão, com a RLS) e o registro (pela service role).
 */
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mesmaOrigem } from "@/server/mesma-origem"
import { lerConfiguracaoDasDescricoes } from "@/server/ia/configuracao"
import { gerarSugestao, lerCotaDasSugestoes, previaDosDados, type EntradaDaSugestao } from "@/server/ia/descricao"
import { fonteDaSessao } from "@/server/ia/fonte-da-descricao"
import { registroDaFerramenta } from "@/server/ia/registro"
import { criarProvedorDeTexto } from "@/server/ia/texto"
import { MODELO_TEXTO } from "@/lib/ia/descricao/pedido"

/** A sugestão leva alguns segundos; o cliente da OpenAI desiste aos 45 s. */
export const maxDuration = 60
export const dynamic = "force-dynamic"

/** A descrição atual (até 1.000 caracteres), as instruções (até 500) e o resto, com folga. */
const CORPO_MAXIMO = 32 * 1024

const registro = registroDaFerramenta("descricao")
const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } })

export async function GET() {
  const admin = await requireAdmin()
  if (!admin) return json(NAO_AUTORIZADO, 401)
  return json(await lerCotaDasSugestoes({ configuracao: lerConfiguracaoDasDescricoes(), registro }))
}

export async function POST(request: Request) {
  if (!mesmaOrigem(request)) return json({ ok: false, error: "Origem não permitida." }, 403)
  const tamanho = Number(request.headers.get("content-length"))
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > CORPO_MAXIMO) return json({ ok: false, error: "Pedido grande demais." }, 413)
  const admin = await requireAdmin()
  if (!admin) return json(NAO_AUTORIZADO, 401)

  let corpo: EntradaDaSugestao & { previa?: unknown }
  try {
    const lido = await request.json()
    if (!lido || typeof lido !== "object" || Array.isArray(lido)) throw new Error("corpo")
    corpo = lido as EntradaDaSugestao & { previa?: unknown }
  } catch {
    return json({ ok: false, error: "Pedido inválido." }, 400)
  }
  const configuracao = lerConfiguracaoDasDescricoes()
  const fonte = fonteDaSessao(admin.supabase)
  if (corpo.previa === true) return json(await previaDosDados(corpo, { configuracao, fonte }))
  return json(await gerarSugestao(corpo, { configuracao, registro, provedor: criarProvedorDeTexto(configuracao, MODELO_TEXTO), conta: admin.user.id, fonte }))
}
