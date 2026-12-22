-- Base comum dos testes de banco (supabase/tests/*.sql). O runner
-- (scripts/test-db.mjs) põe este arquivo antes de cada teste, numa transação que
-- termina em ROLLBACK, só no banco local.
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

-- Sessão verificada de teste de uma conta fictícia, SÓ no banco local (SEC-18,
-- 20261228000002): is_admin() exige que o session_id do JWT seja uma sessão aal2
-- que existe, é da própria conta e está ligada a um fator verificado. A sessão de
-- teste tem o id da conta; o fator de teste também, e só é criado se a conta não
-- tiver um fator verificado. Sem a conta, não faz nada. Roda como o dono do banco
-- (antes do SET ROLE), dentro da transação do teste, que termina em ROLLBACK.
CREATE FUNCTION pg_temp.sessao_de_teste(p_usuario uuid) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  SELECT u.id, u.id, 'Fator de teste', 'totp', 'verified', now(), now()
    FROM auth.users u
   WHERE u.id = p_usuario
     AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO auth.sessions (id, user_id, aal, factor_id, created_at, updated_at)
  SELECT u.id, u.id, 'aal2',
         (SELECT f.id FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified' ORDER BY f.created_at, f.id LIMIT 1),
         now(), now()
    FROM auth.users u
   WHERE u.id = p_usuario
  ON CONFLICT (id) DO NOTHING;
$f$;

-- As declarações do JWT de uma conta fictícia, com a sessão de teste verificada.
CREATE FUNCTION pg_temp.declaracoes(p_usuario uuid) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM pg_temp.sessao_de_teste(p_usuario);
  RETURN json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2', 'session_id', p_usuario)::text;
END
$f$;

-- Executa p_sql como o papel certo e registra o resultado: visitante = anon,
-- usuário fictício = authenticated com o JWT dele, 'servidor' = service_role.
-- O JWT do usuário fictício é o de uma sessão verificada (aal2) que existe no
-- banco (pg_temp.declaracoes): desde o SEC-18 (20261228000002), a administração
-- só vale com o segundo fator e com a sessão ainda válida; para o cliente, isso
-- não muda nada. Os outros casos (só a senha, sessão encerrada ou rebaixada,
-- fator removido): supabase/tests/segundo_fator.sql.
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
           ELSE pg_temp.declaracoes(p_usuario) END,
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

-- ===== Compras de teste (item 38) ==========================================
-- Desde o fechamento do caminho anterior (20261213000000), todo pedido criado
-- pela função leva a identificação da compra (linhas e conteúdo) e o PIX.

-- BR Code de teste (mesmo formato do src/lib/pix.ts), com CRC calculado aqui.
CREATE FUNCTION pg_temp.br_code(p_txid text, p_valor numeric) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v_conta constant text := '0014br.gov.bcb.pix' || '0114+5519999999999';
  v_valor text := to_char(p_valor, 'FM999999999990.00');
  v_adic text := '05' || lpad(length(p_txid)::text, 2, '0') || p_txid;
  s text;
  crc int := 65535;
  k int; j int;
BEGIN
  s := '000201' || '010212' || '26' || lpad(length(v_conta)::text, 2, '0') || v_conta
       || '52040000' || '5303986' || '54' || lpad(length(v_valor)::text, 2, '0') || v_valor
       || '5802BR' || '5915Essencia e Arte' || '6008PAULINIA'
       || '62' || lpad(length(v_adic)::text, 2, '0') || v_adic || '6304';
  FOR k IN 1 .. length(s) LOOP
    crc := crc # (ascii(substr(s, k, 1)) << 8);
    FOR j IN 1 .. 8 LOOP
      crc := CASE WHEN (crc & 32768) <> 0 THEN ((crc << 1) # 4129) & 65535 ELSE (crc << 1) & 65535 END;
    END LOOP;
  END LOOP;
  RETURN s || upper(lpad(to_hex(crc), 4, '0'));
END
$f$;

-- Código de pedido aleatório, no alfabeto do servidor.
CREATE FUNCTION pg_temp.codigo_teste() RETURNS text LANGUAGE sql AS $f$
  SELECT 'PED-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 32, 1), '' ORDER BY i)
    FROM (SELECT extensions.gen_random_bytes(8) AS b) r, generate_series(0, 7) AS g(i)
$f$;

-- Os itens com uma linha da sacola nova (aleatória) em cada um.
CREATE FUNCTION pg_temp.com_linhas(p_itens jsonb) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_agg(i || jsonb_build_object('linha_hash', encode(extensions.digest('linha:' || gen_random_uuid()::text, 'sha256'), 'hex')))
    FROM jsonb_array_elements(p_itens) i
$f$;

-- Os 4 argumentos finais de uma compra nova (conteúdo, código, PIX da entrada e
-- txid), já como texto SQL: ", '<conteudo>', '<code>', '<pix>', '<txid>'".
CREATE FUNCTION pg_temp.args_compra(p_entrada numeric) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE c text := pg_temp.codigo_teste();
BEGIN
  RETURN format(', %L, %L, %L, %L', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'),
                c, pg_temp.br_code(replace(c, '-', ''), p_entrada), replace(c, '-', ''));
END
$f$;

-- Telefone aleatório para pedidos de apoio: o limite de 3 pedidos aguardando
-- pagamento por telefone (item 39b) tem testes próprios (limites.sql).
CREATE FUNCTION pg_temp.telefone_teste() RETURNS text LANGUAGE sql AS $f$
  SELECT '119' || lpad(floor(random() * 100000000)::bigint::text, 8, '0')
$f$;

-- Atalho de TESTE (item 39c-2b): o gatilho de status só aceita "pago" e
-- "entregue" vindos de confirmar_pagamento e confirmar_entrega, que sinalizam a
-- transação para o pedido. Os auxiliares que só precisam levar um pedido adiante
-- usam este atalho; o caminho real tem testes próprios (fluxos.sql).
CREATE FUNCTION pg_temp.libera_confirmacoes(p_id uuid) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('essencia.pagamento_confirmado', p_id::text, true);
  PERFORM set_config('essencia.entrega_confirmada', p_id::text, true);
END
$f$;
CREATE FUNCTION pg_temp.fecha_confirmacoes() RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('essencia.pagamento_confirmado', '', true);
  PERFORM set_config('essencia.entrega_confirmada', '', true);
END
$f$;

-- Bloco F, F4b (20261225000000): a função de pedido só aceita peças com o
-- instantâneo. Os testes que montam a peça como antes (campos fixos, "extras",
-- nome) passam por aqui: cada item vira o instantâneo equivalente, com as mesmas
-- opções como escolhas de campos de biblioteca: o id da escolha é o da opção e o
-- rótulo é o nome dela, como o app grava (motor.ts). Assim a mesma opção repetida
-- no mesmo campo continua sendo a MESMA escolha repetida, que o banco recusa
-- (COE-25; PROPOSTA-PERSONALIZACAO.md §4.2); a mesma reserva de estoque (cada
-- opção física escolhida conta uma unidade) e o mesmo preço (o preço base é o do
-- item menos os adicionais).
CREATE FUNCTION pg_temp.instantaneos(p_itens jsonb) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_agg(
    (i - ARRAY['primary_color_id', 'secondary_color_id', 'glitter_id', 'tassel_color_id', 'packaging_id', 'extras', 'personalization_name'])
    || jsonb_build_object('personalizacao', jsonb_build_object(
         'v', 1,
         'config_versao', (SELECT (p.personalizacao->>'versao')::int FROM public.products p WHERE p.id = (i->>'product_id')::uuid),
         'catalogo_versao', (SELECT cv.versao FROM public.catalogo_versao cv),
         'produto', jsonb_build_object(
            'id', i->>'product_id',
            'nome', (SELECT p.name FROM public.products p WHERE p.id = (i->>'product_id')::uuid),
            'preco_base', (i->>'price')::numeric
                          - coalesce((SELECT sum((e->>'price')::numeric) FROM jsonb_array_elements(coalesce(i->'extras', '[]')) e), 0)),
         'campos', coalesce((SELECT jsonb_agg(c.campo ORDER BY c.ordem) FROM (
            SELECT f.ordem, jsonb_build_object('id', gen_random_uuid(), 'rotulo', f.rotulo, 'tipo', 'escolha', 'preco', 0,
                     'escolhas', jsonb_build_array(jsonb_build_object('id', i->>f.chave,
                        'rotulo', coalesce((SELECT o.name FROM public.options o WHERE o.id = (i->>f.chave)::uuid), f.rotulo), 'opcao', i->>f.chave, 'preco', 0))) AS campo
              FROM (VALUES (1, 'primary_color_id', 'Cor principal'), (2, 'secondary_color_id', 'Cor secundária'), (3, 'glitter_id', 'Glitter'),
                           (4, 'tassel_color_id', 'Cor do tassel'), (5, 'packaging_id', 'Embalagem')) AS f(ordem, chave, rotulo)
             WHERE nullif(i->>f.chave, '') IS NOT NULL
            UNION ALL
            SELECT 6, jsonb_build_object('id', gen_random_uuid(), 'rotulo', 'Adicionais', 'tipo', 'escolha',
                     'preco', (SELECT sum((e->>'price')::numeric) FROM jsonb_array_elements(i->'extras') e),
                     'escolhas', (SELECT jsonb_agg(jsonb_build_object('id', e->>'id',
                        'rotulo', coalesce((SELECT o.name FROM public.options o WHERE o.id = (e->>'id')::uuid), 'Adicional'), 'opcao', e->>'id', 'preco', (e->>'price')::numeric))
                                    FROM jsonb_array_elements(i->'extras') e))
             WHERE jsonb_array_length(coalesce(i->'extras', '[]')) > 0
            UNION ALL
            SELECT 7, jsonb_build_object('id', gen_random_uuid(), 'rotulo', 'Nome', 'tipo', 'texto', 'preco', 0, 'texto', btrim(i->>'personalization_name'))
             WHERE nullif(btrim(i->>'personalization_name'), '') IS NOT NULL
         ) c), '[]'::jsonb)))
    ORDER BY t.n)
  FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS t(i, n)
$f$;

-- O argumento final da compra com instantâneo: a versão do catálogo no momento
-- da chamada (lida na execução, não na montagem do texto).
CREATE FUNCTION pg_temp.com_versao() RETURNS text LANGUAGE sql AS $f$
  SELECT ', p_catalogo_versao => (SELECT versao FROM public.catalogo_versao)'
$f$;
