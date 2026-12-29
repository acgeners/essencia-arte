/**
 * As ilustrações dos cartões de estilo. No protótipo, os cartões mostravam
 * resultados reais da prova de conceito; no painel, seriam fotos derivadas do
 * catálogo gravadas num repositório público (§5.6, "decisões que ficam para a
 * implementação"). As ilustrações mostram a ideia de cada estilo sem foto nenhuma,
 * e os de fundo seguem a cor da paleta escolhida.
 */
import type { Modo } from "@/lib/ia/fotos/presets"

function Peca() {
  return (
    <g transform="rotate(-28 50 52)">
      <ellipse cx="52" cy="80" rx="20" ry="4" fill="rgba(42,24,16,0.16)" />
      <circle cx="50" cy="20" r="7" fill="#f0b6cf" />
      <rect x="44" y="27" width="12" height="44" rx="6" fill="#e48fb4" />
      <rect x="47" y="31" width="2.4" height="34" rx="1.2" fill="rgba(255,255,255,0.55)" />
      <path d="M44.5 69 L55.5 69 L50 80 Z" fill="#d9d4cf" />
    </g>
  )
}

export function IlustracaoDoEstilo({ modo, cor }: { modo: Modo; cor: string }) {
  const id = `fundo-${modo}`
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true" focusable="false">
      <defs>
        {modo === "aprimorar" ? (
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8f7b6b" />
            <stop offset="1" stopColor="#5f5046" />
          </linearGradient>
        ) : (
          <radialGradient id={id} cx="0.5" cy="0.42" r="0.75">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor={cor} />
          </radialGradient>
        )}
      </defs>
      <rect width="100" height="100" fill={`url(#${id})`} />
      {modo === "aprimorar" && <rect y="70" width="100" height="30" fill="rgba(40,30,20,0.28)" />}
      {modo === "decorativo" && (
        <g>
          <ellipse cx="14" cy="88" rx="24" ry="9" fill="rgba(196,176,146,0.55)" transform="rotate(-12 14 88)" />
          <path d="M80 30 C 86 22, 92 20, 96 14" stroke="#9aa88b" strokeWidth="1.6" fill="none" />
          {[[86, 24], [91, 18], [82, 31], [94, 26]].map(([x, y]) => (
            <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="3.2" ry="1.8" fill="#b7c2a6" transform={`rotate(-35 ${x} ${y})`} />
          ))}
        </g>
      )}
      <Peca />
    </svg>
  )
}
