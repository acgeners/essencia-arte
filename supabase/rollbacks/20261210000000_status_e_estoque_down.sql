-- Desfaz a migration 20261210000000_status_e_estoque, voltando ao estado anterior:
-- funções de cancelamento e de criação de pedido idênticas às de produção em
-- 2026-12-10 (conferido por md5), sem a coluna orders.estoque_reservado. Fica fora de
-- supabase/migrations de propósito: só é aplicado à mão, se for preciso.
-- Testado no banco local: migration → este arquivo → pnpm test:db do estado anterior.
--
-- Antes de usar, confira se o app no ar não depende de order_status_transitions
-- (a versão do painel do item 37 lê os botões dessa tabela): volte o app primeiro.
--
-- REVERSÃO IMEDIATA x RECUPERAÇÃO DEPOIS DE HAVER PEDIDOS NOVOS
--   * Logo depois da migration, sem pedido novo: este script devolve o estado
--     anterior por inteiro.
--   * Se já houver pedidos criados com a migration, eles têm o registro da baixa
--     (orders.estoque_reservado), que este script APAGA. Prefira uma correção
--     progressiva (nova migration). Se a reversão for mesmo necessária, exporte
--     antes o registro, por exemplo:
--       \copy (SELECT id, code, status, estoque_reservado FROM public.orders
--              WHERE estoque_reservado IS NOT NULL) TO 'reservas.csv' CSV HEADER
--     e rode o script com:  SET essencia.confirmo_perder_reservas = 'sim';
--     Pedidos ainda abertos passam a devolver estoque pela regra antiga.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE estoque_reservado IS NOT NULL)
     AND coalesce(current_setting('essencia.confirmo_perder_reservas', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há pedidos com estoque_reservado; esta reversão apagaria o registro da baixa. Prefira uma correção progressiva, ou exporte o registro e confirme com SET essencia.confirmo_perder_reservas = ''sim''.';
  END IF;
END $$;

DROP TRIGGER IF EXISTS orders_status_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_status_guard();
DROP TRIGGER IF EXISTS orders_estoque_reservado_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_estoque_reservado_guard();
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_estoque_reservado_formato;
DROP FUNCTION IF EXISTS public.estoque_reservado_valido(jsonb);
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_valido;
DROP TABLE IF EXISTS public.order_status_transitions;

-- Função de criação de pedido como em produção (sem gravar estoque_reservado).
CREATE OR REPLACE FUNCTION public.create_order_from_cart(p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_notes text, p_customer_id uuid, p_subtotal numeric, p_shipping_cost numeric, p_total numeric, p_deposit numeric, p_balance numeric, p_shipping_id uuid, p_shipping_address jsonb, p_items jsonb)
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
      END IF;
      INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
      VALUES (v_order_item_id, v_extra.id, v_extra.price);
    END LOOP;
  END LOOP;

  RETURN v_order_id;
END;
$function$;

ALTER TABLE public.orders DROP COLUMN IF EXISTS estoque_reservado;

CREATE OR REPLACE FUNCTION public.cancel_order_restore_stock(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_current text;
  v_item record;
  v_all_options uuid[];
  v_opt_id uuid;
  v_extra record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'não autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT status INTO v_current FROM orders WHERE id = p_order_id;

  -- Pedido inexistente ou já cancelado: nada a fazer (evita devolução dupla)
  IF v_current IS NULL OR v_current = 'cancelled' THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT id, primary_color_id, secondary_color_id, glitter_id,
           tassel_color_id, packaging_id, shipping_id
    FROM order_items
    WHERE order_id = p_order_id
  LOOP
    -- Opções simples do item
    v_all_options := ARRAY[
      v_item.primary_color_id, v_item.secondary_color_id, v_item.glitter_id,
      v_item.tassel_color_id, v_item.packaging_id, v_item.shipping_id
    ];
    FOR i IN 1 .. array_length(v_all_options, 1) LOOP
      v_opt_id := v_all_options[i];
      IF v_opt_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM options WHERE id = v_opt_id AND is_tangible = true
      ) THEN
        UPDATE inventory SET quantity = quantity + 1 WHERE option_id = v_opt_id;
      END IF;
    END LOOP;

    -- Extras do item
    FOR v_extra IN
      SELECT extra_option_id FROM order_item_extras WHERE order_item_id = v_item.id
    LOOP
      IF EXISTS (
        SELECT 1 FROM options WHERE id = v_extra.extra_option_id AND is_tangible = true
      ) THEN
        UPDATE inventory SET quantity = quantity + 1 WHERE option_id = v_extra.extra_option_id;
      END IF;
    END LOOP;
  END LOOP;

  UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = p_order_id;
END;
$function$;

-- Remove a migration do histórico, para o estado bater com os arquivos.
DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261210000000';

COMMIT;
