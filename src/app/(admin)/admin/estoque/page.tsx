import { CabecalhoDaPagina } from "@/components/admin/cabecalho-da-pagina"
import { getAdminInventory, getReservasNaoPagas } from "@/server/queries/admin/inventory"
import { agoraDoServidor } from "@/server/agora"
import { InventoryList } from "./inventory-list"
import { ReservasNaoPagas } from "./reservas-nao-pagas"

export const metadata = {
  title: "Estoque",
}

export default async function AdminInventoryPage() {
  const items = await getAdminInventory()
  const reservas = await getReservasNaoPagas(agoraDoServidor())

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-6">
      <CabecalhoDaPagina
        titulo="Estoque"
        descricao="Ajuste as quantidades dos itens físicos (tangíveis). Com quantidade 0, o item aparece como esgotado na montagem e o pedido é recusado. Se um pedido reservar ou devolver material enquanto você edita, salvar é recusado e o campo volta para o número atual."
      />
      <ReservasNaoPagas reservas={reservas} />
      <InventoryList items={items} />
    </div>
  )
}
