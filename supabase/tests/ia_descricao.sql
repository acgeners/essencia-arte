-- Sugestão de descrição por IA (migration 20261230000000): o registro das chamadas
-- aceita a ferramenta 'descricao', sem modo, com a cota, o andamento e a revisão
-- separados dos das fotos. Roda com `pnpm test:db`, depois da base comum
-- (_harness.sql), numa transação desfeita no fim. Cada verificação roda numa
-- subtransação própria, também desfeita: os cenários montam as próprias linhas.

-- Os cenários contam as linhas do registro: começam com ele vazio. A remoção vale só
-- dentro desta transação, que o runner sempre desfaz no fim.
DELETE FROM public.ia_chamadas;

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('1d000000-0000-4000-8000-0000000001d1', 'ia-descricao@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- As reservas de cada ferramenta, com os valores do código: a descrição com US$ 0,003,
-- cota de US$ 0,50 e 100 sugestões; as fotos com US$ 0,12, US$ 3 e 40 gerações.
CREATE FUNCTION pg_temp.reservar_descricao(p_chave uuid DEFAULT gen_random_uuid()) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT public.ia_reservar('descricao', '1d000000-0000-4000-8000-0000000001d1', NULL, p_chave, 'simulado', NULL, NULL, '2026-12-30', false,
                            0.003, 0.5, 100)
$f$;
CREATE FUNCTION pg_temp.reservar_fotos() RETURNS jsonb LANGUAGE sql AS $f$
  SELECT public.ia_reservar('fotos', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'simulado', 'estudio', 'offwhite', '2026-12-28', false,
                            0.12, 3, 40)
$f$;
CREATE FUNCTION pg_temp.motivo(r jsonb) RETURNS text LANGUAGE sql AS $f$
  SELECT CASE WHEN (r->>'ok')::boolean THEN 'ok' ELSE r->>'motivo' END
$f$;
CREATE FUNCTION pg_temp.sha(p_n integer) RETURNS text LANGUAGE sql AS $f$ SELECT lpad(to_hex(p_n), 64, '0') $f$;

-- n linhas já registradas de uma ferramenta, num estado (no mês corrente).
CREATE FUNCTION pg_temp.linhas(
  p_ferramenta text, p_n integer, p_estado text, p_reservado numeric, p_real numeric DEFAULT NULL
) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, modo, paleta, presets_versao, estado, custo_reservado, custo_real, resultado_sha256, criada_em)
  SELECT p_ferramenta, '1d000000-0000-4000-8000-0000000001d1', gen_random_uuid(), 'simulado',
         CASE WHEN p_ferramenta = 'fotos' THEN 'estudio' END, CASE WHEN p_ferramenta = 'fotos' THEN 'offwhite' END,
         '2026-12-30', p_estado, p_reservado, p_real,
         CASE WHEN p_estado = 'concluida' THEN pg_temp.sha(2000 + g) END, now() - interval '1 minute'
    FROM generate_series(1, p_n) g
$f$;

-- 1. A estrutura: a descrição sem modo, as fotos como antes -----------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'a descrição reserva sem modo nem paleta',
  $$CREATE TEMP TABLE _reserva AS SELECT pg_temp.motivo(pg_temp.reservar_descricao()) AS m;
    SELECT (SELECT m FROM _reserva) || '|' || (SELECT coalesce(modo, 'sem modo') || ',' || coalesce(paleta, 'sem paleta') FROM public.ia_chamadas)$$,
  'ok|sem modo,sem paleta');
SELECT pg_temp.verifica('servidor', NULL, 'as fotos continuam exigindo o modo',
  $$SELECT public.ia_reservar('fotos', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'simulado', NULL, NULL, '2026-12-28', false, 0.12, 3, 40)::text$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'a descrição não aceita modo',
  $$SELECT public.ia_reservar('descricao', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'simulado', 'estudio', NULL, '2026-12-30', false, 0.003, 0.5, 100)::text$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'a descrição não aceita paleta',
  $$INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, paleta, presets_versao, custo_reservado)
    VALUES ('descricao', '1d000000-0000-4000-8000-0000000001d1', gen_random_uuid(), 'simulado', 'offwhite', '2026-12-30', 0.003)$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'a descrição não aceita caminho de arquivo',
  $$INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, presets_versao, custo_reservado, caminho)
    VALUES ('descricao', '1d000000-0000-4000-8000-0000000001d1', gen_random_uuid(), 'simulado', '2026-12-30', 0.003, 'products/ia-x.webp')$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'nas fotos, o Aprimorar continua sem paleta e os outros modos com ela',
  $$INSERT INTO public.ia_chamadas (ferramenta, conta, chave, modelo, modo, paleta, presets_versao, custo_reservado)
    VALUES ('fotos', '1d000000-0000-4000-8000-0000000001d1', gen_random_uuid(), 'simulado', 'aprimorar', 'offwhite', '2026-12-28', 0.12)$$,
  'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, 'outra ferramenta continua recusada',
  $$SELECT public.ia_reservar('promocional', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'simulado', NULL, NULL, '2026-12-30', false, 0.003, 0.5, 100)::text$$,
  'erro 23514');

-- 2. A conclusão --------------------------------------------------------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'a descrição conclui com a impressão digital do texto e o custo real',
  $$CREATE TEMP TABLE _conclusao AS SELECT public.ia_concluir((pg_temp.reservar_descricao()->>'id')::bigint, '1d000000-0000-4000-8000-0000000001d1', 'concluida', 0.0006, '{"input_tokens":1500}', 'resp_1', NULL, pg_temp.sha(7))::text AS r;
    SELECT (SELECT r FROM _conclusao) || '|' || (SELECT estado || ',' || custo_real::text FROM public.ia_chamadas)$$,
  'true|concluida,0.000600');

-- 3. Cotas, andamento e revisão separados por ferramenta ---------------------------------------
SELECT pg_temp.verifica('servidor', NULL, 'as 100 sugestões do mês esgotam a descrição, e as fotos continuam',
  $$SELECT pg_temp.linhas('descricao', 100, 'concluida', 0.003, 0.0006);
    SELECT pg_temp.motivo(pg_temp.reservar_descricao()) || '|' || pg_temp.motivo(pg_temp.reservar_fotos())$$,
  'cota_geracoes|ok');
SELECT pg_temp.verifica('servidor', NULL, 'as 40 gerações de fotos esgotam as fotos, e a descrição continua',
  $$SELECT pg_temp.linhas('fotos', 40, 'concluida', 0.12, 0.06);
    SELECT pg_temp.motivo(pg_temp.reservar_fotos()) || '|' || pg_temp.motivo(pg_temp.reservar_descricao())$$,
  'cota_geracoes|ok');
SELECT pg_temp.verifica('servidor', NULL, 'os US$ 0,50 do mês limitam a descrição (comprometido mais a reserva)',
  $$SELECT pg_temp.linhas('descricao', 1, 'incerta', 0.498);
    SELECT pg_temp.motivo(pg_temp.reservar_descricao())$$,
  'cota_dolares');
SELECT pg_temp.verifica('servidor', NULL, 'uma por vez em cada ferramenta: a descrição em andamento não segura as fotos',
  $$SELECT pg_temp.reservar_descricao();
    SELECT pg_temp.motivo(pg_temp.reservar_descricao()) || '|' || pg_temp.motivo(pg_temp.reservar_fotos())$$,
  'em_andamento|ok');
SELECT pg_temp.verifica('servidor', NULL, 'a foto em andamento não segura a descrição',
  $$SELECT pg_temp.reservar_fotos();
    SELECT pg_temp.motivo(pg_temp.reservar_descricao())$$,
  'ok');
SELECT pg_temp.verifica('servidor', NULL, 'a revisão de custo vale por ferramenta',
  $$SELECT pg_temp.linhas('descricao', 1, 'concluida', 0.003, 0.004);
    SELECT pg_temp.motivo(pg_temp.reservar_descricao()) || '|' || pg_temp.motivo(pg_temp.reservar_fotos())$$,
  'revisao|ok');
SELECT pg_temp.verifica('servidor', NULL, 'o resumo do mês conta cada ferramenta à parte',
  $$SELECT pg_temp.linhas('descricao', 3, 'concluida', 0.003, 0.0006);
    SELECT pg_temp.linhas('fotos', 2, 'concluida', 0.12, 0.06);
    SELECT (public.ia_resumo_do_mes('descricao')->>'geracoes') || '|' || (public.ia_resumo_do_mes('fotos')->>'geracoes')$$,
  '3|2');

-- 4. Acesso: as mesmas funções, só para a service role ------------------------------------------
SELECT pg_temp.verifica('visitante', NULL, 'o visitante não reserva sugestões',
  $$SELECT public.ia_reservar('descricao', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'x', NULL, NULL, '2026-12-30', false, 0.003, 0.5, 100)::text$$,
  'erro 42501');
SELECT pg_temp.verifica('admin', '1d000000-0000-4000-8000-0000000001d1', 'a sessão de administração não reserva direto pela API',
  $$SELECT public.ia_reservar('descricao', '1d000000-0000-4000-8000-0000000001d1', NULL, gen_random_uuid(), 'x', NULL, NULL, '2026-12-30', false, 0.003, 0.5, 100)::text$$,
  'erro 42501');
