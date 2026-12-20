-- Reversão de 20261224000000_limpeza_catalogo.sql (bloco F, etapa F4a).
--
-- Volta ao esquema do F3: products.option_ids (recalculada dos vínculos), o modo
-- antigo de salvar_produto, vincular_opcao, a configuração padrão automática no
-- INSERT, a cor da amostra opcional e o piso de reversão pelos dados. Os corpos
-- das funções são os de 20261223000000 (salvar_produto, alterar_vinculos_da_opcao)
-- e de 20261222000000 (vincular_opcao, a guarda da configuração e o piso).
--
-- Não há dado a perder: option_ids é derivada de product_options, e o resto são
-- funções e uma regra. Diferença de estrutura: a coluna volta no fim da tabela.
--
-- ANTES: nada a exigir do app (o do F3 funciona nos dois estados). Tudo numa
-- transação; as tabelas são travadas antes; ocupadas por mais de 5 s, nada muda.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- O F4b (20261225000000) vem por cima: sai antes (a pilha do bloco F é linear, e
-- o piso do F4a é o que cobre o F4b enquanto ele estiver aplicado).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261225000000') THEN
    RAISE EXCEPTION 'A migration do F4b (20261225000000) está aplicada: reverta-a antes (supabase/rollbacks/20261225000000_pedido_so_instantaneo_down.sql).';
  END IF;
END
$$;

LOCK TABLE public.products, public.options, public.product_options IN ACCESS EXCLUSIVE MODE;

-- products.option_ids, recalculada dos vínculos (como as funções do F3 a mantinham).
ALTER TABLE public.products ADD COLUMN option_ids uuid[] DEFAULT ARRAY[]::uuid[];
UPDATE public.products p
   SET option_ids = coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id)
                                FROM public.product_options po WHERE po.product_id = p.id), '{}');

ALTER TABLE public.options DROP CONSTRAINT options_cor_obrigatoria;

CREATE OR REPLACE FUNCTION public.products_personalizacao_guarda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_problemas text[];
  v_esperada int;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.personalizacao IS NULL THEN
    NEW.personalizacao := public.personalizacao_padrao();
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
    RETURN NEW;
  END IF;
  IF NEW.personalizacao IS NULL THEN
    RAISE EXCEPTION 'Produto sem configuração de personalização' USING ERRCODE = '23502';
  END IF;
  v_problemas := public.personalizacao_problemas(NEW.personalizacao);
  IF cardinality(v_problemas) > 0 THEN
    RAISE EXCEPTION 'Configuração de personalização inválida'
      USING ERRCODE = '23514', DETAIL = array_to_string(v_problemas, ' '), HINT = 'personalizacao_invalida';
  END IF;
  v_esperada := CASE WHEN TG_OP = 'UPDATE' AND OLD.personalizacao IS NOT NULL
                     THEN (OLD.personalizacao->>'versao')::int + 1 ELSE 1 END;
  IF (NEW.personalizacao->>'versao')::int <> v_esperada THEN
    RAISE EXCEPTION 'A versão da configuração tem de ser %', v_esperada
      USING ERRCODE = '23514', HINT = 'personalizacao_versao';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.products_personalizacao_guarda() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.salvar_produto(
  p_produto uuid,
  p_dados jsonb,
  p_tipos_editados text[],
  p_versao_esperada int DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_id uuid := p_produto;
  v_conjunto boolean;
  v_vinculos uuid[];
  v_adicionar uuid[];
  v_remover uuid[];
  v_versao int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera produtos' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_dados) k
                 WHERE k NOT IN ('name', 'base_price', 'production_days_min', 'production_days_max',
                                 'category_id', 'images', 'personalizacao',
                                 'vinculos', 'vinculos_adicionar', 'vinculos_remover'))
     OR (p_dados ? 'images' AND jsonb_typeof(p_dados->'images') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos' AND jsonb_typeof(p_dados->'vinculos') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_adicionar' AND jsonb_typeof(p_dados->'vinculos_adicionar') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_remover' AND jsonb_typeof(p_dados->'vinculos_remover') IS DISTINCT FROM 'array')
     -- Um modo só: o conjunto inteiro (app anterior ao F3) ou a diferença.
     OR (p_dados ? 'vinculos' AND (p_dados ? 'vinculos_adicionar' OR p_dados ? 'vinculos_remover'))
     OR p_tipos_editados IS NULL THEN
    RAISE EXCEPTION 'Dados do produto inválidos' USING ERRCODE = '22023';
  END IF;
  -- Ids que não são uuid ou repetidos entre marcar e desmarcar: recusados antes de qualquer trava.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_dados->'vinculos', '[]') || coalesce(p_dados->'vinculos_adicionar', '[]')
                                                || coalesce(p_dados->'vinculos_remover', '[]')) x
              WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR NOT public.personalizacao_uuid(x))
     OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_adicionar', '[]')) a
                  JOIN jsonb_array_elements_text(coalesce(p_dados->'vinculos_remover', '[]')) r ON a = r) THEN
    RAISE EXCEPTION 'Vínculos inválidos' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;
  v_conjunto := p_dados ? 'vinculos';

  -- A trava da versão do catálogo vem antes de qualquer outra (§17.2): todas as
  -- gravações do catálogo passam por aqui uma de cada vez, então a diferença é
  -- aplicada sobre os vínculos de agora, não sobre os que a tela leu.
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;

  -- Opção inexistente a vincular: recusa. A desvincular: nada a fazer (ignorada).
  -- Opção de um tipo que a tela não edita (ex.: embalagem, COE-34): ignorada.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos', '[]') || coalesce(p_dados->'vinculos_adicionar', '[]')) x
              WHERE NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = x::uuid)) THEN
    RAISE EXCEPTION 'Vínculo com opção inexistente' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_vinculos
    FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos', '[]')) x
    JOIN public.options o ON o.id = x::uuid AND o.type = ANY (p_tipos_editados);
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_adicionar
    FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_adicionar', '[]')) x
    JOIN public.options o ON o.id = x::uuid AND o.type = ANY (p_tipos_editados);
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_remover
    FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_remover', '[]')) x
    JOIN public.options o ON o.id = x::uuid AND o.type = ANY (p_tipos_editados);

  IF v_id IS NULL THEN
    INSERT INTO public.products (name, base_price, production_days_min, production_days_max, category_id, images, personalizacao)
    VALUES (p_dados->>'name', (p_dados->>'base_price')::numeric,
            (p_dados->>'production_days_min')::int, (p_dados->>'production_days_max')::int,
            (p_dados->>'category_id')::uuid,
            ARRAY(SELECT jsonb_array_elements_text(coalesce(p_dados->'images', '[]'))),
            p_dados->'personalizacao')
    RETURNING id INTO v_id;
  ELSE
    SELECT (p.personalizacao->>'versao')::int INTO v_versao
      FROM public.products p WHERE p.id = v_id FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
    END IF;
    IF p_versao_esperada IS NOT NULL AND v_versao IS DISTINCT FROM p_versao_esperada THEN
      RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de salvar'
        USING ERRCODE = 'EA009', DETAIL = v_versao::text, HINT = 'versao_personalizacao';
    END IF;
    -- Só as chaves enviadas mudam. A configuração: a enviada (com a versão + 1,
    -- conferida pelo gatilho) ou a atual com a versão + 1 (toda edição sobe a versão).
    UPDATE public.products p SET
      name = CASE WHEN p_dados ? 'name' THEN p_dados->>'name' ELSE p.name END,
      base_price = CASE WHEN p_dados ? 'base_price' THEN (p_dados->>'base_price')::numeric ELSE p.base_price END,
      production_days_min = CASE WHEN p_dados ? 'production_days_min' THEN (p_dados->>'production_days_min')::int ELSE p.production_days_min END,
      production_days_max = CASE WHEN p_dados ? 'production_days_max' THEN (p_dados->>'production_days_max')::int ELSE p.production_days_max END,
      category_id = CASE WHEN p_dados ? 'category_id' THEN (p_dados->>'category_id')::uuid ELSE p.category_id END,
      images = CASE WHEN p_dados ? 'images' THEN ARRAY(SELECT jsonb_array_elements_text(p_dados->'images')) ELSE p.images END,
      personalizacao = CASE WHEN p_dados ? 'personalizacao' THEN p_dados->'personalizacao'
                            ELSE jsonb_set(p.personalizacao, '{versao}', to_jsonb(v_versao + 1)) END
    WHERE p.id = v_id;
  END IF;

  IF v_conjunto THEN
    -- App anterior ao F3: o conjunto inteiro dos tipos editados.
    DELETE FROM public.product_options po
     USING public.options o
     WHERE po.product_id = v_id AND o.id = po.option_id
       AND o.type = ANY (p_tipos_editados) AND NOT (po.option_id = ANY (v_vinculos));
    v_adicionar := v_vinculos;
  ELSE
    DELETE FROM public.product_options po
     WHERE po.product_id = v_id AND po.option_id = ANY (v_remover);
  END IF;
  INSERT INTO public.product_options (product_id, option_id)
  SELECT v_id, v FROM unnest(v_adicionar) v
  ON CONFLICT DO NOTHING;
  -- option_ids (sai no F4) acompanha os vínculos.
  UPDATE public.products p
     SET option_ids = coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id)
                                  FROM public.product_options po WHERE po.product_id = v_id), '{}')
   WHERE p.id = v_id;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) TO authenticated;

CREATE OR REPLACE FUNCTION public.alterar_vinculos_da_opcao(p_opcao uuid, p_adicionar uuid[], p_remover uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera vínculos' USING ERRCODE = '42501';
  END IF;
  IF p_adicionar IS NULL OR p_remover IS NULL OR p_adicionar && p_remover THEN
    RAISE EXCEPTION 'Lista de produtos inválida' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  IF NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = p_opcao) THEN
    RAISE EXCEPTION 'Opção não encontrada' USING ERRCODE = 'P0002';
  END IF;
  -- Desvincular um produto em que a opção está numa condição: a chave diferida
  -- do índice recusa no fim da transação (23503), e nada muda.
  DELETE FROM public.product_options po
   WHERE po.option_id = p_opcao AND po.product_id = ANY (p_remover);
  -- Produto inexistente a vincular: a chave estrangeira recusa (23503).
  INSERT INTO public.product_options (product_id, option_id)
  SELECT DISTINCT p, p_opcao FROM unnest(p_adicionar) p
  ON CONFLICT DO NOTHING;
  UPDATE public.products p
     SET option_ids = coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id)
                                  FROM public.product_options po WHERE po.product_id = p.id), '{}')
   WHERE p.id = ANY (p_adicionar || p_remover);
END
$$;
REVOKE ALL ON FUNCTION public.alterar_vinculos_da_opcao(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.alterar_vinculos_da_opcao(uuid, uuid[], uuid[]) TO authenticated;

CREATE FUNCTION public.vincular_opcao(p_opcao uuid, p_produtos uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera vínculos' USING ERRCODE = '42501';
  END IF;
  IF p_produtos IS NULL THEN
    RAISE EXCEPTION 'Lista de produtos ausente' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  IF NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = p_opcao) THEN
    RAISE EXCEPTION 'Opção não encontrada' USING ERRCODE = 'P0002';
  END IF;
  DELETE FROM public.product_options po
   WHERE po.option_id = p_opcao AND NOT (po.product_id = ANY (p_produtos));
  INSERT INTO public.product_options (product_id, option_id)
  SELECT DISTINCT p, p_opcao FROM unnest(p_produtos) p
  ON CONFLICT DO NOTHING;
  UPDATE public.products p
     SET option_ids = coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id)
                                  FROM public.product_options po WHERE po.product_id = p.id), '{}')
   WHERE p.id IN (SELECT po.product_id FROM public.product_options po WHERE po.option_id = p_opcao)
      OR p.option_ids @> ARRAY[p_opcao];
END
$$;
REVOKE ALL ON FUNCTION public.vincular_opcao(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vincular_opcao(uuid, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.piso_de_reversao()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pedidos bigint;
  v_configuracoes bigint;
  -- Papel da requisição (PostgREST sempre o define). Sem ele, só a conexão
  -- direta do dono do banco (procedimento de publicação) consulta.
  v_papel text := nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role';
BEGIN
  IF NOT (public.is_admin() OR v_papel = 'service_role' OR (v_papel IS NULL AND session_user = 'postgres')) THEN
    RAISE EXCEPTION 'Só a administração consulta o piso de reversão' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_pedidos FROM public.order_items WHERE personalizacao IS NOT NULL;
  -- Pelo conteúdo, não pela versão (revisão dos PRs #71 a #73, achado 3): um app
  -- sem o motor (F2a ou antes) só reproduz a configuração inicial. Qualquer outra,
  -- criada já assim na versão 1 (como o F3 fará) ou editada, exige o F2b.
  SELECT count(*) INTO v_configuracoes FROM public.products WHERE NOT public.personalizacao_e_inicial(personalizacao);
  RETURN jsonb_build_object(
    'pedidos_com_instantaneo', v_pedidos,
    'configuracoes_proprias', v_configuracoes,
    'piso', CASE WHEN v_configuracoes > 0 THEN 'F2b' WHEN v_pedidos > 0 THEN 'F2a' ELSE 'qualquer' END);
END
$$;
REVOKE ALL ON FUNCTION public.piso_de_reversao() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.piso_de_reversao() TO authenticated, service_role;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261224000000';

COMMIT;
