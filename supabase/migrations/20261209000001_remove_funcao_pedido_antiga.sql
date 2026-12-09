-- COE-13: desde o PR #18 (no ar em 2026-12-09) o app cria pedidos só por
-- create_order_from_cart, um pedido por compra. A função de um item por
-- pedido sai: sem uso, ela só manteria um segundo caminho para criar pedidos.
DROP FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid, jsonb
);
