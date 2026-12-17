import { createClient } from "@/lib/supabase/server"

export async function getAdminOptions() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("options")
    .select("*, product_options(product_id)")
    .order("type")
    .order("name")

  if (error) throw error
  return data
}

export async function getBasicProducts() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("products")
    .select("id, name")
    .order("name")

  if (error) throw error
  return data
}

/** Um lugar onde uma opção é usada, para o painel (bloco F, F3: "onde é usada"). */
export type UsoDaOpcao = { produtoId: string; produto: string; onde: string[] }

type CampoLido = { id: string; rotulo: string; origem?: { biblioteca?: string; lista?: { id: string; rotulo?: string; material?: string }[] } }

/**
 * Onde cada opção é usada: pelos vínculos (as opções que um produto oferece num
 * campo da biblioteca) e pelo índice de referências do banco (material de uma
 * opção de lista; condição). O índice é o mesmo que impede excluir ou desvincular.
 */
export async function getUsosDasOpcoes(): Promise<Record<string, UsoDaOpcao[]>> {
  const supabase = await createClient()
  const [refs, produtos, vinculos, opcoes] = await Promise.all([
    supabase.from("personalizacao_referencias").select("produto, opcao, uso, campo"),
    supabase.from("products").select("id, name, personalizacao"),
    supabase.from("product_options").select("product_id, option_id"),
    supabase.from("options").select("id, type"),
  ])
  for (const r of [refs, produtos, vinculos, opcoes]) if (r.error) throw r.error

  const tipoDe = new Map((opcoes.data ?? []).map((o) => [o.id, o.type as string]))
  const produto = new Map((produtos.data ?? []).map((p) => [p.id, p]))
  const campos = (id: string): CampoLido[] =>
    ((produto.get(id)?.personalizacao as { campos?: CampoLido[] } | null)?.campos ?? [])
  const usos: Record<string, Map<string, Set<string>>> = {}
  const anotar = (opcao: string, produtoId: string, onde: string) => {
    usos[opcao] ??= new Map()
    const m = usos[opcao]!
    if (!m.has(produtoId)) m.set(produtoId, new Set())
    m.get(produtoId)!.add(onde)
  }

  for (const v of vinculos.data ?? []) {
    const tipo = tipoDe.get(v.option_id as string)
    if (tipo === "shipping") { anotar(v.option_id as string, v.product_id as string, "forma de envio"); continue }
    if (tipo === "packaging") { anotar(v.option_id as string, v.product_id as string, "embalagem (fora da loja)"); continue }
    const queUsam = campos(v.product_id as string).filter((c) => c.origem?.biblioteca === tipo)
    if (queUsam.length === 0) anotar(v.option_id as string, v.product_id as string, "marcada, mas nenhum campo deste tipo (não aparece na loja)")
    for (const c of queUsam) anotar(v.option_id as string, v.product_id as string, `opção do campo "${c.rotulo}"`)
  }
  for (const r of refs.data ?? []) {
    const c = campos(r.produto as string).find((x) => x.id === r.campo)
    const nome = c ? `"${c.rotulo}"` : "(campo)"
    if (r.uso === "material") {
      const escolhas = (c?.origem?.lista ?? []).filter((e) => e.material === r.opcao).map((e) => (e.rotulo ? `"${e.rotulo}"` : "sem nome próprio"))
      anotar(r.opcao as string, r.produto as string, `material de ${escolhas.join(", ") || "uma opção"} no campo ${nome}`)
    } else {
      anotar(r.opcao as string, r.produto as string, `condição no campo ${nome} (não pode ser desmarcada)`)
    }
  }
  return Object.fromEntries(
    Object.entries(usos).map(([opcao, m]) => [
      opcao,
      [...m.entries()]
        .map(([id, onde]) => ({ produtoId: id, produto: produto.get(id)?.name ?? "(produto)", onde: [...onde] }))
        .sort((a, b) => a.produto.localeCompare(b.produto)),
    ])
  )
}
