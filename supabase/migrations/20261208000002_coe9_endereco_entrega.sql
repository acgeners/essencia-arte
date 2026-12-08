-- COE-9: o endereço de entrega passa a ser gravado no pedido.
--
-- Antes: o wizard consultava o CEP (rua, bairro, cidade, UF), mas não pedia o
-- número, e nada disso era gravado: a função de criar pedido não tinha onde
-- receber o endereço e a tabela orders não tinha colunas para ele. A loja só
-- sabia para onde enviar se perguntasse ao cliente.
--
-- Agora: sete colunas em orders (mesmos nomes de customer_addresses, com o
-- prefixo shipping_) e um parâmetro novo na função, p_shipping_address (jsonb),
-- OPCIONAL e no fim da lista. Por ser opcional, o app atual continua criando
-- pedidos (sem endereço) depois desta migration: ordem de implantação = banco
-- primeiro, depois o app que envia o endereço.
--
-- A função é recriada a partir da definição de produção (migration do S2); só
-- mudam o parâmetro novo e o INSERT em orders. Como a lista de parâmetros muda,
-- a versão antiga é removida (DROP), para não ficar uma sobrecarga, e as
-- permissões do S3 são refeitas na versão nova: só a service role executa.

ALTER TABLE public.orders
  ADD COLUMN shipping_zip_code text,
  ADD COLUMN shipping_street text,
  ADD COLUMN shipping_number text,
  ADD COLUMN shipping_complement text,
  ADD COLUMN shipping_district text,
  ADD COLUMN shipping_city text,
  ADD COLUMN shipping_state text,
  ADD CONSTRAINT orders_shipping_zip_code_formato CHECK (shipping_zip_code ~ '^[0-9]{8}$'),
  ADD CONSTRAINT orders_shipping_state_formato CHECK (shipping_state ~ '^[A-Z]{2}$');

DROP FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid
);

CREATE FUNCTION public.create_order_with_stock_check(p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_notes text, p_subtotal numeric, p_shipping_cost numeric, p_total numeric, p_deposit numeric, p_balance numeric, p_product_id uuid, p_personalization_name text, p_primary_color_id uuid, p_secondary_color_id uuid, p_glitter_id uuid, p_tassel_color_id uuid, p_packaging_id uuid, p_shipping_id uuid, p_item_price numeric, p_extras jsonb, p_customer_id uuid DEFAULT NULL::uuid, p_shipping_address jsonb DEFAULT NULL::jsonb)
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
  
  -- Endereço de entrega (COE-9): só vem nos envios pelos Correios; o servidor
  -- já validou os campos. Texto vazio vira NULL.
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

REVOKE EXECUTE ON FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid, jsonb
) TO service_role;
