import { createClient } from "@/lib/supabase/server"

export async function getAdminInventory() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("options")
    .select("id, name, type, inventory(quantity)")
    .eq("is_tangible", true)
    .order("name")

  if (error) throw error
  
  // inventory.option_id é UNIQUE: o PostgREST devolve um objeto (ou null), não
  // uma lista. O código antigo esperava lista e mostrava 0 para tudo.
  return data.map(opt => ({
    id: opt.id,
    name: opt.name,
    type: opt.type,
    quantity: opt.inventory?.quantity ?? 0
  }))
}
