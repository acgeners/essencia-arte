-- Testes de RLS (Fase S): o que visitante, cliente e admin podem fazer no banco.
--
-- Rode com `pnpm test:rls` (ver scripts/test-rls.mjs). O runner envolve este
-- arquivo em BEGIN ... ROLLBACK: os usuários fictícios e qualquer alteração feita
-- pelos testes são desfeitos no fim, mesmo rodando contra o banco de produção.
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

-- Usuários fictícios. O trigger handle_new_user cria a linha em customers.
-- "outro" é um segundo cliente, sem pedidos, para provar o isolamento entre clientes.
INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'rls-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente RLS"}'),
  ('22222222-2222-4222-8222-222222222222', 'rls-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin RLS"}'),
  ('33333333-3333-4333-8333-333333333333', 'rls-outro@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Outro Cliente RLS"}');

-- Pedido fictício do cliente, com um item.
INSERT INTO orders (id, code, customer_name, customer_phone, subtotal, total, deposit, balance, customer_id)
VALUES ('44444444-4444-4444-8444-444444444444', 'PED-RLSTESTE', 'Cliente RLS', '11999999999', 10, 10, 5, 5,
        '11111111-1111-4111-8111-111111111111');
INSERT INTO order_items (id, order_id, product_id, price)
SELECT '55555555-5555-4555-8555-555555555555', '44444444-4444-4444-8444-444444444444', id, 10
  FROM products ORDER BY name LIMIT 1;

-- Chamada do RPC de criação de pedido com valores válidos (sem extras), sem o
-- endereço: é a chamada do app anterior ao COE-9, que precisa continuar valendo.
CREATE FUNCTION pg_temp.sql_cria_pedido() RETURNS text LANGUAGE sql AS $f$
  SELECT format($q$SELECT (create_order_with_stock_check(
    p_customer_name => 'RLS', p_customer_phone => '11999999999', p_customer_email => NULL,
    p_customer_notes => NULL, p_subtotal => 0.01, p_shipping_cost => 0, p_total => 0.01,
    p_deposit => 0.01, p_balance => 0, p_product_id => %L,
    p_personalization_name => NULL, p_primary_color_id => NULL, p_secondary_color_id => NULL,
    p_glitter_id => NULL, p_tassel_color_id => NULL, p_packaging_id => NULL, p_shipping_id => NULL,
    p_item_price => 0.01, p_extras => '[]'::jsonb) IS NOT NULL)::text$q$,
    (SELECT id FROM public.products ORDER BY name LIMIT 1))
$f$;

-- A mesma chamada com endereço de entrega (COE-9). Devolve o id do pedido.
CREATE FUNCTION pg_temp.sql_cria_pedido_com_endereco() RETURNS text LANGUAGE sql AS $f$
  SELECT format($q$SELECT create_order_with_stock_check(
    p_customer_name => 'RLS', p_customer_phone => '11999999999', p_customer_email => NULL,
    p_customer_notes => NULL, p_subtotal => 10, p_shipping_cost => 0, p_total => 10,
    p_deposit => 5, p_balance => 5, p_product_id => %L,
    p_personalization_name => NULL, p_primary_color_id => NULL, p_secondary_color_id => NULL,
    p_glitter_id => NULL, p_tassel_color_id => NULL, p_packaging_id => NULL, p_shipping_id => NULL,
    p_item_price => 10, p_extras => '[]'::jsonb,
    p_shipping_address => '{"zip_code":"13140735","street":" Rua Teste ","number":"12","complement":"","district":"Centro","city":"Paulinia","state":"SP"}'::jsonb)::text$q$,
    (SELECT id FROM public.products ORDER BY name LIMIT 1))
$f$;

-- Pedido da sacola inteira (COE-13): dois produtos, um frete, um endereço.
-- p_extra entra nos dois itens (NULL = sem adicionais). Devolve o id do pedido.
CREATE FUNCTION pg_temp.sql_cria_pedido_sacola(p_nome text DEFAULT 'RLS', p_extra uuid DEFAULT NULL)
RETURNS text LANGUAGE sql AS $f$
  SELECT format($q$SELECT create_order_from_cart(
    p_customer_name => %L, p_customer_phone => '11999999999', p_customer_email => NULL,
    p_customer_notes => NULL, p_customer_id => NULL, p_subtotal => 20, p_shipping_cost => 12.90,
    p_total => 32.90, p_deposit => 16.45, p_balance => 16.45, p_shipping_id => NULL,
    p_shipping_address => '{"zip_code":"13140735","street":"Rua Teste","number":"12","complement":"","district":"Centro","city":"Paulinia","state":"SP"}'::jsonb,
    p_items => jsonb_build_array(
      jsonb_build_object('product_id', %L, 'price', 10, 'extras',
        CASE WHEN %L::uuid IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('id', %L::uuid, 'price', 0)) END),
      jsonb_build_object('product_id', %L, 'price', 10, 'extras',
        CASE WHEN %L::uuid IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('id', %L::uuid, 'price', 0)) END)
    ))::text$q$,
    p_nome,
    (SELECT id FROM public.products ORDER BY name LIMIT 1), p_extra, p_extra,
    (SELECT id FROM public.products ORDER BY name OFFSET 1 LIMIT 1), p_extra, p_extra)
$f$;

-- INSERTs diretos nas tabelas de pedido (sem passar pelo RPC).
CREATE FUNCTION pg_temp.sql_insere(p_tabela text) RETURNS text LANGUAGE sql AS $f$
  SELECT CASE p_tabela
    WHEN 'orders' THEN $q$INSERT INTO orders (code, customer_name, customer_phone, subtotal, total, deposit, balance)
                          VALUES ('PED-RLSDIRET', 'X', '11999999999', 0.01, 0.01, 0.01, 0)$q$
    WHEN 'order_items' THEN $q$INSERT INTO order_items (order_id, price)
                          VALUES ('44444444-4444-4444-8444-444444444444', 0.01)$q$
    WHEN 'order_item_extras' THEN $q$INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
                          SELECT '55555555-5555-4555-8555-555555555555', id, 0 FROM options ORDER BY name LIMIT 1$q$
  END
$f$;

DO $t$
DECLARE
  c CONSTANT uuid := '11111111-1111-4111-8111-111111111111';
  a CONSTANT uuid := '22222222-2222-4222-8222-222222222222';
  o CONSTANT uuid := '33333333-3333-4333-8333-333333333333';
  v_id uuid;
  v_code text;
  v_extra uuid;
BEGIN
  -- Visitante (anon) ---------------------------------------------------------
  PERFORM pg_temp.verifica('visitante', NULL, 'lê o catálogo', 'SELECT (count(*) > 0)::text FROM categories', 'true');
  PERFORM pg_temp.verifica('visitante', NULL, 'lê o estoque', 'SELECT count(*)::text FROM inventory', pg_temp.total('inventory'));
  PERFORM pg_temp.verifica('visitante', NULL, 'não cria categoria', pg_temp.conta($$INSERT INTO categories (name, slug) VALUES ('rls', 'rls-teste')$$), 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não altera categorias', pg_temp.conta('UPDATE categories SET name = name'), '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não altera produtos', pg_temp.conta('UPDATE products SET name = name'), '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não altera estoque', pg_temp.conta('UPDATE inventory SET quantity = quantity'), '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não altera pedidos', pg_temp.conta('UPDATE orders SET status = status'), '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não lê clientes', 'SELECT count(*)::text FROM customers', '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não cancela pedido', 'SELECT ''ok'' FROM (SELECT cancel_order_restore_stock(gen_random_uuid())) s', 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não chama is_admin()', 'SELECT public.is_admin()::text', 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não lê pedidos', 'SELECT count(*)::text FROM orders', '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não lê itens de pedido', 'SELECT count(*)::text FROM order_items', '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'acompanha pelo código (minúsculas e espaços)', $$SELECT status FROM public.track_order(' ped-rlsteste ')$$, 'pending_payment');
  PERFORM pg_temp.verifica('visitante', NULL, 'acompanhamento mostra o produto', $$SELECT (product_name IS NOT NULL)::text FROM public.track_order('PED-RLSTESTE')$$, 'true');
  PERFORM pg_temp.verifica('visitante', NULL, 'código inexistente não acha nada', $$SELECT count(*)::text FROM public.track_order('PED-NAOEXISTE')$$, '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'curinga no código não varre pedidos', $$SELECT count(*)::text FROM public.track_order('PED-%')$$, '0');
  PERFORM pg_temp.verifica('visitante', NULL, 'não chama a função de criar pedido', pg_temp.sql_cria_pedido(), 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não chama a função de criar pedido da sacola', pg_temp.sql_cria_pedido_sacola(), 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não insere pedido direto', pg_temp.sql_insere('orders'), 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não insere item de pedido direto', pg_temp.sql_insere('order_items'), 'erro 42501');
  PERFORM pg_temp.verifica('visitante', NULL, 'não insere extra de pedido direto', pg_temp.sql_insere('order_item_extras'), 'erro 42501');

  -- Cliente logado (sem papel de admin) ------------------------------------------
  PERFORM pg_temp.verifica('cliente', c, 'is_admin() é falso', 'SELECT public.is_admin()::text', 'false');
  PERFORM pg_temp.verifica('cliente', c, 'lê o catálogo', 'SELECT (count(*) > 0)::text FROM products', 'true');
  PERFORM pg_temp.verifica('cliente', c, 'não cria categoria', pg_temp.conta($$INSERT INTO categories (name, slug) VALUES ('rls', 'rls-teste')$$), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não altera categorias', pg_temp.conta('UPDATE categories SET name = name'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não altera produtos', pg_temp.conta('UPDATE products SET base_price = base_price'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não apaga produtos', pg_temp.conta('DELETE FROM products'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não altera opções', pg_temp.conta('UPDATE options SET price = price'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não altera opções por produto', pg_temp.conta('UPDATE product_options SET option_id = option_id'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não apaga categorias por produto', pg_temp.conta('DELETE FROM product_category_links'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não altera estoque', pg_temp.conta('UPDATE inventory SET quantity = quantity + 100'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não ajusta estoque por upsert', pg_temp.conta($$INSERT INTO inventory (option_id, quantity) SELECT id, 7 FROM options WHERE is_tangible ON CONFLICT (option_id) DO UPDATE SET quantity = EXCLUDED.quantity$$), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não altera pedidos', pg_temp.conta($$UPDATE orders SET status = 'paid'$$), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não apaga pedidos', pg_temp.conta('DELETE FROM orders'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não altera itens de pedido', pg_temp.conta('UPDATE order_items SET price = price'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não apaga extras de pedido', pg_temp.conta('DELETE FROM order_item_extras'), '0');
  PERFORM pg_temp.verifica('cliente', c, 'lê só o próprio cadastro', 'SELECT count(*)::text FROM customers', '1');
  PERFORM pg_temp.verifica('cliente', c, 'altera o próprio nome', pg_temp.conta(format($$UPDATE customers SET full_name = 'Novo Nome', updated_at = now() WHERE id = %L$$, c)), '1');
  PERFORM pg_temp.verifica('cliente', c, 'não altera o próprio e-mail', pg_temp.conta(format($$UPDATE customers SET email = 'outro@teste.invalid' WHERE id = %L$$, c)), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não altera outros clientes', pg_temp.conta(format($$UPDATE customers SET full_name = full_name WHERE id <> %L$$, c)), '0');
  PERFORM pg_temp.verifica('cliente', c, 'não cancela pedido', 'SELECT ''ok'' FROM (SELECT cancel_order_restore_stock(gen_random_uuid())) s', 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'lê só o próprio pedido', 'SELECT count(*)::text FROM orders', '1');
  PERFORM pg_temp.verifica('cliente', c, 'lê os itens do próprio pedido', 'SELECT count(*)::text FROM order_items', '1');
  PERFORM pg_temp.verifica('cliente', c, 'não chama a função de criar pedido', pg_temp.sql_cria_pedido(), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não chama a função de criar pedido da sacola', pg_temp.sql_cria_pedido_sacola(), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não insere pedido direto', pg_temp.sql_insere('orders'), 'erro 42501');
  PERFORM pg_temp.verifica('cliente', c, 'não insere item de pedido direto', pg_temp.sql_insere('order_items'), 'erro 42501');

  -- Outro cliente logado (sem pedidos) ---------------------------------------------
  PERFORM pg_temp.verifica('outro', o, 'não lê pedidos de outros', 'SELECT count(*)::text FROM orders', '0');
  PERFORM pg_temp.verifica('outro', o, 'não lê itens de outros', 'SELECT count(*)::text FROM order_items', '0');
  PERFORM pg_temp.verifica('outro', o, 'não lê extras de outros', 'SELECT count(*)::text FROM order_item_extras', '0');

  -- Admin ------------------------------------------------------------------------
  PERFORM pg_temp.verifica('admin', a, 'is_admin() é verdadeiro', 'SELECT public.is_admin()::text', 'true');
  PERFORM pg_temp.verifica('admin', a, 'cria categoria', pg_temp.conta($$INSERT INTO categories (name, slug) VALUES ('rls', 'rls-teste')$$), '1');
  PERFORM pg_temp.verifica('admin', a, 'altera categorias', pg_temp.conta('UPDATE categories SET name = name'), pg_temp.total('categories'));
  PERFORM pg_temp.verifica('admin', a, 'apaga categorias por produto', pg_temp.conta('DELETE FROM product_category_links'), pg_temp.total('product_category_links'));
  PERFORM pg_temp.verifica('admin', a, 'altera produtos', pg_temp.conta('UPDATE products SET name = name'), pg_temp.total('products'));
  PERFORM pg_temp.verifica('admin', a, 'altera opções', pg_temp.conta('UPDATE options SET price = price'), pg_temp.total('options'));
  PERFORM pg_temp.verifica('admin', a, 'altera opções por produto', pg_temp.conta('UPDATE product_options SET option_id = option_id'), pg_temp.total('product_options'));
  PERFORM pg_temp.verifica('admin', a, 'altera categorias por produto', pg_temp.conta('UPDATE product_category_links SET category_id = category_id'), pg_temp.total('product_category_links'));
  PERFORM pg_temp.verifica('admin', a, 'altera estoque', pg_temp.conta('UPDATE inventory SET quantity = quantity'), pg_temp.total('inventory'));
  PERFORM pg_temp.verifica('admin', a, 'ajusta estoque por upsert (cria a linha que falta)', pg_temp.conta($$INSERT INTO inventory (option_id, quantity) SELECT id, 7 FROM options WHERE is_tangible ON CONFLICT (option_id) DO UPDATE SET quantity = EXCLUDED.quantity$$), (SELECT count(*)::text FROM options WHERE is_tangible));
  PERFORM pg_temp.verifica('admin', a, 'altera pedidos', pg_temp.conta('UPDATE orders SET status = status'), pg_temp.total('orders'));
  PERFORM pg_temp.verifica('admin', a, 'altera itens de pedido', pg_temp.conta('UPDATE order_items SET price = price'), pg_temp.total('order_items'));
  PERFORM pg_temp.verifica('admin', a, 'altera extras de pedido', pg_temp.conta('UPDATE order_item_extras SET price = price'), pg_temp.total('order_item_extras'));
  PERFORM pg_temp.verifica('admin', a, 'lê todos os clientes', 'SELECT count(*)::text FROM customers', pg_temp.total('customers'));
  PERFORM pg_temp.verifica('admin', a, 'cancela pedido', 'SELECT ''ok'' FROM (SELECT cancel_order_restore_stock(gen_random_uuid())) s', 'ok');
  PERFORM pg_temp.verifica('admin', a, 'lê todos os pedidos', 'SELECT count(*)::text FROM orders', pg_temp.total('orders'));

  -- Servidor (service role, usada só pelo checkout) ------------------------------
  PERFORM pg_temp.verifica('servidor', NULL, 'cria pedido pela função (sem endereço, como o app anterior ao COE-9)', pg_temp.sql_cria_pedido(), 'true');
  PERFORM pg_temp.verifica('servidor', NULL, 'cria pedido pela função com endereço', format('SELECT (x IS NOT NULL)::text FROM (%s) s(x)', pg_temp.sql_cria_pedido_com_endereco()), 'true');
  PERFORM pg_temp.verifica('servidor', NULL, 'cria pedido da sacola (2 itens) pela função', format('SELECT (x IS NOT NULL)::text FROM (%s) s(x)', pg_temp.sql_cria_pedido_sacola()), 'true');
  PERFORM pg_temp.verifica('servidor', NULL, 'banco recusa CEP fora do formato', pg_temp.conta($$UPDATE orders SET shipping_zip_code = '1314073' WHERE code = 'PED-RLSTESTE'$$), 'erro 23514');
  PERFORM pg_temp.verifica('servidor', NULL, 'banco recusa UF fora do formato', pg_temp.conta($$UPDATE orders SET shipping_state = 'sp' WHERE code = 'PED-RLSTESTE'$$), 'erro 23514');

  -- Banco ------------------------------------------------------------------------
  -- Código gerado na criação do pedido (SEC-3). Roda como dono, fora de verifica,
  -- porque precisa ler o pedido criado; o ROLLBACK final desfaz o pedido.
  v_id := create_order_with_stock_check(
    p_customer_name => 'RLS', p_customer_phone => '11999999999', p_customer_email => NULL,
    p_customer_notes => NULL, p_subtotal => 10, p_shipping_cost => 0, p_total => 10,
    p_deposit => 5, p_balance => 5, p_product_id => (SELECT id FROM products ORDER BY name LIMIT 1),
    p_personalization_name => NULL, p_primary_color_id => NULL, p_secondary_color_id => NULL,
    p_glitter_id => NULL, p_tassel_color_id => NULL, p_packaging_id => NULL, p_shipping_id => NULL,
    p_item_price => 10, p_extras => '[]'::jsonb);
  SELECT code INTO v_code FROM orders WHERE id = v_id;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'código novo: PED- + 8 caracteres sem 0/O/1/I', 'PED-XXXXXXXX', coalesce(v_code, 'null'),
          coalesce(v_code ~ '^PED-[A-HJ-NP-Z2-9]{8}$', false));

  -- Endereço gravado no pedido (COE-9): espaços nas pontas saem, vazio vira NULL.
  BEGIN
    EXECUTE pg_temp.sql_cria_pedido_com_endereco() INTO v_id;
    EXECUTE $q$SELECT concat_ws('|', shipping_zip_code, shipping_street, shipping_number,
                     coalesce(shipping_complement, 'null'), shipping_district, shipping_city, shipping_state)
                FROM orders WHERE id = $1$q$ INTO v_code USING v_id;
  EXCEPTION WHEN OTHERS THEN v_code := 'erro ' || SQLSTATE;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'grava o endereço de entrega no pedido', '13140735|Rua Teste|12|null|Centro|Paulinia|SP',
          coalesce(v_code, 'null'), v_code IS NOT DISTINCT FROM '13140735|Rua Teste|12|null|Centro|Paulinia|SP');

  -- Uma só versão da função: a antiga (sem endereço) não pode sobrar como
  -- sobrecarga, com as permissões de antes do S3.
  SELECT count(*)::text INTO v_code FROM pg_proc
   WHERE proname = 'create_order_with_stock_check' AND pronamespace = 'public'::regnamespace;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'uma só versão da função de criar pedido', '1', v_code, v_code = '1');

  -- Pedido da sacola (COE-13) ---------------------------------------------------
  -- Um pedido com os 2 itens, um frete e o endereço; acompanhamento mostra
  -- o primeiro produto e quantos mais.
  BEGIN
    EXECUTE pg_temp.sql_cria_pedido_sacola() INTO v_id;
    SELECT concat_ws('|', (SELECT count(*) FROM order_items WHERE order_id = v_id),
                     o.shipping_cost, o.total, o.shipping_zip_code)
      INTO v_code FROM orders o WHERE o.id = v_id;
  EXCEPTION WHEN OTHERS THEN v_code := 'erro ' || SQLSTATE;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'pedido da sacola: 2 itens, um frete, endereço', '2|12.90|32.90|13140735',
          coalesce(v_code, 'null'), v_code IS NOT DISTINCT FROM '2|12.90|32.90|13140735');

  SELECT (t.product_name = (SELECT name FROM products ORDER BY name LIMIT 1) || ' + 1 item')::text
    INTO v_code FROM orders o, public.track_order(o.code) t WHERE o.id = v_id;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'acompanhamento mostra o 1º produto + 1 item', 'true', coalesce(v_code, 'null'), v_code = 'true');

  -- Estoque de um adicional tangível: desce uma vez por item; se faltar no
  -- 2º item, nada é gravado (COE-15). As alterações somem no ROLLBACK final.
  SELECT o.id INTO v_extra FROM options o JOIN inventory i ON i.option_id = o.id
   WHERE o.type = 'extra' AND o.is_tangible ORDER BY o.name LIMIT 1;
  UPDATE inventory SET quantity = 5 WHERE option_id = v_extra;
  BEGIN
    EXECUTE pg_temp.sql_cria_pedido_sacola('RLS-SACOLA-ESTOQUE', v_extra);
    SELECT quantity::text INTO v_code FROM inventory WHERE option_id = v_extra;
  EXCEPTION WHEN OTHERS THEN v_code := 'erro ' || SQLSTATE;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'estoque do adicional desce uma vez por item (5 → 3)', '3', coalesce(v_code, 'null'), v_code = '3');

  UPDATE inventory SET quantity = 1 WHERE option_id = v_extra;
  BEGIN
    EXECUTE pg_temp.sql_cria_pedido_sacola('RLS-SACOLA-FALHA', v_extra);
    v_code := 'gravou';
  EXCEPTION WHEN OTHERS THEN
    SELECT concat_ws('|', (SELECT quantity FROM inventory WHERE option_id = v_extra),
                     (SELECT count(*) FROM orders WHERE customer_name = 'RLS-SACOLA-FALHA'),
                     CASE WHEN SQLERRM LIKE 'Extra fora de estoque%' THEN 'sem estoque' ELSE SQLSTATE END)
      INTO v_code;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'sem estoque no 2º item: nada é gravado (estoque|pedidos|erro)', '1|0|sem estoque',
          coalesce(v_code, 'null'), v_code IS NOT DISTINCT FROM '1|0|sem estoque');

  BEGIN
    PERFORM create_order_from_cart('RLS', '11999999999', NULL, NULL, NULL, 0, 0, 0, 0, 0, NULL, NULL, '[]'::jsonb);
    v_code := 'gravou';
  EXCEPTION WHEN OTHERS THEN v_code := 'erro ' || SQLSTATE;
  END;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'recusa sacola vazia', 'erro 22023', coalesce(v_code, 'null'), v_code = 'erro 22023');

  SELECT count(*)::text INTO v_code FROM pg_proc
   WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace;
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES ('banco', 'uma só versão da função de criar pedido da sacola', '1', v_code, v_code = '1');
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
