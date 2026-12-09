// Enquanto a página da loja carrega (NAV-2): o cabeçalho e o rodapé já
// aparecem, e o conteúdo mostra blocos de espera em vez de travar a navegação.
export default function PublicLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8" aria-busy="true" aria-label="Carregando">
      <div className="h-8 w-56 animate-pulse rounded-[var(--radius-md)] bg-muted" />
      <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded-[var(--radius-md)] bg-muted" />
      <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="space-y-3">
            <div className="aspect-square animate-pulse rounded-[var(--radius-xl)] bg-muted" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )
}
