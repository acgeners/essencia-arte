-- Bloco F, etapa F3: gravações do painel sem perda (revisão do PR #75).
-- docs/PROPOSTA-PERSONALIZACAO.md §18.6 e §18.7.
--
-- Problema: o app lia os vínculos atuais, mesclava as mudanças da tela e mandava
-- o conjunto pronto. Entre a leitura e a gravação, e sobretudo com a página de
-- opções aberta há tempo (ela grava o conjunto inteiro de produtos de uma opção),
-- uma tela desfazia o que outra gravou, sem aviso.
--
-- Solução: o BANCO aplica a diferença ("marcar estes, desmarcar aqueles"), sob a
-- trava exclusiva da versão do catálogo que as três telas já pegam primeiro.
-- Mudanças em pares diferentes se somam; no mesmo par, vale a última, como
-- numa fila. Nenhum versionamento novo.
--
--   1. salvar_produto (mesma assinatura e permissões):
--      - vínculos como diferença: "vinculos_adicionar" e "vinculos_remover",
--        só nos tipos editados. "vinculos" (o conjunto inteiro dos tipos
--        editados) continua aceito, para o app anterior ao F3 (sai no F4);
--      - na edição, só as chaves enviadas mudam (o editor da personalização não
--        manda nome, preço etc.: nada para ficar velho);
--      - toda edição sobe a versão da configuração: sem "personalizacao", o banco
--        a sobe ele mesmo (mesmo conteúdo). Com p_versao_esperada, a segunda de
--        duas gravações concorrentes do produto é recusada (EA009), venha de
--        qualquer tela, sem o app precisar ler o produto antes.
--   2. alterar_vinculos_da_opcao(p_opcao, p_adicionar, p_remover): a diferença
--      dos produtos de uma opção (página de opções). vincular_opcao (o conjunto
--      inteiro) fica para o app anterior ao F3 e sai no F4.
--
-- Não muda o formato da configuração nem o instantâneo: o piso de reversão não
-- muda de regra (§18.4). Reversão: supabase/rollbacks/20261223000000_painel_personalizacao_down.sql.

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

-- Os produtos de uma opção, como diferença (página de opções).
CREATE FUNCTION public.alterar_vinculos_da_opcao(p_opcao uuid, p_adicionar uuid[], p_remover uuid[])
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
