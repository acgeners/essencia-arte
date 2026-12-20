// Evidências de uma falha num roteiro de navegador, para investigar falhas
// intermitentes (ex.: "o roteiro chegou ao fim" no checkout, vista poucas vezes e
// sem a mensagem guardada). Só diagnóstico: não muda o que o roteiro faz.
//
// Cada contexto acompanhado grava um rastreamento do Playwright (telas, DOM e rede,
// passo a passo); se ele fechar sem falha, o rastreamento é descartado. Na falha,
// `guardar` grava, numa pasta FORA do repositório:
//   - erro.txt: a etapa e o erro inteiro (com a pilha);
//   - por aba aberta: captura da tela inteira, o HTML, o endereço, as últimas
//     mensagens do console e as requisições que falharam ou deram erro 5xx;
//   - por contexto aberto: o rastreamento (abrir com `pnpm exec playwright show-trace <arquivo>`).
// A pasta: $EVIDENCIAS/<nome>, ou a pasta temporária do sistema.
import { mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

export function criarEvidencias(nome) {
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-")
  const pasta = join(process.env.EVIDENCIAS ?? join(tmpdir(), "essencia-arte-e2e"), `${nome}-${carimbo}`)
  const contextos = new Set()
  const registros = new WeakMap()

  function acompanharAba(p) {
    const r = { console: [], rede: [] }
    registros.set(p, r)
    p.on("console", (m) => {
      r.console.push(`[${m.type()}] ${m.text().slice(0, 400)}`)
      if (r.console.length > 200) r.console.shift()
    })
    p.on("pageerror", (e) => r.console.push(`[pageerror] ${String(e.stack ?? e.message).slice(0, 800)}`))
    p.on("requestfailed", (q) => r.rede.push(`${q.method()} ${q.url()} → ${q.failure()?.errorText ?? "falhou"}`))
    p.on("response", (resp) => {
      if (resp.status() >= 500) r.rede.push(`${resp.status()} ${resp.request().method()} ${resp.url()}`)
    })
  }

  return {
    pasta,
    /** Acompanha um contexto: rastreamento ligado e registro de cada aba nova. */
    async acompanhar(ctx) {
      contextos.add(ctx)
      ctx.on("close", () => contextos.delete(ctx))
      ctx.on("page", acompanharAba)
      await ctx.tracing.start({ screenshots: true, snapshots: true })
    },
    /** Grava as evidências dos contextos ainda abertos; devolve a pasta. */
    async guardar(erro, etapa) {
      mkdirSync(pasta, { recursive: true })
      writeFileSync(join(pasta, "erro.txt"), `etapa: ${etapa || "(início)"}\n\n${erro?.stack ?? String(erro)}\n`)
      let i = 0
      for (const ctx of [...contextos]) {
        i++
        for (const [j, p] of ctx.pages().entries()) {
          const base = join(pasta, `contexto${i}-aba${j + 1}`)
          await p.screenshot({ path: `${base}.png`, fullPage: true, timeout: 10000 }).catch(() => {})
          writeFileSync(`${base}.html`, await p.content().catch(() => "(não deu para ler o HTML)"))
          const r = registros.get(p)
          writeFileSync(`${base}.txt`, [`endereço: ${p.url()}`, "", "console (últimas mensagens):", ...(r?.console ?? []), "", "rede (falhas e 5xx):", ...(r?.rede ?? [])].join("\n") + "\n")
        }
        await ctx.tracing.stop({ path: join(pasta, `contexto${i}-rastreamento.zip`) }).catch(() => {})
      }
      return pasta
    },
  }
}
