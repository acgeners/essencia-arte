-- Bloco F, etapa F1: personalização configurável por produto (RO-16 e RO-28).
-- Proposta aprovada: docs/PROPOSTA-PERSONALIZACAO.md (§4, §5 e ajustes do §17).
--
-- Só acrescenta; o app atual continua funcionando com este esquema:
--   1. versão única do catálogo (catalogo_versao), que sobe por gatilho ANTES de
--      qualquer mudança em produtos, opções e vínculos (§4.1, §17.2);
--   2. options.cor_hex; tipo e "físico" de uma opção ficam imutáveis (§4.2);
--   3. products.personalizacao: documento por produto, validado aqui, com o
--      índice de referências (chaves reais) e o histórico de versões;
--      todos os produtos recebem a configuração inicial, igual ao comportamento
--      atual (§4.3);
--   4. order_items.personalizacao: o instantâneo do contratado, imutável (§5.7);
--   5. create_order_from_cart: confere a versão do catálogo (EA010), o
--      instantâneo, a soma dos preços e os materiais (existentes e ativos,
--      depois da repetição); estoque por contagem;
--   6. track_order com o nome guardado no instantâneo;
--   7. salvar_produto e vincular_opcao: gravação atômica do painel (§17.1);
--   8. piso_de_reversao (§17.5).
-- Reversão: supabase/rollbacks/20261222000000_personalizacao_down.sql (com trava).

-- ==========================================================================
-- 1. Versão do catálogo
-- ==========================================================================

CREATE TABLE public.catalogo_versao (
  id boolean PRIMARY KEY DEFAULT true CONSTRAINT catalogo_versao_uma_linha CHECK (id),
  versao bigint NOT NULL DEFAULT 1 CONSTRAINT catalogo_versao_positiva CHECK (versao > 0),
  alterado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.catalogo_versao (id) VALUES (true);

ALTER TABLE public.catalogo_versao ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.catalogo_versao FROM PUBLIC, anon, authenticated, service_role;
-- A loja lê a versão antes do catálogo (o servidor a manda na criação do pedido).
GRANT SELECT ON TABLE public.catalogo_versao TO anon, authenticated, service_role;
CREATE POLICY "Versão do catálogo é pública para leitura" ON public.catalogo_versao FOR SELECT USING (true);

CREATE FUNCTION public.catalogo_versao_guarda()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'a versão do catálogo só muda pelos gatilhos do catálogo'
    USING ERRCODE = '42501', HINT = 'catalogo_versao';
END
$$;
REVOKE ALL ON FUNCTION public.catalogo_versao_guarda() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER catalogo_versao_guarda
  BEFORE INSERT OR DELETE ON public.catalogo_versao
  FOR EACH ROW EXECUTE FUNCTION public.catalogo_versao_guarda();

-- Sobe a versão. Gatilho BEFORE por comando: a trava exclusiva da linha da versão
-- vem ANTES de qualquer trava de linha do catálogo (§17.2). Um pedido em
-- andamento segura a versão em modo compartilhado; a mudança espera ele terminar.
CREATE FUNCTION public.catalogo_subir_versao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.catalogo_subir_versao() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER products_catalogo_versao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.products
  FOR EACH STATEMENT EXECUTE FUNCTION public.catalogo_subir_versao();
CREATE TRIGGER options_catalogo_versao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.options
  FOR EACH STATEMENT EXECUTE FUNCTION public.catalogo_subir_versao();
CREATE TRIGGER product_options_catalogo_versao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.product_options
  FOR EACH STATEMENT EXECUTE FUNCTION public.catalogo_subir_versao();

-- ==========================================================================
-- 2. Opções: cor da amostra; tipo e "físico" imutáveis
-- ==========================================================================

ALTER TABLE public.options ADD COLUMN cor_hex text
  CONSTRAINT options_cor_hex_formato CHECK (cor_hex ~ '^#[0-9A-F]{6}$');

-- Os valores da tabela do código (src/lib/colors.ts), para as cores atuais.
UPDATE public.options o SET cor_hex = m.hex
  FROM (VALUES
    ('Rosa Claro', '#F4C2C2'), ('Rosa Escuro', '#C97A7A'), ('Vermelho', '#C0392B'), ('Coral', '#E8836B'),
    ('Lilás', '#C39BD3'), ('Roxo', '#7D3C98'), ('Azul', '#5DADE2'), ('Verde', '#58D68D'),
    ('Amarelo', '#F7DC6F'), ('Branco', '#FDFEFE'), ('Preto', '#2C3E50'), ('Dourado', '#D4AC0D'),
    ('Rosa', '#F4C2C2'), ('Prata', '#BDC3C7'), ('Holográfico', '#E8DAEF')
  ) AS m(nome, hex)
 WHERE o.name = m.nome AND o.type IN ('color', 'tassel_color');

-- O painel só define tipo e "físico" na criação (A12). Mudá-los depois faria uma
-- condição apontar para escolha de outro tipo e desencontraria reservas.
CREATE FUNCTION public.options_imutaveis()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.type IS DISTINCT FROM OLD.type OR NEW.is_tangible IS DISTINCT FROM OLD.is_tangible THEN
    RAISE EXCEPTION 'O tipo e o "físico" de uma opção não mudam depois de criada'
      USING ERRCODE = 'EA011', HINT = 'opcao_imutavel';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.options_imutaveis() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER options_imutaveis BEFORE UPDATE ON public.options
  FOR EACH ROW EXECUTE FUNCTION public.options_imutaveis();

-- ==========================================================================
-- 3. Validação da configuração (mesmos códigos de src/lib/montagem/configuracao.ts;
--    os casos de tests/fixtures/personalizacao/ rodam nos dois)
-- ==========================================================================

-- Peças puras, usadas também na validação do instantâneo (sem leitura de tabela).
-- Todas devolvem false (nunca NULL) para valor ausente ou de outro tipo: um IF NOT
-- ou um CHECK com NULL deixaria passar. CASE garante a ordem (o AND não garante).
CREATE FUNCTION public.personalizacao_inteiro(j jsonb, minimo numeric, maximo numeric)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'number'
              THEN (j::text)::numeric = trunc((j::text)::numeric) AND (j::text)::numeric BETWEEN minimo AND maximo
              ELSE false END
$$;

CREATE FUNCTION public.personalizacao_preco(j jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'number'
              THEN (j::text)::numeric BETWEEN 0 AND 99999.99
               AND (j::text)::numeric * 100 = trunc((j::text)::numeric * 100)
              ELSE false END
$$;

-- Texto de uma linha, sem caracteres de controle (C0, DEL, C1) nem separadores
-- de linha Unicode; "vazio" = só espaços (U+0020).
CREATE FUNCTION public.personalizacao_texto(j jsonb, minimo int, maximo int)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'string'
              THEN char_length(j #>> '{}') <= maximo
               AND char_length(btrim(j #>> '{}', ' ')) >= minimo
               AND (j #>> '{}') !~ '[\x01-\x1f\x7f-\x9f\u2028\u2029]'
              ELSE false END
$$;

CREATE FUNCTION public.personalizacao_uuid(j jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'string'
              THEN (j #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              ELSE false END
$$;

CREATE FUNCTION public.personalizacao_problemas(p_doc jsonb)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_p text[] := '{}';
  v_campos jsonb;
  r record;
  e record;
  c jsonb;
  v_i int;
  v_tipo text;
  v_chaves text[];
  v_ids text[] := '{}';
  v_legados text[] := '{}';
  -- Por campo já visto (as condições só apontam para campos anteriores):
  -- {"<id>": {"tipo": ..., "biblioteca": ... | null, "lista": [ids] | null}}
  v_vistos jsonb := '{}';
  v_lista_ids text[];
  v_min jsonb;
  v_max jsonb;
  v_origem jsonb;
BEGIN
  IF jsonb_typeof(p_doc) IS DISTINCT FROM 'object' THEN
    RETURN ARRAY['documento'];
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_doc) k WHERE k NOT IN ('formato', 'versao', 'campos'))
     OR NOT (p_doc ? 'formato' AND p_doc ? 'versao' AND p_doc ? 'campos')
     OR jsonb_typeof(p_doc->'campos') IS DISTINCT FROM 'array' THEN
    RETURN ARRAY['documento'];
  END IF;
  IF length(p_doc::text) > 65536 THEN v_p := v_p || 'tamanho'::text; END IF;
  IF p_doc->'formato' IS DISTINCT FROM '1'::jsonb THEN v_p := v_p || 'formato'::text; END IF;
  IF NOT public.personalizacao_inteiro(p_doc->'versao', 1, 2147483647) THEN v_p := v_p || 'versao'::text; END IF;
  v_campos := p_doc->'campos';
  IF jsonb_array_length(v_campos) > 30 THEN
    RETURN v_p || 'campos_demais'::text;
  END IF;

  FOR r IN SELECT value AS campo, (ordinality - 1)::int AS i FROM jsonb_array_elements(v_campos) WITH ORDINALITY LOOP
    c := r.campo;
    v_i := r.i;
    IF jsonb_typeof(c) IS DISTINCT FROM 'object' THEN
      v_p := v_p || ('campo@' || v_i);
      CONTINUE;
    END IF;

    v_tipo := CASE WHEN c->'tipo' IN ('"texto"'::jsonb, '"escolha"'::jsonb) THEN c->>'tipo' END;
    IF v_tipo IS NULL THEN v_p := v_p || ('tipo@' || v_i); END IF;

    v_chaves := ARRAY['id', 'tipo', 'rotulo', 'ajuda', 'ativo', 'condicao', 'legado']
      || CASE v_tipo WHEN 'texto' THEN ARRAY['obrigatorio', 'limite', 'preco']
                     WHEN 'escolha' THEN ARRAY['origem', 'min', 'max']
                     ELSE ARRAY[]::text[] END;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(c) k WHERE NOT (k = ANY (v_chaves))) THEN
      v_p := v_p || ('campo@' || v_i);
    END IF;

    IF public.personalizacao_uuid(c->'id') THEN
      v_ids := v_ids || (c->>'id');
    ELSE
      v_p := v_p || ('id@' || v_i);
    END IF;
    IF NOT public.personalizacao_texto(c->'rotulo', 1, 60) THEN v_p := v_p || ('rotulo@' || v_i); END IF;
    IF c ? 'ajuda' AND NOT public.personalizacao_texto(c->'ajuda', 0, 200) THEN v_p := v_p || ('ajuda@' || v_i); END IF;
    IF jsonb_typeof(c->'ativo') IS DISTINCT FROM 'boolean' THEN v_p := v_p || ('ativo@' || v_i); END IF;

    IF c ? 'legado' THEN
      IF jsonb_typeof(c->'legado') IS DISTINCT FROM 'string'
         OR NOT (c->>'legado' IN ('cores', 'glitter', 'cor_tassel', 'nome', 'adicionais'))
         OR (c->>'legado' = 'nome') <> (v_tipo IS NOT DISTINCT FROM 'texto')
         OR v_tipo IS NULL THEN
        v_p := v_p || ('legado@' || v_i);
      ELSE
        v_legados := v_legados || (c->>'legado');
      END IF;
    END IF;

    v_lista_ids := NULL;
    IF v_tipo = 'texto' THEN
      IF jsonb_typeof(c->'obrigatorio') IS DISTINCT FROM 'boolean' THEN v_p := v_p || ('obrigatorio@' || v_i); END IF;
      IF NOT public.personalizacao_inteiro(c->'limite', 1, 200) THEN v_p := v_p || ('limite@' || v_i); END IF;
      IF NOT public.personalizacao_preco(c->'preco') THEN v_p := v_p || ('preco@' || v_i); END IF;
    ELSIF v_tipo = 'escolha' THEN
      v_min := c->'min';
      v_max := c->'max';
      IF NOT public.personalizacao_inteiro(v_min, 0, 100) THEN
        v_p := v_p || ('min@' || v_i);
        v_min := NULL;
      END IF;
      IF NOT (c ? 'max') OR NOT (v_max = 'null'::jsonb OR CASE WHEN public.personalizacao_inteiro(v_max, 1, 100)
              THEN v_min IS NULL OR (v_max::text)::int >= (v_min::text)::int ELSE false END) THEN
        v_p := v_p || ('max@' || v_i);
      END IF;

      v_origem := c->'origem';
      IF jsonb_typeof(v_origem) IS DISTINCT FROM 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(v_origem)) <> 1
         OR NOT (v_origem ? 'biblioteca' OR v_origem ? 'lista') THEN
        v_p := v_p || ('origem@' || v_i);
      ELSIF v_origem ? 'biblioteca' THEN
        IF NOT (v_origem->'biblioteca' IN ('"color"'::jsonb, '"glitter"'::jsonb, '"tassel_color"'::jsonb, '"extra"'::jsonb, '"material"'::jsonb)) THEN
          v_p := v_p || ('biblioteca@' || v_i);
        END IF;
      ELSIF jsonb_typeof(v_origem->'lista') IS DISTINCT FROM 'array'
            OR jsonb_array_length(v_origem->'lista') NOT BETWEEN 1 AND 100 THEN
        v_p := v_p || ('lista@' || v_i);
      ELSE
        v_lista_ids := '{}';
        IF v_min IS NOT NULL AND (v_min::text)::int > jsonb_array_length(v_origem->'lista') THEN
          v_p := v_p || ('min@' || v_i);
        END IF;
        FOR e IN SELECT value AS escolha, (ordinality - 1)::int AS j FROM jsonb_array_elements(v_origem->'lista') WITH ORDINALITY LOOP
          IF jsonb_typeof(e.escolha) IS DISTINCT FROM 'object' THEN
            v_p := v_p || ('escolha@' || v_i || '.' || e.j);
            CONTINUE;
          END IF;
          IF EXISTS (SELECT 1 FROM jsonb_object_keys(e.escolha) k
                      WHERE k NOT IN ('id', 'rotulo', 'material', 'preco', 'ativo', 'condicao')) THEN
            v_p := v_p || ('escolha@' || v_i || '.' || e.j);
          END IF;
          IF public.personalizacao_uuid(e.escolha->'id') THEN
            v_ids := v_ids || (e.escolha->>'id');
            v_lista_ids := v_lista_ids || (e.escolha->>'id');
          ELSE
            v_p := v_p || ('escolha_id@' || v_i || '.' || e.j);
          END IF;
          IF e.escolha ? 'rotulo' AND NOT public.personalizacao_texto(e.escolha->'rotulo', 1, 60) THEN
            v_p := v_p || ('escolha_rotulo@' || v_i || '.' || e.j);
          END IF;
          IF e.escolha ? 'material' AND NOT (CASE WHEN public.personalizacao_uuid(e.escolha->'material')
               THEN EXISTS (SELECT 1 FROM public.options o
                             WHERE o.id = (e.escolha->>'material')::uuid
                               AND o.type IN ('color', 'glitter', 'tassel_color', 'extra', 'material'))
               ELSE false END) THEN
            v_p := v_p || ('material@' || v_i || '.' || e.j);
          END IF;
          IF e.escolha ? 'preco' AND NOT public.personalizacao_preco(e.escolha->'preco') THEN
            v_p := v_p || ('escolha_preco@' || v_i || '.' || e.j);
          END IF;
          IF jsonb_typeof(e.escolha->'ativo') IS DISTINCT FROM 'boolean' THEN
            v_p := v_p || ('escolha_ativo@' || v_i || '.' || e.j);
          END IF;
          IF NOT (e.escolha ? 'rotulo') AND NOT (e.escolha ? 'material') THEN
            v_p := v_p || ('escolha_sem_rotulo@' || v_i || '.' || e.j);
          END IF;
          IF NOT (e.escolha ? 'preco') AND NOT (e.escolha ? 'material') THEN
            v_p := v_p || ('escolha_sem_preco@' || v_i || '.' || e.j);
          END IF;
          IF e.escolha ? 'condicao' THEN
            v_p := v_p || public.personalizacao_condicao_problemas(e.escolha->'condicao', v_vistos, v_i || '.' || e.j);
          END IF;
        END LOOP;
      END IF;
    END IF;

    IF c ? 'condicao' THEN
      v_p := v_p || public.personalizacao_condicao_problemas(c->'condicao', v_vistos, v_i::text);
    END IF;

    IF public.personalizacao_uuid(c->'id') AND v_tipo IS NOT NULL THEN
      v_vistos := v_vistos || jsonb_build_object(c->>'id', jsonb_build_object(
        'tipo', v_tipo,
        'biblioteca', CASE WHEN v_tipo = 'escolha' AND jsonb_typeof(v_origem) = 'object' THEN v_origem->'biblioteca' END,
        'lista', CASE WHEN v_lista_ids IS NOT NULL THEN to_jsonb(v_lista_ids) END));
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM unnest(v_ids) x) <> (SELECT count(DISTINCT x) FROM unnest(v_ids) x) THEN
    v_p := v_p || 'id_repetido'::text;
  END IF;
  IF (SELECT count(*) FROM unnest(v_legados) x) <> (SELECT count(DISTINCT x) FROM unnest(v_legados) x) THEN
    v_p := v_p || 'legado_repetido'::text;
  END IF;
  RETURN v_p;
END
$$;

-- Uma condição: { campo, operador, escolhas? }, só sobre um campo ANTERIOR (sem
-- ciclos por construção). p_vistos tem só os campos anteriores.
CREATE FUNCTION public.personalizacao_condicao_problemas(p_cond jsonb, p_vistos jsonb, p_onde text)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_p text[] := '{}';
  v_ref jsonb;
  v_op text;
BEGIN
  IF jsonb_typeof(p_cond) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_cond) k WHERE k NOT IN ('campo', 'operador', 'escolhas'))
     OR NOT (p_cond ? 'campo' AND p_cond ? 'operador') THEN
    RETURN ARRAY['condicao@' || p_onde];
  END IF;
  v_op := CASE WHEN p_cond->'operador' IN ('"preenchido"'::jsonb, '"vazio"'::jsonb, '"inclui"'::jsonb, '"nao_inclui"'::jsonb)
               THEN p_cond->>'operador' END;
  IF v_op IS NULL THEN v_p := v_p || ('condicao_operador@' || p_onde); END IF;

  v_ref := CASE WHEN jsonb_typeof(p_cond->'campo') = 'string' THEN p_vistos->(p_cond->>'campo') END;
  IF v_ref IS NULL THEN
    v_p := v_p || ('condicao_campo@' || p_onde);
  END IF;

  IF v_op IN ('inclui', 'nao_inclui') THEN
    IF jsonb_typeof(p_cond->'escolhas') IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_cond->'escolhas') NOT BETWEEN 1 AND 100
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_cond->'escolhas') x WHERE NOT public.personalizacao_uuid(x))
       OR (SELECT count(*) FROM jsonb_array_elements_text(p_cond->'escolhas') x)
          <> (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(p_cond->'escolhas') x) THEN
      v_p := v_p || ('condicao_escolhas@' || p_onde);
    ELSIF v_ref IS NOT NULL THEN
      IF v_ref->>'tipo' <> 'escolha' THEN
        v_p := v_p || ('condicao_tipo@' || p_onde);
      ELSIF jsonb_typeof(v_ref->'lista') = 'array' THEN
        IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_cond->'escolhas') x
                    WHERE NOT (v_ref->'lista' ? x)) THEN
          v_p := v_p || ('condicao_escolha@' || p_onde);
        END IF;
      ELSIF jsonb_typeof(v_ref->'biblioteca') = 'string' THEN
        IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_cond->'escolhas') x
                    WHERE NOT EXISTS (SELECT 1 FROM public.options o
                                       WHERE o.id = x::uuid AND o.type = v_ref->>'biblioteca')) THEN
          v_p := v_p || ('condicao_escolha@' || p_onde);
        END IF;
      ELSE
        -- Campo de escolha com origem inválida: não há o que conferir.
        v_p := v_p || ('condicao_escolha@' || p_onde);
      END IF;
    END IF;
  ELSIF p_cond ? 'escolhas' THEN
    v_p := v_p || ('condicao_escolhas@' || p_onde);
  END IF;
  RETURN v_p;
END
$$;

REVOKE ALL ON FUNCTION public.personalizacao_problemas(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.personalizacao_condicao_problemas(jsonb, jsonb, text) FROM PUBLIC, anon, authenticated, service_role;

-- A configuração inicial, igual para todos os produtos (§4.3): os campos de hoje,
-- sem nenhum id de opção (o que cada produto oferece continua em product_options).
-- O modelo recebe os ids dos 5 campos; personalizacao_padrao() os sorteia.
--
-- NÃO MUDAR o modelo: ele é a configuração que um app anterior ao motor (F2a ou
-- antes) reproduz sem ler a configuração, e o piso de reversão o usa para dizer
-- quais produtos têm configuração própria (revisão dos PRs #71 a #73, achado 3).
CREATE FUNCTION public.personalizacao_modelo(p_ids text[])
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object('formato', 1, 'versao', 1, 'campos', jsonb_build_array(
    jsonb_build_object('id', p_ids[1], 'tipo', 'escolha', 'rotulo', 'Cores',
      'origem', jsonb_build_object('biblioteca', 'color'), 'min', 1, 'max', 2, 'ativo', true, 'legado', 'cores'),
    jsonb_build_object('id', p_ids[2], 'tipo', 'escolha', 'rotulo', 'Glitter',
      'origem', jsonb_build_object('biblioteca', 'glitter'), 'min', 0, 'max', 1, 'ativo', true, 'legado', 'glitter'),
    jsonb_build_object('id', p_ids[3], 'tipo', 'escolha', 'rotulo', 'Cor do tassel',
      'origem', jsonb_build_object('biblioteca', 'tassel_color'), 'min', 0, 'max', 1, 'ativo', true, 'legado', 'cor_tassel',
      'condicao', jsonb_build_object('campo', p_ids[2], 'operador', 'preenchido')),
    jsonb_build_object('id', p_ids[4], 'tipo', 'texto', 'rotulo', 'Nome personalizado',
      'obrigatorio', false, 'limite', 15, 'preco', 2, 'ativo', true, 'legado', 'nome'),
    jsonb_build_object('id', p_ids[5], 'tipo', 'escolha', 'rotulo', 'Adicionais',
      'origem', jsonb_build_object('biblioteca', 'extra'), 'min', 0, 'max', null, 'ativo', true, 'legado', 'adicionais')
  ))
$$;
REVOKE ALL ON FUNCTION public.personalizacao_modelo(text[]) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.personalizacao_padrao()
RETURNS jsonb
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT public.personalizacao_modelo(ARRAY(SELECT gen_random_uuid()::text FROM generate_series(1, 5)))
$$;
REVOKE ALL ON FUNCTION public.personalizacao_padrao() FROM PUBLIC, anon, authenticated, service_role;

-- A configuração é a inicial, com os próprios ids, QUALQUER QUE SEJA A VERSÃO?
-- (O conteúdo decide, não o número de revisões: um produto criado já com outra
-- configuração na versão 1 não é "inicial"; um editado e devolvido ao modelo é.)
-- Nunca devolve NULL. Comparação de jsonb: ordem das chaves e escrita dos números
-- (2 e 2.00) não contam; qualquer outra diferença, inclusive um texto de ajuda, conta.
CREATE FUNCTION public.personalizacao_e_inicial(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN jsonb_typeof(p) IS DISTINCT FROM 'object' OR jsonb_typeof(p->'campos') IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(p->'campos') <> 5 THEN false
    ELSE coalesce((p - 'versao') = (public.personalizacao_modelo(ARRAY(
           SELECT c->>'id' FROM jsonb_array_elements(p->'campos') WITH ORDINALITY AS x(c, n) ORDER BY n)) - 'versao'), false)
  END
$$;
REVOKE ALL ON FUNCTION public.personalizacao_e_inicial(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ==========================================================================
-- 4. A configuração no produto, o índice de referências e o histórico
-- ==========================================================================

ALTER TABLE public.products ADD COLUMN personalizacao jsonb;

-- Índice derivado (só os gatilhos escrevem): chaves reais para o que o jsonb cita.
--   material: escolha de lista ligada a uma opção (estoque);
--   condicao: condição sobre escolhas de um campo de biblioteca (a opção tem de
--             continuar vinculada ao produto; diferida até o fim da transação).
CREATE TABLE public.personalizacao_referencias (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  produto uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  opcao uuid NOT NULL,
  uso text NOT NULL CONSTRAINT personalizacao_referencias_uso CHECK (uso IN ('material', 'condicao')),
  campo uuid NOT NULL,
  vinculo_produto uuid,
  CONSTRAINT personalizacao_referencias_opcao_fkey
    FOREIGN KEY (opcao) REFERENCES public.options(id) ON DELETE NO ACTION,
  -- RESTRICT não pode ser diferido no PostgreSQL: NO ACTION diferido (§17.3).
  CONSTRAINT personalizacao_referencias_vinculo_fkey
    FOREIGN KEY (vinculo_produto, opcao) REFERENCES public.product_options(product_id, option_id)
    ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT personalizacao_referencias_vinculo_coerente
    CHECK ((uso = 'condicao') = (vinculo_produto IS NOT NULL) AND (vinculo_produto IS NULL OR vinculo_produto = produto))
);
CREATE INDEX personalizacao_referencias_produto ON public.personalizacao_referencias (produto);
CREATE INDEX personalizacao_referencias_opcao ON public.personalizacao_referencias (opcao);
CREATE INDEX personalizacao_referencias_vinculo ON public.personalizacao_referencias (vinculo_produto, opcao);

CREATE TABLE public.personalizacao_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  produto uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  versao int NOT NULL,
  configuracao jsonb NOT NULL,
  gravado_em timestamptz NOT NULL DEFAULT now(),
  gravado_por uuid,
  CONSTRAINT personalizacao_historico_versao UNIQUE (produto, versao)
);

ALTER TABLE public.personalizacao_referencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personalizacao_historico ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.personalizacao_referencias FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.personalizacao_historico FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.personalizacao_referencias TO authenticated;
GRANT SELECT ON TABLE public.personalizacao_historico TO authenticated;
CREATE POLICY "Administração lê as referências da personalização" ON public.personalizacao_referencias
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "Administração lê o histórico da personalização" ON public.personalizacao_historico
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- Antes de gravar: configuração padrão quando ausente (até o F4), validação e
-- versão de 1 em 1.
CREATE FUNCTION public.products_personalizacao_guarda()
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
CREATE TRIGGER products_personalizacao_guarda
  BEFORE INSERT OR UPDATE OF personalizacao ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_personalizacao_guarda();

-- Depois de gravar: reescreve o índice de referências e guarda a versão no histórico.
CREATE FUNCTION public.products_personalizacao_registro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.personalizacao IS NOT DISTINCT FROM OLD.personalizacao THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.personalizacao_referencias WHERE produto = NEW.id;
  -- Materiais das escolhas de lista.
  INSERT INTO public.personalizacao_referencias (produto, opcao, uso, campo)
  SELECT NEW.id, (x->>'material')::uuid, 'material', (c->>'id')::uuid
    FROM jsonb_array_elements(NEW.personalizacao->'campos') c,
         jsonb_array_elements(coalesce(c->'origem'->'lista', '[]'::jsonb)) x
   WHERE x ? 'material';
  -- Condições (de campo e de escolha de lista) sobre escolhas de um campo de biblioteca.
  INSERT INTO public.personalizacao_referencias (produto, opcao, uso, campo, vinculo_produto)
  SELECT NEW.id, op::uuid, 'condicao', (cond.dono)::uuid, NEW.id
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

  INSERT INTO public.personalizacao_historico (produto, versao, configuracao, gravado_por)
  VALUES (NEW.id, (NEW.personalizacao->>'versao')::int, NEW.personalizacao, auth.uid());
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.products_personalizacao_registro() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER products_personalizacao_registro
  AFTER INSERT OR UPDATE OF personalizacao ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_personalizacao_registro();

-- Configuração inicial de todos os produtos (versão 1), pelos gatilhos acima.
UPDATE public.products SET personalizacao = public.personalizacao_padrao();
ALTER TABLE public.products ALTER COLUMN personalizacao SET NOT NULL;

-- ==========================================================================
-- 5. O instantâneo no item do pedido
-- ==========================================================================

CREATE FUNCTION public.instantaneo_valido(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p IS NULL OR coalesce(jsonb_typeof(p) = 'object' AND (
    true
    AND length(p::text) <= 65536
    AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('v', 'config_versao', 'catalogo_versao', 'produto', 'campos'))
    AND p->'v' = '1'::jsonb
    AND public.personalizacao_inteiro(p->'config_versao', 1, 2147483647)
    AND public.personalizacao_inteiro(p->'catalogo_versao', 1, 9223372036854775807)
    AND jsonb_typeof(p->'produto') = 'object'
    AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p->'produto') k WHERE k NOT IN ('id', 'nome', 'preco_base'))
    AND public.personalizacao_uuid(p->'produto'->'id')
    AND public.personalizacao_texto(p->'produto'->'nome', 1, 500)
    AND public.personalizacao_preco(p->'produto'->'preco_base')
    AND jsonb_typeof(p->'campos') = 'array'
    AND jsonb_array_length(p->'campos') <= 30
    AND (SELECT count(*) = count(DISTINCT c->>'id') FROM jsonb_array_elements(p->'campos') c)
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p->'campos') c
       WHERE jsonb_typeof(c) <> 'object'
          OR NOT public.personalizacao_uuid(c->'id')
          OR NOT public.personalizacao_texto(c->'rotulo', 1, 60)
          OR NOT public.personalizacao_preco(c->'preco')
          OR NOT CASE c->>'tipo'
            WHEN 'texto' THEN
              NOT EXISTS (SELECT 1 FROM jsonb_object_keys(c) k WHERE k NOT IN ('id', 'rotulo', 'tipo', 'preco', 'texto'))
              AND public.personalizacao_texto(c->'texto', 1, 200)
              AND (c->>'texto') = btrim(c->>'texto', ' ')
            WHEN 'escolha' THEN
              NOT EXISTS (SELECT 1 FROM jsonb_object_keys(c) k WHERE k NOT IN ('id', 'rotulo', 'tipo', 'preco', 'escolhas'))
              AND jsonb_typeof(c->'escolhas') = 'array'
              AND jsonb_array_length(c->'escolhas') BETWEEN 1 AND 100
              AND (SELECT count(*) = count(DISTINCT x->>'id') FROM jsonb_array_elements(c->'escolhas') x)
              AND NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements(c->'escolhas') x
                 WHERE jsonb_typeof(x) <> 'object'
                    OR EXISTS (SELECT 1 FROM jsonb_object_keys(x) k WHERE k NOT IN ('id', 'rotulo', 'opcao', 'preco'))
                    OR NOT public.personalizacao_uuid(x->'id')
                    OR NOT public.personalizacao_texto(x->'rotulo', 1, 500)
                    OR NOT (x->'opcao' = 'null'::jsonb OR public.personalizacao_uuid(x->'opcao'))
                    OR NOT public.personalizacao_preco(x->'preco'))
              AND (c->>'preco')::numeric = (SELECT sum((x->>'preco')::numeric) FROM jsonb_array_elements(c->'escolhas') x)
            ELSE false END)
  ), false)
$$;

ALTER TABLE public.order_items ADD COLUMN personalizacao jsonb
  CONSTRAINT order_items_personalizacao_formato CHECK (public.instantaneo_valido(personalizacao));

-- A guarda das linhas passa a proteger também o instantâneo: só a criação do
-- pedido o grava, e ninguém o altera depois (o contratado não muda).
CREATE OR REPLACE FUNCTION public.order_items_linha_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_setting('essencia.criando_pedido', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.linha_hash IS NOT NULL THEN
    RAISE EXCEPTION 'linha_hash só é gravado pela criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.linha_hash IS DISTINCT FROM OLD.linha_hash THEN
    RAISE EXCEPTION 'linha_hash não pode ser alterado depois da criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.personalizacao IS NOT NULL THEN
    RAISE EXCEPTION 'a personalização do item só é gravada pela criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.personalizacao IS DISTINCT FROM OLD.personalizacao THEN
    RAISE EXCEPTION 'a personalização contratada não pode ser alterada'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
-- O gatilho disparava só com linha_hash na lista do UPDATE: passa a disparar
-- também com o instantâneo.
DROP TRIGGER order_items_linha_guard ON public.order_items;
CREATE TRIGGER order_items_linha_guard
  BEFORE INSERT OR UPDATE OF linha_hash, personalizacao ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_linha_guard();

-- ==========================================================================
-- 6. Criação do pedido: versão do catálogo, instantâneo e estoque por contagem
-- ==========================================================================

DROP FUNCTION public.create_order_from_cart(text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb);

CREATE FUNCTION public.create_order_from_cart(
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_customer_notes text,
  p_customer_id uuid,
  p_subtotal numeric,
  p_shipping_cost numeric,
  p_total numeric,
  p_deposit numeric,
  p_balance numeric,
  p_shipping_id uuid,
  p_shipping_address jsonb,
  p_items jsonb,
  p_conteudo_hash text DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_pix_copia_e_cola text DEFAULT NULL,
  p_pix_txid text DEFAULT NULL,
  p_origem jsonb DEFAULT NULL,
  p_catalogo_versao bigint DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET lock_timeout TO '5s'
AS $function$
DECLARE
  v_order_id uuid;
  v_order_code text;
  v_order_item_id uuid;
  v_item jsonb;
  v_extra record;
  v_hashes text[] := '{}';
  v_existente uuid;
  -- Unidades por opção física: a baixa e o registro da reserva (item 37).
  v_necessidade jsonb;
  v_faltas jsonb;
  v_constraint text;
  -- Limites contra abuso (item 39b)
  v_telefone text := public.telefone_normalizado(p_customer_phone);
  v_origem text;
  v_situacao_origem text;
  v_h text;
  -- Bloco F
  v_catalogo bigint;
  v_personalizados boolean;
BEGIN
  -- 1. Formato -------------------------------------------------------------
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'O pedido precisa ter de 1 a 20 itens' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i
              WHERE jsonb_typeof(i) <> 'object' OR (i->>'product_id') IS NULL) THEN
    RAISE EXCEPTION 'Item sem produto' USING ERRCODE = '22023';
  END IF;
  -- COE-25: um adicional uma vez por item (antes, a chave de order_item_extras
  -- dava um erro genérico no meio da gravação).
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(p_items) WITH ORDINALITY AS i(item, n),
           jsonb_array_elements(coalesce(i.item->'extras', '[]'::jsonb)) AS x(extra)
     GROUP BY i.n, x.extra->>'id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Adicional repetido no mesmo item' USING ERRCODE = '22023', HINT = 'adicional_repetido';
  END IF;

  -- Bloco F: item com o instantâneo do contratado. Só com a versão do catálogo
  -- (a garantia de que ele foi montado sobre o catálogo atual), sem os campos
  -- fixos (senão o estoque contaria duas vezes), do mesmo produto e com o preço
  -- igual à soma. Aqui só o que depende da entrada; o que depende do catálogo de
  -- agora (materiais existentes e ativos) fica para 2b''.
  v_personalizados := EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i WHERE i ? 'personalizacao');
  IF v_personalizados THEN
    IF p_catalogo_versao IS NULL THEN
      RAISE EXCEPTION 'Peça personalizada sem a versão do catálogo' USING ERRCODE = '22023', HINT = 'sem_versao_catalogo';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_items) i
       WHERE i ? 'personalizacao' AND (
             NOT public.instantaneo_valido(i->'personalizacao')
          OR i->'personalizacao' = 'null'::jsonb
          OR nullif(i->>'primary_color_id', '') IS NOT NULL OR nullif(i->>'secondary_color_id', '') IS NOT NULL
          OR nullif(i->>'glitter_id', '') IS NOT NULL OR nullif(i->>'tassel_color_id', '') IS NOT NULL
          OR nullif(i->>'packaging_id', '') IS NOT NULL OR nullif(btrim(i->>'personalization_name'), '') IS NOT NULL
          OR jsonb_array_length(coalesce(i->'extras', '[]'::jsonb)) > 0
          OR i->'personalizacao'->'produto'->>'id' IS DISTINCT FROM i->>'product_id'
          OR (i->>'price')::numeric IS DISTINCT FROM
             (i->'personalizacao'->'produto'->>'preco_base')::numeric
             + coalesce((SELECT sum((c->>'preco')::numeric) FROM jsonb_array_elements(i->'personalizacao'->'campos') c), 0))
    ) THEN
      RAISE EXCEPTION 'Personalização da peça inválida' USING ERRCODE = '22023', HINT = 'personalizacao_invalida';
    END IF;
    -- Materiais: conferidos em 2b'' (depois da repetição, sob a versão).
  END IF;

  -- Caminho anterior fechado: sem a identificação da compra (o app publicado
  -- antes do item 38 chamava com 13 parâmetros), nada é gravado.
  IF p_conteudo_hash IS NULL THEN
    RAISE EXCEPTION 'Pedido sem a identificação da compra: o site foi atualizado. Recarregue a página e confirme de novo.'
      USING ERRCODE = 'EA004', HINT = 'caminho_anterior_fechado';
  END IF;
  SELECT coalesce(array_agg(i.item->>'linha_hash' ORDER BY i.n), '{}') INTO v_hashes
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS i(item, n);
  IF p_conteudo_hash !~ '^[0-9a-f]{64}$'
     OR p_code IS NULL OR p_code !~ '^PED-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
     OR p_pix_txid IS DISTINCT FROM replace(p_code, '-', '')
     OR p_pix_copia_e_cola IS NULL
     OR EXISTS (SELECT 1 FROM unnest(v_hashes) h WHERE h IS NULL OR h !~ '^[0-9a-f]{64}$')
     OR (SELECT count(DISTINCT h) FROM unnest(v_hashes) h) <> cardinality(v_hashes) THEN
    RAISE EXCEPTION 'Compra com identificação ou pagamento inválidos' USING ERRCODE = '22023';
  END IF;

  -- Origem da conexão (item 39b): {"situacao": "ok", "hash": "<HMAC>"}, ou
  -- {"situacao": "sem_configuracao" | "sem_ip"}. Sem o parâmetro: app anterior
  -- à 39b. Sem origem, só o limite por telefone vale (a loja continua vendendo).
  IF p_origem IS NULL THEN
    v_situacao_origem := 'app_anterior';
  ELSE
    v_situacao_origem := p_origem->>'situacao';
    v_origem := p_origem->>'hash';
    IF v_situacao_origem IS NULL OR v_situacao_origem NOT IN ('ok', 'sem_configuracao', 'sem_ip')
       OR (v_situacao_origem = 'ok') <> (v_origem IS NOT NULL)
       OR (v_origem IS NOT NULL AND v_origem !~ '^[0-9a-f]{64}$') THEN
      RAISE EXCEPTION 'Origem da compra inválida' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- 2a. Travas pelas linhas da sacola, em ordem (sem ciclo entre compras com
  --     linhas em comum). Uma compra com alguma linha igual, em andamento em
  --     outra transação, é esperada aqui: quando ela termina, a busca abaixo vê
  --     o pedido dela (gravado) ou nada (desfeito). Assim uma repetição ou uma
  --     compra sobreposta nunca é confundida com compra nova nem esbarra em limite.
  FOR v_h IN SELECT DISTINCT h FROM unnest(v_hashes) h ORDER BY h LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:linha:' || v_h, 0));
  END LOOP;

  -- 2b. Compra já registrada: devolve o pedido, sem tocar no estoque nem nos
  --     limites (recuperar uma compra nunca é uma compra nova). Vem antes da
  --     versão do catálogo: uma mudança no catálogo não impede reconhecer a
  --     repetição (bloco F, §4.5).
  v_existente := (SELECT oi.order_id FROM order_items oi
                   WHERE oi.linha_hash = ANY (v_hashes)
                   ORDER BY oi.created_at, oi.id LIMIT 1);
  IF v_existente IS NOT NULL THEN
    RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
  END IF;

  -- 2b'. Versão do catálogo (bloco F, §4.1 e §17.2): trava COMPARTILHADA, antes
  --      de qualquer trava de linha do catálogo (as das chaves estrangeiras dos
  --      itens vêm depois). Uma mudança do catálogo espera este pedido terminar,
  --      e este pedido espera uma mudança em andamento: nada muda entre a
  --      conferência e a gravação. Diferente da usada na validação: nada é gravado.
  SELECT cv.versao INTO v_catalogo FROM public.catalogo_versao cv WHERE cv.id FOR SHARE;
  IF p_catalogo_versao IS NOT NULL AND v_catalogo IS DISTINCT FROM p_catalogo_versao THEN
    RAISE EXCEPTION 'O catálogo mudou desde a validação da compra'
      USING ERRCODE = 'EA010', DETAIL = v_catalogo::text, HINT = 'catalogo_mudou';
  END IF;

  -- 2b''. Peças com instantâneo: materiais existentes e ATIVOS (revisão dos PRs
  --       #71 a #73, achado 2; ativo como a loja o lê: is_active = true). O
  --       produto não tem "ativo" (a loja mostra todos); a chave estrangeira do
  --       item garante que existe.
  --       Depois da repetição (2b): uma compra já registrada continua reconhecida
  --       mesmo que um material tenha sido desativado ou removido depois. Sob a
  --       trava da versão do catálogo (2b'): nada disto muda até a gravação. Com
  --       a versão conferida, o app já não ofereceria nada inativo; isto fecha a
  --       chamada direta e um defeito do app. Só para pedidos novos: o CHECK do
  --       instantâneo (instantaneo_valido) não depende do catálogo de agora.
  IF v_personalizados THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_items) i,
                    jsonb_array_elements(i->'personalizacao'->'campos') c,
                    jsonb_array_elements(coalesce(c->'escolhas', '[]'::jsonb)) x
       WHERE jsonb_typeof(x->'opcao') = 'string'
         AND NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = (x->>'opcao')::uuid AND o.is_active IS TRUE)
    ) THEN
      RAISE EXCEPTION 'Material inexistente ou inativo na personalização' USING ERRCODE = '22023', HINT = 'material_indisponivel';
    END IF;
  END IF;

  -- 2c. Travas por telefone e por origem, nessa ordem e sempre depois das
  --     linhas: dois pedidos novos simultâneos da mesma pessoa se esperam e não
  --     passam juntos do limite.
  PERFORM pg_advisory_xact_lock(hashtextextended('essencia:telefone:' || v_telefone, 0));
  IF v_origem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:origem:' || v_origem, 0));
  END IF;

  -- 2d. Limites (item 39b, aprovados em 2026-12-13). Pedidos cancelados ou pagos
  --     não contam como "aguardando pagamento"; o limite por hora conta todo
  --     pedido novo da origem, qualquer que seja o status depois.
  IF (SELECT count(*) FROM orders o
       WHERE o.status = 'pending_payment' AND public.telefone_normalizado(o.customer_phone) = v_telefone) >= 3 THEN
    RAISE EXCEPTION 'Limite de pedidos aguardando pagamento para este telefone'
      USING ERRCODE = 'EA005', HINT = 'limite_telefone';
  END IF;
  IF v_origem IS NOT NULL AND (
       (SELECT count(*) FROM compras_por_origem c JOIN orders o ON o.id = c.order_id
         WHERE c.origem = v_origem AND o.status = 'pending_payment' AND c.criado_em > now() - interval '72 hours') >= 5
       OR (SELECT count(*) FROM compras_por_origem c
            WHERE c.origem = v_origem AND c.criado_em > now() - interval '1 hour') >= 10) THEN
    RAISE EXCEPTION 'Limite de pedidos para esta origem'
      USING ERRCODE = 'EA006', HINT = 'limite_origem';
  END IF;

  -- 3. Quanto sai de cada opção física: as opções de cada item (campos fixos ou
  --    instantâneo), a forma de envio uma vez por item e os adicionais. Cada
  --    escolha conta uma unidade, mesmo repetindo o material (sem DISTINCT).
  SELECT coalesce(jsonb_object_agg(u.option_id::text, u.n), '{}'::jsonb) INTO v_necessidade
    FROM (
      SELECT x.option_id, count(*)::int AS n
        FROM (
          SELECT unnest(ARRAY[(i->>'primary_color_id')::uuid, (i->>'secondary_color_id')::uuid,
                              (i->>'glitter_id')::uuid, (i->>'tassel_color_id')::uuid,
                              (i->>'packaging_id')::uuid, p_shipping_id]) AS option_id
            FROM jsonb_array_elements(p_items) i
          UNION ALL
          SELECT (e->>'id')::uuid
            FROM jsonb_array_elements(p_items) i,
                 jsonb_array_elements(coalesce(i->'extras', '[]'::jsonb)) e
          UNION ALL
          SELECT (x->>'opcao')::uuid
            FROM jsonb_array_elements(p_items) i,
                 jsonb_array_elements(coalesce(i->'personalizacao'->'campos', '[]'::jsonb)) c,
                 jsonb_array_elements(coalesce(c->'escolhas', '[]'::jsonb)) x
           WHERE jsonb_typeof(x->'opcao') = 'string'
        ) x
        JOIN options o ON o.id = x.option_id AND o.is_tangible
       GROUP BY x.option_id
    ) u;

  -- 4. Código: o do servidor (é o txid do PIX).
  v_order_code := p_code;

  -- 5. Pedido e itens. As linhas são gravadas ANTES de travar o estoque: uma
  --    repetição simultânea da mesma compra espera aqui (índice único) e, quando
  --    a primeira termina, devolve o mesmo pedido, sem disputar o estoque.
  PERFORM set_config('essencia.criando_pedido', 'on', true);
  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  BEGIN
    INSERT INTO orders (
      code, status, customer_name, customer_phone, customer_email, customer_notes,
      subtotal, shipping_cost, total, deposit, balance, customer_id,
      shipping_zip_code, shipping_street, shipping_number, shipping_complement,
      shipping_district, shipping_city, shipping_state,
      estoque_reservado, conteudo_hash, pix_copia_e_cola, pix_txid
    ) VALUES (
      v_order_code, 'pending_payment', p_customer_name, p_customer_phone, p_customer_email, p_customer_notes,
      p_subtotal, p_shipping_cost, p_total, p_deposit, p_balance, p_customer_id,
      NULLIF(btrim(p_shipping_address->>'zip_code'), ''),
      NULLIF(btrim(p_shipping_address->>'street'), ''),
      NULLIF(btrim(p_shipping_address->>'number'), ''),
      NULLIF(btrim(p_shipping_address->>'complement'), ''),
      NULLIF(btrim(p_shipping_address->>'district'), ''),
      NULLIF(btrim(p_shipping_address->>'city'), ''),
      NULLIF(btrim(p_shipping_address->>'state'), ''),
      v_necessidade, p_conteudo_hash, p_pix_copia_e_cola, p_pix_txid
    ) RETURNING id INTO v_order_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
      -- created_at pelo relógio: os itens ficam na ordem da sacola.
      INSERT INTO order_items (
        order_id, product_id, personalization_name, primary_color_id, secondary_color_id,
        glitter_id, tassel_color_id, packaging_id, shipping_id, price, linha_hash, personalizacao, created_at
      ) VALUES (
        v_order_id,
        (v_item->>'product_id')::uuid,
        NULLIF(btrim(v_item->>'personalization_name'), ''),
        (v_item->>'primary_color_id')::uuid,
        (v_item->>'secondary_color_id')::uuid,
        (v_item->>'glitter_id')::uuid,
        (v_item->>'tassel_color_id')::uuid,
        (v_item->>'packaging_id')::uuid,
        p_shipping_id,
        (v_item->>'price')::numeric,
        v_item->>'linha_hash',
        v_item->'personalizacao',
        clock_timestamp()
      ) RETURNING id INTO v_order_item_id;

      FOR v_extra IN
        SELECT * FROM jsonb_to_recordset(coalesce(v_item->'extras', '[]'::jsonb)) AS x(id uuid, price numeric)
      LOOP
        INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
        VALUES (v_order_item_id, v_extra.id, v_extra.price);
      END LOOP;
    END LOOP;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    PERFORM set_config('essencia.criando_pedido', 'off', true);
    PERFORM set_config('essencia.registrando_reserva', 'off', true);
    IF v_constraint = 'order_items_linha_hash_key' THEN
      -- Outra transação gravou a mesma linha e terminou: a compra existe.
      v_existente := (SELECT oi.order_id FROM order_items oi
                       WHERE oi.linha_hash = ANY (v_hashes)
                       ORDER BY oi.created_at, oi.id LIMIT 1);
      RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
    ELSIF v_constraint = 'orders_code_key' THEN
      -- Colisão de código (~1 em 10^12): o servidor gera outro código e outro PIX.
      RAISE EXCEPTION 'Código de pedido já usado' USING ERRCODE = 'EA003';
    END IF;
    RAISE;
  END;

  -- 6. Estoque: trava em ordem de option_id (a do cancelamento), confere tudo
  --    e só então baixa. Faltando algo, nada é gravado.
  PERFORM 1
     FROM inventory inv
    WHERE inv.option_id IN (SELECT k::uuid FROM jsonb_object_keys(v_necessidade) k)
    ORDER BY inv.option_id
      FOR UPDATE OF inv;

  SELECT jsonb_agg(jsonb_build_object('opcao', o.name, 'disponivel', coalesce(inv.quantity, 0), 'pedido', n.value::int)
                   ORDER BY o.name)
    INTO v_faltas
    FROM jsonb_each_text(v_necessidade) n
    JOIN options o ON o.id = n.key::uuid
    LEFT JOIN inventory inv ON inv.option_id = n.key::uuid
   WHERE coalesce(inv.quantity, 0) < n.value::int;

  IF v_faltas IS NOT NULL THEN
    -- "fora de estoque" na mensagem (o app anterior reconhecia por ela).
    RAISE EXCEPTION 'Item fora de estoque: %',
      (SELECT string_agg(f->>'opcao', ', ') FROM jsonb_array_elements(v_faltas) f)
      USING ERRCODE = 'EA002', DETAIL = v_faltas::text;
  END IF;

  UPDATE inventory inv
     SET quantity = inv.quantity - n.value::int
    FROM jsonb_each_text(v_necessidade) n
   WHERE inv.option_id = n.key::uuid;

  PERFORM set_config('essencia.criando_pedido', 'off', true);
  PERFORM set_config('essencia.registrando_reserva', 'off', true);

  -- 7. Origem do pedido (item 39b): na mesma transação; uma recusa desfaz tudo,
  --    então só pedido gravado conta. Apagada em 72 h (limpar_dados_de_origem).
  INSERT INTO compras_por_origem (order_id, origem, situacao) VALUES (v_order_id, v_origem, v_situacao_origem);

  RETURN v_order_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb, bigint
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb, bigint
) TO service_role;

-- ==========================================================================
-- 7. Acompanhamento: o nome do produto contratado
-- ==========================================================================

CREATE OR REPLACE FUNCTION public.track_order(p_code text)
 RETURNS TABLE(code text, status text, created_at timestamp with time zone, product_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.code, o.status, o.created_at,
         (SELECT coalesce(i.personalizacao->'produto'->>'nome', p.name)
                 || CASE WHEN c.n = 2 THEN ' + 1 item'
                         WHEN c.n > 2 THEN ' + ' || (c.n - 1) || ' itens'
                         ELSE '' END
            FROM public.order_items i
            JOIN public.products p ON p.id = i.product_id
           CROSS JOIN (SELECT count(*) AS n FROM public.order_items WHERE order_id = o.id) c
           WHERE i.order_id = o.id
           ORDER BY i.created_at, i.id
           LIMIT 1)
    FROM public.orders o
   WHERE o.code = upper(btrim(p_code))
$function$;

-- ==========================================================================
-- 8. Gravação atômica do painel (§17.1)
-- ==========================================================================

-- Produto, vínculos (só dos tipos que o formulário edita; os demais, como as
-- embalagens do COE-34, ficam como estão) e, quando enviada, a configuração.
-- p_produto nulo cria. p_versao_esperada: a versão da configuração que a tela
-- leu; diferente, nada é gravado (EA009). Sobe a versão do catálogo ANTES de
-- qualquer trava de linha (§17.2).
CREATE FUNCTION public.salvar_produto(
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

-- Os produtos de uma opção, de uma vez (o formulário da opção).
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

-- ==========================================================================
-- 9. Piso de reversão (§17.5): até onde o app pode voltar, pelos dados
--    - configuração diferente da inicial (personalizacao_e_inicial): F2b;
--    - pedido com instantâneo: F2a (o painel e o acompanhamento o leem);
--    - nenhum dos dois: qualquer versão.
--    Condição para publicar o F3 e o F4: uma mudança no formato aceito pelo
--    banco (personalizacao_problemas) ou no instantâneo atualiza esta função e o
--    seu teste no mesmo PR (docs/PROPOSTA-PERSONALIZACAO.md §18.4).
-- ==========================================================================

CREATE FUNCTION public.piso_de_reversao()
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
