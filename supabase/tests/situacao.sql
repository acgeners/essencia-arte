-- Testes da onda 3 (migration 20261226000000_situacao_do_produto): rascunho,
-- publicado e arquivado (docs/MELHORIAS-PAINEL.md §8).
--   - o produto novo nasce como rascunho; a situação só muda pela função própria,
--     com a situação e a versão que a tela conferiu (EA009 se outra tela mudou);
--   - as transições permitidas, também pela gravação direta (gatilho);
--   - produto publicado sempre com imagem (regra da tabela, para toda gravação);
--   - a loja (visitante e cliente) só lê os publicados e os vínculos deles; o
--     cliente lê também os produtos dos próprios pedidos; a administração lê tudo;
--   - a função de pedido recusa produto fora da loja, depois de reconhecer a
--     compra já registrada;
--   - a exclusão definitiva só de rascunho ou arquivado sem pedidos, só pela função;
--   - a fila das imagens descartadas (só a pasta do app) e o piso de reversão.
-- As corridas entre sessões estão em tests/concorrencia/situacao.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('7a7a7a7a-7a7a-47a7-87a7-7a7a7a7a7a7a', 'situacao-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Situação"}'),
  ('8b8b8b8b-8b8b-48b8-88b8-8b8b8b8b8b8b', 'situacao-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Situação"}'),
  ('9c9c9c9c-9c9c-49c9-89c9-9c9c9c9c9c9c', 'situacao-outro@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Outro Cliente"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos. Devolve o valor lido ou
-- 'erro SQLSTATE'; a dica (HINT) e o detalhe ficam em pg_temp.dica() e pg_temp.detalhe().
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

-- Endereços de imagem: o do Storage do app (pasta products/) e o de outra pasta.
CREATE FUNCTION pg_temp.url(p_caminho text) RETURNS text LANGUAGE sql AS $f$
  SELECT 'http://127.0.0.1:54321/storage/v1/object/public/essencia_arte/' || p_caminho
$f$;

CREATE FUNCTION pg_temp.hash_da_linha(p_linha text) RETURNS text LANGUAGE sql AS $f$
  SELECT encode(extensions.digest('linha:' || p_linha, 'sha256'), 'hex')
$f$;

-- Compra de uma peça (preço 20, sem campos) do produto, como o servidor (service
-- role), com o instantâneo e a versão do catálogo. Conteúdo fixo: repetir a
-- mesma linha com o mesmo conteúdo é a mesma compra (compra_existente).
CREATE FUNCTION pg_temp.compra(p_produto uuid, p_linha text, p_cliente uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  c text := pg_temp.codigo_teste();
  v_itens jsonb := pg_temp.instantaneos(jsonb_build_array(jsonb_build_object(
    'product_id', p_produto, 'price', 20, 'linha_hash', pg_temp.hash_da_linha(p_linha))));
BEGIN
  RETURN pg_temp.executa('servidor', NULL, format(
    'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, %L, 20, 0, 20, 10, 10, NULL, NULL, %L::jsonb, %L, %L, %L, %L%s)',
    'Teste situação', pg_temp.telefone_teste(), p_cliente, v_itens,
    encode(extensions.digest('conteudo:' || p_linha, 'sha256'), 'hex'),
    c, pg_temp.br_code(replace(c, '-', ''), 10), replace(c, '-', ''), pg_temp.com_versao()));
END
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '7a7a7a7a-7a7a-47a7-87a7-7a7a7a7a7a7a';
  cli CONSTANT uuid := '8b8b8b8b-8b8b-48b8-88b8-8b8b8b8b8b8b';
  outro CONSTANT uuid := '9c9c9c9c-9c9c-49c9-89c9-9c9c9c9c9c9c';
  cat uuid;
  cor uuid;
  img text := pg_temp.url('products/situacao-teste-capa.webp');
  pr uuid;     -- rascunho criado pela função de gravação
  pp uuid;     -- publicado
  pa uuid;     -- arquivado com pedido
  px uuid;     -- rascunho a excluir
  v text;
  ped text;
  ped2 text;
  ver int;
  cat_antes bigint;
  n_pedidos bigint;
  -- A fila de antes (outros testes deixam lápides de produtos excluídos): só o deste arquivo conta.
  fila_antes bigint := (SELECT count(*) FROM public.imagens_descartadas WHERE motivo = 'produto_excluido');
BEGIN
  SELECT id INTO cat FROM public.categories ORDER BY name LIMIT 1;
  SELECT id INTO cor FROM public.options WHERE type = 'color' AND is_active ORDER BY name LIMIT 1;

  -- 1. Estrutura e dados --------------------------------------------------------
  PERFORM pg_temp.registra('banco', 'situação: texto, obrigatória, padrão rascunho', 'text|NO|''rascunho''::text',
    (SELECT data_type || '|' || is_nullable || '|' || column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'situacao'));
  PERFORM pg_temp.registra('banco', 'nenhum produto publicado sem imagem (regra da tabela, validada)', '0|true',
    (SELECT count(*)::text FROM public.products WHERE situacao = 'publicado' AND NOT public.tem_imagem(images))
      || '|' || (SELECT convalidated::text FROM pg_constraint WHERE conname = 'products_publicado_com_imagem'));
  PERFORM pg_temp.registra('banco', 'imagem só com espaços não conta', 'false|false|true',
    public.tem_imagem(ARRAY['  '])::text || '|' || public.tem_imagem('{}')::text || '|' || public.tem_imagem(ARRAY['', 'x'])::text);

  -- 2. Criação: rascunho; a situação não vai pela gravação do produto -------------
  v := pg_temp.executa('admin', adm, format(
    'SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
    jsonb_build_object('name', 'Situação Rascunho', 'base_price', 20, 'production_days_min', 3, 'production_days_max', 5,
                       'category_id', cat, 'images', jsonb_build_array(img), 'personalizacao', public.personalizacao_padrao())));
  pr := v::uuid;
  PERFORM pg_temp.registra('admin', 'produto novo (salvar_produto) nasce como rascunho, mesmo com imagem', 'rascunho',
    (SELECT situacao FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('admin', 'salvar_produto não aceita a situação (só a função própria a muda)', 'erro 22023',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, ''{"situacao": "publicado"}''::jsonb, ''{}''::text[])', pr)));

  -- 3. Publicar pela função --------------------------------------------------------
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pr);
  PERFORM pg_temp.registra('visitante', 'visitante não muda a situação', 'erro 42501',
    pg_temp.executa('visitante', NULL, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', pr, ver)));
  PERFORM pg_temp.registra('cliente', 'cliente não muda a situação', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', pr, ver)));
  PERFORM pg_temp.registra('admin', 'versão diferente da conferida: EA009, nada muda', 'erro EA009|rascunho',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', pr, ver + 1))
      || '|' || (SELECT situacao FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('admin', 'situação diferente da conferida: EA009, nada muda', 'erro EA009|rascunho',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''arquivado'', ''rascunho'', %s)', pr, ver))
      || '|' || (SELECT situacao FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('admin', 'pedido sem mudança (de = para) ou situação desconhecida: 22023', 'erro 22023|erro 22023',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''rascunho'', %s)', pr, ver))
      || '|' || pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''oculto'', %s)', pr, ver)));
  PERFORM pg_temp.registra('admin', 'produto inexistente: P0002', 'erro P0002',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', 1)', gen_random_uuid())));
  cat_antes := (SELECT versao FROM public.catalogo_versao);
  PERFORM pg_temp.registra('admin', 'publicar com imagem e a versão conferida', 'publicado',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', pr, ver)));
  PERFORM pg_temp.registra('admin', 'publicado de fato', 'publicado', (SELECT situacao FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('admin', 'publicar sobe a versão do catálogo e a da configuração (registrada no histórico)', 'true|true|true',
    ((SELECT versao FROM public.catalogo_versao) > cat_antes)::text
      || '|' || ((SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pr) = ver + 1)::text
      || '|' || (EXISTS (SELECT 1 FROM public.personalizacao_historico WHERE produto = pr AND versao = ver + 1))::text);
  -- Uma tela aberta enquanto era rascunho (formulário ou editor, com a versão de antes) não grava no publicado.
  PERFORM pg_temp.registra('admin', 'tela aberta no rascunho salva depois da publicação: EA009, nada muda', 'erro EA009|Situação Rascunho',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, ''{"name": "Editado na tela velha"}''::jsonb, ''{}''::text[], %s)', pr, ver))
      || '|' || (SELECT name FROM public.products WHERE id = pr));
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pr);
  PERFORM pg_temp.registra('admin', 'publicado para rascunho: transição não permitida', 'erro 22023|transicao_invalida',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''publicado'', ''rascunho'', %s)', pr, ver))
      || '|' || pg_temp.dica());

  -- Sem imagem não publica (pela função e por qualquer gravação).
  px := pg_temp.executa('admin', adm, format(
    'SELECT public.salvar_produto(NULL, %L::jsonb, ''{}''::text[])',
    jsonb_build_object('name', 'Situação Sem Imagem', 'base_price', 15, 'production_days_min', 3, 'production_days_max', 5,
                       'category_id', cat, 'images', '[]'::jsonb, 'personalizacao', public.personalizacao_padrao())))::uuid;
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.registra('admin', 'publicar sem imagem: recusado (sem_imagem), continua rascunho', 'erro 22023|sem_imagem|rascunho',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''publicado'', %s)', px, ver))
      || '|' || pg_temp.dica() || '|' || (SELECT situacao FROM public.products WHERE id = px));
  PERFORM pg_temp.registra('admin', 'gravação direta: rascunho sem imagem para publicado, recusada pela regra da tabela', 'erro 23514',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET situacao = ''publicado'' WHERE id = %L', px)));
  PERFORM pg_temp.registra('admin', 'gravação direta: só espaços como imagem não publica', 'erro 23514',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET situacao = ''publicado'', images = ARRAY[''  ''] WHERE id = %L', px)));
  PERFORM pg_temp.registra('admin', 'inclusão direta já publicada e sem imagem: recusada', 'erro 23514',
    pg_temp.executa('admin', adm, format(
      'INSERT INTO public.products (category_id, name, base_price, personalizacao, situacao) VALUES (%L, ''Direto'', 10, %L::jsonb, ''publicado'')', cat, public.personalizacao_padrao())));

  -- Tirar a última imagem de um produto publicado: recusado; com outra, aceito.
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pr);
  PERFORM pg_temp.registra('admin', 'salvar_produto tirando a última imagem de um publicado: recusado (23514), nada muda', 'erro 23514|1',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, ''{"images": []}''::jsonb, ''{}''::text[], %s)', pr, ver))
      || '|' || (SELECT cardinality(images)::text FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('admin', 'trocar a imagem de um publicado (fica com uma): aceito', 'ok|1',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', pr,
           jsonb_build_object('images', jsonb_build_array(pg_temp.url('products/situacao-teste-nova.webp'))), ver)) = pr::text THEN 'ok' ELSE 'falhou' END
      || '|' || (SELECT cardinality(images)::text FROM public.products WHERE id = pr));
  PERFORM pg_temp.registra('banco', 'a imagem retirada (pasta do app) entra na fila das descartadas', 'retirada',
    (SELECT motivo FROM public.imagens_descartadas WHERE caminho = 'products/situacao-teste-capa.webp'));
  PERFORM pg_temp.registra('admin', 'gravação direta publicado para rascunho: transição não permitida', 'erro 22023|transicao_invalida',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET situacao = ''rascunho'' WHERE id = %L', pr)) || '|' || pg_temp.dica());

  -- 4. Arquivar e restaurar --------------------------------------------------------
  pp := pr;
  INSERT INTO public.products (category_id, name, base_price, personalizacao, images, situacao)
  VALUES (cat, 'Situação Arquivada', 20, public.personalizacao_padrao(), ARRAY[img], 'publicado') RETURNING id INTO pa;
  PERFORM pg_temp.registra('banco', 'outro produto passou a usar a imagem: ela sai da fila (referência compartilhada)', '0',
    (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho = 'products/situacao-teste-capa.webp'));
  ped := pg_temp.compra(pa, 'arquivado-1', cli);
  PERFORM pg_temp.registra('servidor', 'compra de produto publicado grava (controle)', 'true', (ped ~ '^[0-9a-f-]{36}$')::text);
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pa);
  PERFORM pg_temp.registra('admin', 'arquivar um publicado', 'arquivado',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''publicado'', ''arquivado'', %s)', pa, ver)));
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pa);
  PERFORM pg_temp.registra('admin', 'arquivado para publicado direto: transição não permitida', 'erro 22023|transicao_invalida',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''arquivado'', ''publicado'', %s)', pa, ver)) || '|' || pg_temp.dica());

  -- 5. Leitura: a loja só vê os publicados ---------------------------------------------
  PERFORM pg_temp.registra('visitante', 'visitante lê o publicado e não lê rascunho nem arquivado', '1|0|0',
    pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.products WHERE id = %L', pp)) || '|'
    || pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.products WHERE id = %L', px)) || '|'
    || pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.products WHERE id = %L', pa)));
  PERFORM pg_temp.registra('visitante', 'a lista pública não tem nenhum produto fora da loja', '0',
    pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.products WHERE situacao <> ''publicado'''));
  PERFORM pg_temp.registra('cliente', 'outro cliente (sem pedido) não lê rascunho nem arquivado', '0|0',
    pg_temp.executa('cliente', outro, format('SELECT count(*) FROM public.products WHERE id = %L', px)) || '|'
    || pg_temp.executa('cliente', outro, format('SELECT count(*) FROM public.products WHERE id = %L', pa)));
  PERFORM pg_temp.registra('cliente', 'o cliente não lê a linha do produto arquivado do próprio pedido (nem configuração, nem preço de agora)', '0|0',
    pg_temp.executa('cliente', cli, format('SELECT count(*) FROM public.products WHERE id = %L', pa)) || '|'
    || pg_temp.executa('cliente', cli, format('SELECT count(*) FROM public.products WHERE id = %L', px)));
  PERFORM pg_temp.registra('cliente', 'histórico do cliente: o item do pedido traz o contratado (nome no instantâneo)', 'Situação Arquivada',
    pg_temp.executa('cliente', cli, format('SELECT personalizacao->''produto''->>''nome'' FROM public.order_items WHERE order_id = %L', ped)));
  PERFORM pg_temp.registra('cliente', 'histórico do cliente: produtos_dos_meus_pedidos devolve só o id e o nome do arquivado', 'Situação Arquivada|produto,nome',
    pg_temp.executa('cliente', cli, format('SELECT nome FROM public.produtos_dos_meus_pedidos() WHERE produto = %L', pa)) || '|'
    || (SELECT string_agg(a, ',' ORDER BY n) FROM unnest((SELECT proargnames FROM pg_proc WHERE proname = 'produtos_dos_meus_pedidos')) WITH ORDINALITY AS t(a, n)));
  PERFORM pg_temp.registra('cliente', 'produtos_dos_meus_pedidos: outro cliente não vê o produto; visitante não chama', '0|erro 42501',
    pg_temp.executa('cliente', outro, format('SELECT count(*) FROM public.produtos_dos_meus_pedidos() WHERE produto = %L', pa)) || '|'
    || pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.produtos_dos_meus_pedidos()'));
  PERFORM pg_temp.registra('admin', 'a administração lê os três', '3',
    pg_temp.executa('admin', adm, format('SELECT count(*) FROM public.products WHERE id IN (%L, %L, %L)', pp, px, pa)));
  INSERT INTO public.product_options (product_id, option_id) VALUES (px, cor), (pp, cor) ON CONFLICT DO NOTHING;
  PERFORM pg_temp.registra('visitante', 'vínculos: o visitante lê os do publicado e não os do rascunho', '1|0',
    pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.product_options WHERE product_id = %L AND option_id = %L', pp, cor)) || '|'
    || pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.product_options WHERE product_id = %L', px)));
  PERFORM pg_temp.registra('admin', 'vínculos: a administração lê os do rascunho', '1',
    pg_temp.executa('admin', adm, format('SELECT count(*) FROM public.product_options WHERE product_id = %L', px)));
  PERFORM pg_temp.registra('visitante', 'acompanhamento do pedido (track_order) continua com o nome do arquivado', 'Situação Arquivada',
    pg_temp.executa('visitante', NULL, format('SELECT product_name FROM public.track_order(%L)',
      (SELECT code FROM public.orders WHERE id = ped::uuid))));

  -- 6. Pedido: produto fora da loja ----------------------------------------------------
  n_pedidos := (SELECT count(*) FROM public.orders);
  v := pg_temp.compra(px, 'rascunho-1');
  PERFORM pg_temp.registra('servidor', 'compra de rascunho: recusada (produto_indisponivel), com a linha no detalhe, sem gravar', 'erro 22023|produto_indisponivel|true|0',
    v || '|' || pg_temp.dica() || '|' || (pg_temp.detalhe() = pg_temp.hash_da_linha('rascunho-1'))::text
      || '|' || ((SELECT count(*) FROM public.orders) - n_pedidos)::text);
  v := pg_temp.compra(pa, 'arquivado-2');
  PERFORM pg_temp.registra('servidor', 'compra de arquivado (sacola antiga): recusada sem gravar', 'erro 22023|produto_indisponivel|0',
    v || '|' || pg_temp.dica() || '|' || ((SELECT count(*) FROM public.orders) - n_pedidos)::text);
  ped2 := pg_temp.compra(pa, 'arquivado-1', cli);
  PERFORM pg_temp.registra('servidor', 'a mesma compra já registrada continua reconhecida depois do arquivamento (mesmo pedido)', 'true',
    (ped2 = ped)::text);

  -- 7. Exclusão definitiva --------------------------------------------------------------
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.registra('visitante', 'visitante não exclui', 'erro 42501',
    pg_temp.executa('visitante', NULL, format('SELECT public.excluir_produto(%L, %s)', px, ver)));
  PERFORM pg_temp.registra('cliente', 'cliente não exclui', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.excluir_produto(%L, %s)', px, ver)));
  PERFORM pg_temp.registra('admin', 'exclusão direta pela API (sem a função): sem permissão', 'erro 42501|1',
    pg_temp.executa('admin', adm, format('DELETE FROM public.products WHERE id = %L', px))
      || '|' || (SELECT count(*)::text FROM public.products WHERE id = px));
  PERFORM pg_temp.registra('admin', 'excluir um publicado: recusado (arquivar_antes)', 'erro 22023|arquivar_antes',
    pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', pp,
      (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pp))) || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('admin', 'excluir um arquivado com pedido: recusado (produto_com_pedido), o produto fica', 'erro 23503|produto_com_pedido|1',
    pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', pa,
      (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pa))) || '|' || pg_temp.dica()
      || '|' || (SELECT count(*)::text FROM public.products WHERE id = pa));
  PERFORM pg_temp.registra('admin', 'excluir com a versão diferente da conferida: EA009', 'erro EA009',
    pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', px, ver + 1)));
  PERFORM pg_temp.registra('admin', 'excluir um rascunho sem pedido', 'ok',
    CASE WHEN pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', px, ver)) IN ('', 'null') THEN 'ok' ELSE 'falhou' END);
  PERFORM pg_temp.registra('admin', 'o rascunho excluído sai com os vínculos e o histórico da configuração', '0|0|0',
    (SELECT count(*)::text FROM public.products WHERE id = px)
      || '|' || (SELECT count(*)::text FROM public.product_options WHERE product_id = px)
      || '|' || (SELECT count(*)::text FROM public.personalizacao_historico WHERE produto = px));

  -- 8. Restaurar --------------------------------------------------------------------------
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pa);
  PERFORM pg_temp.registra('admin', 'restaurar um arquivado: volta como rascunho, fora da loja', 'rascunho|0',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''arquivado'', ''rascunho'', %s)', pa, ver))
      || '|' || pg_temp.executa('visitante', NULL, format('SELECT count(*) FROM public.products WHERE id = %L', pa)));
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = pa);
  PERFORM pg_temp.registra('admin', 'rascunho para arquivado: permitido', 'arquivado',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_situacao_produto(%L, ''rascunho'', ''arquivado'', %s)', pa, ver)));

  -- 9. Imagens descartadas (fila para a limpeza do Storage) -----------------------------
  PERFORM pg_temp.registra('banco', 'excluir um produto sem imagem não registra nada', '0',
    (SELECT (count(*) - fila_antes)::text FROM public.imagens_descartadas WHERE motivo = 'produto_excluido'));
  INSERT INTO public.products (category_id, name, base_price, personalizacao, images)
  VALUES (cat, 'Situação Imagens', 20, public.personalizacao_padrao(),
          ARRAY[pg_temp.url('products/situacao-a.webp'), pg_temp.url('Canetas/manual.jpeg'), 'https://exemplo.invalid/x.webp'])
  RETURNING id INTO px;
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, ''{"images": []}''::jsonb, ''{}''::text[], %s)', px, ver));
  PERFORM pg_temp.registra('banco', 'retirar imagens: só a da pasta do app entra na fila (nem a de outra pasta, nem a externa)', '1|0',
    (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho = 'products/situacao-a.webp' AND motivo = 'retirada')
      || '|' || (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho NOT LIKE 'products/%'));
  UPDATE public.products SET images = ARRAY[pg_temp.url('products/situacao-a.webp')] WHERE id = px;
  PERFORM pg_temp.registra('banco', 'voltar a usar a imagem tira o caminho da fila', '0',
    (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho = 'products/situacao-a.webp'));
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.executa('admin', adm, format('SELECT public.excluir_produto(%L, %s)', px, ver));
  PERFORM pg_temp.registra('banco', 'excluir o produto registra as imagens dele (produto_excluido)', 'produto_excluido',
    (SELECT motivo FROM public.imagens_descartadas WHERE caminho = 'products/situacao-a.webp'));
  PERFORM pg_temp.registra('visitante', 'a fila não é legível pelo visitante', 'erro 42501',
    pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.imagens_descartadas'));
  PERFORM pg_temp.registra('admin', 'nem pela administração logada (só o servidor a lê)', 'erro 42501',
    pg_temp.executa('admin', adm, 'SELECT count(*) FROM public.imagens_descartadas'));
  PERFORM pg_temp.registra('servidor', 'o servidor (service role) lê a fila', 'true',
    (pg_temp.executa('servidor', NULL, 'SELECT count(*) FROM public.imagens_descartadas')::int >= 1)::text);

  -- Reserva e lápide: nenhuma referência volta a um arquivo em remoção ou removido.
  INSERT INTO public.products (category_id, name, base_price, personalizacao, images)
  VALUES (cat, 'Situação Reserva', 20, public.personalizacao_padrao(), ARRAY[pg_temp.url('products/situacao-usada.webp')])
  RETURNING id INTO px;
  INSERT INTO public.imagens_descartadas (caminho, motivo) VALUES
    ('products/situacao-incerta.webp', 'envio_incerto'), ('products/situacao-usada.webp', 'retirada');
  PERFORM pg_temp.registra('admin', 'reservar: só o servidor chama (administração e visitante não)', 'erro 42501|erro 42501',
    pg_temp.executa('admin', adm, 'SELECT count(*) FROM public.reservar_imagens_para_remocao(100)') || '|'
    || pg_temp.executa('visitante', NULL, 'SELECT count(*) FROM public.reservar_imagens_para_remocao(100)'));
  v := pg_temp.executa('servidor', NULL, 'SELECT string_agg(caminho, '','' ORDER BY caminho) FROM public.reservar_imagens_para_remocao(100)');
  PERFORM pg_temp.registra('servidor', 'reservar: o que nenhum produto usa; nem o incerto, nem o usado por outro produto (este sai da fila)', 'products/situacao-a.webp|0|1',
    v || '|' || (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho = 'products/situacao-usada.webp')
      || '|' || (SELECT count(*)::text FROM public.imagens_descartadas WHERE caminho = 'products/situacao-incerta.webp' AND reservada_em IS NULL));
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.registra('admin', 'reservado: voltar a referenciar o arquivo é recusado (imagem_removida), nada muda', 'erro 22023|imagem_removida|1',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', px,
      jsonb_build_object('images', jsonb_build_array(pg_temp.url('products/situacao-a.webp'))), ver))
      || '|' || pg_temp.dica() || '|' || (SELECT cardinality(images)::text FROM public.products WHERE id = px));
  UPDATE public.imagens_descartadas SET removida_em = now() WHERE caminho = 'products/situacao-a.webp';
  PERFORM pg_temp.registra('admin', 'removido (lápide): a referência continua recusada, também pela gravação direta', 'erro 22023|imagem_removida',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET images = ARRAY[%L] WHERE id = %L', pg_temp.url('products/situacao-a.webp'), px))
      || '|' || pg_temp.dica());
  PERFORM pg_temp.registra('servidor', 'reservar de novo: a lápide e o incerto não voltam (nada reservado)', '0',
    pg_temp.executa('servidor', NULL, 'SELECT count(*) FROM public.reservar_imagens_para_remocao(100)'));

  -- Falha do Storage (resultado incerto): o servidor mantém a reserva e só registra a
  -- tentativa e o erro. A referência continua recusada, também durante a nova tentativa.
  INSERT INTO public.imagens_descartadas (caminho, motivo) VALUES ('products/situacao-falha.webp', 'retirada');
  PERFORM pg_temp.registra('servidor', 'falha do Storage: o caminho foi reservado', 'products/situacao-falha.webp',
    pg_temp.executa('servidor', NULL, 'SELECT string_agg(caminho, '','') FROM public.reservar_imagens_para_remocao(100)'));
  PERFORM pg_temp.executa('servidor', NULL,
    'UPDATE public.imagens_descartadas SET tentativas = tentativas + 1, ultimo_erro = ''storage: fetch failed'' WHERE caminho = ''products/situacao-falha.webp''');
  ver := (SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = px);
  PERFORM pg_temp.registra('admin', 'reserva mantida depois da falha: a referência continua recusada (imagem_removida)', 'erro 22023|imagem_removida|1|storage: fetch failed',
    pg_temp.executa('admin', adm, format('SELECT public.salvar_produto(%L, %L::jsonb, ''{}''::text[], %s)', px,
      jsonb_build_object('images', jsonb_build_array(pg_temp.url('products/situacao-falha.webp'))), ver))
      || '|' || pg_temp.dica()
      || '|' || (SELECT tentativas::text || '|' || ultimo_erro FROM public.imagens_descartadas WHERE caminho = 'products/situacao-falha.webp'));
  PERFORM pg_temp.registra('servidor', 'reserva recente (menos de 10 minutos) não é refeita', '0',
    pg_temp.executa('servidor', NULL, 'SELECT count(*) FROM public.reservar_imagens_para_remocao(100)'));
  UPDATE public.imagens_descartadas SET reservada_em = now() - interval '11 minutes' WHERE caminho = 'products/situacao-falha.webp';
  PERFORM pg_temp.registra('servidor', 'nova tentativa: a reserva parada há mais de 10 minutos é refeita', 'products/situacao-falha.webp',
    pg_temp.executa('servidor', NULL, 'SELECT string_agg(caminho, '','') FROM public.reservar_imagens_para_remocao(100)'));
  PERFORM pg_temp.registra('banco', 'refeita, a reserva continua (renovada, sem lápide)', 'reservada',
    (SELECT CASE WHEN reservada_em > now() - interval '1 minute' AND removida_em IS NULL THEN 'reservada' ELSE 'outra' END
       FROM public.imagens_descartadas WHERE caminho = 'products/situacao-falha.webp'));
  PERFORM pg_temp.registra('admin', 'durante a nova tentativa, a referência continua recusada', 'erro 22023|imagem_removida',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET images = ARRAY[%L] WHERE id = %L', pg_temp.url('products/situacao-falha.webp'), px))
      || '|' || pg_temp.dica());

  -- 10. Piso de reversão ----------------------------------------------------------------------
  PERFORM pg_temp.registra('admin', 'piso: O3 pela estrutura; pelos dados, O3 com produto fora da loja', 'O3|O3|O3|true',
    (SELECT (r->>'piso') || '|' || (r->>'piso_pela_estrutura') || '|' || (r->>'piso_pelos_dados') || '|'
            || ((r->>'produtos_nao_publicados')::int >= 1)::text
       FROM (SELECT public.piso_de_reversao() r) x));

  -- 11. Storage: a lista de arquivos não é pública -------------------------------------------
  PERFORM pg_temp.registra('banco', 'storage.objects com RLS e sem política: ninguém de fora lista o bucket', 'true|0',
    (SELECT relrowsecurity::text FROM pg_class WHERE oid = 'storage.objects'::regclass)
      || '|' || (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'));
END
$t$;
