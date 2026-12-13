// @vitest-environment jsdom
//
// Sacola e compras no navegador (item 38), com "outra aba" simulada gravando
// direto no mesmo localStorage, como faz uma segunda aba do mesmo site.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useCartStore, sincronizarAbas } from "@/stores/cart-store"
import {
  CHAVE_COMPRAS,
  LIMITE_COMPRAS,
  PRAZO_INCERTO_MS,
  RETENCAO_MS,
  carregarCompras,
  marcarCriado,
  idDaCompra,
  juntar,
  marcarIncerto,
  podar,
  sincronizarCompras,
  registrarEnvio,
  resolverRecusa,
  semPedido,
  useComprasStore,
  type Compra,
  type EnvioCompra,
} from "@/stores/compras-store"
import { peca, retirada } from "../fixtures/catalogo"

const CHAVE_SACOLA = "essencia-arte-cart"
const item = (nome: string) => ({
  wizardState: peca(),
  displayName: nome,
  categoryName: "Canetas",
  totalPrice: 12,
  productionDays: { min: 3, max: 5 },
})
const gravadoSacola = () => JSON.parse(localStorage.getItem(CHAVE_SACOLA)!).state.items.map((i: { displayName: string }) => i.displayName)
/** Outra aba grava a sacola inteira (sem que esta aba saiba). */
function outraAbaGravaSacola(f: (itens: unknown[]) => unknown[]) {
  const v = JSON.parse(localStorage.getItem(CHAVE_SACOLA)!)
  v.state.items = f(v.state.items)
  localStorage.setItem(CHAVE_SACOLA, JSON.stringify(v))
}

const envio = (linhas: string[]): EnvioCompra => ({
  itens: linhas.map((linha) => ({ linha, peca: peca() })),
  entrega: retirada,
  cliente: { name: "Cliente Teste", phone: "11987654321", email: "", notes: "" },
  exibido: { subtotal: 1200, frete: 0, total: 1200, entrada: 600 },
})
const resumo = (linhas: string[]) => ({ itens: linhas.map((linha) => ({ linha, nome: "Caneta" })), entrega: "Retirada" })
const pedido = (codigo: string, linhas: string[], status: "pending_payment" | "payment_confirmed" = "pending_payment") => ({
  codigo,
  status,
  valores: { subtotal: 1200, frete: 0, total: 1200, entrada: 600, saldo: 600 },
  linhas: linhas.map((linha) => ({ linha, precoCentavos: 1200 })),
  pecas: linhas.length,
  pagarAte: null,
})
const gravadas = (): Compra[] => JSON.parse(localStorage.getItem(CHAVE_COMPRAS) ?? '{"compras":[]}').compras

beforeEach(() => {
  localStorage.clear()
  useCartStore.setState({ items: [], isOpen: false, view: "items", compraAtiva: null })
  useComprasStore.setState({ compras: [], persistente: true })
  vi.restoreAllMocks()
})

describe("sacola em várias abas", () => {
  it("uma aba desatualizada não apaga a peça que outra aba acabou de pôr", () => {
    useCartStore.getState().addItem(item("A"))
    outraAbaGravaSacola((itens) => [...itens, { ...(itens[0] as object), id: "id-da-outra-aba", displayName: "B" }])
    // Esta aba ainda não sabe de B. Remover A não pode levar B junto:
    useCartStore.getState().removeItem(useCartStore.getState().items[0]!.id)
    expect(gravadoSacola()).toEqual(["B"])
  })

  it("abrir e fechar a gaveta numa aba desatualizada não regrava a sacola", () => {
    useCartStore.getState().addItem(item("A"))
    outraAbaGravaSacola((itens) => [...itens, { ...(itens[0] as object), id: "id-da-outra-aba", displayName: "B" }])
    useCartStore.getState().openCart()
    useCartStore.getState().closeCart()
    useCartStore.getState().setView("checkout")
    expect(gravadoSacola()).toEqual(["A", "B"])
  })

  it("pôr uma peça parte do que está gravado (a peça removida na outra aba não volta)", () => {
    useCartStore.getState().addItem(item("A"))
    outraAbaGravaSacola(() => [])
    useCartStore.getState().addItem(item("C"))
    expect(gravadoSacola()).toEqual(["C"])
  })

  it("depois da compra, saem só as linhas compradas; a peça posta em outra aba fica", () => {
    useCartStore.getState().addItem(item("A"))
    useCartStore.getState().addItem(item("B"))
    const [a] = useCartStore.getState().items
    outraAbaGravaSacola((itens) => [...itens, { ...(itens[0] as object), id: "id-da-outra-aba", displayName: "C" }])
    useCartStore.getState().removerLinhas([a!.id])
    expect(gravadoSacola()).toEqual(["B", "C"])
  })

  it("o evento storage atualiza a sacola desta aba", async () => {
    const parar = sincronizarAbas()
    useCartStore.getState().addItem(item("A"))
    outraAbaGravaSacola((itens) => [...itens, { ...(itens[0] as object), id: "id-da-outra-aba", displayName: "B" }])
    window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_SACOLA }))
    await Promise.resolve()
    expect(useCartStore.getState().items.map((i) => i.displayName)).toEqual(["A", "B"])
    parar()
  })
})

describe("compras guardadas no aparelho", () => {
  it("é gravada antes do envio, com o envio exato; repetir as mesmas linhas reaproveita o registro", () => {
    const { compra: a, gravou } = registrarEnvio(envio(["l1", "l2"]), resumo(["l1", "l2"]))
    expect(gravou).toBe(true)
    expect(gravadas()).toHaveLength(1)
    marcarIncerto(a)
    const { compra: b } = registrarEnvio(envio(["l2", "l1"]), resumo(["l2", "l1"]))
    expect(b.id).toBe(a.id)
    expect(gravadas()).toMatchObject([{ id: a.id, estado: "enviando", incertoDesde: expect.any(Number) }])
  })

  it("criada: os dados pessoais saem; guarda só linhas, código, status, valores e nomes das peças", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarCriado(compra, pedido("PED-AAAAAAA2", ["l1"]))
    const [g] = gravadas()
    expect(g).toMatchObject({ estado: "criado", envio: null, linhas: ["l1"], pedido: { codigo: "PED-AAAAAAA2" } })
    const texto = localStorage.getItem(CHAVE_COMPRAS)!
    for (const dado of ["Cliente Teste", "11987654321", "copiaECola", "000201"]) expect(texto).not.toContain(dado)
  })

  it("recusa definitiva: a compra sai; mas se já estava incerta, fica incerta (o 1º envio pode ter criado)", () => {
    const { compra: a } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    resolverRecusa(a, "esgotou")
    expect(gravadas()).toHaveLength(0)

    const { compra: b } = registrarEnvio(envio(["l2"]), resumo(["l2"]))
    marcarIncerto(b)
    const { compra: b2 } = registrarEnvio(envio(["l2"]), resumo(["l2"])) // "Tentar de novo"
    resolverRecusa(b2, "os valores mudaram")
    expect(gravadas()).toMatchObject([{ id: b.id, estado: "incerto", aviso: "os valores mudaram" }])
  })

  it("duas abas com a mesma sacola usam o mesmo registro (o id vem das linhas)", () => {
    const { compra: a } = registrarEnvio(envio(["l2", "l1"]), resumo(["l2", "l1"]))
    expect(a.id).toBe(idDaCompra(["l1", "l2"]))
  })

  it("leitura atrasada entre abas: a aba que regravou 'enviando' por cima do 'criado' é corrigida pela outra", () => {
    const parar = sincronizarCompras()
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarCriado(compra, pedido("PED-AAAAAAA2", ["l1"])) // esta aba: criado
    // A outra aba, com a leitura atrasada, grava o registro ainda "enviando":
    localStorage.setItem(CHAVE_COMPRAS, JSON.stringify({ versao: 1, compras: [{ ...compra, estado: "enviando", ultimoEnvioEm: compra.ultimoEnvioEm + 1 }] }))
    window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_COMPRAS }))
    expect(useComprasStore.getState().compras[0]).toMatchObject({ estado: "criado", pedido: { codigo: "PED-AAAAAAA2" } })
    expect(gravadas()[0]).toMatchObject({ estado: "criado" }) // e regravou
    parar()
  })

  it("compra já criada com as mesmas linhas (sacola desatualizada): o registro não volta a 'enviando'", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarCriado(compra, pedido("PED-AAAAAAA2", ["l1"]))
    const { compra: de_novo } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    expect(de_novo).toMatchObject({ id: compra.id, estado: "criado" })
    expect(gravadas()[0]).toMatchObject({ estado: "criado", envio: null })
  })

  it("juntar: nunca anda para trás; registro resolvido por outra aba sai; pedido conhecido fica", () => {
    const r = (id: string, estado: Compra["estado"], t = 1): Compra =>
      ({ id, linhas: [id], estado, criadaEm: 1, ultimoEnvioEm: t, incertoDesde: null, envio: null, resumo: { itens: [], entrega: "" },
         pedido: estado === "criado" ? pedido(`PED-${id}`, [id]) : null, consultadoEm: null, aviso: null })
    const j = juntar([r("a", "enviando", 9), r("b", "incerto")], [r("a", "criado"), r("b", "enviando"), r("c", "enviando"), r("d", "criado")])
    expect(j.map((c) => `${c.id}:${c.estado}`).sort()).toEqual(["a:criado", "b:incerto", "d:criado"])
  })

  it("compra gravada por outra aba não é perdida quando esta registra a sua", () => {
    registrarEnvio(envio(["l1"]), resumo(["l1"]))
    const daOutra = { ...gravadas()[0]!, id: "da-outra", linhas: ["l9"] }
    localStorage.setItem(CHAVE_COMPRAS, JSON.stringify({ versao: 1, compras: [daOutra, ...gravadas()] }))
    registrarEnvio(envio(["l2"]), resumo(["l2"]))
    expect(gravadas().map((c) => c.linhas[0]).sort()).toEqual(["l1", "l2", "l9"])
  })

  it("armazenamento bloqueado: a compra segue na memória e a tela é avisada", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })
    const { gravou } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    expect(gravou).toBe(false)
    expect(useComprasStore.getState()).toMatchObject({ persistente: false, compras: [{ linhas: ["l1"] }] })
    carregarCompras()
    expect(useComprasStore.getState().persistente).toBe(false)
  })
})

describe("retenção (5 compras, 30 dias)", () => {
  const agora = 1_800_000_000_000
  const base = (id: string, over: Partial<Compra>): Compra => ({
    id,
    linhas: [id],
    estado: "criado",
    criadaEm: agora,
    ultimoEnvioEm: agora,
    incertoDesde: null,
    envio: null,
    resumo: { itens: [], entrega: "" },
    pedido: pedido(`PED-${id}`, [id], "payment_confirmed"),
    consultadoEm: agora,
    aviso: null,
    ...over,
  })

  it("acima de 5, saem primeiro as resolvidas mais antigas; sem resposta e aguardando pagamento ficam", () => {
    const lista = [
      base("a", { estado: "incerto", pedido: null, criadaEm: agora - 10 }),
      base("b", { pedido: pedido("PED-B", ["b"]), criadaEm: agora - 9 }),
      base("c", { criadaEm: agora - 8 }),
      base("d", { criadaEm: agora - 7 }),
      base("e", { criadaEm: agora - 6 }),
      base("f", { criadaEm: agora - 5 }),
      base("g", { criadaEm: agora - 4 }),
    ]
    expect(podar(lista, agora).map((c) => c.id)).toEqual(["a", "b", "e", "f", "g"])
    expect(podar(lista, agora)).toHaveLength(LIMITE_COMPRAS)
  })

  it("resolvidas há mais de 30 dias saem; sem resposta e aguardando pagamento nunca saem pela idade (2.2)", () => {
    const velha = agora - RETENCAO_MS - 1
    const lista = [
      base("x", { criadaEm: velha }),
      base("y", { estado: "incerto", pedido: null, criadaEm: velha }),
      base("z", { criadaEm: velha, pedido: pedido("PED-Z", ["z"]) }),
    ]
    expect(podar(lista, agora).map((c) => c.id)).toEqual(["y", "z"])
  })

  it("o prazo que prova 'não registrado' é maior que qualquer execução do servidor", () => {
    expect(PRAZO_INCERTO_MS).toBeGreaterThanOrEqual(15 * 60 * 1000)
  })
})

describe("respostas atrasadas, prazo e armazenamento (revisão final do item 38)", () => {
  const regravar = (compras: Compra[]) => localStorage.setItem(CHAVE_COMPRAS, JSON.stringify({ versao: 1, compras }))

  it("2.1 recusa atrasada não apaga o pedido que outra aba já registrou", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    regravar([{ ...compra, estado: "criado", envio: null, pedido: pedido("PED-AAAAAAA2", ["l1"]) }]) // a outra aba
    resolverRecusa(compra, "os valores mudaram")
    expect(gravadas()).toMatchObject([{ estado: "criado", pedido: { codigo: "PED-AAAAAAA2" }, aviso: null }])
    expect(useComprasStore.getState().compras).toMatchObject([{ estado: "criado" }])
  })

  it("2.1 recusa atrasada não faz regredir o pedido que esta aba já conhece (mesmo com incertoDesde)", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarIncerto(compra)
    const { compra: denovo } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarCriado(denovo, pedido("PED-AAAAAAA2", ["l1"]))
    resolverRecusa(denovo, "esgotou")
    expect(gravadas()).toMatchObject([{ estado: "criado", pedido: { codigo: "PED-AAAAAAA2" } }])
  })

  it("2.1 recusa de um envio velho não apaga o envio mais novo (outra aba)", () => {
    const { compra: velho } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    regravar([{ ...velho, ultimoEnvioEm: velho.ultimoEnvioEm + 5 }])
    resolverRecusa(velho, "esgotou")
    expect(gravadas()).toMatchObject([{ estado: "enviando", ultimoEnvioEm: velho.ultimoEnvioEm + 5 }])
  })

  it("2.1 envio por cima de um 'enviando' de resultado desconhecido: a compra fica incerta e a recusa não a apaga", () => {
    const { compra: a } = registrarEnvio(envio(["l1"]), resumo(["l1"])) // outra aba, ainda sem resposta
    vi.spyOn(Date, "now").mockReturnValue(a.ultimoEnvioEm + 1000)
    const { compra: b } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    expect(b.incertoDesde).toBe(a.ultimoEnvioEm)
    resolverRecusa(b, "esgotou")
    expect(gravadas()).toMatchObject([{ estado: "incerto", aviso: "esgotou" }])
  })

  it("2.3 'não encontrado' dentro do prazo não descarta: 'enviando' vira incerto", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    expect(semPedido(compra, compra.ultimoEnvioEm + PRAZO_INCERTO_MS)).toBe("incerta")
    expect(gravadas()).toMatchObject([{ estado: "incerto" }])
  })

  it("2.3 o prazo conta do início da consulta: resposta que chega depois do prazo não descarta", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    vi.spyOn(Date, "now").mockReturnValue(compra.ultimoEnvioEm + PRAZO_INCERTO_MS + 60_000) // a resposta demorou
    expect(semPedido(compra, compra.ultimoEnvioEm + 1000)).toBe("incerta")
    expect(gravadas()).toHaveLength(1)
  })

  it("2.3 'não encontrado' passado o prazo: a compra sai e a tela é avisada", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    expect(semPedido(compra, compra.ultimoEnvioEm + PRAZO_INCERTO_MS + 1)).toBe("descartada")
    expect(gravadas()).toHaveLength(0)
  })

  it("2.3 'não encontrado' velho não apaga o pedido registrado por outra aba enquanto a consulta andava", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    regravar([{ ...compra, estado: "criado", envio: null, pedido: pedido("PED-AAAAAAA2", ["l1"]) }])
    expect(semPedido(compra, compra.ultimoEnvioEm + PRAZO_INCERTO_MS + 1)).toBe("nada")
    expect(gravadas()).toMatchObject([{ estado: "criado" }])
  })

  it("2.3 'não encontrado' não descarta se houve envio novo depois", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    regravar([{ ...compra, ultimoEnvioEm: compra.ultimoEnvioEm + PRAZO_INCERTO_MS }])
    expect(semPedido(compra, compra.ultimoEnvioEm + PRAZO_INCERTO_MS + 1)).toBe("nada")
    expect(gravadas()).toHaveLength(1)
  })

  it("2.2 pedido conhecido que deixou de existir sai (não fica 'aguardando pagamento' para sempre)", () => {
    const { compra } = registrarEnvio(envio(["l1"]), resumo(["l1"]))
    marcarCriado(compra, pedido("PED-AAAAAAA2", ["l1"]))
    const criada = useComprasStore.getState().compras[0]!
    expect(semPedido(criada, Date.now())).toBe("pedido_removido")
    expect(gravadas()).toHaveLength(0)
  })

  it("2.5 linhas em dois pedidos: cada pedido ganha o seu registro, com as suas peças", () => {
    const { compra } = registrarEnvio(envio(["l1", "l2"]), resumo(["l1", "l2"]))
    marcarCriado(compra, pedido("PED-AAAAAAA2", ["l1"]), "aviso", [pedido("PED-BBBBBBB3", ["l2"])])
    const porCodigo = Object.fromEntries(gravadas().map((c) => [c.pedido!.codigo, c]))
    expect(porCodigo["PED-AAAAAAA2"]).toMatchObject({ id: compra.id, linhas: ["l1"], resumo: { itens: [{ linha: "l1" }] }, envio: null })
    expect(porCodigo["PED-BBBBBBB3"]).toMatchObject({ id: idDaCompra(["l2"]), linhas: ["l2"], resumo: { itens: [{ linha: "l2" }] }, envio: null })
    expect(localStorage.getItem(CHAVE_COMPRAS)).not.toContain("Cliente Teste")
  })

  it("2.4 navegador em que só LER window.localStorage já lança: nada quebra, a compra segue e a tela avisa", () => {
    const proprio = Object.getOwnPropertyDescriptor(window, "localStorage")
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError")
      },
    })
    try {
      expect(() => carregarCompras()).not.toThrow()
      expect(useComprasStore.getState().persistente).toBe(false)
      expect(() => sincronizarCompras()()).not.toThrow()
      expect(() => sincronizarAbas()()).not.toThrow()
      useCartStore.getState().addItem(item("Caneta"))
      const linha = useCartStore.getState().items[0]!.id
      const { compra, gravou } = registrarEnvio(envio([linha]), resumo([linha]))
      expect(gravou).toBe(false)
      marcarCriado(compra, pedido("PED-AAAAAAA2", [linha]))
      useCartStore.getState().removerLinhas([linha])
      expect(useComprasStore.getState()).toMatchObject({ persistente: false, compras: [{ estado: "criado" }] })
      expect(useCartStore.getState().items).toHaveLength(0)
    } finally {
      if (proprio) Object.defineProperty(window, "localStorage", proprio)
      else delete (window as { localStorage?: Storage }).localStorage
    }
    expect(() => window.localStorage.getItem("x")).not.toThrow()
  })
})
