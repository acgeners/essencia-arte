-- Fase S / S3 (SEC-4): pedido só nasce pelo servidor.
--
-- Antes: create_order_with_stock_check (SECURITY DEFINER) era executável por
-- anon e authenticated e recebe os valores (subtotal, total, sinal, preço do
-- item) como parâmetros; e orders/order_items/order_item_extras aceitavam INSERT
-- público direto. Chamando a API sem passar pelo site, dava para criar pedido
-- com qualquer valor.
--
-- Agora só a service role executa o RPC. O app o chama pelo servidor
-- (createOrderAction), que valida o pedido contra o catálogo e recalcula o
-- preço (inclusive o frete). O RPC é dono das tabelas e ignora RLS, então os
-- INSERTs públicos não fazem falta.
--
-- Ordem de implantação: o app novo (que já chama o RPC com a service role) vai
-- ao ar ANTES desta migration; senão o checkout do app antigo para de funcionar.

REVOKE EXECUTE ON FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb, uuid
) TO service_role;

DROP POLICY IF EXISTS "Qualquer um pode criar um pedido" ON orders;
DROP POLICY IF EXISTS "Itens do pedido são criados junto com o pedido" ON order_items;
DROP POLICY IF EXISTS "Itens de extras são criados junto com o pedido" ON order_item_extras;
