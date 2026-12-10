import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  experimental: {
    // O next dev 16.5 acrescentaria ao AGENTS.md um bloco mandando agentes de IA
    // seguirem os lembretes de upgrade da CLI. O AGENTS.md é o protocolo de
    // colaboração do projeto; upgrades seguem a checagem de advisories e passam
    // por revisão. (O bloco "nextjs-agent-rules" continua gerenciado pelo Next.)
    agentUpgrade: false,
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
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
