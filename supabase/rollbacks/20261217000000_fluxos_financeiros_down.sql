-- Reversão de 20261217000000_fluxos_financeiros.sql (item 39c-2b).
--
-- Volta ao estado da 39c-2a: o livro continua (com recebimentos, saídas e
-- anulações), mas sem aplicação entre pedidos, sem as funções de confirmação e
-- sem os relatórios agregados; o gatilho de status volta ao da 39c-1
-- (pagamento e entrega confirmáveis por UPDATE, como no painel anterior).
--
-- RECUSA se houver qualquer aplicação entre pedidos (o livro da 2a não as
-- representa; apagá-las perderia o registro de para onde o dinheiro foi) ou
-- qualquer confirmação registrada (inclusive declarações de entrega com saldo).
-- Sem confirmação que libere. Nesses casos, a recuperação é a correção progressiva.
--
-- Tudo numa transação; as tabelas são travadas ANTES da conferência. Com elas
-- ocupadas por mais de 5 s, a reversão desiste sem mudar nada.

BEGIN;

SET LOCAL lock_timeout = '5s';
LOCK TABLE public.movimentos_do_pedido, public.confirmacoes_do_pedido IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.movimentos_do_pedido WHERE tipo IN ('aplicacao_saida', 'aplicacao_entrada')) THEN
    RAISE EXCEPTION 'Há aplicações entre pedidos no livro (item 39c-2b). Reverter apagaria o registro de para onde o dinheiro foi: faça uma correção progressiva.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.confirmacoes_do_pedido) THEN
    RAISE EXCEPTION 'Há confirmações registradas (item 39c-2b), inclusive declarações de entrega com saldo. Reverter as apagaria: faça uma correção progressiva.';
  END IF;
END
$$;

DROP FUNCTION public.pix_devolviveis(uuid);
DROP FUNCTION public.pendencias_financeiras(text[]);
DROP FUNCTION public.conciliacao(date, date);
DROP FUNCTION public.resumo_financeiro(date, date);
DROP FUNCTION public.aplicar_valor(uuid, uuid, numeric, jsonb, uuid, boolean);
DROP FUNCTION public.confirmar_entrega(uuid, text, jsonb, uuid, boolean, boolean, text);
DROP FUNCTION public.confirmar_pagamento(uuid, text, jsonb, uuid, boolean);
DROP FUNCTION public.livro_recebimento_informado(uuid, jsonb, uuid, boolean);
DROP TABLE public.confirmacoes_do_pedido;
DROP FUNCTION public.livro_mesmo_recebimento(uuid, jsonb);
DROP FUNCTION public.confirmacoes_guard();

-- Gatilho de status da 39c-1 (migration 20261215000000), literal.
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

-- Anulação, líquido e situação da 39c-2a (migration 20261216000000), literais.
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
  v_mov public.movimentos_do_pedido;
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
  PERFORM 1 FROM public.orders o WHERE o.id = v_alvo.order_id FOR UPDATE;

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
  -- O identificador da transação deste lançamento pode ser registrado de novo
  -- depois da anulação: a mesma trava serializa as duas coisas.
  IF v_alvo.id_transacao IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:transacao:' || v_alvo.id_transacao, 0));
  END IF;
  IF NOT public.movimento_efetivo(p_movimento) THEN
    RAISE EXCEPTION 'Este lançamento já foi anulado' USING ERRCODE = '22023', HINT = 'ja_anulado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.movimentos_do_pedido m WHERE m.devolve_id = p_movimento AND public.movimento_efetivo(m.id)) THEN
    RAISE EXCEPTION 'Há devolução registrada apontando este recebimento: anule a devolução antes' USING ERRCODE = '22023', HINT = 'anular_devolucoes_antes';
  END IF;

  v_liquido := public.liquido_do_pedido(v_alvo.order_id) + CASE v_alvo.tipo WHEN 'recebimento' THEN -v_alvo.valor ELSE v_alvo.valor END;
  IF v_liquido < 0 AND p_confirmo_inconsistencia IS NOT TRUE THEN
    RAISE EXCEPTION 'Depois da anulação, as saídas passam dos recebimentos do pedido' USING ERRCODE = '22023',
      HINT = 'anulacao_inconsistente', DETAIL = v_liquido::text;
  END IF;

  PERFORM set_config('essencia.lancando', 'on', true);
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, anula_id, observacao, chave, registrado_por)
  VALUES (v_alvo.order_id, 'anulacao', p_movimento, v_motivo, p_chave, auth.uid())
  RETURNING * INTO v_mov;
  PERFORM set_config('essencia.lancando', '', true);
  RETURN to_jsonb(v_mov) || '{"repetido": false}'::jsonb;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Esta chave de envio já foi usada, ou o lançamento já foi anulado' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.anular_movimento(uuid, text, uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.anular_movimento(uuid, text, uuid, boolean) TO authenticated;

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
    SELECT * INTO v_original FROM public.movimentos_do_pedido m
     WHERE m.id = p_devolve AND m.order_id = p_pedido AND m.tipo = 'recebimento' AND m.meio = 'pix' AND public.movimento_efetivo(m.id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Informe o recebimento por PIX deste pedido que está sendo devolvido' USING ERRCODE = '22023', HINT = 'devolucao_sem_original';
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

CREATE OR REPLACE FUNCTION public.liquido_do_pedido(p_pedido uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(sum(CASE m.tipo WHEN 'recebimento' THEN m.valor ELSE -m.valor END), 0.00)
    FROM public.movimentos_do_pedido m
   WHERE m.order_id = p_pedido AND m.tipo IN ('recebimento', 'saida')
     AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)
$$;

DROP VIEW public.situacao_financeira;
CREATE VIEW public.situacao_financeira WITH (security_invoker = true) AS
WITH efetivos AS (
  SELECT m.order_id,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'recebimento'), 0.00) AS recebido,
         coalesce(sum(m.valor) FILTER (WHERE m.tipo = 'saida'), 0.00) AS saidas,
         count(*) AS lancamentos
    FROM public.movimentos_do_pedido m
   WHERE m.tipo IN ('recebimento', 'saida')
     AND NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = m.id)
   GROUP BY m.order_id
), anulacoes AS (
  SELECT m.order_id, count(*) AS n FROM public.movimentos_do_pedido m WHERE m.tipo = 'anulacao' GROUP BY m.order_id
), base AS (
  SELECT o.id AS order_id, o.code, o.status, o.created_at, o.customer_name, o.total, o.deposit,
         coalesce(e.recebido, 0.00) AS recebido, coalesce(e.saidas, 0.00) AS saidas,
         coalesce(e.recebido, 0.00) - coalesce(e.saidas, 0.00) AS liquido,
         coalesce(e.lancamentos, 0) AS lancamentos, coalesce(an.n, 0) AS anulacoes,
         o.created_at < (SELECT l.inicio FROM public.livro_financeiro l) AS anterior_ao_livro
    FROM public.orders o
    LEFT JOIN efetivos e ON e.order_id = o.id
    LEFT JOIN anulacoes an ON an.order_id = o.id
)
SELECT b.*, s.situacao,
       CASE s.situacao
         WHEN 'inconsistente' THEN -b.liquido
         WHEN 'a_devolver' THEN b.liquido
         WHEN 'excedente' THEN b.liquido - b.total
         WHEN 'aguardando_entrada' THEN b.deposit
         WHEN 'entrada_parcial' THEN b.deposit - b.liquido
         WHEN 'restante_a_receber' THEN b.total - b.liquido
         WHEN 'restante_nao_registrado' THEN b.total - b.liquido
       END AS valor_pendente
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
 -- Só a administração: para outros papéis, os lançamentos ficam ocultos e a
 -- situação não teria sentido.
 WHERE (SELECT public.is_admin());

COMMENT ON VIEW public.situacao_financeira IS
  'Situação financeira de cada pedido (item 39c-2a), calculada dos lançamentos não anulados. valor_pendente: o que falta da entrada, o restante, o excedente, o valor a devolver ou a recuperar, conforme a situação.';

REVOKE ALL ON public.situacao_financeira FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.situacao_financeira TO authenticated;

ALTER TABLE public.movimentos_do_pedido DROP CONSTRAINT movimento_formato;
ALTER TABLE public.movimentos_do_pedido ADD CONSTRAINT movimento_formato CHECK (
    (tipo = 'recebimento' AND motivo IS NULL AND valor > 0 AND data_no_banco IS NOT NULL
       AND meio IN ('pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
       AND devolve_id IS NULL AND anula_id IS NULL)
    OR (tipo = 'saida' AND motivo IN ('reembolso', 'estorno_banco') AND valor > 0 AND data_no_banco IS NOT NULL
       AND meio IN ('pix', 'devolucao_pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
       AND (meio = 'devolucao_pix') = (devolve_id IS NOT NULL) AND anula_id IS NULL)
    OR (tipo = 'anulacao' AND anula_id IS NOT NULL AND motivo IS NULL AND valor IS NULL AND data_no_banco IS NULL
       AND meio IS NULL AND id_transacao IS NULL AND devolve_id IS NULL
       AND length(btrim(coalesce(observacao, ''))) >= 5)
  );

DROP INDEX public.movimentos_do_pedido_par_id;
ALTER TABLE public.movimentos_do_pedido
  DROP COLUMN consentimento,
  DROP COLUMN pedido_relacionado,
  DROP COLUMN par_id;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261217000000';

COMMIT;
