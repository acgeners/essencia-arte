-- Item 39c-2b: fluxos financeiros sobre o livro da 39c-2a.
-- Proposta: docs/PROPOSTA-ITEM-39C2.md (§13 e §14); decisões da Ana de 2026-12-14.
--
--   - confirmar_pagamento: confirma a entrada pelo que está registrado no livro.
--     Usa os recebimentos já lançados (sem duplicar); lança, na mesma transação,
--     o recebimento informado pela administradora (nunca um valor presumido); não
--     confirma com o líquido abaixo da entrada;
--   - confirmar_entrega: com o restante registrado, ou com a declaração explícita
--     de que ficou saldo a receber (nenhum lançamento fictício);
--   - o gatilho de status passa a exigir essas funções: o UPDATE direto, a API e
--     o painel antigo não confirmam pagamento nem entrega;
--   - aplicar_valor: leva um valor disponível de um pedido para outro, com o
--     consentimento registrado e confirmação da administradora; os dois lados na
--     mesma transação, ligados; a anulação desfaz os dois. É movimento INTERNO:
--     não entra no caixa nem na conciliação;
--   - resumo_financeiro, conciliacao, pendencias_financeiras: agregados no banco,
--     um valor só por chamada (sem o limite de linhas da API truncar totais).
--
-- Reversão: supabase/rollbacks/20261217000000_fluxos_financeiros_down.sql. Recusa
-- se houver aplicação entre pedidos (o livro da 2a não a representa).

-- 1. Aplicação entre pedidos: campos e tipos ---------------------------------------

ALTER TABLE public.movimentos_do_pedido
  ADD COLUMN par_id uuid,
  ADD COLUMN pedido_relacionado uuid REFERENCES public.orders(id),
  ADD COLUMN consentimento jsonb;

CREATE INDEX movimentos_do_pedido_par_id ON public.movimentos_do_pedido (par_id) WHERE par_id IS NOT NULL;

COMMENT ON COLUMN public.movimentos_do_pedido.par_id IS
  'Aplicação entre pedidos (item 39c-2b): liga a saída de um pedido à entrada do outro.';
COMMENT ON COLUMN public.movimentos_do_pedido.consentimento IS
  'Aplicação (item 39c-2b): como o cliente concordou (meio, data, descrição) e quem confirmou.';

ALTER TABLE public.movimentos_do_pedido DROP CONSTRAINT movimento_formato;
ALTER TABLE public.movimentos_do_pedido ADD CONSTRAINT movimento_formato CHECK (
  (tipo = 'recebimento' AND motivo IS NULL AND valor > 0 AND data_no_banco IS NOT NULL
     AND meio IN ('pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
     AND devolve_id IS NULL AND anula_id IS NULL AND par_id IS NULL AND pedido_relacionado IS NULL AND consentimento IS NULL)
  OR (tipo = 'saida' AND motivo IN ('reembolso', 'estorno_banco') AND valor > 0 AND data_no_banco IS NOT NULL
     AND meio IN ('pix', 'devolucao_pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
     AND (meio = 'devolucao_pix') = (devolve_id IS NOT NULL) AND anula_id IS NULL
     AND par_id IS NULL AND pedido_relacionado IS NULL AND consentimento IS NULL)
  OR (tipo IN ('aplicacao_saida', 'aplicacao_entrada') AND valor > 0 AND motivo IS NULL AND data_no_banco IS NULL
     AND meio IS NULL AND id_transacao IS NULL AND devolve_id IS NULL AND anula_id IS NULL
     AND par_id IS NOT NULL AND pedido_relacionado IS NOT NULL AND pedido_relacionado <> order_id
     AND jsonb_typeof(consentimento) = 'object')
  OR (tipo = 'anulacao' AND anula_id IS NOT NULL AND motivo IS NULL AND valor IS NULL AND data_no_banco IS NULL
     AND meio IS NULL AND id_transacao IS NULL AND devolve_id IS NULL
     AND par_id IS NULL AND pedido_relacionado IS NULL AND consentimento IS NULL
     AND length(btrim(coalesce(observacao, ''))) >= 5)
);

-- 2. Líquido: recebido + aplicado de outro pedido - saídas - aplicado em outro pedido

CREATE OR REPLACE FUNCTION public.liquido_do_pedido(p_pedido uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(sum(CASE WHEN m.tipo IN ('recebimento', 'aplicacao_entrada') THEN m.valor ELSE -m.valor END), 0.00)
    FROM public.movimentos_do_pedido m
   WHERE m.order_id = p_pedido AND m.tipo IN ('recebimento', 'saida', 'aplicacao_entrada', 'aplicacao_saida')
     AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)
$$;

-- 3. Situação: com as aplicações separadas do dinheiro externo ---------------------

DROP VIEW public.situacao_financeira;

CREATE VIEW public.situacao_financeira WITH (security_invoker = true) AS
WITH efetivos AS (
  SELECT m.order_id,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'recebimento'), 0.00) AS recebido,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'saida'), 0.00) AS saidas,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'aplicacao_entrada'), 0.00) AS aplicado_entrada,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'aplicacao_saida'), 0.00) AS aplicado_saida,
         count(*) AS lancamentos
    FROM public.movimentos_do_pedido m
   WHERE m.tipo IN ('recebimento', 'saida', 'aplicacao_entrada', 'aplicacao_saida')
     AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)
   GROUP BY m.order_id
), anulacoes AS (
  SELECT m.order_id, count(*) AS n FROM public.movimentos_do_pedido m WHERE m.tipo = 'anulacao' GROUP BY m.order_id
), base AS (
  SELECT o.id AS order_id, o.code, o.status, o.created_at, o.customer_name, o.total, o.deposit,
         coalesce(e.recebido, 0.00) AS recebido, coalesce(e.saidas, 0.00) AS saidas,
         coalesce(e.recebido, 0.00) - coalesce(e.saidas, 0.00)
           + coalesce(e.aplicado_entrada, 0.00) - coalesce(e.aplicado_saida, 0.00) AS liquido,
         coalesce(e.lancamentos, 0) AS lancamentos, coalesce(an.n, 0) AS anulacoes,
         o.created_at < (SELECT l.inicio FROM public.livro_financeiro l) AS anterior_ao_livro,
         coalesce(e.aplicado_entrada, 0.00) AS aplicado_entrada, coalesce(e.aplicado_saida, 0.00) AS aplicado_saida
    FROM public.orders o
    LEFT JOIN efetivos e ON e.order_id = o.id
    LEFT JOIN anulacoes an ON an.order_id = o.id
)
SELECT b.order_id, b.code, b.status, b.created_at, b.customer_name, b.total, b.deposit, b.recebido, b.saidas,
       b.liquido, b.lancamentos, b.anulacoes, b.anterior_ao_livro, s.situacao,
       CASE s.situacao
         WHEN 'inconsistente' THEN -b.liquido
         WHEN 'a_devolver' THEN b.liquido
         WHEN 'excedente' THEN b.liquido - b.total
         WHEN 'aguardando_entrada' THEN b.deposit
         WHEN 'entrada_parcial' THEN b.deposit - b.liquido
         WHEN 'restante_a_receber' THEN b.total - b.liquido
         WHEN 'restante_nao_registrado' THEN b.total - b.liquido
       END AS valor_pendente,
       b.aplicado_entrada, b.aplicado_saida
  FROM base b
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN b.liquido < 0 THEN 'inconsistente'
      WHEN b.anterior_ao_livro AND b.lancamentos = 0 THEN 'anterior_ao_registro'
      WHEN b.status = 'cancelled' THEN
        CASE WHEN b.liquido > 0 THEN 'a_devolver' WHEN b.lancamentos > 0 THEN 'devolvido' ELSE 'sem_lancamento' END
      WHEN b.liquido > b.total THEN 'excedente'
      WHEN b.status = 'pending_payment' THEN
        CASE WHEN b.liquido = 0 THEN 'aguardando_entrada' WHEN b.liquido < b.deposit THEN 'entrada_parcial' ELSE 'entrada_recebida' END
      WHEN b.status = 'delivered' THEN
        CASE WHEN b.lancamentos = 0 THEN 'entregue_sem_lancamento' WHEN b.liquido < b.total THEN 'restante_nao_registrado' ELSE 'quitado' END
      ELSE
        CASE WHEN b.lancamentos = 0 THEN 'confirmado_sem_lancamento' WHEN b.liquido < b.deposit THEN 'entrada_parcial'
             WHEN b.liquido < b.total THEN 'restante_a_receber' ELSE 'quitado' END
    END AS situacao
  ) s
 WHERE (SELECT public.is_admin());

COMMENT ON VIEW public.situacao_financeira IS
  'Situação financeira de cada pedido (itens 39c-2a e 39c-2b), dos lançamentos não anulados. recebido e saidas: dinheiro externo; aplicado_entrada e aplicado_saida: transferências internas entre pedidos; liquido: as quatro juntas.';

REVOKE ALL ON public.situacao_financeira FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.situacao_financeira TO authenticated;

-- 4. Gatilho de status: confirmações pelo livro ---------------------------------------

CREATE OR REPLACE FUNCTION public.orders_status_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_decisao jsonb;
  v_modo text;
  v_devolver jsonb;        -- quantidade a devolver por opção
  v_escritas text[];       -- opções cujo estoque a escrita de fato alterou
BEGIN
  -- Mesmo status: nada a fazer (confirmar ou cancelar de novo não tem efeito).
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.order_status_transitions t
     WHERE t.from_status = OLD.status AND t.to_status = NEW.status
  ) THEN
    RAISE EXCEPTION 'Transição de status não permitida: % → %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  -- Item 39c-2b: pagamento e entrega só se confirmam pelo livro financeiro (as
  -- funções confirmar_pagamento e confirmar_entrega conferem os valores e
  -- sinalizam a transação, presa ao pedido). O UPDATE direto, a API e o painel
  -- antigo não confirmam sem as garantias novas.
  IF OLD.status = 'pending_payment' AND NEW.status = 'payment_confirmed'
     AND coalesce(current_setting('essencia.pagamento_confirmado', true), '') IS DISTINCT FROM OLD.id::text THEN
    RAISE EXCEPTION 'Confirmar o pagamento exige o recebimento registrado no livro (confirme pelo painel atualizado)'
      USING ERRCODE = 'check_violation', HINT = 'confirmar_pelo_livro';
  END IF;
  IF OLD.status = 'shipped' AND NEW.status = 'delivered'
     AND coalesce(current_setting('essencia.entrega_confirmada', true), '') IS DISTINCT FROM OLD.id::text THEN
    RAISE EXCEPTION 'Confirmar a entrega exige registrar o restante recebido, ou declarar o saldo (confirme pelo painel atualizado)'
      USING ERRCODE = 'check_violation', HINT = 'confirmar_entrega_pelo_livro';
  END IF;

  IF NEW.status = 'cancelled' THEN
    -- Decisão de cancelar_pedido, nesta transação e para este pedido.
    v_decisao := nullif(current_setting('essencia.devolucao_decidida', true), '')::jsonb;
    IF v_decisao IS NOT NULL AND (v_decisao->>'pedido') IS DISTINCT FROM OLD.id::text THEN
      v_decisao := NULL;
    END IF;

    IF OLD.estoque_reservado IS NULL THEN
      -- Pedido anterior ao item 37: não há registro do que foi reservado. Nada
      -- é devolvido por presunção (nem do reservado, nem do que foi usado).
      v_modo := 'sem_registro';
      v_devolver := '{}'::jsonb;
    ELSIF OLD.estoque_reservado = '{}'::jsonb THEN
      v_modo := 'sem_materiais';
      v_devolver := '{}'::jsonb;
    ELSIF OLD.status IN ('in_production', 'ready') THEN
      IF v_decisao IS NULL OR jsonb_typeof(v_decisao->'materiais') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Cancelar um pedido em produção ou pronto exige decidir quanto de cada material volta ao estoque (cancele pelo painel atualizado)'
          USING ERRCODE = 'check_violation', HINT = 'decisao_obrigatoria';
      END IF;
      -- Conferência de novo, aqui (cancelar_pedido já validou): as mesmas
      -- opções do reservado, cada uma de 0 até o reservado.
      IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_decisao->'materiais') k)
           IS DISTINCT FROM (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(OLD.estoque_reservado) k)
         OR EXISTS (
           SELECT 1 FROM jsonb_each(v_decisao->'materiais') d
            WHERE jsonb_typeof(d.value) <> 'number' OR d.value::text !~ '^(0|[1-9][0-9]*)$'
               OR d.value::text::int > (OLD.estoque_reservado->>d.key)::int
         ) THEN
        RAISE EXCEPTION 'Decisão de devolução inválida para este pedido' USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_modo := 'decisao';
      v_devolver := v_decisao->'materiais';
    ELSE
      -- Aguardando pagamento ou pago: nada foi produzido; tudo volta.
      v_modo := 'integral';
      v_devolver := OLD.estoque_reservado;
    END IF;

    -- Devolve, travando o estoque em ordem fixa (option_id), a mesma da criação
    -- e de outros cancelamentos. Linha de estoque apagada é recriada.
    PERFORM 1
       FROM public.inventory inv
      WHERE inv.option_id IN (SELECT r.key::uuid FROM jsonb_each_text(v_devolver) r WHERE r.value::int > 0)
      ORDER BY inv.option_id
      FOR UPDATE OF inv;

    -- O registro sai do resultado da própria escrita (RETURNING), e não de uma
    -- leitura anterior: se a opção foi apagada do catálogo, mesmo no meio deste
    -- cancelamento, a escrita não a encontra, e ela fica como não devolvida.
    WITH escrita AS (
      INSERT INTO public.inventory (option_id, quantity)
      SELECT r.key::uuid, r.value::int
        FROM jsonb_each_text(v_devolver) r
        JOIN public.options o ON o.id = r.key::uuid
       WHERE r.value::int > 0
       ORDER BY r.key
      ON CONFLICT (option_id) DO UPDATE
         SET quantity = public.inventory.quantity + EXCLUDED.quantity,
             updated_at = now()
      RETURNING option_id
    )
    SELECT coalesce(array_agg(option_id::text), '{}') INTO v_escritas FROM escrita;

    NEW.devolucao_estoque := jsonb_build_object(
      'modo', v_modo,
      -- O que voltou de fato: a quantidade de cada opção que a escrita alterou;
      -- 0 para as demais (decisão de 0, ou sem estoque para onde voltar).
      'materiais', (SELECT coalesce(jsonb_object_agg(r.key, CASE WHEN r.key = ANY (v_escritas) THEN r.value::int ELSE 0 END), '{}'::jsonb)
                      FROM jsonb_each_text(v_devolver) r),
      -- O que deveria voltar e não voltou: a opção não existe mais no catálogo.
      'nao_devolvidos', (SELECT coalesce(jsonb_object_agg(r.key, r.value::int), '{}'::jsonb)
                           FROM jsonb_each_text(v_devolver) r
                          WHERE r.value::int > 0 AND NOT (r.key = ANY (v_escritas))),
      'em', now());

    -- A decisão vale para um cancelamento só.
    PERFORM set_config('essencia.devolucao_decidida', '', true);
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_status_guard() FROM PUBLIC, anon, authenticated, service_role;

-- 5. Registro das confirmações -------------------------------------------------------------
-- Cada confirmação de pagamento ou de entrega fica registrada, na mesma transação
-- da mudança de status: prova a operação (a idempotência confere por ela, e não
-- por um recebimento, que pode ter outra origem) e guarda, de forma auditável, a
-- declaração de entrega com saldo a receber. Só acréscimos.

CREATE TABLE public.confirmacoes_do_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id),
  tipo text NOT NULL CHECK (tipo IN ('pagamento', 'entrega')),
  chave uuid NOT NULL UNIQUE,
  status_anterior text NOT NULL,
  recebimento_id uuid REFERENCES public.movimentos_do_pedido(id),
  liquido numeric(10,2) NOT NULL,
  saldo_declarado numeric(10,2),
  declaracao text,
  registrado_por uuid NOT NULL,
  registrado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT confirmacao_declaracao CHECK (
    (saldo_declarado IS NULL AND declaracao IS NULL)
    OR (tipo = 'entrega' AND saldo_declarado > 0 AND length(btrim(coalesce(declaracao, ''))) >= 10))
);
CREATE INDEX confirmacoes_do_pedido_order_id ON public.confirmacoes_do_pedido (order_id);

COMMENT ON TABLE public.confirmacoes_do_pedido IS
  'Confirmações de pagamento e de entrega (item 39c-2b), gravadas com a mudança de status. saldo_declarado e declaracao: entrega efetivamente realizada sem quitação (exceção, não venda a prazo; o saldo segue como pendência). Só acréscimos.';

CREATE FUNCTION public.confirmacoes_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND coalesce(current_setting('essencia.confirmando', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Confirmações só pelas funções de confirmação' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RAISE EXCEPTION 'O registro de confirmações só aceita acréscimos' USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirmacoes_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER confirmacoes_do_pedido_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.confirmacoes_do_pedido
  FOR EACH ROW EXECUTE FUNCTION public.confirmacoes_guard();
CREATE TRIGGER confirmacoes_do_pedido_sem_truncate
  BEFORE TRUNCATE ON public.confirmacoes_do_pedido
  FOR EACH STATEMENT EXECUTE FUNCTION public.confirmacoes_guard();

ALTER TABLE public.confirmacoes_do_pedido ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin lê as confirmações" ON public.confirmacoes_do_pedido
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
REVOKE ALL ON public.confirmacoes_do_pedido FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.confirmacoes_do_pedido TO authenticated;

-- O recebimento de uma confirmação registrada é o mesmo que o informado agora?
-- (Os dois ausentes também contam como o mesmo.)
CREATE FUNCTION public.livro_mesmo_recebimento(p_mov uuid, p_rec jsonb)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  m public.movimentos_do_pedido;
BEGIN
  IF p_mov IS NULL OR p_rec IS NULL THEN
    RETURN p_mov IS NULL AND p_rec IS NULL;
  END IF;
  SELECT * INTO m FROM public.movimentos_do_pedido WHERE id = p_mov;
  RETURN m.valor = (p_rec->>'valor')::numeric AND m.data_no_banco = (p_rec->>'data')::date AND m.meio = p_rec->>'meio'
     AND m.id_transacao IS NOT DISTINCT FROM nullif(btrim(coalesce(p_rec->>'id_transacao', '')), '')
     AND m.observacao IS NOT DISTINCT FROM nullif(btrim(coalesce(p_rec->>'observacao', '')), '');
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.livro_mesmo_recebimento(uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- 5b. Confirmar pagamento e entrega ------------------------------------------------------

-- O recebimento informado (opcional), como objeto: {valor, data, meio, id_transacao, observacao}.
CREATE FUNCTION public.livro_recebimento_informado(p_pedido uuid, p_recebimento jsonb, p_chave uuid, p_confirmo_repetido boolean)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_valor numeric;
  v_data date;
BEGIN
  IF p_recebimento IS NULL THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_recebimento) <> 'object' OR jsonb_typeof(p_recebimento->'valor') <> 'number'
     OR jsonb_typeof(p_recebimento->'data') <> 'string' OR (p_recebimento->>'data') !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Recebimento malformado' USING ERRCODE = '22023', HINT = 'recebimento_malformado';
  END IF;
  v_valor := (p_recebimento->>'valor')::numeric;
  v_data := (p_recebimento->>'data')::date;
  RETURN (public.registrar_recebimento(p_pedido, v_valor, v_data, p_recebimento->>'meio', p_recebimento->>'id_transacao',
                                       p_recebimento->>'observacao', p_chave, p_confirmo_repetido) ->> 'id')::uuid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.livro_recebimento_informado(uuid, jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.confirmar_pagamento(
  p_pedido uuid, p_status_esperado text, p_recebimento jsonb DEFAULT NULL,
  p_chave uuid DEFAULT NULL, p_confirmo_repetido boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_status text;
  v_entrada numeric;
  v_liquido numeric;
  v_rec uuid;
  v_conf public.confirmacoes_do_pedido;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração confirma pagamentos' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  SELECT o.status, o.deposit INTO v_status, v_entrada FROM public.orders o WHERE o.id = p_pedido FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  -- Mesmo envio de novo (resposta perdida): a confirmação desta chave existe, é
  -- deste pedido, desta operação e com o mesmo recebimento. Só isso prova que
  -- foi esta solicitação que confirmou.
  SELECT * INTO v_conf FROM public.confirmacoes_do_pedido c WHERE c.chave = p_chave;
  IF FOUND THEN
    IF v_conf.order_id = p_pedido AND v_conf.tipo = 'pagamento' AND public.livro_mesmo_recebimento(v_conf.recebimento_id, p_recebimento) THEN
      RETURN jsonb_build_object('status', v_status, 'repetido', true, 'liquido', public.liquido_do_pedido(p_pedido));
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outra confirmação' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;
  IF v_status IS DISTINCT FROM p_status_esperado THEN
    RAISE EXCEPTION 'O pedido não está mais no status mostrado na tela' USING ERRCODE = 'EA007', DETAIL = v_status;
  END IF;
  IF v_status <> 'pending_payment' THEN
    RAISE EXCEPTION 'Só um pedido aguardando pagamento tem o pagamento confirmado' USING ERRCODE = '22023', HINT = 'transicao_invalida';
  END IF;

  v_rec := public.livro_recebimento_informado(p_pedido, p_recebimento, p_chave, p_confirmo_repetido);
  v_liquido := public.liquido_do_pedido(p_pedido);
  IF v_liquido < v_entrada THEN
    -- Nada fica gravado (nem o recebimento informado): a entrada não está coberta.
    RAISE EXCEPTION 'O registrado não cobre a entrada (faltam R$ %)', v_entrada - v_liquido
      USING ERRCODE = '22023', HINT = 'entrada_insuficiente', DETAIL = (v_entrada - v_liquido)::text;
  END IF;

  PERFORM set_config('essencia.pagamento_confirmado', p_pedido::text, true);
  UPDATE public.orders SET status = 'payment_confirmed' WHERE id = p_pedido;
  PERFORM set_config('essencia.pagamento_confirmado', '', true);
  PERFORM set_config('essencia.confirmando', 'on', true);
  INSERT INTO public.confirmacoes_do_pedido (order_id, tipo, chave, status_anterior, recebimento_id, liquido, registrado_por)
  VALUES (p_pedido, 'pagamento', p_chave, v_status, v_rec, v_liquido, auth.uid());
  PERFORM set_config('essencia.confirmando', '', true);
  RETURN jsonb_build_object('status', 'payment_confirmed', 'repetido', false, 'liquido', v_liquido, 'recebimento', v_rec);
END;
$$;

CREATE FUNCTION public.confirmar_entrega(
  p_pedido uuid, p_status_esperado text, p_recebimento jsonb DEFAULT NULL,
  p_chave uuid DEFAULT NULL, p_confirmo_saldo boolean DEFAULT false, p_confirmo_repetido boolean DEFAULT false,
  p_declaracao text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_status text;
  v_total numeric;
  v_liquido numeric;
  v_rec uuid;
  v_conf public.confirmacoes_do_pedido;
  v_declaracao text := nullif(btrim(coalesce(p_declaracao, '')), '');
  v_saldo numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração confirma entregas' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  SELECT o.status, o.total INTO v_status, v_total FROM public.orders o WHERE o.id = p_pedido FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_conf FROM public.confirmacoes_do_pedido c WHERE c.chave = p_chave;
  IF FOUND THEN
    IF v_conf.order_id = p_pedido AND v_conf.tipo = 'entrega' AND public.livro_mesmo_recebimento(v_conf.recebimento_id, p_recebimento)
       AND (v_conf.saldo_declarado IS NULL OR v_conf.declaracao = v_declaracao) THEN
      RETURN jsonb_build_object('status', v_status, 'repetido', true, 'liquido', public.liquido_do_pedido(p_pedido),
                                'saldo', coalesce(v_conf.saldo_declarado, 0));
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outra confirmação' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;
  IF v_status IS DISTINCT FROM p_status_esperado THEN
    RAISE EXCEPTION 'O pedido não está mais no status mostrado na tela' USING ERRCODE = 'EA007', DETAIL = v_status;
  END IF;
  IF v_status <> 'shipped' THEN
    RAISE EXCEPTION 'Só um pedido enviado tem a entrega confirmada' USING ERRCODE = '22023', HINT = 'transicao_invalida';
  END IF;

  v_rec := public.livro_recebimento_informado(p_pedido, p_recebimento, p_chave, p_confirmo_repetido);
  v_liquido := public.liquido_do_pedido(p_pedido);
  -- Restante não registrado: exceção para uma entrega efetivamente realizada sem
  -- quitação. Exige a confirmação explícita e a justificativa, gravadas no
  -- registro da confirmação; o saldo segue como pendência a receber. Não é venda
  -- a prazo, e nenhum lançamento é criado por presunção.
  IF v_liquido < v_total THEN
    IF p_confirmo_saldo IS NOT TRUE THEN
      RAISE EXCEPTION 'Falta registrar R$ % do restante (ou declarar que ficou saldo a receber)', v_total - v_liquido
        USING ERRCODE = '22023', HINT = 'restante_pendente', DETAIL = (v_total - v_liquido)::text;
    END IF;
    IF length(coalesce(v_declaracao, '')) < 10 THEN
      RAISE EXCEPTION 'Justifique a entrega sem quitação (pelo menos 10 caracteres)' USING ERRCODE = '22023', HINT = 'declaracao_obrigatoria';
    END IF;
    v_saldo := v_total - v_liquido;
  END IF;

  PERFORM set_config('essencia.entrega_confirmada', p_pedido::text, true);
  UPDATE public.orders SET status = 'delivered' WHERE id = p_pedido;
  PERFORM set_config('essencia.entrega_confirmada', '', true);
  PERFORM set_config('essencia.confirmando', 'on', true);
  INSERT INTO public.confirmacoes_do_pedido (order_id, tipo, chave, status_anterior, recebimento_id, liquido, saldo_declarado, declaracao, registrado_por)
  VALUES (p_pedido, 'entrega', p_chave, v_status, v_rec, v_liquido, v_saldo, CASE WHEN v_saldo IS NOT NULL THEN v_declaracao END, auth.uid());
  PERFORM set_config('essencia.confirmando', '', true);
  RETURN jsonb_build_object('status', 'delivered', 'repetido', false, 'liquido', v_liquido,
                            'saldo', coalesce(v_saldo, 0), 'recebimento', v_rec);
END;
$$;

-- 6. Aplicação de valores entre pedidos ----------------------------------------------------

CREATE FUNCTION public.aplicar_valor(
  p_origem uuid, p_destino uuid, p_valor numeric, p_consentimento jsonb,
  p_chave uuid DEFAULT NULL, p_confirmo_titulares_diferentes boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_o public.orders;
  v_d public.orders;
  v_disponivel numeric;
  v_falta numeric;
  v_existente public.movimentos_do_pedido;
  v_saida public.movimentos_do_pedido;
  v_entrada public.movimentos_do_pedido;
  v_par uuid := gen_random_uuid();
  v_consent jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração aplica valores' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  IF p_origem = p_destino THEN
    RAISE EXCEPTION 'A aplicação precisa de dois pedidos diferentes' USING ERRCODE = '22023', HINT = 'mesmo_pedido';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 OR p_valor <> round(p_valor, 2) OR p_valor > 99999999.99 THEN
    RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023', HINT = 'valor_invalido';
  END IF;
  -- Os dois pedidos, sempre na mesma ordem (sem travamento mútuo).
  PERFORM 1 FROM public.orders o WHERE o.id IN (p_origem, p_destino) ORDER BY o.id FOR UPDATE;
  SELECT * INTO v_o FROM public.orders WHERE id = p_origem;
  SELECT * INTO v_d FROM public.orders WHERE id = p_destino;
  IF v_o.id IS NULL OR v_d.id IS NULL THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existente FROM public.movimentos_do_pedido m WHERE m.chave = p_chave;
  IF FOUND THEN
    IF v_existente.tipo = 'aplicacao_saida' AND v_existente.order_id = p_origem AND v_existente.pedido_relacionado = p_destino
       AND v_existente.valor = p_valor THEN
      SELECT * INTO v_entrada FROM public.movimentos_do_pedido m WHERE m.par_id = v_existente.par_id AND m.id <> v_existente.id;
      RETURN jsonb_build_object('saida', to_jsonb(v_existente), 'entrada', to_jsonb(v_entrada), 'repetido', true);
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;

  -- Consentimento do cliente, registrado, e confirmação da administradora.
  IF jsonb_typeof(p_consentimento) IS DISTINCT FROM 'object'
     OR (p_consentimento->'cliente_concordou') IS DISTINCT FROM 'true'::jsonb
     OR coalesce(p_consentimento->>'meio', '') NOT IN ('whatsapp', 'telefone', 'presencial', 'email', 'outro')
     OR coalesce(p_consentimento->>'data', '') !~ '^\d{4}-\d{2}-\d{2}$'
     OR length(btrim(coalesce(p_consentimento->>'descricao', ''))) < 10 THEN
    RAISE EXCEPTION 'Registre como o cliente concordou (meio, data e descrição) e confirme' USING ERRCODE = '22023', HINT = 'consentimento_obrigatorio';
  END IF;
  IF (p_consentimento->>'data')::date > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'A data do consentimento não pode ser no futuro' USING ERRCODE = '22023', HINT = 'consentimento_obrigatorio';
  END IF;

  IF v_d.status = 'cancelled' THEN
    RAISE EXCEPTION 'O pedido de destino está cancelado' USING ERRCODE = '22023', HINT = 'destino_cancelado';
  END IF;
  -- Disponível na origem: num cancelado, todo o líquido; num ativo, só o excedente.
  v_disponivel := public.liquido_do_pedido(p_origem) - CASE WHEN v_o.status = 'cancelled' THEN 0 ELSE v_o.total END;
  IF p_valor > v_disponivel THEN
    RAISE EXCEPTION 'Valor maior que o disponível na origem (R$ %)', greatest(v_disponivel, 0)
      USING ERRCODE = '22023', HINT = 'valor_acima_do_disponivel', DETAIL = greatest(v_disponivel, 0)::text;
  END IF;
  v_falta := v_d.total - public.liquido_do_pedido(p_destino);
  IF p_valor > v_falta THEN
    RAISE EXCEPTION 'Valor maior que o que falta no pedido de destino (R$ %)', greatest(v_falta, 0)
      USING ERRCODE = '22023', HINT = 'valor_acima_do_devido_destino', DETAIL = greatest(v_falta, 0)::text;
  END IF;
  -- Telefone igual não prova que é a mesma pessoa; diferença em qualquer dado do
  -- titular exige a confirmação de que o dono do valor autorizou.
  IF (lower(btrim(v_o.customer_name)) IS DISTINCT FROM lower(btrim(v_d.customer_name))
      OR public.telefone_normalizado(v_o.customer_phone) IS DISTINCT FROM public.telefone_normalizado(v_d.customer_phone)
      OR (v_o.customer_id IS NOT NULL AND v_d.customer_id IS NOT NULL AND v_o.customer_id <> v_d.customer_id))
     AND p_confirmo_titulares_diferentes IS NOT TRUE THEN
    RAISE EXCEPTION 'Os pedidos têm titulares diferentes: confirme que o dono do valor autorizou' USING ERRCODE = '22023',
      HINT = 'titulares_diferentes', DETAIL = v_d.customer_name;
  END IF;

  v_consent := jsonb_build_object('meio', p_consentimento->>'meio', 'data', p_consentimento->>'data',
                                  'descricao', btrim(p_consentimento->>'descricao'), 'cliente_concordou', true,
                                  'titulares_diferentes_confirmado', p_confirmo_titulares_diferentes IS TRUE,
                                  'confirmado_por', auth.uid());
  PERFORM set_config('essencia.lancando', 'on', true);
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, valor, par_id, pedido_relacionado, consentimento, chave, registrado_por)
  VALUES (p_origem, 'aplicacao_saida', p_valor, v_par, p_destino, v_consent, p_chave, auth.uid())
  RETURNING * INTO v_saida;
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, valor, par_id, pedido_relacionado, consentimento, chave, registrado_por)
  VALUES (p_destino, 'aplicacao_entrada', p_valor, v_par, p_origem, v_consent, md5(p_chave::text || ':entrada')::uuid, auth.uid())
  RETURNING * INTO v_entrada;
  PERFORM set_config('essencia.lancando', '', true);
  RETURN jsonb_build_object('saida', to_jsonb(v_saida), 'entrada', to_jsonb(v_entrada), 'repetido', false);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
END;
$$;

-- 6b. Devolução do PIX original pela aplicação ------------------------------------------

CREATE OR REPLACE FUNCTION public.registrar_saida(
  p_pedido uuid, p_motivo text, p_valor numeric, p_data date, p_meio text,
  p_id_transacao text DEFAULT NULL, p_devolve uuid DEFAULT NULL, p_observacao text DEFAULT NULL,
  p_chave uuid DEFAULT NULL, p_confirmo_repetido boolean DEFAULT false, p_confirmo_inconsistencia boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_obs text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_id text;
  v_mov public.movimentos_do_pedido;
  v_original public.movimentos_do_pedido;
  v_liquido numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração registra pagamentos' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  PERFORM 1 FROM public.orders o WHERE o.id = p_pedido FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF p_motivo IS NULL OR p_motivo NOT IN ('reembolso', 'estorno_banco') THEN
    RAISE EXCEPTION 'Motivo da saída inválido' USING ERRCODE = '22023', HINT = 'motivo_invalido';
  END IF;
  IF p_meio IS NULL OR p_meio NOT IN ('pix', 'devolucao_pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro') THEN
    RAISE EXCEPTION 'Meio inválido' USING ERRCODE = '22023', HINT = 'meio_invalido';
  END IF;
  v_id := public.livro_conferir_lancamento(p_pedido, p_valor, p_data, p_meio, p_id_transacao, v_obs);

  SELECT * INTO v_mov FROM public.movimentos_do_pedido m WHERE m.chave = p_chave;
  IF FOUND THEN
    IF v_mov.tipo = 'saida' AND v_mov.order_id = p_pedido AND v_mov.motivo = p_motivo AND v_mov.valor = p_valor
       AND v_mov.data_no_banco = p_data AND v_mov.meio = p_meio AND v_mov.id_transacao IS NOT DISTINCT FROM v_id
       AND v_mov.devolve_id IS NOT DISTINCT FROM p_devolve AND v_mov.observacao IS NOT DISTINCT FROM v_obs THEN
      RETURN to_jsonb(v_mov) || '{"repetido": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;

  -- Devolução do PIX original: aponta o recebimento devolvido. O banco não devolve
  -- mais do que o PIX original valia: passar disso é erro de digitação.
  IF p_meio = 'devolucao_pix' THEN
    -- Devoluções do MESMO PIX original, em qualquer pedido, uma de cada vez: a
    -- soma conferida abaixo não muda até esta transação terminar. A anulação do
    -- PIX ou de uma devolução dele usa a mesma trava (item 39c-2b).
    IF p_devolve IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('essencia:pix-original:' || p_devolve::text, 0));
    END IF;
    -- O PIX original pode ser deste pedido ou do pedido de onde o valor foi
    -- aplicado (um passo de aplicação não anulada): o dinheiro está aqui, a
    -- transação original está lá (item 39c-2b).
    SELECT * INTO v_original FROM public.movimentos_do_pedido m
     WHERE m.id = p_devolve AND m.tipo = 'recebimento' AND m.meio = 'pix' AND public.movimento_efetivo(m.id)
       AND (m.order_id = p_pedido OR EXISTS (
             SELECT 1 FROM public.movimentos_do_pedido ap
              WHERE ap.order_id = p_pedido AND ap.tipo = 'aplicacao_entrada' AND ap.pedido_relacionado = m.order_id
                AND public.movimento_efetivo(ap.id)));
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Informe o recebimento por PIX deste pedido (ou do pedido de onde o valor foi aplicado) que está sendo devolvido'
        USING ERRCODE = '22023', HINT = 'devolucao_sem_original';
    END IF;
    IF p_valor + coalesce((SELECT sum(m.valor) FROM public.movimentos_do_pedido m
                            WHERE m.devolve_id = p_devolve AND public.movimento_efetivo(m.id)), 0) > v_original.valor THEN
      RAISE EXCEPTION 'A devolução passa do valor do PIX original' USING ERRCODE = '22023', HINT = 'devolucao_acima_do_original';
    END IF;
  ELSIF p_devolve IS NOT NULL THEN
    RAISE EXCEPTION 'Só a devolução do PIX aponta um recebimento' USING ERRCODE = '22023', HINT = 'devolve_so_com_devolucao_pix';
  END IF;

  PERFORM public.livro_conferir_transacao(v_id);

  -- Só TRUE confirma: NULL (null pela API) não pode pular a confirmação.
  IF p_confirmo_repetido IS NOT TRUE AND EXISTS (
    SELECT 1 FROM public.movimentos_do_pedido m
     WHERE m.order_id = p_pedido AND m.tipo = 'saida' AND m.valor = p_valor AND m.data_no_banco = p_data AND m.meio = p_meio
       AND (m.id_transacao IS NULL OR v_id IS NULL) AND public.movimento_efetivo(m.id)) THEN
    RAISE EXCEPTION 'Já existe uma saída igual (valor, data e meio) neste pedido' USING ERRCODE = '22023', HINT = 'lancamento_igual';
  END IF;

  -- Um fato não é recusado por deixar o pedido inconsistente: registra-se com
  -- confirmação, e o pedido aparece como inconsistente até ser resolvido.
  v_liquido := public.liquido_do_pedido(p_pedido);
  IF v_liquido - p_valor < 0 AND p_confirmo_inconsistencia IS NOT TRUE THEN
    RAISE EXCEPTION 'A saída passa do líquido recebido no pedido (R$ %)', v_liquido
      USING ERRCODE = '22023', HINT = 'saida_maior_que_liquido', DETAIL = v_liquido::text;
  END IF;

  PERFORM set_config('essencia.lancando', 'on', true);
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, motivo, valor, data_no_banco, meio, id_transacao, devolve_id, observacao, chave, registrado_por)
  VALUES (p_pedido, 'saida', p_motivo, p_valor, p_data, p_meio, v_id, p_devolve, v_obs, p_chave, auth.uid())
  RETURNING * INTO v_mov;
  PERFORM set_config('essencia.lancando', '', true);
  RETURN to_jsonb(v_mov) || '{"repetido": false}'::jsonb;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
END;
$$;

-- Recebimentos por PIX que ainda podem ser devolvidos neste pedido: os dele e os
-- do pedido de onde um valor foi aplicado nele, com quanto resta de cada um
-- (somando as devoluções em qualquer pedido).
CREATE FUNCTION public.pix_devolviveis(p_pedido uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(x ORDER BY x->>'data', x->>'id') FROM (
      SELECT jsonb_build_object('id', r.id, 'pedido', o.code, 'proprio', r.order_id = p_pedido, 'data', r.data_no_banco,
               'valor', r.valor, 'id_transacao', r.id_transacao,
               'resta', r.valor - coalesce((SELECT sum(s.valor) FROM public.movimentos_do_pedido s
                                            WHERE s.devolve_id = r.id AND public.movimento_efetivo(s.id)), 0)) AS x
        FROM public.movimentos_do_pedido r JOIN public.orders o ON o.id = r.order_id
       WHERE r.tipo = 'recebimento' AND r.meio = 'pix' AND public.movimento_efetivo(r.id)
         AND (r.order_id = p_pedido OR EXISTS (
               SELECT 1 FROM public.movimentos_do_pedido ap
                WHERE ap.order_id = p_pedido AND ap.tipo = 'aplicacao_entrada' AND ap.pedido_relacionado = r.order_id
                  AND public.movimento_efetivo(ap.id)))
    ) y WHERE (x->>'resta')::numeric > 0), '[]'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pix_devolviveis(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pix_devolviveis(uuid) TO authenticated;

-- 7. Anulação: a de uma aplicação desfaz os dois lados --------------------------------

CREATE OR REPLACE FUNCTION public.anular_movimento(
  p_movimento uuid, p_motivo text, p_chave uuid DEFAULT NULL, p_confirmo_inconsistencia boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_alvo public.movimentos_do_pedido;
  v_par public.movimentos_do_pedido;
  v_mov public.movimentos_do_pedido;
  v_mov_par public.movimentos_do_pedido;
  v_liquido numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração corrige lançamentos' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  SELECT * INTO v_alvo FROM public.movimentos_do_pedido m WHERE m.id = p_movimento;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_alvo.par_id IS NOT NULL THEN
    SELECT * INTO v_par FROM public.movimentos_do_pedido m WHERE m.par_id = v_alvo.par_id AND m.id <> v_alvo.id;
  END IF;
  -- Trava os pedidos envolvidos, sempre na mesma ordem.
  PERFORM 1 FROM public.orders o WHERE o.id IN (v_alvo.order_id, coalesce(v_par.order_id, v_alvo.order_id)) ORDER BY o.id FOR UPDATE;

  SELECT * INTO v_mov FROM public.movimentos_do_pedido m WHERE m.chave = p_chave;
  IF FOUND THEN
    IF v_mov.tipo = 'anulacao' AND v_mov.anula_id = p_movimento AND v_mov.observacao = v_motivo THEN
      RETURN to_jsonb(v_mov) || '{"repetido": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;

  IF v_alvo.tipo = 'anulacao' THEN
    RAISE EXCEPTION 'Uma anulação não se anula: registre o lançamento de novo' USING ERRCODE = '22023', HINT = 'anulacao_nao_anulavel';
  END IF;
  IF length(v_motivo) < 5 THEN
    RAISE EXCEPTION 'Informe o motivo da anulação' USING ERRCODE = '22023', HINT = 'motivo_obrigatorio';
  END IF;
  -- O PIX original e as devoluções dele, um de cada vez (a mesma trava de
  -- registrar_saida, e antes da do identificador, na mesma ordem dela).
  IF v_alvo.tipo = 'recebimento' AND v_alvo.meio = 'pix' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:pix-original:' || v_alvo.id::text, 0));
  ELSIF v_alvo.devolve_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:pix-original:' || v_alvo.devolve_id::text, 0));
  END IF;
  IF v_alvo.id_transacao IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:transacao:' || v_alvo.id_transacao, 0));
  END IF;
  IF NOT public.movimento_efetivo(p_movimento) THEN
    RAISE EXCEPTION 'Este lançamento já foi anulado' USING ERRCODE = '22023', HINT = 'ja_anulado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.movimentos_do_pedido m WHERE m.devolve_id = p_movimento AND public.movimento_efetivo(m.id)) THEN
    RAISE EXCEPTION 'Há devolução registrada apontando este recebimento: anule a devolução antes' USING ERRCODE = '22023', HINT = 'anular_devolucoes_antes';
  END IF;
  -- Aplicação usada para devolver o PIX do outro pedido: anular a devolução antes
  -- (senão a devolução perderia o caminho até a transação original).
  IF v_par.id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.movimentos_do_pedido s JOIN public.movimentos_do_pedido r ON r.id = s.devolve_id
        WHERE s.tipo = 'saida' AND public.movimento_efetivo(s.id)
          AND ((s.order_id = v_alvo.order_id AND r.order_id = v_par.order_id) OR (s.order_id = v_par.order_id AND r.order_id = v_alvo.order_id))) THEN
    RAISE EXCEPTION 'Há devolução do PIX do outro pedido feita por esta aplicação: anule a devolução antes' USING ERRCODE = '22023', HINT = 'anular_devolucoes_antes';
  END IF;

  -- O líquido de cada pedido envolvido, depois da anulação.
  v_liquido := public.liquido_do_pedido(v_alvo.order_id)
    + CASE WHEN v_alvo.tipo IN ('recebimento', 'aplicacao_entrada') THEN -v_alvo.valor ELSE v_alvo.valor END;
  IF v_par.id IS NOT NULL AND v_liquido >= 0 THEN
    v_liquido := public.liquido_do_pedido(v_par.order_id)
      + CASE WHEN v_par.tipo IN ('recebimento', 'aplicacao_entrada') THEN -v_par.valor ELSE v_par.valor END;
  END IF;
  IF v_liquido < 0 AND p_confirmo_inconsistencia IS NOT TRUE THEN
    RAISE EXCEPTION 'Depois da anulação, as saídas passam das entradas de um pedido' USING ERRCODE = '22023',
      HINT = 'anulacao_inconsistente', DETAIL = v_liquido::text;
  END IF;

  PERFORM set_config('essencia.lancando', 'on', true);
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, anula_id, observacao, chave, registrado_por)
  VALUES (v_alvo.order_id, 'anulacao', p_movimento, v_motivo, p_chave, auth.uid())
  RETURNING * INTO v_mov;
  IF v_par.id IS NOT NULL THEN
    INSERT INTO public.movimentos_do_pedido (order_id, tipo, anula_id, observacao, chave, registrado_por)
    VALUES (v_par.order_id, 'anulacao', v_par.id, v_motivo, md5(p_chave::text || ':par')::uuid, auth.uid())
    RETURNING * INTO v_mov_par;
  END IF;
  PERFORM set_config('essencia.lancando', '', true);
  RETURN to_jsonb(v_mov) || jsonb_build_object('repetido', false, 'par', v_mov_par.id);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Esta chave de envio já foi usada, ou o lançamento já foi anulado' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirmar_pagamento(uuid, text, jsonb, uuid, boolean),
                           public.confirmar_entrega(uuid, text, jsonb, uuid, boolean, boolean, text),
                           public.aplicar_valor(uuid, uuid, numeric, jsonb, uuid, boolean),
                           public.anular_movimento(uuid, text, uuid, boolean)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.confirmar_pagamento(uuid, text, jsonb, uuid, boolean),
                          public.confirmar_entrega(uuid, text, jsonb, uuid, boolean, boolean, text),
                          public.aplicar_valor(uuid, uuid, numeric, jsonb, uuid, boolean),
                          public.anular_movimento(uuid, text, uuid, boolean)
  TO authenticated;

-- 8. Relatórios agregados no banco (um valor por chamada: sem truncar) ---------------------

-- Fluxo de caixa (só dinheiro externo, pela data no banco), aplicações internas
-- (à parte), a posição atual de cada situação e o valor dos pedidos (que NÃO é
-- dinheiro recebido). Lucro não é calculado: o sistema não conhece os custos.
CREATE FUNCTION public.resumo_financeiro(p_de date, p_ate date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_resumo jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração' USING ERRCODE = '42501';
  END IF;
  WITH efetivos AS (
    SELECT m.* FROM public.movimentos_do_pedido m
     WHERE m.tipo <> 'anulacao' AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)
  ), caixa AS (
    SELECT * FROM efetivos WHERE tipo IN ('recebimento', 'saida') AND data_no_banco BETWEEN p_de AND p_ate
  ), sit AS (
    SELECT * FROM public.situacao_financeira
  )
  SELECT jsonb_build_object(
    'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
    'caixa', jsonb_build_object(
      'recebido', coalesce((SELECT sum(valor) FROM caixa WHERE tipo = 'recebimento'), 0),
      'reembolsos', coalesce((SELECT sum(valor) FROM caixa WHERE tipo = 'saida' AND motivo = 'reembolso'), 0),
      'estornos', coalesce((SELECT sum(valor) FROM caixa WHERE tipo = 'saida' AND motivo = 'estorno_banco'), 0),
      'lancamentos', (SELECT count(*) FROM caixa),
      'por_meio', coalesce((SELECT jsonb_object_agg(meio, jsonb_build_object('entradas', e, 'saidas', s)) FROM (
         SELECT meio, coalesce(sum(valor) FILTER (WHERE tipo = 'recebimento'), 0) AS e, coalesce(sum(valor) FILTER (WHERE tipo = 'saida'), 0) AS s
           FROM caixa GROUP BY meio) x), '{}'::jsonb)),
    'interno', jsonb_build_object(
      'aplicado', coalesce((SELECT sum(valor) FROM efetivos WHERE tipo = 'aplicacao_saida'
                              AND (registrado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate), 0),
      'aplicacoes', (SELECT count(*) FROM efetivos WHERE tipo = 'aplicacao_saida'
                       AND (registrado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate)),
    'posicao', (SELECT coalesce(jsonb_object_agg(situacao, jsonb_build_object('pedidos', n, 'valor', vp)), '{}'::jsonb) FROM (
       SELECT situacao, count(*) AS n, coalesce(sum(valor_pendente), 0) AS vp FROM sit GROUP BY situacao) y),
    'pedidos', jsonb_build_object(
      'em_andamento', (SELECT jsonb_build_object('pedidos', count(*), 'valor', coalesce(sum(total), 0)) FROM sit
                        WHERE status NOT IN ('cancelled', 'delivered')),
      'entregues', (SELECT jsonb_build_object('pedidos', count(*), 'valor', coalesce(sum(total), 0)) FROM sit WHERE status = 'delivered'))
  ) INTO v_resumo;
  RETURN v_resumo;
END;
$$;

-- Conciliação: recebimentos e saídas (externos) do período, com os anulados marcados.
CREATE FUNCTION public.conciliacao(p_de date, p_ate date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(m) || jsonb_build_object('codigo', o.code, 'anulado', NOT public.movimento_efetivo(m.id))
                     ORDER BY m.data_no_banco, m.registrado_em)
      FROM public.movimentos_do_pedido m JOIN public.orders o ON o.id = m.order_id
     WHERE m.tipo IN ('recebimento', 'saida') AND m.data_no_banco BETWEEN p_de AND p_ate), '[]'::jsonb);
END;
$$;

-- Pedidos nas situações pedidas (a lista de pendências fica no app).
CREATE FUNCTION public.pendencias_financeiras(p_situacoes text[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at) FROM public.situacao_financeira s WHERE s.situacao = ANY (p_situacoes)), '[]'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resumo_financeiro(date, date), public.conciliacao(date, date), public.pendencias_financeiras(text[])
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.resumo_financeiro(date, date), public.conciliacao(date, date), public.pendencias_financeiras(text[])
  TO authenticated;
