-- Testes do bloco F, etapa F3 (migration 20261223000000_painel_personalizacao):
-- gravações do painel sem perda. salvar_produto aplica a DIFERENÇA dos vínculos,
-- muda só as chaves enviadas e sobe a versão em toda edição; o modo antigo (o
-- conjunto inteiro) continua para o app anterior ao F3; alterar_vinculos_da_opcao
-- aplica a diferença dos produtos de uma opção. docs/PROPOSTA-PERSONALIZACAO.md §18.7.
-- As corridas entre sessões estão em tests/concorrencia/painel.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('5d5d5d5d-5d5d-45d5-85d5-5d5d5d5d5d5d', 'painel-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Painel"}'),
  ('6e6e6e6e-6e6e-46e6-86e6-6e6e6e6e6e6e', 'painel-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Painel"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos. Devolve o valor lido ou
-- 'erro SQLSTATE'; a dica (HINT) fica em pg_temp.dica().
CREATE FUNCTION pg_temp.executa(p_papel text, p_usuario uuid, p_sql text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  n bigint;
  v text;
  d text;
BEGIN
  PERFORM set_config('teste.dica', '', false);
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    EXECUTE format('SET LOCAL ROLE %I', CASE WHEN p_usuario IS NULL THEN 'anon' ELSE 'authenticated' END);
    IF p_sql ~* '^\s*select\s' THEN
      EXECUTE p_sql INTO v;
    ELSE
      EXECUTE p_sql;
      GET DIAGNOSTICS n = ROW_COUNT;
      v := n::text;
    END IF;
    -- A chave diferida do índice só confere no fim: confere já, dentro do bloco.
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN coalesce(v, 'null');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS d = PG_EXCEPTION_HINT;
    RESET ROLE;
    PERFORM set_config('teste.dica', coalesce(d, ''), false);
    RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;
CREATE FUNCTION pg_temp.dica() RETURNS text LANGUAGE sql AS $f$ SELECT current_setting('teste.dica', true) $f$;
CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '5d5d5d5d-5d5d-45d5-85d5-5d5d5d5d5d5d';
  cli CONSTANT uuid := '6e6e6e6e-6e6e-46e6-86e6-6e6e6e6e6e6e';
  cat uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  p2 uuid := gen_random_uuid();
  novo uuid;
  a uuid; b uuid; c uuid; s uuid; e uuid;
  campo uuid := gen_random_uuid();
  v int;
  vc bigint;
  h int;
  r text;
  biblioteca CONSTANT text := 'ARRAY[''color'', ''glitter'', ''tassel_color'', ''extra'', ''material'']';
  vinculos CONSTANT text := 'SELECT string_agg(o.name, '','' ORDER BY o.name) FROM public.product_options po JOIN public.options o ON o.id = po.option_id WHERE po.product_id = %L';
BEGIN
  INSERT INTO public.categories (id, name, slug) VALUES (cat, 'Painel F3', 'painel-f3-teste');
  INSERT INTO public.products (id, category_id, name, base_price, personalizacao)
    VALUES (p, cat, 'Painel P', 10, public.personalizacao_padrao()), (p2, cat, 'Painel P2', 10, public.personalizacao_padrao());
  INSERT INTO public.options (type, name, price, cor_hex) VALUES ('color', 'F3 A', 0, '#AA0000') RETURNING id INTO a;
  INSERT INTO public.options (type, name, price, cor_hex) VALUES ('color', 'F3 B', 0, '#00BB00') RETURNING id INTO b;
  INSERT INTO public.options (type, name, price, cor_hex) VALUES ('color', 'F3 C', 0, '#0000CC') RETURNING id INTO c;
  INSERT INTO public.options (type, name, price) VALUES ('shipping', 'F3 Envio', 0) RETURNING id INTO s;
  INSERT INTO public.options (type, name, price) VALUES ('packaging', 'F3 Embalagem', 0) RETURNING id INTO e;
  INSERT INTO public.product_options (product_id, option_id) VALUES (p, a), (p, s), (p, e), (p2, a);

  -- 1. Diferença (editor da personalização): só os tipos editados; o resto fica.
  v := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = p);
  h := (SELECT count(*) FROM public.personalizacao_historico WHERE produto = p);
  vc := (SELECT versao FROM public.catalogo_versao);
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, %s, %s)::text',
         p, jsonb_build_object('vinculos_adicionar', jsonb_build_array(b), 'vinculos_remover', jsonb_build_array(a)), biblioteca, v));
  PERFORM pg_temp.registra('admin', 'diferença: marca B, desmarca A; envio e embalagem ficam; nome igual; versão + 1 sem mandar a configuração; histórico + 1; catálogo + 1',
    p::text || '|F3 B,F3 Embalagem,F3 Envio|Painel P|' || (v + 1) || '|' || (h + 1) || '|true',
    r || '|' || pg_temp.executa('admin', adm, format(vinculos, p)) || '|' || (SELECT name FROM public.products WHERE id = p) || '|' ||
      (SELECT personalizacao->>'versao' FROM public.products WHERE id = p) || '|' ||
      (SELECT count(*) FROM public.personalizacao_historico WHERE produto = p) || '|' || ((SELECT versao FROM public.catalogo_versao) > vc)::text);

  -- 2. Dados parciais (formulário do produto): só as chaves enviadas mudam.
  v := v + 1;
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''shipping''], %s)::text',
         p, jsonb_build_object('name', 'Painel P novo', 'vinculos_remover', jsonb_build_array(s)), v));
  PERFORM pg_temp.registra('admin', 'parcial: nome muda; preço, prazo, imagens e cores ficam; envio desmarcado; versão + 1',
    'Painel P novo|10.00|F3 B,F3 Embalagem|' || (v + 1),
    (SELECT name || '|' || base_price FROM public.products WHERE id = p) || '|' || pg_temp.executa('admin', adm, format(vinculos, p)) || '|' ||
      (SELECT personalizacao->>'versao' FROM public.products WHERE id = p));

  -- 3. Versão esperada velha: EA009, nada muda.
  PERFORM pg_temp.registra('admin', 'versão esperada velha: EA009, nada muda', 'erro EA009|Painel P novo|' || (v + 1),
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''shipping''], %s)::text',
      p, jsonb_build_object('name', 'Por cima'), v)) || '|' || (SELECT name FROM public.products WHERE id = p) || '|' ||
      (SELECT personalizacao->>'versao' FROM public.products WHERE id = p));

  -- 4. Modo antigo (o conjunto inteiro dos tipos editados, app anterior ao F3):
  --    recusado desde o F4a (20261224000000), sem mudar nada. A diferença faz o mesmo.
  v := v + 1;
  PERFORM pg_temp.registra('admin', 'F4a: modo antigo (conjunto inteiro) recusado (modo_antigo); vínculos e versão não mudam',
    'erro 22023 modo_antigo|F3 B,F3 Embalagem|' || v,
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color'', ''glitter'', ''tassel_color'', ''extra'', ''shipping''])::text',
      p, jsonb_build_object('name', 'Painel P', 'base_price', 12, 'production_days_min', 3, 'production_days_max', 5,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos', jsonb_build_array(c, s)))) || ' ' || pg_temp.dica() || '|' ||
    pg_temp.executa('admin', adm, format(vinculos, p)) || '|' || (SELECT personalizacao->>'versao' FROM public.products WHERE id = p));
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color'', ''glitter'', ''tassel_color'', ''extra'', ''shipping''])::text',
         p, jsonb_build_object('name', 'Painel P', 'base_price', 12, 'production_days_min', 3, 'production_days_max', 5,
           'category_id', cat, 'images', '[]'::jsonb, 'vinculos_adicionar', jsonb_build_array(c, s), 'vinculos_remover', jsonb_build_array(b))));
  PERFORM pg_temp.registra('admin', 'a mesma mudança pela diferença: B sai, C e envio entram, embalagem fica; versão + 1',
    'F3 C,F3 Embalagem,F3 Envio|12.00|' || (v + 1),
    pg_temp.executa('admin', adm, format(vinculos, p)) || '|' || (SELECT base_price FROM public.products WHERE id = p) || '|' ||
      (SELECT personalizacao->>'versao' FROM public.products WHERE id = p));

  -- 5. Entradas inválidas: nada muda.
  vc := (SELECT versao FROM public.catalogo_versao);
  PERFORM pg_temp.registra('admin', 'o conjunto inteiro junto com a diferença, o mesmo id em marcar e desmarcar, id que não é uuid, opção inexistente a marcar: recusados',
    'erro 22023|erro 22023 vinculo_invalido|erro 22023 vinculo_invalido|erro 22023 vinculo_invalido',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''])::text', p,
      jsonb_build_object('vinculos', jsonb_build_array(c), 'vinculos_adicionar', jsonb_build_array(b)))) || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''])::text', p,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array(b), 'vinculos_remover', jsonb_build_array(b)))) || ' ' || pg_temp.dica() || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''])::text', p,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array('abc')))) || ' ' || pg_temp.dica() || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''])::text', p,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array(gen_random_uuid())))) || ' ' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'desmarcar opção que não existe mais: ignorada; tipo não editado (embalagem): ignorado',
    p::text || '|F3 C,F3 Embalagem,F3 Envio',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, %s)::text', p,
      jsonb_build_object('vinculos_remover', jsonb_build_array(gen_random_uuid(), e)), biblioteca)) || '|' ||
    pg_temp.executa('admin', adm, format(vinculos, p)));

  -- 6. Opção citada numa condição: desmarcar é recusado nas duas telas (chave diferida do índice).
  v := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = p);
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, %s, %s)::text', p,
         jsonb_build_object('personalizacao', jsonb_build_object('formato', 1, 'versao', v + 1, 'campos', jsonb_build_array(
           jsonb_build_object('id', campo, 'tipo', 'escolha', 'rotulo', 'Cores', 'origem', jsonb_build_object('biblioteca', 'color'), 'min', 0, 'max', 1, 'ativo', true),
           jsonb_build_object('id', gen_random_uuid(), 'tipo', 'texto', 'rotulo', 'Frase', 'obrigatorio', false, 'limite', 10, 'preco', 0, 'ativo', true,
             'condicao', jsonb_build_object('campo', campo, 'operador', 'inclui', 'escolhas', jsonb_build_array(c)))))), biblioteca, v));
  PERFORM pg_temp.registra('admin', 'configuração com condição sobre C gravada; desmarcar C pelo editor ou pela página de opções: 23503, C fica',
    p::text || '|erro 23503|erro 23503|F3 C,F3 Embalagem,F3 Envio',
    r || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, %s)::text', p,
      jsonb_build_object('vinculos_remover', jsonb_build_array(c)), biblioteca)) || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[%L]::uuid[])::text', c, p)) || '|' ||
    pg_temp.executa('admin', adm, format(vinculos, p)));

  -- 7. alterar_vinculos_da_opcao: a diferença dos produtos de uma opção.
  r := pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[%L]::uuid[], ARRAY[%L]::uuid[])::text', b, p, p2));
  PERFORM pg_temp.registra('admin', 'opção B: marca P e desmarca P2 (que nem tinha); os outros vínculos de P e P2 ficam',
    'F3 B,F3 C,F3 Embalagem,F3 Envio|F3 A',
    pg_temp.executa('admin', adm, format(vinculos, p)) || '|' || pg_temp.executa('admin', adm, format(vinculos, p2)));
  PERFORM pg_temp.registra('admin', 'opção: mesmo produto em marcar e desmarcar (22023), produto inexistente (23503), opção inexistente (P0002)',
    'erro 22023|erro 23503|erro P0002',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[%L]::uuid[], ARRAY[%L]::uuid[])::text', b, p2, p2)) || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[%L]::uuid[], ARRAY[]::uuid[])::text', b, gen_random_uuid())) || '|' ||
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[]::uuid[])::text', gen_random_uuid())));

  -- 8. Produto novo pela diferença (formulário do produto, D3).
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ARRAY[''shipping''])::text',
         jsonb_build_object('name', 'Painel novo', 'base_price', 30, 'production_days_min', 2, 'production_days_max', 4, 'category_id', cat,
           'images', '[]'::jsonb, 'personalizacao', jsonb_build_object('formato', 1, 'versao', 1, 'campos', '[]'::jsonb),
           'vinculos_adicionar', jsonb_build_array(s, a))));
  novo := CASE WHEN r ~ '^[0-9a-f-]{36}$' THEN r::uuid END;
  PERFORM pg_temp.registra('admin', 'produto novo: configuração vazia, só o envio vinculado (a cor não é tipo do formulário)',
    '0|1|F3 Envio',
    (SELECT jsonb_array_length(personalizacao->'campos') || '|' || (personalizacao->>'versao') FROM public.products WHERE id = novo) || '|' ||
    pg_temp.executa('admin', adm, format(vinculos, novo)));

  -- 9. Permissões.
  PERFORM pg_temp.registra('cliente', 'cliente não usa salvar_produto nem alterar_vinculos_da_opcao', 'erro 42501|erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''])::text', p, '{"name": "x"}')) || '|' ||
    pg_temp.executa('cliente', cli, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[]::uuid[])::text', b)));
  PERFORM pg_temp.registra('visitante', 'visitante não executa alterar_vinculos_da_opcao', 'erro 42501',
    pg_temp.executa('visitante', NULL, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[]::uuid[])::text', b)));
END
$t$;
