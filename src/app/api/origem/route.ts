import { headers } from "next/headers"
import { cabecalhoDaOrigem, configuracaoDaOrigem, diagnosticoAutorizado, ipNormalizado } from "@/lib/checkout/origem"
import { agoraDoServidor } from "@/server/agora"

/**
 * Diagnóstico da origem (item 39b), para validar uma hospedagem: de qual
 * cabeçalho vem o IP e se um valor escrito pelo próprio cliente prevalece.
 *
 * Desligado por padrão em qualquer hospedagem: sem um token válido (assinado
 * com ORIGEM_HMAC_SEGREDO, prazo de até 30 minutos; ver origem.ts e
 * scripts/diagnostico-origem.mjs), responde 404. O token e o valor de teste vão
 * em cabeçalhos (x-diagnostico-ate, x-diagnostico-assinatura,
 * x-diagnostico-esperado), e não na URL, que os logs de acesso registram. Não
 * devolve IP, HMAC nem segredo: só se o IP usado é o valor informado. Sem log.
 */
export const dynamic = "force-dynamic"

export async function GET() {
  const h = await headers()
  if (!diagnosticoAutorizado(h.get("x-diagnostico-ate"), h.get("x-diagnostico-assinatura"), agoraDoServidor().getTime())) {
    return new Response("Não encontrado", { status: 404, headers: { "Cache-Control": "no-store" } })
  }
  const cabecalho = cabecalhoDaOrigem() || null
  const bruto = cabecalho ? h.get(cabecalho) : null
  const ip = ipNormalizado(bruto)
  const esperado = h.get("x-diagnostico-esperado")
  return Response.json(
    {
      configurada: configuracaoDaOrigem().ok,
      cabecalho,
      // Mais de um endereço no cabeçalho = a lista inclui o que veio antes da plataforma.
      enderecosNoCabecalho: (bruto ?? "").split(",").filter((x) => x.trim()).length,
      ipValido: ip !== null,
      // true = o IP usado é o valor que o cliente informou (falsificação aceita: ruim).
      usaValorInformado: esperado ? ip !== null && ip === ipNormalizado(esperado) : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  )
}
