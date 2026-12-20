-- Reversão de 20261226000000_situacao_do_produto.sql (onda 3; docs/MELHORIAS-PAINEL.md §8).
--
-- Volta ao esquema do F4b: sem products.situacao e a regra da imagem, sem as
-- funções de situação e de exclusão, sem a fila das imagens descartadas; as
-- políticas de leitura de antes (todos leem produtos e vínculos) e a exclusão
-- direta de volta; sem a função do histórico do cliente nem a da reserva das
-- imagens. A função de pedido e o piso voltam idênticos aos do F4b
-- (20261225000000) e do F4a (20261224000000).
--
-- Recusada com produto fora da loja (rascunho ou arquivado): sem a situação, ele
-- ficaria à venda (piso pelos dados: O3). Publique ou exclua os rascunhos antes;
-- um arquivado com pedido só volta à loja publicado, por decisão explícita.
-- A fila das imagens descartadas sai junto: o relatório (pnpm imagens:orfas)
-- continua achando os arquivos sem uso.
--
-- ANTES: o app de volta ao do F4b (o da onda 3 lê a coluna). Tudo numa transação;
-- as tabelas são travadas antes; ocupadas por mais de 5 s, nada muda.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.products, public.product_options IN ACCESS EXCLUSIVE MODE;

-- A onda 4 (20261227000000, padrão por categoria) vem por cima e troca o piso e
-- salvar_produto: sai antes (a pilha é linear).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261227000000') THEN
    RAISE EXCEPTION 'A migration da onda 4 (20261227000000) está aplicada: reverta-a antes (supabase/rollbacks/20261227000000_padrao_por_categoria_down.sql).';
  END IF;
END
$$;

DO $$
DECLARE
  v_rascunhos bigint;
  v_arquivados bigint;
BEGIN
  SELECT count(*) FILTER (WHERE situacao = 'rascunho'), count(*) FILTER (WHERE situacao = 'arquivado')
    INTO v_rascunhos, v_arquivados FROM public.products;
  IF v_rascunhos + v_arquivados > 0 THEN
    RAISE EXCEPTION 'Há produtos fora da loja (% rascunhos, % arquivados): sem a situação, ficariam publicados. Publique ou exclua antes.', v_rascunhos, v_arquivados;
  END IF;
END
$$;

-- A função de pedido do F4b (20261225000000), idêntica.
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

-- O piso do F4a (20261224000000), idêntico.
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

-- Leitura de antes.
DROP POLICY "Loja lê os produtos publicados" ON public.products;
CREATE POLICY "Produtos são públicos para leitura" ON public.products FOR SELECT TO public USING (true);
DROP POLICY "Loja lê os vínculos dos produtos publicados" ON public.product_options;
CREATE POLICY "Enable read access for all users on product_options" ON public.product_options FOR SELECT TO public USING (true);

-- Exclusão direta de volta; sem as funções, os gatilhos e a fila.
GRANT DELETE ON public.products TO anon, authenticated;
DROP TRIGGER products_imagens_descartadas ON public.products;
DROP TRIGGER products_situacao_guarda ON public.products;
DROP FUNCTION public.products_imagens_descartadas();
DROP FUNCTION public.products_situacao_guarda();
DROP FUNCTION public.alterar_situacao_produto(uuid, text, text, integer);
DROP FUNCTION public.excluir_produto(uuid, integer);
DROP FUNCTION public.reservar_imagens_para_remocao(integer);
DROP FUNCTION public.produtos_dos_meus_pedidos();
DROP FUNCTION public.caminho_da_imagem(text);
DROP TABLE public.imagens_descartadas;

-- A coluna e a regra da imagem.
ALTER TABLE public.products DROP CONSTRAINT products_publicado_com_imagem;
ALTER TABLE public.products DROP COLUMN situacao;
DROP FUNCTION public.tem_imagem(text[]);

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261226000000';

COMMIT;
