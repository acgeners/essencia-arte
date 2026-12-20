-- Onda 3: rascunho, publicado e arquivado (docs/MELHORIAS-PAINEL.md §8).
--
--   1. products.situacao: 'rascunho', 'publicado' ou 'arquivado'. Os produtos de
--      hoje com imagem ficam publicados (a loja não muda); um sem imagem ficaria
--      rascunho (na produção, nenhum: conferido antes da publicação). O padrão
--      passa a ser rascunho: o produto novo só vai para a loja publicado.
--   2. Produto publicado tem imagem: regra da tabela (CHECK), para toda gravação
--      (função, API direta, restauração). Validada: os dados de hoje a cumprem.
--      O catálogo fictício das migrations (sem imagem) é tratado no ambiente local
--      (scripts/db-local.mjs), sem exceção aqui.
--   3. Transições (gatilho, para toda gravação): rascunho → publicado ou
--      arquivado; publicado → arquivado; arquivado → rascunho (restaurar).
--   4. alterar_situacao_produto: a mudança com o estado que a tela conferiu (a
--      situação e a versão da configuração; EA009 se outra tela mudou). Trava a
--      versão do catálogo antes do produto, como salvar_produto (§17.2). Sobe a
--      versão da configuração, como toda gravação do produto: uma tela aberta
--      antes (formulário ou editor) recebe EA009 ao salvar, em vez de gravar num
--      produto que mudou de situação.
--   5. excluir_produto: só rascunho ou arquivado, sem pedido; a exclusão direta
--      pela API sai (a chave estrangeira dos itens continua a última garantia).
--   6. Leitura: a loja (visitante e cliente) só lê os publicados e os vínculos
--      deles; a administração continua lendo tudo. O histórico do cliente lê só
--      o nome dos produtos dos próprios pedidos (produtos_dos_meus_pedidos), sem
--      a linha do produto fora da loja.
--   7. A função de pedido recusa produto fora da loja (corpo do F4b com a recusa).
--   8. imagens_descartadas: a fila dos arquivos do app (pasta products/) que
--      saíram de um produto, gravada na mesma transação. O servidor reserva o que
--      nenhum produto usa (sob a trava da versão do catálogo), remove do Storage e
--      deixa a lápide; uma referência a um caminho reservado ou removido é recusada
--      (src/server/catalogo/imagens.ts).
--   9. Piso de reversão: O3 (o app anterior cria rascunhos que não publica e não
--      exclui produtos); pelos dados, O3 com produto fora da loja.
--
-- Compatibilidade: o app no ar (F4b) lê products sem filtro; a política nova
-- esconde dele, como visitante, o que não está publicado, e a função de pedido
-- recusa. Publicação: esta migration ANTES do app da onda 3 (que lê a coluna).
-- Reversão: supabase/rollbacks/20261226000000_situacao_do_produto_down.sql.

-- 1. Situação --------------------------------------------------------------------

CREATE FUNCTION public.tem_imagem(p_imagens text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM unnest(coalesce(p_imagens, '{}'::text[])) u WHERE btrim(u) <> '')
$$;

ALTER TABLE public.products ADD COLUMN situacao text NOT NULL DEFAULT 'publicado'
  CONSTRAINT products_situacao_valida CHECK (situacao IN ('rascunho', 'publicado', 'arquivado'));

DO $$
BEGIN
  -- Só com produto sem imagem (na produção, nenhum): a gravação sobe a versão do catálogo.
  IF EXISTS (SELECT 1 FROM public.products WHERE NOT public.tem_imagem(images)) THEN
    UPDATE public.products SET situacao = 'rascunho' WHERE NOT public.tem_imagem(images);
  END IF;
END
$$;

ALTER TABLE public.products ALTER COLUMN situacao SET DEFAULT 'rascunho';

-- 2. Publicado tem imagem ----------------------------------------------------------

ALTER TABLE public.products ADD CONSTRAINT products_publicado_com_imagem
  CHECK (situacao <> 'publicado' OR public.tem_imagem(images));

-- 3. Transições ---------------------------------------------------------------------

CREATE FUNCTION public.products_situacao_guarda()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.situacao IS DISTINCT FROM OLD.situacao AND NOT (
       (OLD.situacao = 'rascunho' AND NEW.situacao IN ('publicado', 'arquivado'))
    OR (OLD.situacao = 'publicado' AND NEW.situacao = 'arquivado')
    OR (OLD.situacao = 'arquivado' AND NEW.situacao = 'rascunho')) THEN
    RAISE EXCEPTION 'Mudança de situação não permitida: de % para %', OLD.situacao, NEW.situacao
      USING ERRCODE = '22023', HINT = 'transicao_invalida';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.products_situacao_guarda() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER products_situacao_guarda
  BEFORE UPDATE OF situacao ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_situacao_guarda();

-- 4. Mudança de situação com o estado conferido ---------------------------------------

CREATE FUNCTION public.alterar_situacao_produto(p_produto uuid, p_de text, p_para text, p_versao_esperada integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_situacao text;
  v_versao int;
  v_imagens text[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração muda a situação do produto' USING ERRCODE = '42501';
  END IF;
  IF p_produto IS NULL OR p_versao_esperada IS NULL
     OR p_de IS NULL OR p_de NOT IN ('rascunho', 'publicado', 'arquivado')
     OR p_para IS NULL OR p_para NOT IN ('rascunho', 'publicado', 'arquivado')
     OR p_de = p_para THEN
    RAISE EXCEPTION 'Mudança de situação inválida' USING ERRCODE = '22023';
  END IF;
  -- A trava da versão do catálogo antes de qualquer outra (§17.2), como
  -- salvar_produto e alterar_vinculos_da_opcao: as gravações do catálogo passam
  -- uma de cada vez, e uma compra em andamento termina antes (trava compartilhada).
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT p.situacao, (p.personalizacao->>'versao')::int, p.images INTO v_situacao, v_versao, v_imagens
    FROM public.products p WHERE p.id = p_produto FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
  END IF;
  -- O estado que a tela conferiu: a situação e a versão da configuração (que toda
  -- gravação do produto sobe). Outra tela mudou: nada muda.
  IF v_situacao IS DISTINCT FROM p_de OR v_versao IS DISTINCT FROM p_versao_esperada THEN
    RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', DETAIL = v_situacao || '|' || coalesce(v_versao::text, ''), HINT = 'produto_alterado';
  END IF;
  IF p_para = 'publicado' AND NOT public.tem_imagem(v_imagens) THEN
    RAISE EXCEPTION 'Para publicar, o produto precisa de pelo menos uma imagem' USING ERRCODE = '22023', HINT = 'sem_imagem';
  END IF;
  -- A transição é conferida pelo gatilho (products_situacao_guarda); a imagem, pela
  -- regra da tabela. A versão da configuração sobe (o gatilho da configuração confere
  -- e registra no histórico): uma tela aberta antes desta mudança recebe EA009.
  UPDATE public.products
     SET situacao = p_para, personalizacao = jsonb_set(personalizacao, '{versao}', to_jsonb(v_versao + 1))
   WHERE id = p_produto;
  RETURN p_para;
END
$$;
REVOKE ALL ON FUNCTION public.alterar_situacao_produto(uuid, text, text, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.alterar_situacao_produto(uuid, text, text, integer) TO authenticated;

-- 5. Exclusão definitiva ------------------------------------------------------------------

CREATE FUNCTION public.excluir_produto(p_produto uuid, p_versao_esperada integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_situacao text;
  v_versao int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração exclui produtos' USING ERRCODE = '42501';
  END IF;
  IF p_produto IS NULL OR p_versao_esperada IS NULL THEN
    RAISE EXCEPTION 'Exclusão inválida' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalogo_versao SET versao = versao + 1, alterado_em = now() WHERE id;
  SELECT p.situacao, (p.personalizacao->>'versao')::int INTO v_situacao, v_versao
    FROM public.products p WHERE p.id = p_produto FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_versao IS DISTINCT FROM p_versao_esperada THEN
    RAISE EXCEPTION 'O produto foi alterado em outra tela; recarregue antes de continuar'
      USING ERRCODE = 'EA009', DETAIL = v_situacao || '|' || coalesce(v_versao::text, ''), HINT = 'produto_alterado';
  END IF;
  IF v_situacao = 'publicado' THEN
    RAISE EXCEPTION 'Produto publicado não se exclui: arquive antes' USING ERRCODE = '22023', HINT = 'arquivar_antes';
  END IF;
  -- O histórico dos pedidos depende do produto (COE-32). A chave estrangeira dos
  -- itens garante o mesmo; aqui, a mensagem e a dica.
  IF EXISTS (SELECT 1 FROM public.order_items i WHERE i.product_id = p_produto) THEN
    RAISE EXCEPTION 'Produto com pedidos não se exclui' USING ERRCODE = '23503', HINT = 'produto_com_pedido';
  END IF;
  DELETE FROM public.products WHERE id = p_produto;
END
$$;
REVOKE ALL ON FUNCTION public.excluir_produto(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_produto(uuid, integer) TO authenticated;

REVOKE DELETE ON public.products FROM anon, authenticated;

-- 6. Leitura ------------------------------------------------------------------------------

DROP POLICY "Produtos são públicos para leitura" ON public.products;
CREATE POLICY "Loja lê os produtos publicados" ON public.products
  FOR SELECT TO public USING (situacao = 'publicado');
-- O histórico do cliente sem abrir a linha do produto: só o id e o nome dos
-- produtos dos próprios pedidos, em qualquer situação. Os itens antigos (sem o
-- instantâneo) só têm o nome pelo produto; os novos levam o contratado no próprio
-- item. A configuração, o preço e as imagens de agora de um rascunho ou arquivado
-- não saem daqui.
CREATE FUNCTION public.produtos_dos_meus_pedidos()
RETURNS TABLE (produto uuid, nome text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT p.id, p.name
    FROM public.orders o
    JOIN public.order_items i ON i.order_id = o.id
    JOIN public.products p ON p.id = i.product_id
   WHERE (SELECT auth.uid()) IS NOT NULL AND o.customer_id = (SELECT auth.uid())
$$;
REVOKE ALL ON FUNCTION public.produtos_dos_meus_pedidos() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.produtos_dos_meus_pedidos() TO authenticated;

DROP POLICY "Enable read access for all users on product_options" ON public.product_options;
CREATE POLICY "Loja lê os vínculos dos produtos publicados" ON public.product_options
  FOR SELECT TO public USING (EXISTS (
    SELECT 1 FROM public.products p WHERE p.id = product_options.product_id AND p.situacao = 'publicado'));

-- 7. Função de pedido: só produto publicado ------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_order_from_cart(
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
  -- Onda 3
  v_fora_da_loja text;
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
  -- F4b: toda peça leva o instantâneo do contratado. O formato antigo (campos fixos
  -- e "extras", sem instantâneo) acabou: o app manda o instantâneo desde o F2b e
  -- converte a sacola antiga antes de enviar (legado.ts). Recusado sem gravar nada.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i
              WHERE NOT (i ? 'personalizacao') OR i->'personalizacao' = 'null'::jsonb) THEN
    RAISE EXCEPTION 'Peça sem a personalização: o site foi atualizado. Recarregue a página e confirme de novo.'
      USING ERRCODE = '22023', HINT = 'formato_antigo';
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

  -- 2b'''. Onda 3 (docs/MELHORIAS-PAINEL.md §8): só produto publicado é vendido.
  --        Rascunho, arquivado ou inexistente: recusado, com a linha da sacola no
  --        detalhe (o app indica a peça). Como os materiais: depois da repetição (2b:
  --        uma compra já registrada continua reconhecida depois do arquivamento) e
  --        sob a trava da versão do catálogo (2b': mudar a situação sobe a versão;
  --        a mudança espera este pedido terminar, ou este pedido a espera e recebe
  --        EA010). O app não oferece nada fora da loja; isto fecha um defeito do app
  --        e uma sacola antiga que escapasse da validação.
  SELECT t.item->>'linha_hash' INTO v_fora_da_loja
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(item, n)
   WHERE NOT EXISTS (
           SELECT 1 FROM public.products p
            WHERE p.id = CASE WHEN public.personalizacao_uuid(t.item->'product_id') THEN (t.item->>'product_id')::uuid END
              AND p.situacao = 'publicado')
   ORDER BY t.n
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Produto fora da loja' USING ERRCODE = '22023', DETAIL = v_fora_da_loja, HINT = 'produto_indisponivel';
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

  -- 3. Quanto sai de cada opção física: as escolhas do instantâneo de cada item e
  --    a forma de envio uma vez por item. Cada escolha conta uma unidade, mesmo
  --    repetindo o material (sem DISTINCT). F4b: sem os campos fixos e os
  --    adicionais do formato antigo.
  SELECT coalesce(jsonb_object_agg(u.option_id::text, u.n), '{}'::jsonb) INTO v_necessidade
    FROM (
      SELECT x.option_id, count(*)::int AS n
        FROM (
          SELECT p_shipping_id AS option_id
            FROM jsonb_array_elements(p_items) i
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
      -- F4b: só o instantâneo. Os campos fixos e order_item_extras ficam nas
      -- tabelas para os pedidos antigos (lidos pelo painel e pelo acompanhamento).
      INSERT INTO order_items (
        order_id, product_id, shipping_id, price, linha_hash, personalizacao, created_at
      ) VALUES (
        v_order_id,
        (v_item->>'product_id')::uuid,
        p_shipping_id,
        (v_item->>'price')::numeric,
        v_item->>'linha_hash',
        v_item->'personalizacao',
        clock_timestamp()
      ) RETURNING id INTO v_order_item_id;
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

-- 8. Imagens descartadas ----------------------------------------------------------------------

-- O caminho de um arquivo do app no bucket (pasta products/, um nível), ou NULL:
-- outra pasta (as fotos postas à mão), outro bucket, endereço externo ou data:.
-- Comparado pelo caminho, não pelo endereço inteiro (o mesmo arquivo pode vir por
-- outro host, como num backup restaurado no ambiente local).
CREATE FUNCTION public.caminho_da_imagem(p_url text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT substring(p_url from '/storage/v1/object/public/essencia_arte/(products/[^/?#]+)$')
$$;

-- A fila: o que saiu de um produto, gravado na mesma transação da mudança (uma
-- gravação que não terminou não registra nada; uma que terminou nunca se perde).
-- Remoção em três passos:
--   1. reservar_imagens_para_remocao: sob a trava da versão do catálogo, reserva
--      o que nenhum produto usa (reservada_em);
--   2. o servidor remove o arquivo do Storage;
--   3. a linha vira lápide (removida_em) e fica.
-- Um caminho reservado ou removido não volta a ser referenciado (o gatilho
-- recusa). Na dúvida, o arquivo fica: envio incerto nunca é reservado; com falha
-- do Storage (resultado incerto), a reserva fica, com a tentativa e o erro, e a
-- referência continua recusada até a remoção confirmada. Só o servidor lê.
CREATE TABLE public.imagens_descartadas (
  caminho text PRIMARY KEY CHECK (caminho ~ '^products/[^/?#]+$'),
  motivo text NOT NULL CHECK (motivo IN ('retirada', 'produto_excluido', 'envio_sem_gravacao', 'envio_incerto')),
  registrada_em timestamptz NOT NULL DEFAULT now(),
  tentativas integer NOT NULL DEFAULT 0,
  ultimo_erro text,
  reservada_em timestamptz,
  removida_em timestamptz
);
ALTER TABLE public.imagens_descartadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.imagens_descartadas FROM anon, authenticated;

-- Imagens que saíram (atualização ou exclusão) entram na fila; uma que volta a ser
-- usada (por este ou por outro produto) sai dela, se ainda não estiver reservada
-- nem removida. Reservada ou removida, a referência é recusada.
CREATE FUNCTION public.products_imagens_descartadas()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    INSERT INTO public.imagens_descartadas (caminho, motivo)
    SELECT DISTINCT x.c, CASE WHEN TG_OP = 'DELETE' THEN 'produto_excluido' ELSE 'retirada' END
      FROM unnest(OLD.images) u, LATERAL (SELECT public.caminho_da_imagem(u) AS c) x
     WHERE x.c IS NOT NULL
       AND (TG_OP = 'DELETE' OR x.c NOT IN (
             SELECT d FROM unnest(NEW.images) n, LATERAL (SELECT public.caminho_da_imagem(n) AS d) y WHERE y.d IS NOT NULL))
    ON CONFLICT (caminho) DO NOTHING;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF EXISTS (SELECT 1 FROM public.imagens_descartadas f
                WHERE f.caminho IN (SELECT public.caminho_da_imagem(n) FROM unnest(NEW.images) n)
                  AND (f.reservada_em IS NOT NULL OR f.removida_em IS NOT NULL)) THEN
      RAISE EXCEPTION 'Imagem removida ou em remoção do armazenamento: envie a imagem de novo'
        USING ERRCODE = '22023', HINT = 'imagem_removida';
    END IF;
    DELETE FROM public.imagens_descartadas f
     WHERE f.caminho IN (SELECT public.caminho_da_imagem(n) FROM unnest(NEW.images) n);
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.products_imagens_descartadas() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER products_imagens_descartadas
  AFTER INSERT OR UPDATE OF images OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_imagens_descartadas();

-- Reserva para remoção. A trava compartilhada da versão do catálogo vem antes de
-- tudo: toda gravação em products trava a mesma linha para escrever até o fim da
-- transação (pelas funções, que a sobem primeiro, ou pelo gatilho da versão, na
-- gravação direta). Com ela, nenhuma gravação que acrescente uma referência fica
-- em andamento durante a conferência; as que vierem depois veem a reserva e o
-- gatilho as recusa. As compras (trava compartilhada também) não esperam.
-- Uma reserva com mais de 10 minutos (o servidor parou no meio) pode ser refeita:
-- o caminho continua sem referência, porque o gatilho as recusa.
CREATE FUNCTION public.reservar_imagens_para_remocao(p_limite integer)
RETURNS TABLE (caminho text, tentativas integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
BEGIN
  PERFORM 1 FROM public.catalogo_versao WHERE id FOR SHARE;
  -- Em uso (outro produto usa, ou o salvamento incerto gravou): não é órfã; sai da fila.
  DELETE FROM public.imagens_descartadas f
   WHERE f.reservada_em IS NULL AND f.removida_em IS NULL
     AND EXISTS (SELECT 1 FROM public.products p, unnest(p.images) u WHERE public.caminho_da_imagem(u) = f.caminho);
  RETURN QUERY
  UPDATE public.imagens_descartadas f SET reservada_em = now()
   WHERE f.caminho IN (
           SELECT d.caminho FROM public.imagens_descartadas d
            WHERE d.removida_em IS NULL AND d.motivo <> 'envio_incerto'
              AND (d.reservada_em IS NULL OR d.reservada_em < now() - interval '10 minutes')
              AND NOT EXISTS (SELECT 1 FROM public.products p, unnest(p.images) u WHERE public.caminho_da_imagem(u) = d.caminho)
            ORDER BY d.registrada_em
            LIMIT greatest(coalesce(p_limite, 100), 1)
            FOR UPDATE SKIP LOCKED)
  RETURNING f.caminho, f.tentativas;
END
$$;
REVOKE ALL ON FUNCTION public.reservar_imagens_para_remocao(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reservar_imagens_para_remocao(integer) TO service_role;

-- 9. Piso de reversão ----------------------------------------------------------------------------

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
