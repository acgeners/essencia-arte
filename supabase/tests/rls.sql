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

-- Executa p_sql (que devolve um único valor) como o papel do usuário e registra
-- o resultado. Cada verificação roda numa subtransação que é sempre desfeita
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
      CASE WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated')::text END,
      true);
    EXECUTE format('SET LOCAL ROLE %I', CASE WHEN p_usuario IS NULL THEN 'anon' ELSE 'authenticated' END);
    EXECUTE p_sql INTO v;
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
INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'rls-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente RLS"}'),
  ('22222222-2222-4222-8222-222222222222', 'rls-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin RLS"}');

DO $t$
DECLARE
  c CONSTANT uuid := '11111111-1111-4111-8111-111111111111';
  a CONSTANT uuid := '22222222-2222-4222-8222-222222222222';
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
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
