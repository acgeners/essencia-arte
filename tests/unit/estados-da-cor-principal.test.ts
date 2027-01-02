import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

// Etapa 5, entrega 3: um botão na cor principal escurece com o mouse em cima ou no foco
// (o token primary-hover, #7E4740, 7,3:1 com o texto branco). A cor principal translúcida
// clareia o botão sobre o fundo claro e derruba o contraste: /85 dava 4,1:1 e /80, 3,7:1,
// abaixo do mínimo de 4,5:1 (a revisão do PR #111 achou três casos). Os tons bem claros
// (/5 a /15) são fundo de destaque com texto na cor principal e continuam permitidos.
const RAIZ = join(__dirname, "../..")
const ESTADO_TRANSLUCIDO = /\b(?:hover|focus|focus-visible|active|group-hover):bg-primary\/(\d+)\b/g

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) return arquivos(caminho)
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : []
  })
}

describe("estados interativos na cor principal", () => {
  const todos = arquivos(join(RAIZ, "src"))
  it("a busca encontra os componentes", () => {
    expect(todos.length).toBeGreaterThan(100)
  })
  it("nenhum estado usa a cor principal translúcida (de /20 para cima): usa primary-hover", () => {
    const achados = todos.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(ESTADO_TRANSLUCIDO)]
        .filter((m) => Number(m[1]) >= 20)
        .map((m) => `${relative(RAIZ, f)}: ${m[0]}`),
    )
    expect(achados).toEqual([])
  })
})
