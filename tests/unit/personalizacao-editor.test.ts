// Bloco F, F3: regras do editor da personalização no painel (src/lib/montagem/editor.ts).
import { describe, expect, it, vi } from "vitest"
import { problemasDaConfiguracao, type CampoEscolha, type Configuracao } from "@/lib/montagem/configuracao"
import {
  avisosDaConfiguracao,
  campoDeEscolha,
  campoDeTexto,
  catalogoDaPrevia,
  comPrazo,
  configuracaoVazia,
  copiarConfiguracao,
  dependentes,
  dicaDoNome,
  explicarProblemas,
  diferenca,
  moverCampo,
  moverEscolha,
  paraGravar,
  podeDesvincular,
  removerCampo,
  removerEscolha,
  tiposDasOpcoes,
  trocarOrigem,
  vinculosDaCopia,
  type OpcaoDoPainel,
} from "@/lib/montagem/editor"
import { resolver } from "@/lib/montagem/motor"

const u = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`
const op = (id: string, type: string, over: Partial<OpcaoDoPainel> = {}): OpcaoDoPainel =>
  ({ id, name: `Opção ${id.slice(-3)}`, type, price: 0, is_tangible: false, is_active: true, cor_hex: null, inventory: null, ...over })
const ROSA = u(901), AZUL = u(902), PRATA = u(903), FITA = u(904), ARGOLA = u(905)
const OPCOES = [op(ROSA, "color"), op(AZUL, "color"), op(PRATA, "glitter"), op(FITA, "material", { is_tangible: true, inventory: { quantity: 3 } }),
  op(ARGOLA, "material", { is_tangible: true, inventory: { quantity: 0 } }), op(u(906), "shipping")]
const TIPOS = tiposDasOpcoes(OPCOES)

/** Cores → Glitter → Profissão (lista; "Enfermeira" só com Glitter) → Frase (só com Professora) → Fita (só com Rosa). */
function exemplo(): Configuracao {
  return {
    formato: 1,
    versao: 3,
    campos: [
      { id: u(1), tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true, legado: "cores" },
      { id: u(2), tipo: "escolha", rotulo: "Glitter", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true },
      { id: u(3), tipo: "escolha", rotulo: "Profissão", min: 1, max: 1, ativo: true, origem: { lista: [
        { id: u(31), rotulo: "Professora", preco: 0, ativo: true },
        { id: u(32), rotulo: "Enfermeira", preco: 1.5, ativo: true, condicao: { campo: u(2), operador: "preenchido" } },
        { id: u(33), material: FITA, ativo: true },
      ] } },
      { id: u(4), tipo: "texto", rotulo: "Frase", obrigatorio: true, limite: 20, preco: 3, ativo: true,
        condicao: { campo: u(3), operador: "inclui", escolhas: [u(31)] } },
      { id: u(5), tipo: "texto", rotulo: "Fita", obrigatorio: false, limite: 10, preco: 0, ativo: true,
        condicao: { campo: u(1), operador: "inclui", escolhas: [ROSA] } },
    ],
  }
}

describe("editor: criação", () => {
  it("campos novos são válidos para o banco (com ids próprios) e o produto novo começa vazio (D3)", () => {
    const config: Configuracao = { ...configuracaoVazia(), campos: [campoDeTexto(), campoDeEscolha("lista"), campoDeEscolha("color")] }
    expect(problemasDaConfiguracao(config, TIPOS)).toEqual([])
    expect(configuracaoVazia()).toEqual({ formato: 1, versao: 1, campos: [] })
    expect(new Set(config.campos.map((c) => c.id)).size).toBe(3)
  })
})

describe("editor: dependências", () => {
  it("o exemplo é válido", () => {
    expect(problemasDaConfiguracao(exemplo(), TIPOS)).toEqual([])
  })

  it("mover um campo para antes daquele de que depende é recusado, com os nomes", () => {
    const r = moverCampo(exemplo(), 3, -1) // Frase para antes de Profissão
    expect(r).toEqual({ ok: false, motivo: 'Não dá para mover: o campo "Frase" depende de "Profissão", que precisa vir antes.' })
    const r2 = moverCampo(exemplo(), 1, 1) // Glitter para depois de Profissão (cuja opção depende dele)
    expect(r2.ok).toBe(false)
    expect(!r2.ok && r2.motivo).toContain('a opção "Enfermeira" do campo "Profissão" depende de "Glitter"')
    const ok = moverCampo(exemplo(), 0, 1) // Cores e Glitter: ninguém depende de um antes do outro
    expect(ok.ok && ok.config.campos.map((c) => c.rotulo)).toEqual(["Glitter", "Cores", "Profissão", "Frase", "Fita"])
    expect(ok.ok && problemasDaConfiguracao(ok.config, TIPOS)).toEqual([])
    expect(moverCampo(exemplo(), 0, -1)).toEqual({ ok: false, motivo: "Este campo já está na ponta." })
  })

  it("remover campo ou opção usados numa condição é recusado com o dependente; sem dependente, sai", () => {
    expect(removerCampo(exemplo(), 1)).toEqual({ ok: false, motivo: 'Não dá para remover "Glitter": a opção "Enfermeira" do campo "Profissão" depende dele. Ajuste a condição antes.' })
    expect(removerEscolha(exemplo(), 2, 0)).toEqual({ ok: false, motivo: 'Não dá para remover "Professora": o campo "Frase" depende dela. Ajuste a condição antes.' })
    const semFrase = removerCampo(exemplo(), 3)
    expect(semFrase.ok && semFrase.config.campos.length).toBe(4)
    const semEnf = removerEscolha(exemplo(), 2, 1)
    expect(semEnf.ok && (semEnf.config.campos[2] as CampoEscolha).origem).toEqual({ lista: expect.arrayContaining([expect.objectContaining({ id: u(31) })]) })
  })

  it("a última opção da lista não sai (a lista precisa de uma); o mínimo acompanha a lista", () => {
    let c: Configuracao = { ...configuracaoVazia(), campos: [{ ...campoDeEscolha("lista"), min: 2, max: 2 }] }
    const r = removerEscolha(c, 0, 0)
    expect(r.ok && (r.config.campos[0] as CampoEscolha).min).toBe(1)
    if (r.ok) c = r.config
    expect(removerEscolha(c, 0, 0)).toEqual({ ok: false, motivo: expect.stringContaining("pelo menos uma opção") })
  })

  it("desmarcar uma opção citada numa condição é recusado; trocar a origem de um campo citado também", () => {
    expect(podeDesvincular(exemplo(), ROSA, "Rosa")).toEqual({ ok: false, motivo: 'Não dá para desmarcar "Rosa": o campo "Fita" depende dela. Ajuste a condição antes.' })
    expect(podeDesvincular(exemplo(), AZUL, "Azul")).toEqual({ ok: true })
    expect(trocarOrigem(exemplo(), 0, "lista").ok).toBe(false)
    expect(trocarOrigem(exemplo(), 1, "material").ok).toBe(true) // condição "preenchido" não cita escolhas
  })

  it("mover opções da lista não quebra condições", () => {
    const r = moverEscolha(exemplo(), 2, 0, 1)
    expect(r.ok && problemasDaConfiguracao(r.config, TIPOS)).toEqual([])
    expect(dependentes(exemplo(), { campo: u(2) }).map((d) => d.descricao)).toEqual(['a opção "Enfermeira" do campo "Profissão"'])
  })
})

describe("editor: cópia de outro produto", () => {
  it("ids novos (campos e opções de lista), condições remapeadas, opções da biblioteca e marcas mantidas; válida para o banco", () => {
    const origem = exemplo()
    const copia = copiarConfiguracao(origem, 7)
    expect(problemasDaConfiguracao(copia, TIPOS)).toEqual([])
    expect(copia.versao).toBe(7)
    const idsOrigem = new Set([...origem.campos.map((c) => c.id), u(31), u(32), u(33)])
    const idsCopia = [...copia.campos.map((c) => c.id), ...((copia.campos[2] as CampoEscolha).origem as { lista: { id: string }[] }).lista.map((e) => e.id)]
    expect(idsCopia.some((id) => idsOrigem.has(id))).toBe(false)
    expect(copia.campos[3]!.condicao).toEqual({ campo: copia.campos[2]!.id, operador: "inclui", escolhas: [idsCopia[5]] })
    expect(copia.campos[4]!.condicao).toEqual({ campo: copia.campos[0]!.id, operador: "inclui", escolhas: [ROSA] })
    expect(copia.campos[0]!.legado).toBe("cores")
    expect(origem.campos[3]!.condicao!.campo).toBe(u(3)) // a origem não muda
  })

  it("vínculos da cópia: os do produto de origem nos tipos usados; os outros tipos ficam", () => {
    const tipos = tiposUsados2()
    const final = vinculosDaCopia(new Set([AZUL, u(906), FITA]), new Set([ROSA, PRATA]), tipos, TIPOS)
    expect([...final].sort()).toEqual([ROSA, PRATA, u(906), FITA].sort())
  })
})
function tiposUsados2() {
  return new Set(["color", "glitter"] as const)
}

describe("editor: vínculos enviados como diferença (o banco a aplica)", () => {
  it("só o que a tela marcou e desmarcou em relação ao que leu; nada muda, nada vai", () => {
    // Leu {A, B}; desmarcou B, marcou C.
    expect(diferenca(["A", "B"], ["A", "C"])).toEqual({ adicionar: ["C"], remover: ["B"] })
    expect(diferenca(["A"], ["A"])).toEqual({ adicionar: [], remover: [] })
  })
})

describe("editor: mensagens e avisos", () => {
  it("os códigos do validador viram mensagens no campo e na opção certos", () => {
    const c = exemplo()
    const ruim: Configuracao = {
      ...c,
      campos: [
        { ...c.campos[0]!, rotulo: " " },
        c.campos[1]!,
        { ...(c.campos[2] as CampoEscolha), origem: { lista: [{ id: u(31), ativo: true }, ...((c.campos[2] as CampoEscolha).origem as { lista: never[] }).lista.slice(1)] } },
        { ...c.campos[3]!, condicao: { campo: u(3), operador: "inclui", escolhas: [] } },
        c.campos[4]!,
      ],
    }
    const a = explicarProblemas(problemasDaConfiguracao(ruim, TIPOS), ruim)
    expect(a).toContainEqual({ campo: u(1), escolha: null, mensagem: "Dê um nome ao campo: de 1 a 60 caracteres, numa linha." })
    expect(a).toContainEqual({ campo: u(3), escolha: u(31), mensagem: "Dê um nome à opção ou escolha um material (que dá o nome)." })
    expect(a).toContainEqual({ campo: u(3), escolha: u(31), mensagem: "Informe o preço da opção ou escolha um material (que dá o preço)." })
    expect(a).toContainEqual({ campo: u(4), escolha: null, mensagem: "Marque pelo menos uma opção na condição." })
  })

  it("avisos: campo sem opção marcada, obrigatório sem disponíveis suficientes e condição sobre opção desativada", () => {
    const c = exemplo()
    const lista = (c.campos[2] as CampoEscolha).origem as { lista: { id: string; ativo: boolean; material?: string }[] }
    lista.lista[0]!.ativo = false // Professora desativada (a Frase a cita)
    const opcoes = OPCOES.map((o) => (o.id === FITA ? { ...o, inventory: { quantity: 0 } } : o))
    const avisos = avisosDaConfiguracao({ ...c, campos: [...c.campos.slice(0, 2), { ...c.campos[2]!, min: 1 } as CampoEscolha, ...c.campos.slice(3)] }, opcoes, new Set([ROSA]))
    expect(avisos).toContainEqual({ campo: u(2), escolha: null, mensagem: "Nenhuma opção ativa marcada: o campo não vai aparecer na loja.", chave: `sem_opcao|${u(2)}` })
    // A chave diz quais opções citadas estão desativadas (a comparação de antes e depois não depende do texto).
    expect(avisos).toContainEqual({ campo: u(4), escolha: null, mensagem: "A condição cita uma opção desativada: por ela, a condição nunca se cumpre.", chave: `condicao_inativa|${u(4)}||${u(31)}` })
    // Profissão: Enfermeira (sem material) disponível; Fita sem estoque; Professora desativada. Mínimo 1: ok.
    expect(avisos.some((x) => x.campo === u(3))).toBe(false)
    const doisNoMinimo = { ...c, campos: [...c.campos.slice(0, 2), { ...c.campos[2]!, min: 2, max: 2 } as CampoEscolha] }
    expect(avisosDaConfiguracao(doisNoMinimo, opcoes, new Set([ROSA])).map((x) => x.mensagem)).toContain(
      "Há só 1 opção(ões) disponível(is) agora (com estoque), e o mínimo é 2: a loja não vai deixar concluir a peça."
    )
    const cores = avisosDaConfiguracao(c, opcoes, new Set())
    expect(cores).toContainEqual(expect.objectContaining({ campo: u(1), escolha: null, mensagem: "Nenhuma opção ativa marcada: o campo é obrigatório, e a loja não vai deixar concluir a peça." }))
  })
})

describe("editor: pré-visualização com o motor da loja", () => {
  it("o catálogo da prévia tem só opções ativas da biblioteca, com os vínculos do rascunho e o estoque", () => {
    const opcoes = [...OPCOES, op(u(907), "color", { is_active: false })]
    const m = catalogoDaPrevia(opcoes, new Set([ROSA, FITA]), u(500))
    expect([...m.keys()].sort()).toEqual([ROSA, AZUL, PRATA, FITA, ARGOLA].sort())
    expect(m.get(ROSA)!.allowedProducts).toEqual([u(500)])
    expect(m.get(AZUL)!.allowedProducts).toEqual([])
    expect([m.get(FITA)!.inStock, m.get(ARGOLA)!.inStock]).toEqual([true, false])
    // O motor da loja com o rascunho: só Rosa aparece em Cores.
    const r = resolver(exemplo(), u(500), m, {})
    expect(r.campos[0]!.escolhas.map((e) => e.id)).toEqual([ROSA])
  })

  it("antes de gravar: rótulos sem espaços nas pontas, ajuda vazia sai, versão definida", () => {
    const c: Configuracao = { ...configuracaoVazia(), campos: [{ ...campoDeTexto(), rotulo: "  Nome  ", ajuda: "  " }] }
    const g = paraGravar(c, 5)
    expect(g.versao).toBe(5)
    expect(g.campos[0]!.rotulo).toBe("Nome")
    expect("ajuda" in g.campos[0]!).toBe(false)
  })
})

describe("editor: a tela nunca fica presa esperando a gravação", () => {
  it("comPrazo: resposta a tempo passa; sem resposta, recusa com \"prazo\"; o que chegar depois é ignorado", async () => {
    vi.useFakeTimers()
    try {
      await expect(comPrazo(Promise.resolve("gravado"), 1000)).resolves.toBe("gravado")
      let resolver: (v: string) => void = () => {}
      const lenta = new Promise<string>((r) => { resolver = r })
      const p = comPrazo(lenta, 1000)
      const verificacao = expect(p).rejects.toThrow("prazo")
      await vi.advanceTimersByTimeAsync(1000)
      await verificacao
      resolver("tarde demais") // não muda nada: a promessa da tela já terminou
      await expect(comPrazo(Promise.reject(new Error("rede")), 1000)).rejects.toThrow("rede")
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("editor: dica do nome apagado (onda 1a, item 3)", () => {
  it("mostra o nome salvo como referência; sem nome salvo (campo novo), o exemplo; o valor continua vazio e a validação continua", () => {
    expect(dicaDoNome("Cores", "Ex.: Cor da fita")).toBe("Cores")
    expect(dicaDoNome("  Nome personalizado ", "Ex.")).toBe("Nome personalizado")
    expect(dicaDoNome(undefined, "Ex.: Nome na peça")).toBe("Ex.: Nome na peça")
    expect(dicaDoNome("   ", "Nome da opção")).toBe("Nome da opção")
    // A dica não entra na configuração: um campo sem nome continua sendo problema.
    const semNome = { ...campoDeTexto(), rotulo: "" }
    const problemas = problemasDaConfiguracao(paraGravar({ ...configuracaoVazia(), campos: [semNome] }, 2), new Map())
    expect(problemas.length).toBeGreaterThan(0)
  })
})
