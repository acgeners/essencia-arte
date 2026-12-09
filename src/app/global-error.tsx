"use client" // Telas de erro precisam ser Client Components

// Erro no layout raiz: substitui o documento inteiro, então traz o próprio
// <html> e <body> e não depende do CSS do site.
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#FBF6F3", color: "#2A1810", margin: 0 }}>
        <title>Essência & Arte</title>
        <main style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>Não foi possível carregar o site</h1>
          <p style={{ maxWidth: 420, color: "#8A6860" }}>Pode ser uma instabilidade passageira. Tente de novo em instantes.</p>
          <button
            type="button"
            onClick={() => unstable_retry()}
            style={{ marginTop: 12, padding: "10px 24px", borderRadius: 12, border: 0, background: "#BA7A72", color: "#fff", fontSize: 14, cursor: "pointer" }}
          >
            Tentar de novo
          </button>
          {error.digest && <p style={{ marginTop: 24, fontSize: 11, color: "#8A6860" }}>Código do erro: {error.digest}</p>}
        </main>
      </body>
    </html>
  )
}
