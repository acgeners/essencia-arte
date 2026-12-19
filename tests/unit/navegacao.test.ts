// Onda 1a, achado A: quais cliques trocam de página dentro do app (e por isso
// passam pelo aviso de saída do editor) e quais ficam com o navegador.
import { describe, expect, it } from "vitest"
import { destinoInterno, type Modificadores } from "@/lib/navegacao"

const AQUI = "https://loja.exemplo/admin/produtos/p1/personalizacao"
const SEM: Modificadores = { botao: 0, meta: false, ctrl: false, shift: false, alt: false }

describe("aviso de saída: destino de um clique num link", () => {
  it("link interno para outra página: devolve o caminho (com busca e âncora)", () => {
    expect(destinoInterno("/admin/produtos", null, false, SEM, AQUI)).toBe("/admin/produtos")
    expect(destinoInterno("/admin/pedidos?status=novo#lista", "_self", false, SEM, AQUI)).toBe("/admin/pedidos?status=novo#lista")
    expect(destinoInterno("https://loja.exemplo/admin", null, false, SEM, AQUI)).toBe("/admin")
    expect(destinoInterno("../produtos", null, false, SEM, AQUI)).toBe("/admin/produtos/produtos")
  })

  it("fica com o navegador: nova aba, botão do meio, teclas, download, outro site, âncora na mesma página, sem href", () => {
    expect(destinoInterno("/admin", "_blank", false, SEM, AQUI)).toBeNull()
    expect(destinoInterno("/admin", null, false, { ...SEM, botao: 1 }, AQUI)).toBeNull()
    for (const tecla of ["meta", "ctrl", "shift", "alt"] as const) {
      expect(destinoInterno("/admin", null, false, { ...SEM, [tecla]: true }, AQUI)).toBeNull()
    }
    expect(destinoInterno("/relatorio.csv", null, true, SEM, AQUI)).toBeNull()
    expect(destinoInterno("https://outro.exemplo/admin", null, false, SEM, AQUI)).toBeNull()
    expect(destinoInterno("#campo-2", null, false, SEM, AQUI)).toBeNull()
    expect(destinoInterno(null, null, false, SEM, AQUI)).toBeNull()
    expect(destinoInterno("http://[invalido", null, false, SEM, AQUI)).toBeNull()
  })
})
