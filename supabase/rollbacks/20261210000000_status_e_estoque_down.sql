-- Desfaz a migration 20261210000000_status_e_estoque, voltando ao estado anterior
-- (função de cancelamento idêntica à de produção em 2026-12-10). Fica fora de
-- supabase/migrations de propósito: só é aplicado à mão, se for preciso.
-- Testado no banco local: migration → este arquivo → pnpm test:db do estado anterior.
--
-- Antes de usar, confira se o app no ar não depende de order_status_transitions
-- (a versão do painel do item 37 lê os botões dessa tabela): volte o app primeiro.

BEGIN;

DROP TRIGGER IF EXISTS orders_status_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_status_guard();
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_valido;
DROP TABLE IF EXISTS public.order_status_transitions;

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
