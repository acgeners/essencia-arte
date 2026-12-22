-- Reversão de 20261228000000_descricao_do_produto.sql.
--
-- Volta ao esquema da onda 4: salvar_produto idêntica à de 20261227000000 e sem a
-- coluna products.descricao. A revogação do SEC-12 (handle_new_user) fica: nenhum
-- app anterior precisa executar a função de gatilho.
--
-- Com descrição gravada, a reversão é recusada até a sessão declarar que as
-- descrições foram exportadas (backup): SET essencia.descricoes_exportadas = 'sim'.
--
-- ANTES: o app de volta ao anterior (o desta versão lê e grava a coluna). Tudo
-- numa transação; a tabela é travada antes; ocupada por mais de 5 s, nada muda.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.products IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE descricao <> '')
     AND coalesce(current_setting('essencia.descricoes_exportadas', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há produtos com descrição: exporte-as e declare SET essencia.descricoes_exportadas = ''sim'' antes de reverter';
  END IF;
END
$$;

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
  v_adicionar uuid[];
  v_remover uuid[];
  v_versao int;
  v_padrao jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera produtos' USING ERRCODE = '42501';
  END IF;
  -- O conjunto inteiro dos vínculos (app anterior ao F3) não é mais aceito (F4a).
  IF jsonb_typeof(p_dados) = 'object' AND p_dados ? 'vinculos' THEN
    RAISE EXCEPTION 'Os vínculos vão como diferença (vinculos_adicionar e vinculos_remover): o site foi atualizado. Recarregue a página.'
      USING ERRCODE = '22023', HINT = 'modo_antigo';
  END IF;
  IF jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_dados) k
                 WHERE k NOT IN ('name', 'base_price', 'production_days_min', 'production_days_max',
                                 'category_id', 'images', 'personalizacao',
                                 'vinculos_adicionar', 'vinculos_remover', 'seguir_padrao'))
     OR (p_dados ? 'images' AND jsonb_typeof(p_dados->'images') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_adicionar' AND jsonb_typeof(p_dados->'vinculos_adicionar') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_remover' AND jsonb_typeof(p_dados->'vinculos_remover') IS DISTINCT FROM 'array')
     OR p_tipos_editados IS NULL THEN
    RAISE EXCEPTION 'Dados do produto inválidos' USING ERRCODE = '22023';
  END IF;
  -- Onda 4: seguir o padrão só na criação, com a versão do padrão que a tela mostrou,
  -- e sem personalização nem vínculos próprios (vêm do padrão).
  IF p_dados ? 'seguir_padrao' AND (p_produto IS NOT NULL OR jsonb_typeof(p_dados->'seguir_padrao') IS DISTINCT FROM 'number'
       OR p_dados ? 'personalizacao' OR p_dados ? 'vinculos_adicionar' OR p_dados ? 'vinculos_remover') THEN
    RAISE EXCEPTION 'Seguir o padrão só na criação, sem personalização nem vínculos próprios' USING ERRCODE = '22023', HINT = 'seguir_padrao_invalido';
  END IF;
  -- Ids que não são uuid ou repetidos entre marcar e desmarcar: recusados antes de qualquer trava.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_dados->'vinculos_adicionar', '[]') || coalesce(p_dados->'vinculos_remover', '[]')) x
              WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR NOT public.personalizacao_uuid(x))
     OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_adicionar', '[]')) a
                  JOIN jsonb_array_elements_text(coalesce(p_dados->'vinculos_remover', '[]')) r ON a = r) THEN
    RAISE EXCEPTION 'Vínculos inválidos' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;

  -- A trava da versão do catálogo vem antes de qualquer outra (§17.2): todas as
  -- gravações do catálogo passam por aqui uma de cada vez, então a diferença é
  -- aplicada sobre os vínculos de agora, não sobre os que a tela leu.
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;

  -- Opção inexistente a vincular: recusa. A desvincular: nada a fazer (ignorada).
  -- Opção de um tipo que a tela não edita (ex.: embalagem, COE-34): ignorada.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_adicionar', '[]')) x
              WHERE NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = x::uuid)) THEN
    RAISE EXCEPTION 'Vínculo com opção inexistente' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_adicionar
    FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_adicionar', '[]')) x
    JOIN public.options o ON o.id = x::uuid AND o.type = ANY (p_tipos_editados);
  SELECT coalesce(array_agg(DISTINCT o.id), '{}') INTO v_remover
    FROM jsonb_array_elements_text(coalesce(p_dados->'vinculos_remover', '[]')) x
    JOIN public.options o ON o.id = x::uuid AND o.type = ANY (p_tipos_editados);

  IF v_id IS NULL THEN
    IF p_dados ? 'seguir_padrao' THEN
      SELECT pp.personalizacao INTO v_padrao FROM public.padroes_personalizacao pp
       WHERE pp.categoria = (p_dados->>'category_id')::uuid;
      IF NOT FOUND OR (v_padrao->>'versao')::int IS DISTINCT FROM (p_dados->>'seguir_padrao')::int THEN
        RAISE EXCEPTION 'O padrão da categoria mudou depois que a tela foi aberta; recarregue antes de salvar'
          USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
      END IF;
    END IF;
    INSERT INTO public.products (name, base_price, production_days_min, production_days_max, category_id, images, personalizacao)
    VALUES (p_dados->>'name', (p_dados->>'base_price')::numeric,
            (p_dados->>'production_days_min')::int, (p_dados->>'production_days_max')::int,
            (p_dados->>'category_id')::uuid,
            ARRAY(SELECT jsonb_array_elements_text(coalesce(p_dados->'images', '[]'))),
            CASE WHEN v_padrao IS NOT NULL THEN jsonb_set(v_padrao, '{versao}', '1') ELSE p_dados->'personalizacao' END)
    RETURNING id INTO v_id;
    IF v_padrao IS NOT NULL THEN
      -- Os campos e os ids do padrão (mapa vazio) e os vínculos dele.
      INSERT INTO public.product_options (product_id, option_id)
      SELECT v_id, pa.opcao FROM public.padrao_opcoes pa WHERE pa.categoria = (p_dados->>'category_id')::uuid;
      INSERT INTO public.padrao_seguidores (produto, categoria, mapa) VALUES (v_id, (p_dados->>'category_id')::uuid, '{}');
    END IF;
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
    -- Onda 4: num seguidor, a enviada é recusada pelo gatilho (EA012), a não ser que
    -- seja igual à derivada do padrão; mudar de categoria o deixa independente.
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

  DELETE FROM public.product_options po
   WHERE po.product_id = v_id AND po.option_id = ANY (v_remover);
  INSERT INTO public.product_options (product_id, option_id)
  SELECT v_id, v FROM unnest(v_adicionar) v
  ON CONFLICT DO NOTHING;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_produto(uuid, jsonb, text[], int) TO authenticated;

ALTER TABLE public.products DROP COLUMN descricao;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261228000000';

COMMIT;
