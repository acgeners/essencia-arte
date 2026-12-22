-- Descrição do produto (migration 20261228000000) e os limites do bucket das
-- imagens (20261228000001). Roda com `pnpm test:db`, depois da base comum
-- (_harness.sql), numa transação desfeita no fim.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('de5c0000-0000-4000-8000-00000000de51', 'descricao-admin@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{}'),
  ('de5c0000-0000-4000-8000-00000000de52', 'descricao-cliente@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{}');
INSERT INTO public.categories (id, name, slug) VALUES ('de5c0000-0000-4000-8000-00000000de5a', 'Descrição', 'descricao-teste');
INSERT INTO public.products (id, category_id, name, base_price, personalizacao, situacao, images, descricao) VALUES
  ('de5c0000-0000-4000-8000-00000000de5b', 'de5c0000-0000-4000-8000-00000000de5a', 'Produto com descrição', 10,
   public.personalizacao_padrao(), 'publicado', ARRAY['data:image/svg+xml;base64,PHN2Zy8+'], 'Texto original.');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- A versão atual da configuração do produto (a edição a confere).
CREATE FUNCTION pg_temp.versao() RETURNS int LANGUAGE sql AS $f$
  SELECT (personalizacao->>'versao')::int FROM public.products WHERE id = 'de5c0000-0000-4000-8000-00000000de5b'
$f$;
CREATE FUNCTION pg_temp.dados(p_extra jsonb) RETURNS text LANGUAGE sql AS $f$
  SELECT (jsonb_build_object('name', 'Produto novo', 'base_price', 12, 'production_days_min', 3, 'production_days_max', 5,
          'category_id', 'de5c0000-0000-4000-8000-00000000de5a', 'images', '[]'::jsonb,
          'personalizacao', public.personalizacao_padrao()) || p_extra)::text
$f$;

-- Grava pelo salvar_produto e lê a descrição gravada (duas instruções: a leitura
-- vê a gravação). Roda com o papel e o JWT de quem chama (pg_temp.verifica).
CREATE FUNCTION pg_temp.salvar_e_ler(p_produto uuid, p_dados text, p_versao int) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE
  v_id uuid;
BEGIN
  v_id := public.salvar_produto(p_produto, p_dados::jsonb, '{}'::text[], p_versao);
  RETURN (SELECT '[' || descricao || ']' FROM public.products WHERE id = v_id);
END
$f$;

-- 1. A coluna -------------------------------------------------------------------------------
SELECT pg_temp.registra('estrutura', 'products.descricao: texto, obrigatório com padrão vazio', 'text|NO|''''::text',
  (SELECT data_type || '|' || is_nullable || '|' || column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'descricao'));
SELECT pg_temp.verifica('servidor', NULL, 'mais de 1.000 caracteres: recusado pela regra da coluna (23514)',
  $$UPDATE public.products SET descricao = repeat('a', 1001) WHERE id = 'de5c0000-0000-4000-8000-00000000de5b'$$, 'erro 23514');
SELECT pg_temp.verifica('servidor', NULL, '1.000 caracteres (contados como caracteres, não bytes): aceito',
  $$UPDATE public.products SET descricao = repeat('ã', 1000) WHERE id = 'de5c0000-0000-4000-8000-00000000de5b'$$, 'ok');

-- 2. salvar_produto --------------------------------------------------------------------------
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'criação com descrição: gravada',
  format($$SELECT pg_temp.salvar_e_ler(NULL, %L, NULL)$$, pg_temp.dados('{"descricao": "Caneta de resina com glitter."}')),
  '[Caneta de resina com glitter.]');
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'criação sem a chave: sem descrição (vazia)',
  format($$SELECT pg_temp.salvar_e_ler(NULL, %L, NULL)$$, pg_temp.dados('{}')),
  '[]');
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'edição com a chave: a descrição muda',
  format($$SELECT pg_temp.salvar_e_ler('de5c0000-0000-4000-8000-00000000de5b', '{"descricao": "Texto novo."}', %s)$$, pg_temp.versao()),
  '[Texto novo.]');
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'edição sem a chave (app anterior): a descrição gravada fica',
  format($$SELECT pg_temp.salvar_e_ler('de5c0000-0000-4000-8000-00000000de5b', '{"name": "Outro nome"}', %s)$$, pg_temp.versao()),
  '[Texto original.]');
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'descrição que não é texto: recusada (22023)',
  format($$SELECT public.salvar_produto('de5c0000-0000-4000-8000-00000000de5b', '{"descricao": 12}'::jsonb, '{}'::text[], %s)::text$$, pg_temp.versao()),
  'erro 22023');
SELECT pg_temp.verifica('admin', 'de5c0000-0000-4000-8000-00000000de51', 'descrição com mais de 1.000 caracteres: recusada antes de gravar (22023)',
  format($$SELECT public.salvar_produto('de5c0000-0000-4000-8000-00000000de5b', %L::jsonb, '{}'::text[], %s)::text$$,
         jsonb_build_object('descricao', repeat('a', 1001)), pg_temp.versao()),
  'erro 22023');
SELECT pg_temp.verifica('cliente', 'de5c0000-0000-4000-8000-00000000de52', 'cliente não grava a descrição (42501)',
  format($$SELECT public.salvar_produto('de5c0000-0000-4000-8000-00000000de5b', '{"descricao": "Invasão"}'::jsonb, '{}'::text[], %s)::text$$, pg_temp.versao()),
  'erro 42501');

-- 3. Leitura pela loja ------------------------------------------------------------------------
SELECT pg_temp.verifica('anon', NULL, 'visitante lê a descrição do produto publicado',
  $$SELECT descricao FROM public.products WHERE id = 'de5c0000-0000-4000-8000-00000000de5b'$$, 'Texto original.');

-- 4. Bucket das imagens ------------------------------------------------------------------------
SELECT pg_temp.registra('estrutura', 'bucket essencia_arte: só JPEG, PNG e WebP, até 5 MiB, público pelo endereço',
  '5242880|image/jpeg,image/png,image/webp|true',
  (SELECT file_size_limit::text || '|' || array_to_string(allowed_mime_types, ',') || '|' || public::text FROM storage.buckets WHERE id = 'essencia_arte'));
