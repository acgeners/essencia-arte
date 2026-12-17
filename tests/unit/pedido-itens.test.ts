import { describe, expect, it } from "vitest"
import { especificacoesDoItem, nomeDoItem } from "@/lib/pedidos/itens"

// Bloco F (§5.7): o painel mostra o contratado (instantâneo) e, nos pedidos
// antigos, as colunas de antes.
describe("itens do pedido no painel", () => {
  const instantaneo = {
    v: 1, config_versao: 3, catalogo_versao: 9,
    produto: { id: "p", nome: "Caneta Nome (como contratada)", preco_base: 12 },
    campos: [
      { id: "a", rotulo: "Cores", tipo: "escolha", preco: 0, escolhas: [{ id: "c1", rotulo: "Rosa", opcao: "c1", preco: 0 }, { id: "c2", rotulo: "Azul", opcao: "c2", preco: 0 }] },
      { id: "b", rotulo: "Nome personalizado", tipo: "texto", preco: 2, texto: "Ana" },
      { id: "c", rotulo: "Profissão", tipo: "escolha", preco: 5.5, escolhas: [{ id: "e", rotulo: "Enfermeira", opcao: null, preco: 5.5 }] },
    ],
  }

  it("com instantâneo: nome e especificações contratados, na ordem, com a ordem das cores e os preços", () => {
    const item = { personalizacao: instantaneo, products: { name: "Nome atual, renomeado depois" } }
    expect(nomeDoItem(item)).toBe("Caneta Nome (como contratada)")
    expect(especificacoesDoItem(item)).toEqual([
      { rotulo: "Cores", valor: "Rosa (1ª), Azul (2ª)", preco: null },
      { rotulo: "Nome personalizado", valor: "Ana", preco: 2 },
      { rotulo: "Profissão", valor: "Enfermeira", preco: 5.5 },
    ])
  })

  it("pedido antigo: as colunas de antes", () => {
    const item = {
      products: { name: "Caneta" }, personalization_name: "Bia", primary_color: { name: "Rosa" }, secondary_color: null,
      glitter: { name: "Prata" }, tassel_color: null, order_item_extras: [{ extra: { name: "Pompom" } }, { extra: { name: "Tassel" } }],
    }
    expect(nomeDoItem(item)).toBe("Caneta")
    expect(especificacoesDoItem(item).map((e) => `${e.rotulo}: ${e.valor}`)).toEqual([
      "Nome: Bia", "Cor principal: Rosa", "Glitter: Prata", "Adicionais: Pompom, Tassel",
    ])
  })
})
