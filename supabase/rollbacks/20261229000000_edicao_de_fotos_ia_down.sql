-- Reversão de 20261229000000_edicao_de_fotos_ia.sql.
--
-- Remove o registro das chamadas da edição de fotografias com IA e as funções dele.
-- As imagens já salvas com o prefixo ia- continuam nos produtos e no Storage: são
-- arquivos comuns para o app anterior.
--
-- Com chamadas registradas, a reversão é recusada até a sessão declarar que o
-- registro foi exportado (é o histórico de custos): SET essencia.ia_chamadas_exportadas = 'sim'.
--
-- ANTES: o app de volta ao anterior (o desta versão usa a tabela e as funções).

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE public.ia_chamadas IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ia_chamadas)
     AND coalesce(current_setting('essencia.ia_chamadas_exportadas', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há chamadas registradas: exporte o registro e declare SET essencia.ia_chamadas_exportadas = ''sim'' antes de reverter';
  END IF;
END
$$;

DROP FUNCTION public.ia_registrar_caminho(uuid, text, text);
DROP FUNCTION public.ia_impressoes_conhecidas(uuid, text[]);
DROP FUNCTION public.ia_concluir(bigint, uuid, text, numeric, jsonb, text, text, text);
DROP FUNCTION public.ia_reservar(text, uuid, uuid, uuid, text, text, text, text, boolean, numeric, numeric, integer);
DROP FUNCTION public.ia_resumo_do_mes(text);
DROP FUNCTION public.ia_inicio_do_mes();
DROP TABLE public.ia_chamadas;

COMMIT;
