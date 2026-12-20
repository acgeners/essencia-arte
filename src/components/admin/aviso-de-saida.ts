"use client"

/**
 * Aviso de saída com alterações não salvas (onda 1a, achado A: falha funcional).
 *
 * [F] Os links do painel trocam de página sem descarregá-la, então o aviso do
 * navegador (beforeunload) não dispara, e o rascunho se perdia sem pergunta. Com
 * `ativo`, este gancho:
 *   1. intercepta o clique em qualquer link interno (barra lateral, "Produtos",
 *      etc.) antes do Next (captura na janela) e pergunta pela janela própria;
 *   2. põe uma entrada-sentinela no histórico (mesmo endereço, mesmo estado do Next)
 *      e mantém a página SEMPRE nela: o "Voltar" do navegador cai na entrada
 *      original, que é este mesmo editor, e a tela volta na hora para a sentinela e
 *      pergunta. Saindo, o histórico segue para a página anterior;
 *   3. mantém o aviso do navegador para fechar a aba, recarregar ou sair do site
 *      (nenhum navegador permite janela própria nesse caso).
 * Ao deixar de estar ativo (salvou ou descartou), a sentinela sai do histórico.
 *
 * [F] Por que voltar na hora para a sentinela (revisão antes do merge): o Next trata
 * o `popstate` ANTES deste gancho (no próprio `window`, o Chromium chama os ouvintes
 * na ordem de registro, e o do Next vem primeiro), então não dá para impedi-lo. O
 * que se garante é que ele só veja entradas deste mesmo editor (sentinela ou
 * original), que ele restaura sem mudar nada. Antes, um 2º Voltar com a pergunta
 * aberta levava o Next para a página anterior e o rascunho se perdia.
 *
 * Devolve `recarregar`: recarrega a página SEM a sentinela (ela sai antes).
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
    const urlDaPagina = window.location.href
    // O estado do Next desta página vai junto: com ele (`__NA`), o Next não re-renderiza
    // no pushState, e restaurar a sentinela é restaurar este mesmo editor.
    const estadoDaPagina = (window.history.state ?? {}) as Record<string, unknown>
    window.history.pushState({ ...estadoDaPagina, __avisoDeSaida: true }, "", urlDaPagina)

    /** A entrada atual é a sentinela (fora do instante entre um Voltar e a correção). */
    let naSentinela = true
    /** Travessias desta tela para voltar à sentinela, ainda por chegar. */
    let corrigindo = 0
    let ligado = true
    let decidindo = false

    async function decidir(sair: () => void) {
      if (decidindo) return
      decidindo = true
      const pode = await pedir()
      decidindo = false
      if (pode) sair()
    }
    /** Volta `passos` entradas; as intermediárias são deste editor (o Next as restaura sem mudar nada). */
    function voltar(passos: number) {
      if (passos > 1) {
        const intermediaria = () => {
          window.removeEventListener("popstate", intermediaria, true)
          voltar(passos - 1)
        }
        window.addEventListener("popstate", intermediaria, true)
      }
      window.history.back()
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
      // Antes do Next (captura na janela, antes da raiz do React): a troca só acontece se confirmar.
      e.preventDefault()
      e.stopPropagation()
      void decidir(() => {
        desligar()
        // Na sentinela (sempre, fora do instante de correção), o destino toma o lugar dela.
        if (naSentinela) router.replace(destino)
        else router.push(destino)
      })
    }
    const aoVoltar = () => {
      if (corrigindo > 0) {
        // Chegou de volta à sentinela (correção desta tela).
        corrigindo--
        naSentinela = true
        return
      }
      if (window.location.href !== urlDaPagina) {
        // Outra página (ex.: salto de vários passos pelo menu do histórico): o Next já a
        // está mostrando; não há o que corrigir aqui (ver as limitações).
        desligar()
        return
      }
      // Um Voltar: saiu da sentinela para a entrada original (este mesmo editor). Volta
      // na hora para a sentinela, para um 2º Voltar também cair aqui, e pergunta (uma vez
      // só, mesmo com vários Voltar ou com a pergunta de um link já aberta).
      naSentinela = false
      corrigindo++
      window.history.go(1)
      void decidir(() => {
        desligar()
        // Da sentinela: a entrada original (este editor) e a página anterior.
        voltar(naSentinela ? 2 : 1)
      })
    }

    window.addEventListener("beforeunload", antesDeDescarregar)
    window.addEventListener("click", aoClicar, true)
    window.addEventListener("popstate", aoVoltar, true)
    // Recarregar de propósito: primeiro tira a sentinela, depois recarrega.
    recarregarRef.current = () => {
      const tirar = naSentinela
      desligar()
      if (!tirar) return window.location.reload()
      const depoisDeVoltar = () => {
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
      // Salvou ou descartou: tira a sentinela, se ainda está nela (mesmo endereço). Se o
      // editor saiu da tela por uma navegação, o endereço já é outro e nada se mexe.
      if (estava && naSentinela && window.location.href === urlDaPagina) window.history.back()
    }
  }, [ativo, router, liberado])

  return useCallback(() => recarregarRef.current(), [])
}
