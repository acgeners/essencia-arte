-- Item 37 (COE-20): regras de status e estoque no banco, valendo para qualquer
-- caminho (painel, API direta, service role, futura expiração).
--
-- Antes: as transições válidas existiam só na tela; o banco aceitava qualquer
-- texto como status, um pedido cancelado voltava a "pago" sem estoque baixado,
-- cancelar de novo devolvia o estoque outra vez e dois cancelamentos simultâneos
-- devolviam duas vezes (a função lia o status sem trancar a linha).
--
-- Agora:
--   1. order_status_transitions: a matriz de transições (a mesma que a tela
--      usava em ORDER_STATUS_TRANSITIONS; nenhuma regra nova). A tela passa a
--      ler daqui.
--   2. CHECK com os 7 status válidos.
--   3. Gatilho orders_status_guard (BEFORE UPDATE OF status): confere a
--      transição e, ao cancelar, devolve o estoque na mesma transação. Mudar
--      para o mesmo status não faz nada. O UPDATE tranca a linha do pedido: a
--      segunda operação simultânea espera e enxerga o status já mudado.
--   4. cancel_order_restore_stock passa a só mudar o status (o gatilho devolve
--      o estoque), por compatibilidade com a versão do app no ar.
--   5. orders.estoque_reservado: create_order_from_cart grava, no momento da
--      baixa, quantas unidades de cada opção saíram do estoque, e o gatilho
--      devolve exatamente isso. Antes, a devolução recalculava pelos itens e por
--      options.is_tangible na hora do cancelamento: se a opção deixasse de ser
--      (ou passasse a ser) física no painel, se os itens fossem alterados ou se a
--      linha de estoque sumisse, a devolução saía diferente da baixa, em silêncio.
--
-- Compatível com o app publicado (2026-12-10): o painel muda status com UPDATE
-- direto (agora conferido pelo gatilho) e cancela pela função (que continua
-- existindo). Ordem de implantação: banco primeiro, app depois.
-- Desfazer: supabase/rollbacks/20261210000000_status_e_estoque_down.sql

-- 1. Matriz de transições --------------------------------------------------

CREATE TABLE public.order_status_transitions (
  from_status text NOT NULL,
  to_status text NOT NULL,
  PRIMARY KEY (from_status, to_status),
  CHECK (from_status <> to_status)
);

COMMENT ON TABLE public.order_status_transitions IS
  'Transições de status permitidas (fonte única: o gatilho orders_status_guard confere aqui e o painel lê daqui os botões).';

INSERT INTO public.order_status_transitions (from_status, to_status) VALUES
  ('pending_payment',   'payment_confirmed'),
  ('pending_payment',   'cancelled'),
  ('payment_confirmed', 'in_production'),
  ('payment_confirmed', 'cancelled'),
  ('in_production',     'ready'),
  ('in_production',     'cancelled'),
  ('ready',             'shipped'),
  ('ready',             'cancelled'),
  ('shipped',           'delivered');

ALTER TABLE public.order_status_transitions ENABLE ROW LEVEL SECURITY;

-- Só o painel precisa ler (o botão de cada transição); ninguém grava pela API.
CREATE POLICY "Admin lê as transições de status" ON public.order_status_transitions
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.order_status_transitions FROM anon, authenticated;

-- 2. Status válidos ----------------------------------------------------------

ALTER TABLE public.orders ADD CONSTRAINT orders_status_valido CHECK (status IN (
  'pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered', 'cancelled'
));

ALTER TABLE public.order_status_transitions
  ADD CONSTRAINT order_status_transitions_status_valido CHECK (
    from_status IN ('pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered', 'cancelled')
    AND to_status IN ('pending_payment', 'payment_confirmed', 'in_production', 'ready', 'shipped', 'delivered', 'cancelled')
  );

-- 2b. Estoque reservado por pedido ------------------------------------------

ALTER TABLE public.orders ADD COLUMN estoque_reservado jsonb;

COMMENT ON COLUMN public.orders.estoque_reservado IS
  'Unidades baixadas do estoque na criação do pedido, por opção ({"<option_id>": n}). O cancelamento devolve exatamente isto. NULL = pedido criado antes da migration 20261210000000; {} = pedido sem nada físico. Só create_order_from_cart grava (gatilho orders_estoque_reservado_guard).';

-- Formato: objeto {"<uuid>": inteiro >= 1}; NULL só para pedidos anteriores.
CREATE FUNCTION public.estoque_reservado_valido(r jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT r IS NULL OR (
    jsonb_typeof(r) = 'object'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(r) e
       WHERE e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          OR jsonb_typeof(e.value) <> 'number'
          OR e.value::text !~ '^[1-9][0-9]*$'
    )
  )
$$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_estoque_reservado_formato CHECK (public.estoque_reservado_valido(estoque_reservado));

-- O registro da baixa não muda depois da criação: só create_order_from_cart o
-- grava, uma vez, sinalizando com essencia.registrando_reserva na própria
-- transação (a API não expõe set_config). Vale para todos os papéis, inclusive
-- admin e service role; uma restauração de backup (session_replication_role =
-- replica) não dispara gatilhos.
CREATE FUNCTION public.orders_estoque_reservado_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_setting('essencia.registrando_reserva', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.estoque_reservado IS NOT NULL THEN
    RAISE EXCEPTION 'estoque_reservado só é gravado pela criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.estoque_reservado IS DISTINCT FROM OLD.estoque_reservado THEN
    RAISE EXCEPTION 'estoque_reservado não pode ser alterado depois da criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_estoque_reservado_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER orders_estoque_reservado_guard
  BEFORE INSERT OR UPDATE OF estoque_reservado ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_estoque_reservado_guard();

-- Mesma função de produção (conferida por md5 em 2026-12-10), com estes
-- acréscimos: v_reserva, a anotação de cada unidade baixada (opções e
-- adicionais) e a gravação em orders.estoque_reservado (sinalizada para o
-- gatilho de guarda). Permissões mantidas (CREATE OR REPLACE): só a service
-- role executa.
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

-- 3. Gatilho -----------------------------------------------------------------

CREATE FUNCTION public.orders_status_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Mesmo status: nada a fazer (confirmar ou cancelar de novo não tem efeito).
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.order_status_transitions t
     WHERE t.from_status = OLD.status AND t.to_status = NEW.status
  ) THEN
    RAISE EXCEPTION 'Transição de status não permitida: % → %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'cancelled' AND OLD.estoque_reservado IS NOT NULL THEN
    -- Devolve exatamente o que foi baixado na criação, mesmo que a opção tenha
    -- deixado de ser física, que os itens tenham sido alterados ou que a linha de
    -- estoque tenha sido apagada (aí ela é recriada, sem perder unidades). Tranca
    -- as linhas em ordem fixa (option_id) para dois cancelamentos de pedidos
    -- diferentes não se travarem um ao outro.
    PERFORM 1
       FROM public.inventory inv
      WHERE inv.option_id IN (SELECT r.key::uuid FROM jsonb_each_text(OLD.estoque_reservado) r)
      ORDER BY inv.option_id
      FOR UPDATE OF inv;

    -- Opção apagada depois do pedido (só possível pela API, e só se nenhum item a
    -- usar mais): não há estoque para onde devolver; as demais voltam normalmente.
    INSERT INTO public.inventory (option_id, quantity)
    SELECT r.key::uuid, r.value::int
      FROM jsonb_each_text(OLD.estoque_reservado) r
      JOIN public.options o ON o.id = r.key::uuid
     ORDER BY r.key
    ON CONFLICT (option_id) DO UPDATE
       SET quantity = public.inventory.quantity + EXCLUDED.quantity,
           updated_at = now();

  ELSIF NEW.status = 'cancelled' THEN
    -- Pedido criado antes desta migration (sem estoque_reservado): a regra de
    -- antes, pelas opções dos itens que são físicas agora.
    PERFORM 1
       FROM public.inventory inv
      WHERE inv.option_id IN (
        SELECT x.option_id
          FROM (
            SELECT unnest(ARRAY[i.primary_color_id, i.secondary_color_id, i.glitter_id,
                                i.tassel_color_id, i.packaging_id, i.shipping_id]) AS option_id
              FROM public.order_items i
             WHERE i.order_id = OLD.id
            UNION ALL
            SELECT e.extra_option_id
              FROM public.order_item_extras e
              JOIN public.order_items i ON i.id = e.order_item_id
             WHERE i.order_id = OLD.id
          ) x
      )
      ORDER BY inv.option_id
      FOR UPDATE OF inv;

    UPDATE public.inventory inv
       SET quantity = inv.quantity + u.n
      FROM (
        SELECT x.option_id, count(*)::int AS n
          FROM (
            SELECT unnest(ARRAY[i.primary_color_id, i.secondary_color_id, i.glitter_id,
                                i.tassel_color_id, i.packaging_id, i.shipping_id]) AS option_id
              FROM public.order_items i
             WHERE i.order_id = OLD.id
            UNION ALL
            SELECT e.extra_option_id
              FROM public.order_item_extras e
              JOIN public.order_items i ON i.id = e.order_item_id
             WHERE i.order_id = OLD.id
          ) x
          JOIN public.options o ON o.id = x.option_id AND o.is_tangible
         GROUP BY x.option_id
      ) u
     WHERE inv.option_id = u.option_id;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Função de gatilho: não é chamável fora do gatilho; sem EXECUTE para os papéis da API.
REVOKE EXECUTE ON FUNCTION public.orders_status_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER orders_status_guard
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_status_guard();

-- 4. Cancelamento pela função (versão do app no ar) ---------------------------

CREATE OR REPLACE FUNCTION public.cancel_order_restore_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'não autorizado' USING ERRCODE = '42501';
  END IF;

  -- O gatilho orders_status_guard confere a transição e devolve o estoque, uma
  -- vez só. Pedido inexistente ou já cancelado: nada a fazer, como antes.
  UPDATE orders SET status = 'cancelled' WHERE id = p_order_id AND status <> 'cancelled';
END;
$function$;
