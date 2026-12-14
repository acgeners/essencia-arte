-- Reversão de 20261216000000_livro_financeiro.sql (item 39c-2a).
--
-- PRESERVA o livro financeiro: se houver qualquer lançamento (inclusive
-- anulações), a reversão é RECUSADA, e não há confirmação que a libere.
-- Registro financeiro não se apaga por reversão. Com lançamentos, a recuperação
-- é a correção progressiva (nova migration) ou voltar só o app na Vercel: o
-- painel anterior não usa o livro, e o livro continua guardado no banco.
--
-- Sem lançamentos, apaga as funções, a visão, as tabelas, a guarda e a linha do
-- histórico. Tudo numa transação; a tabela é travada ANTES da conferência, para
-- que nenhum lançamento entre entre a conferência e a exclusão (um lançamento em
-- andamento termina antes e entra na conferência). Com a tabela ocupada por
-- mais de 5 s, a reversão desiste sem mudar nada.

BEGIN;

SET LOCAL lock_timeout = '5s';
LOCK TABLE public.movimentos_do_pedido IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.movimentos_do_pedido) THEN
    RAISE EXCEPTION 'Há lançamentos no livro financeiro (item 39c-2a). Registro financeiro não se apaga por reversão: faça uma correção progressiva (nova migration) ou volte só o app.';
  END IF;
END
$$;

DROP FUNCTION public.entrada_recebida(text[]);
DROP VIEW public.situacao_financeira;
DROP FUNCTION public.anular_movimento(uuid, text, uuid, boolean);
DROP FUNCTION public.registrar_saida(uuid, text, numeric, date, text, text, uuid, text, uuid, boolean, boolean);
DROP FUNCTION public.registrar_recebimento(uuid, numeric, date, text, text, text, uuid, boolean);
DROP FUNCTION public.livro_conferir_transacao(text);
DROP FUNCTION public.livro_conferir_lancamento(uuid, numeric, date, text, text, text);
DROP FUNCTION public.liquido_do_pedido(uuid);
DROP FUNCTION public.movimento_efetivo(uuid);
DROP TABLE public.movimentos_do_pedido;
DROP TABLE public.livro_financeiro;
DROP FUNCTION public.livro_financeiro_guard();

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261216000000';

COMMIT;
