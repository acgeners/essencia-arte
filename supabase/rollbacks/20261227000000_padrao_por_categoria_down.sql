-- Reversão de 20261227000000_padrao_por_categoria.sql (onda 4; docs/MELHORIAS-PAINEL.md §9).
--
-- Volta ao esquema da onda 3: sem as tabelas do padrão (padroes_personalizacao,
-- padrao_opcoes, padrao_referencias, padrao_seguidores, padrao_versoes), as funções
-- do painel (inclusive excluir_categoria: a exclusão de categoria volta a ser a
-- direta, sem padrão a proteger), os
-- gatilhos que fecham os outros caminhos e a chave (id, categoria) dos produtos.
-- salvar_produto volta idêntica à do F4a (20261224000000) e o piso, ao da onda 3
-- (20261226000000).
--
-- Os produtos que seguiam um padrão ficam com a configuração e os vínculos que
-- têm (a loja não muda): passam a ser independentes. O que se perde é o padrão em
-- si (a configuração da categoria, os vínculos dela e os mapas dos seguidores):
-- com padrão gravado, a reversão é recusada até a sessão declarar que eles foram
-- exportados (backup): SET essencia.padroes_exportados = 'sim'.
--
-- ANTES: o app de volta ao da onda 3 (o da onda 4 lê as tabelas do padrão). Tudo
-- numa transação; as tabelas são travadas antes; ocupadas por mais de 5 s, nada muda.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.products, public.product_options, public.padroes_personalizacao, public.padrao_opcoes,
  public.padrao_referencias, public.padrao_seguidores, public.padrao_versoes IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  v_padroes bigint;
BEGIN
  SELECT count(*) INTO v_padroes FROM public.padroes_personalizacao;
  IF v_padroes > 0 AND coalesce(current_setting('essencia.padroes_exportados', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há % padrão(ões) de personalização gravado(s): a reversão os apaga. Exporte-os (backup) e declare: SET essencia.padroes_exportados = ''sim''.', v_padroes;
  END IF;
END
$$;

-- Os gatilhos que fecham os outros caminhos.
DROP TRIGGER product_options_padrao_guarda ON public.product_options;
DROP TRIGGER products_padrao_guarda ON public.products;
DROP TRIGGER products_padrao_categoria ON public.products;

-- As funções do painel e as internas.
DROP FUNCTION public.salvar_padrao(uuid, jsonb, uuid[], uuid[], int);
DROP FUNCTION public.criar_padrao_do_produto(uuid, int, boolean);
DROP FUNCTION public.seguir_padrao(uuid, jsonb, int, int);
DROP FUNCTION public.tornar_independente(uuid, int);
DROP FUNCTION public.remover_padrao(uuid, int);
DROP FUNCTION public.excluir_categoria(uuid, int);
DROP FUNCTION public.padrao_propagar(uuid);
DROP FUNCTION public.padrao_vinculos_diferentes(uuid, uuid);
DROP FUNCTION public.padrao_sincronizar_vinculos(uuid, uuid);
DROP FUNCTION public.product_options_padrao_guarda();
DROP FUNCTION public.padrao_confere_vinculo(uuid, uuid, boolean);
DROP FUNCTION public.products_padrao_categoria();
DROP FUNCTION public.products_padrao_guarda();

-- As tabelas do padrão e a chave (id, categoria).
DROP TABLE public.padrao_seguidores;
DROP TABLE public.padrao_referencias;
DROP TABLE public.padrao_opcoes;
DROP TABLE public.padroes_personalizacao;
DROP TABLE public.padrao_versoes;
DROP FUNCTION public.padrao_proxima_versao(uuid);
DROP FUNCTION public.padroes_personalizacao_registro();
DROP FUNCTION public.padroes_personalizacao_guarda();
ALTER TABLE public.products DROP CONSTRAINT products_id_categoria;

-- O remapeamento e o mapa.
DROP FUNCTION public.padrao_mapa_problemas(jsonb, jsonb, jsonb);
DROP FUNCTION public.personalizacao_papeis(jsonb);
DROP FUNCTION public.personalizacao_remapeada(jsonb, jsonb);
DROP FUNCTION public.personalizacao_remapear_condicao(jsonb, jsonb);
DROP FUNCTION public.personalizacao_remapear_id(jsonb, jsonb);
DROP FUNCTION public.personalizacao_tipos();

-- salvar_produto do F4a (20261224000000), idêntica.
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

-- O piso da onda 3 (20261226000000), idêntico.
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
  v_fora bigint;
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
  -- Onda 3: produto fora da loja não sobrevive a uma volta abaixo dela (sem a
  -- situação, ficaria à venda).
  SELECT count(*) INTO v_fora FROM public.products WHERE situacao <> 'publicado';
  v_pelos_dados := CASE WHEN v_fora > 0 THEN 'O3' WHEN v_configuracoes > 0 THEN 'F2b' WHEN v_pedidos > 0 THEN 'F2a' ELSE 'qualquer' END;
  RETURN jsonb_build_object(
    'pedidos_com_instantaneo', v_pedidos,
    'configuracoes_proprias', v_configuracoes,
    'produtos_nao_publicados', v_fora,
    -- O que os dados exigem e o que a estrutura exige (onda 3: o app anterior cria
    -- rascunhos que não publica e não exclui produtos).
    'piso_pelos_dados', v_pelos_dados,
    'piso_pela_estrutura', 'O3',
    'piso', 'O3');
END
$$;
REVOKE ALL ON FUNCTION public.piso_de_reversao() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.piso_de_reversao() TO authenticated, service_role;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261227000000';

COMMIT;
