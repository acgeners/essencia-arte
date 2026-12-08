-- Fase S / S2 (SEC-2, SEC-3, SEC-8): pedidos privados.
--
-- Antes: `orders` tinha SELECT público (USING true). Com a anon key, que vai no
-- navegador, qualquer pessoa listava nome, telefone, e-mail e valores de todos
-- os pedidos. Agora:
--   - visitante não lê pedidos; o acompanhamento usa track_order(código), que
--     devolve só código, status, data e nome do produto;
--   - cliente logado lê só os próprios pedidos (customer_id = auth.uid());
--   - admin continua lendo tudo (policies do S1).
-- O checkout passa a ligar o pedido à conta só quando o comprador está logado
-- (SEC-8, no app). Códigos novos ficam mais longos (SEC-3); os antigos valem.
--
-- Fora do escopo: INSERT público nas tabelas de pedido e RPC de criação
-- executável por anon (S3).

-- 1. Fim da leitura pública de pedidos.
DROP POLICY IF EXISTS "Cliente pode ver seu pedido" ON orders;

CREATE POLICY "Cliente vê os próprios pedidos" ON orders FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()));

CREATE POLICY "Cliente vê itens dos próprios pedidos" ON order_items FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = order_items.order_id AND o.customer_id = (SELECT auth.uid())
  ));

CREATE POLICY "Cliente vê extras dos próprios pedidos" ON order_item_extras FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.id = order_item_extras.order_item_id AND o.customer_id = (SELECT auth.uid())
  ));

-- 2. Acompanhamento público pelo código. SECURITY DEFINER para ler sem a policy
--    pública, devolvendo só dados não pessoais. Igualdade exata (sem curingas).
CREATE OR REPLACE FUNCTION public.track_order(p_code text)
RETURNS TABLE (code text, status text, created_at timestamptz, product_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.code, o.status, o.created_at,
         (SELECT p.name
            FROM public.order_items i
            JOIN public.products p ON p.id = i.product_id
           WHERE i.order_id = o.id
           ORDER BY i.created_at
           LIMIT 1)
    FROM public.orders o
   WHERE o.code = upper(btrim(p_code))
$$;

REVOKE EXECUTE ON FUNCTION public.track_order(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_order(text) TO anon, authenticated, service_role;

-- 3. Criação de pedido: códigos mais longos e search_path fixo. O resto do corpo
--    é idêntico ao de produção (pg_get_functiondef em 2026-12-08).
CREATE OR REPLACE FUNCTION public.create_order_with_stock_check(p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_notes text, p_subtotal numeric, p_shipping_cost numeric, p_total numeric, p_deposit numeric, p_balance numeric, p_product_id uuid, p_personalization_name text, p_primary_color_id uuid, p_secondary_color_id uuid, p_glitter_id uuid, p_tassel_color_id uuid, p_packaging_id uuid, p_shipping_id uuid, p_item_price numeric, p_extras jsonb, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_order_id uuid;
  v_order_code text;
  v_order_item_id uuid;
  v_extra record;
  v_all_options uuid[];
  v_opt_id uuid;
BEGIN
  -- 1. Montar array com todas as opções simples escolhidas
  v_all_options := ARRAY[
    p_primary_color_id,
    p_secondary_color_id,
    p_glitter_id,
    p_tassel_color_id,
    p_packaging_id,
    p_shipping_id
  ];

  -- 2. Checar e decrementar estoque das opções simples (se forem tangíveis)
  FOR i IN 1 .. array_length(v_all_options, 1) LOOP
    v_opt_id := v_all_options[i];
    IF v_opt_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM options WHERE id = v_opt_id AND is_tangible = true) THEN
        UPDATE inventory SET quantity = quantity - 1 WHERE option_id = v_opt_id AND quantity > 0;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Item fora de estoque: %', v_opt_id;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- 3. Checar e decrementar estoque dos extras
  FOR v_extra IN SELECT * FROM jsonb_to_recordset(p_extras) AS x(id uuid, price numeric)
  LOOP
    IF EXISTS (SELECT 1 FROM options WHERE id = v_extra.id AND is_tangible = true) THEN
      UPDATE inventory SET quantity = quantity - 1 WHERE option_id = v_extra.id AND quantity > 0;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Extra fora de estoque: %', v_extra.id;
      END IF;
    END IF;
  END LOOP;

  -- 4. Criar o Pedido (Order)
  -- Código do pedido (SEC-3): 8 caracteres de um alfabeto sem 0/O/1/I, a partir
  -- de bytes aleatórios fortes (32^8 ≈ 1 trilhão de combinações; antes eram
  -- 4 hex = 65.536). 256 é múltiplo de 32, então o "% 32" não enviesa.
  LOOP
    SELECT 'PED-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(r.b, g.i) % 32, 1), '' ORDER BY g.i)
      INTO v_order_code
      FROM (SELECT extensions.gen_random_bytes(8) AS b) r, generate_series(0, 7) AS g(i);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM orders WHERE code = v_order_code);
  END LOOP;
  
  INSERT INTO orders (
    code, status, customer_name, customer_phone, customer_email, customer_notes,
    subtotal, shipping_cost, total, deposit, balance, customer_id
  ) VALUES (
    v_order_code, 'pending_payment', p_customer_name, p_customer_phone, p_customer_email, p_customer_notes,
    p_subtotal, p_shipping_cost, p_total, p_deposit, p_balance, p_customer_id
  ) RETURNING id INTO v_order_id;

  -- 5. Criar o Item do Pedido (Order Item)
  INSERT INTO order_items (
    order_id, product_id, personalization_name, primary_color_id, secondary_color_id,
    glitter_id, tassel_color_id, packaging_id, shipping_id, price
  ) VALUES (
    v_order_id, p_product_id, p_personalization_name, p_primary_color_id, p_secondary_color_id,
    p_glitter_id, p_tassel_color_id, p_packaging_id, p_shipping_id, p_item_price
  ) RETURNING id INTO v_order_item_id;

  -- 6. Inserir os Extras do Item
  FOR v_extra IN SELECT * FROM jsonb_to_recordset(p_extras) AS x(id uuid, price numeric)
  LOOP
    INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
    VALUES (v_order_item_id, v_extra.id, v_extra.price);
  END LOOP;

  RETURN v_order_id;
END;
$function$;
