/**
 * Se o pedido veio de uma página do próprio site: o navegador sempre manda Origin
 * num POST. Para as rotas que agem com a sessão (as Server Actions já fazem essa
 * conferência sozinhas). Sem Origin, ou de outro host, recusa.
 */
export function mesmaOrigem(request: Request): boolean {
  const origem = request.headers.get("origin")
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host")
  if (!origem || !host) return false
  try {
    return new URL(origem).host === host
  } catch {
    return false
  }
}
