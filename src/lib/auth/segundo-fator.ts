/**
 * Verificação em duas etapas da administração (SEC-18, 2026-12-22;
 * docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md). Só funções puras: a leitura
 * da sessão fica em src/server/auth.ts e no src/proxy.ts.
 *
 * Regras do painel (todas as telas e todas as ações):
 *   - conta com fator verificado e sessão aal2: entra;
 *   - conta com fator verificado e sessão aal1 (só a senha): digita o código
 *     (/login/verificacao);
 *   - conta sem fator: cadastra o primeiro (/login/ativar-verificacao) antes de
 *     usar o painel. Não há bloqueio: a própria sessão com a senha cadastra.
 *
 * No banco, is_admin() só aceita a sessão verificada (aal2) de uma conta de
 * administração (migration 20261228000002): sem fator, a conta não age como
 * administração nem direto na API. O cadastro do fator é no Auth e não depende
 * disso. A senha recente da ativação é defesa a mais na tela: contra sessões
 * antigas, vale o encerramento delas (o Auth recusa o cadastro de fator por
 * sessão encerrada; docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md §3).
 */

export type EstadoDoSegundoFator = "verificado" | "falta_verificar" | "falta_cadastrar"

export const ROTA_DA_VERIFICACAO = "/login/verificacao"
export const ROTA_DA_ATIVACAO = "/login/ativar-verificacao"

/** Onde a sessão precisa ir antes do painel (null: pode entrar). */
export function rotaPendente(estado: EstadoDoSegundoFator): string | null {
  if (estado === "falta_verificar") return ROTA_DA_VERIFICACAO
  if (estado === "falta_cadastrar") return ROTA_DA_ATIVACAO
  return null
}

type FatorLido = { status?: string | null }

export function estadoDoSegundoFator(nivel: string | null, fatores: readonly FatorLido[] | null | undefined): EstadoDoSegundoFator {
  const temFator = (fatores ?? []).some((f) => f.status === "verified")
  if (!temFator) return "falta_cadastrar"
  return nivel === "aal2" ? "verificado" : "falta_verificar"
}

/**
 * As declarações do token de acesso, sem conferir a assinatura: só para um token
 * que o Auth acabou de aceitar (getUser com o mesmo token, em src/server/auth.ts).
 */
export function declaracoesDoToken(token: string): Record<string, unknown> | null {
  const parte = token.split(".")[1]
  if (!parte) return null
  try {
    const base64 = parte.replace(/-/g, "+").replace(/_/g, "/")
    const texto = typeof atob === "function" ? atob(base64) : Buffer.from(base64, "base64").toString("binary")
    const json = JSON.parse(decodeURIComponent(Array.from(texto, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")))
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export function nivelDoToken(token: string): string | null {
  const aal = declaracoesDoToken(token)?.aal
  return typeof aal === "string" ? aal : null
}

/** Minutos desde a entrada com a senha, para o cadastro do PRIMEIRO fator. */
export const SENHA_RECENTE_MINUTOS = 15

/**
 * A sessão entrou com a senha há pouco? O cadastro do primeiro fator pede isso:
 * uma sessão antiga, esquecida noutro aparelho, não cadastra um fator pela tela
 * (precisa entrar de novo com a senha). `amr` é a lista do token: [{ method,
 * timestamp (s) }].
 */
export function entrouComSenhaHaPouco(amr: unknown, agoraMs: number, minutos = SENHA_RECENTE_MINUTOS): boolean {
  if (!Array.isArray(amr)) return false
  const senha = amr
    .filter((m): m is { method: string; timestamp: number } => !!m && typeof m === "object" && (m as { method?: unknown }).method === "password")
    .map((m) => Number(m.timestamp))
    .filter((t) => Number.isFinite(t))
  if (senha.length === 0) return false
  const idade = agoraMs - Math.max(...senha) * 1000
  return idade >= -60_000 && idade <= minutos * 60_000
}
