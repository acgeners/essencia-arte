-- Testes do item 38 (checkout robusto): identificação da compra pelas linhas da
-- sacola, PIX gravado e coerente, estoque somado e travado em ordem, COE-25,
-- imutabilidade, permissões e o caminho anterior (app publicado antes do 38),
-- fechado pela migration 20261213000000.
-- Roda com `pnpm test:db`, depois da base comum (_harness.sql), numa transação
-- desfeita no fim.
--
-- As corridas entre sessões (mesma compra em duas conexões, criar × cancelar,
-- várias compras pela última unidade) estão em tests/concorrencia/pedidos.mjs.
-- A chamada pelo PostgREST, como o app faz, em tests/compat/postgrest-checkout.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-777777777738', 'checkout-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Checkout"}'),
  ('88888888-8888-4888-8888-888888888838', 'checkout-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Checkout"}'),
  ('99999999-9999-4999-8999-999999999938', 'checkout-outro@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Outro Cliente"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos. Devolve o número de
-- linhas, ou 'erro SQLSTATE' (a subtransação desfaz o que p_sql fez).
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

-- Linha da sacola de teste: sha256 de um texto (o servidor faz o mesmo com o id).
CREATE FUNCTION pg_temp.linha(p text) RETURNS text LANGUAGE sql AS $f$
  SELECT encode(extensions.digest('linha:' || p, 'sha256'), 'hex')
$f$;

-- SQL da chamada do checkout novo: uma compra com as linhas dadas (um item por
-- linha, cada um com os adicionais p_extras), entrada p_entrada, código p_code.
-- p_conteudo distingue "o mesmo conteúdo" de "outro conteúdo". Desde o F4b, as
-- peças vão com o instantâneo (pg_temp.instantaneos) e a versão do catálogo.
CREATE FUNCTION pg_temp.sql_compra(
  p_linhas text[], p_code text, p_conteudo text DEFAULT 'conteudo-1', p_extras uuid[] DEFAULT '{}',
  p_entrada numeric DEFAULT 5, p_pix text DEFAULT NULL, p_txid text DEFAULT NULL, p_cliente uuid DEFAULT NULL)
RETURNS text LANGUAGE sql AS $f$
  SELECT format(
    'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, %L, %s, 0, %s, %s, %s, NULL, NULL, %L::jsonb, %L, %L, %L, %L%s)',
    'Teste checkout', pg_temp.telefone_teste(), p_cliente, p_entrada * 2, p_entrada * 2, p_entrada, p_entrada,
    pg_temp.instantaneos((SELECT jsonb_agg(jsonb_build_object(
       'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1),
       'price', p_entrada * 2 / cardinality(p_linhas),
       'linha_hash', pg_temp.linha(l),
       'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e, 'price', 0)) FROM unnest(p_extras) e), '[]'::jsonb)))
       FROM unnest(p_linhas) l)),
    encode(extensions.digest(p_conteudo, 'sha256'), 'hex'),
    p_code,
    coalesce(p_pix, pg_temp.br_code(coalesce(p_txid, replace(p_code, '-', '')), p_entrada)),
    coalesce(p_txid, replace(p_code, '-', '')),
    pg_temp.com_versao())
$f$;

-- Cria como o servidor (service role) e devolve o id, ou 'erro SQLSTATE'.
CREATE FUNCTION pg_temp.compra(
  p_linhas text[], p_code text, p_conteudo text DEFAULT 'conteudo-1', p_extras uuid[] DEFAULT '{}',
  p_entrada numeric DEFAULT 5, p_pix text DEFAULT NULL, p_txid text DEFAULT NULL, p_cliente uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v text;
  v_sql text := pg_temp.sql_compra(p_linhas, p_code, p_conteudo, p_extras, p_entrada, p_pix, p_txid, p_cliente);
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
  EXECUTE v_sql INTO v;
  RESET ROLE;
  RETURN v;
EXCEPTION WHEN OTHERS THEN
  RESET ROLE;
  RETURN 'erro ' || SQLSTATE;
END
$f$;

-- Mensagem e DETAIL do erro de uma compra (para conferir EA001 e EA002).
CREATE FUNCTION pg_temp.erro_da_compra(
  p_linhas text[], p_code text, p_conteudo text DEFAULT 'conteudo-1', p_extras uuid[] DEFAULT '{}')
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v_msg text; v_det text; v_estado text;
  v_sql text := pg_temp.sql_compra(p_linhas, p_code, p_conteudo, p_extras);
BEGIN
  SET LOCAL ROLE service_role;
  EXECUTE v_sql;
  RESET ROLE;
  RETURN 'sem erro';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT, v_det = PG_EXCEPTION_DETAIL;
  RESET ROLE;
  RETURN v_estado || '|' || v_msg || '|' || coalesce(v_det, '');
END
$f$;

CREATE FUNCTION pg_temp.estoque(p_opcao uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT quantity FROM public.inventory WHERE option_id = p_opcao
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-777777777738';
  cli CONSTANT uuid := '88888888-8888-4888-8888-888888888838';
  outro CONSTANT uuid := '99999999-9999-4999-8999-999999999938';
  ids text;
  a uuid; b uuid;
  qa int; qb int; n bigint;
  p text; p2 text; r text;
  n_pedidos int;
BEGIN
  -- Dois adicionais físicos com linha de estoque, com folga.
  SELECT string_agg(o.id::text, ',' ORDER BY o.name) INTO STRICT ids
    FROM public.options o JOIN public.inventory i ON i.option_id = o.id
   WHERE o.is_tangible AND o.type = 'extra';
  a := split_part(ids, ',', 1)::uuid;
  b := split_part(ids, ',', 2)::uuid;
  UPDATE public.inventory SET quantity = 50 WHERE option_id IN (a, b);

  -- 1. Função e permissões ------------------------------------------------
  PERFORM pg_temp.registra('banco', 'uma única create_order_from_cart (sem sobrecarga ambígua)', '1',
    (SELECT count(*)::text FROM pg_proc WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace));
  PERFORM pg_temp.registra('banco', 'só a service role executa a função nova (EXECUTE)',
    'anon=false|authenticated=false|public=false|service_role=true',
    (SELECT 'anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')
          || '|authenticated=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')
          || '|public=' || coalesce((SELECT bool_or(acl.grantee = 0) FROM aclexplode(p.proacl) acl), false)
          || '|service_role=' || has_function_privilege('service_role', p.oid, 'EXECUTE')
       FROM pg_proc p WHERE p.proname = 'create_order_from_cart' AND p.pronamespace = 'public'::regnamespace));
  -- pix_confere fica executável: o CHECK roda no papel de quem grava, e o admin
  -- muda o status pela API (authenticated). É pura: não lê tabela nem tem privilégio próprio.
  PERFORM pg_temp.registra('banco', 'pix_confere: pura (IMMUTABLE, sem SECURITY DEFINER), executável por quem atualiza pedidos',
    'imutavel=true|definer=false|authenticated=true',
    (SELECT 'imutavel=' || (p.provolatile = 'i') || '|definer=' || p.prosecdef
          || '|authenticated=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')
       FROM pg_proc p WHERE p.proname = 'pix_confere' AND p.pronamespace = 'public'::regnamespace));
  PERFORM pg_temp.registra('visitante', 'não cria pedido pela função', 'erro 42501',
    pg_temp.executa('visitante', NULL, pg_temp.sql_compra(ARRAY['v1'], 'PED-AAAAAAA2')));
  PERFORM pg_temp.registra('cliente', 'cliente logado não cria pedido pela função', 'erro 42501',
    pg_temp.executa('cliente', cli, pg_temp.sql_compra(ARRAY['c1'], 'PED-AAAAAAA3')));
  PERFORM pg_temp.registra('admin', 'nem o admin cria pedido pela função (só o servidor)', 'erro 42501',
    pg_temp.executa('admin', adm, pg_temp.sql_compra(ARRAY['ad1'], 'PED-AAAAAAA4')));
  PERFORM pg_temp.registra('admin', 'funções auxiliares não são chamáveis pela API', 'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('admin', adm, 'SELECT public.compra_existente(NULL, NULL, NULL)') || '|' ||
    pg_temp.executa('admin', adm, 'SELECT public.orders_registro_compra_guard()') || '|' ||
    pg_temp.executa('admin', adm, 'SELECT public.order_items_linha_guard()'));

  -- 2. pix_confere contra vetores do src/lib/pix.ts (implementação independente)
  PERFORM pg_temp.registra('banco', 'pix_confere aceita os BR Codes do gerador do servidor', 'true|true|true',
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654047.755802BR5915Essencia e Arte6008PAULINIA62150511PEDAAAAAAAA63048C8B', 'PEDAAAAAAAA', 7.75)::text || '|' ||
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654045.005802BR5915Essencia e Arte6008PAULINIA62150511PEDTESTE2346304D971', 'PEDTESTE234', 5)::text || '|' ||
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654071234.565802BR5915Essencia e Arte6008PAULINIA62150511PED234567896304E7DE', 'PED23456789', 1234.56)::text);
  PERFORM pg_temp.registra('banco', 'pix_confere recusa CRC errado, outro valor, outro txid, acento e lixo', 'false|false|false|false|false',
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654047.755802BR5915Essencia e Arte6008PAULINIA62150511PEDAAAAAAAA63048C8C', 'PEDAAAAAAAA', 7.75)::text || '|' ||
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654047.755802BR5915Essencia e Arte6008PAULINIA62150511PEDAAAAAAAA63048C8B', 'PEDAAAAAAAA', 7.76)::text || '|' ||
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654047.755802BR5915Essencia e Arte6008PAULINIA62150511PEDAAAAAAAA63048C8B', 'PEDAAAAAAAB', 7.75)::text || '|' ||
    public.pix_confere('00020101021226360014br.gov.bcb.pix0114+551999999999952040000530398654047.755802BR5915Essência e Arte6008PAULINIA62150511PEDAAAAAAAA63048C8B', 'PEDAAAAAAAA', 7.75)::text || '|' ||
    public.pix_confere('qualquer coisa', 'PEDAAAAAAAA', 7.75)::text);

  -- 3. Criação pelo checkout novo ---------------------------------------
  qa := pg_temp.estoque(a);
  p := pg_temp.compra(ARRAY['L1', 'L2'], 'PED-TESTE234', 'conteudo-1', ARRAY[a]);
  PERFORM pg_temp.registra('servidor', 'cria o pedido com o código do servidor, o PIX e o conteúdo',
    'PED-TESTE234|pending_payment|PEDTESTE234|true|' || encode(extensions.digest('conteudo-1', 'sha256'), 'hex'),
    (SELECT code || '|' || status || '|' || pix_txid || '|' || public.pix_confere(pix_copia_e_cola, pix_txid, deposit) || '|' || conteudo_hash
       FROM public.orders WHERE id = p::uuid));
  PERFORM pg_temp.registra('servidor', 'cada item guarda o resumo da sua linha da sacola', 'true',
    ((SELECT array_agg(linha_hash ORDER BY linha_hash) FROM public.order_items WHERE order_id = p::uuid)
      = (SELECT array_agg(h ORDER BY h) FROM unnest(ARRAY[pg_temp.linha('L1'), pg_temp.linha('L2')]) h))::text);
  PERFORM pg_temp.registra('banco', 'soma por opção: 2 itens com o mesmo adicional baixam 2 e a reserva registra 2',
    (qa - 2) || '|2', pg_temp.estoque(a) || '|' || (SELECT estoque_reservado->>a::text FROM public.orders WHERE id = p::uuid));

  -- 4. Idempotência ---------------------------------------------------------
  qa := pg_temp.estoque(a);
  n_pedidos := (SELECT count(*) FROM public.orders);
  -- Ação e leitura em comandos separados: numa expressão só, a subconsulta da
  -- leitura viraria InitPlan e seria avaliada ANTES da ação.
  r := pg_temp.compra(ARRAY['L2', 'L1'], 'PED-TESTE235', 'conteudo-1', ARRAY[a]);
  PERFORM pg_temp.registra('servidor', 'mesma compra (mesmas linhas e conteúdo), outro código gerado: devolve o mesmo pedido, sem baixar de novo',
    p || '|' || qa || '|' || n_pedidos,
    r || '|' || pg_temp.estoque(a) || '|' || (SELECT count(*) FROM public.orders));
  r := pg_temp.erro_da_compra(ARRAY['L1', 'L2'], 'PED-TESTE236', 'conteudo-2', ARRAY[a]);
  PERFORM pg_temp.registra('servidor', 'mesmas linhas com outro conteúdo: EA001 com o id do pedido existente, nada gravado',
    'EA001|As peças desta compra já estão em outro pedido|' || p || '|' || qa || '|' || n_pedidos,
    r || '|' || pg_temp.estoque(a) || '|' || (SELECT count(*) FROM public.orders));
  r := pg_temp.erro_da_compra(ARRAY['L2', 'L3'], 'PED-TESTE237', 'conteudo-1', ARRAY[a]);
  PERFORM pg_temp.registra('servidor', 'uma linha já comprada junto com uma nova: EA001, a linha nova não vira pedido',
    'EA001|' || p || '|' || n_pedidos || '|0',
    split_part(r, '|', 1) || '|' || split_part(r, '|', 3) || '|' || (SELECT count(*) FROM public.orders) || '|' ||
    (SELECT count(*) FROM public.order_items WHERE linha_hash = pg_temp.linha('L3')));
  PERFORM pg_temp.registra('servidor', 'parte das linhas (subconjunto da compra): EA001', 'EA001',
    split_part(pg_temp.erro_da_compra(ARRAY['L1'], 'PED-TESTE238', 'conteudo-1', ARRAY[a]), '|', 1));
  r := pg_temp.compra(ARRAY['L8', 'L9'], 'PED-TESTE239', 'conteudo-1', ARRAY[a]);
  PERFORM pg_temp.registra('servidor', 'mesmas peças compradas de novo com linhas novas: outro pedido (compra intencional)', 'true|' || (n_pedidos + 1),
    (r ~ '^[0-9a-f-]{36}$' AND r <> p)::text || '|' || (SELECT count(*) FROM public.orders));

  -- 5. Validações -------------------------------------------------------------
  n_pedidos := (SELECT count(*) FROM public.orders);
  qa := pg_temp.estoque(a);
  -- COE-25 (recusar, não deduplicar): o mesmo adicional duas vezes no mesmo item é a
  -- MESMA escolha repetida no campo (o id da escolha de biblioteca é o da opção, como o
  -- app grava). Desde o bloco F, quem recusa é a regra do instantâneo (escolhas com ids
  -- distintos no campo): 22023, nada gravado, estoque intacto. O servidor recusa antes
  -- (motor: "repetida"). Escolhas DIFERENTES com o mesmo material são legítimas (abaixo).
  r := pg_temp.erro_da_compra(ARRAY['R1'], 'PED-REPETAA2', 'c', ARRAY[a, a]);
  PERFORM pg_temp.registra('servidor', 'COE-25: o mesmo adicional duas vezes no mesmo item (a mesma escolha repetida no campo): 22023, nada gravado, estoque intacto',
    '22023|Personalização da peça inválida|' || qa || '|' || n_pedidos,
    split_part(r, '|', 1) || '|' || split_part(r, '|', 2) || '|' || pg_temp.estoque(a) || '|' || (SELECT count(*) FROM public.orders));
  -- §4.2 (D5): escolhas DIFERENTES com o mesmo material, em campos diferentes (o
  -- adicional e uma escolha de lista ligada a ele): preço somado, uma unidade cada
  -- na reserva e na baixa, e o cancelamento devolve as duas.
  DECLARE
    item jsonb := jsonb_build_object('product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 13,
      'linha_hash', pg_temp.linha('MM1'),
      'personalizacao', jsonb_build_object('v', 1, 'config_versao', 1, 'catalogo_versao', (SELECT versao FROM public.catalogo_versao),
        'produto', jsonb_build_object('id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'nome', 'Produto do teste', 'preco_base', 10),
        'campos', jsonb_build_array(
          jsonb_build_object('id', gen_random_uuid(), 'rotulo', 'Adicionais', 'tipo', 'escolha', 'preco', 1,
            'escolhas', jsonb_build_array(jsonb_build_object('id', a, 'rotulo', 'Adicional', 'opcao', a, 'preco', 1))),
          jsonb_build_object('id', gen_random_uuid(), 'rotulo', 'Acabamento', 'tipo', 'escolha', 'preco', 2,
            'escolhas', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'rotulo', 'Com o mesmo material', 'opcao', a, 'preco', 2))))));
    v_sql text := format('SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 13, 0, 13, 6.5, 6.5, NULL, NULL, %L::jsonb, %L, %L, %L, %L%s)',
      'Teste checkout', pg_temp.telefone_teste(), jsonb_build_array(item), encode(extensions.digest('mm', 'sha256'), 'hex'),
      'PED-MESMHMA2', pg_temp.br_code('PEDMESMHMA2', 6.5), 'PEDMESMHMA2', pg_temp.com_versao());
    errado text;
    dica text;
    pm uuid;
  BEGIN
    BEGIN
      -- O preço do item sem uma das escolhas (12): não bate com a soma do instantâneo.
      EXECUTE replace(v_sql, '"price": 13', '"price": 12') INTO pm;
      errado := 'gravou';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS dica = PG_EXCEPTION_HINT;
      errado := 'erro ' || SQLSTATE || ' ' || dica;
    END;
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SET LOCAL ROLE service_role;
    EXECUTE v_sql INTO pm;
    RESET ROLE;
    PERFORM pg_temp.registra('servidor', '§4.2: escolhas diferentes com o mesmo material (adicional e escolha de lista): preço com as duas (item sem uma delas recusado), 2 unidades na reserva e na baixa',
      'erro 22023 personalizacao_invalida|2|' || (qa - 2),
      errado || '|' || (SELECT estoque_reservado->>a::text FROM public.orders WHERE id = pm) || '|' || pg_temp.estoque(a));
    UPDATE public.orders SET status = 'cancelled' WHERE id = pm;
    PERFORM pg_temp.registra('admin', '§4.2: cancelar devolve as 2 unidades do mesmo material', qa::text, pg_temp.estoque(a)::text);
  END;
  n_pedidos := (SELECT count(*) FROM public.orders);
  qa := pg_temp.estoque(a);
  PERFORM pg_temp.registra('servidor', 'o mesmo adicional em itens diferentes continua permitido', 'true',
    (pg_temp.compra(ARRAY['R2', 'R3'], 'PED-REPETAA3', 'c', ARRAY[a]) !~ '^erro')::text);
  PERFORM pg_temp.registra('servidor', 'linha repetida na mesma compra: recusada', 'erro 22023',
    pg_temp.compra(ARRAY['D1', 'D1'], 'PED-DUPLAAA2', 'c'));
  PERFORM pg_temp.registra('servidor', 'código fora do formato, txid diferente do código: recusados', 'erro 22023|erro 22023',
    pg_temp.compra(ARRAY['F1'], 'PED-abc', 'c') || '|' || pg_temp.compra(ARRAY['F2'], 'PED-FHRMATA2', 'c', '{}', 5, NULL, 'PEDOUTROAAA'));
  r := pg_temp.compra(ARRAY['V1'], 'PED-VALHRAA2', 'c', '{}', 5, pg_temp.br_code('PEDVALHRAA2', 4.99));
  PERFORM pg_temp.registra('servidor', 'PIX com valor diferente da entrada: recusado pelo CHECK, nada gravado', 'erro 23514|' || n_pedidos + 1,
    r || '|' || (SELECT count(*) FROM public.orders));
  PERFORM pg_temp.registra('servidor', 'PIX com CRC errado: recusado', 'erro 23514',
    pg_temp.compra(ARRAY['V2'], 'PED-VALHRAA3', 'c', '{}', 5, left(pg_temp.br_code('PEDVALHRAA3', 5), -1) || 'Z'));
  PERFORM pg_temp.registra('servidor', 'código já usado por outro pedido: EA003 (o servidor gera outro)', 'erro EA003',
    pg_temp.compra(ARRAY['K1'], 'PED-TESTE234', 'c'));
  PERFORM pg_temp.registra('servidor', 'compra nova sem código ou sem PIX: recusada', 'erro 22023|erro 22023',
    pg_temp.executa('servidor', NULL, replace(pg_temp.sql_compra(ARRAY['N1'], 'PED-SEMCHDA2', 'c'), '''PED-SEMCHDA2''', 'NULL')) || '|' ||
    pg_temp.executa('servidor', NULL, regexp_replace(pg_temp.sql_compra(ARRAY['N2'], 'PED-SEMPXXA2', 'c'), '''0002[^'']*''', 'NULL')));

  -- 6. Estoque ----------------------------------------------------------------
  UPDATE public.inventory SET quantity = 1 WHERE option_id = b;
  n_pedidos := (SELECT count(*) FROM public.orders);
  r := pg_temp.erro_da_compra(ARRAY['E1', 'E2'], 'PED-ESTQQAA2', 'c', ARRAY[b]);
  PERFORM pg_temp.registra('servidor', 'falta na soma (2 itens, 1 em estoque): EA002, mensagem com "fora de estoque", nada gravado',
    'EA002|true|1|' || n_pedidos,
    split_part(r, '|', 1) || '|' || (split_part(r, '|', 2) LIKE 'Item fora de estoque: %')::text || '|' || pg_temp.estoque(b) || '|' || (SELECT count(*) FROM public.orders));
  PERFORM pg_temp.registra('servidor', 'o DETAIL da falta diz a opção, o disponível e o pedido', '1|2',
    (split_part(r, '|', 3)::jsonb->0->>'disponivel') || '|' || (split_part(r, '|', 3)::jsonb->0->>'pedido'));
  PERFORM pg_temp.registra('servidor', 'a linha que falhou por estoque pode ser comprada depois (nada ficou preso)', 'true',
    (pg_temp.compra(ARRAY['E1'], 'PED-ESTQQAA3', 'c', ARRAY[b]) !~ '^erro')::text);
  DELETE FROM public.inventory WHERE option_id = b;
  PERFORM pg_temp.registra('servidor', 'opção física sem linha de estoque: EA002', 'EA002',
    split_part(pg_temp.erro_da_compra(ARRAY['E3'], 'PED-ESTQQAA4', 'c', ARRAY[b]), '|', 1));
  INSERT INTO public.inventory (option_id, quantity) VALUES (b, 50);

  -- 7. Imutabilidade e coerência --------------------------------------------
  p := pg_temp.compra(ARRAY['I1'], 'PED-XMUTAAA2', 'c', ARRAY[a], 5, NULL, NULL, cli);
  PERFORM pg_temp.registra('admin', 'não altera o PIX, o txid nem o conteúdo (UPDATE pela API)', 'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET pix_copia_e_cola = 'x' WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET pix_txid = 'PEDXXXXXXXX' WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET conteudo_hash = NULL WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('servidor', 'service role também não altera o PIX nem insere pedido com PIX', 'erro 42501|erro 42501',
    pg_temp.executa('servidor', NULL, format($$UPDATE public.orders SET pix_copia_e_cola = NULL, pix_txid = NULL, conteudo_hash = NULL WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('servidor', NULL, format($$INSERT INTO public.orders (code, customer_name, customer_phone, subtotal, total, deposit, balance, conteudo_hash, pix_copia_e_cola, pix_txid)
      VALUES ('PED-DXRETAA2', 'X', '11999999999', 10, 10, 5, 5, %L, %L, 'PEDDXRETAA2')$$,
      encode(extensions.digest('x', 'sha256'), 'hex'), pg_temp.br_code('PEDDXRETAA2', 5))));
  PERFORM pg_temp.registra('admin', 'mudar a entrada ou o código de um pedido com PIX é recusado (CHECK)', 'erro 23514|erro 23514',
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET deposit = 4 WHERE id = %L$$, p)) || '|' ||
    pg_temp.executa('admin', adm, format($$UPDATE public.orders SET code = 'PED-HUTRAAA2' WHERE id = %L$$, p)));
  PERFORM pg_temp.registra('admin', 'não altera linha_hash nem insere item com linha_hash', 'erro 42501|erro 42501',
    pg_temp.executa('admin', adm, format($$UPDATE public.order_items SET linha_hash = %L WHERE order_id = %L$$, pg_temp.linha('outra'), p)) || '|' ||
    pg_temp.executa('admin', adm, format($$INSERT INTO public.order_items (order_id, product_id, price, linha_hash)
      VALUES (%L, (SELECT id FROM public.products LIMIT 1), 1, %L)$$, p, pg_temp.linha('nova'))));
  qa := pg_temp.estoque(a);
  -- Item 39c-2b: confirmar é pela função do livro, com o recebimento informado.
  r := pg_temp.executa('admin', adm, format($$SELECT public.confirmar_pagamento(%L, 'pending_payment',
         jsonb_build_object('valor', 5, 'data', (now() AT TIME ZONE 'America/Sao_Paulo')::date, 'meio', 'pix'), gen_random_uuid())$$, p));
  r := r || '|' || pg_temp.executa('admin', adm, format($$UPDATE public.orders SET status = 'cancelled' WHERE id = %L AND status = 'payment_confirmed'$$, p));
  PERFORM pg_temp.registra('admin', 'pedido com PIX: confirmar e cancelar continuam funcionando; o cancelamento devolve a reserva',
    '1|1|cancelled|' || (qa + 1),
    r || '|' || (SELECT status FROM public.orders WHERE id = p::uuid) || '|' || pg_temp.estoque(a));
  PERFORM pg_temp.registra('banco', 'e o PIX continua gravado depois do cancelamento', 'true',
    (SELECT pix_copia_e_cola IS NOT NULL AND pix_txid = 'PEDXMUTAAA2' FROM public.orders WHERE id = p::uuid)::text);

  -- 8. Quem lê o PIX ------------------------------------------------------------
  p2 := pg_temp.compra(ARRAY['P1'], 'PED-LEXTURA2', 'c', '{}', 5, NULL, NULL, cli);
  PERFORM pg_temp.registra('visitante', 'não lê o PIX nem o conteúdo (0 linhas)', '0',
    pg_temp.executa('visitante', NULL, format('SELECT pix_copia_e_cola FROM public.orders WHERE id = %L', p2)));
  PERFORM pg_temp.registra('visitante', 'não lê o resumo das linhas (0 linhas)', '0',
    pg_temp.executa('visitante', NULL, format('SELECT linha_hash FROM public.order_items WHERE order_id = %L', p2)));
  PERFORM pg_temp.registra('cliente', 'dono logado lê o PIX do próprio pedido (acesso autenticado aos próprios pedidos)', '1',
    pg_temp.executa('cliente', cli, format('SELECT pix_copia_e_cola FROM public.orders WHERE id = %L AND pix_copia_e_cola IS NOT NULL', p2)));
  PERFORM pg_temp.registra('cliente', 'outro cliente não lê', '0',
    pg_temp.executa('cliente', outro, format('SELECT pix_copia_e_cola FROM public.orders WHERE id = %L', p2)));
  PERFORM pg_temp.registra('admin', 'admin lê o PIX e o txid', '1',
    pg_temp.executa('admin', adm, format('SELECT pix_copia_e_cola, pix_txid FROM public.orders WHERE id = %L AND pix_txid IS NOT NULL', p2)));
  PERFORM pg_temp.registra('visitante', 'acompanhamento público inalterado: código, status, data e produto, sem valor nem PIX',
    'TABLE(code text, status text, created_at timestamp with time zone, product_name text)',
    (SELECT pg_get_function_result('public.track_order(text)'::regprocedure)));

  -- 9. Caminho anterior FECHADO (20261213000000): a chamada do app de antes do
  --    item 38 (13 parâmetros) é recusada, sem gravar nada nem tocar no estoque.
  qa := pg_temp.estoque(a);
  n := (SELECT count(*) FROM public.orders);
  PERFORM pg_temp.registra('servidor', 'caminho anterior (13 parâmetros): recusado com EA004, nada gravado, estoque intacto',
    'erro EA004|0|' || qa,
    pg_temp.executa('servidor', NULL, format($$SELECT public.create_order_from_cart('Teste anterior', '11999999999', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
      jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 10,
        'extras', jsonb_build_array(jsonb_build_object('id', %L, 'price', 0)))))$$, a))
    || '|' || ((SELECT count(*) FROM public.orders) - n) || '|' || pg_temp.estoque(a));
  PERFORM pg_temp.registra('servidor', 'sem o conteúdo, mesmo com linha, código ou PIX: recusado com EA004', 'erro EA004|erro EA004',
    pg_temp.executa('servidor', NULL, format($$SELECT public.create_order_from_cart('X', '11999999999', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
      jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products LIMIT 1), 'price', 10, 'linha_hash', %L)))$$, pg_temp.linha('x'))) || '|' ||
    pg_temp.executa('servidor', NULL, $$SELECT public.create_order_from_cart('X', '11999999999', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
      jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products LIMIT 1), 'price', 10)), p_code => 'PED-AAAAAAA9')$$));
  -- 10. F4b (20261225000000): o formato antigo (sem o instantâneo) é recusado com a
  --     chamada completa (conteúdo, linha, PIX e versão), sozinho ou misturado com
  --     uma peça com instantâneo. Nada gravado, estoque intacto.
  qa := pg_temp.estoque(a);
  n := (SELECT count(*) FROM public.orders);
  DECLARE
    antiga text := regexp_replace(pg_temp.sql_compra(ARRAY['A1'], 'PED-ANTIGAA2', 'antiga', ARRAY[a]),
                                  '''\[.*\]''::jsonb', quote_literal(jsonb_build_array(jsonb_build_object(
                                    'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 5, 'linha_hash', pg_temp.linha('A1'),
                                    'extras', jsonb_build_array(jsonb_build_object('id', a, 'price', 0))))) || '::jsonb');
    mista text := regexp_replace(pg_temp.sql_compra(ARRAY['M1'], 'PED-MISTAAA2', 'mista', ARRAY[a]),
                                 '''\[(.*)\]''::jsonb', '''[\1, ' || replace(jsonb_build_object(
                                    'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 5, 'linha_hash', pg_temp.linha('M2'),
                                    'extras', jsonb_build_array(jsonb_build_object('id', a, 'price', 0)))::text, '''', '''''') || ']''::jsonb');
    ra text;
    rm text;
  BEGIN
    BEGIN
      EXECUTE antiga INTO ra;
      ra := 'gravou';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS ra = PG_EXCEPTION_HINT;
      ra := SQLSTATE || ' ' || ra;
    END;
    BEGIN
      EXECUTE mista INTO rm;
      rm := 'gravou';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS rm = PG_EXCEPTION_HINT;
      rm := SQLSTATE || ' ' || rm;
    END;
    PERFORM pg_temp.registra('servidor', 'F4b: peça no formato antigo (campos fixos e adicionais, sem instantâneo), sozinha ou com outra com instantâneo: recusada (formato_antigo), nada gravado, estoque intacto',
      '22023 formato_antigo|22023 formato_antigo|0|' || qa,
      ra || '|' || rm || '|' || ((SELECT count(*) FROM public.orders) - n) || '|' || pg_temp.estoque(a));
  END;
  PERFORM pg_temp.registra('banco', 'a função continua só da service role (19 parâmetros desde a versão do catálogo, bloco F)',
    '19|{postgres=X/postgres,service_role=X/postgres}',
    (SELECT pronargs || '|' || proacl::text FROM pg_proc WHERE proname = 'create_order_from_cart' AND pronamespace = 'public'::regnamespace));
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
