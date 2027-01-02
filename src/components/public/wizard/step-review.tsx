"use client"

import Image from "next/image"
import { Heart, Sparkles, Award, Gift, Package, Truck, Check, AlertTriangle, Info } from "lucide-react"
import { useCatalog } from "@/components/public/wizard/catalog-context"
import { calculatePrice } from "@/lib/pricing/calculate"
import { productionDays } from "@/lib/pricing/deadlines"
import { useWizardStore } from "@/stores/wizard-store"
import { formatBRL } from "@/lib/format"
import { avaliarPeca, linhasDoResumo } from "@/lib/montagem/peca"

const TRUST_ITEMS = [
  { icon: Heart, label: "Feito", strong: "com amor" },
  { icon: Sparkles, label: "Personalizado", strong: "do seu jeito" },
  { icon: Award, label: "Materiais", strong: "de qualidade" },
  { icon: Gift, label: "Pronto", strong: "para presentear" },
]

export function StepReview() {
  const catalog = useCatalog()
  const state = useWizardStore()
  const pricing = calculatePrice(state, catalog)
  const production = productionDays(state, catalog)

  const product = catalog.products.find((p) => p.id === state.productId)
  const productName = product?.name ?? "—"
  const productImage = product?.images?.[0] ?? null
  // Bloco F: a ficha e a conferência vêm da configuração do produto (motor).
  const avaliacao = avaliarPeca(state, catalog, { conferirEstoque: true })
  const ficha = avaliacao.ok ? linhasDoResumo(avaliacao) : []
  const textos = avaliacao.ok ? ficha.filter((l) => avaliacao.config.campos.find((c) => c.id === l.campo)?.tipo === "texto") : []
  const pendencias = avaliacao.ok ? avaliacao.problemas : []
  // O sistema não confere a escrita: com texto, a lista lembra de conferir, sem marcar
  // como feito. Pendente tem outro ícone, e não só outra cor.
  const checklist: { label: string; estado: "ok" | "pendente" | "lembrete" }[] = [
    ...(textos.length > 0 ? [{ label: "Confira a escrita dos textos", estado: "lembrete" as const }] : []),
    { label: avaliacao.ok && pendencias.length === 0 ? "Personalização completa" : "Personalização incompleta", estado: avaliacao.ok && pendencias.length === 0 ? "ok" : "pendente" },
    { label: "Valor da peça", estado: pricing.total > 0 ? "ok" : "pendente" },
  ]

  return (
    <div className="space-y-6">
      {/* Hero celebrativo */}
      <section className="rounded-[var(--radius-xl)] border border-border bg-gradient-to-br from-primary/5 via-card to-card px-4 py-4 text-center">
        <h2 className="font-display text-lg font-semibold text-foreground sm:text-xl">
          Sua peça está ganhando forma
          <Sparkles className="ml-1.5 inline h-4 w-4 text-primary" />
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Confira cada detalhe do seu pedido
        </p>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {TRUST_ITEMS.map((item) => (
            <div key={item.strong} className="flex flex-col items-center gap-1.5 rounded-[var(--radius-lg)] bg-card/60 py-2 px-1">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                <item.icon className="h-4 w-4 text-primary" />
              </span>
              <span className="text-[10px] leading-tight text-muted-foreground">
                {item.label}
                <br />
                <span className="font-semibold text-foreground">{item.strong}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Visualização ilustrativa */}
        <section className="rounded-[var(--radius-xl)] border border-border bg-card p-5 lg:col-span-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
            Visualização da sua peça <span className="font-normal text-muted-foreground">(ilustrativa)</span>
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr]">
            <div className="relative aspect-square overflow-hidden rounded-[var(--radius-lg)] bg-muted/50">
              {productImage ? (
                <Image
                  src={productImage}
                  alt={productName}
                  fill
                  sizes="160px"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Package className="h-16 w-16 text-muted-foreground/40" />
                </div>
              )}
            </div>
            <dl className="space-y-1.5 text-sm">
              <FichaRow label="Modelo" value={productName} />
              {ficha.map((l) => (
                <FichaRow key={l.campo} label={l.rotulo} value={l.detalhe} />
              ))}
            </dl>
          </div>
          <p className="mt-3 text-[10px] italic text-muted-foreground">
            *Imagem ilustrativa. Pode haver pequenas variações.
          </p>
        </section>

        {/* Prazos: a entrega é escolhida na sacola, uma vez para a compra (COE-13) */}
        <section className="rounded-[var(--radius-xl)] border border-border bg-card p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
            Prazos
          </h3>
          <ol className="mt-4 space-y-3">
            <TimelineStep
              icon={Package}
              title="Produção"
              detail={`${production.min} a ${production.max} dias úteis`}
              highlight
            />
            <TimelineStep
              icon={Truck}
              title="Entrega"
              detail="Você escolhe na sacola, ao finalizar. Um frete só para todas as peças."
            />
          </ol>
        </section>
      </div>

      {/* Confira antes de finalizar */}
      <section className="rounded-[var(--radius-xl)] border border-border bg-card p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
          Confira antes de finalizar
        </h3>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {checklist.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-sm" data-estado={c.estado}>
              <span
                aria-hidden
                className={
                  c.estado === "ok"
                    ? "flex h-5 w-5 items-center justify-center rounded-full bg-success/15 text-success"
                    : c.estado === "pendente"
                    ? "flex h-5 w-5 items-center justify-center rounded-full bg-warning/20 text-warning"
                    : "flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary"
                }
              >
                {c.estado === "ok" ? <Check className="h-3 w-3" /> : c.estado === "pendente" ? <AlertTriangle className="h-3 w-3" /> : <Info className="h-3 w-3" />}
              </span>
              <span className="text-foreground">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">
          Valor da peça: <span className="font-semibold text-foreground">{formatBRL(pricing.total)}</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Entrega, frete e entrada (50%) você confere na sacola, antes de pagar.
        </p>
      </section>
    </div>
  )
}

function FichaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/50 py-1 last:border-0">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  )
}

function TimelineStep({
  icon: Icon,
  title,
  detail,
  highlight,
}: {
  icon: React.ElementType
  title: string
  detail: string
  highlight?: boolean
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={
          highlight
            ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            : "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
        }
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
    </li>
  )
}
