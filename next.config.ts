import type { NextConfig } from "next"

/**
 * Imagens do Storage (HIG-21): só as do Supabase configurado em
 * NEXT_PUBLIC_SUPABASE_URL. Na produção, isso é o host do próprio projeto (mais
 * estreito que o antigo *.supabase.co); no ambiente local, o Supabase local
 * (http://127.0.0.1:54321), que o otimizador do Next só aceita com
 * dangerouslyAllowLocalIP. Esse acesso a IP local fica ligado SÓ quando o
 * Supabase configurado é local: nunca num build de produção da loja.
 */
const supabase = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null
  } catch {
    return null
  }
})()
const SUPABASE_LOCAL = !!supabase && ["127.0.0.1", "localhost", "[::1]"].includes(supabase.hostname)
const IMAGENS_DO_STORAGE = supabase
  ? {
      protocol: supabase.protocol === "http:" ? ("http" as const) : ("https" as const),
      hostname: supabase.hostname,
      port: supabase.port,
      pathname: "/storage/v1/object/public/**",
    }
  : { protocol: "https" as const, hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }

const nextConfig: NextConfig = {
  experimental: {
    // O next dev 16.5 acrescentaria ao AGENTS.md um bloco mandando agentes de IA
    // seguirem os lembretes de upgrade da CLI. O AGENTS.md é o protocolo de
    // colaboração do projeto; upgrades seguem a checagem de advisories e passam
    // por revisão. (O bloco "nextjs-agent-rules" continua gerenciado pelo Next.)
    agentUpgrade: false,
    // A Vercel recusa corpos acima de 4,5 MB (erro 413, antes do app): o limite
    // daqui fica abaixo dele, para o ambiente local falhar como a produção. As
    // imagens chegam reduzidas pelo navegador, com limite por gravação
    // (src/lib/catalogo/imagens.ts).
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [IMAGENS_DO_STORAGE],
    dangerouslyAllowLocalIP: SUPABASE_LOCAL,
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
        ],
      },
    ]
  },
}

export default nextConfig
