"use client"

/**
 * Entradas do editor da personalização: o texto digitado fica na tela; só um valor
 * válido vai para a configuração. Inválido: a borda fica vermelha e o editor não
 * deixa salvar (onValidade), em vez de gravar o último valor bom em silêncio.
 * Valor trocado de fora (cópia, descartar): o editor remonta as entradas (key).
 */
import { useId, useState } from "react"
import { lerPreco } from "@/lib/catalogo/preco"
import { cn } from "@/lib/utils"

export const classeEntrada =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"

const reais = (v: number) => v.toFixed(2).replace(".", ",")

export function Rotulado({ rotulo, dica, children, htmlFor }: { rotulo: string; dica?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-semibold text-foreground">{rotulo}</label>
      {children}
      {dica && <p className="mt-1 text-[11px] text-muted-foreground">{dica}</p>}
    </div>
  )
}

/** Preço em reais. `vazioPermitido`: vazio vale undefined (ex.: "usar o preço do material"). */
export function PrecoEntrada({
  rotulo, valor, onChange, onValidade, vazioPermitido = false, placeholder, dica,
}: {
  rotulo: string
  valor: number | undefined
  onChange: (v: number | undefined) => void
  onValidade: (ok: boolean) => void
  vazioPermitido?: boolean
  placeholder?: string
  dica?: string
}) {
  const id = useId()
  const [texto, setTexto] = useState(valor === undefined ? "" : reais(valor))
  const [ok, setOk] = useState(true)
  return (
    <Rotulado rotulo={rotulo} dica={dica} htmlFor={id}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={texto}
          placeholder={placeholder ?? "0,00"}
          aria-invalid={!ok}
          onChange={(e) => {
            const t = e.target.value
            setTexto(t)
            if (vazioPermitido && t.trim() === "") {
              setOk(true); onValidade(true); onChange(undefined)
              return
            }
            const lido = lerPreco(t, { permiteZero: true })
            setOk(lido.ok)
            onValidade(lido.ok)
            if (lido.ok) onChange(lido.valor)
          }}
          onBlur={() => { if (ok && valor !== undefined) setTexto(reais(valor)) }}
          className={cn(classeEntrada, "pl-9", !ok && "border-destructive ring-1 ring-destructive")}
        />
      </div>
      {!ok && <p className="mt-1 text-[11px] font-medium text-destructive">Use só números, com até duas casas (ex.: 2,50).</p>}
    </Rotulado>
  )
}

/** Número inteiro entre `min` e `max`. `vazioPermitido`: vazio vale null (ex.: "sem limite"). */
export function NumeroEntrada({
  rotulo, valor, onChange, onValidade, min, max, vazioPermitido = false, placeholder, dica,
}: {
  rotulo: string
  valor: number | null
  onChange: (v: number | null) => void
  onValidade: (ok: boolean) => void
  min: number
  max: number
  vazioPermitido?: boolean
  placeholder?: string
  dica?: string
}) {
  const id = useId()
  const [texto, setTexto] = useState(valor === null ? "" : String(valor))
  const [ok, setOk] = useState(true)
  return (
    <Rotulado rotulo={rotulo} dica={dica} htmlFor={id}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={texto}
        placeholder={placeholder}
        aria-invalid={!ok}
        onChange={(e) => {
          const t = e.target.value.trim()
          setTexto(e.target.value)
          if (vazioPermitido && t === "") {
            setOk(true); onValidade(true); onChange(null)
            return
          }
          const n = /^\d{1,4}$/.test(t) ? Number(t) : NaN
          const valido = Number.isInteger(n) && n >= min && n <= max
          setOk(valido)
          onValidade(valido)
          if (valido) onChange(n)
        }}
        className={cn(classeEntrada, !ok && "border-destructive ring-1 ring-destructive")}
      />
      {!ok && <p className="mt-1 text-[11px] font-medium text-destructive">Use um número inteiro de {min} a {max}{vazioPermitido ? ", ou deixe vazio" : ""}.</p>}
    </Rotulado>
  )
}

export function Marcador({ rotulo, marcado, onChange, dica, desabilitado }: { rotulo: string; marcado: boolean; onChange: (v: boolean) => void; dica?: string; desabilitado?: boolean }) {
  const id = useId()
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        checked={marcado}
        disabled={desabilitado}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
      />
      <label htmlFor={id} className="text-sm text-foreground">
        {rotulo}
        {dica && <span className="block text-[11px] text-muted-foreground">{dica}</span>}
      </label>
    </div>
  )
}
