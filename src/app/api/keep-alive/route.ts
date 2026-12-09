import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/types/database"

/**
 * Ping diário do banco (OPS-0). No plano gratuito, a Supabase pausa o projeto
 * depois de 7 dias com pouca atividade no banco, e a loja sai do ar. A Vercel
 * chama esta rota uma vez por dia (vercel.json → crons) e ela faz uma consulta
 * mínima, que conta como atividade.
 *
 * Pública de propósito: faz menos que abrir a home (uma linha do catálogo,
 * com a chave pública). Se CRON_SECRET for definida na Vercel, só a chamada
 * agendada (que manda "Authorization: Bearer <CRON_SECRET>") é aceita.
 */
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 })
  }

  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
  const { error } = await supabase.from("categories").select("id").limit(1)

  if (error) {
    console.error("keep-alive: consulta falhou", error.message)
    return Response.json({ ok: false }, { status: 503 })
  }
  return Response.json({ ok: true, at: new Date().toISOString() })
}
