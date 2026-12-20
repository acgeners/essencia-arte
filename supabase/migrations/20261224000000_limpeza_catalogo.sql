-- Bloco F, etapa F4a: limpeza do catálogo (docs/PROPOSTA-PERSONALIZACAO.md §10 e §18.9).
--
-- O F4 do plano foi dividido (§18.9): esta parte tira do banco o que servia só às
-- versões do app anteriores ao F3, sem tocar no pedido. O fim do formato antigo na
-- função de pedido (F4b) fica à parte.
--
--   1. salvar_produto: sem o modo antigo ("vinculos", o conjunto inteiro dos
--      tipos editados). Só a diferença ("vinculos_adicionar"/"vinculos_remover").
--      Mesma assinatura e permissões.
--   2. vincular_opcao (o conjunto inteiro dos produtos de uma opção) sai: a página
--      de opções usa alterar_vinculos_da_opcao desde o F3.
--   3. products.option_ids sai (A2, T4): nenhum leitor desde o F3; os vínculos
--      ficam só em product_options. As duas funções acima deixam de mantê-la.
--   4. Sem a configuração padrão automática (C5): produto sem configuração é
--      recusado (o painel sempre manda a dele desde o F3; o SQL também tem de mandar).
--   5. Cor da amostra obrigatória nas cores e cores do tassel (fim do recurso ao
--      COLOR_MAP do app). Os dados de hoje já a têm (o F1 preencheu; o painel do
--      F3 a edita).
--   6. Piso de reversão: o app tem de ser o do F3 ou posterior (o anterior grava
--      vínculos pelo modo antigo e por vincular_opcao). §18.4: mudança no que o
--      banco aceita atualiza o piso no mesmo PR.
--
-- Compatibilidade: o app no ar (F3 e as ondas 1a e 1b) não usa nada do que sai.
-- Única diferença visível para ele: criar uma cor sem a cor da amostra é recusado
-- com mensagem (antes, a loja a desenhava pelo nome).
-- Reversão: supabase/rollbacks/20261224000000_limpeza_catalogo_down.sql.

-- 1. salvar_produto sem o modo antigo e sem option_ids --------------------------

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
                                 'vinculos_adicionar', 'vinculos_remover'))
     OR (p_dados ? 'images' AND jsonb_typeof(p_dados->'images') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_adicionar' AND jsonb_typeof(p_dados->'vinculos_adicionar') IS DISTINCT FROM 'array')
     OR (p_dados ? 'vinculos_remover' AND jsonb_typeof(p_dados->'vinculos_remover') IS DISTINCT FROM 'array')
     OR p_tipos_editados IS NULL THEN
    RAISE EXCEPTION 'Dados do produto inválidos' USING ERRCODE = '22023';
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

-- 2. alterar_vinculos_da_opcao sem option_ids; vincular_opcao sai ---------------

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
END
$$;
REVOKE ALL ON FUNCTION public.alterar_vinculos_da_opcao(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.alterar_vinculos_da_opcao(uuid, uuid[], uuid[]) TO authenticated;

DROP FUNCTION public.vincular_opcao(uuid, uuid[]);

-- 3. option_ids sai --------------------------------------------------------------

ALTER TABLE public.products DROP COLUMN option_ids;

-- 4. Sem a configuração padrão automática -----------------------------------------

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
  IF TG_OP = 'UPDATE' AND NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
    RETURN NEW;
  END IF;
  -- Desde o F4a, nem o INSERT ganha a configuração inicial sozinho (C5 acabou):
  -- quem cria o produto manda a configuração (o painel manda a dele desde o F3).
  IF NEW.personalizacao IS NULL THEN
    RAISE EXCEPTION 'Produto sem configuração de personalização' USING ERRCODE = '23502', HINT = 'sem_personalizacao';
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

-- 5. Cor da amostra obrigatória nas cores ------------------------------------------

ALTER TABLE public.options ADD CONSTRAINT options_cor_obrigatoria
  CHECK (type NOT IN ('color', 'tassel_color') OR cor_hex IS NOT NULL);

-- 6. Piso de reversão: F3 ou posterior ---------------------------------------------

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
  v_pelos_dados text;
  -- Papel da requisição (PostgREST sempre o define). Sem ele, só a conexão
  -- direta do dono do banco (procedimento de publicação) consulta.
  v_papel text := nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role';
BEGIN
  IF NOT (public.is_admin() OR v_papel = 'service_role' OR (v_papel IS NULL AND session_user = 'postgres')) THEN
    RAISE EXCEPTION 'Só a administração consulta o piso de reversão' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_pedidos FROM public.order_items WHERE personalizacao IS NOT NULL;
  -- Pelo conteúdo, não pela versão (revisão dos PRs #71 a #73, achado 3).
  SELECT count(*) INTO v_configuracoes FROM public.products WHERE NOT public.personalizacao_e_inicial(personalizacao);
  v_pelos_dados := CASE WHEN v_configuracoes > 0 THEN 'F2b' WHEN v_pedidos > 0 THEN 'F2a' ELSE 'qualquer' END;
  RETURN jsonb_build_object(
    'pedidos_com_instantaneo', v_pedidos,
    'configuracoes_proprias', v_configuracoes,
    -- O que os dados exigem (a regra do F1) e o que a estrutura exige (F4a: sem o
    -- modo antigo de vínculos, o app anterior ao F3 não grava produtos).
    'piso_pelos_dados', v_pelos_dados,
    'piso_pela_estrutura', 'F3',
    'piso', 'F3');
END
$$;
REVOKE ALL ON FUNCTION public.piso_de_reversao() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.piso_de_reversao() TO authenticated, service_role;
