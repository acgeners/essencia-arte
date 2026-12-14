#!/usr/bin/env node
// Valida a origem das compras (item 39b) numa hospedagem: chama /api/origem com
// um token de diagnóstico de curta duração (assinado com o segredo, que é lido
// do Chaveiro do macOS e nunca impresso) e confere que um X-Forwarded-For
// escrito pelo cliente NÃO prevalece. O token expira sozinho (padrão 10 min).
//
// Uso: node scripts/diagnostico-origem.mjs https://essencia-arte.vercel.app [minutos]
//      (segredo no Chaveiro: serviço essencia-arte-origem, conta ORIGEM_HMAC_SEGREDO;
//       ou na variável ORIGEM_HMAC_SEGREDO, para o ambiente local)

import { createHmac } from "node:crypto"
import { execFileSync } from "node:child_process"

const site = (process.argv[2] ?? "").replace(/\/$/, "")
const minutos = Math.min(30, Math.max(1, Number(process.argv[3] ?? 10)))
if (!/^https?:\/\//.test(site)) {
  console.error("Uso: node scripts/diagnostico-origem.mjs <url do site> [minutos]")
  process.exit(2)
}
const segredo = process.env.ORIGEM_HMAC_SEGREDO ||
  execFileSync("security", ["find-generic-password", "-s", "essencia-arte-origem", "-a", "ORIGEM_HMAC_SEGREDO", "-w"], { encoding: "utf8" }).trim()
const ate = Date.now() + minutos * 60_000
const assinatura = createHmac("sha256", segredo).update(`diagnostico-origem:${ate}`).digest("hex")
// O token vai em cabeçalhos, e não na URL (que os logs de acesso registram).
const consultar = async (cabecalhos, esperado) => {
  const r = await fetch(`${site}/api/origem`, {
    headers: {
      ...cabecalhos,
      "x-diagnostico-ate": String(ate),
      "x-diagnostico-assinatura": assinatura,
      ...(esperado ? { "x-diagnostico-esperado": esperado } : {}),
    },
  })
  return { status: r.status, corpo: r.ok ? await r.json() : null }
}
const semToken = await fetch(`${site}/api/origem`).then((r) => r.status)
const normal = await consultar({})
const falso = await consultar({ "X-Forwarded-For": "198.51.100.23" }, "198.51.100.23")
console.log(JSON.stringify({ semToken, normal, comXForwardedForFalso: falso, tokenValidoAte: new Date(ate).toISOString() }, null, 2))
const ok = semToken === 404 && normal.status === 200 && normal.corpo?.ipValido === true && falso.status === 200 && falso.corpo?.usaValorInformado === false
console.log(ok ? "\nOK: a rota só responde com token e o X-Forwarded-For do cliente não prevalece." : "\nATENÇÃO: o resultado não é o esperado (ver acima).")
process.exit(ok ? 0 : 1)
