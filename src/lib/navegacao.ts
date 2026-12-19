/**
 * Decisões de navegação usadas pelo aviso de saída (onda 1a, achado A): um clique
 * num link troca de página DENTRO do app? Só nesse caso a tela pergunta antes; o
 * resto (nova aba, download, outro site, âncora na mesma página) fica com o
 * navegador, e sair do site ou recarregar continua com o aviso do próprio
 * navegador (beforeunload).
 */
export type Modificadores = { botao: number; meta: boolean; ctrl: boolean; shift: boolean; alt: boolean }

/** Caminho de destino (com busca e âncora) de um link interno que troca de página, ou null. */
export function destinoInterno(
  href: string | null,
  alvo: string | null,
  baixar: boolean,
  mod: Modificadores,
  atual: string
): string | null {
  if (!href || baixar) return null
  if (mod.botao !== 0 || mod.meta || mod.ctrl || mod.shift || mod.alt) return null
  if (alvo && alvo !== "_self") return null
  let url: URL
  let aqui: URL
  try {
    aqui = new URL(atual)
    url = new URL(href, aqui)
  } catch {
    return null
  }
  if (url.origin !== aqui.origin) return null
  if (url.pathname === aqui.pathname && url.search === aqui.search) return null
  return url.pathname + url.search + url.hash
}
