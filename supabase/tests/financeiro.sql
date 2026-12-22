-- Testes do item 39c-2a: livro financeiro do pedido.
--   - recebimento, saída e anulação; situação calculada em cada caso;
--   - duplicidade: chave do envio, identificador da transação (reutilizável só
--     depois de anulado), lançamento igual com confirmação;
--   - txid do pedido não é identificador de transação;
--   - fatos que deixam o pedido inconsistente são registrados com confirmação;
--   - devolução do PIX original não passa do valor dele;
--   - só acréscimos (nem o dono do banco altera ou apaga); permissões;
--   - pedido anterior ao livro: nada é presumido.
-- As corridas estão em tests/concorrencia/financeiro.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-7777777392ca', 'livro-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Livro"}'),
  ('88888888-8888-4888-8888-8888888392ca', 'livro-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Livro"}');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- Pedido novo pelo checkout: total 10, entrada 5. Devolve o id.
CREATE FUNCTION pg_temp.novo_pedido() RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v_id uuid;
BEGIN
  EXECUTE format('SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb%s%s)',
    'Teste livro', pg_temp.telefone_teste(),
    pg_temp.instantaneos(pg_temp.com_linhas(jsonb_build_array(jsonb_build_object(
      'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 10, 'extras', '[]'::jsonb)))),
    pg_temp.args_compra(5), pg_temp.com_versao()) INTO v_id;
  RETURN v_id;
END
$f$;

CREATE FUNCTION pg_temp.leva(p_id uuid, p_status text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  caminho CONSTANT text[] := ARRAY['pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered'];
  i int;
BEGIN
  IF p_status = 'cancelled' THEN
    UPDATE public.orders SET status = 'cancelled' WHERE id = p_id;
    RETURN;
  END IF;
  PERFORM pg_temp.libera_confirmacoes(p_id);  -- atalho de teste (39c-2b)
  FOR i IN array_position(caminho, (SELECT status FROM public.orders WHERE id = p_id)) + 1
         .. array_position(caminho, p_status) LOOP
    UPDATE public.orders SET status = caminho[i] WHERE id = p_id;
  END LOOP;
  PERFORM pg_temp.fecha_confirmacoes();
END
$f$;

-- Chamada como usuário autenticado (ou servidor/visitante): o resultado jsonb, ou
-- {"erro": "SQLSTATE|HINT|DETAIL"}.
CREATE FUNCTION pg_temp.como(p_usuario uuid, p_sql text, p_papel text DEFAULT 'authenticated') RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE v jsonb; v_estado text; v_dica text; v_det text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE p_papel WHEN 'service_role' THEN '{"role":"service_role"}' WHEN 'anon' THEN '{"role":"anon"}'
                   ELSE json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    EXECUTE format('SET LOCAL ROLE %I', p_papel);
    EXECUTE p_sql INTO v;
    RESET ROLE;
    RETURN coalesce(v, '{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_dica = PG_EXCEPTION_HINT, v_det = PG_EXCEPTION_DETAIL;
    RESET ROLE;
    RETURN jsonb_build_object('erro', v_estado || '|' || coalesce(v_dica, '') || CASE WHEN v_det <> '' THEN '|' || v_det ELSE '' END);
  END;
END
$f$;

CREATE FUNCTION pg_temp.e2e(n int) RETURNS text LANGUAGE sql AS $f$
  SELECT 'E12345678' || to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYYMMDDHH24MI') || lpad(n::text, 11, 'x')
$f$;

CREATE FUNCTION pg_temp.hoje() RETURNS date LANGUAGE sql AS $f$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date
$f$;

-- Recebimento: o id do lançamento, ou o erro.
CREATE FUNCTION pg_temp.rec(p_adm uuid, p_pedido uuid, p_valor numeric, p_meio text DEFAULT 'pix', p_id text DEFAULT NULL,
                            p_chave uuid DEFAULT gen_random_uuid(), p_confirmo boolean DEFAULT false, p_data date DEFAULT NULL,
                            p_obs text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r jsonb;
BEGIN
  r := pg_temp.como(p_adm, format('SELECT public.registrar_recebimento(%L, %L, %L, %L, %L, %L, %L, %L)',
         p_pedido, p_valor, coalesce(p_data, pg_temp.hoje()), p_meio, p_id, p_obs, p_chave, p_confirmo));
  RETURN coalesce(r->>'erro', r->>'id');
END
$f$;

CREATE FUNCTION pg_temp.sai(p_adm uuid, p_pedido uuid, p_valor numeric, p_meio text DEFAULT 'pix', p_id text DEFAULT NULL,
                            p_devolve uuid DEFAULT NULL, p_confirmo_inc boolean DEFAULT false, p_motivo text DEFAULT 'reembolso',
                            p_chave uuid DEFAULT gen_random_uuid(), p_confirmo_rep boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r jsonb;
BEGIN
  r := pg_temp.como(p_adm, format('SELECT public.registrar_saida(%L, %L, %L, %L, %L, %L, %L, NULL, %L, %L, %L)',
         p_pedido, p_motivo, p_valor, pg_temp.hoje(), p_meio, p_id, p_devolve, p_chave, p_confirmo_rep, p_confirmo_inc));
  RETURN coalesce(r->>'erro', r->>'id');
END
$f$;

CREATE FUNCTION pg_temp.anula(p_adm uuid, p_mov uuid, p_motivo text DEFAULT 'lançamento digitado errado',
                              p_chave uuid DEFAULT gen_random_uuid(), p_confirmo boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r jsonb;
BEGIN
  r := pg_temp.como(p_adm, format('SELECT public.anular_movimento(%L, %L, %L, %L)', p_mov, p_motivo, p_chave, p_confirmo));
  RETURN coalesce(r->>'erro', r->>'id');
END
$f$;

-- Situação como a administração a vê: 'situacao|valor_pendente|liquido'.
CREATE FUNCTION pg_temp.sit(p_adm uuid, p_pedido uuid) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r jsonb;
BEGIN
  r := pg_temp.como(p_adm, format(
    'SELECT jsonb_build_object(''s'', situacao || ''|'' || coalesce(valor_pendente::text, ''-'') || ''|'' || liquido) FROM public.situacao_financeira WHERE order_id = %L',
    p_pedido));
  RETURN coalesce(r->>'erro', r->>'s');
END
$f$;

CREATE FUNCTION pg_temp.n_mov(p_pedido uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT count(*)::int FROM public.movimentos_do_pedido WHERE order_id = p_pedido
$f$;

-- Como o dono do banco (quem roda os testes): 'ok' ou o SQLSTATE.
CREATE FUNCTION pg_temp.dono(p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  BEGIN
    EXECUTE p_sql;
    RAISE EXCEPTION USING ERRCODE = 'P0099';
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN RETURN 'ok';
    WHEN OTHERS THEN RETURN SQLSTATE;
  END;
END
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-7777777392ca';
  cli CONSTANT uuid := '88888888-8888-4888-8888-8888888392ca';
  p uuid; q uuid; r uuid; m1 text; m2 text; m3 text; x text; k uuid := gen_random_uuid();
  v_codigo text; v_txid text;
BEGIN
  -- 1. Recebimento e idempotência ----------------------------------------------------
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 3, 'pix', pg_temp.e2e(1), k);
  PERFORM pg_temp.registra('admin', 'recebimento parcial por PIX (3 de 5): entrada parcial, faltam 2,00', 'entrada_parcial|2.00|3.00', pg_temp.sit(adm, p));
  x := pg_temp.rec(adm, p, 3, 'pix', pg_temp.e2e(1), k);
  PERFORM pg_temp.registra('admin', 'mesma chave e mesmo conteúdo (resposta perdida): devolve o mesmo lançamento, sem duplicar', m1 || '|1', x || '|' || pg_temp.n_mov(p));
  PERFORM pg_temp.registra('admin', 'mesma chave com outro conteúdo: recusado', '22023|chave_reutilizada', pg_temp.rec(adm, p, 4, 'pix', pg_temp.e2e(1), k));

  -- 2. Identificador da transação ------------------------------------------------------
  q := pg_temp.novo_pedido();
  PERFORM pg_temp.registra('admin', 'a mesma transação do banco em outro pedido: recusada, com o pedido onde está',
    '22023|transacao_ja_registrada|' || (SELECT code FROM public.orders WHERE id = p), pg_temp.rec(adm, q, 3, 'pix', pg_temp.e2e(1)));
  SELECT code, pix_txid INTO v_codigo, v_txid FROM public.orders WHERE id = q;
  PERFORM pg_temp.registra('admin', 'o txid ou o código do pedido no lugar do identificador da transação: recusados',
    '22023|txid_nao_e_transacao|22023|txid_nao_e_transacao|22023|txid_nao_e_transacao',
    pg_temp.rec(adm, q, 1, 'pix', v_txid) || '|' || pg_temp.rec(adm, q, 1, 'dinheiro', v_codigo) || '|' || pg_temp.rec(adm, q, 1, 'pix', 'PEDABCDEFGH'));
  PERFORM pg_temp.registra('admin', 'PIX com identificador fora do formato: recusado; dinheiro com identificador livre: aceito',
    '22023|id_transacao_formato|ok', pg_temp.rec(adm, q, 1, 'pix', 'E123') || '|' ||
    CASE WHEN pg_temp.rec(adm, q, 1, 'dinheiro', 'recibo 42') ~ '^[0-9a-f-]{36}$' THEN 'ok' ELSE 'falhou' END);

  -- 3. Validações -----------------------------------------------------------------------
  PERFORM pg_temp.registra('admin', 'valor zero, negativo ou com 3 casas; data futura; meio inválido; "outro" sem descrição: recusados',
    '22023|valor_invalido|22023|valor_invalido|22023|valor_invalido|22023|data_invalida|22023|meio_invalido|22023|meio_outro_sem_descricao',
    pg_temp.rec(adm, q, 0) || '|' || pg_temp.rec(adm, q, -1) || '|' || pg_temp.rec(adm, q, 1.005) || '|' ||
    pg_temp.rec(adm, q, 1, 'pix', NULL, gen_random_uuid(), false, pg_temp.hoje() + 1) || '|' ||
    pg_temp.rec(adm, q, 1, 'cheque') || '|' || pg_temp.rec(adm, q, 1, 'outro'));
  PERFORM pg_temp.registra('admin', 'meio "outro" com descrição: aceito', 'ok',
    CASE WHEN pg_temp.rec(adm, q, 0.5, 'outro', NULL, gen_random_uuid(), false, NULL, 'vale-presente') ~ '^[0-9a-f-]{36}$' THEN 'ok' ELSE 'falhou' END);

  -- 4. Lançamento igual sem identificador -------------------------------------------------
  r := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, r, 2, 'dinheiro');
  x := pg_temp.rec(adm, r, 2, 'dinheiro');
  m2 := pg_temp.rec(adm, r, 2, 'dinheiro', NULL, gen_random_uuid(), true);
  PERFORM pg_temp.registra('admin', 'recebimento igual (valor e data) sem identificador: pede confirmação; confirmado, entra',
    '22023|lancamento_igual|2', x || '|' || pg_temp.n_mov(r));
  PERFORM pg_temp.registra('admin', 'com 4 de 5 recebidos e mais 1: entrada recebida, aguardando confirmar o pedido', 'entrada_recebida|-|5.00',
    (SELECT pg_temp.sit(adm, r) FROM (SELECT pg_temp.rec(adm, r, 1, 'pix', pg_temp.e2e(2))) z));

  -- 5. Situação pelos status --------------------------------------------------------------
  PERFORM pg_temp.leva(r, 'payment_confirmed');
  PERFORM pg_temp.registra('admin', 'pago com 5 de 10: restante a receber 5,00', 'restante_a_receber|5.00|5.00', pg_temp.sit(adm, r));
  x := pg_temp.rec(adm, r, 5, 'dinheiro', NULL, gen_random_uuid(), false, NULL, 'restante na entrega');
  PERFORM pg_temp.registra('admin', 'com o restante: quitado', 'quitado|-|10.00', pg_temp.sit(adm, r));
  x := pg_temp.rec(adm, r, 1.5, 'pix', pg_temp.e2e(3));
  PERFORM pg_temp.registra('admin', 'pagou a mais: excedente 1,50', 'excedente|1.50|11.50', pg_temp.sit(adm, r));
  q := pg_temp.novo_pedido();
  PERFORM pg_temp.leva(q, 'in_production');
  PERFORM pg_temp.registra('admin', 'confirmado sem lançamento: aparece como tal, sem presumir recebimento', 'confirmado_sem_lancamento|-|0.00', pg_temp.sit(adm, q));
  PERFORM pg_temp.leva(q, 'delivered');
  PERFORM pg_temp.registra('admin', 'entregue sem lançamento', 'entregue_sem_lancamento|-|0.00', pg_temp.sit(adm, q));
  x := pg_temp.rec(adm, q, 5, 'pix', pg_temp.e2e(4));
  PERFORM pg_temp.registra('admin', 'entregue com só a entrada lançada: restante não registrado, 5,00', 'restante_nao_registrado|5.00|5.00', pg_temp.sit(adm, q));

  -- 6. Cancelado: a devolver pelo integral; reembolsos -------------------------------------
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 5, 'pix', pg_temp.e2e(5));
  PERFORM pg_temp.leva(p, 'payment_confirmed');
  PERFORM pg_temp.leva(p, 'cancelled');
  PERFORM pg_temp.registra('admin', 'cancelado com 5 recebidos: a devolver 5,00 (integral, sem desconto)', 'a_devolver|5.00|5.00', pg_temp.sit(adm, p));
  PERFORM pg_temp.registra('admin', 'devolução do PIX sem apontar o original; acima do original; apontando com outro meio: recusadas',
    '22023|devolucao_sem_original|22023|devolucao_acima_do_original|22023|devolve_so_com_devolucao_pix',
    pg_temp.sai(adm, p, 1, 'devolucao_pix') || '|' || pg_temp.sai(adm, p, 6, 'devolucao_pix', NULL, m1::uuid) || '|' ||
    pg_temp.sai(adm, p, 1, 'pix', NULL, m1::uuid));
  m2 := pg_temp.sai(adm, p, 2, 'devolucao_pix', 'D12345678202612141200xxxxxxxxxx1', m1::uuid);
  PERFORM pg_temp.registra('admin', 'devolução parcial do PIX original (2): a devolver 3,00', 'a_devolver|3.00|3.00', pg_temp.sit(adm, p));
  m3 := pg_temp.sai(adm, p, 3, 'devolucao_pix', NULL, m1::uuid);
  PERFORM pg_temp.registra('admin', 'devolvido o resto: recebido e devolvido, nada pendente', 'devolvido|-|0.00', pg_temp.sit(adm, p));

  -- 7. Fato que deixa inconsistente: registrado com confirmação ------------------------------
  PERFORM pg_temp.registra('admin', 'reembolso além do recebido: pede confirmação, com o líquido atual', '22023|saida_maior_que_liquido|0.00',
    pg_temp.sai(adm, p, 1, 'pix'));
  x := pg_temp.sai(adm, p, 1, 'pix', NULL, NULL, true);
  PERFORM pg_temp.registra('admin', 'confirmado (o banco devolveu a mais): registrado; pedido inconsistente, 1,00 a recuperar', 'inconsistente|1.00|-1.00',
    pg_temp.sit(adm, p));
  PERFORM pg_temp.registra('admin', 'estorno pelo banco também é saída registrada', 'ok',
    CASE WHEN pg_temp.sai(adm, r, 1.5, 'pix', NULL, NULL, false, 'estorno_banco') ~ '^[0-9a-f-]{36}$' THEN 'ok' ELSE 'falhou' END);

  -- 8. Anulação ----------------------------------------------------------------------------
  q := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, q, 4, 'pix', pg_temp.e2e(6));
  PERFORM pg_temp.registra('admin', 'anular sem motivo: recusado', '22023|motivo_obrigatorio', pg_temp.anula(adm, m1::uuid, 'ops'));
  k := gen_random_uuid();
  m2 := pg_temp.anula(adm, m1::uuid, 'valor digitado errado', k);
  PERFORM pg_temp.registra('admin', 'anulado: o lançamento continua no livro, fora das contas', 'aguardando_entrada|5.00|0.00|2',
    pg_temp.sit(adm, q) || '|' || pg_temp.n_mov(q));
  PERFORM pg_temp.registra('admin', 'mesma anulação de novo (mesma chave): o mesmo registro; outra chave: já anulado; anular a anulação: recusado',
    m2 || '|22023|ja_anulado|22023|anulacao_nao_anulavel',
    pg_temp.anula(adm, m1::uuid, 'valor digitado errado', k) || '|' || pg_temp.anula(adm, m1::uuid) || '|' || pg_temp.anula(adm, m2::uuid));
  r := pg_temp.novo_pedido();
  m3 := pg_temp.rec(adm, r, 4, 'pix', pg_temp.e2e(6));
  PERFORM pg_temp.registra('admin', 'o identificador do lançamento anulado pode ser usado de novo (correção para o pedido certo); outra vez, não',
    'ok|22023|transacao_ja_registrada|' || (SELECT code FROM public.orders WHERE id = r),
    CASE WHEN m3 ~ '^[0-9a-f-]{36}$' THEN 'ok' ELSE m3 END || '|' || pg_temp.rec(adm, q, 4, 'pix', pg_temp.e2e(6)));
  -- recebimento com devolução apontando: anular a devolução antes
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 5, 'pix', pg_temp.e2e(7));
  m2 := pg_temp.sai(adm, p, 5, 'devolucao_pix', NULL, m1::uuid);
  PERFORM pg_temp.registra('admin', 'anular recebimento já devolvido: primeiro a devolução', '22023|anular_devolucoes_antes', pg_temp.anula(adm, m1::uuid));
  m3 := pg_temp.sai(adm, p, 1, 'dinheiro', NULL, NULL, true);  -- saída a mais, confirmada
  x := pg_temp.anula(adm, m2::uuid);
  PERFORM pg_temp.registra('admin', 'anular que deixa saídas maiores que entradas pede confirmação; anular que corrige, não',
    'ok|22023|anulacao_inconsistente|-1.00', CASE WHEN x ~ '^[0-9a-f-]{36}$' THEN 'ok' ELSE x END || '|' || pg_temp.anula(adm, m1::uuid));

  -- 8b. Confirmação explícita: NULL não vale como confirmação (só TRUE) -------------------
  q := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, q, 2, 'dinheiro');
  PERFORM pg_temp.registra('admin', 'confirmação NULL (como chega pela API com null): lançamento igual, saída a mais e anulação inconsistente continuam pedindo confirmação',
    '22023|lancamento_igual|22023|saida_maior_que_liquido',
    (pg_temp.como(adm, format('SELECT public.registrar_recebimento(%L, 2, %L, ''dinheiro'', NULL, NULL, gen_random_uuid(), NULL)', q, pg_temp.hoje()))->>'erro') || '|' ||
    split_part(pg_temp.como(adm, format('SELECT public.registrar_saida(%L, ''reembolso'', 3, %L, ''pix'', NULL, NULL, NULL, gen_random_uuid(), NULL, NULL)', q, pg_temp.hoje()))->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(adm, format('SELECT public.registrar_saida(%L, ''reembolso'', 3, %L, ''pix'', NULL, NULL, NULL, gen_random_uuid(), NULL, NULL)', q, pg_temp.hoje()))->>'erro', '|', 2));
  m2 := pg_temp.sai(adm, q, 2, 'dinheiro');
  PERFORM pg_temp.registra('admin', 'anulação com confirmação NULL que deixaria inconsistente: pede confirmação',
    '22023|anulacao_inconsistente',
    split_part(pg_temp.como(adm, format('SELECT public.anular_movimento(%L, ''digitado errado'', gen_random_uuid(), NULL)', m1))->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(adm, format('SELECT public.anular_movimento(%L, ''digitado errado'', gen_random_uuid(), NULL)', m1))->>'erro', '|', 2));

  -- 9. Só acréscimos -----------------------------------------------------------------------
  PERFORM pg_temp.registra('admin', 'alterar, apagar ou inserir direto: recusado para admin e servidor (sem permissão)',
    '42501|42501|42501|42501|42501',
    split_part(pg_temp.como(adm, format('UPDATE public.movimentos_do_pedido SET valor = 1 WHERE id = %L RETURNING jsonb_build_object()', m1))->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(adm, format('DELETE FROM public.movimentos_do_pedido WHERE id = %L RETURNING jsonb_build_object()', m1))->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('UPDATE public.movimentos_do_pedido SET valor = 1 WHERE id = %L RETURNING jsonb_build_object()', m1), 'service_role')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('DELETE FROM public.movimentos_do_pedido WHERE id = %L RETURNING jsonb_build_object()', m1), 'service_role')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(adm, format(
      'INSERT INTO public.movimentos_do_pedido (order_id, tipo, valor, data_no_banco, meio, chave, registrado_por) VALUES (%L, ''recebimento'', 1, current_date, ''pix'', gen_random_uuid(), %L) RETURNING jsonb_build_object()',
      p, adm))->>'erro', '|', 1));
  -- TRUNCATE: com a 39c-2b, o registro de confirmações referencia o livro, e o
  -- banco recusa antes da guarda (0A000); sem ela, a guarda recusa (42501).
  PERFORM pg_temp.registra('banco', 'nem o dono do banco altera, apaga, trunca ou insere direto (a sinalização não fica ligada depois de um lançamento)',
    '42501|42501|' || CASE WHEN to_regclass('public.confirmacoes_do_pedido') IS NULL THEN '42501' ELSE '0A000' END || '|42501|42501|',
    pg_temp.dono(format('UPDATE public.movimentos_do_pedido SET valor = 1 WHERE id = %L', m1)) || '|' ||
    pg_temp.dono(format('DELETE FROM public.movimentos_do_pedido WHERE id = %L', m1)) || '|' ||
    pg_temp.dono('TRUNCATE public.movimentos_do_pedido') || '|' ||
    pg_temp.dono(format('INSERT INTO public.movimentos_do_pedido (order_id, tipo, valor, data_no_banco, meio, chave, registrado_por) VALUES (%L, ''recebimento'', 1, current_date, ''pix'', gen_random_uuid(), %L)', p, adm)) || '|' ||
    pg_temp.dono('UPDATE public.livro_financeiro SET inicio = now()') || '|' ||
    coalesce(current_setting('essencia.lancando', true), ''));
  PERFORM pg_temp.registra('banco', 'pedido com lançamento não pode ser apagado', '23503',
    pg_temp.dono(format('DELETE FROM public.orders WHERE id = %L', p)));

  -- 10. Permissões --------------------------------------------------------------------------
  PERFORM pg_temp.registra('cliente', 'cliente, visitante e servidor não lançam nem anulam',
    '42501|42501|42501|42501',
    split_part(pg_temp.rec(cli, p, 1), '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('SELECT public.registrar_recebimento(%L, 1, current_date, ''pix'', NULL, NULL, gen_random_uuid(), false)', p), 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('SELECT public.registrar_saida(%L, ''reembolso'', 1, current_date, ''pix'', NULL, NULL, NULL, gen_random_uuid(), false, false)', p), 'service_role')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.anula(cli, m1::uuid), '|', 1));
  PERFORM pg_temp.registra('cliente', 'cliente não lê o livro nem a situação (0 linhas); visitante e servidor não leem (42501)',
    '0|0|42501|42501|42501',
    (pg_temp.como(cli, 'SELECT jsonb_build_object(''n'', count(*)) FROM public.movimentos_do_pedido')->>'n') || '|' ||
    (pg_temp.como(cli, 'SELECT jsonb_build_object(''n'', count(*)) FROM public.situacao_financeira')->>'n') || '|' ||
    split_part(pg_temp.como(NULL, 'SELECT jsonb_build_object(''n'', count(*)) FROM public.movimentos_do_pedido', 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, 'SELECT jsonb_build_object(''n'', count(*)) FROM public.situacao_financeira', 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, 'SELECT jsonb_build_object(''n'', count(*)) FROM public.movimentos_do_pedido', 'service_role')->>'erro', '|', 1));
  q := pg_temp.novo_pedido();
  x := pg_temp.rec(adm, q, 2, 'pix', pg_temp.e2e(8));
  PERFORM pg_temp.registra('servidor', 'entrada_recebida: só o servidor; recebido e quanto falta da entrada', '2.00|3.00|42501|42501',
    (pg_temp.como(NULL, format('SELECT jsonb_build_object(''r'', recebido || ''|'' || falta_entrada) FROM public.entrada_recebida(ARRAY[%L])',
       (SELECT code FROM public.orders WHERE id = q)), 'service_role')->>'r') || '|' ||
    split_part(pg_temp.como(NULL, 'SELECT jsonb_build_object(''r'', count(*)) FROM public.entrada_recebida(ARRAY[''x''])', 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(cli, 'SELECT jsonb_build_object(''r'', count(*)) FROM public.entrada_recebida(ARRAY[''x''])')->>'erro', '|', 1));

  PERFORM pg_temp.registra('servidor', 'entrada_recebida com mais de 50 códigos: nenhuma linha (as telas tratam como "não verificado", nunca como "sem pagamento")',
    '0|1', (pg_temp.como(NULL, format('SELECT jsonb_build_object(''n'', count(*)) FROM public.entrada_recebida(array_fill(%L::text, ARRAY[51]))',
       (SELECT code FROM public.orders WHERE id = q)), 'service_role')->>'n') || '|' ||
    (pg_temp.como(NULL, format('SELECT jsonb_build_object(''n'', count(*)) FROM public.entrada_recebida(array_fill(%L::text, ARRAY[50]))',
       (SELECT code FROM public.orders WHERE id = q)), 'service_role')->>'n'));

  -- 11. Pedido anterior ao livro: nada presumido ----------------------------------------------
  r := pg_temp.novo_pedido();
  PERFORM pg_temp.leva(r, 'cancelled');
  UPDATE public.orders SET created_at = (SELECT inicio FROM public.livro_financeiro) - interval '1 day' WHERE id = r;
  PERFORM pg_temp.registra('admin', 'pedido anterior ao livro, cancelado e sem lançamento: "anterior ao registro", não "nada a devolver"',
    'anterior_ao_registro|-|0.00', pg_temp.sit(adm, r));
  x := pg_temp.rec(adm, r, 5, 'pix', pg_temp.e2e(9));
  PERFORM pg_temp.registra('admin', 'com um lançamento depois: situação calculada, marcada como anterior ao livro', 'a_devolver|5.00|5.00|true',
    pg_temp.sit(adm, r) || '|' || (pg_temp.como(adm, format('SELECT jsonb_build_object(''a'', anterior_ao_livro) FROM public.situacao_financeira WHERE order_id = %L', r))->>'a'));
  q := pg_temp.novo_pedido();
  PERFORM pg_temp.leva(q, 'cancelled');
  PERFORM pg_temp.registra('admin', 'pedido do livro, cancelado sem lançamento: "sem lançamento", sem conclusão sobre o dinheiro', 'sem_lancamento|-|0.00',
    pg_temp.sit(adm, q));
END
$t$;
