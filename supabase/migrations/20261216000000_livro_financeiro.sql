-- Item 39c-2a: livro financeiro do pedido (recebimentos, saídas e anulações).
-- Proposta: docs/PROPOSTA-ITEM-39C2.md; decisões da Ana de 2026-12-14.
--
-- Antes: nenhum registro de dinheiro. "Confirmar pagamento" era só a mudança de
-- status; não havia valor recebido, data, identificação da transação nem
-- reembolso.
--
-- Agora, separado do status (nenhum status novo; a matriz do item 37 não muda):
--   - movimentos_do_pedido: só acréscimos. Recebimento e saída registram o que
--     aconteceu no banco (ou em dinheiro, cartão etc.); a anulação corrige um
--     lançamento errado, com motivo, e o original continua visível;
--   - fatos são registrados mesmo quando deixam o pedido inconsistente (por
--     exemplo, um reembolso maior que o recebido), com confirmação explícita;
--     só se recusa o que é impossível ou malformado;
--   - duplicidade: a chave do envio devolve o lançamento já gravado; o
--     identificador da transação no banco vale uma vez só entre os lançamentos
--     não anulados (pode voltar a ser usado depois de anulado); um lançamento
--     igual (valor, data e meio) sem identificador pede confirmação;
--   - situacao_financeira: valores calculados, nunca gravados. Pedido criado
--     antes do livro fica "anterior ao registro", sem presumir nada;
--   - pedido cancelado com dinheiro recebido fica "a devolver" pelo valor
--     integral: nenhuma retenção nem desconto (dependem de orientação jurídica).
--
-- Reversão: supabase/rollbacks/20261216000000_livro_financeiro_down.sql. Recusa
-- sempre que houver lançamento (registro financeiro não se apaga).

-- 1. Início do livro ------------------------------------------------------------
-- Pedidos criados antes deste instante são "anteriores ao registro financeiro":
-- podem ter recebido dinheiro que o livro não conhece.

CREATE TABLE public.livro_financeiro (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  inicio timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.livro_financeiro DEFAULT VALUES;

COMMENT ON TABLE public.livro_financeiro IS
  'Início do livro financeiro (item 39c-2a): pedidos criados antes de "inicio" são anteriores ao registro. Uma linha só; não muda.';

-- 2. Livro de movimentos --------------------------------------------------------

CREATE TABLE public.movimentos_do_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Sem cascata: pedido com lançamento não pode ser apagado.
  order_id uuid NOT NULL REFERENCES public.orders(id),
  tipo text NOT NULL,
  motivo text,
  valor numeric(10,2),
  data_no_banco date,
  meio text,
  id_transacao text,
  devolve_id uuid REFERENCES public.movimentos_do_pedido(id),
  anula_id uuid UNIQUE REFERENCES public.movimentos_do_pedido(id),
  observacao text,
  chave uuid NOT NULL UNIQUE,
  registrado_por uuid NOT NULL,
  registrado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT movimento_formato CHECK (
    (tipo = 'recebimento' AND motivo IS NULL AND valor > 0 AND data_no_banco IS NOT NULL
       AND meio IN ('pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
       AND devolve_id IS NULL AND anula_id IS NULL)
    OR (tipo = 'saida' AND motivo IN ('reembolso', 'estorno_banco') AND valor > 0 AND data_no_banco IS NOT NULL
       AND meio IN ('pix', 'devolucao_pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro')
       AND (meio = 'devolucao_pix') = (devolve_id IS NOT NULL) AND anula_id IS NULL)
    OR (tipo = 'anulacao' AND anula_id IS NOT NULL AND motivo IS NULL AND valor IS NULL AND data_no_banco IS NULL
       AND meio IS NULL AND id_transacao IS NULL AND devolve_id IS NULL
       AND length(btrim(coalesce(observacao, ''))) >= 5)
  ),
  CONSTRAINT movimento_meio_outro_descrito CHECK (meio IS DISTINCT FROM 'outro' OR length(btrim(coalesce(observacao, ''))) >= 3),
  CONSTRAINT movimento_id_transacao CHECK (id_transacao IS NULL OR (id_transacao = btrim(id_transacao) AND length(id_transacao) BETWEEN 4 AND 64))
);

CREATE INDEX movimentos_do_pedido_order_id ON public.movimentos_do_pedido (order_id);
CREATE INDEX movimentos_do_pedido_id_transacao ON public.movimentos_do_pedido (id_transacao) WHERE id_transacao IS NOT NULL;
CREATE INDEX movimentos_do_pedido_data ON public.movimentos_do_pedido (data_no_banco) WHERE data_no_banco IS NOT NULL;
CREATE INDEX movimentos_do_pedido_devolve_id ON public.movimentos_do_pedido (devolve_id) WHERE devolve_id IS NOT NULL;

COMMENT ON TABLE public.movimentos_do_pedido IS
  'Livro financeiro do pedido (item 39c-2a): recebimentos, saídas (reembolso, estorno pelo banco) e anulações. Só acréscimos, pelas funções registrar_recebimento, registrar_saida e anular_movimento.';
COMMENT ON COLUMN public.movimentos_do_pedido.id_transacao IS
  'Identificador da transação no banco (no PIX, o identificador fim a fim do comprovante). NÃO é o txid do pedido. Único entre os lançamentos não anulados.';

-- 3. Só acréscimos --------------------------------------------------------------
-- INSERT só pelas funções (sinalização da transação); UPDATE, DELETE e TRUNCATE
-- recusados para todos, inclusive o servidor. A restauração de um backup roda
-- com session_replication_role = replica (data.sql), sem disparar a guarda.

CREATE FUNCTION public.livro_financeiro_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'movimentos_do_pedido'
     AND coalesce(current_setting('essencia.lancando', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Lançamentos só pelas funções do livro financeiro'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RAISE EXCEPTION 'O livro financeiro só aceita acréscimos: corrija um lançamento com uma anulação'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.livro_financeiro_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER movimentos_do_pedido_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.movimentos_do_pedido
  FOR EACH ROW EXECUTE FUNCTION public.livro_financeiro_guard();
CREATE TRIGGER movimentos_do_pedido_sem_truncate
  BEFORE TRUNCATE ON public.movimentos_do_pedido
  FOR EACH STATEMENT EXECUTE FUNCTION public.livro_financeiro_guard();
CREATE TRIGGER livro_financeiro_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.livro_financeiro
  FOR EACH ROW EXECUTE FUNCTION public.livro_financeiro_guard();
CREATE TRIGGER livro_financeiro_sem_truncate
  BEFORE TRUNCATE ON public.livro_financeiro
  FOR EACH STATEMENT EXECUTE FUNCTION public.livro_financeiro_guard();

-- 4. Acesso: só a administração lê; ninguém escreve direto ------------------------

ALTER TABLE public.movimentos_do_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.livro_financeiro ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin lê o livro financeiro" ON public.movimentos_do_pedido
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "Admin lê o início do livro" ON public.livro_financeiro
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
REVOKE ALL ON public.movimentos_do_pedido, public.livro_financeiro FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.movimentos_do_pedido, public.livro_financeiro TO authenticated;

-- 5. Auxiliares internos ----------------------------------------------------------

-- Lançamento não anulado.
CREATE FUNCTION public.movimento_efetivo(p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.movimentos_do_pedido a WHERE a.anula_id = p_id)
$$;

-- Líquido do pedido: recebimentos menos saídas, só dos lançamentos não anulados.
CREATE FUNCTION public.liquido_do_pedido(p_pedido uuid)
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

REVOKE EXECUTE ON FUNCTION public.movimento_efetivo(uuid), public.liquido_do_pedido(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Conferências comuns de recebimento e saída. Devolve o identificador da
-- transação normalizado (NULL se vazio). Recusas por SQLSTATE 22023 e HINT.
CREATE FUNCTION public.livro_conferir_lancamento(p_pedido uuid, p_valor numeric, p_data date, p_meio text,
                                                 p_id_transacao text, p_observacao text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_id text := nullif(btrim(coalesce(p_id_transacao, '')), '');
  v_codigo text;
  v_txid text;
BEGIN
  IF p_valor IS NULL OR p_valor <= 0 OR p_valor <> round(p_valor, 2) OR p_valor > 99999999.99 THEN
    RAISE EXCEPTION 'Valor inválido (maior que zero, com até 2 casas decimais)' USING ERRCODE = '22023', HINT = 'valor_invalido';
  END IF;
  IF p_data IS NULL OR p_data > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Data inválida: informe a data em que aconteceu no banco (não pode ser no futuro)' USING ERRCODE = '22023', HINT = 'data_invalida';
  END IF;
  IF p_meio = 'outro' AND length(btrim(coalesce(p_observacao, ''))) < 3 THEN
    RAISE EXCEPTION 'Meio "outro": descreva qual na observação' USING ERRCODE = '22023', HINT = 'meio_outro_sem_descricao';
  END IF;
  IF v_id IS NOT NULL THEN
    -- O txid identifica o PEDIDO (o mesmo em todo pagamento com o copia-e-cola);
    -- o identificador da transação identifica UM pagamento no banco.
    SELECT o.code, o.pix_txid INTO v_codigo, v_txid FROM public.orders o WHERE o.id = p_pedido;
    IF upper(v_id) ~ '^PED-?[A-Z0-9]{8}$' OR upper(v_id) = upper(coalesce(v_txid, '')) OR upper(v_id) = upper(coalesce(v_codigo, '')) THEN
      RAISE EXCEPTION 'Isso é o código do pedido (txid), não o identificador da transação no banco'
        USING ERRCODE = '22023', HINT = 'txid_nao_e_transacao';
    END IF;
    IF p_meio IN ('pix', 'devolucao_pix') AND v_id !~ '^[A-Z][0-9]{20}[A-Za-z0-9]{11}$' THEN
      RAISE EXCEPTION 'Identificador do PIX fora do formato (32 caracteres: uma letra, 20 números e 11 letras ou números)'
        USING ERRCODE = '22023', HINT = 'id_transacao_formato';
    END IF;
    IF length(v_id) > 64 THEN
      RAISE EXCEPTION 'Identificador da transação longo demais' USING ERRCODE = '22023', HINT = 'id_transacao_formato';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;

-- O identificador da transação vale uma vez só entre os lançamentos não anulados.
-- A trava por identificador serializa o registro e a anulação do mesmo
-- identificador, em qualquer pedido.
CREATE FUNCTION public.livro_conferir_transacao(p_id text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_codigo text;
BEGIN
  IF p_id IS NULL THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('essencia:transacao:' || p_id, 0));
  SELECT o.code INTO v_codigo
    FROM public.movimentos_do_pedido m JOIN public.orders o ON o.id = m.order_id
   WHERE m.id_transacao = p_id AND public.movimento_efetivo(m.id)
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Esta transação do banco já está registrada (pedido %)', v_codigo
      USING ERRCODE = '22023', HINT = 'transacao_ja_registrada', DETAIL = v_codigo;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.livro_conferir_lancamento(uuid, numeric, date, text, text, text),
                           public.livro_conferir_transacao(text)
  FROM PUBLIC, anon, authenticated, service_role;

-- 6. Lançamentos (só administração) -------------------------------------------------

CREATE FUNCTION public.registrar_recebimento(
  p_pedido uuid, p_valor numeric, p_data date, p_meio text,
  p_id_transacao text DEFAULT NULL, p_observacao text DEFAULT NULL,
  p_chave uuid DEFAULT NULL, p_confirmo_repetido boolean DEFAULT false)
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração registra pagamentos' USING ERRCODE = '42501';
  END IF;
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'Envio sem chave' USING ERRCODE = '22023', HINT = 'chave_obrigatoria';
  END IF;
  -- Trava o pedido: lançamentos do mesmo pedido acontecem um de cada vez.
  PERFORM 1 FROM public.orders o WHERE o.id = p_pedido FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF p_meio IS NULL OR p_meio NOT IN ('pix', 'dinheiro', 'cartao_debito', 'cartao_credito', 'transferencia', 'outro') THEN
    RAISE EXCEPTION 'Meio de pagamento inválido' USING ERRCODE = '22023', HINT = 'meio_invalido';
  END IF;
  v_id := public.livro_conferir_lancamento(p_pedido, p_valor, p_data, p_meio, p_id_transacao, v_obs);

  -- A mesma chave: o envio já foi gravado (resposta perdida, recarga). Devolve o
  -- mesmo lançamento; com outro conteúdo, recusa.
  SELECT * INTO v_mov FROM public.movimentos_do_pedido m WHERE m.chave = p_chave;
  IF FOUND THEN
    IF v_mov.tipo = 'recebimento' AND v_mov.order_id = p_pedido AND v_mov.valor = p_valor AND v_mov.data_no_banco = p_data
       AND v_mov.meio = p_meio AND v_mov.id_transacao IS NOT DISTINCT FROM v_id AND v_mov.observacao IS NOT DISTINCT FROM v_obs THEN
      RETURN to_jsonb(v_mov) || '{"repetido": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
  END IF;

  PERFORM public.livro_conferir_transacao(v_id);

  -- Só TRUE confirma: NULL (null pela API) não pode pular a confirmação.
  IF p_confirmo_repetido IS NOT TRUE AND EXISTS (
    SELECT 1 FROM public.movimentos_do_pedido m
     WHERE m.order_id = p_pedido AND m.tipo = 'recebimento' AND m.valor = p_valor AND m.data_no_banco = p_data AND m.meio = p_meio
       AND (m.id_transacao IS NULL OR v_id IS NULL) AND public.movimento_efetivo(m.id)) THEN
    RAISE EXCEPTION 'Já existe um recebimento igual (valor, data e meio) neste pedido' USING ERRCODE = '22023', HINT = 'lancamento_igual';
  END IF;

  PERFORM set_config('essencia.lancando', 'on', true);
  INSERT INTO public.movimentos_do_pedido (order_id, tipo, valor, data_no_banco, meio, id_transacao, observacao, chave, registrado_por)
  VALUES (p_pedido, 'recebimento', p_valor, p_data, p_meio, v_id, v_obs, p_chave, auth.uid())
  RETURNING * INTO v_mov;
  PERFORM set_config('essencia.lancando', '', true);
  RETURN to_jsonb(v_mov) || '{"repetido": false}'::jsonb;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Esta chave de envio já foi usada para outro lançamento' USING ERRCODE = '22023', HINT = 'chave_reutilizada';
END;
$$;

CREATE FUNCTION public.registrar_saida(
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

CREATE FUNCTION public.anular_movimento(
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

REVOKE EXECUTE ON FUNCTION public.registrar_recebimento(uuid, numeric, date, text, text, text, uuid, boolean),
                           public.registrar_saida(uuid, text, numeric, date, text, text, uuid, text, uuid, boolean, boolean),
                           public.anular_movimento(uuid, text, uuid, boolean)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_recebimento(uuid, numeric, date, text, text, text, uuid, boolean),
                          public.registrar_saida(uuid, text, numeric, date, text, text, uuid, text, uuid, boolean, boolean),
                          public.anular_movimento(uuid, text, uuid, boolean)
  TO authenticated;

-- 7. Situação calculada (nunca gravada) ---------------------------------------------
-- Lida com os privilégios de quem consulta (security_invoker): só a
-- administração vê pedidos e lançamentos.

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

-- 8. O que as telas do cliente precisam (só o servidor) -------------------------------
-- Para não orientar o cliente a pagar de novo a entrada inteira depois de um
-- pagamento parcial: quanto já foi recebido e quanto falta da entrada. Só o
-- servidor (service role) executa; o visitante não.

CREATE FUNCTION public.entrada_recebida(p_codigos text[])
RETURNS TABLE (codigo text, recebido numeric, falta_entrada numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.code, l.liquido, greatest(o.deposit - greatest(l.liquido, 0), 0)
    FROM public.orders o
   CROSS JOIN LATERAL (SELECT public.liquido_do_pedido(o.id) AS liquido) l
   -- Até 50 códigos; mais que isso, nenhuma linha. Quem chama trata um código
   -- ausente da resposta como "não verificado" (sem PIX), nunca como "sem pagamento".
   WHERE o.code = ANY (p_codigos) AND cardinality(p_codigos) <= 50
$$;

REVOKE EXECUTE ON FUNCTION public.entrada_recebida(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entrada_recebida(text[]) TO service_role;
