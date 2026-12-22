-- Testes do item 39b: limites contra criação abusiva de pedidos.
--   - telefone normalizado; 3 pedidos aguardando pagamento por telefone (EA005);
--   - por origem: 5 aguardando pagamento em 72 h e 10 novos por hora (EA006);
--   - cancelados e pagos não contam como "aguardando"; o limite por hora conta todos;
--   - repetir uma compra (mesmas linhas e conteúdo) devolve o pedido, sem esbarrar
--     em limite nem consumir limite;
--   - situação da origem registrada; parâmetro inválido recusado; sem origem, só o
--     limite por telefone;
--   - limpeza (72 h; recusas 7 dias), permissões, rotina agendada.
-- As corridas entre sessões estão em tests/concorrencia/limites.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-77777777739b', 'limites-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Limites"}'),
  ('88888888-8888-4888-8888-88888888839b', 'limites-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Limites"}');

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

CREATE FUNCTION pg_temp.hash(p text) RETURNS text LANGUAGE sql AS $f$
  SELECT encode(extensions.digest(p, 'sha256'), 'hex')
$f$;

-- Uma compra como o servidor faz (service role). p_origem NULL = sem a origem,
-- como o app anterior à 39b. Desde o F4b, com o instantâneo e a versão do
-- catálogo (pg_temp.instantaneos). Devolve o id do pedido ou 'erro SQLSTATE'.
CREATE FUNCTION pg_temp.pedido(p_tel text, p_origem jsonb DEFAULT NULL, p_linhas text[] DEFAULT NULL,
                               p_conteudo text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  c text := pg_temp.codigo_teste();
  linhas text[] := coalesce(p_linhas, ARRAY[gen_random_uuid()::text]);
  v_sql text;
  v text;
BEGIN
  v_sql := format(
    'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb, %L, %L, %L, %L%s%s)',
    'Teste limites', p_tel,
    pg_temp.instantaneos((SELECT jsonb_agg(jsonb_build_object('product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1),
                                         'price', 10.0 / cardinality(linhas), 'linha_hash', pg_temp.hash('linha:' || l)))
       FROM unnest(linhas) l)),
    pg_temp.hash(coalesce(p_conteudo, gen_random_uuid()::text)), c,
    pg_temp.br_code(replace(c, '-', ''), 5), replace(c, '-', ''),
    CASE WHEN p_origem IS NULL THEN '' ELSE format(', %L::jsonb', p_origem) END,
    pg_temp.com_versao());
  BEGIN
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SET LOCAL ROLE service_role;
    EXECUTE v_sql INTO v;
    RESET ROLE;
    RETURN v;
  EXCEPTION WHEN OTHERS THEN
    RESET ROLE;
    RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;

CREATE FUNCTION pg_temp.ok(p_hash text) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object('situacao', 'ok', 'hash', p_hash)
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-77777777739b';
  cli CONSTANT uuid := '88888888-8888-4888-8888-88888888839b';
  ids text[];
  r text; p text; p2 text;
  h1 text := pg_temp.hash('origem-1'); h2 text := pg_temp.hash('origem-2');
  h3 text := pg_temp.hash('origem-3'); h4 text := pg_temp.hash('origem-4');
  i int;
  msg text;
BEGIN
  -- 1. Telefone normalizado -------------------------------------------------------
  PERFORM pg_temp.registra('banco', 'telefone normalizado: com e sem DDI, máscara e fixo; DDD 55 não é confundido com o DDI',
    '11987654321|11987654321|11987654321|1187654321|1187654321|5587654321|55987654321|',
    public.telefone_normalizado('+55 (11) 98765-4321') || '|' || public.telefone_normalizado('11987654321') || '|' ||
    public.telefone_normalizado('5511987654321') || '|' || public.telefone_normalizado('(11) 8765-4321') || '|' ||
    public.telefone_normalizado('551187654321') || '|' || public.telefone_normalizado('(55) 8765-4321') || '|' ||
    public.telefone_normalizado('55 55 98765-4321') || '|' || public.telefone_normalizado(NULL));

  -- 2. Limite por telefone (3 aguardando pagamento) -------------------------------
  ids := ARRAY[pg_temp.pedido('(21) 99999-0001'), pg_temp.pedido('21999990001'), pg_temp.pedido('+55 21 99999-0001')];
  r := pg_temp.pedido('5521999990001');
  PERFORM pg_temp.registra('servidor', 'telefone: 3 aguardando pagamento passam; o 4º (mesmo número, outra máscara) é recusado (EA005)',
    'false|erro EA005', (SELECT bool_or(x LIKE 'erro%') FROM unnest(ids) x)::text || '|' || r);
  UPDATE public.orders SET status = 'cancelled' WHERE id = ids[1]::uuid;
  r := pg_temp.pedido('21999990001');
  PERFORM pg_temp.registra('servidor', 'telefone: pedido cancelado não conta; um novo passa', 'true', (r NOT LIKE 'erro%')::text);
  PERFORM pg_temp.libera_confirmacoes(ids[2]::uuid);  -- atalho de teste (39c-2b)
  UPDATE public.orders SET status = 'payment_confirmed' WHERE id = ids[2]::uuid;
  PERFORM pg_temp.fecha_confirmacoes();
  r := pg_temp.pedido('21999990001');
  PERFORM pg_temp.registra('servidor', 'telefone: pedido pago não conta; um novo passa; o seguinte é recusado',
    'true|erro EA005', (r NOT LIKE 'erro%')::text || '|' || pg_temp.pedido('21999990001'));

  -- 3. Limite por origem: 5 aguardando pagamento em 72 h ---------------------------
  ids := '{}';
  FOR i IN 1..5 LOOP ids := ids || pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h1)); END LOOP;
  r := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h1));
  PERFORM pg_temp.registra('servidor', 'origem: 5 aguardando pagamento passam (telefones diferentes); o 6º é recusado (EA006)',
    'false|erro EA006', (SELECT bool_or(x LIKE 'erro%') FROM unnest(ids) x)::text || '|' || r);
  UPDATE public.orders SET status = 'cancelled' WHERE id = ids[1]::uuid;
  r := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h1));
  PERFORM pg_temp.registra('servidor', 'origem: cancelado não conta como aguardando; um novo passa', 'true', (r NOT LIKE 'erro%')::text);
  -- Fora da janela de 72 h não conta.
  FOR i IN 1..5 LOOP PERFORM pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h3)); END LOOP;
  UPDATE public.compras_por_origem SET criado_em = now() - interval '73 hours' WHERE origem = h3;
  r := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h3));
  PERFORM pg_temp.registra('servidor', 'origem: aguardando pagamento criados há mais de 72 h não contam', 'true', (r NOT LIKE 'erro%')::text);

  -- 4. Limite por origem: 10 novos por hora, qualquer status --------------------------
  FOR i IN 1..10 LOOP
    p := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h2));
    UPDATE public.orders SET status = 'cancelled' WHERE id = p::uuid;
  END LOOP;
  r := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h2));
  PERFORM pg_temp.registra('servidor', 'origem: 10 pedidos na última hora (todos cancelados) e o 11º é recusado (EA006): o limite por hora não depende do status',
    'erro EA006', r);
  UPDATE public.compras_por_origem SET criado_em = now() - interval '61 minutes' WHERE origem = h2;
  r := pg_temp.pedido(pg_temp.telefone_teste(), pg_temp.ok(h2));
  PERFORM pg_temp.registra('servidor', 'origem: pedidos de mais de 1 h atrás não contam no limite por hora', 'true', (r NOT LIKE 'erro%')::text);

  -- 5. Repetir a compra no limite devolve o pedido e não consome limite ----------------
  ids := ARRAY[pg_temp.pedido('31999990005', pg_temp.ok(h4), ARRAY['rep-1'], 'conteudo-rep'),
               pg_temp.pedido('31999990005'), pg_temp.pedido('31999990005')];
  i := (SELECT count(*) FROM public.compras_por_origem);
  r := pg_temp.pedido('31999990005', pg_temp.ok(h4), ARRAY['rep-1'], 'conteudo-rep');
  PERFORM pg_temp.registra('servidor', 'telefone no limite: repetir a mesma compra devolve o mesmo pedido (sem EA005) e não grava origem nova',
    ids[1] || '|' || i, r || '|' || (SELECT count(*) FROM public.compras_por_origem));
  r := pg_temp.pedido('31999990005', pg_temp.ok(h4), ARRAY['rep-1'], 'outro-conteudo');
  PERFORM pg_temp.registra('servidor', 'telefone no limite: as mesmas linhas com outros dados mostram o pedido existente (EA001), não o limite',
    'erro EA001', r);
  r := pg_temp.pedido('31999990005', pg_temp.ok(h4), ARRAY['rep-nova'], 'conteudo-novo');
  PERFORM pg_temp.registra('servidor', 'telefone no limite: compra nova (linhas novas) é recusada (EA005)', 'erro EA005', r);

  -- 6. Situação da origem registrada; sem origem, só o limite por telefone -----------
  p := pg_temp.pedido(pg_temp.telefone_teste());
  p2 := pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "sem_ip"}');
  r := pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "sem_configuracao"}');
  PERFORM pg_temp.registra('banco', 'situação gravada: app anterior (17 parâmetros), sem IP e sem configuração, todos sem origem',
    'app_anterior||sem_ip||sem_configuracao|',
    (SELECT situacao || '|' || coalesce(origem, '') FROM public.compras_por_origem WHERE order_id = p::uuid) || '|' ||
    (SELECT situacao || '|' || coalesce(origem, '') FROM public.compras_por_origem WHERE order_id = p2::uuid) || '|' ||
    (SELECT situacao || '|' || coalesce(origem, '') FROM public.compras_por_origem WHERE order_id = r::uuid));
  ids := '{}';
  FOR i IN 1..12 LOOP ids := ids || pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "sem_ip"}'); END LOOP;
  PERFORM pg_temp.registra('servidor', 'sem origem: 12 pedidos seguidos de telefones diferentes passam (a loja continua vendendo)',
    'false', (SELECT bool_or(x LIKE 'erro%') FROM unnest(ids) x)::text);
  PERFORM pg_temp.registra('servidor', 'origem inválida: "ok" sem hash, situação desconhecida, sem_ip com hash, hash fora do formato (22023)',
    'erro 22023|erro 22023|erro 22023|erro 22023',
    pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "ok"}') || '|' ||
    pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "outra"}') || '|' ||
    pg_temp.pedido(pg_temp.telefone_teste(), jsonb_build_object('situacao', 'sem_ip', 'hash', h1)) || '|' ||
    pg_temp.pedido(pg_temp.telefone_teste(), '{"situacao": "ok", "hash": "abc"}'));

  -- 7. A mensagem da recusa não traz o telefone nem a origem ----------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SET LOCAL ROLE service_role;
    PERFORM public.create_order_from_cart('X', '31999990005', NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL,
      pg_temp.instantaneos(jsonb_build_array(jsonb_build_object('product_id', (SELECT id FROM public.products LIMIT 1), 'price', 10, 'linha_hash', pg_temp.hash('linha:msg')))),
      pg_temp.hash('msg'), 'PED-MSGAAAA2', pg_temp.br_code('PEDMSGAAAA2', 5), 'PEDMSGAAAA2', pg_temp.ok(h4),
      p_catalogo_versao => (SELECT versao FROM public.catalogo_versao));
    RESET ROLE;
    msg := 'passou';
  EXCEPTION WHEN OTHERS THEN
    RESET ROLE;
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
  END;
  PERFORM pg_temp.registra('banco', 'a mensagem da recusa por limite não traz telefone nem origem', 'true',
    (msg LIKE 'Limite%' AND msg NOT LIKE '%99990005%' AND msg NOT LIKE '%' || h4 || '%')::text);

  -- 8. Limpeza: origem com mais de 72 h, recusas com mais de 7 dias ---------------------
  INSERT INTO public.recusas_por_limite (tipo, criado_em) VALUES ('telefone', now() - interval '8 days'), ('origem', now());
  UPDATE public.compras_por_origem SET criado_em = now() - interval '72 hours 1 minute' WHERE order_id = p::uuid;
  UPDATE public.compras_por_origem SET criado_em = now() - interval '71 hours' WHERE order_id = p2::uuid;
  r := public.limpar_dados_de_origem()::text;
  PERFORM pg_temp.registra('banco', 'limpeza: apaga a origem com mais de 72 h e a recusa com mais de 7 dias; mantém as recentes',
    'false|true|1',
    (EXISTS (SELECT 1 FROM public.compras_por_origem WHERE order_id = p::uuid))::text || '|' ||
    (EXISTS (SELECT 1 FROM public.compras_por_origem WHERE order_id = p2::uuid))::text || '|' ||
    (SELECT count(*) FROM public.recusas_por_limite)::text);
  PERFORM pg_temp.registra('banco', 'rotina agendada: de hora em hora, chamando a limpeza', '7 * * * *|SELECT public.limpar_dados_de_origem()|true',
    (SELECT schedule || '|' || command || '|' || active FROM cron.job WHERE jobname = 'essencia-limpeza-origem'));

  -- 9. Permissões ----------------------------------------------------------------------
  PERFORM pg_temp.registra('visitante', 'não lê nem grava as tabelas de origem e de recusas', 'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.compras_por_origem') || '|' ||
    pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.recusas_por_limite') || '|' ||
    pg_temp.executa('visitante', NULL, $$INSERT INTO public.recusas_por_limite (tipo) VALUES ('telefone')$$));
  PERFORM pg_temp.registra('admin', 'nem o admin lê as tabelas pela API (só contagens, pela função)', 'erro 42501|erro 42501',
    pg_temp.executa('admin', adm, 'SELECT count(*) FROM public.compras_por_origem') || '|' ||
    pg_temp.executa('admin', adm, 'SELECT count(*) FROM public.recusas_por_limite'));
  PERFORM pg_temp.registra('servidor', 'nem o servidor lê as tabelas; registra recusa só pela função', 'erro 42501|1|erro 42501',
    pg_temp.executa('servidor', NULL, 'SELECT count(*) FROM public.compras_por_origem') || '|' ||
    pg_temp.executa('servidor', NULL, $$SELECT public.registrar_recusa_limite('origem')$$) || '|' ||
    pg_temp.executa('servidor', NULL, 'SELECT public.limpar_dados_de_origem()'));
  PERFORM pg_temp.registra('cliente', 'visitante e cliente não registram recusa nem leem o estado da proteção',
    'erro 42501|erro 42501|erro 42501',
    pg_temp.executa('visitante', NULL, $$SELECT public.registrar_recusa_limite('origem')$$) || '|' ||
    pg_temp.executa('cliente', cli, 'SELECT public.estado_protecao_compras()') || '|' ||
    pg_temp.executa('visitante', NULL, 'SELECT public.estado_protecao_compras()'));
  PERFORM pg_temp.registra('admin', 'o admin lê o estado da proteção (contagens e limpeza, sem identificadores)', '1',
    pg_temp.executa('admin', adm, $$SELECT public.estado_protecao_compras() ?& ARRAY['pedidos_24h', 'recusas_24h', 'limpeza', 'registro_mais_antigo']$$));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated;
  msg := public.estado_protecao_compras()::text;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM pg_temp.registra('banco', 'o estado da proteção não traz hash de origem nem telefone', 'false',
    (msg ~ '[0-9a-f]{64}' OR msg LIKE '%9999%')::text);
  PERFORM pg_temp.registra('banco', 'o estado da proteção informa se o agendador do pg_cron está ativo e quantas vezes a rotina rodou',
    'true|true', (msg::jsonb->'limpeza'->>'agendador') || '|' || ((msg::jsonb->'limpeza') ? 'execucoes')::text);
  DELETE FROM public.orders WHERE id = p2::uuid;
  PERFORM pg_temp.registra('banco', 'apagar o pedido apaga a origem dele', 'false',
    (EXISTS (SELECT 1 FROM public.compras_por_origem WHERE order_id = p2::uuid))::text);
END
$t$;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
