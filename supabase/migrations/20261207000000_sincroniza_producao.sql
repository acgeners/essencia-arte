-- Alinha as migrations com o banco de produção (auditoria de 2026-12-07).
-- Os itens 1 e 2 já existiam em produção, criados à mão pelo painel; aqui ficam
-- registrados para que um banco criado só pelas migrations fique igual.
-- O item 3 é uma limpeza nova. Idempotente.

-- 1. Coluna usada pelo formulário de produtos (commit fa9e464), criada sem migration.
ALTER TABLE products ADD COLUMN IF NOT EXISTS option_ids uuid[] DEFAULT ARRAY[]::uuid[];

-- 2. Bucket público das imagens de produto. Sem policies em storage.objects:
--    a leitura é pública (bucket public) e o upload é feito com a service role.
INSERT INTO storage.buckets (id, name, public)
VALUES ('essencia_arte', 'essencia_arte', true)
ON CONFLICT (id) DO NOTHING;

-- 3. Versão antiga (19 parâmetros) do RPC de criação de pedido. A migration
--    20260427000002 usou CREATE OR REPLACE com um parâmetro a mais (p_customer_id),
--    o que cria uma sobrecarga em vez de substituir. O app sempre envia
--    p_customer_id; a versão de 20 parâmetros tem DEFAULT null para ele.
DROP FUNCTION IF EXISTS create_order_with_stock_check(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric,
  uuid, text, uuid, uuid, uuid, uuid, uuid, uuid, numeric, jsonb
);
