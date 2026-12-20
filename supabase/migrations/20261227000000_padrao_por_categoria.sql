-- Onda 4: padrão de personalização por categoria (docs/MELHORIAS-PAINEL.md §9).
--
-- O padrão fica numa tabela própria por categoria (a de categorias é pública), com
-- a configuração e os vínculos das opções da personalização. Cada produto que o
-- segue continua com a PRÓPRIA configuração e os próprios vínculos, derivados do
-- padrão e regravados a cada mudança dele: a loja, a sacola, a função de pedido e
-- o instantâneo leem o produto e não mudam.
--
--   1. personalizacao_remapeada: a configuração do padrão com os ids trocados pelo
--      mapa do produto (id do padrão → id do produto); o que não está no mapa fica
--      igual. Espelho em src/lib/montagem/padrao.ts (paridade:
--      tests/compat/padroes-paridade.mjs);
--   2. padrao_mapa_problemas: o mapa da adoção (formato, chave do padrão, dois ids do
--      padrão no mesmo id do produto, e id que no produto tem outro papel ou tipo);
--   3. as tabelas do padrão, só da administração (leitura) e só gravadas pelas
--      funções: padroes_personalizacao (validada como a do produto, versão de 1 em
--      1), padrao_opcoes (os vínculos), padrao_referencias (o índice que protege as
--      opções, como o do produto) e padrao_seguidores (o produto, a categoria e o
--      mapa; a chave (produto, categoria) garante que o seguidor é da categoria);
--   4. gatilhos que fecham os outros caminhos (salvar_produto, página de opções,
--      gravação direta pela API): a personalização de um seguidor só pode ficar
--      igual à derivada do padrão (mudar só a versão é aceito), e os vínculos da
--      personalização só entram ou saem pelo padrão (EA012, segue_padrao); envio e
--      embalagem ficam com o produto; mudar de categoria deixa o produto
--      independente; excluir o produto ou a opção continua possível;
--   5. as funções do painel, todas com a trava da versão do catálogo antes de
--      qualquer outra (como salvar_produto): criar o padrão a partir de um produto
--      (com a escolha explícita de ele seguir ou não), gravar o padrão (do zero ou
--      editado; propaga para os seguidores, rascunhos e arquivados também, e a
--      versão de cada um sobe só se ele muda), seguir o padrão (com as versões do
--      produto e do padrão que a prévia mostrou), tornar independente e remover o
--      padrão. Toda mudança no vínculo de herança sobe a versão da configuração do
--      produto (conteúdo igual): uma tela aberta antes recebe EA009;
--   6. salvar_produto: a criação pode seguir o padrão da categoria ("seguir_padrao",
--      com a versão do padrão que a tela mostrou);
--   7. piso de reversão: O3 pela estrutura (o app anterior funciona; a
--      personalização de um seguidor é recusada a ele); pelos dados, O4 com algum
--      padrão gravado, mesmo sem seguidor (o app anterior não o vê nem o edita, e a
--      exclusão de categoria dele é recusada com padrão: item 9);
--   8. identidade do padrão: a versão é contínua por categoria (padrao_versoes), mesmo
--      depois de remover e recriar; um padrão recriado nunca repete uma versão que
--      uma tela antiga tenha visto. Toda gravação do padrão sobe a versão, inclusive
--      a que muda só os vínculos;
--   9. exclusão de categoria: o padrão não sai mais em cascata (a exclusão direta da
--      categoria com padrão é recusada); excluir_categoria exclui a categoria e o
--      padrão juntos, com a versão do padrão que a tela mostrou (EA009 se outra tela
--      criou, mudou ou removeu o padrão).
--
-- Compatibilidade: nenhum produto passa a seguir um padrão nesta migration.
-- Publicação: esta migration ANTES do app da onda 4.
-- Reversão: supabase/rollbacks/20261227000000_padrao_por_categoria_down.sql (com
-- padrão gravado, exige a declaração de que foi exportado).

-- 1. Remapeamento --------------------------------------------------------------------

-- Os tipos da biblioteca (as opções que a personalização usa; os vínculos herdados).
CREATE FUNCTION public.personalizacao_tipos()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT ARRAY['color', 'glitter', 'tassel_color', 'extra', 'material']
$$;

CREATE FUNCTION public.personalizacao_remapear_id(p_id jsonb, p_mapa jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(p_id) = 'string' AND jsonb_typeof(p_mapa) = 'object' AND p_mapa ? (p_id #>> '{}')
              THEN p_mapa -> (p_id #>> '{}') ELSE p_id END
$$;

CREATE FUNCTION public.personalizacao_remapear_condicao(p_cond jsonb, p_mapa jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(p_cond) IS DISTINCT FROM 'object' THEN p_cond
    ELSE p_cond
      || CASE WHEN p_cond ? 'campo' THEN jsonb_build_object('campo', public.personalizacao_remapear_id(p_cond->'campo', p_mapa)) ELSE '{}'::jsonb END
      || CASE WHEN jsonb_typeof(p_cond->'escolhas') = 'array' THEN jsonb_build_object('escolhas', (
           SELECT coalesce(jsonb_agg(public.personalizacao_remapear_id(e, p_mapa) ORDER BY n), '[]'::jsonb)
             FROM jsonb_array_elements(p_cond->'escolhas') WITH ORDINALITY AS x(e, n))) ELSE '{}'::jsonb END
  END
$$;

-- Os ids trocados nos campos, nas escolhas de lista e nas condições (de campo e de
-- escolha). As escolhas de uma condição sobre um campo da biblioteca são ids de
-- opções: nunca estão no mapa (padrao_mapa_problemas só aceita ids do padrão).
CREATE FUNCTION public.personalizacao_remapeada(p_config jsonb, p_mapa jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_campos jsonb := '[]';
  v_lista jsonb;
  c jsonb;
  e jsonb;
BEGIN
  IF jsonb_typeof(p_config) IS DISTINCT FROM 'object' OR jsonb_typeof(p_config->'campos') IS DISTINCT FROM 'array' THEN
    RETURN p_config;
  END IF;
  FOR c IN SELECT x FROM jsonb_array_elements(p_config->'campos') WITH ORDINALITY AS t(x, n) ORDER BY n LOOP
    IF jsonb_typeof(c) = 'object' THEN
      IF c ? 'id' THEN c := c || jsonb_build_object('id', public.personalizacao_remapear_id(c->'id', p_mapa)); END IF;
      IF c ? 'condicao' THEN c := c || jsonb_build_object('condicao', public.personalizacao_remapear_condicao(c->'condicao', p_mapa)); END IF;
      IF jsonb_typeof(c->'origem') = 'object' AND jsonb_typeof(c->'origem'->'lista') = 'array' THEN
        v_lista := '[]';
        FOR e IN SELECT y FROM jsonb_array_elements(c->'origem'->'lista') WITH ORDINALITY AS u(y, m) ORDER BY m LOOP
          IF jsonb_typeof(e) = 'object' THEN
            IF e ? 'id' THEN e := e || jsonb_build_object('id', public.personalizacao_remapear_id(e->'id', p_mapa)); END IF;
            IF e ? 'condicao' THEN e := e || jsonb_build_object('condicao', public.personalizacao_remapear_condicao(e->'condicao', p_mapa)); END IF;
          END IF;
          v_lista := v_lista || jsonb_build_array(e);
        END LOOP;
        c := c || jsonb_build_object('origem', (c->'origem') || jsonb_build_object('lista', v_lista));
      END IF;
    END IF;
    v_campos := v_campos || jsonb_build_array(c);
  END LOOP;
  RETURN p_config || jsonb_build_object('campos', v_campos);
END
$$;

-- 2. O mapa da adoção ------------------------------------------------------------------

-- Os ids de uma configuração, na ordem do documento, com o papel: campo (e o tipo:
-- texto, lista ou biblioteca:<tipo>) ou escolha de lista (e o campo dela).
CREATE FUNCTION public.personalizacao_papeis(p_config jsonb)
RETURNS TABLE (id text, ordem int, papel text, tipo text, campo text)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  WITH campos AS (
    SELECT c, n FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_config->'campos') = 'array' THEN p_config->'campos' ELSE '[]'::jsonb END)
                     WITH ORDINALITY AS x(c, n)
  )
  SELECT c->>'id', (n * 1000)::int, 'campo',
         CASE WHEN c->>'tipo' = 'texto' THEN 'texto'
              WHEN jsonb_typeof(c->'origem'->'lista') = 'array' THEN 'lista'
              WHEN jsonb_typeof(c->'origem'->'biblioteca') = 'string' THEN 'biblioteca:' || (c->'origem'->>'biblioteca')
              ELSE 'outro' END,
         NULL::text
    FROM campos WHERE jsonb_typeof(c->'id') = 'string'
  UNION ALL
  SELECT e->>'id', (n * 1000 + m)::int, 'escolha', NULL::text, c->>'id'
    FROM campos, jsonb_array_elements(CASE WHEN jsonb_typeof(c->'origem'->'lista') = 'array' THEN c->'origem'->'lista' ELSE '[]'::jsonb END)
                 WITH ORDINALITY AS y(e, m)
   WHERE jsonb_typeof(e->'id') = 'string'
$$;

-- Problemas do mapa (vazio = aceito). Códigos: "mapa" (não é objeto, ou chave ou valor
-- que não é id); "mapa_chave@<chave>" (não é id do padrão); "mapa_papel@<id do padrão>"
-- (o id que ele recebe já existe no produto com outro papel ou tipo: campo × escolha,
-- texto × escolha, lista × biblioteca, biblioteca de outro tipo, ou escolha de outro
-- campo; vale também para o id do padrão que fica igual, fora do mapa); "mapa_repetido"
-- (dois ids do padrão no mesmo id do produto). A equivalência que o painel calcula
-- (casarComPadrao) sempre passa aqui; um mapa montado à mão, não necessariamente.
CREATE FUNCTION public.padrao_mapa_problemas(p_padrao jsonb, p_mapa jsonb, p_atual jsonb)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_p text[] := '{}';
  k text;
  r record;
  a record;
  v_img text;
BEGIN
  IF jsonb_typeof(p_mapa) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_each(p_mapa) x
                 WHERE NOT public.personalizacao_uuid(to_jsonb(x.key)) OR NOT public.personalizacao_uuid(x.value)) THEN
    RETURN ARRAY['mapa'];
  END IF;
  FOR k IN SELECT x FROM jsonb_object_keys(p_mapa) x ORDER BY x COLLATE "C" LOOP
    IF NOT EXISTS (SELECT 1 FROM public.personalizacao_papeis(p_padrao) pp WHERE pp.id = k) THEN
      v_p := v_p || ('mapa_chave@' || k);
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM public.personalizacao_papeis(p_padrao) ORDER BY ordem LOOP
    v_img := coalesce(p_mapa->>r.id, r.id);
    SELECT * INTO a FROM public.personalizacao_papeis(p_atual) x WHERE x.id = v_img LIMIT 1;
    IF FOUND AND (
         (r.papel = 'campo' AND (a.papel <> 'campo' OR a.tipo IS DISTINCT FROM r.tipo))
      OR (r.papel = 'escolha' AND (a.papel <> 'escolha' OR a.campo IS DISTINCT FROM coalesce(p_mapa->>r.campo, r.campo)))) THEN
      v_p := v_p || ('mapa_papel@' || r.id);
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.personalizacao_papeis(p_padrao))
     <> (SELECT count(DISTINCT coalesce(p_mapa->>pp.id, pp.id)) FROM public.personalizacao_papeis(p_padrao) pp) THEN
    v_p := v_p || 'mapa_repetido'::text;
  END IF;
  RETURN v_p;
END
$$;

REVOKE ALL ON FUNCTION public.personalizacao_tipos() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.personalizacao_remapear_id(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.personalizacao_remapear_condicao(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.personalizacao_remapeada(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.personalizacao_papeis(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.padrao_mapa_problemas(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- 3. Tabelas do padrão -----------------------------------------------------------------

-- O seguidor é da categoria do padrão: chave (produto, categoria) → (id, category_id).
ALTER TABLE public.products ADD CONSTRAINT products_id_categoria UNIQUE (id, category_id);

-- Sem cascata: a categoria com padrão só sai por excluir_categoria, que confere o
-- padrão que a tela mostrou (uma exclusão direta, ou de uma tela que não viu o padrão
-- criado em outra aba, não o apaga sem aviso).
CREATE TABLE public.padroes_personalizacao (
  categoria uuid PRIMARY KEY REFERENCES public.categories(id) ON DELETE RESTRICT,
  personalizacao jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now()
);

-- Os vínculos do padrão (só os tipos da biblioteca). Opção excluída: sai (como em
-- product_options), a menos que uma referência a proteja.
CREATE TABLE public.padrao_opcoes (
  categoria uuid NOT NULL REFERENCES public.padroes_personalizacao(categoria) ON DELETE CASCADE,
  opcao uuid NOT NULL REFERENCES public.options(id) ON DELETE CASCADE,
  PRIMARY KEY (categoria, opcao)
);
CREATE INDEX padrao_opcoes_opcao ON public.padrao_opcoes (opcao);

-- O índice de referências do padrão (só os gatilhos escrevem), como o do produto:
-- material de uma escolha de lista; condição sobre escolhas de um campo da
-- biblioteca (a opção tem de continuar nos vínculos do padrão; diferida).
CREATE TABLE public.padrao_referencias (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  categoria uuid NOT NULL REFERENCES public.padroes_personalizacao(categoria) ON DELETE CASCADE,
  opcao uuid NOT NULL,
  uso text NOT NULL CONSTRAINT padrao_referencias_uso CHECK (uso IN ('material', 'condicao')),
  campo uuid NOT NULL,
  vinculo_categoria uuid,
  CONSTRAINT padrao_referencias_opcao_fkey
    FOREIGN KEY (opcao) REFERENCES public.options(id) ON DELETE NO ACTION,
  CONSTRAINT padrao_referencias_vinculo_fkey
    FOREIGN KEY (vinculo_categoria, opcao) REFERENCES public.padrao_opcoes(categoria, opcao)
    ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT padrao_referencias_vinculo_coerente
    CHECK ((uso = 'condicao') = (vinculo_categoria IS NOT NULL) AND (vinculo_categoria IS NULL OR vinculo_categoria = categoria))
);
CREATE INDEX padrao_referencias_categoria ON public.padrao_referencias (categoria);
CREATE INDEX padrao_referencias_opcao ON public.padrao_referencias (opcao);
CREATE INDEX padrao_referencias_vinculo ON public.padrao_referencias (vinculo_categoria, opcao);

-- Quem segue o padrão, com o mapa (id do padrão → id do produto; o que não está
-- nele fica igual). Padrão removido: os seguidores ficam independentes. Produto
-- excluído: sai daqui. Produto que muda de categoria: sai antes (gatilho).
CREATE TABLE public.padrao_seguidores (
  produto uuid PRIMARY KEY,
  categoria uuid NOT NULL REFERENCES public.padroes_personalizacao(categoria) ON DELETE CASCADE,
  mapa jsonb NOT NULL DEFAULT '{}' CONSTRAINT padrao_seguidores_mapa CHECK (jsonb_typeof(mapa) = 'object'),
  desde timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT padrao_seguidores_produto_fkey
    FOREIGN KEY (produto, categoria) REFERENCES public.products(id, category_id) ON DELETE CASCADE
);
CREATE INDEX padrao_seguidores_categoria ON public.padrao_seguidores (categoria);

-- A última versão de padrão de cada categoria, que fica depois de o padrão ser
-- removido: o padrão recriado continua a contagem (só os gatilhos escrevem).
CREATE TABLE public.padrao_versoes (
  categoria uuid PRIMARY KEY REFERENCES public.categories(id) ON DELETE CASCADE,
  ultima int NOT NULL CONSTRAINT padrao_versoes_positiva CHECK (ultima > 0)
);
ALTER TABLE public.padrao_versoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.padrao_versoes FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.padroes_personalizacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.padrao_opcoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.padrao_referencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.padrao_seguidores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.padroes_personalizacao, public.padrao_opcoes, public.padrao_referencias, public.padrao_seguidores
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.padroes_personalizacao, public.padrao_opcoes, public.padrao_referencias, public.padrao_seguidores TO authenticated;
CREATE POLICY "Administração lê os padrões" ON public.padroes_personalizacao
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "Administração lê os vínculos dos padrões" ON public.padrao_opcoes
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "Administração lê as referências dos padrões" ON public.padrao_referencias
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "Administração lê quem segue os padrões" ON public.padrao_seguidores
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- A configuração do padrão: validada como a do produto; versão de 1 em 1.
CREATE FUNCTION public.padroes_personalizacao_guarda()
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
  v_problemas := public.personalizacao_problemas(NEW.personalizacao);
  IF cardinality(v_problemas) > 0 THEN
    RAISE EXCEPTION 'Configuração de personalização inválida'
      USING ERRCODE = '23514', DETAIL = array_to_string(v_problemas, ' '), HINT = 'personalizacao_invalida';
  END IF;
  -- Na criação, a seguinte à última que a categoria já teve (padrão recriado).
  v_esperada := CASE WHEN TG_OP = 'UPDATE' THEN (OLD.personalizacao->>'versao')::int + 1
                     ELSE coalesce((SELECT v.ultima FROM public.padrao_versoes v WHERE v.categoria = NEW.categoria), 0) + 1 END;
  IF (NEW.personalizacao->>'versao')::int <> v_esperada THEN
    RAISE EXCEPTION 'A versão do padrão tem de ser %', v_esperada USING ERRCODE = '23514', HINT = 'personalizacao_versao';
  END IF;
  NEW.alterado_em := now();
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.padroes_personalizacao_guarda() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER padroes_personalizacao_guarda
  BEFORE INSERT OR UPDATE OF personalizacao ON public.padroes_personalizacao
  FOR EACH ROW EXECUTE FUNCTION public.padroes_personalizacao_guarda();

-- Depois de gravar: reescreve o índice de referências do padrão.
CREATE FUNCTION public.padroes_personalizacao_registro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.padrao_versoes (categoria, ultima) VALUES (NEW.categoria, (NEW.personalizacao->>'versao')::int)
  ON CONFLICT (categoria) DO UPDATE SET ultima = greatest(public.padrao_versoes.ultima, EXCLUDED.ultima);
  DELETE FROM public.padrao_referencias WHERE categoria = NEW.categoria;
  INSERT INTO public.padrao_referencias (categoria, opcao, uso, campo)
  SELECT NEW.categoria, (x->>'material')::uuid, 'material', (c->>'id')::uuid
    FROM jsonb_array_elements(NEW.personalizacao->'campos') c,
         jsonb_array_elements(coalesce(c->'origem'->'lista', '[]'::jsonb)) x
   WHERE x ? 'material';
  INSERT INTO public.padrao_referencias (categoria, opcao, uso, campo, vinculo_categoria)
  SELECT NEW.categoria, op::uuid, 'condicao', (cond.dono)::uuid, NEW.categoria
    FROM (
      SELECT c->>'id' AS dono, c->'condicao' AS condicao
        FROM jsonb_array_elements(NEW.personalizacao->'campos') c WHERE c ? 'condicao'
      UNION ALL
      SELECT c->>'id', x->'condicao'
        FROM jsonb_array_elements(NEW.personalizacao->'campos') c,
             jsonb_array_elements(coalesce(c->'origem'->'lista', '[]'::jsonb)) x
       WHERE x ? 'condicao'
    ) cond
    JOIN jsonb_array_elements(NEW.personalizacao->'campos') ref
      ON ref->>'id' = cond.condicao->>'campo' AND ref->'origem' ? 'biblioteca'
   CROSS JOIN jsonb_array_elements_text(coalesce(cond.condicao->'escolhas', '[]'::jsonb)) op;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.padroes_personalizacao_registro() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER padroes_personalizacao_registro
  AFTER INSERT OR UPDATE OF personalizacao ON public.padroes_personalizacao
  FOR EACH ROW EXECUTE FUNCTION public.padroes_personalizacao_registro();

-- 4. Os outros caminhos ------------------------------------------------------------------

-- A personalização de um seguidor só pode ficar igual à derivada do padrão (com o
-- mapa dele). Mudar só a versão (gravação dos dados próprios, situação, vínculo de
-- herança) é aceito; a propagação grava exatamente a derivada.
CREATE FUNCTION public.products_padrao_guarda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_mapa jsonb;
  v_padrao jsonb;
BEGIN
  IF NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
    RETURN NEW;
  END IF;
  SELECT s.mapa, pp.personalizacao INTO v_mapa, v_padrao
    FROM public.padrao_seguidores s JOIN public.padroes_personalizacao pp ON pp.categoria = s.categoria
   WHERE s.produto = NEW.id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF (NEW.personalizacao - 'versao') IS DISTINCT FROM (public.personalizacao_remapeada(v_padrao, v_mapa) - 'versao') THEN
    RAISE EXCEPTION 'Este produto segue o padrão de personalização da categoria: a personalização dele muda pelo padrão'
      USING ERRCODE = 'EA012', HINT = 'segue_padrao';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.products_padrao_guarda() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER products_padrao_guarda
  BEFORE UPDATE OF personalizacao ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_padrao_guarda();

-- Mudar de categoria: o produto fica independente, com a configuração que tem. Vem
-- antes da conferência acima (ordem dos nomes) e da chave (produto, categoria).
-- Deixar de seguir é mudança no vínculo de herança: a mesma gravação tem de subir a
-- versão da configuração (salvar_produto sobe; o gatilho da configuração confere o
-- +1 e registra no histórico), para uma tela aberta antes receber EA009. A gravação
-- direta só da categoria (pela API, sem a configuração) não subiria: recusada.
CREATE FUNCTION public.products_padrao_categoria()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.category_id IS DISTINCT FROM OLD.category_id
     AND EXISTS (SELECT 1 FROM public.padrao_seguidores WHERE produto = OLD.id) THEN
    IF NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
      RAISE EXCEPTION 'Este produto segue o padrão da categoria: para mudá-lo de categoria, grave junto a configuração com a versão seguinte (como o painel faz) ou torne-o independente antes'
        USING ERRCODE = '22023', HINT = 'categoria_sem_versao';
    END IF;
    DELETE FROM public.padrao_seguidores WHERE produto = OLD.id;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.products_padrao_categoria() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER products_padrao_categoria
  BEFORE UPDATE OF category_id ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_padrao_categoria();

-- Um vínculo da personalização de um seguidor entra só se estiver no padrão e sai
-- só se não estiver. Envio e embalagem: livres. Produto ou opção sendo excluídos
-- (a linha já saiu): livre.
CREATE FUNCTION public.padrao_confere_vinculo(p_produto uuid, p_opcao uuid, p_entra boolean)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_categoria uuid;
  v_tipo text;
BEGIN
  SELECT s.categoria INTO v_categoria
    FROM public.padrao_seguidores s JOIN public.products p ON p.id = s.produto
   WHERE s.produto = p_produto;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT o.type INTO v_tipo FROM public.options o WHERE o.id = p_opcao;
  IF NOT FOUND OR NOT (v_tipo = ANY (public.personalizacao_tipos())) THEN
    RETURN;
  END IF;
  IF p_entra IS DISTINCT FROM EXISTS (SELECT 1 FROM public.padrao_opcoes po WHERE po.categoria = v_categoria AND po.opcao = p_opcao) THEN
    RAISE EXCEPTION 'Este produto segue o padrão de personalização da categoria: as opções da personalização mudam pelo padrão'
      USING ERRCODE = 'EA012', HINT = 'segue_padrao';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.padrao_confere_vinculo(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.product_options_padrao_guarda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.product_id IS NOT DISTINCT FROM OLD.product_id AND NEW.option_id IS NOT DISTINCT FROM OLD.option_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.padrao_confere_vinculo(OLD.product_id, OLD.option_id, false);
  END IF;
  IF TG_OP IN ('UPDATE', 'INSERT') THEN
    PERFORM public.padrao_confere_vinculo(NEW.product_id, NEW.option_id, true);
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;
REVOKE ALL ON FUNCTION public.product_options_padrao_guarda() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER product_options_padrao_guarda
  BEFORE INSERT OR UPDATE OR DELETE ON public.product_options
  FOR EACH ROW EXECUTE FUNCTION public.product_options_padrao_guarda();

-- 5. Funções do painel ---------------------------------------------------------------------

-- Os vínculos da personalização do produto iguais aos do padrão (envio e embalagem
-- ficam). Devolve se algo mudou.
CREATE FUNCTION public.padrao_sincronizar_vinculos(p_produto uuid, p_categoria uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  n1 bigint;
  n2 bigint;
BEGIN
  DELETE FROM public.product_options po USING public.options o
   WHERE po.product_id = p_produto AND o.id = po.option_id AND o.type = ANY (public.personalizacao_tipos())
     AND NOT EXISTS (SELECT 1 FROM public.padrao_opcoes pa WHERE pa.categoria = p_categoria AND pa.opcao = po.option_id);
  GET DIAGNOSTICS n1 = ROW_COUNT;
  INSERT INTO public.product_options (product_id, option_id)
  SELECT p_produto, pa.opcao FROM public.padrao_opcoes pa
   WHERE pa.categoria = p_categoria
     AND NOT EXISTS (SELECT 1 FROM public.product_options po WHERE po.product_id = p_produto AND po.option_id = pa.opcao);
  GET DIAGNOSTICS n2 = ROW_COUNT;
  RETURN n1 + n2 > 0;
END
$$;
REVOKE ALL ON FUNCTION public.padrao_sincronizar_vinculos(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Os vínculos da personalização do produto são diferentes dos do padrão?
CREATE FUNCTION public.padrao_vinculos_diferentes(p_produto uuid, p_categoria uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT po.option_id FROM public.product_options po JOIN public.options o ON o.id = po.option_id
                  WHERE po.product_id = p_produto AND o.type = ANY (public.personalizacao_tipos())
                 EXCEPT SELECT pa.opcao FROM public.padrao_opcoes pa WHERE pa.categoria = p_categoria)
      OR EXISTS (SELECT pa.opcao FROM public.padrao_opcoes pa WHERE pa.categoria = p_categoria
                 EXCEPT SELECT po.option_id FROM public.product_options po WHERE po.product_id = p_produto)
$$;
REVOKE ALL ON FUNCTION public.padrao_vinculos_diferentes(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Propaga o padrão (já gravado) para os seguidores, em ordem de id (as travas das
-- linhas sempre na mesma ordem). Quem fica igual não é regravado. Devolve quantos mudaram.
CREATE FUNCTION public.padrao_propagar(p_categoria uuid)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r record;
  v_padrao jsonb;
  v_ids text[];
  v_mapa jsonb;
  v_atual jsonb;
  v_derivada jsonb;
  n int := 0;
BEGIN
  SELECT personalizacao INTO v_padrao FROM public.padroes_personalizacao WHERE categoria = p_categoria;
  v_ids := ARRAY(SELECT pp.id FROM public.personalizacao_papeis(v_padrao) pp);
  FOR r IN SELECT s.produto, s.mapa FROM public.padrao_seguidores s WHERE s.categoria = p_categoria ORDER BY s.produto LOOP
    SELECT p.personalizacao INTO v_atual FROM public.products p WHERE p.id = r.produto FOR NO KEY UPDATE;
    -- O mapa cobre só os ids do padrão atual (o que saiu do padrão sai do mapa).
    v_mapa := coalesce((SELECT jsonb_object_agg(x.key, x.value) FROM jsonb_each(r.mapa) x WHERE x.key = ANY (v_ids)), '{}'::jsonb);
    IF v_mapa IS DISTINCT FROM r.mapa THEN
      UPDATE public.padrao_seguidores SET mapa = v_mapa WHERE produto = r.produto;
    END IF;
    v_derivada := public.personalizacao_remapeada(v_padrao, v_mapa);
    IF (v_derivada - 'versao') IS DISTINCT FROM (v_atual - 'versao') OR public.padrao_vinculos_diferentes(r.produto, p_categoria) THEN
      UPDATE public.products
         SET personalizacao = jsonb_set(v_derivada, '{versao}', to_jsonb((v_atual->>'versao')::int + 1))
       WHERE id = r.produto;
      PERFORM public.padrao_sincronizar_vinculos(r.produto, p_categoria);
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END
$$;
REVOKE ALL ON FUNCTION public.padrao_propagar(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- A versão do próximo padrão da categoria (a seguinte à última que ela já teve).
CREATE FUNCTION public.padrao_proxima_versao(p_categoria uuid)
RETURNS int
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((SELECT v.ultima FROM public.padrao_versoes v WHERE v.categoria = p_categoria), 0) + 1
$$;
REVOKE ALL ON FUNCTION public.padrao_proxima_versao(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- O padrão a partir de um produto: os campos dele (com os mesmos ids) e os vínculos
-- da personalização. p_seguir (obrigatório, sem padrão): o produto passa a seguir o
-- padrão (a personalização não muda; a versão sobe) ou continua independente.
CREATE FUNCTION public.criar_padrao_do_produto(p_produto uuid, p_versao_produto int, p_seguir boolean)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_categoria uuid;
  v_config jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração cria padrões' USING ERRCODE = '42501';
  END IF;
  IF p_produto IS NULL OR p_versao_produto IS NULL OR p_seguir IS NULL THEN
    RAISE EXCEPTION 'Diga se o produto passa a seguir o padrão' USING ERRCODE = '22023', HINT = 'escolha_seguir';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT p.category_id, p.personalizacao INTO v_categoria, v_config
    FROM public.products p WHERE p.id = p_produto FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF (v_config->>'versao')::int IS DISTINCT FROM p_versao_produto THEN
    RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', DETAIL = v_config->>'versao', HINT = 'produto_alterado';
  END IF;
  IF v_categoria IS NULL THEN
    RAISE EXCEPTION 'Produto sem categoria' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.padroes_personalizacao WHERE categoria = v_categoria) THEN
    RAISE EXCEPTION 'A categoria já tem um padrão (criado em outra tela); recarregue antes de continuar'
      USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
  END IF;
  INSERT INTO public.padroes_personalizacao (categoria, personalizacao)
  VALUES (v_categoria, jsonb_set(v_config, '{versao}', to_jsonb(public.padrao_proxima_versao(v_categoria))));
  INSERT INTO public.padrao_opcoes (categoria, opcao)
  SELECT v_categoria, po.option_id FROM public.product_options po JOIN public.options o ON o.id = po.option_id
   WHERE po.product_id = p_produto AND o.type = ANY (public.personalizacao_tipos());
  IF p_seguir THEN
    UPDATE public.products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb(p_versao_produto + 1))
     WHERE id = p_produto;
    INSERT INTO public.padrao_seguidores (produto, categoria, mapa) VALUES (p_produto, v_categoria, '{}');
  END IF;
  RETURN public.padrao_proxima_versao(v_categoria) - 1;
END
$$;
REVOKE ALL ON FUNCTION public.criar_padrao_do_produto(uuid, int, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.criar_padrao_do_produto(uuid, int, boolean) TO authenticated;

-- Grava o padrão (cria, se a categoria não tem; p_versao_esperada NULL) e a
-- diferença dos vínculos (só os tipos da biblioteca), e propaga. Outra tela gravou
-- ou removeu o padrão depois que o editor o abriu: EA009, nada muda.
CREATE FUNCTION public.salvar_padrao(
  p_categoria uuid,
  p_personalizacao jsonb,
  p_vinculos_adicionar uuid[],
  p_vinculos_remover uuid[],
  p_versao_esperada int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_versao int;
  v_n int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração altera padrões' USING ERRCODE = '42501';
  END IF;
  IF p_categoria IS NULL OR jsonb_typeof(p_personalizacao) IS DISTINCT FROM 'object'
     OR p_vinculos_adicionar IS NULL OR p_vinculos_remover IS NULL OR p_vinculos_adicionar && p_vinculos_remover THEN
    RAISE EXCEPTION 'Dados do padrão inválidos' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  PERFORM 1 FROM public.categories c WHERE c.id = p_categoria FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoria não encontrada' USING ERRCODE = 'P0002';
  END IF;
  SELECT (pp.personalizacao->>'versao')::int INTO v_versao
    FROM public.padroes_personalizacao pp WHERE pp.categoria = p_categoria FOR UPDATE;
  IF FOUND THEN
    IF p_versao_esperada IS DISTINCT FROM v_versao THEN
      RAISE EXCEPTION 'O padrão foi alterado em outra tela; recarregue antes de salvar'
        USING ERRCODE = 'EA009', DETAIL = v_versao::text, HINT = 'padrao_alterado';
    END IF;
    -- Toda gravação sobe a versão, inclusive a que muda só os vínculos (uma tela
    -- antiga não passa pela conferência depois dela).
    IF p_personalizacao->'versao' IS DISTINCT FROM to_jsonb(v_versao + 1) THEN
      RAISE EXCEPTION 'A versão do padrão tem de ser %', v_versao + 1 USING ERRCODE = '23514', HINT = 'personalizacao_versao';
    END IF;
    UPDATE public.padroes_personalizacao SET personalizacao = p_personalizacao WHERE categoria = p_categoria;
  ELSE
    IF p_versao_esperada IS NOT NULL THEN
      RAISE EXCEPTION 'O padrão foi removido em outra tela; recarregue antes de salvar'
        USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
    END IF;
    -- Criado (ou recriado): a versão segue a última que a categoria já teve.
    INSERT INTO public.padroes_personalizacao (categoria, personalizacao)
    VALUES (p_categoria, jsonb_set(p_personalizacao, '{versao}', to_jsonb(public.padrao_proxima_versao(p_categoria))));
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_vinculos_adicionar) x WHERE NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = x)) THEN
    RAISE EXCEPTION 'Vínculo com opção inexistente' USING ERRCODE = '22023', HINT = 'vinculo_invalido';
  END IF;
  DELETE FROM public.padrao_opcoes WHERE categoria = p_categoria AND opcao = ANY (p_vinculos_remover);
  INSERT INTO public.padrao_opcoes (categoria, opcao)
  SELECT DISTINCT p_categoria, o.id FROM public.options o
   WHERE o.id = ANY (p_vinculos_adicionar) AND o.type = ANY (public.personalizacao_tipos())
  ON CONFLICT DO NOTHING;
  v_n := public.padrao_propagar(p_categoria);
  RETURN jsonb_build_object(
    'versao', (SELECT (personalizacao->>'versao')::int FROM public.padroes_personalizacao WHERE categoria = p_categoria),
    'alterados', v_n);
END
$$;
REVOKE ALL ON FUNCTION public.salvar_padrao(uuid, jsonb, uuid[], uuid[], int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_padrao(uuid, jsonb, uuid[], uuid[], int) TO authenticated;

-- O produto passa a seguir o padrão da categoria dele, com o mapa que o painel
-- calculou e mostrou na prévia, e as versões do produto e do padrão daquela prévia.
-- A configuração passa a ser a derivada (os ids do produto onde o mapa diz); os
-- vínculos da personalização, os do padrão. A versão sobe (mesmo sem mudança).
CREATE FUNCTION public.seguir_padrao(p_produto uuid, p_mapa jsonb, p_versao_produto int, p_versao_padrao int)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_categoria uuid;
  v_atual jsonb;
  v_padrao jsonb;
  v_problemas text[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração muda o padrão de um produto' USING ERRCODE = '42501';
  END IF;
  IF p_produto IS NULL OR p_mapa IS NULL OR p_versao_produto IS NULL OR p_versao_padrao IS NULL THEN
    RAISE EXCEPTION 'Dados da adoção inválidos' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT p.category_id, p.personalizacao INTO v_categoria, v_atual
    FROM public.products p WHERE p.id = p_produto FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF (v_atual->>'versao')::int IS DISTINCT FROM p_versao_produto THEN
    RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', DETAIL = v_atual->>'versao', HINT = 'produto_alterado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.padrao_seguidores WHERE produto = p_produto) THEN
    RAISE EXCEPTION 'O produto já segue o padrão (mudou em outra tela); recarregue antes de continuar'
      USING ERRCODE = 'EA009', HINT = 'vinculo_alterado';
  END IF;
  SELECT pp.personalizacao INTO v_padrao FROM public.padroes_personalizacao pp WHERE pp.categoria = v_categoria FOR UPDATE;
  IF NOT FOUND OR (v_padrao->>'versao')::int IS DISTINCT FROM p_versao_padrao THEN
    RAISE EXCEPTION 'O padrão da categoria mudou depois da prévia; recarregue antes de continuar'
      USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
  END IF;
  v_problemas := public.padrao_mapa_problemas(v_padrao, p_mapa, v_atual);
  IF cardinality(v_problemas) > 0 THEN
    RAISE EXCEPTION 'A correspondência dos campos com o padrão é inválida'
      USING ERRCODE = '22023', DETAIL = array_to_string(v_problemas, ' '), HINT = 'mapa_invalido';
  END IF;
  UPDATE public.products
     SET personalizacao = jsonb_set(public.personalizacao_remapeada(v_padrao, p_mapa), '{versao}', to_jsonb(p_versao_produto + 1))
   WHERE id = p_produto;
  PERFORM public.padrao_sincronizar_vinculos(p_produto, v_categoria);
  INSERT INTO public.padrao_seguidores (produto, categoria, mapa) VALUES (p_produto, v_categoria, p_mapa);
  RETURN p_versao_produto + 1;
END
$$;
REVOKE ALL ON FUNCTION public.seguir_padrao(uuid, jsonb, int, int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.seguir_padrao(uuid, jsonb, int, int) TO authenticated;

-- O produto deixa de seguir o padrão: fica com a configuração e os vínculos que tem
-- (a loja não muda); a versão sobe.
CREATE FUNCTION public.tornar_independente(p_produto uuid, p_versao_produto int)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_versao int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração muda o padrão de um produto' USING ERRCODE = '42501';
  END IF;
  IF p_produto IS NULL OR p_versao_produto IS NULL THEN
    RAISE EXCEPTION 'Dados inválidos' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT (p.personalizacao->>'versao')::int INTO v_versao FROM public.products p WHERE p.id = p_produto FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_versao IS DISTINCT FROM p_versao_produto THEN
    RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', DETAIL = v_versao::text, HINT = 'produto_alterado';
  END IF;
  DELETE FROM public.padrao_seguidores WHERE produto = p_produto;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O produto já não segue o padrão (mudou em outra tela); recarregue antes de continuar'
      USING ERRCODE = 'EA009', HINT = 'vinculo_alterado';
  END IF;
  UPDATE public.products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb(v_versao + 1)) WHERE id = p_produto;
  RETURN v_versao + 1;
END
$$;
REVOKE ALL ON FUNCTION public.tornar_independente(uuid, int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tornar_independente(uuid, int) TO authenticated;

-- Remove o padrão: os seguidores ficam independentes, com a configuração e os
-- vínculos que têm (a loja não muda); a versão de cada um sobe. Devolve quantos eram.
CREATE FUNCTION public.remover_padrao(p_categoria uuid, p_versao_padrao int)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_versao int;
  r record;
  n int := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração remove padrões' USING ERRCODE = '42501';
  END IF;
  IF p_categoria IS NULL OR p_versao_padrao IS NULL THEN
    RAISE EXCEPTION 'Dados inválidos' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT (pp.personalizacao->>'versao')::int INTO v_versao
    FROM public.padroes_personalizacao pp WHERE pp.categoria = p_categoria FOR UPDATE;
  IF NOT FOUND OR v_versao IS DISTINCT FROM p_versao_padrao THEN
    RAISE EXCEPTION 'O padrão foi alterado ou removido em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
  END IF;
  FOR r IN SELECT s.produto FROM public.padrao_seguidores s WHERE s.categoria = p_categoria ORDER BY s.produto LOOP
    UPDATE public.products SET personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb((personalizacao->>'versao')::int + 1))
     WHERE id = r.produto;
    n := n + 1;
  END LOOP;
  DELETE FROM public.padroes_personalizacao WHERE categoria = p_categoria;
  RETURN n;
END
$$;
REVOKE ALL ON FUNCTION public.remover_padrao(uuid, int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remover_padrao(uuid, int) TO authenticated;

-- Exclui a categoria (sem produtos) e o padrão dela juntos, com a versão do padrão
-- que a tela mostrou na confirmação (NULL: a tela não mostrou padrão). Outra tela
-- criou, mudou ou removeu o padrão: EA009, nada muda. A trava da categoria vem
-- antes: quem cria o padrão trava a mesma linha (chave estrangeira), então uma
-- criação em andamento termina antes e é vista aqui, ou espera e não acha mais a
-- categoria. Categoria com produto: a chave dos produtos recusa (23503).
CREATE FUNCTION public.excluir_categoria(p_categoria uuid, p_versao_padrao int)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_versao int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração exclui categorias' USING ERRCODE = '42501';
  END IF;
  IF p_categoria IS NULL THEN
    RAISE EXCEPTION 'Dados inválidos' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.categories c WHERE c.id = p_categoria FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoria não encontrada' USING ERRCODE = 'P0002';
  END IF;
  SELECT (pp.personalizacao->>'versao')::int INTO v_versao
    FROM public.padroes_personalizacao pp WHERE pp.categoria = p_categoria FOR UPDATE;
  IF v_versao IS DISTINCT FROM p_versao_padrao THEN
    RAISE EXCEPTION 'O padrão de personalização desta categoria mudou em outra tela; recarregue antes de excluir'
      USING ERRCODE = 'EA009', HINT = 'padrao_alterado';
  END IF;
  DELETE FROM public.padroes_personalizacao WHERE categoria = p_categoria;
  DELETE FROM public.categories WHERE id = p_categoria;
END
$$;
REVOKE ALL ON FUNCTION public.excluir_categoria(uuid, int) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_categoria(uuid, int) TO authenticated;

-- 6. salvar_produto: a criação pode seguir o padrão -------------------------------------------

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

-- 7. Piso de reversão ---------------------------------------------------------------------------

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
  v_padroes bigint;
  v_seguidores bigint;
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
  -- Onda 3: produto fora da loja não sobrevive a uma volta abaixo dela.
  SELECT count(*) INTO v_fora FROM public.products WHERE situacao <> 'publicado';
  -- Onda 4: com um padrão gravado (com ou sem seguidor), o app anterior não o vê
  -- nem o edita, recusa a personalização dos seguidores e não consegue excluir a
  -- categoria dele (o banco recusa a exclusão direta de categoria com padrão).
  SELECT count(*) INTO v_padroes FROM public.padroes_personalizacao;
  SELECT count(*) INTO v_seguidores FROM public.padrao_seguidores;
  v_pelos_dados := CASE WHEN v_padroes > 0 THEN 'O4' WHEN v_fora > 0 THEN 'O3' WHEN v_configuracoes > 0 THEN 'F2b'
                        WHEN v_pedidos > 0 THEN 'F2a' ELSE 'qualquer' END;
  RETURN jsonb_build_object(
    'pedidos_com_instantaneo', v_pedidos,
    'configuracoes_proprias', v_configuracoes,
    'produtos_nao_publicados', v_fora,
    'padroes', v_padroes,
    'produtos_que_seguem', v_seguidores,
    -- O que os dados exigem e o que a estrutura exige (onda 4: o app da onda 3
    -- funciona com esta estrutura; o padrão só existe para o da onda 4).
    'piso_pelos_dados', v_pelos_dados,
    'piso_pela_estrutura', 'O3',
    'piso', CASE WHEN v_padroes > 0 THEN 'O4' ELSE 'O3' END);
END
$$;
REVOKE ALL ON FUNCTION public.piso_de_reversao() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.piso_de_reversao() TO authenticated, service_role;
