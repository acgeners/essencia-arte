import { Zap, MessageSquare, Send, Globe, Share2 } from "lucide-react"

export const metadata = {
  title: "Integrações | Admin",
}

// Nenhuma integração está ligada (LAY-3). Antes, a página mostrava status
// inventados ("WhatsApp Business: Conectado", "Melhor Envio: Aguardando").
const apps = [
  {
    name: "WhatsApp",
    status: "Manual",
    desc: "Sem envio automático: ao mudar o status de um pedido, o botão \"Enviar mensagem no WhatsApp\" abre a conversa com a mensagem pronta, e você envia.",
    icon: MessageSquare,
  },
  { name: "Google Analytics", status: "Em breve", desc: "Acompanhamento de acessos e funil.", icon: Globe },
  { name: "Facebook/Instagram", status: "Em breve", desc: "Catálogo de produtos integrado.", icon: Share2 },
  {
    name: "Melhor Envio",
    status: "Em breve",
    desc: "Cálculo de frete e etiquetas. Hoje o frete dos Correios vem de uma tabela própria por CEP e estado.",
    icon: Send,
  },
  { name: "Webhook", status: "Em breve", desc: "Envio de dados para ferramentas externas.", icon: Zap },
]

export default function AdminIntegrationsPage() {
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Integrações</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Nenhuma integração externa está ligada ainda.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {apps.map((app) => (
          <div
            key={app.name}
            className="flex items-start justify-between gap-4 rounded-[var(--radius-xl)] border border-border bg-card p-5"
          >
            <div className="flex min-w-0 items-start gap-4">
              <div className="rounded-[var(--radius-md)] bg-muted p-3 text-muted-foreground">
                <app.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold text-foreground">{app.name}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{app.desc}</p>
              </div>
            </div>
            <span
              className={
                app.status === "Manual"
                  ? "shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold uppercase text-primary"
                  : "shrink-0 rounded-full bg-muted px-2 py-1 text-[10px] font-bold uppercase text-muted-foreground"
              }
            >
              {app.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
