-- COE-36 e COE-37 (revisão de requisitos, 2026-12-15): preços e estoque
-- válidos também no banco, venha a gravação de onde vier.
--
-- Preços. O painel aceitava preço base zero ou negativo, e o preço de opção
-- negativo (ou texto inválido, que virava zero). Agora:
--   - produto: maior que zero e até 99.999,99;
--   - opção: obrigatório (o padrão continua 0, grátis), de zero a 99.999,99.
-- NaN: o numeric do Postgres aceita 'NaN', e 'NaN' > 0 é verdadeiro (NaN fica
-- acima de todos os números). O limite de cima o recusa, porque 'NaN' <= 99999.99
-- é falso; a regra diz isso por extenso para não depender da ordenação.
--
-- Estoque. A quantidade aceitava nulo e negativo. A criação do pedido já recusa
-- falta (EA002) e o cancelamento só devolve o reservado, então nenhum caminho
-- legítimo grava negativo; a regra deixa isso explícito. O ajuste do painel
-- passou a ser condicional (COE-37, no app): esta migration não muda funções.
--
-- Produção conferida só por leitura em 2026-12-15: preços base de 12 a 45;
-- opções de 0 a 19,50; nenhum nulo, NaN ou estoque negativo.

ALTER TABLE public.products
  ADD CONSTRAINT products_base_price_valido
  CHECK (base_price > 0 AND base_price <= 99999.99 AND base_price <> 'NaN'::numeric);

ALTER TABLE public.options ALTER COLUMN price SET NOT NULL;
ALTER TABLE public.options
  ADD CONSTRAINT options_price_valido
  CHECK (price >= 0 AND price <= 99999.99 AND price <> 'NaN'::numeric);

ALTER TABLE public.inventory ALTER COLUMN quantity SET NOT NULL;
ALTER TABLE public.inventory
  ADD CONSTRAINT inventory_quantity_valida
  CHECK (quantity >= 0);
