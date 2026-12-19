"use client"

/**
 * Aviso de saída com alterações não salvas (onda 1a, achado A: falha funcional).
 *
 * [F] Os links do painel trocam de página sem descarregá-la, então o aviso do
 * navegador (beforeunload) não dispara, e o rascunho se perdia sem pergunta. Com
 * `ativo`, este gancho:
 *   1. intercepta o clique em qualquer link interno (barra lateral, "Produtos",
 *      etc.) antes do Next e pergunta pela janela própria;
 *   2. põe uma entrada-sentinela no histórico (mesmo endereço): o "Voltar" do
 *      navegador cai nela sem sair da página, e a tela pergunta. Ficando, a
 *      sentinela volta; saindo, o histórico segue para a página anterior;
 *   3. mantém o aviso do navegador para fechar a aba, recarregar ou sair do site
 *      (nenhum navegador permite janela própria nesse caso).
 * Ao deixar de estar ativo (salvou ou descartou), a sentinela sai do histórico.
 *
 * Devolve `recarregar`: recarrega a página SEM a sentinela (ela sai antes). Recarregar
 * direto deixava a sentinela no histórico, e era preciso um "Voltar" a mais.
 *
 * O Next (16.5) aceita pushState externo e copia o próprio estado para a entrada
 * nova (app-router.js). Como ele pode reescrever o estado da entrada atual (num
 * refresh), a presença da sentinela é guardada aqui, e não no estado da entrada.
 */
import { useCallback, useEffect, useEffectEvent, useRef, type RefObject } from "react"
import { useRouter } from "next/navigation"
import { destinoInterno } from "@/lib/navegacao"

export function useAvisoDeSaida(
  ativo: boolean,
  /** Pergunta se pode sair (a janela própria); true = sair sem salvar. */
  perguntar: () => Promise<boolean>,
  /** Saída de propósito (ex.: recarregar para ver a versão atual): sem pergunta. */
  liberado?: RefObject<boolean>
) {
  const router = useRouter()
  const pedir = useEffectEvent(() => perguntar())
  const recarregarRef = useRef<() => void>(() => window.location.reload())

  useEffect(() => {
    if (!ativo) return
    const porSentinela = () => window.history.pushState({ __avisoDeSaida: true }, "", window.location.href)
    porSentinela()
    /** A entrada atual do histórico é a sentinela que este efeito pôs. */
    let emSentinela = true
    let ligado = true
    let decidindo = false

    async function decidir(sair: () => void, ficar?: () => void) {
      if (decidindo) return
      decidindo = true
      const pode = await pedir()
      decidindo = false
      if (pode) sair()
      else ficar?.()
    }

    const antesDeDescarregar = (e: BeforeUnloadEvent) => {
      if (!liberado?.current) e.preventDefault()
    }
    const aoClicar = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a) return
      const destino = destinoInterno(
        a.getAttribute("href"),
        a.getAttribute("target"),
        a.hasAttribute("download"),
        { botao: e.button, meta: e.metaKey, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey },
        window.location.href
      )
      if (!destino) return
      // Antes do Next (captura na janela): a troca de página só acontece se confirmar.
      e.preventDefault()
      e.stopPropagation()
      void decidir(() => {
        const naSentinela = emSentinela
        desligar()
        // Na sentinela, o destino toma o lugar dela: o histórico fica como sem o aviso.
        if (naSentinela) router.replace(destino)
        else router.push(destino)
      })
    }
    const aoVoltar = (e: PopStateEvent) => {
      // A troca de entrada é sempre dentro desta página (mesmo endereço): o Next não precisa vê-la.
      e.stopImmediatePropagation()
      if (!emSentinela) {
        // Avançou de volta para a sentinela enquanto a pergunta estava aberta.
        emSentinela = true
        return
      }
      emSentinela = false
      void decidir(
        () => {
          desligar()
          window.history.back()
        },
        () => {
          if (!emSentinela) {
            porSentinela()
            emSentinela = true
          }
        }
      )
    }

    window.addEventListener("beforeunload", antesDeDescarregar)
    window.addEventListener("click", aoClicar, true)
    window.addEventListener("popstate", aoVoltar, true)
    // Recarregar de propósito: primeiro tira a sentinela (volta para a entrada original,
    // sem o Next ver), depois recarrega. Sem a sentinela, recarrega direto.
    recarregarRef.current = () => {
      const naSentinela = emSentinela
      desligar()
      if (!naSentinela) return window.location.reload()
      const depoisDeVoltar = (ev: PopStateEvent) => {
        ev.stopImmediatePropagation()
        window.removeEventListener("popstate", depoisDeVoltar, true)
        window.location.reload()
      }
      window.addEventListener("popstate", depoisDeVoltar, true)
      window.history.back()
    }
    function desligar() {
      if (!ligado) return
      ligado = false
      window.removeEventListener("beforeunload", antesDeDescarregar)
      window.removeEventListener("click", aoClicar, true)
      window.removeEventListener("popstate", aoVoltar, true)
    }
    return () => {
      const estava = ligado
      desligar()
      recarregarRef.current = () => window.location.reload()
      // Salvou ou descartou: tira a sentinela, se ela ainda é a entrada atual. A volta
      // cai na própria página (mesmo endereço); o Next não precisa vê-la.
      if (estava && emSentinela) {
        const engolir = (ev: PopStateEvent) => {
          ev.stopImmediatePropagation()
          window.removeEventListener("popstate", engolir, true)
        }
        window.addEventListener("popstate", engolir, true)
        window.history.back()
      }
    }
  }, [ativo, router, liberado])

  return useCallback(() => recarregarRef.current(), [])
}
