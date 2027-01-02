"use client"

import { useEffect, useRef, useState } from "react"
import { formatBRL } from "@/lib/format"

interface Point {
  date: string
  value: number
}

export function RevenueChart({ data }: { data: Point[] }) {
  // O desenho usa a largura real do contêiner (1 unidade = 1 px; etapa 5, entrega 4). Antes,
  // o SVG de 640 unidades encolhia com a tela, e os rótulos de 9 e 10 unidades chegavam a
  // cerca de 4 px no celular. Até a medição (e no servidor), vale a largura de referência.
  const caixa = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const medir = () => setW(Math.max(280, Math.round(el.getBoundingClientRect().width)))
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  if (data.length === 0) return null

  const H = 200
  const PADX = 16
  const PADESQ = 88
  const PADY = 20
  // Sem vendas no período, todos os valores são 0: usa uma escala mínima para
  // as marcas do eixo não ficarem empilhadas no zero.
  const max = Math.max(...data.map((d) => d.value)) * 1.15 || 100
  const min = 0

  const x = (i: number) => PADESQ + (i * (W - PADESQ - PADX)) / Math.max(1, data.length - 1)
  // Rótulos das datas com 12 px: com pouco espaço entre eles, um sim, outro não (e o último).
  const passo = (W - PADESQ - PADX) / Math.max(1, data.length - 1)
  const mostraData = (i: number) => passo >= 44 || i % 2 === 0 || i === data.length - 1
  const y = (v: number) =>
    H - PADY - ((v - min) / (max - min || 1)) * (H - PADY * 2)

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(d.value)}`).join(" ")
  const area = `${line} L ${x(data.length - 1)} ${H - PADY} L ${x(0)} ${H - PADY} Z`

  const yTicks = 4
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => {
    const v = (max / yTicks) * i
    return { v, y: y(v) }
  })

  return (
    <div ref={caixa} className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[200px] w-full" role="img" aria-label={`Vendas por dia: ${data.map((d) => `${d.date}, ${formatBRL(d.value)}`).join("; ")}`}>
        <defs>
          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" className="text-primary" stopOpacity="0.25" />
            <stop offset="100%" stopColor="currentColor" className="text-primary" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* y grid + labels */}
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={PADESQ}
              x2={W - PADX}
              y1={t.y}
              y2={t.y}
              className="stroke-border"
              strokeDasharray="3 4"
            />
            <text
              x={PADESQ - 6}
              y={t.y + 4}
              textAnchor="end"
              className="fill-muted-foreground text-xs"
            >
              {formatBRL(t.v).replace("R$ ", "R$ ")}
            </text>
          </g>
        ))}

        {/* area */}
        <path d={area} fill="url(#revGrad)" />
        {/* line */}
        <path d={line} fill="none" className="stroke-primary" strokeWidth="2" />

        {/* dots + x labels */}
        {data.map((d, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(d.value)} r={3.5} className="fill-primary" />
            {mostraData(i) && (
              <text
                x={x(i)}
                y={H - 4}
                textAnchor="middle"
                className="fill-muted-foreground text-xs"
              >
                {d.date}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}
