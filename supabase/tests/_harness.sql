-- Base comum dos testes de banco (supabase/tests/*.sql). O runner
-- (scripts/test-db.mjs) põe este arquivo antes de cada teste, numa transação que
-- termina em ROLLBACK, só no banco local.
--
-- Cada verificação roda no papel certo (anon ou authenticated, com o JWT do
-- usuário fictício) e grava uma linha em _rls com o esperado e o obtido.
-- "erro 42501" = barrado (sem permissão ou violação de policy).

CREATE TEMP TABLE _rls (
  n serial,
  papel text,
  verificacao text,
  esperado text,
  obtido text,
  ok boolean
);

-- Executa p_sql como o papel certo e registra o resultado: visitante = anon,
-- usuário fictício = authenticated com o JWT dele, 'servidor' = service_role.
-- p_sql devolve um único valor; um INSERT/UPDATE/DELETE sem RETURNING devolve
-- 'ok' se passar (sem RETURNING, para testar só a policy de escrita). Cada verificação roda numa subtransação que é sempre desfeita
-- (pelo RAISE no fim do bloco): uma não enxerga o que a outra alterou, e o papel
-- e o JWT voltam ao normal sozinhos.
CREATE FUNCTION pg_temp.verifica(
  p_papel text, p_usuario uuid, p_verificacao text, p_sql text, p_esperado text
) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  v text;
BEGIN
  BEGIN
    PERFORM set_config(
      'request.jwt.claims',
      CASE WHEN p_papel = 'servidor' THEN '{"role":"service_role"}'
           WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated')::text END,
      true);
    EXECUTE format('SET LOCAL ROLE %I',
      CASE WHEN p_papel = 'servidor' THEN 'service_role'
           WHEN p_usuario IS NULL THEN 'anon'
           ELSE 'authenticated' END);
    IF p_sql ~* '^\s*(insert|update|delete)\s' AND p_sql !~* '\mreturning\M' THEN
      EXECUTE p_sql;
      v := 'ok';
    ELSE
      EXECUTE p_sql INTO v;
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = coalesce(v, '<null>');
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN v := nullif(SQLERRM, '<null>');
    WHEN OTHERS THEN v := 'erro ' || SQLSTATE;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(v, 'null'), v IS NOT DISTINCT FROM p_esperado);
END
$f$;

-- Conta as linhas afetadas por um UPDATE/DELETE/INSERT (sem RETURNING).
CREATE FUNCTION pg_temp.conta(p_dml text) RETURNS text LANGUAGE sql AS $f$
  SELECT format('WITH x AS (%s RETURNING 1) SELECT count(*)::text FROM x', p_dml)
$f$;

-- Total de linhas de uma tabela, visto sem RLS (como o dono do banco).
CREATE FUNCTION pg_temp.total(p_tabela text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE v bigint;
BEGIN
  EXECUTE format('SELECT count(*) FROM public.%I', p_tabela) INTO v;
  RETURN v::text;
END
$f$;
