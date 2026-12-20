// Onda 3 (docs/MELHORIAS-PAINEL.md §8): situação do produto, imagens descartadas
// e mensagens. A regra do banco está em supabase/tests/situacao.sql; as corridas,
// em tests/concorrencia/situacao.mjs; o fluxo no navegador, em tests/e2e/painel-situacao.mjs.
import { afterEach, describe, expect, it, vi } from "vitest"
import { nomeDoArquivoNovo } from "@/lib/catalogo/imagens"
import { acoesDaSituacao, camposNaLoja, podeMudar, temImagem } from "@/lib/catalogo/situacao"
import { PRODUTO_COM_PEDIDOS, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { PRODUTO_FORA_DA_LOJA, avaliarPeca } from "@/lib/montagem/peca"

describe("imagens: o nome do arquivo enviado", () => {
  it("arquivo novo: nome aleatório na pasta do app, extensão limpa", () => {
    expect(nomeDoArquivoNovo("Foto Final.JPG", "1b2c")).toBe("products/1b2c.jpg")
    expect(nomeDoArquivoNovo("semextensao", "1b2c")).toBe("products/1b2c.jpg")
    expect(nomeDoArquivoNovo("foto.jp$g", "1b2c")).toBe("products/1b2c.jpg")
    expect(nomeDoArquivoNovo("../../outra/pasta.png", "1b2c")).toBe("products/1b2c.png")
    expect(nomeDoArquivoNovo("imagem.webp", "1b2c")).toBe("products/1b2c.webp")
  })
})

describe("situação do produto", () => {
  it("transições: publicar e arquivar o rascunho, arquivar o publicado, restaurar o arquivado (para rascunho)", () => {
    expect(podeMudar("rascunho", "publicado")).toBe(true)
    expect(podeMudar("rascunho", "arquivado")).toBe(true)
    expect(podeMudar("publicado", "arquivado")).toBe(true)
    expect(podeMudar("arquivado", "rascunho")).toBe(true)
    expect(podeMudar("publicado", "rascunho")).toBe(false)
    expect(podeMudar("arquivado", "publicado")).toBe(false)
    expect(podeMudar("rascunho", "rascunho")).toBe(false)
  })

  it("imagem: pelo menos uma não vazia (a mesma regra do banco)", () => {
    expect(temImagem(["a"])).toBe(true)
    expect(temImagem(["", "  "])).toBe(false)
    expect(temImagem(null)).toBe(false)
  })

  it("ações por situação: publicar só com imagem; excluir nunca o publicado", () => {
    expect(acoesDaSituacao("rascunho", true)).toEqual(["publicar", "arquivar", "excluir"])
    expect(acoesDaSituacao("rascunho", false)).toEqual(["arquivar", "excluir"])
    expect(acoesDaSituacao("publicado", true)).toEqual(["arquivar"])
    expect(acoesDaSituacao("arquivado", true)).toEqual(["restaurar", "excluir"])
  })

  it("campos que o cliente vê: só os ativos", () => {
    expect(camposNaLoja({ campos: [{ ativo: true }, { ativo: false }, {}] })).toBe(2)
    expect(camposNaLoja({ campos: [] })).toBe(0)
    expect(camposNaLoja(null)).toBe(0)
  })
})

describe("mensagens da onda 3", () => {
  const silenciar = () => vi.spyOn(console, "error").mockImplementation(() => {})
  afterEach(() => vi.restoreAllMocks())

  it("publicar sem imagem, transição não permitida, excluir publicado, produto com pedido", () => {
    silenciar()
    expect(mensagemDoCatalogo({ code: "22023", hint: "sem_imagem" }, "mudar_situacao")).toMatch(/pelo menos uma imagem/)
    expect(mensagemDoCatalogo({ code: "22023", hint: "transicao_invalida" }, "mudar_situacao")).toMatch(/não é permitida/)
    expect(mensagemDoCatalogo({ code: "22023", hint: "arquivar_antes" }, "excluir_produto")).toMatch(/arquive/i)
    expect(mensagemDoCatalogo({ code: "23503", hint: "produto_com_pedido" }, "excluir_produto")).toBe(PRODUTO_COM_PEDIDOS)
    expect(PRODUTO_COM_PEDIDOS).toMatch(/arquiv/i)
  })

  it("tirar a última imagem de um publicado (regra da tabela) e situação mudada em outra tela", () => {
    silenciar()
    const regra = { code: "23514", message: 'new row for relation "products" violates check constraint "products_publicado_com_imagem"' }
    expect(mensagemDoCatalogo(regra, "salvar_produto")).toMatch(/publicado precisa de pelo menos uma imagem/)
    expect(mensagemDoCatalogo({ code: "EA009" }, "mudar_situacao")).toMatch(/outra tela/)
  })

  it("sacola com produto que saiu da loja: a mesma frase para arquivado, rascunho e inexistente", () => {
    const r = avaliarPeca({ productId: "00000000-0000-4000-8000-000000000000" }, { products: [], opcoes: [] })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.mensagem).toBe(PRODUTO_FORA_DA_LOJA)
    expect(PRODUTO_FORA_DA_LOJA).toMatch(/não está mais disponível/)
  })
})
