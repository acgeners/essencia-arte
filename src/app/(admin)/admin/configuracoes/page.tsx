import { Settings, User, Bell, Shield, Palette, Database } from "lucide-react"

export const metadata = {
  title: "Configurações | Admin",
}

// As seções ainda não têm tela (LAY-3). Antes eram botões que não faziam nada;
// agora são cartões informativos com "Em breve" e, quando existe, como se faz hoje.
const sections = [
  { label: "Perfil da Loja", desc: "Nome, logo, endereços e redes sociais.", icon: Settings, today: null },
  {
    label: "Pagamentos",
    desc: "Chave PIX e regras de entrada.",
    icon: Database,
    today: "Chave PIX e nome do recebedor nas variáveis da Vercel (PIX_KEY, PIX_MERCHANT_NAME, PIX_MERCHANT_CITY). Entrada fixa de 50%.",
  },
  { label: "Visual e Temas", desc: "Cores da marca, tipografia e logo.", icon: Palette, today: null },
  {
    label: "Notificações",
    desc: "WhatsApp e e-mails automáticos.",
    icon: Bell,
    today: "Ao mudar o status de um pedido, o painel mostra o botão \"Enviar mensagem no WhatsApp\", com a mensagem pronta para o cliente.",
  },
  {
    label: "Usuários e Acessos",
    desc: "Administradores do painel.",
    icon: User,
    today: "Administradores são marcados no Supabase (ver README, \"Administradores\").",
  },
  {
    label: "Segurança",
    desc: "Logs de acesso e backup do banco de dados.",
    icon: Shield,
    today: "Verificação em duas etapas da sua conta (aplicativos autenticadores): Segurança, no menu.",
  },
]

export default function AdminSettingsPage() {
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Configurações</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          As telas de configuração ainda não existem. Abaixo, o que já dá para ajustar e onde.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {sections.map((section) => (
          <div
            key={section.label}
            className="flex items-start gap-4 rounded-[var(--radius-xl)] border border-border bg-card p-5"
          >
            <div className="rounded-[var(--radius-md)] bg-muted p-3 text-muted-foreground">
              <section.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-foreground">{section.label}</h2>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                  Em breve
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{section.desc}</p>
              {section.today && (
                <p className="mt-2 text-xs text-foreground">
                  <span className="font-semibold">Hoje: </span>
                  {section.today}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
