-- Modo demonstração no banco (portfólio, decisão da Ana em 2026-12-15;
-- docs/PLANO-PORTFOLIO.md §3).
--
-- O app em modo demonstração (NEXT_PUBLIC_MODO_DEMONSTRACAO=1) já não chama a
-- criação de pedidos. Esta chave é a segunda trava, no banco: com ela ligada,
-- nenhum pedido novo entra, venha de que versão do app vier. Isso inclui os
-- deployments antigos da Vercel, que guardam as variáveis da época, inclusive a
-- chave PIX real, e podem voltar ao ar por uma restauração.
--
-- Desligada por padrão: os testes locais e uma futura operação comercial
-- seguem como estão. Só o dono do banco (postgres, pelo SQL Editor ou pela
-- Management API) liga ou desliga; o app nem lê a tabela.
--
--   UPDATE public.configuracao_loja SET modo_demonstracao = true;   -- liga
--   UPDATE public.configuracao_loja SET modo_demonstracao = false;  -- volta a vender
--
-- Na dúvida, recusa: sem a linha (ou com qualquer valor que não seja false), o
-- pedido não entra. A linha não pode ser apagada nem a tabela esvaziada, e
-- alterado_em marca sozinho a hora de cada mudança.
--
-- Recusa com EA008, antes de gravar: a transação inteira é desfeita (estoque,
-- limites e itens), e o app mostra a mensagem da demonstração.

CREATE TABLE public.configuracao_loja (
  id boolean PRIMARY KEY DEFAULT true CONSTRAINT configuracao_loja_uma_linha CHECK (id),
  modo_demonstracao boolean NOT NULL DEFAULT false,
  alterado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.configuracao_loja IS
  'Uma linha. modo_demonstracao = true: o banco recusa pedidos novos (EA008), em qualquer versão do app.';

INSERT INTO public.configuracao_loja (id) VALUES (true);

-- Sem policies: com RLS ligada, ninguém da API lê nem altera. Só o dono.
ALTER TABLE public.configuracao_loja ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.configuracao_loja FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.recusar_pedido_em_demonstracao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_demonstracao boolean;
BEGIN
  SELECT c.modo_demonstracao INTO v_demonstracao FROM public.configuracao_loja c WHERE c.id;
  -- Só "false" explícito deixa vender: sem a linha (NULL), recusa também.
  IF v_demonstracao IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'loja em modo demonstração (ou sem configuração): pedidos desativados'
      USING ERRCODE = 'EA008', HINT = 'modo_demonstracao';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.recusar_pedido_em_demonstracao() FROM PUBLIC, anon, authenticated, service_role;

-- A configuração não some: nem DELETE da linha nem TRUNCATE da tabela.
-- Para voltar a vender, UPDATE ... SET modo_demonstracao = false.
CREATE FUNCTION public.configuracao_loja_guarda()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.alterado_em := now();
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'a configuração da loja não pode ser apagada: use UPDATE'
    USING ERRCODE = '42501', HINT = 'configuracao_loja';
END
$$;

REVOKE ALL ON FUNCTION public.configuracao_loja_guarda() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER configuracao_loja_guarda_linha
  BEFORE UPDATE OR DELETE ON public.configuracao_loja
  FOR EACH ROW EXECUTE FUNCTION public.configuracao_loja_guarda();

CREATE TRIGGER configuracao_loja_guarda_tabela
  BEFORE TRUNCATE ON public.configuracao_loja
  FOR EACH STATEMENT EXECUTE FUNCTION public.configuracao_loja_guarda();

-- O nome começa por "b" de propósito: os gatilhos BEFORE INSERT de orders disparam
-- em ordem alfabética, e este deve recusar antes de qualquer outra regra.
CREATE TRIGGER orders_bloqueio_demonstracao
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.recusar_pedido_em_demonstracao();
