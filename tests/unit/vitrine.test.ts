import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { DESCRICAO_PADRAO_DA_CATEGORIA, descricaoDaCategoria, menorPrecoPorCategoria } from "@/lib/vitrine"

// COE-30 (docs/PROPOSTA-CONTEUDO-CATALOGO.md §4): a vitrine não promete o que o
// catálogo não cumpre. O roteiro do navegador (pnpm test:vitrine) confere o que a
// página mostra; aqui ficam a conta do selo e a varredura do código da loja.

describe("menorPrecoPorCategoria (o selo \"A partir de\" do banner)", () => {
  it("fica com o menor preço base de cada categoria", () => {
    expect(menorPrecoPorCategoria([
      { categorySlug: "canetas", basePrice: 14 },
      { categorySlug: "canetas", basePrice: 12 },
      { categorySlug: "placas", basePrice: 45 },
      { categorySlug: "canetas", basePrice: 13.5 },
    ])).toEqual({ canetas: 12, placas: 45 })
  })
  it("acompanha o preço do catálogo, e não um valor fixo", () => {
    expect(menorPrecoPorCategoria([{ categorySlug: "canetas", basePrice: 15.9 }])).toEqual({ canetas: 15.9 })
  })
  it("sem produto, a categoria não tem selo; ignora slug vazio e preço inválido", () => {
    expect(menorPrecoPorCategoria([])).toEqual({})
    expect(menorPrecoPorCategoria([
      { categorySlug: "", basePrice: 1 },
      { categorySlug: "canetas", basePrice: Number.NaN },
    ])).toEqual({})
  })
})

describe("descricaoDaCategoria (menu de coleções e assistente)", () => {
  it("usa os textos das categorias com produto", () => {
    expect(descricaoDaCategoria("canetas")).toBe("Com as suas cores, glitter e nome")
    expect(descricaoDaCategoria("chaveiros")).toBe("Com a profissão que você escolher")
    expect(descricaoDaCategoria("placas")).toBe("Personalizadas sob encomenda")
    expect(descricaoDaCategoria("letras")).toBe("Com a letra e o nome que você escolher")
  })
  it("as categorias sem texto ficam com o padrão", () => {
    for (const slug of ["porta-aliancas", "lembrancas", "outros", "acessorios"]) {
      expect(descricaoDaCategoria(slug)).toBe(DESCRICAO_PADRAO_DA_CATEGORIA)
    }
  })
})

describe("o código da loja não traz as promessas retiradas", () => {
  const RAIZ = join(__dirname, "../..")
  const LOJA = ["src/components/public", "src/app/(public)", "src/lib/vitrine.ts", "src/app/layout.tsx"]
  const PROMESSAS = /dia das m[ãa]es|mais vendid|bestseller|promo[çc][ãa]o|\bkits?\b|porta-alian|tempo real|sempre dispon|premium|depoimento|testimonial/i
  function arquivos(caminho: string): string[] {
    if (!statSync(caminho).isDirectory()) return [caminho]
    return readdirSync(caminho).flatMap((nome) => arquivos(join(caminho, nome))).filter((f) => /\.(ts|tsx)$/.test(f))
  }
  const todos = LOJA.flatMap((p) => arquivos(join(RAIZ, p)))
  it("a busca encontra os arquivos", () => {
    expect(todos.length).toBeGreaterThan(20)
  })
  it("nenhum arquivo da loja cita data comemorativa fixa, venda, promoção, kits, porta-alianças, tempo real ou depoimentos", () => {
    const achados = todos.flatMap((f) => {
      const linhas = readFileSync(f, "utf8").split("\n")
      return linhas.flatMap((l, i) => (PROMESSAS.test(l) ? [`${relative(RAIZ, f)}:${i + 1}: ${l.trim().slice(0, 80)}`] : []))
    })
    expect(achados).toEqual([])
  })
})
