-- Testes do item 37 (COE-20): status e estoque com regras no banco
-- (migration 20261210000000_status_e_estoque). Roda com `pnpm test:db`, depois
-- da base comum (_harness.sql), numa transação desfeita no fim.
--
-- As corridas entre sessões (dois cancelamentos, cancelar × confirmar) estão em
-- tests/concorrencia/pedidos.mjs: precisam de duas conexões de verdade.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-777777777777', 'pedidos-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Pedidos"}'),
  ('88888888-8888-4888-8888-888888888888', 'pedidos-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Pedidos"}');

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

-- Pedido ANTIGO (formato anterior ao F4b: campos fixos e "extras", gravados em
-- order_item_extras), pelo próprio código de pedido do F1 (pg_temp.pedido_legado,
-- tests/helpers/pedido-legado.mjs). Para os cenários sobre pedidos que já existem.
CREATE FUNCTION pg_temp.pedido_antigo(p_extras uuid[] DEFAULT '{}', p_cliente uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE
  v_id uuid;
BEGIN
  EXECUTE format('SELECT pg_temp.pedido_legado(%L, %L, NULL, NULL, %L, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb%s)',
    'Teste pedidos', pg_temp.telefone_teste(), p_cliente,
    pg_temp.com_linhas(jsonb_build_array(jsonb_build_object(
       'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1),
       'price', 10,
       'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e, 'price', 0)) FROM unnest(p_extras) e), '[]'::jsonb)))),
    pg_temp.args_compra(5)) INTO v_id;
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

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-777777777777';
  cli CONSTANT uuid := '88888888-8888-4888-8888-888888888888';
  todos CONSTANT text[] := ARRAY['pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered', 'cancelled'];
  -- A matriz vigente (a que o painel usava em ORDER_STATUS_TRANSITIONS). Nenhuma regra nova.
  permitidas CONSTANT text[] := ARRAY[
    'pending_payment>payment_confirmed', 'pending_payment>cancelled',
    'payment_confirmed>in_production', 'payment_confirmed>cancelled',
    'in_production>ready', 'in_production>cancelled',
    'ready>shipped', 'ready>cancelled',
    'shipped>delivered'];
  a uuid; b uuid; c uuid; qa int; qb int;
  p uuid; p2 uuid; de text; para text; r text;
  erros_perm text := ''; erros_proib text := ''; n_perm int := 0; n_proib int := 0;
  antes timestamptz;
BEGIN
  -- Dois adicionais físicos com linha de estoque, com folga.
  SELECT array_agg(o.id ORDER BY o.name) INTO STRICT erros_perm
    FROM public.options o JOIN public.inventory i ON i.option_id = o.id
   WHERE o.is_tangible AND o.type = 'extra';
  a := (string_to_array(trim(both '{}' from erros_perm), ','))[1]::uuid;
  b := (string_to_array(trim(both '{}' from erros_perm), ','))[2]::uuid;
  erros_perm := '';
  UPDATE public.inventory SET quantity = 50 WHERE option_id IN (a, b);

  -- 1. Matriz -------------------------------------------------------------
  PERFORM pg_temp.registra('banco', 'matriz de transições = a vigente no painel (9 pares)',
    array_to_string(ARRAY(SELECT unnest(permitidas) ORDER BY 1), ','),
    (SELECT string_agg(from_status || '>' || to_status, ',' ORDER BY from_status || '>' || to_status)
       FROM public.order_status_transitions));

  -- 2. Todas as 42 transições, pelo admin, com UPDATE direto ------------
  FOREACH de IN ARRAY todos LOOP
    FOREACH para IN ARRAY todos LOOP
      CONTINUE WHEN de = para;
      p := pg_temp.novo_pedido(ARRAY[a]);
      PERFORM pg_temp.leva(p, de);
      -- Cancelar em produção ou pronto exige a decisão de devolução (item 39c-1):
      -- pela função do painel, devolvendo tudo; o UPDATE direto é recusado
      -- (conferido em devolucao.sql).
      IF para = 'cancelled' AND de IN ('in_production', 'ready') THEN
        r := pg_temp.executa('admin', adm, format('SELECT 1 FROM public.cancelar_pedido(%L, %L, %L::jsonb)',
               p, de, (SELECT estoque_reservado FROM public.orders WHERE id = p)));
      ELSIF (de || '>' || para) IN ('pending_payment>payment_confirmed', 'shipped>delivered') THEN
        -- Item 39c-2b: pagamento e entrega só pelo livro (fluxos.sql); o UPDATE
        -- direto é recusado. Aqui, a transição em si, pelo atalho de teste.
        r := pg_temp.executa('admin', adm, format('UPDATE public.orders SET status = %L WHERE id = %L', para, p));
        IF r <> 'erro 23514' THEN erros_perm := erros_perm || de || '>' || para || '(UPDATE direto passou: ' || r || ') '; END IF;
        PERFORM pg_temp.libera_confirmacoes(p);
        r := pg_temp.executa('admin', adm, format('UPDATE public.orders SET status = %L WHERE id = %L', para, p));
        PERFORM pg_temp.fecha_confirmacoes();
      ELSE
        r := pg_temp.executa('admin', adm, format('UPDATE public.orders SET status = %L WHERE id = %L', para, p));
      END IF;
      IF (de || '>' || para) = ANY (permitidas) THEN
        n_perm := n_perm + 1;
        IF r <> '1' OR pg_temp.status(p) <> para THEN erros_perm := erros_perm || de || '>' || para || '(' || r || ') '; END IF;
      ELSE
        n_proib := n_proib + 1;
        IF r <> 'erro 23514' OR pg_temp.status(p) <> de THEN erros_proib := erros_proib || de || '>' || para || '(' || r || ') '; END IF;
      END IF;
    END LOOP;
  END LOOP;
  PERFORM pg_temp.registra('admin', 'as 9 transições permitidas passam', '9 testadas, falhas: ', n_perm || ' testadas, falhas: ' || erros_perm);
  PERFORM pg_temp.registra('admin', 'as 33 proibidas são recusadas (23514) e o status não muda (inclui cancelado → ativo)',
    '33 testadas, falhas: ', n_proib || ' testadas, falhas: ' || erros_proib);

  -- 3. Status inválido ---------------------------------------------------
  p := pg_temp.novo_pedido();
  PERFORM pg_temp.registra('admin', 'status inexistente é recusado', 'erro 23514',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'qualquer-coisa' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'pedido novo com status inexistente é recusado', 'erro 23514',
    pg_temp.executa('servidor', NULL, $$INSERT INTO public.orders (code, status, customer_name, customer_phone, subtotal, total, deposit, balance)
                                         VALUES ('PED-TESTEX01', 'pago', 'X', '11999999999', 1, 1, 1, 0)$$));

  -- 4. Cancelar devolve exatamente o que foi baixado ----------------------
  qa := pg_temp.estoque(a); qb := pg_temp.estoque(b);
  p := pg_temp.novo_pedido(ARRAY[a, b], NULL, 2);
  PERFORM pg_temp.registra('banco', 'pedido com 2 itens, cada um com os adicionais A e B, baixa 2 de cada',
    (qa - 2) || '|' || (qb - 2), pg_temp.estoque(a) || '|' || pg_temp.estoque(b));
  PERFORM pg_temp.registra('banco', 'o pedido registra o que foi baixado (estoque_reservado)', '2|2',
    (SELECT (estoque_reservado->>a::text) || '|' || (estoque_reservado->>b::text) FROM public.orders WHERE id = p));
  PERFORM pg_temp.registra('admin', 'cancelar (UPDATE direto)', '1',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('banco', 'cancelar devolve exatamente 2 de cada', qa || '|' || qb, pg_temp.estoque(a) || '|' || pg_temp.estoque(b));

  -- 5. Cancelar de novo não devolve outra vez ----------------------------
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.executa('admin', adm, format('SELECT public.cancel_order_restore_stock(%L)', p));
  PERFORM pg_temp.registra('banco', 'cancelar de novo (UPDATE e função) não mexe no estoque', qa || '|' || qb,
    pg_temp.estoque(a) || '|' || pg_temp.estoque(b));
  PERFORM pg_temp.registra('admin', 'cancelado não volta a "pago" e o estoque fica', 'erro 23514|' || qa,
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'payment_confirmed' WHERE id = %L$$, p))
      || '|' || pg_temp.estoque(a));

  -- 6. Enviado e entregue não são canceláveis nem devolvem estoque --------
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.leva(p, 'shipped');
  PERFORM pg_temp.registra('admin', 'enviado não cancela (UPDATE) e o estoque fica baixado', 'erro 23514|' || (qa - 1),
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p))
      || '|' || pg_temp.estoque(a));
  PERFORM pg_temp.leva(p, 'delivered');
  PERFORM pg_temp.registra('admin', 'entregue não cancela pela função antiga e o estoque fica baixado', 'erro 23514|' || (qa - 1),
    pg_temp.executa('admin', adm, format('SELECT public.cancel_order_restore_stock(%L)', p)) || '|' || pg_temp.estoque(a));

  -- 7. Atomicidade: um UPDATE que pega um pedido proibido não aplica nada --
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  p2 := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.leva(p2, 'delivered');
  PERFORM pg_temp.registra('admin', 'cancelar dois pedidos de uma vez, um entregue: nada muda', 'erro 23514|pending_payment|' || (qa - 2),
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id IN (%L, %L)$$, p, p2))
      || '|' || pg_temp.status(p) || '|' || pg_temp.estoque(a));

  -- 8. Ação baseada em status desatualizado ------------------------------
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.leva(p, 'payment_confirmed');
  -- A tela mostrava "Aguardando pagamento"; o pedido já foi pago. Cancelar seria
  -- uma transição válida, mas não era essa a intenção: nada muda.
  PERFORM pg_temp.registra('admin', 'cancelar com status esperado desatualizado: 0 linhas, nada muda',
    '0|payment_confirmed|' || (qa - 1),
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L AND status = 'pending_payment'$$, p))
      || '|' || pg_temp.status(p) || '|' || pg_temp.estoque(a));

  -- 9. Confirmação repetida não tem efeito -------------------------------
  -- (O caminho real de "pago" é confirmar_pagamento, item 39c-2b, testado em
  -- fluxos.sql; aqui, a semântica do item 37 com o atalho de teste.)
  p := pg_temp.novo_pedido();
  PERFORM pg_temp.libera_confirmacoes(p);
  UPDATE public.orders SET updated_at = '2000-01-01' WHERE id = p;
  PERFORM pg_temp.registra('admin', 'confirmar (status esperado = aguardando)', '1',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'payment_confirmed' WHERE id = %L AND status = 'pending_payment'$$, p)));
  PERFORM pg_temp.registra('banco', 'a mudança real atualiza updated_at', 'true',
    ((SELECT updated_at FROM public.orders WHERE id = p) > '2000-01-02')::text);
  UPDATE public.orders SET updated_at = '2000-01-01' WHERE id = p;
  PERFORM pg_temp.registra('admin', 'confirmar de novo com o mesmo status esperado: 0 linhas', '0',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'payment_confirmed' WHERE id = %L AND status = 'pending_payment'$$, p)));
  -- Ação e leitura em comandos separados: numa expressão só, a subconsulta seria
  -- avaliada antes do UPDATE (InitPlan) e o teste não provaria nada.
  r := pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'payment_confirmed' WHERE id = %L$$, p));
  PERFORM pg_temp.fecha_confirmacoes();
  PERFORM pg_temp.registra('admin', 'confirmar de novo sem status esperado: sem efeito (nem updated_at)', '1|2000-01-01',
    r || '|' || (SELECT updated_at::date FROM public.orders WHERE id = p)::text);

  -- 10. Função antiga de cancelamento (app no ar) devolve uma vez ---------
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  PERFORM pg_temp.executa('admin', adm, format('SELECT public.cancel_order_restore_stock(%L)', p));
  PERFORM pg_temp.registra('admin', 'função antiga cancela e devolve uma vez', 'cancelled|' || qa,
    pg_temp.status(p) || '|' || pg_temp.estoque(a));

  -- 12. Devolução = baixa, mesmo se algo mudar depois (estoque_reservado) ---
  -- Desde o bloco F, tipo e "físico" são imutáveis (gatilho options_imutaveis,
  -- EA011). A devolução continua sem depender deles: 12a e 12b desligam a guarda
  -- só nesta transação desfeita, para provar isso mesmo num banco alterado à mão.
  PERFORM pg_temp.registra('admin', 'o "físico" de uma opção não muda depois de criada (EA011)', 'erro EA011',
    pg_temp.executa('admin', adm, format('UPDATE public.options SET is_tangible = NOT is_tangible WHERE id = %L', a)));
  PERFORM pg_temp.registra('admin', 'o tipo de uma opção não muda depois de criada (EA011)', 'erro EA011',
    pg_temp.executa('admin', adm, format($$UPDATE public.options SET type = 'glitter' WHERE id = %L$$, a)));
  ALTER TABLE public.options DISABLE TRIGGER options_imutaveis;
  -- 12a. A opção deixa de ser física no painel depois do pedido.
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  UPDATE public.options SET is_tangible = false WHERE id = a;
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  UPDATE public.options SET is_tangible = true WHERE id = a;
  PERFORM pg_temp.registra('banco', 'opção deixou de ser física depois do pedido: devolve a unidade baixada', qa::text, pg_temp.estoque(a)::text);

  -- 12b. Uma opção que não era física passa a ser, com estoque, depois do pedido.
  SELECT id INTO c FROM public.options WHERE type = 'color' AND NOT is_tangible ORDER BY name LIMIT 1;
  p := pg_temp.novo_pedido('{}', NULL, 1, c);
  UPDATE public.options SET is_tangible = true WHERE id = c;
  INSERT INTO public.inventory (option_id, quantity) VALUES (c, 10);
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('banco', 'opção passou a ser física depois do pedido: nada a devolver (nada foi baixado)', '10',
    pg_temp.estoque(c)::text);
  DELETE FROM public.inventory WHERE option_id = c;
  UPDATE public.options SET is_tangible = false WHERE id = c;
  ALTER TABLE public.options ENABLE TRIGGER options_imutaveis;

  -- 12c. A linha de estoque é apagada depois do pedido.
  p := pg_temp.novo_pedido(ARRAY[b]);
  DELETE FROM public.inventory WHERE option_id = b;
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('banco', 'linha de estoque apagada depois do pedido: recriada com a unidade devolvida', '1',
    coalesce(pg_temp.estoque(b)::text, 'sem linha'));
  UPDATE public.inventory SET quantity = 50 WHERE option_id = b;

  -- 12d. Os itens do pedido são alterados depois (admin, pela API). Só um pedido
  --      antigo tem itens alteráveis (order_item_extras); o instantâneo é imutável.
  qa := pg_temp.estoque(a);
  p := pg_temp.pedido_antigo(ARRAY[a]);
  PERFORM pg_temp.registra('banco', 'pedido antigo (F1, sem instantâneo): um adicional em order_item_extras e a reserva gravada', '1|1|true',
    (SELECT count(*)::text FROM public.order_item_extras x JOIN public.order_items i ON i.id = x.order_item_id WHERE i.order_id = p) || '|' ||
    (SELECT estoque_reservado->>a::text FROM public.orders WHERE id = p) || '|' ||
    (SELECT bool_and(personalizacao IS NULL)::text FROM public.order_items WHERE order_id = p));
  DELETE FROM public.order_item_extras WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id = p);
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('banco', 'itens alterados depois do pedido (antigo): devolve o que foi baixado', qa::text, pg_temp.estoque(a)::text);

  -- 12e. Pedido criado antes da migration do item 37 (sem estoque_reservado).
  --      Desde a 39c-1: nada é devolvido por presunção (não se sabe o que foi
  --      reservado); a administradora ajusta em Estoque, se for o caso.
  qa := pg_temp.estoque(a);
  p := pg_temp.novo_pedido(ARRAY[a]);
  -- Simula um pedido anterior à migration (só o teste pode: a guarda impede).
  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  UPDATE public.orders SET estoque_reservado = NULL WHERE id = p;
  PERFORM set_config('essencia.registrando_reserva', 'off', true);
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('banco', 'pedido anterior à migration: nada volta por presunção (39c-1); registro "sem_registro"', (qa - 1)::text || '|sem_registro|{}',
    pg_temp.estoque(a)::text || '|' || (SELECT (devolucao_estoque->>'modo') || '|' || (devolucao_estoque->'materiais')::text FROM public.orders WHERE id = p));
  PERFORM pg_temp.registra('banco', 'e o pedido anterior continua sem registro (NULL, diferente de {})', 'null',
    coalesce((SELECT estoque_reservado::text FROM public.orders WHERE id = p), 'null'));

  -- 12f. Pedido sem nada físico.
  qa := pg_temp.estoque(a); qb := pg_temp.estoque(b);
  p := pg_temp.novo_pedido();
  PERFORM pg_temp.registra('banco', 'pedido sem nada físico registra reserva vazia', '{}',
    (SELECT estoque_reservado::text FROM public.orders WHERE id = p));
  PERFORM pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p));
  PERFORM pg_temp.registra('banco', 'e cancelar não mexe no estoque', qa || '|' || qb, pg_temp.estoque(a) || '|' || pg_temp.estoque(b));

  -- 13. O registro da baixa não muda depois da criação ----------------------
  p := pg_temp.novo_pedido(ARRAY[a], cli);
  PERFORM pg_temp.registra('admin', 'não altera estoque_reservado (UPDATE pela API)', 'erro 42501',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET estoque_reservado = '{}' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'service role também não altera estoque_reservado', 'erro 42501',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET estoque_reservado = NULL WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'pedido inserido direto não traz registro de baixa', 'erro 42501',
    pg_temp.executa('servidor', NULL, format($$INSERT INTO public.orders (code, customer_name, customer_phone, subtotal, total, deposit, balance, estoque_reservado)
      VALUES ('PED-TESTEX02', 'X', '11999999999', 1, 1, 1, 0, '{"%s": 5}')$$, a)));
  PERFORM pg_temp.libera_confirmacoes(p);  -- atalho de teste (39c-2b)
  PERFORM pg_temp.registra('admin', 'mudar outras colunas e o status continua permitido', '1',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET customer_notes = 'ok', status = 'payment_confirmed' WHERE id = %L$$, p)));
  PERFORM pg_temp.fecha_confirmacoes();
  PERFORM pg_temp.registra('cliente', 'dono lê o registro do próprio pedido', '1',
    pg_temp.executa('cliente', cli, format('SELECT estoque_reservado FROM public.orders WHERE id = %L AND estoque_reservado IS NOT NULL', p)));
  PERFORM pg_temp.registra('visitante', 'não lê o registro', '0',
    pg_temp.executa('visitante', NULL, format('SELECT estoque_reservado FROM public.orders WHERE id = %L', p)));

  -- Formato: objeto {uuid: inteiro >= 1}. (Com a sinalização, como só a criação faz.)
  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  PERFORM pg_temp.registra('banco', 'formato inválido recusado: chave que não é uuid, zero, fração, lista',
    'erro 23514|erro 23514|erro 23514|erro 23514',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET estoque_reservado = '{"x": 1}' WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET estoque_reservado = '{"%s": 0}' WHERE id = %L$$, a, p)) || '|' ||
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET estoque_reservado = '{"%s": 1.5}' WHERE id = %L$$, a, p)) || '|' ||
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET estoque_reservado = '[]' WHERE id = %L$$, p)));
  PERFORM set_config('essencia.registrando_reserva', 'off', true);

  -- Opção apagada depois do pedido (itens alterados pela API): cancelar continua funcionando.
  INSERT INTO public.options (type, name, price, is_tangible, is_active) VALUES ('extra', 'Opção temporária de teste', 0, true, true)
    RETURNING id INTO c;
  INSERT INTO public.inventory (option_id, quantity) VALUES (c, 5);
  qa := pg_temp.estoque(a);
  p := pg_temp.pedido_antigo(ARRAY[a, c]);
  DELETE FROM public.order_item_extras WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id = p) AND extra_option_id = c;
  DELETE FROM public.options WHERE id = c;
  PERFORM pg_temp.registra('admin', 'opção da reserva apagada depois (pedido antigo): cancelar funciona e o resto volta', '1|' || qa,
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)) || '|' || pg_temp.estoque(a));

  -- 11. Permissões e acesso direto ---------------------------------------
  p := pg_temp.novo_pedido(ARRAY[a], cli);
  qa := pg_temp.estoque(a);
  PERFORM pg_temp.registra('cliente', 'dono do pedido não muda o status (RLS: 0 linhas)', '0',
    pg_temp.executa('cliente', cli, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('visitante', 'não muda o status (0 linhas)', '0',
    pg_temp.executa('visitante', NULL, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('cliente', 'não cancela pela função', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.cancel_order_restore_stock(%L)', p)));
  PERFORM pg_temp.registra('banco', 'depois das tentativas, pedido e estoque intactos', 'pending_payment|' || qa,
    pg_temp.status(p) || '|' || pg_temp.estoque(a));
  PERFORM pg_temp.registra('cliente', 'não lê a matriz de transições', '0',
    pg_temp.executa('cliente', cli, 'SELECT * FROM public.order_status_transitions'));
  PERFORM pg_temp.registra('visitante', 'não lê a matriz de transições', '0',
    pg_temp.executa('visitante', NULL, 'SELECT * FROM public.order_status_transitions'));
  PERFORM pg_temp.registra('admin', 'lê a matriz de transições', '9',
    pg_temp.executa('admin', adm, 'SELECT * FROM public.order_status_transitions'));
  PERFORM pg_temp.registra('admin', 'não altera a matriz', 'erro 42501',
    pg_temp.executa('admin', adm, $$INSERT INTO public.order_status_transitions VALUES ('cancelled', 'pending_payment')$$));
  PERFORM pg_temp.registra('servidor', 'service role também obedece à matriz', 'erro 23514',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET status = 'delivered' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'service role faz transição permitida (aguardando → cancelado)', '1',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'service role não confirma pagamento por UPDATE (39c-2b: só pelo livro)', 'erro 23514',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET status = 'payment_confirmed' WHERE id = %L$$, pg_temp.novo_pedido())));
  PERFORM pg_temp.registra('admin', 'função do gatilho não é chamável fora do gatilho', 'erro 42501',
    pg_temp.executa('admin', adm, 'SELECT public.orders_status_guard()'));
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
