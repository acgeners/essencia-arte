-- Reversão de 20261222000000_personalizacao.sql (bloco F, etapa F1).
--
-- Volta ao esquema anterior: sem versão do catálogo, sem configuração por
-- produto, sem instantâneo nos itens, sem gravação atômica do painel e sem o
-- piso de reversão; a função de pedido e o acompanhamento voltam aos do item 39b.
--
-- RECUSA (sem confirmação que libere; a recuperação é a correção para a frente):
--   - se algum item de pedido tiver instantâneo (o contratado se perderia e o
--     app anterior não o leria: docs/PROPOSTA-PERSONALIZACAO.md §4.4);
--   - se algum produto tiver configuração diferente da inicial (pelo conteúdo,
--     em qualquer versão: personalizacao_e_inicial), ou se o histórico tiver
--     alguma edição (versão acima de 1), a menos que a sessão declare a
--     exportação prévia:
--       SET essencia.personalizacao_exportada = 'sim';
--     (a configuração própria e o histórico se perderiam).
--
-- ANTES: o app no ar tem de ser anterior ao F2a (o F2a/F2b chamam funções e
-- leem colunas que saem aqui). Tudo numa transação; as tabelas são travadas
-- antes da conferência; ocupadas por mais de 5 s, nada muda.

BEGIN;

SET LOCAL lock_timeout = '5s';
LOCK TABLE public.order_items, public.products, public.options, public.product_options IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  -- O F3 (20261223000000) troca salvar_produto e acrescenta uma função: sai antes.
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261223000000') THEN
    RAISE EXCEPTION 'A migration do F3 (20261223000000) está aplicada: reverta-a antes (supabase/rollbacks/20261223000000_painel_personalizacao_down.sql).';
  END IF;
  IF EXISTS (SELECT 1 FROM public.order_items WHERE personalizacao IS NOT NULL) THEN
    RAISE EXCEPTION 'Há pedidos com o instantâneo da personalização. Reverter apagaria o contratado: faça uma correção para a frente.';
  END IF;
  IF (EXISTS (SELECT 1 FROM public.products WHERE NOT public.personalizacao_e_inicial(personalizacao))
      OR EXISTS (SELECT 1 FROM public.personalizacao_historico WHERE versao > 1))
     AND coalesce(current_setting('essencia.personalizacao_exportada', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há configurações de personalização próprias ou alteradas. Exporte-as (backup) e declare: SET essencia.personalizacao_exportada = ''sim''.';
  END IF;
END
$$;

DROP FUNCTION public.piso_de_reversao();
DROP FUNCTION public.vincular_opcao(uuid, uuid[]);
DROP FUNCTION public.salvar_produto(uuid, jsonb, text[], int);

-- Acompanhamento como antes.
CREATE OR REPLACE FUNCTION public.track_order(p_code text)
 RETURNS TABLE(code text, status text, created_at timestamp with time zone, product_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.code, o.status, o.created_at,
         (SELECT p.name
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

-- A função de pedido do item 39b, copiada de 20261214000000_limites_de_compra.sql
-- (sem a versão do catálogo nem o instantâneo), com as mesmas permissões.
DROP FUNCTION public.create_order_from_cart(text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb, bigint);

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
  p_origem jsonb DEFAULT NULL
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
  --     limites (recuperar uma compra nunca é uma compra nova).
  v_existente := (SELECT oi.order_id FROM order_items oi
                   WHERE oi.linha_hash = ANY (v_hashes)
                   ORDER BY oi.created_at, oi.id LIMIT 1);
  IF v_existente IS NOT NULL THEN
    RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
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

  -- 3. Quanto sai de cada opção física (as mesmas regras de antes: as opções
  --    de cada item, a forma de envio uma vez por item e os adicionais).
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
        glitter_id, tassel_color_id, packaging_id, shipping_id, price, linha_hash, created_at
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
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb
) TO service_role;

DROP TRIGGER order_items_linha_guard ON public.order_items;
ALTER TABLE public.order_items DROP CONSTRAINT order_items_personalizacao_formato;
ALTER TABLE public.order_items DROP COLUMN personalizacao;
DROP FUNCTION public.instantaneo_valido(jsonb);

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
  RETURN NEW;
END;
$$;
CREATE TRIGGER order_items_linha_guard
  BEFORE INSERT OR UPDATE OF linha_hash ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_linha_guard();

DROP TRIGGER products_personalizacao_registro ON public.products;
DROP TRIGGER products_personalizacao_guarda ON public.products;
DROP FUNCTION public.products_personalizacao_registro();
DROP FUNCTION public.products_personalizacao_guarda();
DROP TABLE public.personalizacao_historico;
DROP TABLE public.personalizacao_referencias;
ALTER TABLE public.products DROP COLUMN personalizacao;
DROP FUNCTION public.personalizacao_e_inicial(jsonb);
DROP FUNCTION public.personalizacao_padrao();
DROP FUNCTION public.personalizacao_modelo(text[]);
DROP FUNCTION public.personalizacao_problemas(jsonb);
DROP FUNCTION public.personalizacao_condicao_problemas(jsonb, jsonb, text);
DROP FUNCTION public.personalizacao_uuid(jsonb);
DROP FUNCTION public.personalizacao_texto(jsonb, int, int);
DROP FUNCTION public.personalizacao_preco(jsonb);
DROP FUNCTION public.personalizacao_inteiro(jsonb, numeric, numeric);

DROP TRIGGER options_imutaveis ON public.options;
DROP FUNCTION public.options_imutaveis();
ALTER TABLE public.options DROP COLUMN cor_hex;

DROP TRIGGER products_catalogo_versao ON public.products;
DROP TRIGGER options_catalogo_versao ON public.options;
DROP TRIGGER product_options_catalogo_versao ON public.product_options;
DROP FUNCTION public.catalogo_subir_versao();
DROP TABLE public.catalogo_versao;
DROP FUNCTION public.catalogo_versao_guarda();

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261222000000';

COMMIT;
