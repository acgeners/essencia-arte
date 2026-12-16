-- SEC-19 (revisão de requisitos, 2026-12-15): na demonstração, contas que já
-- existem não gravam dados pessoais, nem pela tela, nem pela API direta.
--
-- Antes, o modo demonstração recusava só o cadastro novo (no app) e os pedidos
-- (no banco, EA008). Quem já tinha conta entrava e gravava o próprio cadastro
-- (nome e telefone) e os próprios endereços, inclusive chamando a API do banco
-- com o próprio token: o RLS permite. Agora a mesma trava da loja
-- (configuracao_loja.modo_demonstracao) vale também para `customers` e
-- `customer_addresses`:
--   - quem chega pela API como usuário comum (auth.uid() presente e sem
--     is_admin()) é recusado com EA008, como nos pedidos;
--   - a administração continua livre (o painel é da Ana);
--   - o servidor da loja (service role), o Auth (criação do perfil no cadastro)
--     e o SQL direto da operação não têm usuário na requisição e passam.
-- Na dúvida, recusa: sem a linha de configuração, vale como demonstração
-- (mesma regra dos pedidos).
--
-- O que esta trava não cobre: alterações feitas direto no Auth (e-mail, senha e
-- metadados da própria conta), que não passam por estas tabelas. Ver SEC-19 no
-- DIAGNOSTICO: a conta de cliente existente é neutralizada na anonimização.

CREATE FUNCTION public.recusar_conta_em_demonstracao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_demonstracao boolean;
BEGIN
  -- Sem usuário na requisição: service role, Auth ou SQL direto.
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  SELECT c.modo_demonstracao INTO v_demonstracao FROM public.configuracao_loja c WHERE c.id;
  IF v_demonstracao IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'loja em modo demonstração (ou sem configuração): a conta não é alterada'
      USING ERRCODE = 'EA008', HINT = 'modo_demonstracao';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;
REVOKE ALL ON FUNCTION public.recusar_conta_em_demonstracao() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER customers_bloqueio_demonstracao
  BEFORE INSERT OR UPDATE OR DELETE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.recusar_conta_em_demonstracao();

CREATE TRIGGER customer_addresses_bloqueio_demonstracao
  BEFORE INSERT OR UPDATE OR DELETE ON public.customer_addresses
  FOR EACH ROW EXECUTE FUNCTION public.recusar_conta_em_demonstracao();
