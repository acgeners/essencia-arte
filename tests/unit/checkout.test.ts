// Server actions do checkout (item 38) com um banco SIMULADO: confere o que o
// servidor valida, o que mandaria gravar e como trata cada resposta do banco.
// Nenhum banco é chamado (as regras do banco estão em supabase/tests/checkout.sql).
import { createHash } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ID, catalogo, entregaCorreios, peca, retirada } from "../fixtures/catalogo"
import { tlv, valido } from "../fixtures/pix"
import type { EntradaCompra, ResultadoCompra } from "@/lib/checkout/tipos"
import { calculatePrice } from "@/lib/pricing/calculate"

type Pedido = {
  id: string
  code: string
  status: string
  created_at?: string
  subtotal: number
  shipping_cost: number
  total: number
  deposit: number
  balance: number
  conteudo_hash: string | null
  pix_copia_e_cola: string | null
  pix_txid: string | null
  order_items: { linha_hash: string | null; price: number }[]
}

const banco = vi.hoisted(() => ({
  rpc: vi.fn(),
  usuario: null as { id: string } | null,
  pedidos: new Map<string, Pedido>(),
  linhas: new Map<string, string>(),
  falharBusca: false,
  falharLeitura: false,
  catalogo: null as unknown,
  /** Catálogo relido depois de um EA010 (bloco F); null = o mesmo. */
  catalogoRelido: null as unknown,
  /** Quantas criações seguidas o banco recusa com EA010 (catálogo mudou). */
  ea010: 0,
  /** Cabeçalhos da requisição (item 39b: origem da conexão). */
  cabecalhos: new Headers(),
  /** Recusas por limite registradas pelo servidor (contador sem dados pessoais). */
  recusas: [] as string[],
}))

vi.mock("next/headers", () => ({ headers: async () => banco.cabecalhos }))

vi.mock("@/server/queries/catalog", () => ({
  getFullCatalog: vi.fn(async () => banco.catalogo),
  lerCatalogo: vi.fn(async () => banco.catalogoRelido ?? banco.catalogo),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: banco.usuario } }) } })),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: banco.rpc,
    from: (tabela: string) =>
      tabela === "order_items"
        ? {
            // pedidosComAsLinhas, 1ª consulta: os pedidos que têm alguma das linhas
            select: () => ({
              in: async (_c: string, hashes: string[]) =>
                banco.falharBusca
                  ? { data: null, error: { code: "PGRST000", message: "fora do ar" } }
                  : { data: hashes.filter((h) => banco.linhas.has(h)).map((h) => ({ order_id: banco.linhas.get(h) })), error: null },
            }),
          }
        : {
            select: () => ({
              // pedidosComAsLinhas, 2ª consulta: os pedidos, do mais antigo ao mais novo
              in: (_c: string, ids: string[]) => ({
                order: async () =>
                  banco.falharLeitura
                    ? { data: null, error: { code: "PGRST000" } }
                    : { data: [...banco.pedidos.values()].filter((p) => ids.includes(p.id)), error: null },
              }),
              // lerPedido (depois de gravar)
              eq: (_c: string, id: string) => ({
                single: async () =>
                  banco.falharLeitura
                    ? { data: null, error: { code: "PGRST000" } }
                    : banco.pedidos.has(id)
                    ? { data: banco.pedidos.get(id), error: null }
                    : { data: null, error: { code: "PGRST116" } },
              }),
            }),
          },
  }),
}))

const { finalizarCompra, consultarCompra, simularCompra } = await import("@/app/(public)/pedido/confirmacao/actions")

const hashDaLinha = (l: string) => createHash("sha256").update(`linha:${l}`).digest("hex")
const L1 = "11111111-1111-4111-8111-111111111111"
const L2 = "22222222-2222-4222-8222-222222222222"
const cliente = { name: "Cliente Teste", phone: "(11) 98765-4321", email: "cliente@teste.invalid", notes: "" }

/** O que a função do banco faz, em miniatura: grava, ou devolve o pedido que já tem as linhas. */
function bancoFalso() {
  let n = 0
  banco.rpc.mockImplementation(async (f: string, p: Record<string, unknown>) => {
    if (f === "registrar_recusa_limite") {
      banco.recusas.push(p.p_tipo as string)
      return { data: null, error: null }
    }
    // Livro financeiro (item 39c-2a): só leitura; como o banco, uma linha por
    // código consultado, sem nenhum pagamento registrado.
    if (f === "entrada_recebida") {
      return { data: (p.p_codigos as string[]).map((codigo) => ({ codigo, recebido: 0, falta_entrada: 1 })), error: null }
    }
    if (banco.ea010 > 0) {
      banco.ea010--
      return { data: null, error: { code: "EA010", message: "O catálogo mudou desde a validação da compra", hint: "catalogo_mudou" } }
    }
    const itens = p.p_items as { linha_hash: string; price: number }[]
    const existente = itens.map((i) => banco.linhas.get(i.linha_hash)).find(Boolean)
    if (existente) {
      const e = banco.pedidos.get(existente)!
      const mesma = e.conteudo_hash === p.p_conteudo_hash && e.order_items.length === itens.length &&
        itens.every((i) => e.order_items.some((x) => x.linha_hash === i.linha_hash))
      return mesma ? { data: existente, error: null } : { data: null, error: { code: "EA001", message: "já", details: existente } }
    }
    const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
    banco.pedidos.set(id, {
      id,
      code: p.p_code as string,
      status: "pending_payment",
      created_at: "2026-12-13T14:17:37.994Z",
      subtotal: p.p_subtotal as number,
      shipping_cost: p.p_shipping_cost as number,
      total: p.p_total as number,
      deposit: p.p_deposit as number,
      balance: p.p_balance as number,
      conteudo_hash: p.p_conteudo_hash as string,
      pix_copia_e_cola: p.p_pix_copia_e_cola as string,
      pix_txid: p.p_pix_txid as string,
      order_items: itens.map((i) => ({ linha_hash: i.linha_hash, price: i.price })),
    })
    for (const i of itens) banco.linhas.set(i.linha_hash, id)
    return { data: id, error: null }
  })
}

/**
 * Uma compra como a gaveta envia: valores exibidos = os da sacola (que aqui batem
 * com o catálogo), com o preço de cada peça como a tela mostra (§17.6).
 */
function compra(over: Partial<EntradaCompra> = {}, exibido = { subtotal: 1200, frete: 0, total: 1200, entrada: 600 }): EntradaCompra {
  const itens = over.itens ?? [{ linha: L1, peca: peca() }]
  const porPeca = itens.map(({ linha, peca: p }) => ({ linha, precoCentavos: Math.round(calculatePrice(p, catalogo).subtotal * 100) }))
  return { itens, entrega: retirada, cliente, ...over, exibido: { itens: porPeca, ...exibido } }
}

let erros: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  banco.rpc.mockReset()
  banco.usuario = null
  banco.pedidos.clear()
  banco.linhas.clear()
  banco.falharBusca = false
  banco.falharLeitura = false
  banco.catalogo = catalogo
  banco.catalogoRelido = null
  banco.ea010 = 0
  banco.cabecalhos = new Headers({ "x-forwarded-for": "203.0.113.7" })
  banco.recusas = []
  bancoFalso()
  vi.stubEnv("VERCEL", "1")
  vi.stubEnv("ORIGEM_HMAC_SEGREDO", "segredo-de-teste-com-mais-de-32-caracteres")
  vi.stubEnv("ORIGEM_CABECALHO", "")
  vi.stubEnv("PIX_KEY", "+5519999999999")
  vi.stubEnv("PIX_KEY_TYPE", "")
  vi.stubEnv("PIX_MERCHANT_NAME", "Essencia e Arte")
  vi.stubEnv("PIX_MERCHANT_CITY", "PAULINIA")
  erros = vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  // Nenhum log com a linha da sacola, o PIX ou dados pessoais.
  const logado = JSON.stringify(erros.mock.calls)
  for (const proibido of [L1, L2, "Cliente Teste", "98765", "000201", "br.gov.bcb.pix", "203.0.113"]) expect(logado).not.toContain(proibido)
  expect(logado).not.toMatch(/[0-9a-f]{64}/) // nem HMAC de origem, nem resumos
  erros.mockRestore()
})

type ItemEnviado = { linha_hash: string; personalization_name: string | null; price: number }
type Chamada = Record<string, unknown> & {
  p_code: string
  p_pix_txid: string
  p_pix_copia_e_cola: string
  p_conteudo_hash: string
  p_items: ItemEnviado[]
}
const chamadas = () => banco.rpc.mock.calls.filter((c) => c[0] === "create_order_from_cart").map((c) => c[1] as Chamada)
/** Quantas vezes a função que GRAVA o pedido foi chamada (as leituras do livro financeiro não contam). */
const gravacoes = () => banco.rpc.mock.calls.filter((c) => c[0] === "create_order_from_cart").length

describe("finalizarCompra: criação", () => {
  it("sacola com 2 peças e PAC: valores do catálogo, um frete, PIX da entrada com o txid do código", async () => {
    const r = await finalizarCompra({
      itens: [
        { linha: L1, peca: peca({ nome: "Ana", extras: [ID.pompom] }) },
        { linha: L2, peca: peca({ productId: ID.chaveiro }) },
      ],
      entrega: entregaCorreios(),
      cliente,
      exibido: { subtotal: 3250, frete: 1290, total: 4540, entrada: 2270, itens: [{ linha: L1, precoCentavos: 1700 }, { linha: L2, precoCentavos: 1550 }] },
    })
    expect(r.estado).toBe("criado")
    if (r.estado !== "criado") return
    expect(r.repeticao).toBe(false)
    expect(r.pedido.valores).toEqual({ subtotal: 3250, frete: 1290, total: 4540, entrada: 2270, saldo: 2270 })
    expect(r.pedido.linhas).toEqual([{ linha: L1, precoCentavos: 1700 }, { linha: L2, precoCentavos: 1550 }])

    const [p] = chamadas()
    expect(p).toMatchObject({ p_subtotal: 32.5, p_shipping_cost: 12.9, p_total: 45.4, p_deposit: 22.7, p_balance: 22.7, p_shipping_id: ID.pac })
    expect(p!.p_code).toMatch(/^PED-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/)
    expect(p!.p_pix_txid).toBe(p!.p_code.replace("-", ""))
    expect(valido(p!.p_pix_copia_e_cola)).toBe(true)
    expect(tlv(p!.p_pix_copia_e_cola)["54"]).toBe("22.70")
    expect(tlv(tlv(p!.p_pix_copia_e_cola)["62"]!)["05"]).toBe(p!.p_pix_txid)
    expect(p!.p_items.map((i) => i.linha_hash)).toEqual([hashDaLinha(L1), hashDaLinha(L2)])
    expect(p!.p_conteudo_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(p)).not.toContain(L1) // o id da linha não vai ao banco, só o resumo
    expect(r.pedido.pix).toEqual({ copiaECola: p!.p_pix_copia_e_cola, txid: p!.p_pix_txid })
  })

  it("preço ou frete adulterados no navegador não chegam ao banco (e a tela é avisada)", async () => {
    const adulterada = { ...peca(), price: 0.01 } as ReturnType<typeof peca>
    const r = await finalizarCompra(compra({ itens: [{ linha: L1, peca: adulterada }] }, { subtotal: 1, frete: 0, total: 1, entrada: 1 }))
    expect(r.estado).toBe("valores_mudaram")
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("comprador logado: pedido ligado à conta (SEC-8)", async () => {
    banco.usuario = { id: "00000000-0000-4000-8000-0000000000cc" }
    await finalizarCompra(compra())
    expect(chamadas()[0]).toMatchObject({ p_customer_id: "00000000-0000-4000-8000-0000000000cc" })
  })
})

describe("finalizarCompra: idempotência (COE-19)", () => {
  it("repetir a mesma compra devolve o mesmo pedido, sem chamar o banco para gravar", async () => {
    const a = await finalizarCompra(compra())
    const b = await finalizarCompra(compra())
    expect(a.estado === "criado" && b.estado === "criado" && a.pedido.codigo === b.pedido.codigo).toBe(true)
    expect(b.estado === "criado" && b.repeticao).toBe(true)
    expect(gravacoes()).toBe(1)
  })

  it("a busca vem antes de recalcular: a repetição acha o pedido mesmo com o preço já mudado", async () => {
    await finalizarCompra(compra())
    banco.catalogo = { ...catalogo, products: catalogo.products.map((p) => ({ ...p, basePrice: p.basePrice + 5 })) }
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "criado", repeticao: true, pedido: { valores: { total: 1200 } } })
    expect(gravacoes()).toBe(1)
  })

  it("mesmas linhas com outros dados: mostra o pedido existente e avisa que as mudanças não valeram", async () => {
    await finalizarCompra(compra())
    const r = await finalizarCompra(compra({ cliente: { ...cliente, notes: "mudei de ideia" } }))
    expect(r.estado).toBe("ja_comprado")
    expect(r.estado === "ja_comprado" && r.mensagem).toContain("alterações feitas depois não foram aplicadas")
    expect(gravacoes()).toBe(1)
  })

  it("o conteúdo não depende da ordem das peças, dos adicionais nem de espaços nas pontas", async () => {
    const pecaA = peca({ extras: [ID.pompom, ID.folhaOuro] })
    const pecaB = peca({ extras: [ID.folhaOuro, ID.pompom] })
    const exib = { subtotal: 3125, frete: 0, total: 3125, entrada: 1563 }
    await finalizarCompra(compra({ itens: [{ linha: L1, peca: pecaA }, { linha: L2, peca: peca() }] }, exib))
    const r = await finalizarCompra(
      compra({ itens: [{ linha: L2, peca: peca() }, { linha: L1, peca: pecaB }], cliente: { ...cliente, name: "  Cliente Teste " } }, exib)
    )
    expect(r).toMatchObject({ estado: "criado", repeticao: true })
  })

  it("compra nova das mesmas peças (linhas novas) é outro pedido", async () => {
    await finalizarCompra(compra())
    const r = await finalizarCompra(compra({ itens: [{ linha: L2, peca: peca() }] }))
    expect(r).toMatchObject({ estado: "criado", repeticao: false })
    expect(banco.pedidos.size).toBe(2)
  })

  it("uma linha já comprada junto com outra nova: mostra o pedido da linha comprada", async () => {
    await finalizarCompra(compra())
    const r = await finalizarCompra(
      compra({ itens: [{ linha: L1, peca: peca() }, { linha: L2, peca: peca() }] }, { subtotal: 2400, frete: 0, total: 2400, entrada: 1200 })
    )
    expect(r.estado).toBe("ja_comprado")
    expect(r.estado === "ja_comprado" && r.pedido.linhas.map((l) => l.linha)).toEqual([L1])
  })
})

describe("finalizarCompra: o que é recusado antes do banco", () => {
  const casos: Array<[string, Partial<EntradaCompra>, string]> = [
    ["sacola vazia", { itens: [] }, "Sua sacola está vazia."],
    ["linha sem id válido", { itens: [{ linha: "x", peca: peca() }] }, "identificar as peças"],
    ["a mesma linha duas vezes", { itens: [{ linha: L1, peca: peca() }, { linha: L1, peca: peca() }] }, "identificar as peças"],
    ["produto inexistente ou fora da loja (onda 3)", { itens: [{ linha: L1, peca: peca({ productId: "nao-existe" }) }] }, "Este produto não está mais disponível. Remova-o da sacola para continuar."],
    ["adicional de outro produto", { itens: [{ linha: L1, peca: peca({ extras: [ID.extraSoChaveiro] }) }] }, "não está mais disponível"],
    ["cor de outro produto", { itens: [{ linha: L1, peca: peca({ primaryId: ID.corSoChaveiro }) }] }, "não está mais disponível"],
    // Bloco F: as mensagens vêm do motor, pela configuração do produto (e a peça é indicada para revisão).
    ["COE-24: sem cor principal", { itens: [{ linha: L1, peca: peca({ primaryId: null }) }] }, "Escolha Cores."],
    ["COE-25: adicional repetido", { itens: [{ linha: L1, peca: peca({ extras: [ID.pompom, ID.pompom] }) }] }, "a mesma opção foi escolhida duas vezes"],
    ["nome acima do limite", { itens: [{ linha: L1, peca: peca({ nome: "N".repeat(16) }) }] }, "até 15 caracteres"],
    ["mais de 20 peças", { itens: Array.from({ length: 21 }, (_, i) => ({ linha: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, peca: peca() })) }, "até 20 peças"],
    ["sem forma de entrega", { entrega: { ...retirada, shippingOptionId: null } }, "Escolha a forma de entrega."],
    ["Correios sem número", { entrega: entregaCorreios({ numero: "" }) }, "Informe o número"],
    ["sem nome", { cliente: { ...cliente, name: "  " } }, "Informe seu nome."],
    ["telefone curto", { cliente: { ...cliente, phone: "123" } }, "Telefone inválido."],
  ]
  it.each(casos)("%s", async (_nome, over, erro) => {
    const r = await finalizarCompra(compra(over))
    expect(r.estado).toBe("recusado")
    expect(r.estado === "recusado" && r.mensagem).toContain(erro)
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  // Bloco F: o nome vai no instantâneo do contratado (campo de texto "Nome personalizado").
  const textoGravado = () =>
    (chamadas()[0]!.p_items[0] as unknown as { personalizacao: { campos: { tipo: string; texto?: string; preco: number }[] } })
      .personalizacao.campos.find((c) => c.tipo === "texto")

  it("COE-23 (regressão): nome só com espaços não cobra a taxa nem é gravado", async () => {
    const r = await finalizarCompra(compra({ itens: [{ linha: L1, peca: peca({ nome: "   " }) }] }))
    expect(r).toMatchObject({ estado: "criado", pedido: { valores: { total: 1200 } } })
    expect(chamadas()[0]!.p_items[0]).toMatchObject({ price: 12 })
    expect(textoGravado()).toBeUndefined()
  })

  it("nome com espaços nas pontas: gravado sem eles, com a taxa", async () => {
    await finalizarCompra(compra({ itens: [{ linha: L1, peca: peca({ nome: "  Ana " }) }] }, { subtotal: 1400, frete: 0, total: 1400, entrada: 700 }))
    expect(chamadas()[0]!.p_items[0]).toMatchObject({ price: 14 })
    expect(textoGravado()).toMatchObject({ texto: "Ana", preco: 2 })
  })
})

describe("finalizarCompra: valores mostrados x valores do servidor", () => {
  it("entrada diferente: recusa sem gravar, devolve os valores novos, e a confirmação com eles cria o pedido", async () => {
    const r = await finalizarCompra(compra({}, { subtotal: 1200, frete: 0, total: 1200, entrada: 599 }))
    expect(r).toMatchObject({
      estado: "valores_mudaram",
      valores: { subtotal: 1200, frete: 0, total: 1200, entrada: 600, saldo: 600 },
      itens: [{ linha: L1, precoCentavos: 1200 }],
    })
    expect(banco.rpc).not.toHaveBeenCalled()
    if (r.estado !== "valores_mudaram") return
    const { subtotal, frete, total, entrada } = r.valores
    expect(await finalizarCompra(compra({}, { subtotal, frete, total, entrada }))).toMatchObject({ estado: "criado" })
  })

  it("frete diferente do mostrado também conta", async () => {
    const r = await finalizarCompra(compra({ entrega: entregaCorreios() }, { subtotal: 1200, frete: 1000, total: 2200, entrada: 1100 }))
    expect(r.estado).toBe("valores_mudaram")
  })

  it("valores ausentes ou malformados: tratados como diferentes (pede confirmação)", async () => {
    const r = await finalizarCompra({ ...compra(), exibido: undefined as never })
    expect(r.estado).toBe("valores_mudaram")
  })
})

describe("finalizarCompra: PIX sem configuração válida (decisão da Ana)", () => {
  it.each([
    ["sem chave", ""],
    ["celular sem +55 (ambíguo)", "19999999999"],
  ])("%s: recusa antes do banco, com mensagem ao cliente", async (_n, chave) => {
    vi.stubEnv("PIX_KEY", chave)
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "pagamento_indisponivel" })
    expect(r.estado === "recusado" && r.mensagem).toContain("Nada foi gravado")
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("a compra já registrada é devolvida mesmo que o PIX tenha deixado de valer depois", async () => {
    await finalizarCompra(compra())
    vi.stubEnv("PIX_KEY", "")
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado", repeticao: true })
  })
})

describe("finalizarCompra: respostas do banco", () => {
  it("falha passageira (40P01, 55P03): repete e cria uma vez", async () => {
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc
      .mockImplementationOnce(async () => ({ data: null, error: { code: "40P01", message: "deadlock" } }))
      .mockImplementationOnce(async () => ({ data: null, error: { code: "55P03", message: "lock" } }))
      .mockImplementation(impl)
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado" })
    expect(banco.rpc).toHaveBeenCalledTimes(3)
    expect(banco.pedidos.size).toBe(1)
  })

  it("resposta perdida depois de gravar: a repetição acha o mesmo pedido (sem segundo pedido)", async () => {
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementationOnce(async (f: string, p: unknown) => {
      await impl(f, p) // gravou...
      return { data: null, error: { message: "TypeError: fetch failed", code: "" } } // ...mas a resposta se perdeu
    })
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "criado" })
    expect(banco.pedidos.size).toBe(1)
  })

  it("sem resposta em todas as tentativas: incerto (e não 'nada foi gravado')", async () => {
    banco.rpc.mockImplementation(async () => ({ data: null, error: { message: "TypeError: fetch failed", code: "" } }))
    const r = await finalizarCompra(compra())
    expect(r.estado).toBe("incerto")
    expect(JSON.stringify(r)).not.toContain("Nada foi gravado")
  })

  it("exceção depois de chamar o banco: incerto", async () => {
    banco.rpc.mockImplementation(async () => {
      throw new Error("conexão caiu")
    })
    expect((await finalizarCompra(compra())).estado).toBe("incerto")
  })

  it("pedido gravado mas sem conseguir lê-lo: incerto (a repetição o encontra)", async () => {
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementationOnce(async (f: string, p: unknown) => {
      const r = await impl(f, p)
      banco.falharLeitura = true
      return r
    })
    expect((await finalizarCompra(compra())).estado).toBe("incerto")
    banco.falharLeitura = false
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado", repeticao: true })
  })

  it("exceção antes de chamar o banco: recusado, nada gravado", async () => {
    banco.catalogo = null
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "temporario" })
    expect(r.estado === "recusado" && r.mensagem).toContain("Nada foi gravado")
  })

  it("busca da compra fora do ar: recusado sem tentar gravar", async () => {
    banco.falharBusca = true
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "temporario" })
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("código já usado (EA003): outro código e outro PIX", async () => {
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "EA003", message: "código" } })).mockImplementation(impl)
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado" })
    const [a, b] = chamadas()
    expect(a!.p_code).not.toBe(b!.p_code)
    expect(a!.p_pix_copia_e_cola).not.toBe(b!.p_pix_copia_e_cola)
  })

  it("estoque acabou (EA002): mensagem com as opções, nada gravado", async () => {
    banco.rpc.mockResolvedValue({
      data: null,
      error: { code: "EA002", message: "Item fora de estoque: Pompom", details: '[{"opcao":"Pompom","disponivel":0,"pedido":1}]' },
    })
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "esgotado" })
    expect(r.estado === "recusado" && r.mensagem).toContain("de: Pompom")
  })

  it("COE-25 (regressão) também pela resposta do banco: mensagem própria", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "Adicional repetido no mesmo item", hint: "adicional_repetido" } })
    const r = await finalizarCompra(compra())
    expect(r.estado === "recusado" && r.mensagem).toContain("adicional repetido")
  })

  it("recusa definitiva do banco (ex.: CHECK): recusado, nada gravado, sem repetir", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { code: "23514", message: "violates check constraint" } })
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "temporario" })
    expect(banco.rpc).toHaveBeenCalledTimes(1)
  })
})

describe("consultarCompra (só leitura, pelas linhas da sacola)", () => {
  it("aguardando pagamento: devolve o PIX gravado; pago ou cancelado: sem PIX", async () => {
    const r = (await finalizarCompra(compra())) as Extract<ResultadoCompra, { estado: "criado" }>
    const c1 = await consultarCompra([L1])
    expect(c1).toMatchObject({ estado: "encontrado", pedido: { codigo: r.pedido.codigo, status: "pending_payment" } })
    expect(c1.estado === "encontrado" && c1.pedido.pix?.txid).toBe(r.pedido.codigo.replace("-", ""))
    for (const status of ["payment_confirmed", "cancelled"]) {
      banco.pedidos.get([...banco.pedidos.keys()][0]!)!.status = status
      expect(await consultarCompra([L1])).toMatchObject({ estado: "encontrado", pedido: { status, pix: null } })
    }
  })

  it("não encontrado, entrada inválida e banco fora do ar", async () => {
    expect(await consultarCompra([L2])).toEqual({ estado: "nao_encontrado" })
    expect(await consultarCompra(["PED-TESTE234"])).toEqual({ estado: "erro" }) // o código público não serve
    expect(await consultarCompra([])).toEqual({ estado: "erro" })
    banco.falharBusca = true
    expect(await consultarCompra([L1])).toEqual({ estado: "erro" })
  })

  it("não devolve nome, telefone, e-mail nem endereço", async () => {
    await finalizarCompra(compra({ entrega: entregaCorreios() }, { subtotal: 1200, frete: 1290, total: 2490, entrada: 1245 }))
    const c = JSON.stringify(await consultarCompra([L1]))
    for (const dado of ["Cliente Teste", "98765", "cliente@teste.invalid", "Rua das Flores"]) expect(c).not.toContain(dado)
  })
})

describe("revisão final do item 38: incerteza que não se perde (2.3)", () => {
  const semResposta = { data: null, error: { message: "TypeError: fetch failed", code: "" } }
  const esgotado = {
    data: null,
    error: { code: "EA002", message: "Item fora de estoque: Pompom", details: '[{"opcao":"Pompom","disponivel":0,"pedido":1}]' },
  }

  it("tentativa sem resposta e a seguinte recusada (EA002): incerto, e não 'nada foi gravado'", async () => {
    banco.rpc.mockResolvedValueOnce(semResposta).mockResolvedValueOnce(esgotado)
    const r = await finalizarCompra(compra())
    expect(r.estado).toBe("incerto")
    expect(JSON.stringify(r)).not.toContain("Nada foi gravado")
    expect(banco.rpc).toHaveBeenCalledTimes(2)
  })

  it("EA002 sem tentativa anterior sem resposta: continua recusa definitiva", async () => {
    banco.rpc.mockResolvedValue(esgotado)
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "esgotado" })
  })

  it("tentativa sem resposta e a seguinte com recusa do banco (23514): incerto ao fim das tentativas", async () => {
    banco.rpc
      .mockResolvedValueOnce(semResposta)
      .mockResolvedValue({ data: null, error: { code: "23514", message: "violates check constraint" } })
    expect((await finalizarCompra(compra())).estado).toBe("incerto")
  })

  it("adicional repetido (22023) depois de uma sem resposta: recusa (a anterior, igual, também foi recusada)", async () => {
    banco.rpc
      .mockResolvedValueOnce(semResposta)
      .mockResolvedValue({ data: null, error: { code: "22023", message: "Adicional repetido no mesmo item", hint: "adicional_repetido" } })
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "dados" })
  })

  it.each([
    ["08006", "conexão perdida"],
    ["08003", "conexão inexistente"],
    ["57P01", "banco desligando"],
    ["XX000", "erro interno do servidor"],
    ["PGRST001", "PostgREST perdeu a conexão no meio"],
    ["PGRSTX00", "erro interno do PostgREST"],
  ])("erro codificado que pode ter ocorrido no COMMIT (%s, %s): repete e, sem sucesso, fica incerto", async (code) => {
    banco.rpc.mockResolvedValue({ data: null, error: { code, message: "x" } })
    expect((await finalizarCompra(compra())).estado).toBe("incerto")
    expect(banco.rpc).toHaveBeenCalledTimes(4)
  })

  it("conexão perdida depois de gravar (08006): a repetição devolve o mesmo pedido", async () => {
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementationOnce(async (f: string, p: unknown) => {
      await impl(f, p)
      return { data: null, error: { code: "08006", message: "connection failure" } }
    })
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado" })
    expect(banco.pedidos.size).toBe(1)
  })

  it.each([
    ["PGRST003", "fila de conexões esgotada (nem começou)"],
    ["57014", "tempo de comando esgotado (desfeita)"],
    ["40P01", "deadlock (desfeita)"],
  ])("recusa passageira com prova de que nada foi gravado (%s, %s): repete e termina em 'tente de novo'", async (code) => {
    banco.rpc.mockResolvedValue({ data: null, error: { code, message: "x" } })
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "temporario" })
    expect(banco.rpc).toHaveBeenCalledTimes(4)
  })
})

describe("revisão final do item 38: compras sobrepostas (2.5)", () => {
  /** Pedido com estas linhas, gravado direto no banco simulado. */
  function pedidoCom(id: string, code: string, status: string, linhas: string[]) {
    banco.pedidos.set(id, {
      id, code, status, subtotal: 12 * linhas.length, shipping_cost: 0, total: 12 * linhas.length,
      deposit: 6 * linhas.length, balance: 6 * linhas.length, conteudo_hash: "c".repeat(64),
      pix_copia_e_cola: null, pix_txid: null,
      order_items: linhas.map((l) => ({ linha_hash: hashDaLinha(l), price: 12 })),
    })
    for (const l of linhas) banco.linhas.set(hashDaLinha(l), id)
  }
  const L3 = "33333333-3333-4333-8333-333333333333"

  it("linhas em dois pedidos: o que aguarda pagamento vem primeiro, e o outro também volta", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000a1", "PED-AAAAAAA2", "cancelled", [L1])
    pedidoCom("00000000-0000-4000-8000-0000000000b2", "PED-BBBBBBB3", "pending_payment", [L2])
    const c = await consultarCompra([L1, L2])
    expect(c).toMatchObject({
      estado: "encontrado",
      pedido: { codigo: "PED-BBBBBBB3", status: "pending_payment", linhas: [{ linha: L2 }] },
      outros: [{ codigo: "PED-AAAAAAA2", status: "cancelled", linhas: [{ linha: L1 }] }],
    })
    const r = await finalizarCompra(
      compra({ itens: [{ linha: L1, peca: peca() }, { linha: L2, peca: peca() }] }, { subtotal: 2400, frete: 0, total: 2400, entrada: 1200 })
    )
    expect(r).toMatchObject({ estado: "ja_comprado", pedido: { codigo: "PED-BBBBBBB3" }, outros: [{ codigo: "PED-AAAAAAA2" }] })
    expect(gravacoes()).toBe(0)
    // O livro financeiro é consultado só para o pedido que aguarda pagamento.
    const leituras = banco.rpc.mock.calls.filter((x) => x[0] === "entrada_recebida").map((x) => (x[1] as { p_codigos: string[] }).p_codigos)
    expect(leituras.every((cods) => cods.length === 1 && cods[0] === "PED-BBBBBBB3")).toBe(true)
  })

  it("pagamento já registrado no livro (39c-2a): sem o PIX da entrada inteira, com o que falta", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000d4", "PED-DDDDDDD5", "pending_payment", [L1])
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementation(async (f: string, p: Record<string, unknown>) =>
      f === "entrada_recebida" ? { data: [{ codigo: "PED-DDDDDDD5", recebido: 2, falta_entrada: 10 }], error: null } : impl(f, p)
    )
    const c = await consultarCompra([L1])
    expect(c).toMatchObject({ estado: "encontrado", pedido: { pix: null, pagamentoRegistrado: { recebido: 200, falta: 1000 } } })
  })

  it("pedido fora da resposta do livro (consulta incompleta): não verificado, sem o PIX; nunca \"sem pagamento\"", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000f6", "PED-FFFFFFF7", "pending_payment", [L1])
    Object.assign(banco.pedidos.get("00000000-0000-4000-8000-0000000000f6")!, { pix_copia_e_cola: "000201teste", pix_txid: "PEDFFFFFFF7" })
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementation(async (f: string, p: Record<string, unknown>) => (f === "entrada_recebida" ? { data: [], error: null } : impl(f, p)))
    const c = await consultarCompra([L1])
    expect(c).toMatchObject({ estado: "encontrado", pedido: { pix: null, pagamentoIndisponivel: true } })
  })

  it("leitura do livro falhou: sem o PIX da entrada inteira (pode já haver pagamento); pede verificar de novo; não quebra a consulta", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000e5", "PED-EEEEEEE6", "pending_payment", [L1])
    Object.assign(banco.pedidos.get("00000000-0000-4000-8000-0000000000e5")!, { pix_copia_e_cola: "000201teste", pix_txid: "PEDEEEEEEE6" })
    const impl = banco.rpc.getMockImplementation()!
    banco.rpc.mockImplementation(async (f: string, p: Record<string, unknown>) =>
      f === "entrada_recebida" ? { data: null, error: { code: "PGRST202", message: "função não existe" } } : impl(f, p)
    )
    const c = await consultarCompra([L1])
    expect(c).toMatchObject({ estado: "encontrado", pedido: { pix: null, pagamentoIndisponivel: true, pagamentoRegistrado: null } })
  })

  it("pedido com peças de outra compra: valores do pedido inteiro, com o total de peças para a tela dizer", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000c3", "PED-CCCCCCC4", "pending_payment", [L1, L3])
    const c = await consultarCompra([L1])
    expect(c).toMatchObject({ estado: "encontrado", pedido: { linhas: [{ linha: L1 }], pecas: 2, valores: { total: 2400 } }, outros: [] })
  })

  it("leitura dos pedidos incompleta ou fora do ar: erro, e não 'não encontrado'", async () => {
    pedidoCom("00000000-0000-4000-8000-0000000000d4", "PED-DDDDDDD5", "pending_payment", [L1])
    banco.falharLeitura = true
    expect(await consultarCompra([L1])).toEqual({ estado: "erro" })
  })
})

describe("item 39a: prazo de pagamento informado ao cliente", () => {
  it("aguardando pagamento: até 48 h depois da criação (calculado no servidor); pago ou cancelado: sem prazo", async () => {
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "criado", pedido: { pagarAte: "2026-12-15T14:17:37.994Z" } })
    expect(await consultarCompra([L1])).toMatchObject({ estado: "encontrado", pedido: { pagarAte: "2026-12-15T14:17:37.994Z" } })
    for (const status of ["payment_confirmed", "cancelled"]) {
      banco.pedidos.get([...banco.pedidos.keys()][0]!)!.status = status
      expect(await consultarCompra([L1])).toMatchObject({ estado: "encontrado", pedido: { status, pagarAte: null } })
    }
  })
})

describe("item 39b: origem da conexão e limites contra abuso", () => {
  const chamadas2 = () => banco.rpc.mock.calls.filter((c) => c[0] === "create_order_from_cart").map((c) => c[1] as Record<string, unknown>)

  it("manda ao banco a origem pseudonimizada (HMAC), nunca o IP", async () => {
    await finalizarCompra(compra())
    const p = chamadas2()[0]!
    expect(p.p_origem).toEqual({ situacao: "ok", hash: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(JSON.stringify(p)).not.toContain("203.0.113")
  })

  it("sem IP no cabeçalho: sem_ip; sem segredo: sem_configuracao (a compra segue)", async () => {
    banco.cabecalhos = new Headers()
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "criado" })
    expect(chamadas2()[0]!.p_origem).toEqual({ situacao: "sem_ip" })
    vi.stubEnv("ORIGEM_HMAC_SEGREDO", "")
    banco.cabecalhos = new Headers({ "x-forwarded-for": "203.0.113.7" })
    expect(await finalizarCompra(compra({ itens: [{ linha: L2, peca: peca() }] }))).toMatchObject({ estado: "criado" })
    expect(chamadas2()[1]!.p_origem).toEqual({ situacao: "sem_configuracao" })
  })

  it.each([
    ["EA005", "telefone", "Você já tem 3 pedidos aguardando pagamento"],
    ["EA006", "origem", "Recebemos muitos pedidos desta conexão"],
  ])("recusa %s: mensagem aprovada, nada gravado, contador '%s' registrado à parte", async (code, tipo, trecho) => {
    banco.rpc.mockImplementation(async (f: string, p: Record<string, unknown>) => {
      if (f === "registrar_recusa_limite") {
        banco.recusas.push(p.p_tipo as string)
        return { data: null, error: null }
      }
      return { data: null, error: { code, message: "Limite", hint: tipo === "telefone" ? "limite_telefone" : "limite_origem" } }
    })
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "limite" })
    expect(JSON.stringify(r)).toContain(trecho)
    expect(banco.recusas).toEqual([tipo])
    expect(banco.pedidos.size).toBe(0)
  })

  it("limite depois de uma tentativa sem resposta: incerto (a anterior pode ter gravado)", async () => {
    let n = 0
    banco.rpc.mockImplementation(async (f: string) => {
      if (f === "registrar_recusa_limite") return { data: null, error: null }
      return ++n === 1
        ? { data: null, error: { message: "TypeError: fetch failed", code: "" } }
        : { data: null, error: { code: "EA005", message: "Limite", hint: "limite_telefone" } }
    })
    expect((await finalizarCompra(compra())).estado).toBe("incerto")
  })

  it("falha ao registrar o contador não muda a resposta ao cliente", async () => {
    banco.rpc.mockImplementation(async (f: string) => {
      if (f === "registrar_recusa_limite") throw new Error("fora do ar")
      return { data: null, error: { code: "EA006", message: "Limite", hint: "limite_origem" } }
    })
    expect(await finalizarCompra(compra())).toMatchObject({ estado: "recusado", motivo: "limite" })
  })
})

describe("modo demonstração (portfólio): nada é gravado e nada é pagável", () => {
  /** Nenhum BR Code (nem pedaços dele) em lugar nenhum do resultado. */
  const semPix = (r: unknown) => {
    const s = JSON.stringify(r)
    for (const trecho of ["000201", "br.gov.bcb.pix", "5303986"]) expect(s).not.toContain(trecho)
  }

  it("finalizarCompra recusa antes de qualquer acesso ao banco, mesmo chamada direto e com PIX configurado", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "pagamento_indisponivel" })
    expect(r.estado === "recusado" && r.mensagem).toContain("demonstração")
    expect(banco.rpc).not.toHaveBeenCalled()
    expect(banco.pedidos.size).toBe(0)
    semPix(r)
  })

  it("simularCompra: mesmas validações e valores do servidor, código DEMO-, sem PIX e sem chamar o banco", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    const r = await simularCompra(compra())
    expect(r).toMatchObject({
      estado: "simulado",
      pedido: { status: "pending_payment", pix: null, pecas: 1, valores: { subtotal: 1200, frete: 0, total: 1200, entrada: 600, saldo: 600 } },
    })
    expect(r.estado === "simulado" && r.pedido.codigo).toMatch(/^DEMO-[A-Z2-9]{8}$/)
    expect(r.estado === "simulado" && r.pedido.linhas).toEqual([{ linha: L1, precoCentavos: 1200 }])
    expect(r.estado === "simulado" && r.pedido.pagarAte).toBeTruthy()
    expect(banco.rpc).not.toHaveBeenCalled()
    semPix(r)
  })

  it("simularCompra ignora os dados pessoais enviados: cliente e endereço são sempre os de exemplo", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    // Telefone inválido: se o servidor usasse o enviado, recusaria.
    const comOutroCliente = await simularCompra(compra({ cliente: { name: "Pessoa Real", phone: "123", email: "real@teste.invalid", notes: "" } }))
    expect(comOutroCliente).toMatchObject({ estado: "simulado" })
    // Endereço de Paulínia (frete local, R$ 12,90): o servidor calcula com o de exemplo (São Paulo, R$ 15,90).
    const comOutroEndereco = await simularCompra(compra({ entrega: entregaCorreios() }, { subtotal: 1200, frete: 1290, total: 2490, entrada: 1245 }))
    expect(comOutroEndereco).toMatchObject({ estado: "valores_mudaram", valores: { frete: 1590, total: 2790, entrada: 1395 } })
    const comExemplo = await simularCompra(compra({ entrega: entregaCorreios() }, { subtotal: 1200, frete: 1590, total: 2790, entrada: 1395 }))
    expect(comExemplo).toMatchObject({ estado: "simulado", pedido: { valores: { frete: 1590, total: 2790, entrada: 1395, saldo: 1395 } } })
    for (const r of [comOutroCliente, comOutroEndereco, comExemplo]) {
      const s = JSON.stringify(r)
      for (const dado of ["Pessoa Real", "real@teste.invalid", "Rua das Flores", "13140735", "Paulínia"]) expect(s).not.toContain(dado)
    }
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("simularCompra: valor adulterado pede nova confirmação; sacola vazia é recusada", async () => {
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    expect(await simularCompra(compra({}, { subtotal: 100, frete: 0, total: 100, entrada: 50 }))).toMatchObject({
      estado: "valores_mudaram",
      valores: { entrada: 600 },
    })
    expect(await simularCompra(compra({ itens: [] }))).toMatchObject({ estado: "recusado", motivo: "dados" })
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("simularCompra só existe no modo demonstração", async () => {
    expect(await simularCompra(compra())).toMatchObject({ estado: "recusado", motivo: "dados" })
    expect(banco.rpc).not.toHaveBeenCalled()
  })

  it("consultarCompra: um pedido antigo aguardando pagamento aparece sem o PIX gravado", async () => {
    await finalizarCompra(compra())
    vi.stubEnv("MODO_DEMONSTRACAO", "1")
    const c = await consultarCompra([L1])
    expect(c).toMatchObject({ estado: "encontrado", pedido: { status: "pending_payment", pix: null } })
    semPix(c)
  })

  it("trava do banco (EA008) com o app fora do modo demonstração: recusa sem repetir, nada gravado", async () => {
    banco.rpc.mockImplementation(async (f: string) =>
      f === "create_order_from_cart"
        ? { data: null, error: { code: "EA008", message: "loja em modo demonstração", hint: "modo_demonstracao" } }
        : { data: null, error: null }
    )
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "pagamento_indisponivel" })
    expect(r.estado === "recusado" && r.mensagem).toContain("demonstração")
    expect(gravacoes()).toBe(1)
  })
})

// Bloco F (F2a; docs/PROPOSTA-PERSONALIZACAO.md §4.1 e §17.6).
describe("finalizarCompra: versão do catálogo (EA010) e preço de cada peça", () => {
  it("envia a versão do catálogo lida antes da validação", async () => {
    await finalizarCompra(compra())
    expect(chamadas()[0]!.p_catalogo_versao).toBe(1)
  })

  it("EA010 com o catálogo relido sem mudança para esta compra: tenta UMA vez mais, com a versão nova, e cria", async () => {
    banco.ea010 = 1
    banco.catalogoRelido = { ...catalogo, versaoCatalogo: 2 }
    const r = await finalizarCompra(compra())
    expect(r.estado).toBe("criado")
    expect(chamadas().map((c) => c.p_catalogo_versao)).toEqual([1, 2])
  })

  it("EA010 e o preço mudou no catálogo relido: \"valores mudaram\", sem nova gravação (o cliente confirma de novo)", async () => {
    banco.ea010 = 1
    banco.catalogoRelido = { ...catalogo, versaoCatalogo: 2, products: catalogo.products.map((p) => ({ ...p, basePrice: p.basePrice + 1 })) }
    const r = await finalizarCompra(compra())
    expect(r.estado).toBe("valores_mudaram")
    expect(gravacoes()).toBe(1)
  })

  it("EA010 duas vezes seguidas: recusa, nada gravado", async () => {
    banco.ea010 = 2
    banco.catalogoRelido = { ...catalogo, versaoCatalogo: 2 }
    const r = await finalizarCompra(compra())
    expect(r).toMatchObject({ estado: "recusado", motivo: "temporario", mensagem: expect.stringMatching(/catálogo.*Nada foi gravado/) })
    expect(banco.pedidos.size).toBe(0)
  })

  it("mudanças de preço que se compensam no total também voltam ao cliente (preço de cada peça)", async () => {
    const itens = [{ linha: L1, peca: peca() }, { linha: L2, peca: peca() }]
    const certa = compra({ itens }, { subtotal: 2400, frete: 0, total: 2400, entrada: 1200 })
    const trocada = { ...certa, exibido: { ...certa.exibido, itens: [{ linha: L1, precoCentavos: 1300 }, { linha: L2, precoCentavos: 1100 }] } }
    const r = await finalizarCompra(trocada)
    expect(r.estado).toBe("valores_mudaram")
    expect(gravacoes()).toBe(0)
    expect(await finalizarCompra(certa)).toMatchObject({ estado: "criado" })
  })

  it("envio sem o preço de cada peça (de antes do F2a): \"valores mudaram\", sem gravar", async () => {
    const semItens = compra()
    delete (semItens.exibido as { itens?: unknown }).itens
    expect((await finalizarCompra(semItens)).estado).toBe("valores_mudaram")
    expect(gravacoes()).toBe(0)
  })
})
