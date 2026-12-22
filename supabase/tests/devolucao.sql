-- Testes do item 39c-1: devolução de materiais no cancelamento (COE-29).
--   - antes da produção: devolução integral, registrada;
--   - em produção ou pronto: decisão obrigatória e completa (0 até o reservado),
--     devolvida e registrada na mesma transação; sem a decisão, recusado por
--     qualquer caminho (UPDATE direto, função antiga);
--   - zero, decisão não preenchida e pedido sem materiais são distintos;
--   - pedido antigo sem registro da reserva: nada volta por presunção;
--   - material removido do catálogo: registrado como não devolvido;
--   - status desatualizado e repetição não devolvem de novo; o registro não muda;
--   - permissões.
-- As corridas estão em tests/concorrencia/devolucao.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-77777777739c', 'devolucao-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Devolução"}'),
  ('88888888-8888-4888-8888-88888888839c', 'devolucao-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Devolução"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos (ao contrário de
-- pg_temp.verifica). Devolve o número de linhas afetadas/lidas, ou 'erro SQLSTATE'
-- (nesse caso a subtransação desfaz tudo o que p_sql fez).
CREATE FUNCTION pg_temp.executa(p_papel text, p_usuario uuid, p_sql text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  n bigint;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN p_papel = 'servidor' THEN '{"role":"service_role"}'
           WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    EXECUTE format('SET LOCAL ROLE %I',
      CASE WHEN p_papel = 'servidor' THEN 'service_role'
           WHEN p_usuario IS NULL THEN 'anon'
           ELSE 'authenticated' END);
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN n::text;
  EXCEPTION WHEN OTHERS THEN
    RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;

-- Pedido novo (pela função do checkout), com p_itens itens iguais, cada um com
-- os adicionais indicados (um adicional não se repete no mesmo item). Devolve o id.
CREATE FUNCTION pg_temp.novo_pedido(p_extras uuid[] DEFAULT '{}', p_cliente uuid DEFAULT NULL, p_itens int DEFAULT 1,
                                     p_cor uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE
  v_id uuid;
BEGIN
  EXECUTE format('SELECT public.create_order_from_cart(%L, %L, NULL, NULL, %L, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb%s%s)',
    'Teste pedidos', pg_temp.telefone_teste(), p_cliente,
    pg_temp.instantaneos(pg_temp.com_linhas((SELECT jsonb_agg(jsonb_build_object(
       'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1),
       'primary_color_id', p_cor,
       'price', 10,
       'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e, 'price', 0)) FROM unnest(p_extras) e), '[]'::jsonb)))
       FROM generate_series(1, p_itens)))),
    pg_temp.args_compra(5), pg_temp.com_versao()) INTO v_id;
  RETURN v_id;
END
$f$;

-- Leva o pedido até p_status pelo caminho válido (como dono do banco: o gatilho
-- vale para ele também).
CREATE FUNCTION pg_temp.leva(p_id uuid, p_status text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  caminho CONSTANT text[] := ARRAY['pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered'];
  i int;
BEGIN
  IF p_status = 'cancelled' THEN
    UPDATE public.orders SET status = 'cancelled' WHERE id = p_id;
    RETURN;
  END IF;
  -- Avança passo a passo a partir do status atual (atalho de teste para as
  -- confirmações pelo livro: ver pg_temp.libera_confirmacoes).
  PERFORM pg_temp.libera_confirmacoes(p_id);
  FOR i IN array_position(caminho, (SELECT status FROM public.orders WHERE id = p_id)) + 1
         .. array_position(caminho, p_status) LOOP
    UPDATE public.orders SET status = caminho[i] WHERE id = p_id;
  END LOOP;
  PERFORM pg_temp.fecha_confirmacoes();
END
$f$;

CREATE FUNCTION pg_temp.estoque(p_opcao uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT quantity FROM public.inventory WHERE option_id = p_opcao
$f$;

CREATE FUNCTION pg_temp.status(p_id uuid) RETURNS text LANGUAGE sql AS $f$
  SELECT status FROM public.orders WHERE id = p_id
$f$;

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;


-- Erro de uma chamada como admin: 'SQLSTATE|HINT' (ou 'ok').
CREATE FUNCTION pg_temp.erro_admin(p_usuario uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE v_estado text; v_dica text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql;
    RESET ROLE;
    RETURN 'ok';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_dica = PG_EXCEPTION_HINT;
    RESET ROLE;
    RETURN v_estado || '|' || coalesce(v_dica, '');
  END;
END
$f$;

-- O registro de devolução de um pedido, como texto (função: lida na hora em que é
-- chamada; uma subconsulta solta na mesma expressão seria lida ANTES da ação).
CREATE FUNCTION pg_temp.dev(p_pedido uuid, p_caminho text[]) RETURNS text LANGUAGE sql AS $f$
  SELECT devolucao_estoque #>> p_caminho FROM public.orders WHERE id = p_pedido
$f$;

CREATE FUNCTION pg_temp.cancelar(p_usuario uuid, p_pedido uuid, p_esperado text, p_devolver jsonb) RETURNS text LANGUAGE sql AS $f$
  SELECT pg_temp.erro_admin(p_usuario, format('SELECT public.cancelar_pedido(%L, %L, %L::jsonb)', p_pedido, p_esperado, p_devolver))
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-77777777739c';
  cli CONSTANT uuid := '88888888-8888-4888-8888-88888888839c';
  a uuid; b uuid; c uuid;
  qa int; qb int;
  p uuid; r text; d jsonb; x text;
BEGIN
  -- Três adicionais físicos, com folga de estoque.
  SELECT o.id INTO a FROM public.options o JOIN public.inventory i ON i.option_id = o.id WHERE o.type = 'extra' AND o.is_tangible ORDER BY o.id LIMIT 1;
  SELECT o.id INTO b FROM public.options o JOIN public.inventory i ON i.option_id = o.id WHERE o.type = 'extra' AND o.is_tangible AND o.id > a ORDER BY o.id LIMIT 1;
  UPDATE public.inventory SET quantity = 50 WHERE option_id IN (a, b);

  -- 1. Antes da produção: integral, registrada --------------------------------------
  FOREACH r IN ARRAY ARRAY['pending_payment', 'payment_confirmed'] LOOP
    qa := pg_temp.estoque(a); qb := pg_temp.estoque(b);
    p := pg_temp.novo_pedido(ARRAY[a, b], NULL, 2);  -- 2 itens: 2 de cada
    PERFORM pg_temp.leva(p, r);
    x := pg_temp.cancelar(adm, p, r, NULL);
    PERFORM pg_temp.registra('admin', format('%s: cancelar devolve tudo, sem decisão; registro "integral"', r),
      format('ok|%s|%s|integral|2|2', qa, qb),
      x || '|' || pg_temp.estoque(a) || '|' || pg_temp.estoque(b) || '|' ||
      pg_temp.dev(p, '{modo}') || '|' || pg_temp.dev(p, ARRAY['materiais', a::text]) || '|' || pg_temp.dev(p, ARRAY['materiais', b::text]));
  END LOOP;
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.registra('admin', 'antes da produção, uma decisão de materiais é recusada (a devolução é integral)', '22023|decisao_indevida',
    pg_temp.cancelar(adm, p, 'pending_payment', jsonb_build_object(a, 0)));
  qa := pg_temp.estoque(a);
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('admin', 'painel antigo (UPDATE direto) antes da produção: integral e registrado', (qa + 1)::text || '|integral',
    pg_temp.estoque(a) || '|' || pg_temp.dev(p, '{modo}'));

  -- 2. Em produção ou pronto: decisão obrigatória ------------------------------------
  FOREACH r IN ARRAY ARRAY['in_production', 'ready'] LOOP
    p := pg_temp.novo_pedido(ARRAY[a, b], NULL, 2);
    PERFORM pg_temp.leva(p, r);
    qa := pg_temp.estoque(a); qb := pg_temp.estoque(b);
    PERFORM pg_temp.registra('admin', format('%s: sem decisão, recusado (função, UPDATE direto e função antiga); nada muda', r),
      format('22023|decisao_obrigatoria|erro 23514|erro 23514|%s|%s|%s', r, qa, qb),
      pg_temp.cancelar(adm, p, r, NULL) || '|' ||
      pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)) || '|' ||
      pg_temp.executa('admin', adm, format('SELECT public.cancel_order_restore_stock(%L)', p)) || '|' ||
      pg_temp.status(p) || '|' || pg_temp.estoque(a) || '|' || pg_temp.estoque(b));
    PERFORM pg_temp.registra('admin', format('%s: decisão incompleta, material não reservado, negativo, acima do reservado, fracionário, nulo: recusados', r),
      '22023|decisao_incompleta,22023|material_nao_reservado,22023|quantidade_invalida,22023|quantidade_invalida,22023|quantidade_invalida,22023|decisao_incompleta',
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 1)) || ',' ||
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 1, b, 1, gen_random_uuid(), 0)) || ',' ||
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, -1, b, 0)) || ',' ||
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 3, b, 0)) || ',' ||
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 1.5, b, 0)) || ',' ||
      pg_temp.cancelar(adm, p, r, jsonb_build_object(a, NULL, b, 0)));
    x := pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 1, b, 0));
    PERFORM pg_temp.registra('admin', format('%s: decisão válida (1 de A volta, 0 de B: zero é decisão); devolvido e registrado juntos', r),
      format('ok|cancelled|%s|%s|decisao|1|0|{}', qa + 1, qb),
      x || '|' || pg_temp.status(p) || '|' || pg_temp.estoque(a) || '|' || pg_temp.estoque(b) || '|' ||
      pg_temp.dev(p, '{modo}') || '|' || pg_temp.dev(p, ARRAY['materiais', a::text]) || '|' || pg_temp.dev(p, ARRAY['materiais', b::text]) || '|' || pg_temp.dev(p, '{nao_devolvidos}'));
    PERFORM pg_temp.registra('admin', format('%s: repetir o cancelamento (tela desatualizada) é recusado (EA007) e não devolve de novo', r),
      format('EA007|%s|%s', qa + 1, qb), split_part(pg_temp.cancelar(adm, p, r, jsonb_build_object(a, 1, b, 0)), '|', 1) || '|' || pg_temp.estoque(a) || '|' || pg_temp.estoque(b));
  END LOOP;

  -- 3. Status desatualizado: nada muda ----------------------------------------------
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.leva(p, 'payment_confirmed');
  qa := pg_temp.estoque(a);
  PERFORM pg_temp.registra('admin', 'cancelar a partir de tela desatualizada (mostrava "aguardando"): EA007, status e estoque iguais',
    'EA007|payment_confirmed|' || qa, split_part(pg_temp.cancelar(adm, p, 'pending_payment', NULL), '|', 1) || '|' || pg_temp.status(p) || '|' || pg_temp.estoque(a));

  -- 4. Sem materiais reservados; pedido antigo sem registro da reserva -----------------
  p := pg_temp.novo_pedido('{}');
  PERFORM pg_temp.leva(p, 'in_production');
  x := pg_temp.cancelar(adm, p, 'in_production', NULL);
  PERFORM pg_temp.registra('admin', 'em produção sem materiais reservados: cancela sem decisão; registro "sem_materiais"', 'ok|sem_materiais|{}',
    x || '|' || pg_temp.dev(p, '{modo}') || '|' || pg_temp.dev(p, '{materiais}'));
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.leva(p, 'ready');
  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  UPDATE public.orders SET estoque_reservado = NULL WHERE id = p;  -- simula pedido anterior ao item 37
  PERFORM set_config('essencia.registrando_reserva', 'off', true);
  x := pg_temp.cancelar(adm, p, 'ready', NULL);
  PERFORM pg_temp.registra('admin', 'pronto e sem registro da reserva: cancela, nada volta por presunção; registro "sem_registro"',
    'ok|' || (qa - 1) || '|sem_registro', x || '|' || pg_temp.estoque(a) || '|' || pg_temp.dev(p, '{modo}'));

  -- 5. Material removido do catálogo --------------------------------------------------
  INSERT INTO public.options (id, name, type, price, is_tangible, is_active) VALUES (gen_random_uuid(), 'Teste removido', 'extra', 0, true, true) RETURNING id INTO c;
  INSERT INTO public.inventory (option_id, quantity) VALUES (c, 10);
  -- Pedido antigo (F1, com order_item_extras), como os que já existem.
  EXECUTE format('SELECT pg_temp.pedido_legado(%L, %L, NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb%s)',
    'Teste pedidos', pg_temp.telefone_teste(),
    pg_temp.com_linhas(jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 10,
      'extras', jsonb_build_array(jsonb_build_object('id', a, 'price', 0), jsonb_build_object('id', c, 'price', 0))))),
    pg_temp.args_compra(5)) INTO p;
  qa := pg_temp.estoque(a);
  DELETE FROM public.order_item_extras WHERE extra_option_id = c;
  DELETE FROM public.inventory WHERE option_id = c;
  DELETE FROM public.options WHERE id = c;
  x := pg_temp.cancelar(adm, p, 'pending_payment', NULL);
  PERFORM pg_temp.registra('admin', 'aguardando (pedido antigo), com material removido do catálogo: o resto volta; o removido fica como não devolvido',
    format('ok|%s|1|0|1', qa + 1),
    x || '|' || pg_temp.estoque(a) || '|' || pg_temp.dev(p, ARRAY['materiais', a::text]) || '|' || pg_temp.dev(p, ARRAY['materiais', c::text]) || '|' ||
    pg_temp.dev(p, ARRAY['nao_devolvidos', c::text]));
  INSERT INTO public.options (id, name, type, price, is_tangible, is_active) VALUES (gen_random_uuid(), 'Teste removido 2', 'extra', 0, true, true) RETURNING id INTO c;
  INSERT INTO public.inventory (option_id, quantity) VALUES (c, 10);
  p := pg_temp.novo_pedido(ARRAY[a, c]);
  PERFORM pg_temp.leva(p, 'in_production');
  -- Pedido com instantâneo (F4b): não há order_item_extras; a opção sai direto.
  DELETE FROM public.inventory WHERE option_id = c;
  DELETE FROM public.options WHERE id = c;
  PERFORM pg_temp.registra('admin', 'em produção, devolver material removido do catálogo é recusado; com 0 para ele, cancela',
    '22023|material_removido|ok', pg_temp.cancelar(adm, p, 'in_production', jsonb_build_object(a, 1, c, 1)) || '|' ||
    pg_temp.cancelar(adm, p, 'in_production', jsonb_build_object(a, 1, c, 0)));

  -- 6. O registro: só o gatilho grava, e não muda depois -------------------------------
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.registra('admin', 'escrever o registro à mão (admin e service role) é recusado; ao criar também', 'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET devolucao_estoque = '{"modo":"integral","materiais":{},"nao_devolvidos":{},"em":"x"}' WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET devolucao_estoque = '{"modo":"integral","materiais":{},"nao_devolvidos":{},"em":"x"}' WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled', devolucao_estoque = '{"modo":"integral","materiais":{},"nao_devolvidos":{},"em":"x"}' WHERE id = %L$$, p)));
  PERFORM pg_temp.cancelar(adm, p, 'pending_payment', NULL);
  d := (SELECT devolucao_estoque FROM public.orders WHERE id = p);
  x := pg_temp.executa('admin', adm, format($$UPDATE public.orders SET devolucao_estoque = NULL WHERE id = %L$$, p)) || '|' ||
       pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET devolucao_estoque = devolucao_estoque || '{"modo":"decisao"}' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('admin', 'depois do cancelamento, o registro não muda (nem para nulo)', 'erro 42501|erro 42501|true',
    x || '|' || (pg_temp.dev(p, '{}') = d::text)::text);

  -- 7. Permissões -----------------------------------------------------------------------
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.registra('cliente', 'cliente e visitante não cancelam pela função; a service role também não', 'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.cancelar_pedido(%L, %L)', p, 'pending_payment')) || '|' ||
    pg_temp.executa('visitante', NULL, format('SELECT public.cancelar_pedido(%L, %L)', p, 'pending_payment')) || '|' ||
    pg_temp.executa('servidor', NULL, format('SELECT public.cancelar_pedido(%L, %L)', p, 'pending_payment')));
  PERFORM pg_temp.registra('banco', 'a decisão de uma chamada não vale para outro pedido nem para outro cancelamento da transação', 'erro 23514',
    (SELECT CASE WHEN true THEN pg_temp.executa('admin', adm, format(
       $$SELECT set_config('essencia.devolucao_decidida', %L, true); UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$,
       jsonb_build_object('pedido', gen_random_uuid(), 'materiais', jsonb_build_object(a, 1))::text,
       (SELECT q.p FROM (SELECT pg_temp.novo_pedido(ARRAY[a]) AS p) q CROSS JOIN LATERAL (SELECT pg_temp.leva(q.p, 'in_production')) l))) END));
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
