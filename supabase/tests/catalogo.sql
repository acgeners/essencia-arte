-- Testes do catálogo (COE-31, migration 20261219000000; COE-36 e COE-37,
-- migration 20261220000000): categoria com produto
-- não se exclui (o banco recusa, 23503), nem pelo admin; categoria vazia sai;
-- excluir produto leva os vínculos de opções e continua barrado se houver pedido.
-- As corridas entre sessões (incluir produto × excluir categoria) estão em
-- tests/concorrencia/catalogo.mjs. Roda com `pnpm test:db`, depois da base comum
-- (_harness.sql), numa transação desfeita no fim.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES ('77777777-7777-4777-8777-7777777c0e31', 'catalogo-admin@teste.invalid', 'authenticated', 'authenticated',
        '{"provider":"email","role":"admin"}', '{"full_name":"Admin Catálogo"}');

INSERT INTO public.categories (id, name, slug) VALUES
  ('c0e31000-0000-4000-8000-000000000001', 'Categoria com produto', 'categoria-com-produto-coe31'),
  ('c0e31000-0000-4000-8000-000000000002', 'Categoria vazia', 'categoria-vazia-coe31');
INSERT INTO public.products (id, category_id, name, base_price, personalizacao) VALUES
  ('c0e31000-0000-4000-8000-0000000000a1', 'c0e31000-0000-4000-8000-000000000001', 'Produto do teste COE-31', 10, public.personalizacao_padrao());
INSERT INTO public.product_options (product_id, option_id)
  SELECT 'c0e31000-0000-4000-8000-0000000000a1', id FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1;

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

SELECT pg_temp.registra('banco', 'a chave products.category_id recusa a exclusão (RESTRICT), com o mesmo nome',
  'r', (SELECT confdeltype::text FROM pg_constraint WHERE conname = 'products_category_id_fkey' AND conrelid = 'public.products'::regclass));
SELECT pg_temp.registra('banco', 'os vínculos de opções continuam saindo com o produto (cascata)',
  'c', (SELECT confdeltype::text FROM pg_constraint WHERE conname = 'product_options_product_id_fkey'));

SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31',
  'admin: excluir categoria com produto é recusado pelo banco (23503)',
  $$DELETE FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000001'$$, 'erro 23503');
SELECT pg_temp.registra('banco', 'depois da recusa, a categoria e o produto continuam lá', '1|1',
  (SELECT count(*)::text FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000001') || '|' ||
  (SELECT count(*)::text FROM public.products WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'));
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31',
  'admin: excluir categoria vazia funciona',
  $$DELETE FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000002'$$, 'ok');
SELECT pg_temp.verifica('servidor', NULL,
  'servidor (service role): também não exclui categoria com produto',
  $$DELETE FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000001'$$, 'erro 23503');
SELECT pg_temp.verifica('anon', NULL,
  'visitante: não exclui categoria nenhuma (RLS, nada apagado)',
  pg_temp.conta($$DELETE FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000002'$$), '0');

-- COE-36 e COE-37 (migration 20261220000000): preços e estoque válidos no banco,
-- inclusive para a administração e a service role. NaN entra por extenso: o
-- numeric aceita 'NaN', e 'NaN' > 0 é verdadeiro.
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: preço base zero é recusado (23514)',
  $$UPDATE public.products SET base_price = 0 WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'erro 23514');
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: preço base negativo é recusado (23514)',
  $$UPDATE public.products SET base_price = -1 WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: preço base NaN é recusado (23514)',
  $$UPDATE public.products SET base_price = 'NaN' WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: preço base acima de 99.999,99 é recusado (23514)',
  $$UPDATE public.products SET base_price = 100000 WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: preço base nulo é recusado (23502)',
  $$UPDATE public.products SET base_price = NULL WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'erro 23502');
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: preço base válido (12,50) é aceito',
  $$UPDATE public.products SET base_price = 12.50 WHERE id = 'c0e31000-0000-4000-8000-0000000000a1'$$, 'ok');
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: opção com preço negativo é recusada (23514)',
  $$INSERT INTO public.options (type, name, price) VALUES ('extra', 'Opção COE-36 negativa', -0.01)$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: opção com preço NaN é recusada (23514)',
  $$INSERT INTO public.options (type, name, price) VALUES ('extra', 'Opção COE-36 NaN', 'NaN')$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: opção com preço nulo é recusada (23502)',
  $$INSERT INTO public.options (type, name, price) VALUES ('extra', 'Opção COE-36 nula', NULL)$$, 'erro 23502');
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: opção grátis (zero) e opção sem preço informado (padrão 0) são aceitas',
  $$INSERT INTO public.options (type, name, price, cor_hex) VALUES ('color', 'Opção COE-36 grátis', 0, '#112233'); INSERT INTO public.options (type, name, cor_hex) VALUES ('color', 'Opção COE-36 padrão', '#112233')$$, 'ok');
SELECT pg_temp.verifica('admin', '77777777-7777-4777-8777-7777777c0e31', 'admin: estoque negativo é recusado (23514)',
  $$UPDATE public.inventory SET quantity = -1 WHERE option_id = (SELECT option_id FROM public.inventory ORDER BY option_id LIMIT 1)$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'servidor: estoque nulo é recusado (23502)',
  $$UPDATE public.inventory SET quantity = NULL WHERE option_id = (SELECT option_id FROM public.inventory ORDER BY option_id LIMIT 1)$$, 'erro 23502');
DO $t$
DECLARE o uuid; q int; n int;
BEGIN
  -- COE-37: a gravação condicional do painel só grava se a quantidade ainda é
  -- a que a tela mostrou. Com a quantidade mudada (uma reserva), nada é gravado.
  SELECT option_id, quantity INTO o, q FROM public.inventory ORDER BY option_id LIMIT 1;
  UPDATE public.inventory SET quantity = quantity - 1 WHERE option_id = o AND quantity > 0; -- a "reserva"
  UPDATE public.inventory SET quantity = q + 15 WHERE option_id = o AND quantity = q;     -- a tela antiga
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.registra('banco', 'ajuste condicional com a quantidade antiga não grava (a reserva fica)',
    '0|' || (CASE WHEN q > 0 THEN q - 1 ELSE q END), n || '|' || (SELECT quantity FROM public.inventory WHERE option_id = o));
END
$t$;

DO $t$
DECLARE r text;
BEGIN
  -- Sem o produto, a categoria sai; excluir o produto leva os vínculos de opções.
  DELETE FROM public.products WHERE id = 'c0e31000-0000-4000-8000-0000000000a1';
  PERFORM pg_temp.registra('banco', 'excluir o produto leva os vínculos de opções dele', '0',
    (SELECT count(*)::text FROM public.product_options WHERE product_id = 'c0e31000-0000-4000-8000-0000000000a1'));
  BEGIN
    DELETE FROM public.categories WHERE id = 'c0e31000-0000-4000-8000-000000000001';
    r := 'ok';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'sem produtos, a categoria sai', 'ok', r);
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
