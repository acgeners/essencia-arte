import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

// Um arquivo "use server" só pode exportar funções assíncronas (e tipos, que
// somem na compilação). Exportar uma constante passa nos tipos e nos testes de
// unidade, mas o Next recusa o módulo inteiro e a página que o usa cai (500).
// Aconteceu com a mensagem do HIG-19; esta conferência impede a repetição.
const RAIZ = join(__dirname, "../../src")

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) return arquivos(caminho)
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : []
  })
}

const doServidor = arquivos(RAIZ).filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8")))

describe('arquivos "use server"', () => {
  it("existem (a busca funciona)", () => {
    expect(doServidor.length).toBeGreaterThan(5)
  })

  it.each(doServidor.map((f) => [relative(RAIZ, f), f]))("%s exporta só funções assíncronas e tipos", (_nome, f) => {
    const proibidos = readFileSync(f, "utf8")
      .split("\n")
      .filter((l) => /^export\s/.test(l))
      .filter((l) => !/^export\s+(async\s+function|type|interface)\s/.test(l))
    expect(proibidos).toEqual([])
  })
})
