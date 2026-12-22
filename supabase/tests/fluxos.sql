-- Testes do item 39c-2b: fluxos sobre o livro financeiro.
--   - confirmar pagamento: usa o já registrado (sem duplicar); nunca com o
--     líquido abaixo da entrada; recebimento e status juntos ou nada;
--   - confirmar entrega: com o restante registrado ou com o saldo declarado;
--     nenhum lançamento fictício;
--   - o UPDATE direto (painel antigo, API, servidor) não confirma pagamento nem
--     entrega;
--   - aplicação entre pedidos: consentimento, titulares, disponível, devido,
--     os dois lados juntos, idempotente, anulação dos dois lados; interna (não
--     entra no caixa nem na conciliação);
--   - devolução do PIX original pela aplicação;
--   - confirmações explícitas: só TRUE; relatórios agregados; permissões.
-- As corridas estão em tests/concorrencia/fluxos.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('77777777-7777-4777-8777-7777777392cb', 'fluxos-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Fluxos"}'),
  ('88888888-8888-4888-8888-8888888392cb', 'fluxos-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Fluxos"}');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- Pedido novo pelo checkout (total 10, entrada 5), com nome e telefone escolhidos.
CREATE FUNCTION pg_temp.novo_pedido(p_nome text DEFAULT 'Teste fluxos', p_tel text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v_id uuid;
BEGIN
  EXECUTE format('SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 10, 0, 10, 5, 5, NULL, NULL, %L::jsonb%s%s)',
    p_nome, coalesce(p_tel, pg_temp.telefone_teste()),
    pg_temp.instantaneos(pg_temp.com_linhas(jsonb_build_array(jsonb_build_object(
      'product_id', (SELECT id FROM public.products ORDER BY name LIMIT 1), 'price', 10, 'extras', '[]'::jsonb)))),
    pg_temp.args_compra(5), pg_temp.com_versao()) INTO v_id;
  RETURN v_id;
END
$f$;

-- Atalho de teste para levar um pedido adiante (o caminho real é testado aqui mesmo).
CREATE FUNCTION pg_temp.leva(p_id uuid, p_status text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  caminho CONSTANT text[] := ARRAY['pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered'];
  i int;
BEGIN
  IF p_status = 'cancelled' THEN
    UPDATE public.orders SET status = 'cancelled' WHERE id = p_id;
    RETURN;
  END IF;
  PERFORM pg_temp.libera_confirmacoes(p_id);
  FOR i IN array_position(caminho, (SELECT status FROM public.orders WHERE id = p_id)) + 1
         .. array_position(caminho, p_status) LOOP
    UPDATE public.orders SET status = caminho[i] WHERE id = p_id;
  END LOOP;
  PERFORM pg_temp.fecha_confirmacoes();
END
$f$;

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

CREATE FUNCTION pg_temp.hoje() RETURNS date LANGUAGE sql AS $f$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $f$;
CREATE FUNCTION pg_temp.e2e(n int) RETURNS text LANGUAGE sql AS $f$
  SELECT 'E12345678' || to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYYMMDDHH24MI') || lpad(n::text, 11, 'f')
$f$;
CREATE FUNCTION pg_temp.recj(p_valor numeric, p_meio text DEFAULT 'pix', p_id text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_strip_nulls(jsonb_build_object('valor', p_valor, 'data', pg_temp.hoje(), 'meio', p_meio, 'id_transacao', p_id))
$f$;
CREATE FUNCTION pg_temp.consent(p_descricao text DEFAULT 'cliente pediu pelo WhatsApp para usar o valor no pedido novo')
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object('meio', 'whatsapp', 'data', pg_temp.hoje(), 'descricao', p_descricao, 'cliente_concordou', true)
$f$;

-- Resultado resumido: o erro 'SQLSTATE|HINT[|DETAIL]' ou o campo pedido do jsonb.
CREATE FUNCTION pg_temp.r(p jsonb, p_campo text DEFAULT 'status') RETURNS text LANGUAGE sql AS $f$
  SELECT coalesce(p->>'erro', p->>p_campo)
$f$;

CREATE FUNCTION pg_temp.rec(p_adm uuid, p_pedido uuid, p_valor numeric, p_meio text DEFAULT 'pix', p_id text DEFAULT NULL)
RETURNS text LANGUAGE sql AS $f$
  SELECT pg_temp.r(pg_temp.como(p_adm, format('SELECT public.registrar_recebimento(%L, %L, %L, %L, %L, NULL, gen_random_uuid(), false)',
    p_pedido, p_valor, pg_temp.hoje(), p_meio, p_id)), 'id')
$f$;
CREATE FUNCTION pg_temp.confpag(p_adm uuid, p_pedido uuid, p_rec jsonb DEFAULT NULL, p_chave uuid DEFAULT gen_random_uuid(),
                                p_esperado text DEFAULT 'pending_payment', p_confirmo text DEFAULT 'false')
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT pg_temp.como(p_adm, format('SELECT public.confirmar_pagamento(%L, %L, %L::jsonb, %L, %s)', p_pedido, p_esperado, p_rec, p_chave, p_confirmo))
$f$;
CREATE FUNCTION pg_temp.confent(p_adm uuid, p_pedido uuid, p_rec jsonb DEFAULT NULL, p_saldo text DEFAULT 'false',
                                p_chave uuid DEFAULT gen_random_uuid(), p_esperado text DEFAULT 'shipped',
                                p_declaracao text DEFAULT 'cliente recebeu e pagará o restante depois')
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT pg_temp.como(p_adm, format('SELECT public.confirmar_entrega(%L, %L, %L::jsonb, %L, %s, false, %L)', p_pedido, p_esperado, p_rec, p_chave, p_saldo, p_declaracao))
$f$;
CREATE FUNCTION pg_temp.aplica(p_adm uuid, p_origem uuid, p_destino uuid, p_valor numeric, p_consent jsonb DEFAULT NULL,
                               p_chave uuid DEFAULT gen_random_uuid(), p_titulares text DEFAULT 'false')
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT pg_temp.como(p_adm, format('SELECT public.aplicar_valor(%L, %L, %L, %L::jsonb, %L, %s)',
    p_origem, p_destino, p_valor, coalesce(p_consent, pg_temp.consent()), p_chave, p_titulares))
$f$;
CREATE FUNCTION pg_temp.sit(p_adm uuid, p_pedido uuid) RETURNS text LANGUAGE sql AS $f$
  SELECT pg_temp.r(pg_temp.como(p_adm, format(
    'SELECT jsonb_build_object(''s'', situacao || ''|'' || coalesce(valor_pendente::text, ''-'') || ''|'' || liquido) FROM public.situacao_financeira WHERE order_id = %L',
    p_pedido)), 's')
$f$;
CREATE FUNCTION pg_temp.n_mov(p_pedido uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT count(*)::int FROM public.movimentos_do_pedido WHERE order_id = p_pedido
$f$;
CREATE FUNCTION pg_temp.status(p_id uuid) RETURNS text LANGUAGE sql AS $f$ SELECT status FROM public.orders WHERE id = p_id $f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '77777777-7777-4777-8777-7777777392cb';
  cli CONSTANT uuid := '88888888-8888-4888-8888-8888888392cb';
  p uuid; q uuid; o uuid; d uuid; x jsonb; k uuid; m1 text; m2 text; t text;
BEGIN
  -- 1. Confirmar pagamento ---------------------------------------------------------------
  p := pg_temp.novo_pedido();
  x := pg_temp.confpag(adm, p);
  PERFORM pg_temp.registra('admin', 'sem nada registrado: não confirma (faltam 5,00); nada muda',
    '22023|entrada_insuficiente|5.00|pending_payment|0', pg_temp.r(x) || '|' || pg_temp.status(p) || '|' || pg_temp.n_mov(p));
  x := pg_temp.confpag(adm, p, pg_temp.recj(3));
  PERFORM pg_temp.registra('admin', 'com um recebimento que não cobre a entrada (3 de 5): não confirma, e o recebimento também não fica (junto ou nada)',
    '22023|entrada_insuficiente|2.00|pending_payment|0', pg_temp.r(x) || '|' || pg_temp.status(p) || '|' || pg_temp.n_mov(p));
  m1 := pg_temp.rec(adm, p, 3);
  x := pg_temp.confpag(adm, p, pg_temp.recj(2, 'pix', pg_temp.e2e(1)));
  PERFORM pg_temp.registra('admin', 'parcial já registrado (3) + o complemento informado (2): confirma; usa o já registrado, sem duplicar',
    'payment_confirmed|2|restante_a_receber|5.00|5.00', pg_temp.r(x) || '|' || pg_temp.n_mov(p) || '|' || pg_temp.sit(adm, p));
  q := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, q, 5);
  k := gen_random_uuid();
  x := pg_temp.confpag(adm, q, NULL, k);
  PERFORM pg_temp.registra('admin', 'a entrada já registrada: confirma sem lançamento novo', 'payment_confirmed|1',
    pg_temp.r(x) || '|' || pg_temp.n_mov(q));
  x := pg_temp.confpag(adm, q);
  PERFORM pg_temp.registra('admin', 'confirmar de novo a partir de tela desatualizada: EA007 com o status atual', 'EA007||payment_confirmed', pg_temp.r(x));
  p := pg_temp.novo_pedido();
  k := gen_random_uuid();
  x := pg_temp.confpag(adm, p, pg_temp.recj(5), k);
  t := pg_temp.r(x);
  x := pg_temp.confpag(adm, p, pg_temp.recj(5), k);
  PERFORM pg_temp.registra('admin', 'mesmo envio de novo depois de confirmar (resposta perdida): o mesmo resultado, sem duplicar',
    'payment_confirmed|payment_confirmed|true|1', t || '|' || pg_temp.r(x) || '|' || (x->>'repetido') || '|' || pg_temp.n_mov(p));
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 3, 'dinheiro');
  PERFORM pg_temp.registra('admin', 'recebimento igual ao já registrado, com confirmação NULL: continua pedindo confirmação',
    '22023|lancamento_igual', pg_temp.r(pg_temp.confpag(adm, p, pg_temp.recj(3, 'dinheiro'), gen_random_uuid(), 'pending_payment', 'NULL')));
  PERFORM pg_temp.registra('admin', 'recebimento malformado: recusado', '22023|recebimento_malformado',
    pg_temp.r(pg_temp.confpag(adm, p, '{"valor": "5", "data": "ontem"}'::jsonb)));

  -- 1b. Idempotência pela confirmação (e não pelo recebimento) ------------------------
  p := pg_temp.novo_pedido();
  k := gen_random_uuid();
  t := pg_temp.r(pg_temp.como(adm, format('SELECT public.registrar_recebimento(%L, 5, %L, ''pix'', NULL, NULL, %L, false)', p, pg_temp.hoje(), k)), 'id');
  x := pg_temp.confpag(adm, p);  -- outra chave confirma
  t := pg_temp.r(pg_temp.confpag(adm, p, pg_temp.recj(5), k));
  PERFORM pg_temp.registra('admin', 'chave de um recebimento registrado à parte: repetir com ela não afirma uma confirmação que ela não fez (EA007, status atual)',
    'payment_confirmed|EA007||payment_confirmed', pg_temp.r(x) || '|' || t);
  k := gen_random_uuid();
  q := pg_temp.novo_pedido();
  x := pg_temp.confpag(adm, q, pg_temp.recj(5), k);
  PERFORM pg_temp.registra('admin', 'mesma chave com outro recebimento, ou em outro pedido: recusado (chave reutilizada)',
    '22023|chave_reutilizada|22023|chave_reutilizada',
    pg_temp.r(pg_temp.confpag(adm, q, pg_temp.recj(4), k)) || '|' || pg_temp.r(pg_temp.confpag(adm, p, pg_temp.recj(5), k)));
  PERFORM pg_temp.registra('banco', 'cada confirmação registrada (tipo, status anterior, recebimento, líquido)',
    'pagamento|pending_payment|true|5.00', (SELECT tipo || '|' || status_anterior || '|' || (recebimento_id IS NOT NULL) || '|' || liquido
      FROM public.confirmacoes_do_pedido WHERE chave = k));
  PERFORM pg_temp.registra('admin', 'registro de confirmações: ninguém altera, apaga ou insere direto (42501)', '42501|42501|42501',
    split_part(pg_temp.como(adm, format('UPDATE public.confirmacoes_do_pedido SET liquido = 0 WHERE chave = %L RETURNING jsonb_build_object()', k))->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('DELETE FROM public.confirmacoes_do_pedido WHERE chave = %L RETURNING jsonb_build_object()', k), 'service_role')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(adm, format('INSERT INTO public.confirmacoes_do_pedido (order_id, tipo, chave, status_anterior, liquido, registrado_por) VALUES (%L, ''pagamento'', gen_random_uuid(), ''pending_payment'', 0, %L) RETURNING jsonb_build_object()', q, adm))->>'erro', '|', 1));

  -- 2. O caminho legado não confirma ----------------------------------------------------
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 5);
  t := split_part(pg_temp.como(adm, format('UPDATE public.orders SET status = ''payment_confirmed'' WHERE id = %L RETURNING jsonb_build_object()', p))->>'erro', '|', 1)
    || '|' || split_part(pg_temp.como(NULL, format('UPDATE public.orders SET status = ''payment_confirmed'' WHERE id = %L RETURNING jsonb_build_object()', p), 'service_role')->>'erro', '|', 2);
  PERFORM pg_temp.registra('admin', 'UPDATE direto para "pago" (painel antigo, API, servidor): recusado mesmo com a entrada registrada',
    '23514|confirmar_pelo_livro|pending_payment', t || '|' || pg_temp.status(p));
  q := pg_temp.novo_pedido();
  PERFORM set_config('essencia.pagamento_confirmado', q::text, true);  -- sinalização de OUTRO pedido
  t := split_part(pg_temp.como(adm, format('UPDATE public.orders SET status = ''payment_confirmed'' WHERE id = %L RETURNING jsonb_build_object()', p))->>'erro', '|', 1);
  PERFORM set_config('essencia.pagamento_confirmado', '', true);
  PERFORM pg_temp.registra('banco', 'a sinalização de outro pedido não confirma este', '23514', t);

  -- 3. Confirmar entrega ----------------------------------------------------------------
  p := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, p, 5);
  PERFORM pg_temp.leva(p, 'shipped');
  x := pg_temp.confent(adm, p);
  PERFORM pg_temp.registra('admin', 'enviado com 5 de 10: sem o restante nem a declaração, não confirma (faltam 5,00)',
    '22023|restante_pendente|5.00|shipped', pg_temp.r(x) || '|' || pg_temp.status(p));
  PERFORM pg_temp.registra('admin', 'declaração NULL não vale', '22023|restante_pendente|5.00', pg_temp.r(pg_temp.confent(adm, p, NULL, 'NULL')));
  x := pg_temp.confent(adm, p, pg_temp.recj(5, 'dinheiro'));
  PERFORM pg_temp.registra('admin', 'com o restante recebido na entrega (5, dinheiro): entregue e quitado',
    'delivered|quitado|-|10.00|2', pg_temp.r(x) || '|' || pg_temp.sit(adm, p) || '|' || pg_temp.n_mov(p));
  q := pg_temp.novo_pedido();
  m1 := pg_temp.rec(adm, q, 5);
  PERFORM pg_temp.leva(q, 'shipped');
  PERFORM pg_temp.registra('admin', 'saldo declarado sem justificativa (ou curta): recusado', '22023|declaracao_obrigatoria|22023|declaracao_obrigatoria',
    pg_temp.r(pg_temp.confent(adm, q, NULL, 'true', gen_random_uuid(), 'shipped', NULL)) || '|' ||
    pg_temp.r(pg_temp.confent(adm, q, NULL, 'true', gen_random_uuid(), 'shipped', 'depois')));
  x := pg_temp.confent(adm, q, NULL, 'true');
  PERFORM pg_temp.registra('admin', 'restante não pago, declarado e justificado: entregue com saldo a receber (pendência); nenhum lançamento fictício',
    'delivered|5.00|restante_nao_registrado|5.00|5.00|1', pg_temp.r(x) || '|' || (x->>'saldo') || '|' || pg_temp.sit(adm, q) || '|' || pg_temp.n_mov(q));
  PERFORM pg_temp.registra('banco', 'a declaração fica registrada, com quem e quando, no registro da confirmação',
    'entrega|5.00|cliente recebeu e pagará o restante depois|' || adm || '|true',
    (SELECT tipo || '|' || saldo_declarado || '|' || declaracao || '|' || registrado_por || '|' || (registrado_em IS NOT NULL)
       FROM public.confirmacoes_do_pedido WHERE order_id = q));
  p := pg_temp.novo_pedido();
  PERFORM pg_temp.leva(p, 'shipped');
  t := split_part(pg_temp.como(adm, format('UPDATE public.orders SET status = ''delivered'' WHERE id = %L RETURNING jsonb_build_object()', p))->>'erro', '|', 2);
  PERFORM pg_temp.registra('admin', 'UPDATE direto para "entregue": recusado', 'confirmar_entrega_pelo_livro', t);
  PERFORM pg_temp.registra('admin', 'confirmar entrega de pedido que não está enviado: EA007 com o status atual',
    'EA007||delivered', pg_temp.r(pg_temp.confent(adm, q)));

  -- 4. Aplicação entre pedidos ---------------------------------------------------------
  o := pg_temp.novo_pedido('Maria Teste', '11988887777');
  m1 := pg_temp.rec(adm, o, 5, 'pix', pg_temp.e2e(10));
  PERFORM pg_temp.leva(o, 'cancelled');
  d := pg_temp.novo_pedido('Maria Teste', '11988887777');
  PERFORM pg_temp.registra('admin', 'sem consentimento, sem "cliente concordou", descrição curta ou data futura: recusado',
    '22023|consentimento_obrigatorio|22023|consentimento_obrigatorio|22023|consentimento_obrigatorio|22023|consentimento_obrigatorio',
    pg_temp.r(pg_temp.aplica(adm, o, d, 5, '{}'::jsonb)) || '|' ||
    pg_temp.r(pg_temp.aplica(adm, o, d, 5, pg_temp.consent() - 'cliente_concordou')) || '|' ||
    pg_temp.r(pg_temp.aplica(adm, o, d, 5, pg_temp.consent('ok'))) || '|' ||
    pg_temp.r(pg_temp.aplica(adm, o, d, 5, pg_temp.consent() || jsonb_build_object('data', pg_temp.hoje() + 1))));
  PERFORM pg_temp.registra('admin', 'no próprio pedido; acima do disponível na origem; destino cancelado: recusados',
    '22023|mesmo_pedido|22023|valor_acima_do_disponivel|5.00|22023|destino_cancelado',
    pg_temp.r(pg_temp.aplica(adm, o, o, 1)) || '|' || pg_temp.r(pg_temp.aplica(adm, o, d, 6)) || '|' ||
    pg_temp.r(pg_temp.aplica(adm, d, o, 1)));
  q := pg_temp.novo_pedido('Outra Pessoa');
  PERFORM pg_temp.registra('admin', 'titulares diferentes: exige confirmar que o dono do valor autorizou (NULL não vale); confirmado, passa',
    '22023|titulares_diferentes|Outra Pessoa|22023|titulares_diferentes|Outra Pessoa|ok',
    pg_temp.r(pg_temp.aplica(adm, o, q, 1)) || '|' || pg_temp.r(pg_temp.aplica(adm, o, q, 1, NULL, gen_random_uuid(), 'NULL')) || '|' ||
    CASE WHEN pg_temp.aplica(adm, o, q, 1, NULL, gen_random_uuid(), 'true') ? 'saida' THEN 'ok' ELSE 'falhou' END);
  k := gen_random_uuid();
  x := pg_temp.aplica(adm, o, d, 4, NULL, k);
  t := (x->'saida'->>'id') || '|' || (x->'entrada'->>'id');
  x := pg_temp.aplica(adm, o, d, 4, NULL, k);
  PERFORM pg_temp.registra('admin', 'mesmo titular (nome e telefone) ainda exige o consentimento; aplicado, os dois lados juntos; mesma chave: o mesmo par',
    t || '|true', (x->'saida'->>'id') || '|' || (x->'entrada'->>'id') || '|' || (x->>'repetido'));
  PERFORM pg_temp.registra('admin', 'origem cancelada com 5 e 1 + 4 aplicados: nada a devolver; destino: 4 de 5 da entrada, sem dinheiro externo novo',
    'devolvido|-|0.00|entrada_parcial|1.00|4.00|0.00',
    pg_temp.sit(adm, o) || '|' || pg_temp.sit(adm, d) || '|' ||
    (pg_temp.como(adm, format('SELECT jsonb_build_object(''r'', recebido) FROM public.situacao_financeira WHERE order_id = %L', d))->>'r'));
  PERFORM pg_temp.registra('admin', 'destino com 4 de 5: confirmar sem recebimento não passa (falta 1,00)', '22023|entrada_insuficiente|1.00',
    pg_temp.r(pg_temp.confpag(adm, d)));
  m2 := pg_temp.rec(adm, d, 1, 'pix', pg_temp.e2e(11));
  PERFORM pg_temp.registra('admin', 'com 1 recebido por PIX, a entrada está coberta (4 aplicados + 1): confirma sem lançamento novo',
    'payment_confirmed|2', pg_temp.r(pg_temp.confpag(adm, d)) || '|' || pg_temp.n_mov(d));
  p := pg_temp.novo_pedido('Maria Teste', '11988887777');
  m2 := pg_temp.rec(adm, p, 10, 'transferencia');
  PERFORM pg_temp.leva(p, 'cancelled');
  PERFORM pg_temp.registra('admin', 'valor acima do que falta no destino (5 de 10 já cobertos; 6): recusado',
    '22023|valor_acima_do_devido_destino|5.00', pg_temp.r(pg_temp.aplica(adm, p, d, 6)));
  PERFORM pg_temp.registra('admin', 'origem ativa sem excedente: nada disponível', '22023|valor_acima_do_disponivel|0',
    pg_temp.r(pg_temp.aplica(adm, q, d, 1, NULL, gen_random_uuid(), 'true')));

  -- 5. Devolução do PIX original pela aplicação; anulação dos dois lados ----------------
  PERFORM pg_temp.leva(d, 'cancelled');
  x := pg_temp.como(adm, format('SELECT public.pix_devolviveis(%L)', d));
  PERFORM pg_temp.registra('admin', 'destino cancelado: os PIX devolvíveis incluem o da origem (de onde veio o valor) e o dele',
    '2|true', jsonb_array_length(x)::text || '|' ||
    (SELECT bool_or((e->>'id')::uuid = m1::uuid AND NOT (e->>'proprio')::boolean)::text FROM jsonb_array_elements(x) e));
  t := pg_temp.r(pg_temp.como(adm, format('SELECT public.registrar_saida(%L, ''reembolso'', 4, %L, ''devolucao_pix'', NULL, %L, NULL, gen_random_uuid(), false, false)',
         d, pg_temp.hoje(), m1)), 'id');
  PERFORM pg_temp.registra('admin', 'devolve 4 pelo PIX original da origem, registrado no destino (onde o dinheiro está): a devolver 1,00',
    'a_devolver|1.00|1.00', pg_temp.sit(adm, d));
  PERFORM pg_temp.registra('admin', 'anular a aplicação usada para devolver o PIX da origem: primeiro a devolução', '22023|anular_devolucoes_antes',
    pg_temp.r(pg_temp.como(adm, format('SELECT public.anular_movimento((SELECT id FROM public.movimentos_do_pedido WHERE order_id = %L AND tipo = ''aplicacao_entrada'' AND valor = 4), ''aplicado por engano'', gen_random_uuid(), false)', d))));
  PERFORM pg_temp.registra('admin', 'devolução acima do PIX original (somando o já devolvido em qualquer pedido): recusada',
    '22023|devolucao_acima_do_original', pg_temp.r(pg_temp.como(adm, format('SELECT public.registrar_saida(%L, ''reembolso'', 2, %L, ''devolucao_pix'', NULL, %L, NULL, gen_random_uuid(), false, false)',
         d, pg_temp.hoje(), m1))));
  m2 := pg_temp.r(pg_temp.como(adm, format('SELECT public.anular_movimento(%L, ''devolução lançada no pedido errado'', gen_random_uuid(), false)', t)), 'id');
  x := pg_temp.como(adm, format('SELECT public.anular_movimento((SELECT id FROM public.movimentos_do_pedido WHERE order_id = %L AND tipo = ''aplicacao_entrada'' AND valor = 4), ''aplicado por engano'', gen_random_uuid(), false)', d));
  PERFORM pg_temp.registra('admin', 'anulada a devolução, anular a aplicação pelo destino desfaz os dois lados (duas anulações)',
    '2|a_devolver|4.00|4.00|a_devolver|1.00|1.00',
    (SELECT count(*) FROM public.movimentos_do_pedido a JOIN public.movimentos_do_pedido m ON m.id = a.anula_id
      WHERE a.tipo = 'anulacao' AND m.tipo IN ('aplicacao_saida', 'aplicacao_entrada') AND m.valor = 4)::text
    || '|' || pg_temp.sit(adm, o) || '|' || pg_temp.sit(adm, d));
  PERFORM pg_temp.registra('admin', 'anular de novo pelo outro lado: já anulado', '22023|ja_anulado',
    pg_temp.r(pg_temp.como(adm, format('SELECT public.anular_movimento((SELECT id FROM public.movimentos_do_pedido WHERE order_id = %L AND tipo = ''aplicacao_saida'' AND valor = 4), ''de novo'', gen_random_uuid(), false)', o))));

  -- 6. Interno não é caixa; relatórios agregados --------------------------------------
  x := pg_temp.como(adm, format('SELECT public.resumo_financeiro(%L, %L)', pg_temp.hoje(), pg_temp.hoje()));
  PERFORM pg_temp.registra('admin', 'resumo do dia: o caixa soma só dinheiro externo; as aplicações à parte (só as não anuladas)',
    'true|true|1.00', ((x->'caixa'->>'recebido')::numeric = (SELECT sum(valor) FROM public.movimentos_do_pedido m WHERE m.tipo = 'recebimento' AND m.data_no_banco = pg_temp.hoje() AND public.movimento_efetivo(m.id)))::text
    || '|' || ((x->'caixa'->>'reembolsos')::numeric = (SELECT coalesce(sum(valor), 0) FROM public.movimentos_do_pedido m WHERE m.tipo = 'saida' AND m.motivo = 'reembolso' AND m.data_no_banco = pg_temp.hoje() AND public.movimento_efetivo(m.id)))::text
    || '|' || (x->'interno'->>'aplicado'));
  x := pg_temp.como(adm, format('SELECT public.conciliacao(%L, %L)', pg_temp.hoje(), pg_temp.hoje()));
  PERFORM pg_temp.registra('admin', 'conciliação: só recebimentos e saídas; anulados marcados; nenhuma aplicação',
    '0|true', (SELECT count(*) FROM jsonb_array_elements(x) e WHERE e->>'tipo' LIKE 'aplicacao%')::text || '|' ||
    (SELECT bool_or((e->>'anulado')::boolean) FROM jsonb_array_elements(x) e)::text);
  x := pg_temp.como(adm, 'SELECT public.pendencias_financeiras(ARRAY[''a_devolver''])');
  PERFORM pg_temp.registra('admin', 'pendências: só as situações pedidas', 'true',
    (SELECT bool_and(e->>'situacao' = 'a_devolver') AND count(*) >= 2 FROM jsonb_array_elements(x) e)::text);

  -- 7. Permissões -------------------------------------------------------------------------
  p := pg_temp.novo_pedido();
  PERFORM pg_temp.registra('cliente', 'cliente, visitante e servidor não confirmam, não aplicam e não leem os relatórios',
    '42501|42501|42501|42501|42501|42501|42501|42501',
    split_part(pg_temp.r(pg_temp.confpag(cli, p, pg_temp.recj(5))), '|', 1) || '|' ||
    split_part(pg_temp.r(pg_temp.confent(cli, p)), '|', 1) || '|' ||
    split_part(pg_temp.r(pg_temp.aplica(cli, o, p, 1)), '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('SELECT public.confirmar_pagamento(%L, ''pending_payment'', NULL, gen_random_uuid(), false)', p), 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, format('SELECT public.aplicar_valor(%L, %L, 1, ''{}'', gen_random_uuid(), false)', o, p), 'service_role')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(cli, 'SELECT public.resumo_financeiro(current_date, current_date)')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(NULL, 'SELECT public.conciliacao(current_date, current_date)', 'anon')->>'erro', '|', 1) || '|' ||
    split_part(pg_temp.como(cli, format('SELECT public.pix_devolviveis(%L)', p))->>'erro', '|', 1));
END
$t$;
