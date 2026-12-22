/** Mensagens das telas do segundo fator (SEC-18), pelo código de erro do Auth. */
export function mensagemDoSegundoFator(erro: { code?: string; message?: string } | null | undefined): string {
  switch (erro?.code) {
    case "mfa_verification_failed":
    case "mfa_challenge_expired":
      return "Código incorreto ou vencido. Confira se a hora do aparelho está certa e digite o código que aparece agora."
    case "insufficient_aal":
      return "Esta mudança pede o código do aplicativo nesta sessão. Saia e entre de novo, com o código."
    case "mfa_factor_name_conflict":
      return "Já existe um aplicativo com este nome. Recarregue a página e tente de novo."
    case "too_many_enrolled_mfa_factors":
      return "A conta já tem o máximo de aplicativos cadastrados. Remova um antes de cadastrar outro."
    case "mfa_totp_enroll_not_enabled":
    case "mfa_totp_verify_not_enabled":
      return "A verificação em duas etapas está desligada no Supabase deste ambiente. Avise a responsável técnica."
    default:
      return erro?.code
        ? `Não deu para concluir (${erro.code}). Tente de novo.`
        : "Falha de comunicação: não deu para concluir. Tente de novo."
  }
}

/** Seis dígitos, sem espaços. */
export const ehCodigo = (t: string) => /^\d{6}$/.test(t)
