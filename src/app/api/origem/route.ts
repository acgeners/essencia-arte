import { headers } from "next/headers"
import { cabecalhoDaOrigem, configuracaoDaOrigem, ipNormalizado } from "@/lib/checkout/origem"

/**
 * Diagnóstico da origem (item 39b), para conferir numa hospedagem nova ou numa
 * prévia de onde vem o IP e se um cabeçalho escrito pelo cliente é aceito. Só
 * leitura, sem log. Mostra a quem chama apenas o que o servidor vê DESSA mesma
 * requisição (o próprio IP de quem chama, normalizado); nunca o HMAC nem o
 * segredo. Desligado em produção, a menos que ORIGEM_DIAGNOSTICO=1.
 */
export const dynamic = "force-dynamic"

export async function GET() {
  if (process.env.VERCEL_ENV === "production" && process.env.ORIGEM_DIAGNOSTICO !== "1") {
    return new Response("Não encontrado", { status: 404 })
  }
  const conf = configuracaoDaOrigem()
  const h = await headers()
  // O cabeçalho e o IP independem do segredo: a validação da hospedagem não depende dele.
  const cabecalho = cabecalhoDaOrigem() || null
  return Response.json(
    {
      configurada: conf.ok,
      problemas: conf.ok ? [] : conf.problemas,
      cabecalho,
      ipUsado: cabecalho ? ipNormalizado(h.get(cabecalho)) : null,
      // Quantos endereços chegaram no cabeçalho: mais de um = a lista inclui o que o cliente mandou.
      enderecosNoCabecalho: cabecalho ? (h.get(cabecalho) ?? "").split(",").filter((x) => x.trim()).length : 0,
    },
    { headers: { "Cache-Control": "no-store" } }
  )
}
