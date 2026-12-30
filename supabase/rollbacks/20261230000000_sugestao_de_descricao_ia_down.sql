-- Reversão de 20261230000000_sugestao_de_descricao_ia.sql.
--
-- Volta o registro das chamadas (ia_chamadas) a aceitar só a edição de fotografias:
-- a ferramenta só 'fotos', o modo obrigatório e sem as duas regras da descrição. As
-- funções não mudam (a migration também não as mudou). As linhas das fotos ficam.
--
-- As linhas da sugestão de descrição saem, porque o modo volta a ser obrigatório. Elas
-- são o histórico de custo da ferramenta: com alguma registrada, a reversão é recusada
-- até a sessão declarar que o registro foi exportado:
--   SET essencia.ia_descricoes_exportadas = 'sim'.
--
-- ANTES: o app de volta ao anterior, ou IA_DESCRICOES desligada (o desta versão grava
-- linhas 'descricao' quando a ferramenta está ligada). Como nas outras reversões, o
-- registro no histórico de migrations sai à parte.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.ia_chamadas IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ia_chamadas WHERE ferramenta <> 'fotos')
     AND coalesce(current_setting('essencia.ia_descricoes_exportadas', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há sugestões de descrição registradas: exporte o registro e declare SET essencia.ia_descricoes_exportadas = ''sim'' antes de reverter';
  END IF;
END
$$;

DELETE FROM public.ia_chamadas WHERE ferramenta <> 'fotos';

ALTER TABLE public.ia_chamadas DROP CONSTRAINT ia_chamadas_paleta_e_caminho_so_nas_fotos;
ALTER TABLE public.ia_chamadas DROP CONSTRAINT ia_chamadas_modo_da_ferramenta;
ALTER TABLE public.ia_chamadas ALTER COLUMN modo SET NOT NULL;
ALTER TABLE public.ia_chamadas DROP CONSTRAINT ia_chamadas_ferramenta_check;
ALTER TABLE public.ia_chamadas ADD CONSTRAINT ia_chamadas_ferramenta_check CHECK (ferramenta IN ('fotos'));

COMMIT;
