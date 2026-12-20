// Onda 1b, item 8: "Onde é usada" com dados estruturados (src/lib/catalogo/usos.ts)
// e o que muda na loja ao desativar, pela regra dos avisos do editor.
import { describe, expect, it } from "vitest"
import { agruparUsos, descreverUso, montarUsos, protegidaPorCondicao, separarUsos, temEfeitoNaLoja, textoDaContagem, type LinhasDosUsos } from "@/lib/catalogo/usos"
import { configuracaoValida } from "@/lib/montagem/configuracao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"

const u = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`
const op = (id: string, type: string, name: string, over: Partial<OpcaoDoPainel> = {}): OpcaoDoPainel =>
  ({ id, name, type, price: 0, is_tangible: false, is_active: true, cor_hex: null, inventory: null, ...over })

const ROSA = u(1), AZUL = u(2), FITA = u(3), ENVIO = u(4)
const [P1, P2, P3] = [u(11), u(12), u(13)]
const CORES = u(21), PROF = u(22), FRASE = u(23)
const coresObrigatorio = { id: CORES, tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true }
const config = (campos: unknown[]) => ({ formato: 1, versao: 1, campos })

const linhas = (): LinhasDosUsos => ({
  opcoes: [op(ROSA, "color", "Rosa"), op(AZUL, "color", "Azul"), op(FITA, "material", "Fita", { is_tangible: true, inventory: { quantity: 3 } }), op(ENVIO, "shipping", "Retirar")],
  produtos: [
    // P1: só a Rosa marcada, no campo obrigatório "Cores"; lista com material e condição sobre a Rosa.
    { id: P1, name: "Caneta A", categoria: "Canetas", personalizacao: config([
      coresObrigatorio,
      { id: PROF, tipo: "escolha", rotulo: "Profissão", min: 0, max: 1, ativo: true,
        origem: { lista: [{ id: u(31), rotulo: "Com fita", material: FITA, preco: 2, ativo: true }] } },
      { id: FRASE, tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 20, preco: 0, ativo: true,
        condicao: { campo: CORES, operador: "inclui", escolhas: [ROSA] } },
    ]) },
    // P2: Rosa e Azul no mesmo campo: desativar a Rosa não deixa o campo sem opção.
    { id: P2, name: "Caneta B", categoria: "Canetas", personalizacao: config([coresObrigatorio]) },
    // P3: Rosa marcada, mas nenhum campo de cores.
    { id: P3, name: "Placa", categoria: "Placas", personalizacao: config([]) },
  ],
  vinculos: [
    { product_id: P1, option_id: ROSA }, { product_id: P1, option_id: ENVIO },
    { product_id: P2, option_id: ROSA }, { product_id: P2, option_id: AZUL },
    { product_id: P3, option_id: ROSA },
  ],
  refs: [
    { produto: P1, opcao: FITA, uso: "material", campo: PROF },
    { produto: P1, opcao: ROSA, uso: "condicao", campo: FRASE },
  ],
})

describe("onde é usada: usos estruturados", () => {
  it("as configurações do teste são válidas para o motor", () => {
    const tipos = new Map(linhas().opcoes.map((o) => [o.id, o.type]))
    for (const p of linhas().produtos) expect(configuracaoValida(p.personalizacao, tipos)).not.toBeNull()
  })

  it("cada uso tem um tipo: campo, condição, material, marcada sem campo, envio; ordem por categoria e nome", () => {
    const usos = montarUsos(linhas())
    expect(usos[ROSA]!.map((p) => [p.categoria, p.produto, p.usos.map((x) => x.tipo).sort().join(",")])).toEqual([
      ["Canetas", "Caneta A", "campo,condicao"],
      ["Canetas", "Caneta B", "campo"],
      ["Placas", "Placa", "sem_campo"],
    ])
    expect(usos[FITA]).toEqual([expect.objectContaining({ produto: "Caneta A", usos: [{ tipo: "material", campo: "Profissão", escolhas: ["Com fita"] }] })])
    expect(usos[ENVIO]![0]!.usos).toEqual([{ tipo: "envio" }])
    // As frases da tela vêm dos dados (o roteiro do navegador as confere).
    expect(usos[ROSA]![0]!.usos.map(descreverUso).sort()).toEqual(['condição no campo "Frase"', 'opção do campo "Cores"'])
    expect(descreverUso(usos[FITA]![0]!.usos[0]!)).toBe('material de "Com fita" no campo "Profissão"')
  })

  it("proteção e efeito na loja sem depender do texto: condição protege; envio e \"sem campo\" não têm efeito", () => {
    const usos = montarUsos(linhas())
    expect(usos[ROSA]!.filter(protegidaPorCondicao).map((p) => p.produto)).toEqual(["Caneta A"])
    expect(usos[ROSA]!.filter((p) => p.usos.some(temEfeitoNaLoja)).map((p) => p.produto)).toEqual(["Caneta A", "Caneta B"])
    expect(usos[ENVIO]!.filter((p) => p.usos.some(temEfeitoNaLoja))).toEqual([])
  })

  it("ao desativar: avisa onde o campo obrigatório fica sem opção e a condição deixa de se cumprir (regras do editor); com outra cor marcada, nada", () => {
    const usos = montarUsos(linhas())
    const a = usos[ROSA]!.find((p) => p.produto === "Caneta A")!
    const b = usos[ROSA]!.find((p) => p.produto === "Caneta B")!
    expect(a.aoDesativar).toEqual([
      'Campo "Cores": Nenhuma opção ativa marcada: o campo é obrigatório, e a loja não vai deixar concluir a peça.',
      'Campo "Frase": A condição cita uma opção desativada: por ela, a condição nunca se cumpre.',
    ])
    expect(b.aoDesativar).toEqual([])
    // Material desativado: a única opção da lista some (campo opcional: deixa de aparecer).
    expect(usos[FITA]![0]!.aoDesativar).toEqual(['Campo "Profissão": Nenhuma opção ativa: o campo não vai aparecer na loja.'])
  })

  it("ao desativar, revisão: o aviso de condição com o MESMO texto não esconde uma mudança nova (outra opção citada já desativada); a condição de uma opção de lista também aparece", () => {
    const l = linhas()
    // A frase aparece com Rosa ou Azul; a Azul já está desativada (o aviso já existe com o mesmo texto).
    l.opcoes = l.opcoes.map((o) => (o.id === AZUL ? { ...o, is_active: false } : o))
    const p1 = l.produtos.find((p) => p.id === P1)!
    const cfg = p1.personalizacao as { campos: Record<string, unknown>[] }
    cfg.campos[2] = { ...cfg.campos[2], condicao: { campo: CORES, operador: "inclui", escolhas: [ROSA, AZUL] } }
    // Uma opção da lista "Profissão" só aparece com a Rosa.
    const prof = cfg.campos[1] as { origem: { lista: Record<string, unknown>[] } }
    prof.origem.lista.push({ id: u(32), rotulo: "Florista", preco: 0, ativo: true, condicao: { campo: CORES, operador: "inclui", escolhas: [ROSA] } })
    l.vinculos.push({ product_id: P1, option_id: AZUL })
    l.refs.push({ produto: P1, opcao: AZUL, uso: "condicao", campo: FRASE }, { produto: P1, opcao: ROSA, uso: "condicao", campo: PROF })
    const tipos = new Map(l.opcoes.map((o) => [o.id, o.type]))
    expect(configuracaoValida(p1.personalizacao, tipos)).not.toBeNull()
    const a = montarUsos(l)[ROSA]!.find((p) => p.produto === "Caneta A")!
    expect(a.aoDesativar).toContain('Campo "Frase": A condição cita uma opção desativada: por ela, a condição nunca se cumpre.')
    expect(a.aoDesativar).toContain('Opção "Florista" do campo "Profissão": A condição cita uma opção desativada: por ela, a condição nunca se cumpre.')
  })

  it("agrupar: por categoria e, dentro dela, pelos mesmos usos (menos repetição)", () => {
    const l = linhas()
    l.vinculos.push({ product_id: P3, option_id: AZUL })
    l.produtos.push({ id: u(14), name: "Caneta C", categoria: "Canetas", personalizacao: config([coresObrigatorio]) })
    l.vinculos.push({ product_id: u(14), option_id: AZUL })
    const grupos = agruparUsos(montarUsos(l)[AZUL]!)
    expect(grupos.map((c) => [c.categoria, c.grupos.map((g) => g.produtos.map((p) => p.produto).join("+"))])).toEqual([
      ["Canetas", ["Caneta B+Caneta C"]],
      ["Placas", ["Placa"]],
    ])
  })
})

// Onda 4: os padrões de categoria em "Onde é usada", inclusive sem produtos seguidores.
describe("onde é usada: padrões de categoria", () => {
  const CAT = u(41)
  const DOURADO = u(5)
  /** Um padrão sem seguidores, na categoria "Canetas": a cor Dourado num campo, a Fita como material e a Rosa numa condição. */
  const comPadrao = (): LinhasDosUsos => {
    const l = linhas()
    l.opcoes.push(op(DOURADO, "color", "Dourado"))
    l.padroes = [{
      categoria: CAT, nome: "Canetas", vinculos: [DOURADO, ROSA],
      personalizacao: config([
        coresObrigatorio,
        { id: PROF, tipo: "escolha", rotulo: "Acabamento", min: 0, max: 1, ativo: true,
          origem: { lista: [{ id: u(32), rotulo: "Com fita", material: FITA, preco: 2, ativo: true }] } },
        { id: FRASE, tipo: "texto", rotulo: "Frase", obrigatorio: false, limite: 20, preco: 0, ativo: true,
          condicao: { campo: CORES, operador: "inclui", escolhas: [ROSA] } },
      ]),
      refs: [{ opcao: FITA, uso: "material", campo: PROF }, { opcao: ROSA, uso: "condicao", campo: FRASE }],
    }]
    return l
  }

  it("o padrão sem seguidores aparece, com o link para o editor dele, sem efeito direto na loja", () => {
    const usos = montarUsos(comPadrao())
    expect(usos[DOURADO]).toEqual([{
      produtoId: `padrao:${CAT}`, produto: "Padrão da categoria", categoria: "Canetas",
      usos: [{ tipo: "campo", campo: "Cores" }], aoDesativar: [], padrao: { categoria: CAT },
    }])
    expect(usos[FITA]!.find((p) => p.padrao)?.usos).toEqual([{ tipo: "material", campo: "Acabamento", escolhas: ["Com fita"] }])
    expect(usos[ROSA]!.find((p) => p.padrao)?.usos.map((x) => x.tipo).sort()).toEqual(["campo", "condicao"])
  })

  it("contagens: o padrão não conta como produto", () => {
    const usos = montarUsos(comPadrao())
    expect(separarUsos(usos[ROSA]!).produtos.map((p) => p.produto)).toEqual(["Caneta A", "Caneta B", "Placa"])
    expect(textoDaContagem(usos[ROSA]!)).toBe("em 3 produtos e no padrão de 1 categoria")
    expect(textoDaContagem(usos[DOURADO]!)).toBe("no padrão de 1 categoria")
    expect(textoDaContagem(usos[ENVIO]!)).toBe("em 1 produto")
  })
})
