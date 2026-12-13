-- Desfaz a migration 20261212000000_checkout_robusto (item 38), voltando ao
-- estado do item 37: create_order_from_cart idêntica à da migration
-- 20261210000000 (conferir o md5 depois), sem as colunas de registro da compra
-- e do PIX, sem os gatilhos de guarda e sem o CHECK de coerência do PIX. Fica
-- fora de supabase/migrations de propósito: só é aplicado à mão, se for preciso.
-- Testado no banco local por tests/compat/postgrest-checkout.mjs (reverte,
-- confere a função do item 37 e aplica a migration de novo).
--
-- Antes de usar, volte o app: a versão do item 38 chama a função com os
-- parâmetros novos, que deixam de existir.
--
-- REVERSÃO IMEDIATA x CORREÇÃO PROGRESSIVA
--   * Logo depois da migration, sem nenhuma compra pelo checkout novo: este
--     script devolve o estado anterior por inteiro.
--   * Havendo qualquer pedido com o registro da compra (conteúdo, PIX ou linhas
--     da sacola), EM QUALQUER STATUS (aberto, pago, cancelado ou entregue), este
--     script APAGARIA esse registro: o PIX que o cliente recebeu, o txid da
--     conciliação e a proteção contra comprar a mesma linha de novo. Prefira uma
--     correção progressiva (nova migration). Se a reversão for mesmo necessária,
--     exporte antes, por exemplo:
--       \copy (SELECT id, code, status, conteudo_hash, pix_copia_e_cola, pix_txid FROM public.orders
--              WHERE conteudo_hash IS NOT NULL) TO 'compras.csv' CSV HEADER
--       \copy (SELECT id, order_id, linha_hash FROM public.order_items
--              WHERE linha_hash IS NOT NULL) TO 'linhas.csv' CSV HEADER
--     e rode o script com:  SET essencia.confirmo_perder_registro_compra = 'sim';
--   * A reserva de estoque (estoque_reservado, item 37) NÃO é afetada: os pedidos
--     continuam devolvendo exatamente o que baixaram.

BEGIN;

DO $$
BEGIN
  IF (EXISTS (SELECT 1 FROM public.orders
               WHERE conteudo_hash IS NOT NULL OR pix_copia_e_cola IS NOT NULL OR pix_txid IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.order_items WHERE linha_hash IS NOT NULL))
     AND coalesce(current_setting('essencia.confirmo_perder_registro_compra', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há pedidos com o registro da compra ou o PIX gravado (em qualquer status); esta reversão apagaria esse registro. Prefira uma correção progressiva, ou exporte o registro e confirme com SET essencia.confirmo_perder_registro_compra = ''sim''.';
  END IF;
END $$;

DROP FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text
);
DROP FUNCTION IF EXISTS public.compra_existente(uuid, text[], text);

DROP TRIGGER IF EXISTS orders_registro_compra_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_registro_compra_guard();
DROP TRIGGER IF EXISTS order_items_linha_guard ON public.order_items;
DROP FUNCTION IF EXISTS public.order_items_linha_guard();

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_pix_coerente;
DROP FUNCTION IF EXISTS public.pix_confere(text, text, numeric);
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS conteudo_hash,
  DROP COLUMN IF EXISTS pix_copia_e_cola,
  DROP COLUMN IF EXISTS pix_txid;
ALTER TABLE public.order_items DROP COLUMN IF EXISTS linha_hash;

-- Função de criação do item 37 (copiada da migration 20261210000000).
CREATE FUNCTION public.create_order_from_cart(p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_notes text, p_customer_id uuid, p_subtotal numeric, p_shipping_cost numeric, p_total numeric, p_deposit numeric, p_balance numeric, p_shipping_id uuid, p_shipping_address jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_order_code text;
  v_order_item_id uuid;
  v_item jsonb;
  v_extra record;
  v_opt_id uuid;
  -- Unidades baixadas por opção, gravadas no pedido (item 37): o cancelamento
  -- devolve exatamente isto.
  v_reserva jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'O pedido precisa ter de 1 a 20 itens' USING ERRCODE = '22023';
  END IF;

  -- Código do pedido (SEC-3), como na função anterior.
  LOOP
    SELECT 'PED-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(r.b, g.i) % 32, 1), '' ORDER BY g.i)
      INTO v_order_code
      FROM (SELECT extensions.gen_random_bytes(8) AS b) r, generate_series(0, 7) AS g(i);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM orders WHERE code = v_order_code);
  END LOOP;

  INSERT INTO orders (
    code, status, customer_name, customer_phone, customer_email, customer_notes,
    subtotal, shipping_cost, total, deposit, balance, customer_id,
    shipping_zip_code, shipping_street, shipping_number, shipping_complement,
    shipping_district, shipping_city, shipping_state
  ) VALUES (
    v_order_code, 'pending_payment', p_customer_name, p_customer_phone, p_customer_email, p_customer_notes,
    p_subtotal, p_shipping_cost, p_total, p_deposit, p_balance, p_customer_id,
    NULLIF(btrim(p_shipping_address->>'zip_code'), ''),
    NULLIF(btrim(p_shipping_address->>'street'), ''),
    NULLIF(btrim(p_shipping_address->>'number'), ''),
    NULLIF(btrim(p_shipping_address->>'complement'), ''),
    NULLIF(btrim(p_shipping_address->>'district'), ''),
    NULLIF(btrim(p_shipping_address->>'city'), ''),
    NULLIF(btrim(p_shipping_address->>'state'), '')
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF (v_item->>'product_id') IS NULL THEN
      RAISE EXCEPTION 'Item sem produto' USING ERRCODE = '22023';
    END IF;

    -- Estoque das opções simples (as tangíveis), uma unidade por item. A forma
    -- de envio fica em cada item, como antes: o cancelamento devolve o estoque
    -- item a item (cancel_order_restore_stock).
    FOREACH v_opt_id IN ARRAY ARRAY[
      (v_item->>'primary_color_id')::uuid,
      (v_item->>'secondary_color_id')::uuid,
      (v_item->>'glitter_id')::uuid,
      (v_item->>'tassel_color_id')::uuid,
      (v_item->>'packaging_id')::uuid,
      p_shipping_id
    ] LOOP
      IF v_opt_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM options WHERE id = v_opt_id AND is_tangible = true) THEN
        UPDATE inventory SET quantity = quantity - 1 WHERE option_id = v_opt_id AND quantity > 0;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Item fora de estoque: %', v_opt_id;
        END IF;
        v_reserva := jsonb_set(v_reserva, ARRAY[v_opt_id::text],
          to_jsonb(COALESCE((v_reserva->>v_opt_id::text)::int, 0) + 1));
      END IF;
    END LOOP;

    -- created_at pelo relógio (e não pelo início da transação): os itens
    -- ficam na ordem em que estavam na sacola.
    INSERT INTO order_items (
      order_id, product_id, personalization_name, primary_color_id, secondary_color_id,
      glitter_id, tassel_color_id, packaging_id, shipping_id, price, created_at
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
      clock_timestamp()
    ) RETURNING id INTO v_order_item_id;

    FOR v_extra IN
      SELECT * FROM jsonb_to_recordset(COALESCE(v_item->'extras', '[]'::jsonb)) AS x(id uuid, price numeric)
    LOOP
      IF EXISTS (SELECT 1 FROM options WHERE id = v_extra.id AND is_tangible = true) THEN
        UPDATE inventory SET quantity = quantity - 1 WHERE option_id = v_extra.id AND quantity > 0;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Extra fora de estoque: %', v_extra.id;
        END IF;
        v_reserva := jsonb_set(v_reserva, ARRAY[v_extra.id::text],
          to_jsonb(COALESCE((v_reserva->>v_extra.id::text)::int, 0) + 1));
      END IF;
      INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
      VALUES (v_order_item_id, v_extra.id, v_extra.price);
    END LOOP;
  END LOOP;

  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  UPDATE orders SET estoque_reservado = v_reserva WHERE id = v_order_id;
  PERFORM set_config('essencia.registrando_reserva', 'off', true);

  RETURN v_order_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb
) TO service_role;

-- Remove a migration do histórico, para o estado bater com os arquivos.
DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261212000000';

COMMIT;
