-- Reversão de 20261223000000_painel_personalizacao.sql (bloco F, etapa F3).
--
-- Volta a salvar_produto do F1 (corpo copiado de 20261222000000_personalizacao.sql)
-- e retira alterar_vinculos_da_opcao. Não há dado a perder: a migration só troca
-- funções.
--
-- ANTES: o app no ar tem de ser anterior ao F3 (o F3 manda a diferença dos
-- vínculos e chama alterar_vinculos_da_opcao), e o F4a, revertido. Tudo numa transação.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- O F4a (20261224000000) troca as mesmas funções e tira option_ids: sai antes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261224000000') THEN
    RAISE EXCEPTION 'A migration do F4a (20261224000000) está aplicada: reverta-a antes (supabase/rollbacks/20261224000000_limpeza_catalogo_down.sql).';
  END IF;
END
$$;

DROP FUNCTION public.alterar_vinculos_da_opcao(uuid, uuid[], uuid[]);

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
  v_vinculos uuid[];
  v_versao int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera produtos' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_dados) k
                 WHERE k NOT IN ('name', 'base_price', 'production_days_min', 'production_days_max',
                                 'category_id', 'images', 'vinculos', 'personalizacao'))
     OR jsonb_typeof(p_dados->'vinculos') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_dados->'images') IS DISTINCT FROM 'array'
     OR p_tipos_editados IS NULL THEN
    RAISE EXCEPTION 'Dados do produto inválidos' USING ERRCODE = '22023';
  END IF;

  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;

  -- Opção inexistente: recusa. Opção de um tipo que o formulário não edita (ex.:
  -- embalagem vinda de um formulário antigo, COE-34): ignorada, nem criada nem
  -- apagada, como fazia o painel.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_dados->'vinculos') x
              WHERE NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id::text = x)) THEN
    RAISE EXCEPTION 'Vínculo com opção inexistente' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_vinculos
    FROM jsonb_array_elements_text(p_dados->'vinculos') x
    JOIN public.options o ON o.id::text = x AND o.type = ANY (p_tipos_editados);

  IF v_id IS NULL THEN
    INSERT INTO public.products (name, base_price, production_days_min, production_days_max, category_id, images, personalizacao)
    VALUES (p_dados->>'name', (p_dados->>'base_price')::numeric,
            (p_dados->>'production_days_min')::int, (p_dados->>'production_days_max')::int,
            (p_dados->>'category_id')::uuid,
            ARRAY(SELECT jsonb_array_elements_text(p_dados->'images')),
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
    UPDATE public.products p SET
      name = p_dados->>'name',
      base_price = (p_dados->>'base_price')::numeric,
      production_days_min = (p_dados->>'production_days_min')::int,
      production_days_max = (p_dados->>'production_days_max')::int,
      category_id = (p_dados->>'category_id')::uuid,
      images = ARRAY(SELECT jsonb_array_elements_text(p_dados->'images')),
      personalizacao = coalesce(p_dados->'personalizacao', p.personalizacao)
    WHERE p.id = v_id;
  END IF;

  DELETE FROM public.product_options po
   USING public.options o
   WHERE po.product_id = v_id AND o.id = po.option_id
     AND o.type = ANY (p_tipos_editados) AND NOT (po.option_id = ANY (v_vinculos));
  INSERT INTO public.product_options (product_id, option_id)
  SELECT v_id, v FROM unnest(v_vinculos) v
  ON CONFLICT DO NOTHING;
  -- option_ids (sai no F4) acompanha os vínculos, em vez de divergir (A2).
  UPDATE public.products p
     SET option_ids = coalesce((SELECT array_agg(po.option_id ORDER BY po.option_id)
                                  FROM public.product_options po WHERE po.product_id = v_id), '{}')
   WHERE p.id = v_id;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) TO authenticated;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261223000000';

COMMIT;
