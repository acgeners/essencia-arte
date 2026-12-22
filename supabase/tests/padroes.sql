-- Testes da onda 4 (migration 20261227000000_padrao_por_categoria): o padrão de
-- personalização por categoria (docs/MELHORIAS-PAINEL.md §9).
--   - estrutura: as tabelas do padrão são só da administração (leitura) e só as
--     funções gravam;
--   - criar o padrão a partir de um produto, com a escolha explícita de ele seguir
--     ou não; do zero, pela gravação do padrão;
--   - seguir o padrão: as versões do produto e do padrão conferidas (EA009), o mapa
--     validado (formato, chave do padrão, repetição, papel e tipo), os ids do
--     produto preservados, os vínculos da personalização iguais aos do padrão;
--   - seguidor: a personalização e os vínculos herdados não mudam por nenhum outro
--     caminho (salvar_produto, página de opções, gravação direta); os demais dados
--     continuam editáveis; envio e embalagem ficam com o produto;
--   - propagação: a gravação do padrão regrava os seguidores (rascunho e arquivado
--     também), com a versão subindo só em quem muda;
--   - tornar independente, mudar de categoria, excluir o seguidor, remover o padrão
--     e excluir a categoria sem produtos;
--   - a proteção das opções usadas pelo padrão; o piso de reversão.
-- As corridas entre sessões estão em tests/concorrencia/padroes.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('4a4a4a4a-4a4a-44a4-84a4-4a4a4a4a4a4a', 'padrao-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Padrão"}'),
  ('4b4b4b4b-4b4b-44b4-84b4-4b4b4b4b4b4b', 'padrao-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Padrão"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos (as chaves diferidas são
-- conferidas no fim de cada chamada). Devolve o valor lido ou 'erro SQLSTATE'; a
-- dica (HINT) e o detalhe ficam em pg_temp.dica() e pg_temp.detalhe().
CREATE FUNCTION pg_temp.executa(p_papel text, p_usuario uuid, p_sql text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  n bigint;
  v text;
  d text;
  dt text;
BEGIN
  PERFORM set_config('teste.dica', '', false);
  PERFORM set_config('teste.detalhe', '', false);
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN p_papel = 'servidor' THEN '{"role":"service_role"}'
           WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    EXECUTE format('SET LOCAL ROLE %I', CASE WHEN p_papel = 'servidor' THEN 'service_role'
                                             WHEN p_usuario IS NULL THEN 'anon' ELSE 'authenticated' END);
    IF p_sql ~* '^\s*select\s' THEN
      EXECUTE p_sql INTO v;
    ELSE
      EXECUTE p_sql;
      GET DIAGNOSTICS n = ROW_COUNT;
      v := n::text;
    END IF;
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN coalesce(v, 'null');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS d = PG_EXCEPTION_HINT, dt = PG_EXCEPTION_DETAIL;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    PERFORM set_config('teste.dica', coalesce(d, ''), false);
    PERFORM set_config('teste.detalhe', coalesce(dt, ''), false);
    RETURN 'erro ' || SQLSTATE;
  END;
END
$f$;
CREATE FUNCTION pg_temp.dica() RETURNS text LANGUAGE sql AS $f$ SELECT current_setting('teste.dica', true) $f$;
CREATE FUNCTION pg_temp.detalhe() RETURNS text LANGUAGE sql AS $f$ SELECT current_setting('teste.detalhe', true) $f$;
CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

CREATE FUNCTION pg_temp.versao(p uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = p
$f$;
CREATE FUNCTION pg_temp.conteudo(p uuid) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT personalizacao - 'versao' FROM public.products WHERE id = p
$f$;
CREATE FUNCTION pg_temp.ids(p uuid) RETURNS text LANGUAGE sql AS $f$
  SELECT string_agg(c->>'id', ',' ORDER BY n) FROM public.products, jsonb_array_elements(personalizacao->'campos') WITH ORDINALITY x(c, n) WHERE id = p
$f$;
CREATE FUNCTION pg_temp.versao_do_padrao(c uuid) RETURNS int LANGUAGE sql AS $f$
  SELECT (personalizacao->>'versao')::int FROM public.padroes_personalizacao WHERE categoria = c
$f$;
-- Os vínculos de um produto, por nome (ordenados), só dos tipos indicados.
CREATE FUNCTION pg_temp.vinculos(p uuid, tipos text[]) RETURNS text LANGUAGE sql AS $f$
  SELECT coalesce(string_agg(o.name, ',' ORDER BY o.name), '') FROM public.product_options po JOIN public.options o ON o.id = po.option_id
   WHERE po.product_id = p AND o.type = ANY (tipos)
$f$;
CREATE FUNCTION pg_temp.vinculos_do_padrao(c uuid) RETURNS text LANGUAGE sql AS $f$
  SELECT coalesce(string_agg(o.name, ',' ORDER BY o.name), '') FROM public.padrao_opcoes po JOIN public.options o ON o.id = po.opcao
   WHERE po.categoria = c
$f$;
CREATE FUNCTION pg_temp.segue(p uuid) RETURNS text LANGUAGE sql AS $f$
  SELECT coalesce((SELECT categoria::text FROM public.padrao_seguidores WHERE produto = p), 'independente')
$f$;
-- O mapa pela marca da configuração inicial (o que o painel calcula na adoção).
CREATE FUNCTION pg_temp.mapa_pela_marca(c uuid, p uuid) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT coalesce(jsonb_object_agg(pc->>'id', ac->>'id'), '{}')
    FROM public.padroes_personalizacao pp, jsonb_array_elements(pp.personalizacao->'campos') pc,
         public.products pr, jsonb_array_elements(pr.personalizacao->'campos') ac
   WHERE pp.categoria = c AND pr.id = p AND pc->>'legado' = ac->>'legado'
$f$;

CREATE FUNCTION pg_temp.hash_da_linha(p_linha text) RETURNS text LANGUAGE sql AS $f$
  SELECT encode(extensions.digest('linha:' || p_linha, 'sha256'), 'hex')
$f$;
-- Compra de uma peça (preço 20, sem campos) como o servidor, com a versão do catálogo.
CREATE FUNCTION pg_temp.compra(p_produto uuid, p_linha text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  c text := pg_temp.codigo_teste();
  v_itens jsonb := pg_temp.instantaneos(jsonb_build_array(jsonb_build_object(
    'product_id', p_produto, 'price', 20, 'linha_hash', pg_temp.hash_da_linha(p_linha))));
BEGIN
  RETURN pg_temp.executa('servidor', NULL, format(
    'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 20, 0, 20, 10, 10, NULL, NULL, %L::jsonb, %L, %L, %L, %L%s)',
    'Teste padrão', pg_temp.telefone_teste(), v_itens,
    encode(extensions.digest('conteudo:' || p_linha, 'sha256'), 'hex'),
    c, pg_temp.br_code(replace(c, '-', ''), 10), replace(c, '-', ''), pg_temp.com_versao()));
END
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '4a4a4a4a-4a4a-44a4-84a4-4a4a4a4a4a4a';
  cli CONSTANT uuid := '4b4b4b4b-4b4b-44b4-84b4-4b4b4b4b4b4b';
  cat uuid := gen_random_uuid();
  cat2 uuid := gen_random_uuid();
  cat3 uuid := gen_random_uuid();
  cat4 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  c3 uuid := gen_random_uuid();
  g1 uuid := gen_random_uuid();
  x1 uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid();
  s2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();  -- publicado: o padrão nasce dele, e ele segue
  p2 uuid := gen_random_uuid();  -- rascunho com a configuração inicial (ids próprios): adota
  p3 uuid := gen_random_uuid();  -- arquivado com uma lista própria: adota
  p4 uuid := gen_random_uuid();  -- outra categoria, independente
  p5 uuid;                       -- criado seguindo o padrão
  p6 uuid;                       -- criado como cópia do padrão (editado à parte)
  p7 uuid;                       -- seguidor que muda de categoria pela gravação direta
  t1 uuid := gen_random_uuid();
  t11 uuid := gen_random_uuid();
  n1 uuid := gen_random_uuid();
  novo uuid := gen_random_uuid();
  img text := 'http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/products/padrao-teste.webp';
  v text;
  r jsonb;
  antes jsonb;
  ids_antes text;
  ver int;
  vp int;
  cat_antes bigint;
  mp jsonb;
  pat jsonb;
BEGIN
  INSERT INTO public.categories (id, name, slug) VALUES
    (cat, 'Padrão Teste', 'padrao-teste-' || left(cat::text, 8)),
    (cat2, 'Padrão Outra', 'padrao-outra-' || left(cat2::text, 8)),
    (cat3, 'Padrão Vazia', 'padrao-vazia-' || left(cat3::text, 8)),
    (cat4, 'Padrão Sem', 'padrao-sem-' || left(cat4::text, 8));
  INSERT INTO public.options (id, name, type, price, is_active, cor_hex) VALUES
    (c1, 'P Cor 1', 'color', 0, true, '#111111'), (c2, 'P Cor 2', 'color', 0, true, '#222222'), (c3, 'P Cor 3', 'color', 0, true, '#333333'),
    (g1, 'P Glitter', 'glitter', 0, true, NULL), (x1, 'P Extra', 'extra', 1, true, NULL), (m1, 'P Material', 'material', 0, true, NULL),
    (s1, 'P Envio 1', 'shipping', 0, true, NULL), (s2, 'P Envio 2', 'shipping', 0, true, NULL);
  INSERT INTO public.products (id, category_id, name, base_price, personalizacao, images, situacao) VALUES
    (p1, cat, 'Padrão P1', 20, public.personalizacao_padrao(), ARRAY[img], 'publicado'),
    (p2, cat, 'Padrão P2', 20, public.personalizacao_padrao(), '{}', 'rascunho'),
    (p3, cat, 'Padrão P3', 20, jsonb_build_object('formato', 1, 'versao', 1, 'campos', jsonb_build_array(
       jsonb_build_object('id', n1, 'tipo', 'texto', 'rotulo', 'Nome personalizado', 'obrigatorio', false, 'limite', 15, 'preco', 2, 'ativo', true, 'legado', 'nome'),
       jsonb_build_object('id', t1, 'tipo', 'escolha', 'rotulo', 'Tamanho', 'min', 0, 'max', 1, 'ativo', true,
         'origem', jsonb_build_object('lista', jsonb_build_array(jsonb_build_object('id', t11, 'rotulo', 'P', 'preco', 0, 'ativo', true)))))),
     '{}', 'arquivado'),
    (p4, cat2, 'Padrão P4', 20, public.personalizacao_padrao(), ARRAY[img], 'publicado');
  INSERT INTO public.product_options (product_id, option_id) VALUES
    (p1, c1), (p1, c2), (p1, g1), (p1, s1), (p2, c1), (p2, g1), (p3, c3), (p4, c1);

  -- 1. Estrutura e leitura ------------------------------------------------------------
  PERFORM pg_temp.registra('banco', 'tabelas do padrão com RLS; só leitura para authenticated (nenhuma escrita direta)', '4|4|0',
    (SELECT count(*)::text FROM pg_class WHERE oid IN ('public.padroes_personalizacao'::regclass, 'public.padrao_opcoes'::regclass,
       'public.padrao_referencias'::regclass, 'public.padrao_seguidores'::regclass) AND relrowsecurity)
    || '|' || (SELECT count(DISTINCT table_name)::text FROM information_schema.role_table_grants
                WHERE table_schema = 'public' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
                  AND table_name IN ('padroes_personalizacao', 'padrao_opcoes', 'padrao_referencias', 'padrao_seguidores'))
    || '|' || (SELECT count(*)::text FROM information_schema.role_table_grants
                WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated') AND privilege_type <> 'SELECT'
                  AND table_name IN ('padroes_personalizacao', 'padrao_opcoes', 'padrao_referencias', 'padrao_seguidores')));

  PERFORM pg_temp.registra('banco', 'as versões dos padrões por categoria: RLS e nenhuma permissão (só os gatilhos e as funções)', 'true|0',
    (SELECT relrowsecurity::text FROM pg_class WHERE oid = 'public.padrao_versoes'::regclass)
    || '|' || (SELECT count(*)::text FROM information_schema.role_table_grants
                WHERE table_schema = 'public' AND table_name = 'padrao_versoes' AND grantee IN ('anon', 'authenticated', 'service_role')));

  -- 2. Criar a partir de um produto: a escolha de seguir é explícita -------------------------
  ver := pg_temp.versao(p1);
  antes := pg_temp.conteudo(p1);
  PERFORM pg_temp.registra('cliente', 'cliente não cria padrão', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.criar_padrao_do_produto(%L, %s, true)', p1, ver)));
  PERFORM pg_temp.registra('admin', 'sem dizer se o produto segue o padrão: recusado (22023), nada criado', 'erro 22023|0',
    pg_temp.executa('admin', adm, format('SELECT public.criar_padrao_do_produto(%L, %s, NULL)', p1, ver))
      || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat));
  PERFORM pg_temp.registra('admin', 'versão do produto diferente da que a tela mostrou: EA009, nada criado', 'erro EA009|produto_alterado|0',
    pg_temp.executa('admin', adm, format('SELECT public.criar_padrao_do_produto(%L, %s, true)', p1, ver + 1))
      || '|' || pg_temp.dica() || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat));
  cat_antes := (SELECT versao FROM public.catalogo_versao);
  PERFORM pg_temp.registra('admin', 'criar o padrão de P1, que passa a segui-lo', '1',
    pg_temp.executa('admin', adm, format('SELECT public.criar_padrao_do_produto(%L, %s, true)', p1, ver)));
  PERFORM pg_temp.registra('banco', 'o padrão tem os campos de P1 (mesmos ids, versão 1) e os vínculos da personalização dele (sem o envio)',
    'true|1|P Cor 1,P Cor 2,P Glitter',
    ((SELECT personalizacao - 'versao' FROM public.padroes_personalizacao WHERE categoria = cat) = antes)::text
      || '|' || pg_temp.versao_do_padrao(cat) || '|' || pg_temp.vinculos_do_padrao(cat));
  PERFORM pg_temp.registra('banco', 'P1 segue o padrão (mapa vazio); conteúdo igual; a versão sobe (telas abertas antes recebem EA009); catálogo sobe',
    cat::text || '|{}|true|true|true',
    pg_temp.segue(p1) || '|' || (SELECT mapa::text FROM public.padrao_seguidores WHERE produto = p1)
      || '|' || (pg_temp.conteudo(p1) = antes)::text || '|' || (pg_temp.versao(p1) = ver + 1)::text
      || '|' || ((SELECT versao FROM public.catalogo_versao) > cat_antes)::text);
  PERFORM pg_temp.registra('admin', 'a categoria já tem padrão: criar de novo é recusado (EA009)', 'erro EA009|padrao_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.criar_padrao_do_produto(%L, %s, false)', p2, pg_temp.versao(p2))) || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'a administração lê o padrão, os vínculos e os seguidores', '1|3|1',
    pg_temp.executa('admin', adm, format('SELECT count(*) FROM public.padroes_personalizacao WHERE categoria = %L', cat)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT count(*) FROM public.padrao_opcoes WHERE categoria = %L', cat)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT count(*) FROM public.padrao_seguidores WHERE categoria = %L', cat)));
  PERFORM pg_temp.registra('cliente', 'cliente e visitante não leem o padrão', '0|0|erro 42501',
    pg_temp.executa('cliente', cli, 'SELECT count(*) FROM public.padroes_personalizacao') || '|'
    || pg_temp.executa('cliente', cli, 'SELECT count(*) FROM public.padrao_seguidores') || '|'
    || pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.padroes_personalizacao'));
  PERFORM pg_temp.registra('admin', 'gravação direta nas tabelas do padrão: recusada', 'erro 42501|erro 42501',
    pg_temp.executa('admin', adm, format('UPDATE public.padroes_personalizacao SET alterado_em = now() WHERE categoria = %L', cat)) || '|'
    || pg_temp.executa('admin', adm, format('DELETE FROM public.padrao_seguidores WHERE produto = %L', p1)));

  -- 3. Seguidor: personalização e vínculos herdados não mudam por outros caminhos ------------
  ver := pg_temp.versao(p1);
  PERFORM pg_temp.registra('admin', 'salvar_produto com a personalização de um seguidor: EA012 (segue_padrao), nada muda', 'erro EA012|segue_padrao|true',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', p1,
      jsonb_build_object('personalizacao', jsonb_build_object('formato', 1, 'versao', ver + 1, 'campos', '[]'::jsonb)), ver))
      || '|' || pg_temp.dica() || '|' || (pg_temp.versao(p1) = ver)::text);
  PERFORM pg_temp.registra('admin', 'salvar_produto com vínculo da personalização de um seguidor: EA012', 'erro EA012|P Cor 1,P Cor 2',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''], %s)', p1,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array(c3)), ver))
      || '|' || pg_temp.vinculos(p1, ARRAY['color']));
  v := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, ''{"name": "Padrão P1 editado", "base_price": 22}''::jsonb, ''{}''::text[], %s)', p1, ver));
  PERFORM pg_temp.registra('admin', 'os dados próprios do seguidor continuam editáveis (nome, preço); a personalização fica', 'ok|Padrão P1 editado|true',
    CASE WHEN v = p1::text THEN 'ok' ELSE v END
      || '|' || (SELECT name FROM public.products WHERE id = p1) || '|' || (pg_temp.conteudo(p1) = antes)::text);
  ver := pg_temp.versao(p1);
  PERFORM pg_temp.registra('admin', 'envio é do produto, não do padrão: marcar pelo salvar_produto é aceito', 'ok|P Envio 1,P Envio 2',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''shipping''], %s)', p1,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array(s2)), ver)) = p1::text THEN 'ok' ELSE 'falhou' END
      || '|' || pg_temp.vinculos(p1, ARRAY['shipping']));
  ver := pg_temp.versao(p1);
  PERFORM pg_temp.registra('admin', 'gravação direta da personalização de um seguidor: EA012', 'erro EA012',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = jsonb_set(personalizacao, ''{campos,0,rotulo}'', ''"Outra"'') || jsonb_build_object(''versao'', %s) WHERE id = %L', ver + 1, p1)));
  PERFORM pg_temp.registra('admin', 'gravação direta só da versão (conteúdo igual): aceita', '1',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = jsonb_set(personalizacao, ''{versao}'', to_jsonb(%s)) WHERE id = %L', ver + 1, p1)));
  PERFORM pg_temp.registra('admin', 'vínculo direto: incluir opção fora do padrão ou tirar uma do padrão: EA012; tirar o envio: aceito', 'erro EA012|erro EA012|1',
    pg_temp.executa('admin', adm, format('INSERT INTO public.product_options (product_id, option_id) VALUES (%L, %L)', p1, c3)) || '|'
    || pg_temp.executa('admin', adm, format('DELETE FROM public.product_options WHERE product_id = %L AND option_id = %L', p1, c1)) || '|'
    || pg_temp.executa('admin', adm, format('DELETE FROM public.product_options WHERE product_id = %L AND option_id = %L', p1, s2)));
  PERFORM pg_temp.registra('admin', 'página de opções: vincular a um seguidor é recusado (EA012); a um independente, aceito', 'erro EA012|ok|P Cor 1,P Cor 3',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[%L]::uuid[], ''{}''::uuid[])', c3, p1)) || '|'
    || CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[%L]::uuid[], ''{}''::uuid[])', c3, p4)) LIKE 'erro%' THEN 'falhou' ELSE 'ok' END
    || '|' || pg_temp.vinculos(p4, ARRAY['color']));
  PERFORM pg_temp.registra('admin', 'página de opções: desvincular de um seguidor uma opção do padrão: EA012', 'erro EA012',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ''{}''::uuid[], ARRAY[%L]::uuid[])', c1, p1)));
  ver := pg_temp.versao(p1);
  PERFORM pg_temp.registra('admin', 'mudar a situação de um seguidor (sobe só a versão): aceito', 'arquivado|rascunho',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''publicado'', ''arquivado'', %s)', p1, ver)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''arquivado'', ''rascunho'', %s)', p1, ver + 1)));
  PERFORM pg_temp.registra('admin', 'e publicar de novo', 'publicado',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', p1, pg_temp.versao(p1))));
  PERFORM pg_temp.registra('servidor', 'compra de um seguidor publicado: grava (a loja não muda)', 'true',
    (pg_temp.compra(p1, 'padrao-p1') ~ '^[0-9a-f-]{36}$')::text);

  -- 4. Seguir o padrão: versões conferidas, mapa validado, ids preservados --------------------
  ver := pg_temp.versao(p2);
  vp := pg_temp.versao_do_padrao(cat);
  ids_antes := pg_temp.ids(p2);
  antes := pg_temp.conteudo(p2);
  mp := pg_temp.mapa_pela_marca(cat, p2);
  PERFORM pg_temp.registra('banco', 'o mapa de P2 pela marca casa os cinco campos', '5', (SELECT count(*)::text FROM jsonb_object_keys(mp)));
  PERFORM pg_temp.registra('cliente', 'cliente não adota', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp, ver, vp)));
  PERFORM pg_temp.registra('admin', 'versão do padrão diferente da prévia: EA009 (padrao_alterado), nada muda', 'erro EA009|padrao_alterado|independente',
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp, ver, vp + 1))
      || '|' || pg_temp.dica() || '|' || pg_temp.segue(p2));
  PERFORM pg_temp.registra('admin', 'versão do produto diferente da prévia: EA009 (produto_alterado), nada muda', 'erro EA009|produto_alterado|independente',
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp, ver - 1, vp))
      || '|' || pg_temp.dica() || '|' || pg_temp.segue(p2));
  PERFORM pg_temp.registra('admin', 'mapa com chave fora do padrão: 22023 (mapa_invalido)', 'erro 22023|mapa_invalido|mapa_chave@' || p2::text,
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp || jsonb_build_object(p2, novo), ver, vp))
      || '|' || pg_temp.dica() || '|' || pg_temp.detalhe());
  pat := (SELECT personalizacao FROM public.padroes_personalizacao WHERE categoria = cat);
  PERFORM pg_temp.registra('admin', 'mapa com dois campos do padrão no mesmo id: 22023', 'erro 22023|mapa_repetido',
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2,
      mp || jsonb_build_object(pat->'campos'->0->>'id', novo, pat->'campos'->1->>'id', novo), ver, vp))
      || '|' || pg_temp.detalhe());
  PERFORM pg_temp.registra('admin', 'mapa que liga o texto do padrão a um campo de escolha do produto: 22023 (papel)', 'erro 22023|mapa_papel@' || (pat->'campos'->3->>'id'),
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2,
      mp || jsonb_build_object(pat->'campos'->3->>'id', mp->>(pat->'campos'->4->>'id'), pat->'campos'->4->>'id', novo), ver, vp))
      || '|' || pg_temp.detalhe());
  PERFORM pg_temp.registra('admin', 'mapa vazio com P2: os ids do padrão entram; aceito (sem colisão), mas desfeito aqui', 'ok',
    CASE WHEN cardinality(public.padrao_mapa_problemas(pat, '{}', (SELECT personalizacao FROM public.products WHERE id = p2))) = 0 THEN 'ok' ELSE 'falhou' END);
  PERFORM pg_temp.registra('admin', 'P2 (rascunho) segue o padrão com o mapa pela marca', (ver + 1)::text,
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp, ver, vp)));
  PERFORM pg_temp.registra('banco', 'P2: mesmos ids e conteúdo (configuração efetiva igual); vínculos da personalização = os do padrão',
    'true|true|P Cor 1,P Cor 2,P Glitter|' || cat::text,
    (pg_temp.ids(p2) = ids_antes)::text || '|' || (pg_temp.conteudo(p2) = antes)::text
      || '|' || pg_temp.vinculos(p2, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']) || '|' || pg_temp.segue(p2));
  PERFORM pg_temp.registra('admin', 'seguir de novo (outra tela já adotou): EA009 (vinculo_alterado)', 'erro EA009|vinculo_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p2, mp, pg_temp.versao(p2), vp)) || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'categoria sem padrão: EA009 (padrao_alterado)', 'erro EA009|padrao_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, ''{}''::jsonb, %s, 1)', p4, pg_temp.versao(p4))) || '|' || pg_temp.dica());
  -- P3 (arquivado): só o nome casa (marca); a lista própria sai; os outros campos vêm com os ids do padrão.
  mp := pg_temp.mapa_pela_marca(cat, p3);
  v := pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, %L::jsonb, %s, %s)', p3, mp, pg_temp.versao(p3), vp));
  PERFORM pg_temp.registra('admin', 'P3 (arquivado) segue o padrão: o nome mantém o id; a lista própria sai; vínculo próprio sai',
    'true|false|5|P Cor 1,P Cor 2,P Glitter',
    CASE WHEN v ~ '^\d+$' THEN (pg_temp.ids(p3) LIKE '%' || n1::text || '%')::text ELSE v END
      || '|' || (pg_temp.ids(p3) LIKE '%' || t1::text || '%')::text
      || '|' || (SELECT jsonb_array_length(personalizacao->'campos') FROM public.products WHERE id = p3)
      || '|' || pg_temp.vinculos(p3, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']));

  -- 5. Propagação ------------------------------------------------------------------------------------
  vp := pg_temp.versao_do_padrao(cat);
  pat := jsonb_set(jsonb_set(pat, '{versao}', to_jsonb(vp + 1)), '{campos,1,rotulo}', '"Brilho"');
  pat := jsonb_set(pat, '{campos}', (pat->'campos') || jsonb_build_array(jsonb_build_object(
    'id', novo, 'tipo', 'texto', 'rotulo', 'Frase', 'obrigatorio', false, 'limite', 20, 'preco', 0, 'ativo', true)));
  PERFORM pg_temp.registra('cliente', 'cliente não grava o padrão', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat, pat, vp)));
  PERFORM pg_temp.registra('admin', 'versão do padrão diferente da que o editor leu: EA009, nada muda', 'erro EA009|padrao_alterado|' || vp,
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat, pat, vp - 1))
      || '|' || pg_temp.dica() || '|' || pg_temp.versao_do_padrao(cat));
  PERFORM pg_temp.registra('admin', 'configuração inválida no padrão: 23514 (personalizacao_invalida)', 'erro 23514|personalizacao_invalida',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat,
      jsonb_set(pat, '{campos,0,rotulo}', '""'), vp)) || '|' || pg_temp.dica());
  ver := pg_temp.versao(p2);
  vp := pg_temp.versao(p3);
  cat_antes := pg_temp.versao(p4);
  antes := (SELECT jsonb_object_agg(id, personalizacao->'versao') FROM public.products WHERE id IN (p1, p2, p3));
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ARRAY[%L]::uuid[], ARRAY[%L]::uuid[], %s)',
    cat, pat, x1, c2, (pat->>'versao')::int - 1))::jsonb;
  PERFORM pg_temp.registra('admin', 'gravar o padrão (glitter renomeado, campo novo, um adicional entra, uma cor sai): três seguidores alterados',
    ((pat->>'versao')::int)::text || '|3', (r->>'versao') || '|' || (r->>'alterados'));
  PERFORM pg_temp.registra('banco', 'publicado, rascunho e arquivado: o rótulo novo e o campo novo (com o id do padrão) em todos',
    'Brilho,Brilho,Brilho|3',
    (SELECT string_agg(c->>'rotulo', ',' ORDER BY p.id) FROM public.products p, jsonb_array_elements(p.personalizacao->'campos') c
      WHERE p.id IN (p1, p2, p3) AND c->>'legado' = 'glitter')
    || '|' || (SELECT count(*)::text FROM public.products p, jsonb_array_elements(p.personalizacao->'campos') c WHERE p.id IN (p1, p2, p3) AND c->>'id' = novo::text));
  PERFORM pg_temp.registra('banco', 'P2 continua com os próprios ids nos campos que já tinha; a versão de cada seguidor subiu 1',
    'true|true',
    (pg_temp.ids(p2) = ids_antes || ',' || novo::text)::text
      || '|' || (SELECT bool_and((personalizacao->>'versao')::int = (antes->>id::text)::int + 1) FROM public.products WHERE id IN (p1, p2, p3))::text);
  PERFORM pg_temp.registra('banco', 'vínculos dos seguidores = os do padrão (o envio de P1 fica); P4 (outra categoria) não muda',
    'P Cor 1,P Extra,P Glitter|P Cor 1,P Extra,P Glitter|P Envio 1|true',
    pg_temp.vinculos(p1, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']) || '|'
      || pg_temp.vinculos(p3, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']) || '|'
      || pg_temp.vinculos(p1, ARRAY['shipping']) || '|' || (pg_temp.versao(p4) = cat_antes)::text);
  PERFORM pg_temp.registra('banco', 'histórico: a versão nova de cada seguidor registrada', '3',
    (SELECT count(*)::text FROM public.personalizacao_historico h JOIN public.products p ON p.id = h.produto
      WHERE p.id IN (p1, p2, p3) AND h.versao = (p.personalizacao->>'versao')::int));
  -- Gravar de novo sem mudar nada nos seguidores: o padrão sobe; eles não.
  antes := (SELECT jsonb_object_agg(id, personalizacao->'versao') FROM public.products WHERE id IN (p1, p2, p3));
  pat := jsonb_set(pat, '{versao}', to_jsonb((pat->>'versao')::int + 1));
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat, pat, (pat->>'versao')::int - 1))::jsonb;
  PERFORM pg_temp.registra('admin', 'gravação do padrão sem efeito nos seguidores: nenhum alterado, versões iguais', '0|true',
    (r->>'alterados') || '|'
      || (SELECT bool_and((personalizacao->>'versao')::int = (antes->>id::text)::int) FROM public.products WHERE id IN (p1, p2, p3))::text);
  -- Uma condição do padrão sobre uma opção que o padrão não oferece: a chave diferida recusa.
  PERFORM pg_temp.registra('admin', 'condição do padrão sobre opção fora dos vínculos do padrão: 23503, nada muda', 'erro 23503|' || (pat->>'versao'),
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat,
      jsonb_set(jsonb_set(pat, '{versao}', to_jsonb((pat->>'versao')::int + 1)), '{campos,3,condicao}',
        jsonb_build_object('campo', pat->'campos'->0->>'id', 'operador', 'inclui', 'escolhas', jsonb_build_array(c3))),
      (pat->>'versao')::int)) || '|' || pg_temp.versao_do_padrao(cat));
  -- Material do padrão protege a opção.
  pat := jsonb_set(jsonb_set(pat, '{versao}', to_jsonb((pat->>'versao')::int + 1)), '{campos}', (pat->'campos') || jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'tipo', 'escolha', 'rotulo', 'Acabamento', 'min', 0, 'max', 1, 'ativo', true,
    'origem', jsonb_build_object('lista', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', m1, 'ativo', true))))));
  PERFORM pg_temp.registra('admin', 'padrão com material: gravado', (pat->>'versao'),
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat, pat, (pat->>'versao')::int - 1))::jsonb->>'versao');
  PERFORM pg_temp.registra('admin', 'excluir a opção que o padrão usa como material: 23503', 'erro 23503',
    pg_temp.executa('admin', adm, format('DELETE FROM public.options WHERE id = %L', m1)));
  PERFORM pg_temp.registra('admin', 'excluir uma opção só vinculada (do padrão e dos seguidores): aceito; sai dos dois', '1|P Cor 1,P Glitter|P Cor 1,P Glitter',
    pg_temp.executa('admin', adm, format('DELETE FROM public.options WHERE id = %L', x1)) || '|' || pg_temp.vinculos_do_padrao(cat)
      || '|' || pg_temp.vinculos(p2, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']));

  -- 6. Criação: seguindo o padrão, ou cópia editada à parte ----------------------------------------
  vp := pg_temp.versao_do_padrao(cat);
  PERFORM pg_temp.registra('admin', 'criar seguindo com a versão do padrão desatualizada: EA009, nada criado', 'erro EA009|padrao_alterado|0',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
      jsonb_build_object('name', 'Padrão P5', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
        'images', '[]'::jsonb, 'seguir_padrao', vp - 1)))
      || '|' || pg_temp.dica() || '|' || (SELECT count(*)::text FROM public.products WHERE name = 'Padrão P5'));
  PERFORM pg_temp.registra('admin', 'seguir o padrão e mandar a personalização juntos: 22023', 'erro 22023',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
      jsonb_build_object('name', 'Padrão P5', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
        'images', '[]'::jsonb, 'seguir_padrao', vp, 'personalizacao', public.personalizacao_padrao()))));
  PERFORM pg_temp.registra('admin', 'seguir o padrão numa edição (não na criação): 22023', 'erro 22023',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', p4,
      jsonb_build_object('seguir_padrao', 1), pg_temp.versao(p4))));
  PERFORM pg_temp.registra('admin', 'criar seguindo numa categoria sem padrão: EA009', 'erro EA009|padrao_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
      jsonb_build_object('name', 'Padrão P5', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat2,
        'images', '[]'::jsonb, 'seguir_padrao', 1))) || '|' || pg_temp.dica());
  v := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
    jsonb_build_object('name', 'Padrão P5', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
      'images', '[]'::jsonb, 'seguir_padrao', vp)));
  p5 := v::uuid;
  PERFORM pg_temp.registra('banco', 'criado seguindo: rascunho, versão 1, os campos e os ids do padrão, os vínculos do padrão, mapa vazio',
    'rascunho|1|true|P Cor 1,P Glitter|{}',
    (SELECT situacao || '|' || (personalizacao->>'versao') FROM public.products WHERE id = p5)
      || '|' || (pg_temp.conteudo(p5) = (SELECT personalizacao - 'versao' FROM public.padroes_personalizacao WHERE categoria = cat))::text
      || '|' || pg_temp.vinculos(p5, ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material'])
      || '|' || (SELECT mapa::text FROM public.padrao_seguidores WHERE produto = p5));
  -- A cópia editada à parte é uma criação comum (ids novos e os vínculos mandados pelo painel).
  p6 := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ARRAY[''color'', ''glitter'', ''tassel_color'', ''extra'', ''material''])',
    jsonb_build_object('name', 'Padrão P6', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
      'images', '[]'::jsonb, 'personalizacao', public.personalizacao_padrao(), 'vinculos_adicionar', jsonb_build_array(c1, g1))))::uuid;
  PERFORM pg_temp.registra('banco', 'criado como cópia: independente, com os vínculos mandados', 'independente|P Cor 1,P Glitter',
    pg_temp.segue(p6) || '|' || pg_temp.vinculos(p6, ARRAY['color', 'glitter']));
  v := pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', p5, pg_temp.versao(p5)));
  PERFORM pg_temp.registra('admin', 'excluir um seguidor (rascunho, sem pedido): aceito; sai dos seguidores e os vínculos saem', '|0|0',
    v || '|' || (SELECT count(*)::text FROM public.padrao_seguidores WHERE produto = p5)
      || '|' || (SELECT count(*)::text FROM public.product_options WHERE product_id = p5));

  -- 7. Tornar independente e mudar de categoria ---------------------------------------------------
  ver := pg_temp.versao(p2);
  antes := pg_temp.conteudo(p2);
  PERFORM pg_temp.registra('admin', 'tornar independente com a versão desatualizada: EA009, continua seguindo', 'erro EA009|produto_alterado|' || cat::text,
    pg_temp.executa('admin', adm, format('SELECT public.tornar_independente(%L, %s)', p2, ver - 1)) || '|' || pg_temp.dica() || '|' || pg_temp.segue(p2));
  PERFORM pg_temp.registra('admin', 'tornar P2 independente: a configuração fica; a versão sobe', (ver + 1)::text || '|independente|true',
    pg_temp.executa('admin', adm, format('SELECT public.tornar_independente(%L, %s)', p2, ver)) || '|' || pg_temp.segue(p2)
      || '|' || (pg_temp.conteudo(p2) = antes)::text);
  PERFORM pg_temp.registra('admin', 'de novo (já é independente): EA009 (vinculo_alterado)', 'erro EA009|vinculo_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.tornar_independente(%L, %s)', p2, ver + 1)) || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'independente: a personalização volta a ser editável', 'ok',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', p2,
      jsonb_build_object('personalizacao', jsonb_build_object('formato', 1, 'versao', ver + 2, 'campos', '[]'::jsonb)), ver + 1)) = p2::text
      THEN 'ok' ELSE 'falhou' END);
  antes := pg_temp.conteudo(p3);
  PERFORM pg_temp.registra('admin', 'seguidor muda de categoria: fica independente, com a configuração que tinha', 'ok|independente|true',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', p3,
      jsonb_build_object('category_id', cat2), pg_temp.versao(p3))) = p3::text THEN 'ok' ELSE 'falhou' END
      || '|' || pg_temp.segue(p3) || '|' || (pg_temp.conteudo(p3) = antes)::text);

  -- Pela gravação direta (API): só a categoria, sem subir a versão, é recusado (uma tela
  -- aberta antes não saberia que o produto ficou independente); com a versão seguinte, aceito.
  p7 := pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
    jsonb_build_object('name', 'Padrão P7', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
      'images', '[]'::jsonb, 'seguir_padrao', pg_temp.versao_do_padrao(cat))))::uuid;
  ver := pg_temp.versao(p7);
  antes := pg_temp.conteudo(p7);
  PERFORM pg_temp.registra('admin', 'gravação direta só da categoria de um seguidor (sem subir a versão): recusada, continua seguindo', 'erro 22023|categoria_sem_versao|' || cat::text,
    pg_temp.executa('admin', adm, format('UPDATE public.products SET category_id = %L WHERE id = %L', cat2, p7)) || '|' || pg_temp.dica() || '|' || pg_temp.segue(p7));
  v := pg_temp.executa('admin', adm, format('UPDATE public.products SET category_id = %L, personalizacao = jsonb_set(personalizacao, ''{versao}'', to_jsonb(%s)) WHERE id = %L', cat2, ver + 1, p7));
  PERFORM pg_temp.registra('admin', 'gravação direta com a categoria e a versão seguinte: aceita; independente, mesma configuração, versão nova no histórico', '1|independente|true|' || (ver + 1)::text || '|1',
    v || '|' || pg_temp.segue(p7) || '|' || (pg_temp.conteudo(p7) = antes)::text || '|' || pg_temp.versao(p7)
      || '|' || (SELECT count(*)::text FROM public.personalizacao_historico WHERE produto = p7 AND versao = ver + 1));

  -- 8. Remover o padrão ----------------------------------------------------------------------------------
  PERFORM pg_temp.registra('admin', 'piso com padrão em uso: O4 pelos dados, O3 pela estrutura, O4 no total', 'O4|O3|O4|1|1',
    (SELECT (pz->>'piso_pelos_dados') || '|' || (pz->>'piso_pela_estrutura') || '|' || (pz->>'piso') || '|'
            || (pz->>'padroes') || '|' || (pz->>'produtos_que_seguem') FROM (SELECT public.piso_de_reversao() pz) x));
  vp := pg_temp.versao_do_padrao(cat);
  ver := pg_temp.versao(p1);
  antes := pg_temp.conteudo(p1);
  PERFORM pg_temp.registra('admin', 'remover com a versão do padrão desatualizada: EA009, nada muda', 'erro EA009|padrao_alterado|1',
    pg_temp.executa('admin', adm, format('SELECT public.remover_padrao(%L, %s)', cat, vp - 1)) || '|' || pg_temp.dica()
      || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat));
  v := pg_temp.executa('admin', adm, format('SELECT public.remover_padrao(%L, %s)', cat, vp));
  PERFORM pg_temp.registra('admin', 'remover o padrão: um seguidor liberado; P1 fica com a configuração e os vínculos; a versão sobe',
    '1|independente|true|P Cor 1,P Glitter|' || (ver + 1)::text || '|0|0',
    v || '|' || pg_temp.segue(p1)
      || '|' || (pg_temp.conteudo(p1) = antes)::text || '|' || pg_temp.vinculos(p1, ARRAY['color', 'glitter'])
      || '|' || pg_temp.versao(p1) || '|' || (SELECT count(*)::text FROM public.padrao_opcoes WHERE categoria = cat)
      || '|' || (SELECT count(*)::text FROM public.padrao_referencias WHERE categoria = cat));
  PERFORM pg_temp.registra('admin', 'sem padrão, P1 volta a ser editável', 'ok',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ARRAY[''color''], %s)', p1,
      jsonb_build_object('vinculos_adicionar', jsonb_build_array(c3)), ver + 1)) = p1::text THEN 'ok' ELSE 'falhou' END);
  PERFORM pg_temp.registra('admin', 'remover de novo: EA009', 'erro EA009|padrao_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.remover_padrao(%L, %s)', cat, vp)) || '|' || pg_temp.dica());

  -- Identidade: o padrão recriado continua a contagem de versões da categoria. Uma tela
  -- antiga, com a versão do padrão removido, não passa por nenhuma conferência.
  PERFORM pg_temp.registra('banco', 'a última versão do padrão removido fica registrada na categoria', vp::text,
    (SELECT ultima::text FROM public.padrao_versoes WHERE categoria = cat));
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ARRAY[%L]::uuid[], ''{}''::uuid[], NULL)', cat,
    jsonb_build_object('formato', 1, 'versao', 1, 'campos', '[]'::jsonb), c1))::jsonb;
  PERFORM pg_temp.registra('admin', 'padrão recriado: a versão continua a da categoria (não volta a 1)', (vp + 1)::text, r->>'versao');
  PERFORM pg_temp.registra('admin', 'tela com a versão do padrão removido: gravar, remover, adotar e criar seguindo são recusados (EA009)',
    'erro EA009|erro EA009|erro EA009|erro EA009',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat,
      jsonb_build_object('formato', 1, 'versao', vp + 1, 'campos', '[]'::jsonb), vp)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.remover_padrao(%L, %s)', cat, vp)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.seguir_padrao(%L, ''{}''::jsonb, %s, %s)', p1, pg_temp.versao(p1), vp)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
         jsonb_build_object('name', 'Padrão P8', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5, 'category_id', cat,
           'images', '[]'::jsonb, 'seguir_padrao', vp))));
  PERFORM pg_temp.registra('admin', 'e nada mudou: o padrão recriado intacto, P1 independente, nenhum produto criado', (vp + 1)::text || '|independente|0',
    pg_temp.versao_do_padrao(cat) || '|' || pg_temp.segue(p1) || '|' || (SELECT count(*)::text FROM public.products WHERE name = 'Padrão P8'));
  -- Mudar só os vínculos também sobe a versão; depois dela, a anterior é recusada.
  vp := vp + 1;
  pat := (SELECT personalizacao FROM public.padroes_personalizacao WHERE categoria = cat);
  r := pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ARRAY[%L]::uuid[], ''{}''::uuid[], %s)', cat,
    jsonb_set(pat, '{versao}', to_jsonb(vp + 1)), c2, vp))::jsonb;
  PERFORM pg_temp.registra('admin', 'gravar só os vínculos do padrão sobe a versão', (vp + 1)::text || '|P Cor 1,P Cor 2',
    (r->>'versao') || '|' || pg_temp.vinculos_do_padrao(cat));
  PERFORM pg_temp.registra('admin', 'depois dela, a versão anterior é recusada (EA009); o mesmo documento sem subir a versão também (23514)', 'erro EA009|erro 23514|personalizacao_versao',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ARRAY[%L]::uuid[], %s)', cat,
      jsonb_set(pat, '{versao}', to_jsonb(vp + 1)), c2, vp)) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, %L::jsonb, ''{}''::uuid[], ''{}''::uuid[], %s)', cat,
      jsonb_set(pat, '{versao}', to_jsonb(vp + 1)), vp + 1)) || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'remover o padrão recriado (sem seguidores)', '0',
    pg_temp.executa('admin', adm, format('SELECT public.remover_padrao(%L, %s)', cat, vp + 1)));

  -- 9. Do zero, e a categoria sem produtos excluída com o padrão --------------------------------------------
  PERFORM pg_temp.registra('admin', 'criar do zero com versão esperada (o editor achava que existia): EA009', 'erro EA009|padrao_alterado',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, ''{"formato": 1, "versao": 1, "campos": []}''::jsonb, ''{}''::uuid[], ''{}''::uuid[], 1)', cat3))
      || '|' || pg_temp.dica());
  v := pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, ''{"formato": 1, "versao": 1, "campos": []}''::jsonb, ARRAY[%L]::uuid[], ''{}''::uuid[], NULL)', cat3, c1));
  PERFORM pg_temp.registra('admin', 'criar do zero (versão 1, sem campos, com uma cor)', '1|0|P Cor 1',
    coalesce(CASE WHEN v LIKE 'erro%' THEN v ELSE v::jsonb->>'versao' END, 'null')
      || '|' || (SELECT jsonb_array_length(personalizacao->'campos')::text FROM public.padroes_personalizacao WHERE categoria = cat3)
      || '|' || pg_temp.vinculos_do_padrao(cat3));
  PERFORM pg_temp.registra('admin', 'piso com um padrão sem seguidores: O4 pelos dados e no total (o app anterior não o vê, e a exclusão da categoria o apagaria)', 'O4|O3|O4|1|0',
    (SELECT (pz->>'piso_pelos_dados') || '|' || (pz->>'piso_pela_estrutura') || '|' || (pz->>'piso') || '|'
            || (pz->>'padroes') || '|' || (pz->>'produtos_que_seguem') FROM (SELECT public.piso_de_reversao() pz) x));
  PERFORM pg_temp.registra('admin', 'categoria inexistente: P0002', 'erro P0002',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_padrao(%L, ''{"formato": 1, "versao": 1, "campos": []}''::jsonb, ''{}''::uuid[], ''{}''::uuid[], NULL)', gen_random_uuid())));
  -- Exclusão de categoria: o padrão não sai em cascata; só junto, pela função, com a versão que a tela mostrou.
  vp := pg_temp.versao_do_padrao(cat3);
  PERFORM pg_temp.registra('admin', 'exclusão direta de uma categoria com padrão: recusada (23503), o padrão fica', 'erro 23503|1',
    pg_temp.executa('admin', adm, format('DELETE FROM public.categories WHERE id = %L', cat3))
      || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat3));
  PERFORM pg_temp.registra('cliente', 'cliente não exclui categoria', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.excluir_categoria(%L, %s)', cat3, vp)));
  PERFORM pg_temp.registra('admin', 'tela que não viu o padrão (criado em outra aba) ou com outra versão: EA009, nada sai', 'erro EA009|padrao_alterado|erro EA009|1|1',
    pg_temp.executa('admin', adm, format('SELECT public.excluir_categoria(%L, NULL)', cat3)) || '|' || pg_temp.dica() || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.excluir_categoria(%L, %s)', cat3, vp + 1)) || '|'
    || (SELECT count(*)::text FROM public.categories WHERE id = cat3) || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat3));
  v := pg_temp.executa('admin', adm, format('SELECT public.excluir_categoria(%L, %s)', cat3, vp));
  PERFORM pg_temp.registra('admin', 'com a versão que a confirmação mostrou: a categoria e o padrão saem juntos', '|0|0|0',
    v || '|' || (SELECT count(*)::text FROM public.categories WHERE id = cat3) || '|' || (SELECT count(*)::text FROM public.padroes_personalizacao WHERE categoria = cat3)
      || '|' || (SELECT count(*)::text FROM public.padrao_versoes WHERE categoria = cat3));
  v := pg_temp.executa('admin', adm, format('SELECT public.excluir_categoria(%L, NULL)', cat4));
  PERFORM pg_temp.registra('admin', 'categoria sem padrão (a tela não mostrou nenhum): excluída; com produtos: recusada (23503)', '|0|erro 23503',
    v || '|' || (SELECT count(*)::text FROM public.categories WHERE id = cat4) || '|'
    || pg_temp.executa('admin', adm, format('SELECT public.excluir_categoria(%L, NULL)', cat2)));

  -- 10. Piso sem padrões ----------------------------------------------------------------------------------------
  PERFORM pg_temp.registra('admin', 'piso sem padrões: O3 pela estrutura e no total', 'O3|O3|0|0',
    (SELECT (pz->>'piso_pela_estrutura') || '|' || (pz->>'piso') || '|' || (pz->>'padroes') || '|' || (pz->>'produtos_que_seguem') FROM (SELECT public.piso_de_reversao() pz) x));
END
$t$;
