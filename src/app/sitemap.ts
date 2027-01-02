import type { MetadataRoute } from "next"
import { getFullCatalog } from "@/server/queries/catalog"

/**
 * As páginas públicas que existem, com as dos produtos publicados (etapa 5, entrega 3;
 * antes, o sitemap não tinha os produtos). Rascunhos e arquivados ficam de fora: o
 * catálogo da loja só traz os publicados.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
  const agora = new Date()
  const fixas: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: agora, changeFrequency: "weekly", priority: 1 },
    { url: `${baseUrl}/pedido/novo`, lastModified: agora, changeFrequency: "weekly", priority: 0.8 },
    { url: `${baseUrl}/pedido/acompanhar`, lastModified: agora, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/demonstracao`, lastModified: agora, changeFrequency: "monthly", priority: 0.4 },
  ]
  try {
    const catalogo = await getFullCatalog()
    return [
      ...fixas,
      ...catalogo.products.map((p) => ({
        url: `${baseUrl}/produto/${p.id}`,
        lastModified: agora,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })),
    ]
  } catch {
    // Sem o catálogo (banco fora do ar), o sitemap sai com as páginas fixas.
    return fixas
  }
}
