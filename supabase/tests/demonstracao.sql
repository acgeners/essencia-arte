-- Testes do modo demonstração no banco (portfólio, 2026-12-15; migration
-- 20261218000000): com public.configuracao_loja.modo_demonstracao ligada,
-- nenhum pedido novo entra (EA008), por qualquer caminho, sem deixar rastro;
-- desligada, a compra funciona como antes. Só o dono do banco lê ou muda a chave.
-- Roda com `pnpm test:db`, depois da base comum (_harness.sql), numa transação
-- desfeita no fim.

CREATE FUNCTION pg_temp.hash(p text) RETURNS text LANGUAGE sql AS $f$
  SELECT encode(extensions.digest(p, 'sha256'), 'hex')
$f$;

-- Uma compra como o servidor faz (service role, 18 parâmetros). Devolve o id do
-- pedido ou 'erro SQLSTATE' (a subtransação desfaz tudo o que a chamada fez).
CREATE FUNCTION pg_temp.compra(p_tel text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  c text := pg_temp.codigo_teste();
  v text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SET LOCAL ROLE service_role;
    EXECUTE format(
      'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb, %L, %L, %L, %L, %L::jsonb%s)',
      'Teste demonstração', p_tel,
      pg_temp.instantaneos(jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1),
                                           'price', 10, 'linha_hash', pg_temp.hash('linha:' || gen_random_uuid())))),
      pg_temp.hash(gen_random_uuid()::text), c, pg_temp.br_code(replace(c, '-', ''), 5), replace(c, '-', ''),
      jsonb_build_object('situacao', 'sem_ip'), pg_temp.com_versao())
      INTO v;
    RESET ROLE;
    RETURN v;
  EXCEPTION WHEN OTHERS THEN
    RESET ROLE;
    RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

DO $t$
DECLARE
  r text;
  antes text;
BEGIN
  PERFORM pg_temp.registra('banco', 'a chave existe, numa linha só, e vem desligada', '1|false',
    (SELECT count(*)::text || '|' || bool_or(modo_demonstracao)::text FROM public.configuracao_loja));

  -- Desligada: a compra funciona como antes.
  r := pg_temp.compra('31999990801');
  PERFORM pg_temp.registra('servidor', 'desligada: a compra cria o pedido', 'true',
    (r ~ '^[0-9a-f-]{36}$')::text);

  -- Ligada: nada entra, e nada fica.
  UPDATE public.configuracao_loja SET modo_demonstracao = true, alterado_em = now();
  antes := pg_temp.total('orders') || '|' || pg_temp.total('order_items') || '|' || pg_temp.total('compras_por_origem')
           || '|' || (SELECT coalesce(sum(quantity), 0)::text FROM public.inventory);
  PERFORM pg_temp.registra('servidor', 'ligada: a compra é recusada com EA008', 'erro EA008',
    pg_temp.compra('31999990802'));
  PERFORM pg_temp.registra('banco', 'ligada: nenhum pedido, item, origem ou estoque mudou', antes,
    pg_temp.total('orders') || '|' || pg_temp.total('order_items') || '|' || pg_temp.total('compras_por_origem')
    || '|' || (SELECT coalesce(sum(quantity), 0)::text FROM public.inventory));

  -- Qualquer caminho, não só a função de compra: até o dono, inserindo direto.
  BEGIN
    INSERT INTO public.orders (code, customer_name, customer_phone, subtotal, total, deposit, balance)
    VALUES ('PED-DEMO0001', 'Direto', '31999990803', 10, 10, 5, 5);
    r := 'gravou';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'ligada: inserir direto em orders também é recusado', 'erro EA008', r);

  -- Desligar devolve a loja ao normal (reversível).
  UPDATE public.configuracao_loja SET modo_demonstracao = false, alterado_em = now();
  r := pg_temp.compra('31999990804');
  PERFORM pg_temp.registra('servidor', 'desligada de novo: a compra volta a criar o pedido', 'true',
    (r ~ '^[0-9a-f-]{36}$')::text);

  -- Na dúvida, recusa: sem a linha de configuração, nenhum pedido entra.
  ALTER TABLE public.configuracao_loja DISABLE TRIGGER configuracao_loja_guarda_linha;
  DELETE FROM public.configuracao_loja;
  ALTER TABLE public.configuracao_loja ENABLE TRIGGER configuracao_loja_guarda_linha;
  PERFORM pg_temp.registra('servidor', 'sem a linha de configuração: a compra é recusada (EA008)', 'erro EA008',
    pg_temp.compra('31999990805'));
  INSERT INTO public.configuracao_loja (id, modo_demonstracao) VALUES (true, false);
  r := pg_temp.compra('31999990806');
  PERFORM pg_temp.registra('servidor', 'com a linha de volta (false): a compra cria o pedido', 'true',
    (r ~ '^[0-9a-f-]{36}$')::text);

  -- A configuração não some: DELETE e TRUNCATE recusados; UPDATE marca a hora.
  BEGIN
    DELETE FROM public.configuracao_loja;
    r := 'apagou';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'a linha de configuração não pode ser apagada', 'erro 42501', r);
  BEGIN
    TRUNCATE public.configuracao_loja;
    r := 'esvaziou';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'a tabela de configuração não pode ser esvaziada', 'erro 42501', r);
  UPDATE public.configuracao_loja SET modo_demonstracao = false, alterado_em = '2000-01-01';
  PERFORM pg_temp.registra('banco', 'cada mudança marca alterado_em sozinha (não dá para forjar a hora)', 'true',
    (SELECT (alterado_em = now())::text FROM public.configuracao_loja));

  -- Uma linha só.
  BEGIN
    INSERT INTO public.configuracao_loja (id, modo_demonstracao) VALUES (false, true);
    r := 'gravou';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'não cabe uma segunda linha', 'erro 23514', r);

  -- Ninguém da API lê, muda ou chama a trava.
  PERFORM pg_temp.registra('banco', 'visitante, cliente e servidor não executam a guarda da configuração', 'false|false|false',
    has_function_privilege('anon', 'public.configuracao_loja_guarda()', 'EXECUTE')::text || '|' ||
    has_function_privilege('authenticated', 'public.configuracao_loja_guarda()', 'EXECUTE')::text || '|' ||
    has_function_privilege('service_role', 'public.configuracao_loja_guarda()', 'EXECUTE')::text);
  PERFORM pg_temp.registra('banco', 'visitante, cliente e servidor não executam a função da trava', 'false|false|false',
    has_function_privilege('anon', 'public.recusar_pedido_em_demonstracao()', 'EXECUTE')::text || '|' ||
    has_function_privilege('authenticated', 'public.recusar_pedido_em_demonstracao()', 'EXECUTE')::text || '|' ||
    has_function_privilege('service_role', 'public.recusar_pedido_em_demonstracao()', 'EXECUTE')::text);
  PERFORM pg_temp.registra('banco', 'a trava é o primeiro gatilho BEFORE INSERT de orders', 'orders_bloqueio_demonstracao',
    (SELECT tgname::text FROM pg_trigger WHERE tgrelid = 'public.orders'::regclass AND NOT tgisinternal
       AND (tgtype & 2) = 2 AND (tgtype & 4) = 4 ORDER BY tgname LIMIT 1));
  PERFORM pg_temp.registra('banco', 'a tabela tem RLS ligada e nenhuma policy', 'true|0',
    (SELECT relrowsecurity::text FROM pg_class WHERE oid = 'public.configuracao_loja'::regclass) || '|' ||
    (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'configuracao_loja'));
END
$t$;

SELECT pg_temp.verifica('anon', NULL, 'visitante não lê a chave', 'SELECT modo_demonstracao::text FROM public.configuracao_loja', 'erro 42501');
SELECT pg_temp.verifica('anon', NULL, 'visitante não desliga a chave', 'UPDATE public.configuracao_loja SET modo_demonstracao = false', 'erro 42501');
SELECT pg_temp.verifica('cliente', '00000000-0000-4000-8000-000000000001', 'cliente não lê a chave', 'SELECT modo_demonstracao::text FROM public.configuracao_loja', 'erro 42501');
SELECT pg_temp.verifica('servidor', NULL, 'servidor (service role) não lê a chave', 'SELECT modo_demonstracao::text FROM public.configuracao_loja', 'erro 42501');
SELECT pg_temp.verifica('servidor', NULL, 'servidor (service role) não desliga a chave', 'UPDATE public.configuracao_loja SET modo_demonstracao = false', 'erro 42501');

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
