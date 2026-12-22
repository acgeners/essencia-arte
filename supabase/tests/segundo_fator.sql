-- Segundo fator da administração no banco (SEC-18, migration 20261228000002) e a
-- higiene do SEC-12 (handle_new_user, migration 20261228000000). Roda com
-- `pnpm test:db`, depois da base comum (_harness.sql), numa transação desfeita.
-- is_admin() só aceita o token aal2 de uma sessão que ainda existe, é da mesma
-- conta, continua aal2, não passou do prazo e está ligada a um fator verificado.
-- O fluxo pela API de Auth e pelo painel: tests/e2e/painel-segundo-fator.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('5f5f5f5f-0000-4000-8000-0000000005f1', 'sf-admin-com-fator@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('5f5f5f5f-0000-4000-8000-0000000005f2', 'sf-admin-sem-fator@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('5f5f5f5f-0000-4000-8000-0000000005f3', 'sf-cliente@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{}'),
  ('5f5f5f5f-0000-4000-8000-0000000005f5', 'sf-outra-admin@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}');
-- Fatores: a primeira conta tem um confirmado (F1); a segunda, só um cadastro não
-- confirmado (F2); o cliente e a outra administração, um confirmado cada.
INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) VALUES
  ('f1f1f1f1-0000-4000-8000-0000000005f1', '5f5f5f5f-0000-4000-8000-0000000005f1', 'Aplicativo', 'totp', 'verified', now(), now(), 'SEGREDODETESTE'),
  ('f2f2f2f2-0000-4000-8000-0000000005f2', '5f5f5f5f-0000-4000-8000-0000000005f2', 'Pendente', 'totp', 'unverified', now(), now(), 'SEGREDODETESTE'),
  ('f3f3f3f3-0000-4000-8000-0000000005f3', '5f5f5f5f-0000-4000-8000-0000000005f3', 'Aplicativo', 'totp', 'verified', now(), now(), 'SEGREDODETESTE'),
  ('f5f5f5f5-0000-4000-8000-0000000005f5', '5f5f5f5f-0000-4000-8000-0000000005f5', 'Aplicativo', 'totp', 'verified', now(), now(), 'SEGREDODETESTE');
-- Sessões, como o Auth as grava (aal e o fator que verificou a sessão).
INSERT INTO auth.sessions (id, user_id, aal, factor_id, not_after, created_at, updated_at) VALUES
  ('5e551111-0000-4000-8000-000000000001', '5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', 'f1f1f1f1-0000-4000-8000-0000000005f1', NULL, now(), now()),
  ('5e551111-0000-4000-8000-000000000002', '5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', NULL, NULL, now(), now()),
  ('5e551111-0000-4000-8000-000000000003', '5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', 'f1f1f1f1-0000-4000-8000-0000000005f1', now() - interval '1 minute', now(), now()),
  ('5e551111-0000-4000-8000-000000000004', '5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', 'f1f1f1f1-0000-4000-8000-0000000005f1', NULL, now(), now()),
  ('5e552222-0000-4000-8000-000000000001', '5f5f5f5f-0000-4000-8000-0000000005f2', 'aal1', NULL, NULL, now(), now()),
  ('5e552222-0000-4000-8000-000000000002', '5f5f5f5f-0000-4000-8000-0000000005f2', 'aal2', 'f2f2f2f2-0000-4000-8000-0000000005f2', NULL, now(), now()),
  ('5e553333-0000-4000-8000-000000000001', '5f5f5f5f-0000-4000-8000-0000000005f3', 'aal2', 'f3f3f3f3-0000-4000-8000-0000000005f3', NULL, now(), now()),
  ('5e555555-0000-4000-8000-000000000001', '5f5f5f5f-0000-4000-8000-0000000005f5', 'aal2', 'f5f5f5f5-0000-4000-8000-0000000005f5', NULL, now(), now());

-- Executa p_sql como authenticated com o JWT dado (sub, aal e session_id; um nulo
-- fica de fora do token), numa subtransação desfeita no fim (como pg_temp.verifica).
CREATE FUNCTION pg_temp.com_sessao(p_usuario uuid, p_aal text, p_sessao uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims',
      jsonb_strip_nulls(jsonb_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', p_aal, 'session_id', p_sessao))::text,
      true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO v;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = coalesce(v, '<null>');
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN v := nullif(SQLERRM, '<null>');
    WHEN OTHERS THEN v := 'erro ' || SQLSTATE;
  END;
  RETURN coalesce(v, 'null');
END
$f$;

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- 1. is_admin(): o token e a sessão ------------------------------------------------------
SELECT pg_temp.registra('admin com fator', 'token aal2 da sessão aal2 que existe, ligada ao fator: é administração', 'true',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal1 (só a senha): não é administração, mesmo com a sessão aal2', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', '5e551111-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token sem o nível: não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', NULL, '5e551111-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal2 sem session_id: não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', NULL, $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal2 de uma sessão que não existe mais (encerrada): não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-0000000000ff', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal2 com a sessão de outra conta de administração: não é administração (titularidade)', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e555555-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal2 de uma sessão rebaixada para aal1 (fator dela removido pela API): não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000002', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token aal2 de uma sessão que passou do prazo (not_after): não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000003', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin sem fator', 'aal1 (sem fator ou com um cadastro não confirmado): não é administração; só depois de ativar o fator', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f2', 'aal1', '5e552222-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin sem fator', 'sessão aal2 ligada a um fator não confirmado: não é administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f2', 'aal2', '5e552222-0000-4000-8000-000000000002', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('cliente', 'sessão aal2 não faz de um cliente administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f3', 'aal2', '5e553333-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('outra admin', 'a outra conta, com a própria sessão aal2: é administração', 'true',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f5', 'aal2', '5e555555-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));

-- 2. O efeito nas políticas e nas funções que usam is_admin() --------------------------
SELECT pg_temp.registra('admin com fator', 'aal1: função só da administração recusa (42501)', 'erro 42501',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', '5e551111-0000-4000-8000-000000000001', $$SELECT (public.piso_de_reversao() IS NOT NULL)::text$$));
SELECT pg_temp.registra('admin com fator', 'sessão encerrada: a mesma função recusa (42501)', 'erro 42501',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-0000000000ff', $$SELECT (public.piso_de_reversao() IS NOT NULL)::text$$));
SELECT pg_temp.registra('admin com fator', 'sessão verificada: a mesma função responde', 'true',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000001', $$SELECT (public.piso_de_reversao() IS NOT NULL)::text$$));
SELECT pg_temp.registra('admin com fator', 'sessão rebaixada: a política da administração não deixa ver o histórico das configurações',
  '0', pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000002', $$SELECT count(*)::text FROM public.personalizacao_historico$$));
SELECT pg_temp.registra('admin com fator', 'sessão verificada: vê o histórico inteiro (como o dono do banco)',
  (SELECT count(*)::text FROM public.personalizacao_historico),
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000001', $$SELECT count(*)::text FROM public.personalizacao_historico$$));

-- 3. Encerramento e recuperação, sem esperar o token expirar -----------------------------
-- A sessão encerrada ("Sair" ou DELETE em auth.sessions): o token dela deixa de valer.
DELETE FROM auth.sessions WHERE id = '5e551111-0000-4000-8000-000000000001';
SELECT pg_temp.registra('admin com fator', 'sessão apagada: o token aal2 dela, ainda válido, deixa de valer na hora', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000001', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'e outra sessão verificada da conta continua valendo', 'true',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000004', $$SELECT public.is_admin()::text$$));
-- O fator removido sem passar pela API da conta (botão do painel do Supabase ou SQL):
-- o Auth deixa a sessão aal2 (não há chave estrangeira); o banco recusa pelo fator.
DELETE FROM auth.mfa_factors WHERE user_id = '5f5f5f5f-0000-4000-8000-0000000005f1';
SELECT pg_temp.registra('admin com fator', 'fator removido, sessão ainda aal2 no Auth: o token dela deixa de valer', 'false|aal2',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', '5e551111-0000-4000-8000-000000000004', $$SELECT public.is_admin()::text$$)
  || '|' || (SELECT aal::text FROM auth.sessions WHERE id = '5e551111-0000-4000-8000-000000000004'));
SELECT pg_temp.registra('admin com fator', 'último fator removido: a sessão só com a senha continua sem administração', 'false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', '5e551111-0000-4000-8000-000000000002', $$SELECT public.is_admin()::text$$));
-- A sessão de teste do harness (pg_temp.declaracoes) passa pela mesma regra: a conta
-- de administração sem fator confirmado ganha o fator de teste e vale; o cliente
-- usa o fator que já tem e continua sem administração.
SELECT pg_temp.declaracoes('5f5f5f5f-0000-4000-8000-0000000005f2'), pg_temp.declaracoes('5f5f5f5f-0000-4000-8000-0000000005f3');
SELECT pg_temp.registra('harness', 'sessão de teste: a conta de administração vale; o cliente, não', 'true|false',
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f2', 'aal2', '5f5f5f5f-0000-4000-8000-0000000005f2', $$SELECT public.is_admin()::text$$) || '|' ||
  pg_temp.com_sessao('5f5f5f5f-0000-4000-8000-0000000005f3', 'aal2', '5f5f5f5f-0000-4000-8000-0000000005f3', $$SELECT public.is_admin()::text$$));

-- 4. SEC-12: handle_new_user só como gatilho ----------------------------------------------
SELECT pg_temp.registra('permissões', 'handle_new_user: nem visitante, nem cliente, nem service role, nem o Auth a executam direto', 'false|false|false|false',
  has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')::text || '|' ||
  has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')::text || '|' ||
  has_function_privilege('service_role', 'public.handle_new_user()', 'EXECUTE')::text || '|' ||
  has_function_privilege('supabase_auth_admin', 'public.handle_new_user()', 'EXECUTE')::text);
SELECT pg_temp.registra('permissões', 'handle_new_user: sem a permissão pública (PUBLIC)', 'false',
  (SELECT coalesce(array_to_string(proacl, ',') ~ '(^|,)=X', false) FROM pg_proc WHERE oid = 'public.handle_new_user()'::regprocedure)::text);
INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('5f5f5f5f-0000-4000-8000-0000000005f4', 'sf-novo@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{"full_name":"Conta Nova"}');
SELECT pg_temp.registra('gatilho', 'a conta nova ainda ganha o cadastro de cliente (o gatilho dispara sem EXECUTE)', 'Conta Nova',
  (SELECT full_name FROM public.customers WHERE id = '5f5f5f5f-0000-4000-8000-0000000005f4'));
