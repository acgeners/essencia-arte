import { getAdminInventory, getReservasNaoPagas } from "@/server/queries/admin/inventory"
import { agoraDoServidor } from "@/server/agora"
import { InventoryList } from "./inventory-list"
import { ReservasNaoPagas } from "./reservas-nao-pagas"

export const metadata = {
  title: "Controle de Estoque | Admin",
}

export default async function AdminInventoryPage() {
  const items = await getAdminInventory()
  const reservas = await getReservasNaoPagas(agoraDoServidor())

  return (
    <div className="mx-auto max-w-5xl p-0 sm:p-6">
      <ReservasNaoPagas reservas={reservas} />
      <InventoryList items={items} />
    </div>
  )
}
