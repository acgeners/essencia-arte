// Enquanto a página do painel carrega (NAV-2): o menu lateral já aparece.
export default function AdminLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando">
      <div className="h-8 w-48 animate-pulse rounded-[var(--radius-md)] bg-muted" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-[var(--radius-xl)] bg-muted" />
    </div>
  )
}
