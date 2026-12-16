-- Contas de clientes: endereços (políticas de customer_addresses, sem teste até
-- a revisão de requisitos: HIG-25) e a trava da demonstração para cadastro e
-- endereços (SEC-19, migration 20261221000000). Roda com `pnpm test:db`, depois
-- da base comum (_harness.sql), numa transação desfeita no fim.
--
-- Cada pg_temp.verifica roda numa subtransação desfeita no fim: uma verificação
-- não enxerga o que a outra alterou.

INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
  ('a1a1a1a1-0000-4000-8000-00000000c0a1', 'contas-a@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{"full_name":"Cliente A"}'),
  ('b2b2b2b2-0000-4000-8000-00000000c0b2', 'contas-b@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}', '{"full_name":"Cliente B"}'),
  ('c3c3c3c3-0000-4000-8000-00000000c0c3', 'contas-admin@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email","role":"admin"}', '{"full_name":"Admin Contas"}');
INSERT INTO public.customer_addresses (id, customer_id, zip_code, street, number, district, city, state) VALUES
  ('a1a1a1a1-0000-4000-8000-0000000ad0a1', 'a1a1a1a1-0000-4000-8000-00000000c0a1', '13140735', 'Rua A', '1', 'Centro', 'Paulinia', 'SP'),
  ('b2b2b2b2-0000-4000-8000-0000000ad0b2', 'b2b2b2b2-0000-4000-8000-00000000c0b2', '13140735', 'Rua B', '2', 'Centro', 'Paulinia', 'SP');

CREATE FUNCTION pg_temp.registra(p_papel text, p_verificacao text, p_esperado text, p_obtido text)
RETURNS void LANGUAGE sql AS $f$
  INSERT INTO _rls (papel, verificacao, esperado, obtido, ok)
  VALUES (p_papel, p_verificacao, p_esperado, coalesce(p_obtido, 'null'), p_obtido IS NOT DISTINCT FROM p_esperado)
$f$;

-- 1. Endereços com a loja comum (modo_demonstracao = false) -----------------------
UPDATE public.configuracao_loja SET modo_demonstracao = false;

SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'cliente A vê só os próprios endereços', $$SELECT count(*)::text FROM public.customer_addresses$$, '1');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'cliente A não altera o endereço do cliente B (nenhuma linha)',
  pg_temp.conta($$UPDATE public.customer_addresses SET street = 'Invasão' WHERE id = 'b2b2b2b2-0000-4000-8000-0000000ad0b2'$$), '0');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'cliente A não apaga o endereço do cliente B (nenhuma linha)',
  pg_temp.conta($$DELETE FROM public.customer_addresses WHERE id = 'b2b2b2b2-0000-4000-8000-0000000ad0b2'$$), '0');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'cliente A não cria endereço em nome do cliente B (RLS, 42501)',
  $$INSERT INTO public.customer_addresses (customer_id, zip_code, street, number, district, city, state) VALUES ('b2b2b2b2-0000-4000-8000-00000000c0b2', '13140735', 'Rua', '3', 'Centro', 'Paulinia', 'SP')$$, 'erro 42501');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'cliente A não passa o próprio endereço para o cliente B (RLS, 42501)',
  $$UPDATE public.customer_addresses SET customer_id = 'b2b2b2b2-0000-4000-8000-00000000c0b2' WHERE id = 'a1a1a1a1-0000-4000-8000-0000000ad0a1'$$, 'erro 42501');
SELECT pg_temp.verifica('anon', NULL,
  'visitante não lê endereço nenhum', $$SELECT count(*)::text FROM public.customer_addresses$$, '0');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'loja comum: cliente A cria, altera e apaga os próprios endereços e altera o próprio cadastro',
  $$INSERT INTO public.customer_addresses (customer_id, zip_code, street, number, district, city, state) VALUES ('a1a1a1a1-0000-4000-8000-00000000c0a1', '13140735', 'Rua Nova', '9', 'Centro', 'Paulinia', 'SP'); UPDATE public.customer_addresses SET number = '10' WHERE id = 'a1a1a1a1-0000-4000-8000-0000000ad0a1'; DELETE FROM public.customer_addresses WHERE street = 'Rua Nova'; UPDATE public.customers SET phone = '11900000001' WHERE id = 'a1a1a1a1-0000-4000-8000-00000000c0a1'$$, 'ok');

-- 2. Demonstração ligada (SEC-19) --------------------------------------------------
UPDATE public.configuracao_loja SET modo_demonstracao = true;

SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'demonstração: cliente não altera o próprio cadastro (EA008)',
  $$UPDATE public.customers SET full_name = 'Outro nome' WHERE id = 'a1a1a1a1-0000-4000-8000-00000000c0a1'$$, 'erro EA008');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'demonstração: cliente não cria endereço (EA008)',
  $$INSERT INTO public.customer_addresses (customer_id, zip_code, street, number, district, city, state) VALUES ('a1a1a1a1-0000-4000-8000-00000000c0a1', '13140735', 'Rua', '4', 'Centro', 'Paulinia', 'SP')$$, 'erro EA008');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'demonstração: cliente não altera o próprio endereço (EA008)',
  $$UPDATE public.customer_addresses SET number = '11' WHERE id = 'a1a1a1a1-0000-4000-8000-0000000ad0a1'$$, 'erro EA008');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'demonstração: cliente não apaga o próprio endereço (EA008)',
  $$DELETE FROM public.customer_addresses WHERE id = 'a1a1a1a1-0000-4000-8000-0000000ad0a1'$$, 'erro EA008');
SELECT pg_temp.verifica('cliente', 'a1a1a1a1-0000-4000-8000-00000000c0a1',
  'demonstração: cliente continua lendo os próprios dados', $$SELECT count(*)::text FROM public.customer_addresses$$, '1');
SELECT pg_temp.verifica('admin', 'c3c3c3c3-0000-4000-8000-00000000c0c3',
  'demonstração: a administração continua alterando cadastros (painel)',
  $$UPDATE public.customers SET phone = '11900000002' WHERE id = 'c3c3c3c3-0000-4000-8000-00000000c0c3'$$, 'ok');
SELECT pg_temp.verifica('servidor', NULL,
  'demonstração: o servidor da loja (service role) não é barrado pela trava',
  $$UPDATE public.customers SET phone = '11900000003' WHERE id = 'b2b2b2b2-0000-4000-8000-00000000c0b2'$$, 'ok');

DO $t$
DECLARE r text;
BEGIN
  -- Sem usuário na requisição (Auth criando o perfil, SQL da operação): passa.
  PERFORM set_config('request.jwt.claims', '', true);
  BEGIN
    INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data)
    VALUES ('d4d4d4d4-0000-4000-8000-00000000c0d4', 'contas-novo@teste.invalid', 'authenticated', 'authenticated', '{"provider":"email"}');
    r := (SELECT count(*)::text FROM public.customers WHERE id = 'd4d4d4d4-0000-4000-8000-00000000c0d4');
  EXCEPTION WHEN OTHERS THEN
    r := 'erro ' || SQLSTATE;
  END;
  PERFORM pg_temp.registra('banco', 'demonstração: o perfil criado pelo Auth (sem usuário na requisição) não é barrado', '1', r);

  -- Sem a linha de configuração não dá para testar (ela não pode ser apagada);
  -- a regra "na dúvida, recusa" é a mesma dos pedidos (IS DISTINCT FROM false).
END
$t$;

UPDATE public.configuracao_loja SET modo_demonstracao = false;

SELECT papel, verificacao, esperado, obtido, ok FROM _rls ORDER BY n;
