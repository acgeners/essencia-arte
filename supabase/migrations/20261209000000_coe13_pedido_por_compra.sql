-- COE-13: uma compra = um pedido com todos os itens da sacola, um frete e um
-- endereço. Antes, cada item virava um pedido com o próprio frete.
--
-- Função nova, ao lado da atual (create_order_with_stock_check), que o app em
-- produção ainda usa: banco primeiro, app depois. A antiga sai numa migration
-- seguinte, quando o app novo estiver no ar.
--
-- A função roda numa transação só: se um item falhar (ex.: acabou o estoque de
-- um adicional), nada é gravado. Antes, a sacola criava os pedidos um a um, e
-- uma falha no meio deixava os primeiros gravados (COE-15).
--
-- Como a anterior, só a service role executa (S3): o servidor valida tudo
-- contra o catálogo e calcula os valores; o navegador não chama a função.
--
-- p_items: lista de 1 a 20 itens, cada um
--   { "product_id": uuid, "personalization_name": text|null,
--     "primary_color_id": uuid|null, "secondary_color_id": uuid|null,
--     "glitter_id": uuid|null, "tassel_color_id": uuid|null,
--     "packaging_id": uuid|null, "price": numeric,
--     "extras": [ { "id": uuid, "price": numeric }, ... ] }
-- p_shipping_address: como no COE-9 (só nos envios pelos Correios).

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
  p_items jsonb
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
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

REVOKE EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb
) TO service_role;

-- Acompanhamento pelo código: com vários itens, mostra o primeiro e quantos
-- mais ("Caneta Angel + 2 itens"). Mesma assinatura e mesmas permissões.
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
