-- Verificação em duas etapas da administração no banco (SEC-18; 2026-12-22;
-- docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md).
--
-- O painel exige o segundo fator (TOTP) de toda conta de administração
-- (src/server/auth.ts, src/proxy.ts e o layout do painel). Só isso não basta: as
-- ações do painel usam o token do usuário com a RLS, e o mesmo token pode ser
-- usado direto na API do banco. Por isso is_admin() passa a exigir aal2 de quem
-- já tem um fator verificado: um token de senha só (aal1) dessa conta, inclusive
-- de uma sessão antiga, deixa de valer como administração em todas as políticas
-- e funções que usam is_admin(), desde o primeiro uso, sem esperar a renovação.
--
-- Conta de administração SEM fator verificado continua aceita com aal1. Exigir
-- aal2 dela não protege nada (quem tem a senha cadastra um fator e chega ao
-- aal2) e travaria a publicação: entre a migration e o app novo, o painel
-- publicado ficaria sem acesso ao banco. É o padrão "só para quem tem fator" da
-- documentação do Supabase (Auth > MFA), aqui dentro de is_admin().
--
-- Reverter: a definição de 20261207000001_s1_acesso_admin.sql (sem a condição do
-- fator), com as mesmas permissões.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT u.raw_app_meta_data ->> 'role' = 'admin'
            AND (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
                 OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors f
                                 WHERE f.user_id = u.id AND f.status = 'verified'))
       FROM auth.users u
      WHERE u.id = auth.uid()),
    false
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
