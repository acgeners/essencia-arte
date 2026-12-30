/**
 * Os dados do produto para a sugestão de descrição, lidos pela sessão da
 * administração (com a RLS, como a tela da personalização), sem a service role: a
 * personalização salva e os vínculos, a categoria e o padrão dela, e a biblioteca de
 * opções. Só no servidor, depois de requireAdmin.
 */
import { TIPOS_BIBLIOTECA, type Configuracao } from "@/lib/montagem/configuracao"
import { opcaoDisponivel } from "@/lib/montagem/regras"
import type { createClient } from "@/lib/supabase/server"
import { lerPadrao } from "@/server/queries/admin/padroes"
import type { FonteDosDados } from "./descricao"

type Cliente = Awaited<ReturnType<typeof createClient>>

export function fonteDaSessao(supabase: Cliente): FonteDosDados {
  return {
    async personalizacaoDoProduto(id) {
      const [produto, vinculos] = await Promise.all([
        supabase.from("products").select("personalizacao").eq("id", id).maybeSingle(),
        supabase.from("product_options").select("option_id").eq("product_id", id),
      ])
      if (produto.error) throw produto.error
      if (vinculos.error) throw vinculos.error
      if (!produto.data) return null
      return { config: (produto.data.personalizacao ?? null) as unknown as Configuracao | null, vinculos: vinculos.data.map((v) => v.option_id as string) }
    },
    async categoria(id) {
      const { data, error } = await supabase.from("categories").select("name").eq("id", id).maybeSingle()
      if (error) throw error
      if (!data) return null
      return { nome: data.name as string, padrao: await lerPadrao(supabase, id) }
    },
    async opcoes() {
      const { data, error } = await supabase
        .from("options")
        .select("id, name, type, is_active, is_tangible, inventory(quantity)")
        .in("type", [...TIPOS_BIBLIOTECA])
      if (error) throw error
      return (data ?? []).map((o) => ({
        id: o.id as string,
        nome: (o.name as string) ?? "",
        tipo: (o.type as string) ?? "",
        ativa: !!o.is_active,
        disponivel: opcaoDisponivel(o as unknown as Parameters<typeof opcaoDisponivel>[0]),
      }))
    },
  }
}
