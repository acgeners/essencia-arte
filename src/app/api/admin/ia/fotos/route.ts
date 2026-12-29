/**
 * Edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4 a §5.8).
 *
 *   GET:  se a ferramenta está ligada, se é o simulado e a cota do mês;
 *   POST: gera uma versão (multipart: foto, modo, paleta, instrucoes, chave, produto).
 *
 * Uma rota, e não uma Server Action: o Next despacha as Server Actions uma de cada
 * vez por cliente (node_modules/next/dist/docs/app/guides/server-actions.md,
 * "Sequential dispatch"). Uma geração leva de 30 s a 2 min; como ação, ela seguraria
 * o "Salvar" do formulário e as outras ações do painel até terminar.
 *
 * Proteções, nesta ordem: a mesma origem (o POST de outro site é recusado, além do
 * SameSite dos cookies), o tamanho do corpo, a administração verificada (requireAdmin,
 * aal2, conferida no banco) e só então a configuração e a service role.
 */
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mesmaOrigem } from "@/server/mesma-origem"
import { lerConfiguracaoDasFotos } from "@/server/ia/configuracao"
import { gerarVersao, lerCota } from "@/server/ia/fotos"
import { criarProvedor } from "@/server/ia/provedores"
import { registroDoBanco } from "@/server/ia/registro"
import { MODELO } from "@/lib/ia/fotos/presets"

/** A geração pode levar até uns 2 minutos; o cliente da OpenAI desiste aos 270 s. */
export const maxDuration = 300
export const dynamic = "force-dynamic"

/** Abaixo dos 4,5 MB que a Vercel aceita: a foto preparada tem até 3 MB. */
const CORPO_MAXIMO = 4 * 1024 * 1024

const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } })

export async function GET() {
  const admin = await requireAdmin()
  if (!admin) return json(NAO_AUTORIZADO, 401)
  return json(await lerCota({ configuracao: lerConfiguracaoDasFotos(), registro: registroDoBanco }))
}

export async function POST(request: Request) {
  if (!mesmaOrigem(request)) return json({ ok: false, error: "Origem não permitida." }, 403)
  const tamanho = Number(request.headers.get("content-length"))
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > CORPO_MAXIMO) return json({ ok: false, error: "Pedido grande demais." }, 413)
  const admin = await requireAdmin()
  if (!admin) return json(NAO_AUTORIZADO, 401)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return json({ ok: false, error: "Pedido inválido." }, 400)
  }
  const configuracao = lerConfiguracaoDasFotos()
  const resposta = await gerarVersao(
    {
      foto: form.get("foto"),
      modo: form.get("modo"),
      paleta: form.get("paleta"),
      instrucoes: form.get("instrucoes"),
      chave: form.get("chave"),
      produto: form.get("produto"),
    },
    { configuracao, registro: registroDoBanco, provedor: criarProvedor(configuracao, MODELO), conta: admin.user.id },
  )
  return json(resposta)
}
