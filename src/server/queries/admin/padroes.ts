/**
 * Leituras do padrão de personalização por categoria (onda 4; docs/MELHORIAS-PAINEL.md
 * §9). As tabelas do padrão são só da administração (RLS); estas consultas rodam
 * com a sessão de quem está no painel.
 */
import { createClient } from "@/lib/supabase/server"
import { TIPOS_BIBLIOTECA, type Configuracao } from "@/lib/montagem/configuracao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"
import type { Mapa, Seguidor } from "@/lib/montagem/padrao"
import { inventario, type ProdutoParaCopia } from "./personalizacao"

type Cliente = Awaited<ReturnType<typeof createClient>>

/** Um padrão como o painel o lê: a configuração e os vínculos (só os da biblioteca). */
export type PadraoLido = { config: Configuracao; vinculos: string[] }

export type ResumoDoPadrao = { versao: number; campos: number }

/** Os padrões (por categoria) e quem os segue (produto → categoria), para as listas do painel. */
export async function getPadroesDoPainel(supabase?: Cliente): Promise<{
  padroes: Map<string, ResumoDoPadrao>
  seguidores: Map<string, string>
}> {
  const s = supabase ?? (await createClient())
  const [padroes, seguidores] = await Promise.all([
    s.from("padroes_personalizacao").select("categoria, personalizacao"),
    s.from("padrao_seguidores").select("produto, categoria"),
  ])
  if (padroes.error) throw padroes.error
  if (seguidores.error) throw seguidores.error
  return {
    padroes: new Map(padroes.data.map((p) => {
      const c = p.personalizacao as unknown as Configuracao
      return [p.categoria, { versao: c.versao, campos: c.campos.length }]
    })),
    seguidores: new Map(seguidores.data.map((x) => [x.produto, x.categoria])),
  }
}

/** O padrão de uma categoria (null: a categoria não tem). */
export async function lerPadrao(supabase: Cliente, categoria: string): Promise<PadraoLido | null> {
  const [padrao, vinculos] = await Promise.all([
    supabase.from("padroes_personalizacao").select("personalizacao").eq("categoria", categoria).maybeSingle(),
    supabase.from("padrao_opcoes").select("opcao").eq("categoria", categoria),
  ])
  if (padrao.error) throw padrao.error
  if (vinculos.error) throw vinculos.error
  if (!padrao.data) return null
  return { config: padrao.data.personalizacao as unknown as Configuracao, vinculos: vinculos.data.map((v) => v.opcao) }
}

export type DadosDoPadrao = {
  categoria: { id: string; name: string }
  /** null: a categoria ainda não tem padrão (o editor cria na primeira gravação). */
  padrao: PadraoLido | null
  opcoes: OpcaoDoPainel[]
  /** Produtos de onde copiar (qualquer categoria; a cópia ganha ids novos). */
  outros: ProdutoParaCopia[]
  /** Quem segue o padrão agora (rascunhos e arquivados também). */
  seguidores: Seguidor[]
  /** Produtos da categoria (todos), para a contagem. */
  produtosDaCategoria: number
}

/** Tudo o que o editor do padrão de uma categoria precisa. null: a categoria não existe. */
export async function getDadosDoPadrao(categoriaId: string): Promise<DadosDoPadrao | null> {
  const supabase = await createClient()
  const [categoria, produtos, opcoes, vinculos, seguidores] = await Promise.all([
    supabase.from("categories").select("id, name").eq("id", categoriaId).maybeSingle(),
    supabase.from("products").select("id, name, category_id, personalizacao, situacao").order("name"),
    supabase.from("options").select("id, name, type, price, is_tangible, is_active, cor_hex, inventory(quantity)").order("type").order("name"),
    supabase.from("product_options").select("product_id, option_id"),
    supabase.from("padrao_seguidores").select("produto, mapa").eq("categoria", categoriaId),
  ])
  for (const r of [categoria, produtos, opcoes, vinculos, seguidores]) if (r.error) throw r.error
  if (!categoria.data) return null
  const padrao = await lerPadrao(supabase, categoriaId)
  const vinculosDe = (id: string) => (vinculos.data ?? []).filter((v) => v.product_id === id).map((v) => v.option_id as string)
  const porId = new Map((produtos.data ?? []).map((p) => [p.id, p]))
  return {
    categoria: categoria.data,
    padrao,
    opcoes: (opcoes.data ?? []).map((o) => ({ ...o, inventory: inventario(o.inventory) })) as OpcaoDoPainel[],
    outros: (produtos.data ?? []).map((p) => ({ id: p.id, name: p.name, personalizacao: p.personalizacao as unknown as Configuracao, vinculos: vinculosDe(p.id) })),
    seguidores: (seguidores.data ?? []).flatMap((s) => {
      const p = porId.get(s.produto)
      return p ? [{ id: p.id, nome: p.name, situacao: p.situacao, config: p.personalizacao as unknown as Configuracao, mapa: s.mapa as Mapa, vinculos: vinculosDe(p.id) }] : []
    }),
    produtosDaCategoria: (produtos.data ?? []).filter((p) => p.category_id === categoriaId).length,
  }
}

/** Só os vínculos da biblioteca (os que o padrão herda). */
export const daBiblioteca = (ids: string[], tipoDe: ReadonlyMap<string, string>) =>
  ids.filter((id) => (TIPOS_BIBLIOTECA as readonly string[]).includes(tipoDe.get(id) ?? ""))
