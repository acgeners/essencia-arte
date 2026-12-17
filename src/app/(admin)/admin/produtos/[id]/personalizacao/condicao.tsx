"use client"

/**
 * Condição de um campo ou de uma opção de lista (§5.3): só sobre um campo ANTERIOR,
 * com os quatro operadores. Nas opções citadas, só as que o produto oferece
 * (vinculadas: o banco exige o vínculo enquanto a condição existir).
 */
import { useId } from "react"
import type { Campo, Condicao, Operador } from "@/lib/montagem/configuracao"
import type { OpcaoDoPainel } from "@/lib/montagem/editor"
import { classeEntrada } from "./entradas"

const OPERADORES_DE_ESCOLHA: { valor: Operador; rotulo: string }[] = [
  { valor: "preenchido", rotulo: "tiver alguma opção escolhida" },
  { valor: "vazio", rotulo: "estiver sem escolha" },
  { valor: "inclui", rotulo: "incluir alguma destas opções" },
  { valor: "nao_inclui", rotulo: "não incluir nenhuma destas opções" },
]
const OPERADORES_DE_TEXTO: { valor: Operador; rotulo: string }[] = [
  { valor: "preenchido", rotulo: "estiver preenchido" },
  { valor: "vazio", rotulo: "estiver vazio" },
]

/** As opções que uma condição pode citar num campo de escolha. */
export function opcoesCitaveis(campo: Campo, opcoes: OpcaoDoPainel[], vinculos: ReadonlySet<string>): { id: string; rotulo: string; inativa: boolean }[] {
  if (campo.tipo !== "escolha") return []
  if ("lista" in campo.origem) {
    return campo.origem.lista.map((e) => ({
      id: e.id,
      rotulo: e.rotulo ?? opcoes.find((o) => o.id === e.material)?.name ?? "(sem nome)",
      inativa: !e.ativo,
    }))
  }
  const tipo = campo.origem.biblioteca
  return opcoes.filter((o) => o.type === tipo && vinculos.has(o.id)).map((o) => ({ id: o.id, rotulo: o.name, inativa: !o.is_active }))
}

export function EditorDeCondicao({
  anteriores, valor, onChange, opcoes, vinculos, quem,
}: {
  /** Campos que vêm antes (os únicos que a condição pode citar). */
  anteriores: Campo[]
  valor: Condicao | undefined
  onChange: (c: Condicao | undefined) => void
  opcoes: OpcaoDoPainel[]
  vinculos: ReadonlySet<string>
  /** "este campo" ou "esta opção". */
  quem: string
}) {
  const id = useId()
  if (anteriores.length === 0) {
    return <p className="text-[11px] text-muted-foreground">Condição: só dá para depender de um campo que vem antes. Este é o primeiro.</p>
  }
  const ref = valor ? anteriores.find((c) => c.id === valor.campo) : undefined
  const operadores = ref?.tipo === "texto" ? OPERADORES_DE_TEXTO : OPERADORES_DE_ESCOLHA
  const citaveis = ref ? opcoesCitaveis(ref, opcoes, vinculos) : []
  const precisaDeOpcoes = valor?.operador === "inclui" || valor?.operador === "nao_inclui"

  return (
    <div className="space-y-2 rounded-md border border-dashed border-border p-3" data-testid="editor-condicao">
      <div className="flex items-start gap-2">
        <input
          id={id}
          type="checkbox"
          checked={!!valor}
          onChange={(e) => onChange(e.target.checked ? { campo: anteriores[anteriores.length - 1]!.id, operador: "preenchido" } : undefined)}
          className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
        />
        <label htmlFor={id} className="text-sm text-foreground">
          Mostrar {quem} só quando outro campo tiver uma resposta
          <span className="block text-[11px] text-muted-foreground">Sem isso, aparece sempre.</span>
        </label>
      </div>
      {valor && (
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            aria-label="Campo da condição"
            value={valor.campo}
            onChange={(e) => onChange({ campo: e.target.value, operador: "preenchido" })}
            className={classeEntrada}
          >
            {!ref && <option value={valor.campo}>(campo removido ou fora de ordem)</option>}
            {anteriores.map((c) => (
              <option key={c.id} value={c.id}>Quando &quot;{c.rotulo || "sem nome"}&quot;</option>
            ))}
          </select>
          <select
            aria-label="Como testar"
            value={valor.operador}
            onChange={(e) => {
              const operador = e.target.value as Operador
              onChange(operador === "inclui" || operador === "nao_inclui"
                ? { campo: valor.campo, operador, escolhas: (valor.escolhas ?? []).filter((x) => citaveis.some((c) => c.id === x)) }
                : { campo: valor.campo, operador })
            }}
            className={classeEntrada}
          >
            {operadores.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
          {precisaDeOpcoes && (
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-[11px] text-muted-foreground">Opções:</legend>
              {citaveis.length === 0 ? (
                <p className="text-[11px] text-destructive">Este campo não tem opções marcadas para o produto.</p>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {citaveis.map((o) => (
                    <label key={o.id} className="flex items-center gap-1.5 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={(valor.escolhas ?? []).includes(o.id)}
                        onChange={(e) => {
                          const atual = valor.escolhas ?? []
                          onChange({ ...valor, escolhas: e.target.checked ? [...atual, o.id] : atual.filter((x) => x !== o.id) })
                        }}
                        className="h-3.5 w-3.5 rounded border-input"
                      />
                      {o.rotulo}{o.inativa && <span className="text-muted-foreground"> (desativada)</span>}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}
        </div>
      )}
    </div>
  )
}
