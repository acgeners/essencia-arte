-- Reversão de 20261215000000_devolucao_de_materiais.sql (item 39c-1).
--
-- PRESERVA os registros de devolução: se algum pedido já tiver
-- devolucao_estoque gravado (um cancelamento feito com a 39c-1), a reversão é
-- RECUSADA, porque apagar a coluna apagaria o registro do que voltou ao
-- estoque. Nesse caso, a recuperação recomendada é a correção progressiva (nova
-- migration), ou voltar só o app na Vercel: o painel anterior continua
-- cancelando pedidos antes da produção, e o cancelamento em produção ou pronto
-- fica recusado (seguro), até o painel novo voltar. Para reverter mesmo assim,
-- depois de exportar os registros: SET essencia.confirmo_perder_registro_devolucao = 'sim';
--
-- Volta o gatilho orders_status_guard da migration 20261210000000 (item 37),
-- copiado literalmente, e apaga a função de cancelamento, a guarda, as
-- restrições, a coluna e o registro do histórico. Tudo numa transação: se a
-- conferência inicial recusar, nada depois dela é executado.

BEGIN;

-- Trava orders ANTES de conferir: nenhum cancelamento grava registro entre a
-- conferência e a exclusão da coluna. Um cancelamento em andamento termina
-- antes (a trava espera por ele), e o registro dele entra na conferência. A
-- trava seria pedida de qualquer forma ao apagar a coluna; aqui ela vem antes.
-- Com orders ocupada por mais de 5 s, a reversão desiste (nada muda) em vez de
-- segurar o site.
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.orders IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE devolucao_estoque IS NOT NULL)
     AND coalesce(current_setting('essencia.confirmo_perder_registro_devolucao', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há pedidos com o registro da devolução de materiais (item 39c-1). Reverter apagaria esses registros: prefira a correção progressiva. Para reverter mesmo assim, exporte os registros e rode com SET essencia.confirmo_perder_registro_devolucao = ''sim''.';
  END IF;
END
$$;

DROP FUNCTION public.cancelar_pedido(uuid, text, jsonb);

CREATE OR REPLACE FUNCTION public.orders_status_guard()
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

REVOKE EXECUTE ON FUNCTION public.orders_status_guard() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER orders_devolucao_guard ON public.orders;
DROP FUNCTION public.orders_devolucao_guard();
ALTER TABLE public.orders
  DROP CONSTRAINT orders_devolucao_so_cancelado,
  DROP CONSTRAINT orders_devolucao_estoque_formato,
  DROP COLUMN devolucao_estoque;
DROP FUNCTION public.devolucao_estoque_valida(jsonb);

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261215000000';

COMMIT;
