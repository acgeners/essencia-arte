-- Edição de fotografias com IA (migration 20261229000000): o registro das chamadas
-- e a cota mensal. Roda com `pnpm test:db`, depois da base comum (_harness.sql),
-- numa transação desfeita no fim. Cada verificação roda numa subtransação própria,
-- também desfeita: os cenários montam as próprias linhas.

-- Os cenários contam as linhas do registro: começam com ele vazio. A remoção vale só
-- dentro desta transação, que o runner sempre desfaz no fim (o registro do banco local,
-- com as gerações de uma avaliação no painel, volta inteiro).
DELETE FROM public.ia_chamadas;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('1a000000-0000-4000-8000-0000000001a1', 'ia-admin@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('1a000000-0000-4000-8000-0000000001a2', 'ia-outra@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- A reserva padrão da ferramenta: US$ 0,12, cota de US$ 3 e 40 gerações.
CREATE FUNCTION pg_temp.reservar(
  p_conta uuid DEFAULT '1a000000-0000-4000-8000-0000000001a1', p_chave uuid DEFAULT gen_random_uuid(),
  p_reserva numeric DEFAULT 0.12, p_limite_dolares numeric DEFAULT 3, p_limite_geracoes integer DEFAULT 40
) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT public.ia_reservar('fotos', p_conta, NULL, p_chave, 'simulado', 'estudio', 'offwhite', '2026-12-28', false,
                            p_reserva, p_limite_dolares, p_limite_geracoes)
$f$;

-- O início do mês no fuso da loja, calculado aqui (public.ia_inicio_do_mes não executa
-- para nenhum papel: só as funções a usam por dentro).
CREATE FUNCTION pg_temp.inicio_do_mes() RETURNS timestamptz LANGUAGE sql AS $f$
  SELECT date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
$f$;

-- Uma impressão digital de teste (64 dígitos hexadecimais).
CREATE FUNCTION pg_temp.sha(p_n integer) RETURNS text LANGUAGE sql AS $f$ SELECT lpad(to_hex(p_n), 64, '0') $f$;

-- n linhas já registradas, num estado e numa data (a ferramenta "fotos").
CREATE FUNCTION pg_temp.linhas(
  p_n integer, p_estado text, p_reservado numeric DEFAULT 0.12, p_real numeric DEFAULT NULL,
  p_criada timestamptz DEFAULT now() - interval '1 minute', p_conta uuid DEFAULT '1a000000-0000-4000-8000-0000000001a1'
) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, modo, paleta, presets_versao, estado, custo_reservado, custo_real, resultado_sha256, criada_em)
  SELECT 'fotos', p_conta, gen_random_uuid(), 'simulado', 'estudio', 'offwhite', '2026-12-28', p_estado, p_reservado, p_real,
         CASE WHEN p_estado = 'concluida' THEN pg_temp.sha(1000 + g) END, p_criada
    FROM generate_series(1, p_n) g
$f$;

-- Monta o cenário e devolve o motivo da reserva seguinte ('ok' se ela passou).
CREATE FUNCTION pg_temp.depois(p_cenario text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r jsonb;
BEGIN
  EXECUTE p_cenario;
  r := pg_temp.reservar();
  RETURN CASE WHEN (r->>'ok')::boolean THEN 'ok' ELSE r->>'motivo' END;
END
$f$;

-- 1. Acesso: só o servidor ---------------------------------------------------------------------
SELECT pg_temp.registra('estrutura', 'RLS ligada, sem nenhuma política', 'true|0',
  (SELECT relrowsecurity::text FROM pg_class WHERE oid = 'public.ia_chamadas'::regclass)
  || '|' || (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ia_chamadas'));
SELECT pg_temp.registra('estrutura', 'anon e authenticated sem nenhum privilégio na tabela e na sequência', 'false|false',
  (SELECT bool_or(has_table_privilege(r, 'public.ia_chamadas', p))::text
     FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES']) p)
  || '|' || (SELECT bool_or(has_sequence_privilege(r, 'public.ia_chamadas_id_seq', p))::text
                FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['USAGE', 'SELECT', 'UPDATE']) p));
SELECT pg_temp.registra('estrutura', 'as funções: só a service role executa (nem anon, nem authenticated, nem PUBLIC)', 'service_role:5|outros:0',
  (SELECT 'service_role:' || count(*) FILTER (WHERE has_function_privilege('service_role', f, 'EXECUTE'))
          || '|outros:' || count(*) FILTER (WHERE has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE'))
     FROM unnest(ARRAY[
       'public.ia_reservar(text, uuid, uuid, uuid, text, text, text, text, boolean, numeric, numeric, integer)',
       'public.ia_concluir(bigint, uuid, text, numeric, jsonb, text, text, text)',
       'public.ia_resumo_do_mes(text)',
       'public.ia_impressoes_conhecidas(uuid, text[])',
       'public.ia_registrar_caminho(uuid, text, text)']::regprocedure[]) f));
SELECT pg_temp.registra('estrutura', 'o início do mês: nenhum papel executa direto (só as funções, por dentro)', 'false',
  (SELECT bool_or(has_function_privilege(r, 'public.ia_inicio_do_mes()', 'EXECUTE'))::text
     FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r));

SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'administração verificada (aal2) não lê o registro pela API do banco',
  $$SELECT count(*)::text FROM public.ia_chamadas$$, 'erro 42501');
SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'nem grava uma linha direto (custo zero, por exemplo)',
  $$INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, modo, paleta, presets_versao, custo_reservado)
    VALUES ('fotos', '1a000000-0000-4000-8000-0000000001a1', gen_random_uuid(), 'x', 'estudio', 'offwhite', 'v', 0.0001)$$, 'erro 42501');
SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'nem reserva pela API do banco',
  $$SELECT public.ia_reservar('fotos', '1a000000-0000-4000-8000-0000000001a1', NULL, gen_random_uuid(), 'x', 'estudio', 'offwhite', 'v', false, 0.12, 3, 40)::text$$,
  'erro 42501');
SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'nem conclui informando o custo',
  $$SELECT public.ia_concluir(1, '1a000000-0000-4000-8000-0000000001a1', 'concluida', 0, '{}', NULL, NULL, repeat('a', 64))::text$$, 'erro 42501');
SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'nem lê o resumo da cota pela API do banco',
  $$SELECT public.ia_resumo_do_mes('fotos')::text$$, 'erro 42501');
SELECT pg_temp.verifica('admin', '1a000000-0000-4000-8000-0000000001a1', 'nem liga um caminho a uma geração',
  $$SELECT public.ia_registrar_caminho('1a000000-0000-4000-8000-0000000001a1', repeat('a', 64), 'products/ia-x.webp')::text$$, 'erro 42501');
SELECT pg_temp.verifica('visitante', NULL, 'visitante: nem a reserva',
  $$SELECT public.ia_reservar('fotos', '1a000000-0000-4000-8000-0000000001a1', NULL, gen_random_uuid(), 'x', 'estudio', 'offwhite', 'v', false, 0.12, 3, 40)::text$$,
  'erro 42501');

-- 2. A reserva -------------------------------------------------------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'a primeira reserva passa e grava a linha como reservada',
  $$SELECT pg_temp.reservar(); SELECT count(*) || '|' || min(estado) || '|' || min(custo_reservado) FROM public.ia_chamadas$$, '1|reservada|0.1200');
SELECT pg_temp.verifica('servidor', NULL, 'uma geração por vez na loja: outra reserva com a primeira em andamento é recusada',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.reservar(p_conta => '1a000000-0000-4000-8000-0000000001a2')$c$)$$, 'em_andamento');
SELECT pg_temp.verifica('servidor', NULL, 'a mesma chave de idempotência não sai duas vezes',
  $$SELECT (SELECT pg_temp.reservar(p_chave => '1a000000-0000-4000-8000-00000000c4a1')->>'ok')
           || '|' || (SELECT pg_temp.reservar(p_chave => '1a000000-0000-4000-8000-00000000c4a1')->>'motivo')$$, 'true|repetida');
SELECT pg_temp.verifica('servidor', NULL, 'a reserva parada há mais de 10 minutos vira incerta (expirada) e libera a próxima',
  $$SELECT pg_temp.linhas(1, 'reservada', p_criada => now() - interval '11 minutes'); SELECT pg_temp.reservar();
    SELECT string_agg(estado || ':' || coalesce(erro, '-'), ',' ORDER BY id) FROM public.ia_chamadas$$,
  'incerta:expirada,reservada:-');
SELECT pg_temp.verifica('servidor', NULL, 'a parada há menos de 10 minutos ainda conta como em andamento',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(1, 'reservada', p_criada => now() - interval '9 minutes')$c$)$$, 'em_andamento');
SELECT pg_temp.verifica('servidor', NULL, 'reserva fora da faixa (zero) é recusada pelo banco',
  $$SELECT pg_temp.reservar(p_reserva => 0)::text$$, 'erro 22023');
SELECT pg_temp.verifica('servidor', NULL, 'limite de gerações fora da faixa (zero) é recusado pelo banco',
  $$SELECT pg_temp.reservar(p_limite_geracoes => 0)::text$$, 'erro 22023');
SELECT pg_temp.verifica('servidor', NULL, 'o modo e a paleta seguem as regras: o aprimorar não tem paleta',
  $$SELECT public.ia_reservar('fotos', '1a000000-0000-4000-8000-0000000001a1', NULL, gen_random_uuid(), 'simulado', 'aprimorar', 'rosa', 'v', false, 0.12, 3, 40)::text$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'e o estúdio precisa de paleta',
  $$SELECT public.ia_reservar('fotos', '1a000000-0000-4000-8000-0000000001a1', NULL, gen_random_uuid(), 'simulado', 'estudio', NULL, 'v', false, 0.12, 3, 40)::text$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'as instruções ficam só como "houve" (com_instrucoes), sem texto',
  $$SELECT public.ia_reservar('fotos', '1a000000-0000-4000-8000-0000000001a1', NULL, gen_random_uuid(), 'simulado', 'decorativo', 'lavanda', 'v', true, 0.12, 3, 40);
    SELECT count(*) || '|' || bool_and(com_instrucoes) FROM public.ia_chamadas$$, '1|true');

-- 3. A cota do mês ---------------------------------------------------------------------------
SELECT pg_temp.verifica('servidor', NULL, '40 gerações no mês: a 41ª é recusada (cota em número)',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(40, 'concluida', p_real => 0.06)$c$)$$, 'cota_geracoes');
SELECT pg_temp.verifica('servidor', NULL, 'as sem cobrança não contam: 39 concluídas e 5 sem cobrança deixam passar a 40ª',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(39, 'concluida', p_real => 0.06); SELECT pg_temp.linhas(5, 'sem_cobranca')$c$)$$, 'ok');
SELECT pg_temp.verifica('servidor', NULL, 'as do mês passado não contam (40 gerações no dia anterior ao início do mês)',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(40, 'concluida', p_real => 0.06, p_criada => pg_temp.inicio_do_mes() - interval '1 day')$c$)$$, 'ok');
SELECT pg_temp.verifica('servidor', NULL, 'em dólares: comprometido de US$ 2,90 mais a reserva de 0,12 passa de US$ 3 e é recusada',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(29, 'concluida', p_real => 0.10)$c$)$$, 'cota_dolares');
SELECT pg_temp.verifica('servidor', NULL, 'e US$ 2,88 mais 0,12 (exatamente US$ 3) passa',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(24, 'concluida', p_real => 0.12)$c$)$$, 'ok');
SELECT pg_temp.verifica('servidor', NULL, 'incerta e recusada pesam a reserva: 25 delas (US$ 3,00) esgotam os dólares',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(20, 'incerta'); SELECT pg_temp.linhas(5, 'recusada')$c$)$$, 'cota_dolares');
SELECT pg_temp.verifica('servidor', NULL, 'concluída sem o uso (custo real vazio) também pesa a reserva',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(25, 'concluida')$c$)$$, 'cota_dolares');
SELECT pg_temp.verifica('servidor', NULL, 'o resumo do mês: gerações, comprometido e as pendências',
  $$SELECT pg_temp.linhas(3, 'concluida', p_real => 0.065); SELECT pg_temp.linhas(1, 'incerta'); SELECT pg_temp.linhas(2, 'sem_cobranca');
    SELECT pg_temp.linhas(4, 'concluida', p_real => 0.06, p_criada => pg_temp.inicio_do_mes() - interval '1 hour');
    SELECT (r->>'geracoes') || '|' || (r->>'comprometido') || '|' || (r->>'em_andamento') || '|' || (r->>'revisao_pendente')
      FROM (SELECT public.ia_resumo_do_mes('fotos') r) x$$, '4|0.315000|false|false');

-- 4. A conclusão -----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.concluir(p_conta uuid, p_estado text, p_real numeric, p_sha text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE v_id bigint; v_ok boolean;
BEGIN
  v_id := (pg_temp.reservar()->>'id')::bigint;
  v_ok := public.ia_concluir(v_id, p_conta, p_estado, p_real, '{"output_tokens": 1756}', 'req_1', NULL, p_sha);
  RETURN v_ok::text || '|' || (SELECT estado || '|' || coalesce(custo_real::text, '-') || '|' || coalesce(left(resultado_sha256, 4), '-') FROM public.ia_chamadas WHERE id = v_id);
END
$f$;
SELECT pg_temp.verifica('servidor', NULL, 'outra conta não conclui a reserva',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a2', 'concluida', 0.065, pg_temp.sha(7))$$, 'false|reservada|-|-');
SELECT pg_temp.verifica('servidor', NULL, 'a própria conta conclui: o custo real e a impressão digital ficam gravados',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a1', 'concluida', 0.065, pg_temp.sha(7))$$, 'true|concluida|0.065000|0000');
SELECT pg_temp.verifica('servidor', NULL, 'concluir duas vezes não muda nada (só de reservada para um estado final)',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a1', 'concluida', 0.065, pg_temp.sha(7));
    SELECT public.ia_concluir((SELECT id FROM public.ia_chamadas), '1a000000-0000-4000-8000-0000000001a1', 'incerta', NULL, NULL, NULL, NULL, NULL)::text$$, 'false');
SELECT pg_temp.verifica('servidor', NULL, 'concluída sem a impressão digital é recusada',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a1', 'concluida', 0.065, NULL)$$, 'erro 22023');
SELECT pg_temp.verifica('servidor', NULL, 'estado final desconhecido é recusado',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a1', 'aprovada', 0.065, pg_temp.sha(7))$$, 'erro 22023');
SELECT pg_temp.verifica('servidor', NULL, 'a recusada não grava custo real nem impressão digital (pesa a reserva)',
  $$SELECT pg_temp.concluir('1a000000-0000-4000-8000-0000000001a1', 'recusada', 0.5, pg_temp.sha(7))$$, 'true|recusada|-|-');

-- 5. A trava da revisão ----------------------------------------------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'uma chamada que custou mais que a reserva pausa a ferramenta',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(1, 'concluida', p_reservado => 0.12, p_real => 0.15)$c$)$$, 'revisao');
SELECT pg_temp.verifica('servidor', NULL, 'mesmo de outro mês, até a revisão',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(1, 'concluida', p_reservado => 0.12, p_real => 0.15, p_criada => pg_temp.inicio_do_mes() - interval '20 days')$c$)$$,
  'revisao');
SELECT pg_temp.verifica('servidor', NULL, 'depois da revisão (revisada_em), a ferramenta volta',
  $$SELECT pg_temp.depois($c$SELECT pg_temp.linhas(1, 'concluida', p_reservado => 0.12, p_real => 0.15); UPDATE public.ia_chamadas SET revisada_em = now()$c$)$$,
  'ok');

-- 6. A procedência ao salvar ------------------------------------------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'impressões conhecidas: só as de gerações concluídas da mesma conta',
  $$SELECT pg_temp.linhas(2, 'concluida', p_real => 0.06);
    SELECT pg_temp.linhas(1, 'concluida', p_real => 0.06, p_conta => '1a000000-0000-4000-8000-0000000001a2');
    SELECT array_length(public.ia_impressoes_conhecidas('1a000000-0000-4000-8000-0000000001a1', ARRAY[pg_temp.sha(1001), pg_temp.sha(1002), pg_temp.sha(99)]), 1)::text
           || '|' || coalesce(array_length(public.ia_impressoes_conhecidas('1a000000-0000-4000-8000-0000000001a2', ARRAY[pg_temp.sha(99)]), 1)::text, '0')$$,
  '2|0');
SELECT pg_temp.verifica('servidor', NULL, 'ligar o caminho: outra conta não liga; a própria liga uma vez; o caminho fica registrado',
  $$SELECT pg_temp.linhas(1, 'concluida', p_real => 0.06);
    CREATE TEMP TABLE _caminho (n serial, r text);
    INSERT INTO _caminho (r) SELECT public.ia_registrar_caminho('1a000000-0000-4000-8000-0000000001a2', pg_temp.sha(1001), 'products/ia-a.webp')::text;
    INSERT INTO _caminho (r) SELECT public.ia_registrar_caminho('1a000000-0000-4000-8000-0000000001a1', pg_temp.sha(1001), 'products/ia-a.webp')::text;
    INSERT INTO _caminho (r) SELECT public.ia_registrar_caminho('1a000000-0000-4000-8000-0000000001a1', pg_temp.sha(1001), 'products/ia-b.webp')::text;
    SELECT string_agg(r, '|' ORDER BY n) || '|' || (SELECT caminho FROM public.ia_chamadas) FROM _caminho$$,
  'false|true|false|products/ia-a.webp');
SELECT pg_temp.verifica('servidor', NULL, 'o caminho só pode ser products/ia-...',
  $$SELECT pg_temp.linhas(1, 'concluida', p_real => 0.06);
    SELECT public.ia_registrar_caminho('1a000000-0000-4000-8000-0000000001a1', pg_temp.sha(1001), 'products/outra.webp')::text$$, 'erro 23514');
