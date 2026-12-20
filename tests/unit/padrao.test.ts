// Onda 4: padrão de personalização por categoria (src/lib/montagem/padrao.ts;
// docs/MELHORIAS-PAINEL.md §9).
//   - remapeamento e problemas do mapa: os casos compartilhados com o banco
//     (tests/fixtures/padrao/casos.mjs; a paridade roda em tests/compat/padroes-paridade.mjs);
//   - casamento na adoção: preserva o id só com equivalência inequívoca (marca da
//     configuração inicial, ou tipo, origem e nome, únicos dos dois lados; nas
//     escolhas de lista, nome e material juntos); ambíguo, de outro tipo ou com id
//     já usado para outra coisa: id novo;
//   - a sacola: com a configuração efetiva equivalente, a peça guardada antes da
//     adoção continua válida (sem revisão); com mudança de conteúdo, valem as regras
//     de sempre (preço recalculado, limite, campo removido = revisar);
//   - a prévia da adoção e o efeito de uma gravação do padrão nos seguidores.
import { describe, expect, it } from "vitest"
import { problemasDaConfiguracao, type Campo, type CampoEscolha, type Configuracao } from "@/lib/montagem/configuracao"
import { avaliarPeca } from "@/lib/montagem/peca"
import {
  casarComPadrao,
  derivada,
  efeitoNosSeguidores,
  mudancasDeVinculos,
  problemasDoMapa,
  remapearConfiguracao,
  vinculosDoSeguidor,
} from "@/lib/montagem/padrao"
import { CAMPO, ID, catalogo, configuracaoPadrao, pecaNova } from "../fixtures/catalogo"
import { CASOS_MAPA, CASOS_REMAP, atual, padrao } from "../fixtures/padrao/casos.mjs"

const TIPOS = new Map(catalogo.opcoes.map((o) => [o.id, o.type]))
const NOMES = new Map(catalogo.opcoes.map((o) => [o.id, o.name]))
const nome = (id: string) => NOMES.get(id)
const PADRAO = configuracaoPadrao("eeeeeeee")
const CANETA = catalogo.products.find((p) => p.id === ID.caneta)!.personalizacao as Configuracao
const semVersao = (c: Configuracao) => ({ formato: c.formato, campos: c.campos })
const ids = (c: Configuracao) => c.campos.map((x) => x.id)
const comCampos = (base: Configuracao, campos: Campo[]): Configuracao => ({ ...base, campos })
const pid = (n: number) => `99999999-0000-4000-8000-${String(n).padStart(12, "0")}`

/** O catálogo com a caneta numa configuração nova (a do seguidor depois da adoção). */
const comCaneta = (config: Configuracao) => ({ ...catalogo, products: catalogo.products.map((p) => (p.id === ID.caneta ? { ...p, personalizacao: config } : p)) })
const RESPOSTAS = { [CAMPO.cores]: { escolhas: [ID.corRosa] }, [CAMPO.nome]: { texto: "Ana" }, [CAMPO.adicionais]: { escolhas: [ID.pompom] } }

/** O casamento é sempre aceito pelo banco e dá uma configuração válida. */
function confereCasamento(padraoUsado: Configuracao, atualUsado: Configuracao) {
  const c = casarComPadrao(padraoUsado, atualUsado, nome)
  expect(problemasDoMapa(padraoUsado, c.mapa, atualUsado)).toEqual([])
  expect(problemasDaConfiguracao(derivada(padraoUsado, c.mapa, atualUsado.versao + 1), TIPOS)).toEqual([])
  return c
}

describe("remapeamento e mapa (casos compartilhados com o banco)", () => {
  for (const caso of CASOS_REMAP) {
    it(`remapeia: ${caso.nome}`, () => {
      expect(remapearConfiguracao(padrao() as Configuracao, caso.mapa)).toEqual(caso.esperado)
    })
  }
  for (const caso of CASOS_MAPA) {
    it(`mapa: ${caso.nome}`, () => {
      expect(problemasDoMapa(padrao() as Configuracao, caso.mapa, (caso.atual ?? atual)() as Configuracao)).toEqual(caso.esperado)
    })
  }
  it("remapear não muda o documento de entrada nem a versão", () => {
    const p = padrao() as Configuracao
    const antes = JSON.stringify(p)
    const r = remapearConfiguracao(p, { [p.campos[0]!.id]: pid(1) })
    expect(JSON.stringify(p)).toBe(antes)
    expect(r.versao).toBe(p.versao)
    expect(derivada(p, {}, 12).versao).toBe(12)
  })
})

describe("casamento na adoção", () => {
  it("configuração inicial × inicial (ids diferentes): casa as cinco pela marca e mantém os ids do produto", () => {
    const c = confereCasamento(PADRAO, CANETA)
    const d = derivada(PADRAO, c.mapa, CANETA.versao + 1)
    expect(semVersao(d)).toEqual(semVersao(CANETA))
    expect(c.campos.map((x) => x.situacao)).toEqual(["mantido", "mantido", "mantido", "mantido", "mantido"])
    expect(c.ambiguos).toEqual([])
    expect(c.ordemMuda).toBe(false)
  })

  it("a peça guardada antes da adoção continua válida, sem revisão (configuração efetiva equivalente)", () => {
    const c = casarComPadrao(PADRAO, CANETA, nome)
    const antes = avaliarPeca(pecaNova(RESPOSTAS), catalogo, { estrito: true })
    const depois = avaliarPeca(pecaNova(RESPOSTAS), comCaneta(derivada(PADRAO, c.mapa, CANETA.versao + 1)), { estrito: true })
    expect(antes.ok && depois.ok).toBe(true)
    if (!antes.ok || !depois.ok) return
    expect(depois.problemas).toEqual([])
    expect(depois.preco.totalCentavos).toBe(antes.preco.totalCentavos)
  })

  it("mudança de preço no padrão: campo alterado; a peça segue válida, com o preço recalculado", () => {
    const p = comCampos(PADRAO, PADRAO.campos.map((x) => (x.tipo === "texto" ? { ...x, preco: 3 } : x)))
    const c = confereCasamento(p, CANETA)
    const campoNome = c.campos.find((x) => x.rotulo === "Nome personalizado")!
    expect(campoNome.situacao).toBe("alterado")
    expect(campoNome.mudancas.join(" ")).toMatch(/preço/i)
    const antes = avaliarPeca(pecaNova(RESPOSTAS), catalogo, { estrito: true })
    const depois = avaliarPeca(pecaNova(RESPOSTAS), comCaneta(derivada(p, c.mapa, 2)), { estrito: true })
    if (!antes.ok || !depois.ok) throw new Error("avaliação")
    expect(depois.problemas).toEqual([])
    expect(depois.preco.totalCentavos).toBe(antes.preco.totalCentavos + 100)
  })

  it("limite menor no padrão: a regra de sempre aponta o texto longo (revisar)", () => {
    const p = comCampos(PADRAO, PADRAO.campos.map((x) => (x.tipo === "texto" ? { ...x, limite: 2 } : x)))
    const c = confereCasamento(p, CANETA)
    const depois = avaliarPeca(pecaNova(RESPOSTAS), comCaneta(derivada(p, c.mapa, 2)), { estrito: true })
    if (!depois.ok) throw new Error("avaliação")
    expect(depois.problemas.map((x) => x.campo)).toContain(CAMPO.nome)
  })

  it("campo removido e campo novo: o novo vem com o id do padrão; a resposta ao removido pede revisão", () => {
    const frase: Campo = { id: "eeeeeeee-0000-4000-8000-000000000099", tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 20, preco: 0, ativo: true }
    const p = comCampos(PADRAO, [...PADRAO.campos.filter((x) => x.legado !== "adicionais"), frase])
    const c = confereCasamento(p, CANETA)
    expect(c.campos.filter((x) => x.situacao === "removido").map((x) => x.rotulo)).toEqual(["Adicionais"])
    const novo = c.campos.find((x) => x.situacao === "novo")!
    expect(novo).toMatchObject({ rotulo: "Frase", id: frase.id })
    const depois = avaliarPeca(pecaNova(RESPOSTAS), comCaneta(derivada(p, c.mapa, 2)), { estrito: true })
    if (!depois.ok) throw new Error("avaliação")
    expect(depois.problemas.map((x) => x.codigo)).toContain("campo_desconhecido")
  })

  it("sem a marca: casa por tipo, origem e nome (sem diferença de maiúsculas e espaços), único dos dois lados", () => {
    const semMarca = (x: Campo): Campo => { const c = { ...x, rotulo: ` ${x.rotulo.toUpperCase()} ` }; delete c.legado; return c }
    const padraoSem = comCampos(PADRAO, PADRAO.campos.map(semMarca))
    const c = confereCasamento(padraoSem, CANETA)
    expect(Object.values(c.mapa).sort()).toEqual(ids(CANETA).sort())
  })

  it("nome igual, mas ambíguo (dois campos do produto com o mesmo nome e tipo): não casa, e a prévia explica", () => {
    const t = (id: string): Campo => ({ id, tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 20, preco: 0, ativo: true })
    const prod = comCampos(CANETA, [t(pid(1)), t(pid(2))])
    const p = comCampos(PADRAO, [t(pid(3))])
    const c = confereCasamento(p, prod)
    expect(c.mapa[pid(3)]).toBeUndefined()
    expect(c.campos.map((x) => `${x.situacao}:${x.id}`)).toEqual([`novo:${pid(3)}`, `removido:${pid(1)}`, `removido:${pid(2)}`])
    expect(c.ambiguos).toEqual(["Frase"])
  })

  it("nome igual com tipo ou origem diferente: não casa", () => {
    const prod = comCampos(CANETA, [{ id: pid(1), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true }])
    const p = comCampos(PADRAO, [{ id: pid(2), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 0, max: 1, ativo: true }])
    const c = confereCasamento(p, prod)
    expect(c.mapa).toEqual({})
    expect(c.campos.map((x) => x.situacao)).toEqual(["novo", "removido"])
  })

  it("a marca com outra origem (o produto trocou a origem do campo): não casa pela marca", () => {
    const prod = comCampos(CANETA, CANETA.campos.map((x) =>
      x.legado === "cores" ? ({ ...x, rotulo: "Cores do produto", origem: { lista: [{ id: pid(11), rotulo: "Rosa", preco: 0, ativo: true }] } } as CampoEscolha) : x))
    const c = confereCasamento(PADRAO, prod)
    expect(c.mapa[PADRAO.campos[0]!.id]).toBeUndefined()
    expect(c.campos.find((x) => x.rotulo === "Cores do produto")?.situacao).toBe("removido")
  })

  it("id do padrão que o produto usa para outra coisa (colisão): o campo do padrão ganha um id novo", () => {
    const comum = pid(5)
    const prod = comCampos(CANETA, [{ id: comum, tipo: "escolha", rotulo: "Brinde", origem: { biblioteca: "extra" }, min: 0, max: null, ativo: true }])
    const p = comCampos(PADRAO, [{ id: comum, tipo: "texto", rotulo: "Dedicatória", obrigatorio: false, limite: 30, preco: 0, ativo: true }])
    const c = confereCasamento(p, prod)
    expect(c.mapa[comum]).toBeDefined()
    expect(c.mapa[comum]).not.toBe(comum)
    expect(c.campos.map((x) => x.situacao)).toEqual(["novo", "removido"])
  })

  it("mesmo id e mesmo tipo (o produto já veio do padrão): casa direto, sem entrada no mapa", () => {
    const c = confereCasamento(PADRAO, { ...PADRAO, versao: 9 })
    expect(c.mapa).toEqual({})
    expect(c.campos.every((x) => x.situacao === "mantido")).toBe(true)
  })

  describe("escolhas de lista", () => {
    const lista = (id: string, itens: { id: string; rotulo?: string; material?: string; preco?: number }[]): Campo => ({
      id, tipo: "escolha", rotulo: "Tamanho", min: 0, max: 1, ativo: true,
      origem: { lista: itens.map((e) => ({ ...e, ativo: true, ...(e.material || e.preco !== undefined ? {} : { preco: 0 }) })) },
    })
    it("nome e material iguais, únicos: casam (a escolha guardada na sacola continua valendo); preço diferente = alterado", () => {
      const prod = comCampos(CANETA, [...CANETA.campos, lista(pid(1), [{ id: pid(11), rotulo: "Pequeno", preco: 0 }, { id: pid(12), rotulo: "Grande", preco: 4 }])])
      const p = comCampos(PADRAO, [...PADRAO.campos, lista(pid(2), [{ id: pid(21), rotulo: "pequeno", preco: 0 }, { id: pid(22), rotulo: "Grande", preco: 5 }, { id: pid(23), rotulo: "Médio", preco: 2 }])])
      const c = confereCasamento(p, prod)
      expect(c.mapa).toMatchObject({ [pid(2)]: pid(1), [pid(21)]: pid(11), [pid(22)]: pid(12) })
      expect(c.mapa[pid(23)]).toBeUndefined()
      const tam = c.campos.find((x) => x.id === pid(1))!
      expect(tam.situacao).toBe("alterado")
      expect(tam.mudancas.join(" ")).toMatch(/Médio/)
      expect(tam.mudancas.join(" ")).toMatch(/Grande/)
      const cat = { ...comCaneta(derivada(p, c.mapa, 2)) }
      const depois = avaliarPeca(pecaNova({ ...RESPOSTAS, [pid(1)]: { escolhas: [pid(12)] } }), cat, { estrito: true })
      if (!depois.ok) throw new Error("avaliação")
      expect(depois.problemas).toEqual([])
    })
    it("mesmo nome com material diferente, ou mesmo material com nome diferente: não casam", () => {
      const prod = comCampos(CANETA, [lista(pid(1), [{ id: pid(11), rotulo: "Argola", material: ID.pompom }, { id: pid(12), material: ID.folhaOuro }])])
      const p = comCampos(PADRAO, [lista(pid(2), [{ id: pid(21), rotulo: "Argola", material: ID.folhaOuro }, { id: pid(22), rotulo: "Dourada", material: ID.folhaOuro }])])
      const c = confereCasamento(p, prod)
      expect(c.mapa[pid(2)]).toBe(pid(1))
      expect(c.mapa[pid(21)]).toBeUndefined()
      expect(c.mapa[pid(22)]).toBeUndefined()
    })
    it("sem rótulo próprio, pelo nome do material: material e nome iguais casam", () => {
      const prod = comCampos(CANETA, [lista(pid(1), [{ id: pid(11), material: ID.pompom }])])
      const p = comCampos(PADRAO, [lista(pid(2), [{ id: pid(21), material: ID.pompom }])])
      expect(confereCasamento(p, prod).mapa).toEqual({ [pid(2)]: pid(1), [pid(21)]: pid(11) })
    })
    it("duas escolhas do produto com o mesmo nome: nenhuma casa", () => {
      const prod = comCampos(CANETA, [lista(pid(1), [{ id: pid(11), rotulo: "P", preco: 0 }, { id: pid(12), rotulo: "P", preco: 1 }])])
      const p = comCampos(PADRAO, [lista(pid(2), [{ id: pid(21), rotulo: "P", preco: 0 }])])
      const c = confereCasamento(p, prod)
      expect(c.mapa).toEqual({ [pid(2)]: pid(1) })
      expect(c.ambiguos).toEqual(["Tamanho: P"])
    })
    it("as condições que citam escolhas casadas passam a citar os ids do produto", () => {
      const prod = comCampos(CANETA, [lista(pid(1), [{ id: pid(11), rotulo: "Pequeno", preco: 0 }])])
      const frase: Campo = { id: pid(3), tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 9, preco: 0, ativo: true,
        condicao: { campo: pid(2), operador: "inclui", escolhas: [pid(21)] } }
      const p = comCampos(PADRAO, [lista(pid(2), [{ id: pid(21), rotulo: "Pequeno", preco: 0 }]), frase])
      const c = confereCasamento(p, prod)
      const d = derivada(p, c.mapa, 2)
      expect(d.campos[1]!.condicao).toEqual({ campo: pid(1), operador: "inclui", escolhas: [pid(11)] })
    })
  })
})

describe("vínculos e efeito nos seguidores", () => {
  const tipoDe = new Map([...TIPOS, [ID.pac, "shipping"]])
  it("os vínculos do seguidor: os da biblioteca vêm do padrão; envio e embalagem ficam", () => {
    const s = vinculosDoSeguidor(new Set([ID.corRosa, ID.glitterPrata, ID.pac]), new Set([ID.corAzul, ID.pompom]), tipoDe)
    expect([...s].sort()).toEqual([ID.corAzul, ID.pompom, ID.pac].sort())
  })
  it("o que muda nos vínculos, por nome", () => {
    expect(mudancasDeVinculos(new Set([ID.corRosa, ID.pac]), new Set([ID.corAzul]), tipoDe, nome)).toEqual({ entram: ["Azul"], saem: ["Rosa"] })
  })
  it("efeito de uma gravação do padrão: só muda quem fica diferente", () => {
    const igual = { id: "igual", nome: "Igual", situacao: "publicado", config: { ...PADRAO, versao: 4 }, mapa: {}, vinculos: [ID.corRosa] }
    const c = casarComPadrao(PADRAO, CANETA, nome)
    const outro = { id: "caneta", nome: "Caneta", situacao: "arquivado", config: CANETA, mapa: c.mapa, vinculos: [ID.corRosa, ID.pac] }
    const novo = comCampos(PADRAO, PADRAO.campos.map((x) => (x.legado === "glitter" ? { ...x, rotulo: "Brilho" } : x)))
    const r = efeitoNosSeguidores(novo, [ID.corRosa], [igual, outro], tipoDe, nome)
    expect(r.map((x) => [x.id, x.muda])).toEqual([["igual", true], ["caneta", true]])
    const semMudanca = efeitoNosSeguidores(PADRAO, [ID.corRosa], [igual, outro], tipoDe, nome)
    expect(semMudanca.map((x) => x.muda)).toEqual([false, false])
    const soVinculo = efeitoNosSeguidores(PADRAO, [ID.corAzul], [igual], tipoDe, nome)
    expect(soVinculo[0]).toMatchObject({ muda: true, vinculos: { entram: ["Azul"], saem: ["Rosa"] } })
  })
})
