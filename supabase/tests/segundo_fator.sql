-- Segundo fator da administração no banco (SEC-18, migration 20261228000002: só a
-- sessão verificada, aal2, vale como administração) e a
-- higiene do SEC-12 (handle_new_user, migration 20261228000000). Roda com
-- `pnpm test:db`, depois da base comum (_harness.sql), numa transação desfeita.
-- O fluxo pela API de Auth e pelo painel: tests/e2e/painel-segundo-fator.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('5f5f5f5f-0000-4000-8000-0000000005f1', 'sf-admin-com-fator@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('5f5f5f5f-0000-4000-8000-0000000005f2', 'sf-admin-sem-fator@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('5f5f5f5f-0000-4000-8000-0000000005f3', 'sf-cliente@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{}');
-- A primeira conta tem um fator confirmado; a segunda, só um cadastro não confirmado.
INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) VALUES
  (gen_random_uuid(), '5f5f5f5f-0000-4000-8000-0000000005f1', 'Aplicativo', 'totp', 'verified', now(), now(), 'SEGREDODETESTE'),
  (gen_random_uuid(), '5f5f5f5f-0000-4000-8000-0000000005f2', 'Pendente', 'totp', 'unverified', now(), now(), 'SEGREDODETESTE');

-- Executa p_sql como authenticated com o JWT dado (sub e aal), numa subtransação
-- desfeita no fim (como pg_temp.verifica, mas com o nível da sessão).
CREATE FUNCTION pg_temp.com_nivel(p_usuario uuid, p_aal text, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims',
      (jsonb_build_object('sub', p_usuario, 'role', 'authenticated') || CASE WHEN p_aal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('aal', p_aal) END)::text,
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

-- 1. is_admin() com o nível da sessão ---------------------------------------------------
SELECT pg_temp.registra('admin com fator', 'sessão aal2: é administração', 'true',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'sessão aal1 (só a senha): não é administração', 'false',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin com fator', 'token sem o nível: não é administração', 'false',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', NULL, $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('admin sem fator', 'aal1 (sem fator ou com um cadastro não confirmado): não é administração; só depois de ativar o fator', 'false',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f2', 'aal1', $$SELECT public.is_admin()::text$$));
SELECT pg_temp.registra('cliente', 'aal2 não faz de um cliente administração', 'false',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f3', 'aal2', $$SELECT public.is_admin()::text$$));

-- 2. O efeito nas políticas e nas funções que usam is_admin() --------------------------
SELECT pg_temp.registra('admin com fator', 'aal1: função só da administração recusa (42501)', 'erro 42501',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', $$SELECT (public.piso_de_reversao() IS NOT NULL)::text$$));
SELECT pg_temp.registra('admin com fator', 'aal2: a mesma função responde', 'true',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', $$SELECT (public.piso_de_reversao() IS NOT NULL)::text$$));
SELECT pg_temp.registra('admin com fator', 'aal1: a política da administração não deixa ver o histórico das configurações',
  '0', pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', $$SELECT count(*)::text FROM public.personalizacao_historico$$));
SELECT pg_temp.registra('admin com fator', 'aal2: vê o histórico inteiro (como o dono do banco)',
  (SELECT count(*)::text FROM public.personalizacao_historico),
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal2', $$SELECT count(*)::text FROM public.personalizacao_historico$$));

-- O último fator removido (pela própria conta, com a sessão verificada, ou na
-- recuperação): a senha sozinha não devolve a administração.
DELETE FROM auth.mfa_factors WHERE user_id = '5f5f5f5f-0000-4000-8000-0000000005f1';
SELECT pg_temp.registra('admin com fator', 'último fator removido: a sessão só com a senha continua sem administração', 'false',
  pg_temp.com_nivel('5f5f5f5f-0000-4000-8000-0000000005f1', 'aal1', $$SELECT public.is_admin()::text$$));

-- 3. SEC-12: handle_new_user só como gatilho ----------------------------------------------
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
