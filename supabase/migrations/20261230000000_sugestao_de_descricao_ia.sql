-- Sugestão de descrição por IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1): o registro
-- das chamadas (ia_chamadas, migration 20261229000000) passa a aceitar a segunda
-- ferramenta, 'descricao'.
--
-- As funções de reserva, conclusão e resumo não mudam: elas já separam por
-- ferramenta a trava, a cota do mês, a revisão de custo e "uma por vez". A cota e o
-- andamento das fotos não são afetados pelas descrições, e vice-versa.
--
-- Só a tabela muda, e as linhas das fotos continuam sob as mesmas regras:
--   - a ferramenta: 'fotos' ou 'descricao';
--   - o modo: obrigatório nas fotos e vazio na descrição (que não tem modo);
--   - a paleta e o caminho do arquivo: só nas fotos.
-- A descrição grava, ao concluir, a impressão digital (SHA-256) do texto gerado, que
-- ia_concluir exige; um texto nunca coincide com os bytes de uma imagem válida.

ALTER TABLE public.ia_chamadas DROP CONSTRAINT ia_chamadas_ferramenta_check;
ALTER TABLE public.ia_chamadas ADD CONSTRAINT ia_chamadas_ferramenta_check
  CHECK (ferramenta IN ('fotos', 'descricao'));

ALTER TABLE public.ia_chamadas ALTER COLUMN modo DROP NOT NULL;
ALTER TABLE public.ia_chamadas ADD CONSTRAINT ia_chamadas_modo_da_ferramenta
  CHECK ((ferramenta = 'fotos') = (modo IS NOT NULL));
ALTER TABLE public.ia_chamadas ADD CONSTRAINT ia_chamadas_paleta_e_caminho_so_nas_fotos
  CHECK (ferramenta = 'fotos' OR (paleta IS NULL AND caminho IS NULL));
