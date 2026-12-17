import { notFound } from "next/navigation"
import { getDadosDoEditor } from "@/server/queries/admin/personalizacao"
import { EditorDaPersonalizacao } from "./editor"

export const metadata = {
  title: "Personalização do produto | Admin",
}

type PageProps = {
  params: Promise<{ id: string }>
}

export default async function PersonalizacaoDoProdutoPage({ params }: PageProps) {
  // No Next 16, params é uma Promise.
  const { id } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) notFound()
  const dados = await getDadosDoEditor(id)
  if (!dados) notFound()
  // O editor guarda o próprio estado: depois de salvar, ele passa a partir do que a
  // gravação devolveu, sem remontar (nada digitado se perde numa nova renderização).
  return <EditorDaPersonalizacao dados={dados} />
}
