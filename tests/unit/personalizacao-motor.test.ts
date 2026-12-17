// Bloco F: motor da personalização (src/lib/montagem/motor.ts e peca.ts), resumo
// da compra (src/lib/checkout/conteudo.ts) e conversão das peças de antes.
import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { Configuracao } from "@/lib/montagem/configuracao"
import { problemasDaPeca, resolver, type OpcaoDoCatalogo, type Respostas } from "@/lib/montagem/motor"
import { avaliarPeca, instantaneoDaPeca, linhasDoResumo, opcoesDoCatalogo } from "@/lib/montagem/peca"
import { respostasDoLegado } from "@/lib/montagem/legado"
import { conteudoDaCompra } from "@/lib/checkout/conteudo"
import { calculatePrice } from "@/lib/pricing/calculate"
import { CAMPO, ID, catalogo, configuracaoPadrao, peca, pecaNova, retirada } from "../fixtures/catalogo"

const u = (n: number) => `eeeeeeee-0000-4000-8000-${String(n).padStart(12, "0")}`
const MAT = u(900)
const MAT2 = u(901)

/** Um produto com campos novos: lista com material repetido, condição de escolha, texto obrigatório. */
function produtoRico(): { config: Configuracao; opcoes: Map<string, OpcaoDoCatalogo> } {
  const config: Configuracao = {
    formato: 1,
    versao: 3,
    campos: [
      { id: u(1), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 3, ativo: true },
      { id: u(2), tipo: "escolha", rotulo: "Acabamento", min: 0, max: null, ativo: true, origem: { lista: [
        { id: u(21), rotulo: "Argola dourada", material: MAT, preco: 4, ativo: true },
        { id: u(22), material: MAT, ativo: true }, // rótulo e preço do material
        { id: u(23), rotulo: "Só com azul", preco: 1.1, ativo: true, condicao: { campo: u(1), operador: "inclui", escolhas: [ID.corAzul] } },
        { id: u(24), rotulo: "Inativa", preco: 0, ativo: false },
        { id: u(25), rotulo: "Esgotada", material: MAT2, ativo: true },
      ] } },
      { id: u(3), tipo: "texto", rotulo: "Frase", obrigatorio: true, limite: 5, preco: 0.2, ativo: true,
        condicao: { campo: u(2), operador: "inclui", escolhas: [u(21)] } },
      { id: u(4), tipo: "texto", rotulo: "Campo desativado", obrigatorio: true, limite: 5, preco: 0, ativo: false },
    ],
  }
  const opcoes = new Map(opcoesDoCatalogo(catalogo))
  opcoes.set(MAT, { id: MAT, name: "Material de argola", price: 0.1, type: "material", isTangible: true, inStock: true, corHex: null, allowedProducts: [] })
  opcoes.set(MAT2, { id: MAT2, name: "Material esgotado", price: 0, type: "material", isTangible: true, inStock: false, corHex: null, allowedProducts: [] })
  return { config, opcoes }
}

describe("motor: aplicabilidade, condições e poda", () => {
  const { config, opcoes } = produtoRico()

  it("só o aplicável: campo desativado e escolha inativa somem; condição sobre campo anterior", () => {
    const r = resolver(config, ID.caneta, opcoes, {})
    expect(r.campos.map((c) => [c.campo.rotulo, c.aplicavel])).toEqual([["Cores", true], ["Acabamento", true], ["Frase", false], ["Campo desativado", false]])
    expect(r.campos[1]!.escolhas.map((e) => e.rotulo)).toEqual(["Argola dourada", "Material de argola", "Esgotada"])
    const comAzul = resolver(config, ID.caneta, opcoes, { [u(1)]: { escolhas: [ID.corAzul] } })
    expect(comAzul.campos[1]!.escolhas.map((e) => e.rotulo)).toContain("Só com azul")
  })

  it("trocar uma escolha anterior retira em cascata o que deixou de se aplicar", () => {
    const respostas: Respostas = { [u(1)]: { escolhas: [ID.corRosa] }, [u(2)]: { escolhas: [u(21), u(23)] }, [u(3)]: { texto: "Oi" } }
    const r = resolver(config, ID.caneta, opcoes, respostas)
    // u(23) exige azul: sai; u(21) fica; a Frase continua (depende de u(21))
    expect(r.efetivas[u(2)]).toEqual({ escolhas: [u(21)] })
    expect(r.efetivas[u(3)]).toEqual({ texto: "Oi" })
    const semArgola = resolver(config, ID.caneta, opcoes, { ...respostas, [u(2)]: { escolhas: [u(22)] } })
    expect(semArgola.efetivas[u(3)]).toBeUndefined()
    expect(semArgola.retiradas).toContain(u(3))
  })

  it("problemas: obrigatório aplicável, texto longo (por caractere Unicode), demais, repetida, esgotada", () => {
    const base = { [u(1)]: { escolhas: [ID.corRosa] }, [u(2)]: { escolhas: [u(21)] } }
    const cods = (r: Respostas, o = {}) => problemasDaPeca(config, ID.caneta, opcoes, r, o).map((p) => p.codigo)
    expect(cods(base)).toEqual(["obrigatorio"]) // a Frase se aplica (argola) e está vazia
    expect(cods({ ...base, [u(3)]: { texto: "🎨🎨🎨🎨🎨" } })).toEqual([]) // 5 caracteres
    expect(cods({ ...base, [u(3)]: { texto: "abcdef" } })).toEqual(["texto_longo"])
    expect(cods({ ...base, [u(3)]: { texto: "a\nb" } })).toEqual(["texto_invalido"])
    expect(cods({ ...base, [u(3)]: { texto: "ok" }, [u(1)]: { escolhas: [ID.corRosa, ID.corAzul, ID.corRosa] } })).toEqual(["repetida"])
    expect(cods({ ...base, [u(3)]: { texto: "ok" }, [u(2)]: { escolhas: [u(21), u(25)] } }, { conferirEstoque: true })).toContain("esgotada")
    expect(cods({ [u(1)]: { escolhas: [] } })).toEqual(["obrigatorio"])
  })

  it("estrito (servidor): campo desconhecido, que não se aplica ou escolha fora da lista", () => {
    const ok = { [u(1)]: { escolhas: [ID.corRosa] } }
    const est = (r: Respostas) => problemasDaPeca(config, ID.caneta, opcoes, r, { estrito: true }).map((p) => p.codigo)
    expect(est(ok)).toEqual([])
    expect(est({ ...ok, [u(999)]: { texto: "x" } })).toContain("campo_desconhecido")
    expect(est({ ...ok, [u(3)]: { texto: "x" } })).toContain("nao_aplicavel")
    expect(est({ ...ok, [u(2)]: { escolhas: [u(24)] } })).toContain("fora_da_lista") // inativa
    expect(est({ [u(1)]: { escolhas: [ID.corSoChaveiro] } })).toContain("fora_da_lista") // vínculo de outro produto
  })

  it("formato desconhecido: produto indisponível", () => {
    expect(problemasDaPeca({ ...config, formato: 2 }, ID.caneta, opcoes, {}).map((p) => p.codigo)).toEqual(["formato"])
  })
})

describe("motor: preço e instantâneo", () => {
  it("preço em centavos exatos: base + texto preenchido + escolhas (preço próprio ou do material); C4: preço de cor cobrado", () => {
    const cat = structuredClone(catalogo)
    cat.opcoes = cat.opcoes.map((o) => (o.id === ID.corAzul ? { ...o, price: 0.1 } : o.id === ID.corRosa ? { ...o, price: 0.2 } : o))
    // 0,1 + 0,2 em ponto flutuante seria 0,30000000000000004
    const p = calculatePrice(pecaNova({ [CAMPO.cores]: { escolhas: [ID.corAzul, ID.corRosa] }, [CAMPO.nome]: { texto: " Ana " } }), cat)
    expect(p.subtotal).toBe(14.3)
    expect(p.breakdown).toEqual([{ label: "Caneta Teste", value: 12 }, { label: "Cores", value: 0.3 }, { label: "Nome personalizado", value: 2 }])
  })

  it("instantâneo: ordem das cores (a 1ª é a principal), texto normalizado, material de cada escolha e preços que fecham", () => {
    const a = avaliarPeca(pecaNova({
      [CAMPO.cores]: { escolhas: [ID.corAzul, ID.corRosa] },
      [CAMPO.nome]: { texto: "  José  " }, // "José" decomposto: gravado em NFC
      [CAMPO.adicionais]: { escolhas: [ID.folhaOuro, ID.pompom] },
    }), catalogo, { estrito: true })
    if (!a.ok) throw new Error(a.mensagem)
    expect(a.problemas).toEqual([])
    const s = instantaneoDaPeca(a, 7)
    expect(s).toMatchObject({ v: 1, config_versao: 1, catalogo_versao: 7, produto: { id: ID.caneta, nome: "Caneta Teste", preco_base: 12 } })
    expect(s.campos.map((c) => c.rotulo)).toEqual(["Cores", "Nome personalizado", "Adicionais"])
    expect((s.campos[0] as { escolhas: { rotulo: string }[] }).escolhas.map((e) => e.rotulo)).toEqual(["Azul", "Rosa"])
    expect(s.campos[1]).toMatchObject({ texto: "José", preco: 2 })
    expect((s.campos[2] as { escolhas: { opcao: string }[]; preco: number }).preco).toBe(7.25)
    const soma = s.produto.preco_base + s.campos.reduce((t, c) => t + c.preco, 0)
    expect(Math.round(soma * 100)).toBe(Math.round(calculatePrice(pecaNova(a.respostas), catalogo).subtotal * 100))
    expect(linhasDoResumo(a).map((l) => l.detalhe)).toEqual(["Azul (1ª), Rosa (2ª)", "José", "Folha de ouro (1ª), Pompom (2ª)"])
  })

  it("o mesmo material em duas escolhas vai duas vezes no instantâneo (o banco conta 2 unidades)", () => {
    const { config, opcoes } = produtoRico()
    const r = resolver(config, ID.caneta, opcoes, { [u(1)]: { escolhas: [ID.corRosa] }, [u(2)]: { escolhas: [u(21), u(22)] }, [u(3)]: { texto: "ok" } })
    const cat = { ...catalogo, products: [{ ...catalogo.products[0]!, personalizacao: config }], opcoes: [...opcoes.values()] }
    const a = avaliarPeca(pecaNova({ [u(1)]: { escolhas: [ID.corRosa] }, [u(2)]: { escolhas: [u(21), u(22)] }, [u(3)]: { texto: "ok" } }), cat, { estrito: true })
    if (!a.ok) throw new Error(a.mensagem)
    const s = instantaneoDaPeca(a, 1)
    const acab = s.campos.find((c) => c.rotulo === "Acabamento") as { escolhas: { opcao: string | null; preco: number }[]; preco: number }
    expect(acab.escolhas.map((e) => e.opcao)).toEqual([MAT, MAT])
    expect(acab.escolhas.map((e) => e.preco)).toEqual([4, 0.1])
    expect(acab.preco).toBe(4.1)
    expect(r.efetivas[u(2)]).toEqual({ escolhas: [u(21), u(22)] })
  })
})

describe("peças de antes (sacolas antigas)", () => {
  const config = configuracaoPadrao("cccccccc")

  it("converte pelos campos marcados, com a normalização de antes", () => {
    const conv = respostasDoLegado(peca({ secondaryId: ID.corAzul, glitterId: ID.glitterPrata, tasselColorId: ID.tasselBranco, nome: " Bia ", extras: [ID.pompom] }), config)
    expect(conv).toEqual({ ok: true, respostas: {
      [CAMPO.cores]: { escolhas: [ID.corRosa, ID.corAzul] },
      [CAMPO.glitter]: { escolhas: [ID.glitterPrata] },
      [CAMPO.tassel]: { escolhas: [ID.tasselBranco] },
      [CAMPO.nome]: { texto: "Bia" },
      [CAMPO.adicionais]: { escolhas: [ID.pompom] },
    } })
  })

  it("valor sem campo marcado para recebê-lo: a peça é indicada para revisão (nada some em silêncio)", () => {
    const semNome: Configuracao = { ...config, campos: config.campos.filter((c) => c.legado !== "nome") }
    expect(respostasDoLegado(peca({ nome: "Bia" }), semNome)).toMatchObject({ ok: false })
    expect(respostasDoLegado(peca(), semNome)).toMatchObject({ ok: true })
  })
})

describe("resumo da compra (conteudo_hash), §4.5", () => {
  const cliente = { name: "Cliente", phone: "11987654321", email: "c@teste.invalid", notes: "" }
  const L1 = "11111111-1111-4111-8111-111111111111"
  const L2 = "22222222-2222-4222-8222-222222222222"

  /** A versão 1 como era antes do bloco F (cópia congelada do servidor.ts do F2a). */
  function conteudoV1Congelado(itens: { linha: string; peca: ReturnType<typeof peca> }[]) {
    const ref = (v: unknown) => (typeof v === "string" && v ? v : null)
    const p = (x: Record<string, unknown>) => x as {
      productId: string; personalization: { enabled: boolean; name: string }
      colors: { primaryId: string | null; secondaryEnabled: boolean; secondaryId: string | null }
      glitter: { enabled: boolean; glitterId: string | null; tasselColorId: string | null }; extras: string[]
    }
    const lista = itens.map(({ linha, peca: q }) => {
      const s = p(q)
      return {
        linha: linha.toLowerCase(),
        produto: ref(s.productId),
        nome: s.personalization.enabled ? s.personalization.name.trim() || null : null,
        cor: ref(s.colors.primaryId),
        cor2: s.colors.secondaryEnabled ? ref(s.colors.secondaryId) : null,
        glitter: s.glitter.enabled ? ref(s.glitter.glitterId) : null,
        borla: s.glitter.enabled ? ref(s.glitter.tasselColorId) : null,
        adicionais: s.extras.map(String).sort(),
      }
    }).sort((a, b) => (a.linha < b.linha ? -1 : 1))
    return JSON.stringify({ v: 1, itens: lista, entrega: { opcao: retirada.shippingOptionId, cep: "", endereco: null },
      cliente: { nome: "Cliente", telefone: "11987654321", email: "c@teste.invalid", observacoes: "" } })
  }

  it("só peças de antes: versão 1, idêntica à de antes (a repetição de uma compra antiga continua a mesma compra)", () => {
    const itens = [{ linha: L2, peca: peca({ nome: " Ana ", extras: [ID.folhaOuro, ID.pompom] }) }, { linha: L1, peca: peca({ glitterId: ID.glitterPrata }) }]
    expect(conteudoDaCompra({ itens, entrega: retirada, cliente })).toBe(conteudoV1Congelado(itens))
  })

  it("peça nova: versão 2, independente da configuração (mudar a configuração não muda o resumo)", () => {
    const itens = [{ linha: L1, peca: pecaNova({ [CAMPO.cores]: { escolhas: [ID.corAzul] }, [CAMPO.nome]: { texto: " Ana " } }) }]
    const a = conteudoDaCompra({ itens, entrega: retirada, cliente })
    expect(JSON.parse(a).v).toBe(2)
    // o conteúdo não lê a configuração: o mesmo envio dá o mesmo resumo, sempre
    expect(conteudoDaCompra({ itens: structuredClone(itens), entrega: retirada, cliente })).toBe(a)
    // a ordem das cores importa (a 1ª é a principal)
    const outra = [{ linha: L1, peca: pecaNova({ [CAMPO.cores]: { escolhas: [ID.corRosa, ID.corAzul] } }) }]
    const trocada = [{ linha: L1, peca: pecaNova({ [CAMPO.cores]: { escolhas: [ID.corAzul, ID.corRosa] } }) }]
    expect(conteudoDaCompra({ itens: outra, entrega: retirada, cliente })).not.toBe(conteudoDaCompra({ itens: trocada, entrega: retirada, cliente }))
  })

  it("sacola mista (antiga + nova): versão 2 determinística, com cada peça no próprio formato", () => {
    const itens = [{ linha: L1, peca: peca() }, { linha: L2, peca: pecaNova({ [CAMPO.cores]: { escolhas: [ID.corAzul] } }) }]
    const a = conteudoDaCompra({ itens, entrega: retirada, cliente })
    const b = conteudoDaCompra({ itens: [...itens].reverse(), entrega: retirada, cliente })
    expect(a).toBe(b)
    const j = JSON.parse(a)
    expect(j.v).toBe(2)
    expect(j.itens[0]).toMatchObject({ formato: "antes", cor: ID.corRosa })
    expect(createHash("sha256").update(a).digest("hex")).toMatch(/^[0-9a-f]{64}$/)
  })
})
