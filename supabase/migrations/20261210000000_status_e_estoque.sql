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

  IF NEW.status = 'cancelled' THEN
    -- Devolve ao estoque cada opção física usada pelo pedido, uma unidade por
    -- uso (igual à baixa feita em create_order_from_cart: as 6 opções de cada
    -- item, incluindo a forma de envio, mais os adicionais). Tranca as linhas
    -- de estoque em ordem fixa (option_id) para dois cancelamentos de pedidos
    -- diferentes não se travarem um ao outro.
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
