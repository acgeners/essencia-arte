import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { isAdmin as isAdminUser } from "@/lib/auth/admin"
import { lerSessao } from "@/lib/auth/sessao"
import { rotaPendente } from "@/lib/auth/segundo-fator"

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return response
  }

  try {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    })

    // Renova a sessão (cookies) e a confere no Auth, com os fatores (SEC-18).
    const sessao = await lerSessao(supabase)
    const user = sessao?.user ?? null

    const { pathname } = request.nextUrl
    const isAdminRoute = pathname.startsWith("/admin")
    const isLoginPage = pathname === "/login"

    const isAdmin = isAdminUser(user)

    // Bloqueia /admin para quem não é administrador
    if (isAdminRoute && (!user || !isAdmin)) {
      return NextResponse.redirect(new URL("/login", request.url))
    }

    // SEC-18: o painel só com o segundo fator verificado nesta sessão; antes,
    // a verificação do código ou o cadastro do primeiro fator.
    const pendente = isAdminRoute && sessao ? rotaPendente(sessao.estado) : null
    if (pendente) {
      return NextResponse.redirect(new URL(pendente, request.url))
    }

    // Admin logado que acessa /login vai direto pro painel
    if (isLoginPage && user && isAdmin) {
      return NextResponse.redirect(new URL("/admin", request.url))
    }
  } catch {
    // Se o proxy falhar, passa adiante — o layout faz a verificação (e cada ação, requireAdmin)
  }

  return response
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/login",
    // As telas do segundo fator (SEC-18): só a renovação da sessão; cada uma confere o resto.
    "/login/:path*",
  ],
}
