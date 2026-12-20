// Onda 3 (docs/MELHORIAS-PAINEL.md §8): situação do produto, imagens descartadas
// e mensagens. A regra do banco está em supabase/tests/situacao.sql; as corridas,
// em tests/concorrencia/situacao.mjs; o fluxo no navegador, em tests/e2e/painel-situacao.mjs.
import { afterEach, describe, expect, it, vi } from "vitest"
import { caminhoDaImagem, caminhosRetirados, nomeDoArquivoNovo, planoDeRemocao } from "@/lib/catalogo/imagens"
import { acoesDaSituacao, camposNaLoja, podeMudar, temImagem } from "@/lib/catalogo/situacao"
import { PRODUTO_COM_PEDIDOS, mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { PRODUTO_FORA_DA_LOJA, avaliarPeca } from "@/lib/montagem/peca"

const URL_DO_APP = "https://projeto.supabase.co/storage/v1/object/public/essencia_arte/products/3f1c.webp"

describe("imagens: só a pasta do app, comparadas pelo caminho", () => {
  it("o caminho do arquivo do app; outra pasta, outro bucket, externo ou data: ficam de fora", () => {
    expect(caminhoDaImagem(URL_DO_APP)).toBe("products/3f1c.webp")
    expect(caminhoDaImagem("http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/products/a.jpg")).toBe("products/a.jpg")
    expect(caminhoDaImagem("https://projeto.supabase.co/storage/v1/object/public/essencia_arte/Canetas/foto.jpeg")).toBeNull()
    expect(caminhoDaImagem("https://projeto.supabase.co/storage/v1/object/public/outro/products/a.jpg")).toBeNull()
    expect(caminhoDaImagem("https://exemplo.invalid/products/a.jpg")).toBeNull()
    expect(caminhoDaImagem("data:image/svg+xml;base64,AAAA")).toBeNull()
    expect(caminhoDaImagem("https://projeto.supabase.co/storage/v1/object/public/essencia_arte/products/sub/a.jpg")).toBeNull()
  })

  it("retiradas = as do app que saíram, pelo caminho (o mesmo arquivo por outro endereço não sai)", () => {
    const local = "http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/products/3f1c.webp"
    const outra = "https://projeto.supabase.co/storage/v1/object/public/essencia_arte/products/9a.webp"
    expect(caminhosRetirados([URL_DO_APP, outra], [outra])).toEqual(["products/3f1c.webp"])
    expect(caminhosRetirados([URL_DO_APP], [local])).toEqual([])
    expect(caminhosRetirados([URL_DO_APP, URL_DO_APP], [])).toEqual(["products/3f1c.webp"])
  })

  it("plano: remove só o que nenhum produto usa; o resto fica", () => {
    expect(planoDeRemocao(["products/a.webp", "products/b.webp"], new Set(["products/b.webp"]))).toEqual({
      remover: ["products/a.webp"],
      emUso: ["products/b.webp"],
    })
  })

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
