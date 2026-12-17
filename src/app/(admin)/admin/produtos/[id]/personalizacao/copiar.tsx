"use client"

import { useState } from "react"
import { X } from "lucide-react"
import { NOMES_DA_BIBLIOTECA, tiposUsados } from "@/lib/montagem/editor"
import type { ProdutoParaCopia } from "@/server/queries/admin/personalizacao"
import { classeEntrada } from "./entradas"

/** Escolhe o produto de onde copiar a personalização (D3: produto novo começa vazio, com cópia). */
export function DialogoDeCopia({ produtos, onCopiar, onFechar }: { produtos: ProdutoParaCopia[]; onCopiar: (p: ProdutoParaCopia) => void; onFechar: () => void }) {
  const comCampos = produtos.filter((p) => (p.personalizacao?.campos?.length ?? 0) > 0)
  const [id, setId] = useState(comCampos[0]?.id ?? "")
  const escolhido = comCampos.find((p) => p.id === id)
  const tipos = escolhido ? [...tiposUsados(escolhido.personalizacao)].map((t) => NOMES_DA_BIBLIOTECA[t].plural.toLowerCase()) : []
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Copiar de outro produto">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">Copiar de outro produto</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>
        {comCampos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum outro produto tem personalização para copiar.</p>
        ) : (
          <>
            <label htmlFor="copiar-de" className="mb-1 block text-xs font-semibold text-foreground">Produto</label>
            <select id="copiar-de" value={id} onChange={(e) => setId(e.target.value)} className={classeEntrada}>
              {comCampos.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.personalizacao.campos.length} campo{p.personalizacao.campos.length === 1 ? "" : "s"})</option>)}
            </select>
            {escolhido && (
              <div className="mt-3 space-y-1 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                <p><strong className="text-foreground">Substitui</strong> os campos deste produto por: {escolhido.personalizacao.campos.map((c) => c.rotulo).join(", ")}.</p>
                {tipos.length > 0 && <p>As opções marcadas de {tipos.join(", ")} também passam a ser as de {escolhido.name}.</p>}
                <p>Nada é gravado até você clicar em Salvar.</p>
              </div>
            )}
          </>
        )}
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={onFechar} className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted">Cancelar</button>
          <button type="button" disabled={!escolhido} onClick={() => escolhido && onCopiar(escolhido)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
            Copiar
          </button>
        </div>
      </div>
    </div>
  )
}
