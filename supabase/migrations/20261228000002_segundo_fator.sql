-- Verificação em duas etapas da administração no banco (SEC-18; 2026-12-22;
-- docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md).
--
-- O painel exige o segundo fator (TOTP) de toda conta de administração
-- (src/server/auth.ts, src/proxy.ts e o layout do painel). Só isso não basta: as
-- ações do painel usam o token do usuário com a RLS, e o mesmo token pode ser
-- usado direto na API do banco. Por isso is_admin() passa a exigir a sessão
-- verificada (aal2) de toda conta de administração, em todas as políticas e
-- funções que a usam:
--   - um token só de senha (aal1) não vale como administração, nem o de uma
--     sessão já encerrada que ainda não expirou (o PostgREST só confere a
--     assinatura do token);
--   - remover o último fator não devolve o acesso só com a senha: sem fator, a
--     conta não age como administração até cadastrar um de novo.
-- O cadastro do primeiro fator e a recuperação de acesso não dependem desta
-- função: o cadastro é feito no Auth, com a sessão da senha, e o painel leva a
-- conta sem fator à ativação (src/lib/auth/segundo-fator.ts).
--
-- Publicação: depois de encerrar as sessões das contas de administração e logo
-- antes do deploy do app (procedimento, §4). Entre esta migration e a ativação do
-- fator, nenhuma conta age como administração no banco (o app anterior não pede
-- o código).
--
-- Reverter: a definição de 20261207000001_s1_acesso_admin.sql (sem a condição do
-- nível), com as mesmas permissões.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT u.raw_app_meta_data ->> 'role' = 'admin' AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
       FROM auth.users u
      WHERE u.id = auth.uid()),
    false
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
