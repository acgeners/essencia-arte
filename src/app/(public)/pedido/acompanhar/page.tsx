import type { Metadata } from "next"
import { OrderTracking } from "@/components/public/order-tracking"

export const metadata: Metadata = {
  title: "Acompanhar Pedido",
  description: "Acompanhe o status do seu pedido personalizado pelo código.",
}

export default function OrderTrackingPage() {
  return (
    <div className="min-h-screen bg-background">
      <OrderTracking />
    </div>
  )
}
