// @vitest-environment jsdom
//
// HIG-16 e HIG-8: favoritos e preferências do início do painel no navegador.
// - Com os dados do site bloqueados (ler window.localStorage lança), nada lança:
//   a gravação fica só na memória da página, e o clique continua funcionando.
// - No servidor (e na hidratação), o valor é "ainda não se sabe": o HTML nunca
//   depende do que está guardado no aparelho.
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const descritorOriginal = Object.getOwnPropertyDescriptor(window, "localStorage")!

function bloquearArmazenamento() {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("O acesso foi negado", "SecurityError")
    },
  })
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
})
afterEach(() => {
  Object.defineProperty(window, "localStorage", descritorOriginal)
})

describe("lerLocal e gravarLocal", () => {
  it("armazenamento normal: grava, lê e apaga", async () => {
    const { gravarLocal, lerLocal } = await import("@/lib/armazenamento-local")
    expect(gravarLocal("k", "v")).toBe(true)
    expect(localStorage.getItem("k")).toBe("v")
    expect(lerLocal("k")).toBe("v")
    expect(gravarLocal("k", null)).toBe(true)
    expect(lerLocal("k")).toBeNull()
  })

  it("armazenamento bloqueado: nada lança, e a gravação vale nesta página", async () => {
    const { gravarLocal, lerLocal } = await import("@/lib/armazenamento-local")
    bloquearArmazenamento()
    expect(lerLocal("k")).toBeNull()
    expect(gravarLocal("k", "v")).toBe(false)
    expect(lerLocal("k")).toBe("v")
  })

  it("cota cheia (a gravação lança, a leitura não): vale o que foi gravado por último", async () => {
    const { gravarLocal, lerLocal } = await import("@/lib/armazenamento-local")
    localStorage.setItem("k", "antigo")
    const gravar = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("cheio", "QuotaExceededError")
    })
    expect(gravarLocal("k", "novo")).toBe(false)
    expect(lerLocal("k")).toBe("novo")
    gravar.mockRestore()
    expect(gravarLocal("k", "depois")).toBe(true)
    expect(lerLocal("k")).toBe("depois")
  })
})

describe("favoritos", () => {
  it("formato inesperado vale como lista vazia", async () => {
    const { idsFavoritos } = await import("@/lib/favoritos")
    expect(idsFavoritos(null)).toEqual([])
    expect(idsFavoritos("não é json")).toEqual([])
    expect(idsFavoritos('{"a":1}')).toEqual([])
    expect(idsFavoritos('["p1", 2, null, "p2"]')).toEqual(["p1", "p2"])
  })

  it("alterna na chave de sempre (os favoritos já guardados continuam valendo)", async () => {
    const { alternarFavorito, CHAVE_FAVORITOS } = await import("@/lib/favoritos")
    expect(CHAVE_FAVORITOS).toBe("essencia-arte-favorites")
    localStorage.setItem(CHAVE_FAVORITOS, '["p1"]')
    alternarFavorito("p2")
    expect(JSON.parse(localStorage.getItem(CHAVE_FAVORITOS)!)).toEqual(["p1", "p2"])
    alternarFavorito("p1")
    expect(JSON.parse(localStorage.getItem(CHAVE_FAVORITOS)!)).toEqual(["p2"])
  })

  it("HIG-16: com o armazenamento bloqueado, o clique não lança e o coração muda nesta página", async () => {
    const { alternarFavorito, idsFavoritos, CHAVE_FAVORITOS } = await import("@/lib/favoritos")
    const { lerLocal } = await import("@/lib/armazenamento-local")
    bloquearArmazenamento()
    expect(() => alternarFavorito("p1")).not.toThrow()
    expect(idsFavoritos(lerLocal(CHAVE_FAVORITOS))).toEqual(["p1"])
  })

  it("no servidor, o botão sai desmarcado mesmo com o produto guardado como favorito (o HTML não depende do aparelho)", async () => {
    localStorage.setItem("essencia-arte-favorites", '["p1"]')
    const { FavoriteButton } = await import("@/components/public/favorite-button")
    const html = renderToString(createElement(FavoriteButton, { productId: "p1" }))
    expect(html).toContain("Adicionar aos favoritos")
    expect(html).not.toContain("Remover dos favoritos")
  })
})
