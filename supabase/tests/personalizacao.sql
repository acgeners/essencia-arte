-- Testes do bloco F, etapa F1 (migration 20261222000000_personalizacao):
-- configuração por produto, índice de referências, versão do catálogo,
-- instantâneo no pedido, gravação atômica do painel e piso de reversão.
-- docs/PROPOSTA-PERSONALIZACAO.md §4, §5 e §17. Roda com `pnpm test:db`, depois
-- da base comum (_harness.sql), numa transação desfeita no fim.
--
-- A validação da configuração tem também os casos compartilhados com o validador
-- do app (tests/fixtures/personalizacao/, `pnpm test:personalizacao-paridade`);
-- as corridas entre sessões estão em tests/concorrencia/personalizacao.mjs.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES
  ('7a7a7a7a-7a7a-47a7-87a7-7a7a7a7a7a7a', 'personalizacao-admin@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email","role":"admin"}', '{"full_name":"Admin Personalização"}'),
  ('8b8b8b8b-8b8b-48b8-88b8-8b8b8b8b8b8b', 'personalizacao-cliente@teste.invalid', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"full_name":"Cliente Personalização"}');

-- Executa p_sql no papel indicado e MANTÉM os efeitos. Devolve o número de
-- linhas, o valor lido (SELECT de um valor) ou 'erro SQLSTATE'; a dica (HINT)
-- da recusa fica em pg_temp.dica() até a próxima chamada.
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
      CASE WHEN p_papel = 'servidor' THEN '{"role":"service_role"}'
           WHEN p_usuario IS NULL THEN '{"role":"anon"}'
           ELSE json_build_object('sub', p_usuario, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    EXECUTE format('SET LOCAL ROLE %I',
      CASE WHEN p_papel = 'servidor' THEN 'service_role'
           WHEN p_usuario IS NULL THEN 'anon'
           ELSE 'authenticated' END);
    IF p_sql ~* '^\s*select\s' THEN
      EXECUTE p_sql INTO v;
    ELSE
      EXECUTE p_sql;
      GET DIAGNOSTICS n = ROW_COUNT;
      v := n::text;
    END IF;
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

CREATE FUNCTION pg_temp.dica() RETURNS text LANGUAGE sql AS $f$
  SELECT current_setting('teste.dica', true)
$f$;

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

CREATE FUNCTION pg_temp.versao_catalogo() RETURNS bigint LANGUAGE sql AS $f$
  SELECT versao FROM public.catalogo_versao
$f$;

-- O instantâneo de uma peça: produto, versões e campos (cada campo com o preço
-- igual à soma das escolhas).
CREATE FUNCTION pg_temp.instantaneo(p_produto uuid, p_campos jsonb, p_versao bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object('v', 1, 'config_versao', (p.personalizacao->>'versao')::int,
           'catalogo_versao', coalesce(p_versao, pg_temp.versao_catalogo()),
           'produto', jsonb_build_object('id', p.id, 'nome', p.name, 'preco_base', p.base_price),
           'campos', p_campos)
    FROM public.products p WHERE p.id = p_produto
$f$;

-- Cria um pedido com itens no formato do instantâneo (servidor). Devolve o id ou 'erro SQLSTATE'.
CREATE FUNCTION pg_temp.pedido(p_itens jsonb, p_versao bigint, p_entrada numeric DEFAULT 10, p_conteudo text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v_args text := pg_temp.args_compra(p_entrada);
BEGIN
  IF p_conteudo IS NOT NULL THEN
    v_args := regexp_replace(v_args, '^, ''[0-9a-f]{64}''', format(', %L', p_conteudo));
  END IF;
  RETURN pg_temp.executa('servidor', NULL, format(
    'SELECT public.create_order_from_cart(%L, %L, NULL, NULL, NULL, 20, 0, 20, 10, 10, NULL, NULL, %L::jsonb%s, NULL, %s)',
    'Teste personalização', pg_temp.telefone_teste(), p_itens, v_args, coalesce(p_versao::text, 'NULL')));
END
$f$;

DO $t$
DECLARE
  adm CONSTANT uuid := '7a7a7a7a-7a7a-47a7-87a7-7a7a7a7a7a7a';
  cli CONSTANT uuid := '8b8b8b8b-8b8b-48b8-88b8-8b8b8b8b8b8b';
  prod uuid;
  prod2 uuid;
  cat uuid;
  mat uuid;
  cor uuid;
  glit uuid;
  envio uuid;
  emb uuid;
  v0 bigint;
  r text;
  doc jsonb;
  campo_lista uuid := gen_random_uuid();
  esc1 uuid := gen_random_uuid();
  esc2 uuid := gen_random_uuid();
  campo_nome uuid := gen_random_uuid();
  campos jsonb;
  item jsonb;
  pid uuid;
  conteudo text := encode(extensions.digest('conteudo-personalizacao', 'sha256'), 'hex');
  linha text := encode(extensions.digest('linha:personalizacao-repeticao', 'sha256'), 'hex');
  conteudo2 text := encode(extensions.digest('conteudo-personalizacao-removivel', 'sha256'), 'hex');
  linha2 text := encode(extensions.digest('linha:personalizacao-removivel', 'sha256'), 'hex');
  mat_rem uuid;
  item2 jsonb;
  pid2 uuid;
  n_pedidos bigint;
  prod_f3 uuid;
  modelo jsonb;
BEGIN
  SELECT id INTO prod FROM public.products ORDER BY name LIMIT 1;
  SELECT id INTO prod2 FROM public.products ORDER BY name OFFSET 1 LIMIT 1;
  SELECT category_id INTO cat FROM public.products WHERE id = prod;
  SELECT id INTO cor FROM public.options WHERE type = 'color' ORDER BY name LIMIT 1;
  SELECT id INTO glit FROM public.options WHERE type = 'glitter' ORDER BY name LIMIT 1;
  SELECT id INTO envio FROM public.options WHERE type = 'shipping' ORDER BY name LIMIT 1;
  SELECT id INTO emb FROM public.options WHERE type = 'packaging' ORDER BY name LIMIT 1;

  -- 1. Migração: configuração inicial uniforme --------------------------------
  PERFORM pg_temp.registra('banco', 'todo produto tem configuração formato 1, versão 1, com os 5 campos iniciais',
    (SELECT count(*)::text FROM public.products),
    (SELECT count(*)::text FROM public.products
      WHERE personalizacao->'formato' = '1' AND personalizacao->'versao' = '1'
        AND (SELECT array_agg(c->>'legado' ORDER BY n) FROM jsonb_array_elements(personalizacao->'campos') WITH ORDINALITY x(c, n))
            = ARRAY['cores', 'glitter', 'cor_tassel', 'nome', 'adicionais']));
  PERFORM pg_temp.registra('banco', 'a configuração inicial não cita nenhuma opção (nenhuma referência)', '0',
    (SELECT count(*)::text FROM public.personalizacao_referencias));
  PERFORM pg_temp.registra('banco', 'o histórico tem a versão 1 de cada produto',
    (SELECT count(*)::text FROM public.products),
    (SELECT count(*)::text FROM public.personalizacao_historico WHERE versao = 1));
  PERFORM pg_temp.registra('banco', 'cores e cores de tassel atuais têm cor_hex', '0',
    (SELECT count(*)::text FROM public.options WHERE type IN ('color', 'tassel_color') AND cor_hex IS NULL));
  -- Desde o F4a (20261224000000), o piso tem também a regra da estrutura: F3; desde a
  -- onda 3 (20261226000000), O3. Os produtos que este arquivo cria para a regra dos
  -- dados vão publicados (com imagem): um rascunho levaria o piso pelos dados à O3.
  PERFORM pg_temp.registra('banco', 'piso pelos dados logo depois da migração: qualquer versão; pela estrutura (onda 3): O3', 'qualquer|O3',
    (public.piso_de_reversao()->>'piso_pelos_dados') || '|' || (public.piso_de_reversao()->>'piso'));
  -- F4a: acabou a configuração padrão automática (C5): quem cria o produto manda a dele.
  BEGIN
    INSERT INTO public.products (category_id, name, base_price) VALUES (cat, 'Sem configuração', 10);
    r := 'aceito';
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'F4a: produto inserido sem configuração é recusado (23502)', 'erro 23502', r);
  INSERT INTO public.products (category_id, name, base_price, personalizacao, images, situacao)
    VALUES (cat, 'Produto F1 inicial', 10, public.personalizacao_padrao(), ARRAY['imagem-de-teste'], 'publicado')
    RETURNING (personalizacao->'campos'->0->>'rotulo') || '|' || (personalizacao->>'versao') INTO r;
  PERFORM pg_temp.registra('banco', 'produto inserido com a configuração inicial', 'Cores|1', r);
  -- D3 (vigente): a configuração vazia é válida. O F4a recusa só a ausência dela.
  INSERT INTO public.products (category_id, name, base_price, personalizacao)
    VALUES (cat, 'Produto F4a vazio', 10, jsonb_build_object('formato', 1, 'versao', 1, 'campos', '[]'::jsonb))
    RETURNING id INTO r;
  INSERT INTO public.products (category_id, name, base_price, personalizacao) VALUES (cat, 'Produto F4a esvaziado', 10, public.personalizacao_padrao());
  UPDATE public.products SET personalizacao = jsonb_build_object('formato', 1, 'versao', 2, 'campos', '[]'::jsonb)
   WHERE name = 'Produto F4a esvaziado';
  PERFORM pg_temp.registra('banco', 'D3 com o F4a: produto criado com a configuração vazia e outro esvaziado depois (versão 2) são aceitos; vazia não tem problema',
    '0|1|0|2|0',
    (SELECT jsonb_array_length(personalizacao->'campos') || '|' || (personalizacao->>'versao') FROM public.products WHERE id = r::uuid) || '|' ||
    (SELECT jsonb_array_length(personalizacao->'campos') || '|' || (personalizacao->>'versao') FROM public.products WHERE name = 'Produto F4a esvaziado') || '|' ||
    cardinality(public.personalizacao_problemas(jsonb_build_object('formato', 1, 'versao', 1, 'campos', '[]'::jsonb)))::text);
  DELETE FROM public.products WHERE id = r::uuid OR name = 'Produto F4a esvaziado';

  -- Piso de reversão pelo CONTEÚDO, não pela versão (revisão dos PRs #71 a #73, achado 3).
  PERFORM pg_temp.registra('banco', 'todo produto migrado (e o inserido com a inicial) tem a configuração inicial', '0',
    (SELECT count(*)::text FROM public.products WHERE NOT public.personalizacao_e_inicial(personalizacao)));
  SELECT personalizacao INTO modelo FROM public.products WHERE name = 'Produto F1 inicial';
  PERFORM pg_temp.registra('banco', 'inicial: ordem das chaves e escrita dos números (2 e 2.00) não contam; versão também não', 'true|true|true',
    public.personalizacao_e_inicial(jsonb_set(modelo, '{versao}', '7'))::text || '|' ||
    public.personalizacao_e_inicial(jsonb_set(modelo, '{campos,3,preco}', '2.00'::jsonb))::text || '|' ||
    public.personalizacao_e_inicial((SELECT jsonb_object_agg(k, v) FROM (SELECT k, v FROM jsonb_each(modelo) AS e(k, v) ORDER BY k DESC) o))::text);
  PERFORM pg_temp.registra('banco', 'não inicial: texto de ajuda, limite, condição em outro campo, campo a menos, nulo e não objeto', 'false|false|false|false|false|false',
    public.personalizacao_e_inicial(jsonb_set(modelo, '{campos,0,ajuda}', '"Escolha bem"'))::text || '|' ||
    public.personalizacao_e_inicial(jsonb_set(modelo, '{campos,3,limite}', '16'))::text || '|' ||
    public.personalizacao_e_inicial(jsonb_set(modelo, '{campos,2,condicao,campo}', modelo->'campos'->0->'id'))::text || '|' ||
    public.personalizacao_e_inicial(modelo #- '{campos,4}')::text || '|' ||
    public.personalizacao_e_inicial(NULL)::text || '|' ||
    public.personalizacao_e_inicial('[1]'::jsonb)::text);
  UPDATE public.products SET personalizacao = jsonb_set(personalizacao, '{versao}', '2') WHERE name = 'Produto F1 inicial';
  PERFORM pg_temp.registra('banco', 'editada e ainda igual à inicial (versão 2): o piso pelos dados continua "qualquer"', 'qualquer|0',
    (public.piso_de_reversao()->>'piso_pelos_dados') || '|' || (public.piso_de_reversao()->>'configuracoes_proprias'));
  -- Como o F3 fará: produto criado JÁ com outra configuração, na versão 1.
  INSERT INTO public.products (category_id, name, base_price, images, situacao, personalizacao) VALUES (cat, 'Produto F1 criado configurado', 10, ARRAY['imagem-de-teste'], 'publicado',
    jsonb_build_object('formato', 1, 'versao', 1, 'campos', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'tipo', 'texto', 'rotulo', 'Frase', 'obrigatorio', true, 'limite', 20, 'preco', 0, 'ativo', true))))
    RETURNING id INTO prod_f3;
  PERFORM pg_temp.registra('banco', 'produto criado já com configuração própria na versão 1: piso pelos dados F2b', '1|F2b|1',
    (SELECT personalizacao->>'versao' FROM public.products WHERE id = prod_f3) || '|' ||
    (public.piso_de_reversao()->>'piso_pelos_dados') || '|' || (public.piso_de_reversao()->>'configuracoes_proprias'));
  DELETE FROM public.products WHERE id = prod_f3;
  PERFORM pg_temp.registra('banco', 'sem ele, o piso pelos dados volta a "qualquer" (o piso final segue O3)', 'qualquer|O3',
    (public.piso_de_reversao()->>'piso_pelos_dados') || '|' || (public.piso_de_reversao()->>'piso'));

  -- 2. Versão do catálogo ----------------------------------------------------
  v0 := pg_temp.versao_catalogo();
  UPDATE public.products SET name = name WHERE id = prod;
  PERFORM pg_temp.registra('banco', 'mudar produto sobe a versão do catálogo', 'true', (pg_temp.versao_catalogo() > v0)::text);
  v0 := pg_temp.versao_catalogo();
  UPDATE public.options SET price = price WHERE id = cor;
  PERFORM pg_temp.registra('banco', 'mudar opção sobe a versão do catálogo', 'true', (pg_temp.versao_catalogo() > v0)::text);
  v0 := pg_temp.versao_catalogo();
  DELETE FROM public.product_options WHERE product_id = prod AND option_id = cor;
  INSERT INTO public.product_options (product_id, option_id) VALUES (prod, cor);
  PERFORM pg_temp.registra('banco', 'mudar vínculo sobe a versão do catálogo', 'true', (pg_temp.versao_catalogo() > v0)::text);
  v0 := pg_temp.versao_catalogo();
  UPDATE public.inventory SET quantity = quantity WHERE true;
  PERFORM pg_temp.registra('banco', 'ajustar estoque NÃO sobe a versão (já é conferido sob trava)', v0::text, pg_temp.versao_catalogo()::text);
  PERFORM pg_temp.registra('visitante', 'lê a versão do catálogo', v0::text,
    pg_temp.executa('visitante', NULL, 'SELECT versao::text FROM public.catalogo_versao'));
  PERFORM pg_temp.registra('admin', 'não muda a versão à mão', 'erro 42501',
    pg_temp.executa('admin', adm, 'UPDATE public.catalogo_versao SET versao = versao + 1'));
  PERFORM pg_temp.registra('banco', 'a linha da versão não se apaga', 'erro 42501',
    pg_temp.executa('servidor', NULL, 'DELETE FROM public.catalogo_versao'));

  -- 3. Validação da configuração (pelo gatilho) -------------------------------
  INSERT INTO public.options (type, name, price, is_tangible) VALUES ('material', 'Material F1', 1.50, true) RETURNING id INTO mat;
  INSERT INTO public.inventory (option_id, quantity) VALUES (mat, 5);
  campos := jsonb_build_array(
    jsonb_build_object('id', campo_nome, 'tipo', 'texto', 'rotulo', 'Nome', 'obrigatorio', true, 'limite', 10, 'preco', 2, 'ativo', true, 'legado', 'nome'),
    jsonb_build_object('id', campo_lista, 'tipo', 'escolha', 'rotulo', 'Acabamento', 'min', 0, 'max', null, 'ativo', true,
      'origem', jsonb_build_object('lista', jsonb_build_array(
        jsonb_build_object('id', esc1, 'rotulo', 'Com argola', 'material', mat, 'preco', 3, 'ativo', true),
        jsonb_build_object('id', esc2, 'material', mat, 'ativo', true,
          'condicao', jsonb_build_object('campo', campo_nome, 'operador', 'preenchido'))))));
  doc := jsonb_build_object('formato', 1, 'versao', 2, 'campos', campos);
  PERFORM pg_temp.registra('admin', 'configuração válida, com material repetido e condição, é gravada (versão 2)', '1',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = %L WHERE id = %L', doc, prod)));
  PERFORM pg_temp.registra('banco', 'o índice registra os 2 usos do material', '2',
    (SELECT count(*)::text FROM public.personalizacao_referencias WHERE produto = prod AND opcao = mat AND uso = 'material'));
  PERFORM pg_temp.registra('banco', 'o histórico guarda a versão 2', '1',
    (SELECT count(*)::text FROM public.personalizacao_historico WHERE produto = prod AND versao = 2));
  PERFORM pg_temp.registra('admin', 'versão fora da sequência é recusada', 'erro 23514',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = %L WHERE id = %L',
      jsonb_set(doc, '{versao}', '5'), prod)));
  PERFORM pg_temp.registra('admin', 'condição sobre campo POSTERIOR é recusada (sem ciclos)', 'erro 23514',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = %L WHERE id = %L',
      jsonb_build_object('formato', 1, 'versao', 3, 'campos', jsonb_build_array(
        campos->0 || jsonb_build_object('condicao', jsonb_build_object('campo', campo_lista, 'operador', 'preenchido')),
        campos->1)), prod)));
  PERFORM pg_temp.registra('banco', 'códigos: condição posterior, preço com 3 casas, limite 0, material de envio',
    'condicao_campo@0 limite@0 material@1.0 preco@0',
    (SELECT array_to_string(ARRAY(SELECT x FROM unnest(public.personalizacao_problemas(jsonb_build_object('formato', 1, 'versao', 1,
       'campos', jsonb_build_array(
         campos->0 || jsonb_build_object('limite', 0, 'preco', 1.005, 'condicao', jsonb_build_object('campo', campo_lista, 'operador', 'vazio')),
         jsonb_set(campos->1, '{origem,lista,0,material}', to_jsonb(envio::text)))))) x ORDER BY x), ' ')));
  PERFORM pg_temp.registra('banco', 'id repetido e formato desconhecido', 'formato id_repetido',
    (SELECT array_to_string(ARRAY(SELECT x FROM unnest(public.personalizacao_problemas(jsonb_build_object('formato', 2, 'versao', 1,
       'campos', jsonb_build_array(campos->0, jsonb_set(campos->1, '{id}', to_jsonb(campo_nome::text)))))) x ORDER BY x), ' ')));

  -- 4. Referências: opção usada não se exclui; condição sobre biblioteca não se desvincula
  PERFORM pg_temp.registra('admin', 'material usado na configuração não pode ser excluído', 'erro 23503',
    pg_temp.executa('admin', adm, format('DELETE FROM public.options WHERE id = %L', mat)));
  doc := jsonb_build_object('formato', 1, 'versao', 3, 'campos', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'tipo', 'escolha', 'rotulo', 'Glitter', 'min', 0, 'max', 1, 'ativo', true,
      'origem', jsonb_build_object('biblioteca', 'glitter')),
    jsonb_build_object('id', gen_random_uuid(), 'tipo', 'texto', 'rotulo', 'Frase', 'obrigatorio', false, 'limite', 30, 'preco', 0, 'ativo', true,
      'condicao', jsonb_build_object('campo', null, 'operador', 'inclui', 'escolhas', jsonb_build_array(glit)))));
  doc := jsonb_set(doc, '{campos,1,condicao,campo}', doc->'campos'->0->'id');
  INSERT INTO public.product_options (product_id, option_id) VALUES (prod, glit) ON CONFLICT DO NOTHING;
  PERFORM pg_temp.registra('admin', 'condição sobre escolha da biblioteca vinculada é gravada', '1',
    pg_temp.executa('admin', adm, format('UPDATE public.products SET personalizacao = %L WHERE id = %L', doc, prod)));
  PERFORM pg_temp.registra('banco', 'o índice registra a condição com o vínculo', '1',
    (SELECT count(*)::text FROM public.personalizacao_referencias WHERE produto = prod AND opcao = glit AND uso = 'condicao' AND vinculo_produto = prod));
  SET CONSTRAINTS public.personalizacao_referencias_vinculo_fkey IMMEDIATE;
  PERFORM pg_temp.registra('admin', 'desvincular a opção usada na condição é recusado', 'erro 23503',
    pg_temp.executa('admin', adm, format('DELETE FROM public.product_options WHERE product_id = %L AND option_id = %L', prod, glit)));
  PERFORM pg_temp.registra('admin', 'pela página de opções também (alterar_vinculos_da_opcao)', 'erro 23503',
    pg_temp.executa('admin', adm, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[%L]::uuid[])::text', glit, prod)));
  PERFORM pg_temp.registra('admin', 'desativar a opção usada continua permitido', '1',
    pg_temp.executa('admin', adm, format('UPDATE public.options SET is_active = false WHERE id = %L', glit)));
  SET CONSTRAINTS public.personalizacao_referencias_vinculo_fkey DEFERRED;

  -- Volta a uma configuração com o material (para os pedidos abaixo).
  UPDATE public.options SET is_active = true WHERE id = glit;
  doc := jsonb_build_object('formato', 1, 'versao', 4, 'campos', campos);
  UPDATE public.products SET personalizacao = doc WHERE id = prod;

  -- 5. Pedido com instantâneo -------------------------------------------------
  -- Nome (R$ 2) + duas escolhas com o MESMO material (R$ 3 e R$ 1,50, o preço do material).
  item := jsonb_build_object('product_id', prod,
    'personalizacao', pg_temp.instantaneo(prod, jsonb_build_array(
      jsonb_build_object('id', campo_nome, 'rotulo', 'Nome', 'tipo', 'texto', 'texto', 'Ana', 'preco', 2),
      jsonb_build_object('id', campo_lista, 'rotulo', 'Acabamento', 'tipo', 'escolha', 'preco', 4.5, 'escolhas', jsonb_build_array(
        jsonb_build_object('id', esc1, 'rotulo', 'Com argola', 'opcao', mat, 'preco', 3),
        jsonb_build_object('id', esc2, 'rotulo', 'Material F1', 'opcao', mat, 'preco', 1.5))))));
  item := item || jsonb_build_object('price', (SELECT base_price FROM public.products WHERE id = prod) + 6.5);

  PERFORM pg_temp.registra('servidor', 'sem a versão do catálogo, peça personalizada é recusada', 'erro 22023',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item)), NULL));
  PERFORM pg_temp.registra('servidor', 'versão do catálogo diferente: EA010, nada gravado', 'erro EA010',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item)), pg_temp.versao_catalogo() - 1));
  PERFORM pg_temp.registra('servidor', 'preço diferente da soma do instantâneo é recusado', 'erro 22023',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(jsonb_set(item, '{price}', to_jsonb((item->>'price')::numeric + 1)))), pg_temp.versao_catalogo()));
  PERFORM pg_temp.registra('servidor', 'instantâneo com campo fixo junto é recusado (estoque contaria duas vezes)', 'erro 22023',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item || jsonb_build_object('primary_color_id', cor))), pg_temp.versao_catalogo()));
  PERFORM pg_temp.registra('servidor', 'instantâneo de outro produto é recusado', 'erro 22023',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(jsonb_set(item, '{product_id}', to_jsonb(prod2::text)))), pg_temp.versao_catalogo()));
  r := pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(jsonb_set(item, '{personalizacao,campos,1,escolhas,0,opcao}', to_jsonb(gen_random_uuid()::text)))), pg_temp.versao_catalogo());
  PERFORM pg_temp.registra('servidor', 'material inexistente no instantâneo é recusado', 'erro 22023|material_indisponivel', r || '|' || pg_temp.dica());

  -- Materiais ATIVOS, sob a versão do catálogo (revisão dos PRs #71 a #73, achado 2).
  UPDATE public.options SET is_active = false WHERE id = mat;
  PERFORM pg_temp.registra('servidor', 'material desativado depois da validação: EA010 primeiro (o app valida de novo)', 'erro EA010',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item)), pg_temp.versao_catalogo() - 1));
  r := pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item)), pg_temp.versao_catalogo());
  PERFORM pg_temp.registra('servidor', 'material inativo com a versão atual (chamada direta ou defeito do app): recusado', 'erro 22023|material_indisponivel',
    r || '|' || pg_temp.dica());
  UPDATE public.options SET is_active = true WHERE id = mat;
  PERFORM pg_temp.registra('servidor', 'instantâneo malformado (texto com quebra de linha) é recusado', 'erro 22023',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(jsonb_set(item, '{personalizacao,campos,0,texto}', '"A\nB"'))), pg_temp.versao_catalogo()));
  -- §4.2 (COE-25): a MESMA escolha repetida no mesmo campo (o mesmo id, com o preço
  -- batendo) é recusada; as escolhas diferentes com o mesmo material (o item acima) não.
  n_pedidos := (SELECT count(*) FROM public.orders);
  r := pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(
         jsonb_set(jsonb_set(jsonb_set(item,
           '{personalizacao,campos,1,escolhas}', jsonb_build_array(item->'personalizacao'->'campos'->1->'escolhas'->0, item->'personalizacao'->'campos'->1->'escolhas'->0)),
           '{personalizacao,campos,1,preco}', '6'),
           '{price}', to_jsonb((SELECT base_price FROM public.products WHERE id = prod) + 8)))), pg_temp.versao_catalogo());
  PERFORM pg_temp.registra('servidor', 'a mesma escolha duas vezes no mesmo campo (preço batendo): recusada, nada gravado, material intacto',
    'erro 22023|personalizacao_invalida|0|' || (SELECT quantity FROM public.inventory WHERE option_id = mat),
    r || '|' || pg_temp.dica() || '|' || ((SELECT count(*) FROM public.orders) - n_pedidos) || '|' || (SELECT quantity FROM public.inventory WHERE option_id = mat));

  UPDATE public.inventory SET quantity = 1 WHERE option_id = mat;
  PERFORM pg_temp.registra('servidor', 'material repetido conta 2 unidades: com 1 em estoque, EA002', 'erro EA002',
    pg_temp.pedido(pg_temp.com_linhas(jsonb_build_array(item)), pg_temp.versao_catalogo()));
  UPDATE public.inventory SET quantity = 5 WHERE option_id = mat;

  item := item || jsonb_build_object('linha_hash', linha);
  r := pg_temp.pedido(jsonb_build_array(item), pg_temp.versao_catalogo(), 10, conteudo);
  PERFORM pg_temp.registra('servidor', 'pedido com instantâneo é gravado', 'true', (r ~ '^[0-9a-f-]{36}$')::text);
  pid := CASE WHEN r ~ '^[0-9a-f-]{36}$' THEN r::uuid END;
  PERFORM pg_temp.registra('banco', 'reserva e baixa contam o material repetido (2 de 5)', '2|3',
    (SELECT (estoque_reservado->>mat::text) FROM public.orders WHERE id = pid) || '|' || (SELECT quantity FROM public.inventory WHERE option_id = mat));
  PERFORM pg_temp.registra('banco', 'o item guarda o instantâneo e nenhum campo fixo', 'Ana|true',
    (SELECT (personalizacao->'campos'->0->>'texto') || '|' || (primary_color_id IS NULL AND personalization_name IS NULL)::text
       FROM public.order_items WHERE order_id = pid));
  PERFORM pg_temp.registra('admin', 'o instantâneo não se altera depois', 'erro 42501',
    pg_temp.executa('admin', adm, format($$UPDATE public.order_items SET personalizacao = jsonb_set(personalizacao, '{produto,nome}', '"Outro"') WHERE order_id = %L$$, pid)));

  -- A repetição da mesma compra é reconhecida mesmo com o catálogo mudado (§4.5).
  UPDATE public.products SET name = 'Produto renomeado depois do pedido' WHERE id = prod;
  PERFORM pg_temp.registra('servidor', 'repetição com o catálogo mudado devolve o mesmo pedido (sem EA010)', pid::text,
    pg_temp.pedido(jsonb_build_array(item), pg_temp.versao_catalogo() - 1, 10, conteudo));
  -- Achado 2: a repetição vem antes da conferência dos materiais.
  UPDATE public.options SET is_active = false WHERE id = mat;
  PERFORM pg_temp.registra('servidor', 'repetição com o material desativado depois devolve o mesmo pedido', pid::text,
    pg_temp.pedido(jsonb_build_array(item), pg_temp.versao_catalogo(), 10, conteudo));
  UPDATE public.options SET is_active = true WHERE id = mat;
  -- Material só do pedido (nenhuma configuração o usa: pode ser excluído; o instantâneo é autossuficiente).
  INSERT INTO public.options (type, name, price, is_tangible) VALUES ('material', 'Material removível F1', 1, true) RETURNING id INTO mat_rem;
  INSERT INTO public.inventory (option_id, quantity) VALUES (mat_rem, 3);
  item2 := jsonb_build_object('product_id', prod, 'linha_hash', linha2,
    'personalizacao', pg_temp.instantaneo(prod, jsonb_build_array(
      jsonb_build_object('id', campo_lista, 'rotulo', 'Acabamento', 'tipo', 'escolha', 'preco', 1, 'escolhas', jsonb_build_array(
        jsonb_build_object('id', esc1, 'rotulo', 'Removível', 'opcao', mat_rem, 'preco', 1))))));
  item2 := item2 || jsonb_build_object('price', (SELECT base_price FROM public.products WHERE id = prod) + 1);
  r := pg_temp.pedido(jsonb_build_array(item2), pg_temp.versao_catalogo(), 10, conteudo2);
  pid2 := CASE WHEN r ~ '^[0-9a-f-]{36}$' THEN r::uuid END;
  DELETE FROM public.options WHERE id = mat_rem;
  r := pg_temp.pedido(jsonb_build_array(item2), pg_temp.versao_catalogo(), 10, conteudo2);
  PERFORM pg_temp.registra('servidor', 'repetição com o material EXCLUÍDO depois devolve o mesmo pedido (antes da correção: material inexistente)',
    'gravado e reconhecido', CASE WHEN pid2 IS NULL THEN 'não gravado' WHEN r = pid2::text THEN 'gravado e reconhecido' ELSE r || ' ' || pg_temp.dica() END);

  PERFORM pg_temp.registra('visitante', 'o acompanhamento mostra o nome contratado, não o renomeado', 'false',
    pg_temp.executa('visitante', NULL, format($$SELECT (product_name LIKE 'Produto renomeado%%')::text FROM public.track_order(%L)$$,
      (SELECT code FROM public.orders WHERE id = pid))));

  PERFORM pg_temp.registra('banco', 'piso pelos dados com pedido com instantâneo e configuração alterada: F2b', 'F2b',
    public.piso_de_reversao()->>'piso_pelos_dados');
  PERFORM pg_temp.registra('cliente', 'cliente não consulta o piso', 'erro 42501',
    pg_temp.executa('cliente', cli, 'SELECT public.piso_de_reversao()::text'));

  -- Cancelamento devolve as 2 unidades.
  UPDATE public.orders SET status = 'cancelled' WHERE id = pid;
  PERFORM pg_temp.registra('banco', 'cancelamento devolve as 2 unidades do material', '5',
    (SELECT quantity::text FROM public.inventory WHERE option_id = mat));

  -- 6. Gravação atômica do painel ---------------------------------------------
  PERFORM pg_temp.registra('cliente', 'cliente não usa salvar_produto', 'erro 42501',
    pg_temp.executa('cliente', cli, format($$SELECT public.salvar_produto(NULL, %L::jsonb, ARRAY['color'])::text$$,
      jsonb_build_object('name', 'X', 'base_price', 10, 'production_days_min', 3, 'production_days_max', 5,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos_adicionar', '[]'::jsonb))));
  -- F4a: sem a configuração, a criação é recusada (acabou a padrão automática).
  PERFORM pg_temp.registra('admin', 'F4a: criar produto sem a configuração é recusado (23502), nada é criado', 'erro 23502|0',
    pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(NULL, %L::jsonb, ARRAY['color', 'glitter'])::text$$,
      jsonb_build_object('name', 'Produto F2a sem configuração', 'base_price', 15, 'production_days_min', 3, 'production_days_max', 5,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos_adicionar', jsonb_build_array(cor, glit)))) || '|' ||
    (SELECT count(*)::text FROM public.products WHERE name = 'Produto F2a sem configuração'));
  r := pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(NULL, %L::jsonb, ARRAY['color', 'glitter'])::text$$,
      jsonb_build_object('name', 'Produto F2a', 'base_price', 15, 'production_days_min', 3, 'production_days_max', 5,
        'category_id', cat, 'images', '[]'::jsonb, 'personalizacao', public.personalizacao_padrao(),
        'vinculos_adicionar', jsonb_build_array(cor, glit))));
  pid := CASE WHEN r ~ '^[0-9a-f-]{36}$' THEN r::uuid END;
  PERFORM pg_temp.registra('admin', 'cria produto com vínculos e a configuração inicial numa gravação', '2|1',
    (SELECT count(*) FROM public.product_options WHERE product_id = pid)::text || '|'
    || (SELECT personalizacao->>'versao' FROM public.products WHERE id = pid));
  INSERT INTO public.product_options (product_id, option_id) VALUES (pid, emb);
  r := pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(%L, %L::jsonb, ARRAY['color', 'glitter'])::text$$, pid,
      jsonb_build_object('name', 'Produto F2a editado', 'base_price', 16, 'production_days_min', 3, 'production_days_max', 6,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos_remover', jsonb_build_array(glit))));
  -- F3 (migration 20261223000000): toda edição sobe a versão da configuração (1 → 2).
  PERFORM pg_temp.registra('admin', 'editar troca os vínculos editados e preserva os de fora do formulário (embalagem); a versão sobe (F3)',
    'Produto F2a editado|true|false|2',
    (SELECT name FROM public.products WHERE id = pid) || '|'
    || EXISTS (SELECT 1 FROM public.product_options WHERE product_id = pid AND option_id = emb)::text || '|'
    || EXISTS (SELECT 1 FROM public.product_options WHERE product_id = pid AND option_id = glit)::text || '|'
    || (SELECT personalizacao->>'versao' FROM public.products WHERE id = pid));
  r := pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(%L, %L::jsonb, ARRAY['color'])::text$$, pid,
      jsonb_build_object('name', 'Produto F2a editado', 'base_price', 16, 'production_days_min', 3, 'production_days_max', 6,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos_adicionar', jsonb_build_array(glit, emb))));
  PERFORM pg_temp.registra('admin', 'vínculo de tipo fora do formulário (ex.: embalagem antiga) é ignorado: nem criado nem apagado', 'false|true|2',
    EXISTS (SELECT 1 FROM public.product_options WHERE product_id = pid AND option_id = glit)::text
    || '|' || EXISTS (SELECT 1 FROM public.product_options WHERE product_id = pid AND option_id = emb)::text
    || '|' || (SELECT count(*) FROM public.product_options WHERE product_id = pid)::text);
  PERFORM pg_temp.registra('admin', 'vínculo com opção inexistente: recusa e nada muda', 'erro 22023|Produto F2a editado|2',
    pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(%L, %L::jsonb, ARRAY['color'])::text$$, pid,
      jsonb_build_object('name', 'Não deveria gravar', 'base_price', 16, 'production_days_min', 3, 'production_days_max', 6,
        'category_id', cat, 'images', '[]'::jsonb, 'vinculos_adicionar', jsonb_build_array(gen_random_uuid()))))
    || '|' || (SELECT name FROM public.products WHERE id = pid)
    || '|' || (SELECT count(*) FROM public.product_options WHERE product_id = pid)::text);
  doc := (SELECT personalizacao FROM public.products WHERE id = pid);
  PERFORM pg_temp.registra('admin', 'versão esperada diferente da gravada: EA009', 'erro EA009',
    pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(%L, %L::jsonb, ARRAY['color'], 7)::text$$, pid,
      jsonb_build_object('name', 'Produto F2a editado', 'base_price', 16, 'production_days_min', 3, 'production_days_max', 6,
        'category_id', cat, 'images', '[]'::jsonb,
        'personalizacao', jsonb_set(doc, '{versao}', '2')))));
  -- A versão esperada é a atual (desde o F3, cada edição acima já a subiu).
  r := pg_temp.executa('admin', adm, format($$SELECT public.salvar_produto(%L, %L::jsonb, ARRAY['color'], %s)::text$$, pid,
      jsonb_build_object('name', 'Produto F2a editado', 'base_price', 16, 'production_days_min', 3, 'production_days_max', 6,
        'category_id', cat, 'images', '[]'::jsonb,
        'personalizacao', jsonb_set(doc, '{versao}', to_jsonb((doc->>'versao')::int + 1))), (doc->>'versao')::int));
  PERFORM pg_temp.registra('admin', 'versão esperada certa: grava a configuração (versão atual + 1) e o histórico (uma versão por gravação)',
    pid::text || '|' || ((doc->>'versao')::int + 1) || '|' || ((doc->>'versao')::int + 1),
    r || '|' || (SELECT personalizacao->>'versao' FROM public.products WHERE id = pid)
      || '|' || (SELECT count(*) FROM public.personalizacao_historico WHERE produto = pid)::text);

  -- F4a: vincular_opcao (o conjunto inteiro dos produtos de uma opção) e products.option_ids saíram.
  PERFORM pg_temp.registra('banco', 'F4a: vincular_opcao e products.option_ids não existem mais', '0|0',
    (SELECT count(*)::text FROM pg_proc WHERE proname = 'vincular_opcao') || '|' ||
    (SELECT count(*)::text FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'option_ids'));
  PERFORM pg_temp.registra('cliente', 'cliente não usa alterar_vinculos_da_opcao', 'erro 42501',
    pg_temp.executa('cliente', cli, format('SELECT public.alterar_vinculos_da_opcao(%L, ARRAY[]::uuid[], ARRAY[]::uuid[])::text', cor)));
  -- F4a: cor da amostra obrigatória nas cores e cores do tassel; nas outras, opcional.
  PERFORM pg_temp.registra('admin', 'F4a: cor ou cor do tassel sem amostra recusada (23514); adicional sem amostra aceito; tirar a amostra de uma cor, recusado',
    'erro 23514|erro 23514|1|erro 23514',
    pg_temp.executa('admin', adm, $$INSERT INTO public.options (type, name, price) VALUES ('color', 'Cor F4a sem amostra', 0)$$) || '|' ||
    pg_temp.executa('admin', adm, $$INSERT INTO public.options (type, name, price) VALUES ('tassel_color', 'Tassel F4a sem amostra', 0)$$) || '|' ||
    pg_temp.executa('admin', adm, $$INSERT INTO public.options (type, name, price) VALUES ('extra', 'Adicional F4a sem amostra', 0)$$) || '|' ||
    pg_temp.executa('admin', adm, format('UPDATE public.options SET cor_hex = NULL WHERE id = %L', cor)));

  -- 7. Permissões das tabelas auxiliares --------------------------------------
  PERFORM pg_temp.registra('visitante', 'não lê o índice de referências', 'erro 42501',
    pg_temp.executa('visitante', NULL, 'SELECT count(*)::text FROM public.personalizacao_referencias'));
  PERFORM pg_temp.registra('cliente', 'não vê o histórico (0 linhas)', '0',
    pg_temp.executa('cliente', cli, 'SELECT count(*)::text FROM public.personalizacao_historico'));
  PERFORM pg_temp.registra('admin', 'vê o histórico', 'true',
    (pg_temp.executa('admin', adm, 'SELECT count(*)::text FROM public.personalizacao_historico')::int > 0)::text);
  PERFORM pg_temp.registra('admin', 'não escreve no índice à mão', 'erro 42501',
    pg_temp.executa('admin', adm, format($$INSERT INTO public.personalizacao_referencias (produto, opcao, uso, campo) VALUES (%L, %L, 'material', %L)$$,
      prod, mat, gen_random_uuid())));
  PERFORM pg_temp.registra('admin', 'não apaga o histórico à mão', 'erro 42501',
    pg_temp.executa('admin', adm, 'DELETE FROM public.personalizacao_historico'));
  PERFORM pg_temp.registra('servidor', 'service role não chama a validação interna', 'erro 42501',
    pg_temp.executa('servidor', NULL, $$SELECT public.personalizacao_problemas('{}'::jsonb)::text$$));
  PERFORM pg_temp.registra('admin', 'nem a administração chama o modelo e a comparação com a inicial (só o piso, por dentro)', 'erro 42501|erro 42501',
    pg_temp.executa('admin', adm, $$SELECT public.personalizacao_modelo(ARRAY['a'])::text$$) || '|' ||
    pg_temp.executa('admin', adm, $$SELECT public.personalizacao_e_inicial('{}'::jsonb)::text$$));
END
$t$;
