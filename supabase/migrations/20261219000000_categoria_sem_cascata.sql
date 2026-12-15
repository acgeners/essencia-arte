-- COE-31 (validação de 2026-12-15): excluir uma categoria apagava junto os
-- produtos dela (ON DELETE CASCADE em products.category_id). Só a tela impedia,
-- contando os produtos quando a página abria; por uma aba desatualizada, a
-- categoria saía e o produto sumia sem aviso (reproduzido no ambiente local).
--
-- Agora o banco recusa: categoria com produto não se exclui (23503, chave
-- estrangeira), venha a exclusão de onde vier. Vale também em operações
-- concorrentes: incluir um produto trava a linha da categoria (FOR KEY SHARE) e
-- a exclusão precisa dela inteira (FOR UPDATE), então uma espera a outra; quem
-- termina depois encontra o estado final e é recusado se ele não fecha.
--
-- O nome da restrição continua o mesmo: o app o usa nas consultas
-- (categories!products_category_id_fkey). Excluir um produto continua levando
-- os vínculos de opções dele (product_options, em cascata), e um produto com
-- pedido continua sem poder sair (order_items, sem cascata).

ALTER TABLE public.products DROP CONSTRAINT products_category_id_fkey;

ALTER TABLE public.products
  ADD CONSTRAINT products_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;
