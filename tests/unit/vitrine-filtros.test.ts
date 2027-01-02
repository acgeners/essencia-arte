// A vitrine com filtros (etapa 5, entrega 2) com o catálogo vazio: mensagem própria,
// sem botões de filtro nem grade quebrada. O filtro vem do endereço (useSearchParams),
// aqui simulado. A navegação com o filtro está no test:produtos.
import { describe, expect, it, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

let endereco = ""
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(endereco) }))

const { VitrineComFiltros } = await import("@/components/public/vitrine-com-filtros")

describe("vitrine com o catálogo vazio", () => {
  it("mostra a mensagem, sem botões de filtro", () => {
    endereco = ""
    const html = renderToStaticMarkup(createElement(VitrineComFiltros, { categorias: [], produtos: [] }))
    expect(html).toContain("Nenhum produto disponível no momento.")
    expect(html).not.toContain("Filtrar por categoria")
  })

  it("uma categoria do endereço que não existe não quebra a página", () => {
    endereco = "categoria=nao-existe"
    const html = renderToStaticMarkup(createElement(VitrineComFiltros, { categorias: [], produtos: [] }))
    expect(html).toContain("Nenhum produto disponível no momento.")
    expect(html).toContain("0 produtos")
  })
})
