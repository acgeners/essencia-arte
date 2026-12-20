import { notFound } from "next/navigation"
import { getDadosDoPadrao } from "@/server/queries/admin/padroes"
import { configuracaoVazia } from "@/lib/montagem/editor"
import { EditorDaPersonalizacao } from "@/app/(admin)/admin/produtos/[id]/personalizacao/editor"

export const metadata = {
  title: "Padrão de personalização da categoria | Admin",
}

type PageProps = {
  params: Promise<{ id: string }>
}

/**
 * Onda 4: o editor do padrão de personalização da categoria (o mesmo editor do
 * produto). Sem padrão, abre vazio; a primeira gravação cria. A gravação propaga
 * para os produtos que seguem o padrão, com a confirmação do efeito em cada um.
 */
export default async function PadraoDaCategoriaPage({ params }: PageProps) {
  const { id } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) notFound()
  const dados = await getDadosDoPadrao(id)
  if (!dados) notFound()
  const config = dados.padrao?.config ?? configuracaoVazia()
  return (
    <EditorDaPersonalizacao
      dados={{
        // O editor trata o padrão como um "produto" sem preço próprio: a prévia mostra só a personalização.
        produto: { id: dados.categoria.id, name: dados.categoria.name, base_price: 0, personalizacao: config, situacao: "publicado" },
        vinculos: dados.padrao?.vinculos ?? [],
        opcoes: dados.opcoes,
        outros: dados.outros,
        heranca: { categoria: dados.categoria, padrao: null, segue: false },
      }}
      alvo={{
        tipo: "padrao",
        categoria: dados.categoria,
        existe: dados.padrao !== null,
        seguidores: dados.seguidores,
        produtosDaCategoria: dados.produtosDaCategoria,
      }}
    />
  )
}
