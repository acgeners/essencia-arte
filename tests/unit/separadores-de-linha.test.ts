import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

// Bloco F: um separador de linha Unicode (U+2028, U+2029) LITERAL dentro de uma
// expressão regular é erro de sintaxe no JavaScript, e no SQL troca a escrita
// \u2028 por um caractere invisível. Aconteceu na escrita do validador; as
// expressões têm de usar a escrita com barra (\u2028).
const RAIZ = join(__dirname, "../..")
const PASTAS = ["src", "tests", "scripts", "supabase/migrations", "supabase/rollbacks", "supabase/tests"]

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) return arquivos(caminho)
    return /\.(ts|tsx|mjs|js|sql)$/.test(nome) ? [caminho] : []
  })
}

describe("separadores de linha Unicode literais", () => {
  const todos = PASTAS.flatMap((p) => arquivos(join(RAIZ, p)))
  it("a busca encontra os arquivos", () => {
    expect(todos.length).toBeGreaterThan(50)
  })
  it("nenhum arquivo de código tem U+2028 ou U+2029 literal", () => {
    const comSeparador = todos.filter((f) => /[\u2028\u2029]/.test(readFileSync(f, "utf8"))).map((f) => relative(RAIZ, f))
    expect(comSeparador).toEqual([])
  })
})
