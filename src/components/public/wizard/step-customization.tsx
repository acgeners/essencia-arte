"use client"

import { useWizardStore } from "@/stores/wizard-store"
import { useCatalog } from "@/components/public/wizard/catalog-context"
import { CamposDaPersonalizacao } from "@/components/public/wizard/campos-personalizacao"
import { formatoConhecido } from "@/lib/montagem/motor"
import { opcoesDoCatalogo, PRODUTO_INDISPONIVEL } from "@/lib/montagem/peca"
import { useTentativa } from "@/components/public/wizard/tentativa-context"

/**
 * Passo "Personalização" (bloco F): os campos vêm da configuração do produto
 * (products.personalizacao), não do código. Cores, glitter, cor do tassel, nome e
 * adicionais são campos como os outros; cada produto tem os seus.
 */
export function StepCustomization() {
  const { productId, respostas, setRespostas } = useWizardStore()
  const catalog = useCatalog()
  const produto = catalog.products.find((p) => p.id === productId)
  const config = produto?.personalizacao
  const tentou = useTentativa()

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground">Personalização</h2>
        <p className="mt-1 text-sm text-muted-foreground">Configure as cores e detalhes da sua peça</p>
      </div>
      {!produto || !formatoConhecido(config) ? (
        <p className="text-sm text-muted-foreground" data-testid="produto-indisponivel">{PRODUTO_INDISPONIVEL}</p>
      ) : config.campos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta peça não tem personalização: siga para o resumo.</p>
      ) : (
        <CamposDaPersonalizacao
          config={config}
          produtoId={produto.id}
          opcoes={opcoesDoCatalogo(catalog)}
          respostas={respostas ?? {}}
          onChange={setRespostas}
          mostrarPendencias={tentou}
        />
      )}
    </div>
  )
}
