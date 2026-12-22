-- Verificação em duas etapas da administração no banco (SEC-18; 2026-12-22;
-- docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md).
--
-- O painel exige o segundo fator (TOTP) de toda conta de administração
-- (src/server/auth.ts, src/proxy.ts e o layout do painel). Só isso não basta: as
-- ações do painel usam o token do usuário com a RLS, e o mesmo token pode ser
-- usado direto na API do banco, que só confere a assinatura e a validade (até
-- 1 h). Por isso is_admin() confere, a cada chamada, o estado atual da sessão do
-- token no Auth, e não só o que o token diz. Vale como administração só quando:
--   1. a conta tem o papel admin;
--   2. o token é de sessão verificada (aal2);
--   3. a sessão do token (session_id) ainda existe, é da mesma conta, continua
--      aal2 e não passou do prazo (not_after);
--   4. o fator que verificou a sessão ainda existe e está verificado.
-- Consequências (testadas no local, supabase/tests/segundo_fator.sql e
-- tests/e2e/painel-segundo-fator.mjs):
--   - token só de senha (aal1): não vale;
--   - sessão encerrada ("Sair", em qualquer escopo, ou DELETE em auth.sessions):
--     o token dela deixa de valer na hora, mesmo dentro da validade;
--   - fator da sessão removido pela API: o Auth rebaixa a sessão (aal1) e o token
--     antigo deixa de valer;
--   - fator removido pela API de administração (o botão do painel do Supabase)
--     ou por SQL: o Auth deixa a sessão aal2, com o factor_id de um fator que não
--     existe (não há chave estrangeira), e a renovação continua dando aal2; a
--     condição 4 recusa;
--   - remover o último fator não devolve o acesso só com a senha.
-- O cadastro do primeiro fator e a recuperação de acesso não dependem desta
-- função: o cadastro é feito no Auth, com a sessão da senha, e o painel leva a
-- conta sem fator à ativação (src/lib/auth/segundo-fator.ts).
--
-- Publicação: depois de encerrar as sessões das contas de administração e logo
-- antes do deploy do app (procedimento, §4). Entre esta migration e a ativação do
-- fator, nenhuma conta age como administração no banco (o app anterior não pede
-- o código); a loja não depende desta função para os clientes.
--
-- Reverter: não volte à regra só com o papel (20261207000001), que devolveria a
-- administração só com a senha. Se o app precisar voltar, só o app volta, e o
-- painel fica indisponível até o app novo entrar. Se esta conferência der
-- problema, a alternativa provisória, com autorização, está no procedimento, §7.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM auth.users u
      JOIN auth.sessions s ON s.user_id = u.id
      JOIN auth.mfa_factors f ON f.id = s.factor_id AND f.user_id = u.id
     WHERE u.id = auth.uid()
       AND u.raw_app_meta_data ->> 'role' = 'admin'
       AND auth.jwt() ->> 'aal' = 'aal2'
       AND s.id = (auth.jwt() ->> 'session_id')::uuid
       AND s.aal = 'aal2'
       AND (s.not_after IS NULL OR s.not_after > now())
       AND f.status = 'verified'
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
