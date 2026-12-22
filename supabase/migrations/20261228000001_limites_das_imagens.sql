-- Limites do bucket das imagens dos produtos (2026-12-22; envio confiável de imagens,
-- docs/PROPOSTA-FERRAMENTAS-IA.md §5).
--
-- Última linha de defesa, abaixo das conferências do app: o navegador reduz cada
-- foto (lado maior de até 2.000 px, sem metadados) e o servidor confere o tipo
-- pelos bytes e o tamanho (src/lib/catalogo/imagens.ts). Aqui, o Storage recusa
-- qualquer envio fora de JPEG, PNG ou WebP, ou acima de 5 MiB, também com a
-- service role e também pelo painel do Supabase. Os arquivos que já estão no
-- bucket não mudam (os limites valem para os envios novos).
--
-- Reverter: UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL
-- WHERE id = 'essencia_arte' (sem efeito nos arquivos).

UPDATE storage.buckets
   SET file_size_limit = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
 WHERE id = 'essencia_arte';
