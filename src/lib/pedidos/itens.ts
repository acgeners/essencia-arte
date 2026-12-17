/**
 * O que foi contratado em cada item do pedido, para o painel (bloco F, §5.7):
 *   - pedidos com instantâneo (order_items.personalizacao): os rótulos, textos,
 *     escolhas e preços gravados na compra. Mudanças posteriores no catálogo ou
 *     na configuração não alteram o que aparece;
 *   - pedidos antigos (sem instantâneo): as colunas fixas de antes, como sempre.
 */

export interface EspecificacaoDoItem {
  rotulo: string
  valor: string
  /** Preço do campo, em reais (só quando gravado no instantâneo e maior que zero). */
  preco: number | null
}

type Nome = { name?: string | null } | null | undefined

/** O item como o painel o lê (getOrderById). */
export interface ItemDoPedido {
  personalizacao?: unknown
  products?: Nome
  personalization_name?: string | null
  primary_color?: Nome
  secondary_color?: Nome
  glitter?: Nome
  tassel_color?: Nome
  order_item_extras?: { extra?: Nome }[] | null
}

type CampoGravado =
  | { rotulo: string; tipo: "texto"; preco: number; texto: string }
  | { rotulo: string; tipo: "escolha"; preco: number; escolhas: { rotulo: string; preco: number }[] }

interface InstantaneoGravado {
  produto: { nome: string; preco_base: number }
  campos: CampoGravado[]
}

/** O instantâneo do item, se houver (o banco garante o formato: public.instantaneo_valido). */
export function instantaneoDoItem(item: { personalizacao?: unknown }): InstantaneoGravado | null {
  const p = item.personalizacao as InstantaneoGravado | null | undefined
  return p && typeof p === "object" && Array.isArray(p.campos) && p.produto && typeof p.produto.nome === "string" ? p : null
}

/** O nome do produto contratado (o do instantâneo; nos pedidos antigos, o atual). */
export function nomeDoItem(item: ItemDoPedido): string {
  return instantaneoDoItem(item)?.produto.nome ?? item.products?.name ?? "Produto"
}

/** As especificações do item, na ordem da montagem. */
export function especificacoesDoItem(item: ItemDoPedido): EspecificacaoDoItem[] {
  const inst = instantaneoDoItem(item)
  if (inst) {
    return inst.campos.map((c) => ({
      rotulo: c.rotulo,
      // Na ordem da escolha (D1: a 1ª cor é a principal); com mais de uma, numeradas.
      valor:
        c.tipo === "texto"
          ? c.texto
          : c.escolhas.length > 1
            ? c.escolhas.map((e, i) => `${e.rotulo} (${i + 1}ª)`).join(", ")
            : (c.escolhas[0]?.rotulo ?? ""),
      preco: c.preco > 0 ? c.preco : null,
    }))
  }
  const e: EspecificacaoDoItem[] = []
  const add = (rotulo: string, valor: string | null | undefined) => {
    if (valor) e.push({ rotulo, valor, preco: null })
  }
  add("Nome", item.personalization_name)
  add("Cor principal", item.primary_color?.name)
  add("2ª cor", item.secondary_color?.name)
  add("Glitter", item.glitter?.name)
  add("Tassel", item.tassel_color?.name)
  add("Adicionais", (item.order_item_extras ?? []).map((x) => x.extra?.name).filter(Boolean).join(", "))
  return e
}
