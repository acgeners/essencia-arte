// @vitest-environment jsdom
//
// Alterar uma peça da sacola (UI-14; docs/PROPOSTA-ACABAMENTO-UX.md, entrega 1): a
// linha certa é trocada no mesmo lugar, a remoção pode ser desfeita, e o estado de
// alteração termina quando deve. "Outra aba" é simulada gravando direto no mesmo
// localStorage, como em compras-navegador.test.ts.
import { beforeEach, describe, expect, it } from "vitest"
import { useCartStore, type CartItem } from "@/stores/cart-store"
import { useWizardStore } from "@/stores/wizard-store"
import { AVISO_EM_COMPRA, pecaDaMontagem, situacaoDaEdicao } from "@/lib/montagem/edicao"
import { CHAVE_COMPRAS, comprasDoAparelho, useComprasStore, type Compra } from "@/stores/compras-store"
import { peca } from "../fixtures/catalogo"

const CHAVE_SACOLA = "essencia-arte-cart"
const item = (nome: string, totalPrice = 12) => ({
  wizardState: peca(),
  displayName: nome,
  categoryName: "Canetas",
  totalPrice,
  productionDays: { min: 3, max: 5 },
})
const gravado = (): CartItem[] => JSON.parse(localStorage.getItem(CHAVE_SACOLA)!).state.items
const nomes = () => gravado().map((i) => i.displayName)
function outraAbaGravaSacola(f: (itens: CartItem[]) => CartItem[]) {
  const v = JSON.parse(localStorage.getItem(CHAVE_SACOLA)!)
  v.state.items = f(v.state.items)
  localStorage.setItem(CHAVE_SACOLA, JSON.stringify(v))
}
function tresPecas() {
  const s = useCartStore.getState()
  s.addItem(item("A"))
  s.addItem(item("B"))
  s.addItem(item("C"))
  return useCartStore.getState().items
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  useComprasStore.setState({ compras: [], persistente: true })
  useCartStore.setState({ items: [], isOpen: false, view: "items", compraAtiva: null })
  useWizardStore.getState().reset()
})

describe("trocar a peça alterada (substituirItem)", () => {
  it("troca só a linha alterada, no mesmo lugar, com um id novo; as outras ficam iguais", () => {
    const [a, b, c] = tresPecas()
    expect(useCartStore.getState().substituirItem(b!.id, item("B alterada", 14))).toBe(true)
    const depois = gravado()
    expect(depois.map((i) => i.displayName)).toEqual(["A", "B alterada", "C"])
    expect(depois[0]!.id).toBe(a!.id)
    expect(depois[2]!.id).toBe(c!.id)
    // A versão nova é outra peça na compra (item 38): id novo, e o antigo some.
    expect(depois[1]!.id).not.toBe(b!.id)
    expect(depois.some((i) => i.id === b!.id)).toBe(false)
    expect(depois[1]!.totalPrice).toBe(14)
  })

  it("linha que não está mais na sacola: devolve false e não muda nada (nem acrescenta)", () => {
    const [, b] = tresPecas()
    outraAbaGravaSacola((itens) => itens.filter((i) => i.id !== b!.id))
    expect(useCartStore.getState().substituirItem(b!.id, item("B alterada"))).toBe(false)
    expect(nomes()).toEqual(["A", "C"])
  })

  it("parte do que está gravado: a peça posta em outra aba durante a alteração fica", () => {
    const [a] = tresPecas()
    outraAbaGravaSacola((itens) => [...itens, { ...itens[0]!, id: "da-outra-aba", displayName: "D" }])
    expect(useCartStore.getState().substituirItem(a!.id, item("A alterada"))).toBe(true)
    expect(nomes()).toEqual(["A alterada", "B", "C", "D"])
  })

  it("não mexe na entrega da compra", () => {
    tresPecas()
    useCartStore.getState().setDelivery({ type: "pickup" })
    const [a] = useCartStore.getState().items
    useCartStore.getState().substituirItem(a!.id, item("A alterada"))
    expect(useCartStore.getState().delivery.type).toBe("pickup")
  })
})

describe("desfazer a remoção (restaurarItem)", () => {
  it("devolve a peça ao mesmo lugar, com o mesmo id", () => {
    const [, b] = tresPecas()
    useCartStore.getState().removeItem(b!.id)
    useCartStore.getState().restaurarItem(b!, 1)
    expect(nomes()).toEqual(["A", "B", "C"])
    expect(gravado()[1]!.id).toBe(b!.id)
  })

  it("não duplica uma peça que já voltou, e um lugar fora da lista vai para o fim", () => {
    const [a, b] = tresPecas()
    useCartStore.getState().restaurarItem(b!, 1)
    expect(nomes()).toEqual(["A", "B", "C"])
    useCartStore.getState().removeItem(a!.id)
    useCartStore.getState().restaurarItem(a!, 99)
    expect(nomes()).toEqual(["B", "C", "A"])
  })
})

describe("situação da alteração", () => {
  const base = { linhasDaSacola: ["l1", "l2"], linhasEmCompraAberta: [] as string[], sacolaCarregada: true }

  it("sem alteração (também nos estados gravados antes, sem o campo): peça nova", () => {
    expect(situacaoDaEdicao({ ...base, edicao: null })).toBe("nenhuma")
    expect(situacaoDaEdicao({ ...base, edicao: undefined })).toBe("nenhuma")
  })

  it("linha na sacola: ativa; fora dela: ausente; antes de a sacola carregar, ainda ativa", () => {
    expect(situacaoDaEdicao({ ...base, edicao: { linha: "l2" } })).toBe("ativa")
    expect(situacaoDaEdicao({ ...base, edicao: { linha: "l9" } })).toBe("linha_ausente")
    expect(situacaoDaEdicao({ ...base, edicao: { linha: "l9" }, sacolaCarregada: false })).toBe("ativa")
  })

  it("linha numa compra enviada e ainda sem resposta: espera (vale mais que a ausência)", () => {
    expect(situacaoDaEdicao({ ...base, edicao: { linha: "l1" }, linhasEmCompraAberta: ["l1"] })).toBe("em_compra")
    expect(situacaoDaEdicao({ ...base, edicao: { linha: "l9" }, linhasEmCompraAberta: ["l9"] })).toBe("em_compra")
    expect(AVISO_EM_COMPRA).toMatch(/aguarde/i)
  })

  it("a peça que vai para a sacola não leva a alteração, a marca de carregamento nem as ações", () => {
    useWizardStore.setState({ productId: "p1", edicao: { linha: "l1" } })
    const p = pecaDaMontagem(useWizardStore.getState())
    expect(p.productId).toBe("p1")
    expect("edicao" in p).toBe(false)
    expect("hasHydrated" in p).toBe(false)
    expect(Object.values(p).some((v) => typeof v === "function")).toBe(false)
  })
})

describe("fim do estado de alteração na montagem", () => {
  const emAlteracao = () =>
    useWizardStore.setState({ step: 3, categorySlug: "canetas", productId: "p1", respostas: { c: { texto: "x" } }, edicao: { linha: "l1" } })

  it("começar outra peça por um link (produto, categoria ou início) encerra a alteração", () => {
    for (const comecar of [
      () => useWizardStore.getState().startProduct("canetas", "p2"),
      () => useWizardStore.getState().startCategory("canetas"),
      () => useWizardStore.getState().startGeneric(),
      () => useWizardStore.getState().reset(),
    ]) {
      emAlteracao()
      comecar()
      expect(useWizardStore.getState().edicao ?? null).toBeNull()
    }
  })

  it("a peça em alteração não vira rascunho do produto (nem volta como alteração)", () => {
    emAlteracao()
    useWizardStore.getState().startProduct("canetas", "p2")
    expect(useWizardStore.getState().productDrafts.p1).toBeUndefined()
    useWizardStore.getState().startProduct("canetas", "p1")
    expect(useWizardStore.getState().edicao ?? null).toBeNull()
  })

  it("um rascunho comum continua guardado e volta sem alteração", () => {
    useWizardStore.setState({ step: 2, categorySlug: "canetas", productId: "p1", respostas: { c: { texto: "x" } }, edicao: null })
    useWizardStore.getState().startProduct("canetas", "p2")
    expect(useWizardStore.getState().productDrafts.p1).toBeDefined()
    expect("edicao" in useWizardStore.getState().productDrafts.p1!).toBe(false)
    useWizardStore.getState().startProduct("canetas", "p1")
    expect(useWizardStore.getState().respostas).toEqual({ c: { texto: "x" } })
    expect(useWizardStore.getState().edicao ?? null).toBeNull()
  })
})

describe("compras do aparelho na hora de decidir (concorrência entre abas)", () => {
  const compra = (linha: string, estado: Compra["estado"]): Compra => ({
    id: `c:${linha}`, linhas: [linha], estado, criadaEm: Date.now(), ultimoEnvioEm: Date.now(), incertoDesde: null, envio: null,
    resumo: { itens: [{ linha, nome: "Peça" }], entrega: "Retirada" }, pedido: null, consultadoEm: null, aviso: null,
  })

  it("vê a compra que outra aba acabou de gravar, antes do evento storage, e atualiza esta aba", () => {
    localStorage.setItem(CHAVE_COMPRAS, JSON.stringify({ versao: 1, compras: [compra("l1", "enviando")] }))
    expect(useComprasStore.getState().compras).toHaveLength(0)
    expect(comprasDoAparelho().map((c) => c.linhas)).toEqual([["l1"]])
    expect(useComprasStore.getState().compras).toHaveLength(1)
  })

  it("segue a regra de juntar: um pedido criado que só esta aba conhece nunca se perde; o resto sumido do disco foi resolvido", () => {
    useComprasStore.setState({ compras: [compra("l2", "criado"), compra("l3", "enviando")] })
    expect(comprasDoAparelho().map((c) => c.linhas)).toEqual([["l2"]])
  })
})

