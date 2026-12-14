-- Item 39c-1: devolução de materiais no cancelamento (COE-29).
-- Proposta: docs/PROPOSTA-ITEM-39C.md, aprovada em 2026-12-14.
--
-- Antes desta migration, todo cancelamento devolvia ao estoque exatamente o
-- que foi reservado (item 37), em qualquer status de origem, inclusive "em
-- produção" e "pronto", quando parte do material pode ter sido usada: o estoque
-- passava a mostrar unidades que não existem.
--
-- Agora:
--   - aguardando pagamento ou pago: devolução integral e automática (como antes);
--   - em produção ou pronto: a administradora decide, por material, quanto
--     volta (de 0 até o reservado; sem valor pré-preenchido). Sem a decisão, o
--     cancelamento é recusado, por qualquer caminho (painel antigo, API, função
--     antiga de cancelamento);
--   - pedido sem materiais reservados ({}): nada a devolver;
--   - pedido antigo, sem registro da reserva (anterior ao item 37): nada é
--     devolvido automaticamente (não se presume o que foi reservado nem o que
--     foi usado); a administradora ajusta em Estoque, se for o caso.
--   - o que voltou de fato fica registrado em orders.devolucao_estoque, na
--     mesma transação do cancelamento, e não muda mais. Material removido do
--     catálogo depois do pedido não tem para onde voltar: fica registrado como
--     não devolvido.
--
-- cancelar_pedido(pedido, status esperado, decisão) é o caminho do painel:
-- confere o status que a tela mostrava (nada muda se o pedido mudou), valida a
-- decisão e cancela; o gatilho orders_status_guard faz a devolução e o registro.
-- A decisão passa ao gatilho por uma sinalização da transação, presa ao pedido.
--
-- Reversão: supabase/rollbacks/20261215000000_devolucao_de_materiais_down.sql
-- (recusa apagar registros de devolução já feitos, salvo confirmação explícita).

-- 1. Registro da devolução -------------------------------------------------------

ALTER TABLE public.orders ADD COLUMN devolucao_estoque jsonb;

COMMENT ON COLUMN public.orders.devolucao_estoque IS
  'O que voltou ao estoque no cancelamento (item 39c-1): {"modo": "integral"|"decisao"|"sem_materiais"|"sem_registro", "materiais": {"<option_id>": n}, "nao_devolvidos": {"<option_id>": n}, "em": "<timestamp>"}. Gravado só pelo gatilho orders_status_guard, na transação do cancelamento; não muda depois. NULL = não cancelado, ou cancelado antes da 39c-1.';

-- Formato: modo conhecido; materiais e não devolvidos com chaves de opção e
-- quantidades inteiras (zero é uma decisão válida: "nada volta").
CREATE FUNCTION public.devolucao_estoque_valida(d jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT d IS NULL OR (
    jsonb_typeof(d) = 'object'
    AND d->>'modo' IN ('integral', 'decisao', 'sem_materiais', 'sem_registro')
    AND jsonb_typeof(d->'materiais') = 'object'
    AND jsonb_typeof(d->'nao_devolvidos') = 'object'
    AND d ? 'em'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(d->'materiais') e
       WHERE e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          OR jsonb_typeof(e.value) <> 'number' OR e.value::text !~ '^(0|[1-9][0-9]*)$'
    )
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(d->'nao_devolvidos') e
       WHERE e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          OR jsonb_typeof(e.value) <> 'number' OR e.value::text !~ '^[1-9][0-9]*$'
    )
  )
$$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_devolucao_estoque_formato CHECK (public.devolucao_estoque_valida(devolucao_estoque)),
  ADD CONSTRAINT orders_devolucao_so_cancelado CHECK (devolucao_estoque IS NULL OR status = 'cancelled');

-- Só o gatilho de status grava o registro, e ele não muda depois. Esta guarda
-- roda antes do gatilho de status (ordem alfabética dos gatilhos BEFORE), então
-- vê só o que o comando pediu: qualquer tentativa de escrever o registro à mão
-- (inclusive admin e service role) é recusada.
CREATE FUNCTION public.orders_devolucao_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.devolucao_estoque IS NOT NULL THEN
    RAISE EXCEPTION 'devolucao_estoque só é gravado pelo cancelamento do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.devolucao_estoque IS DISTINCT FROM OLD.devolucao_estoque THEN
    RAISE EXCEPTION 'devolucao_estoque não pode ser alterado: é o registro do que voltou ao estoque no cancelamento'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_devolucao_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER orders_devolucao_guard
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_devolucao_guard();

-- 2. Gatilho de status: a devolução conforme o status de origem -----------------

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

-- 3. Cancelamento pelo painel ------------------------------------------------------

CREATE FUNCTION public.cancelar_pedido(p_pedido uuid, p_status_esperado text, p_devolver jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout TO '5s'
AS $$
DECLARE
  v_status text;
  v_reservado jsonb;
  v_resultado jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração cancela pedidos' USING ERRCODE = '42501';
  END IF;

  SELECT o.status, o.estoque_reservado INTO v_status, v_reservado
    FROM public.orders o WHERE o.id = p_pedido FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  -- Tela desatualizada (outra aba, outra pessoa): nada muda, nada volta ao estoque.
  IF v_status IS DISTINCT FROM p_status_esperado THEN
    RAISE EXCEPTION 'O pedido não está mais no status mostrado na tela' USING ERRCODE = 'EA007', DETAIL = v_status;
  END IF;

  IF v_status IN ('in_production', 'ready') AND v_reservado IS NOT NULL AND v_reservado <> '{}'::jsonb THEN
    -- Decisão obrigatória e completa: cada material reservado, de 0 até o reservado.
    IF p_devolver IS NULL OR jsonb_typeof(p_devolver) <> 'object' THEN
      RAISE EXCEPTION 'Informe quanto de cada material volta ao estoque' USING ERRCODE = '22023', HINT = 'decisao_obrigatoria';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(v_reservado) k WHERE NOT p_devolver ? k)
       OR EXISTS (SELECT 1 FROM jsonb_each(p_devolver) d WHERE jsonb_typeof(d.value) = 'null') THEN
      RAISE EXCEPTION 'Falta decidir algum material' USING ERRCODE = '22023', HINT = 'decisao_incompleta';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_devolver) k WHERE NOT v_reservado ? k) THEN
      RAISE EXCEPTION 'Material que não foi reservado por este pedido' USING ERRCODE = '22023', HINT = 'material_nao_reservado';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(p_devolver) d
                WHERE jsonb_typeof(d.value) <> 'number' OR d.value::text !~ '^(0|[1-9][0-9]*)$'
                   OR d.value::text::int > (v_reservado->>d.key)::int) THEN
      RAISE EXCEPTION 'Quantidade fora do permitido (de 0 até o reservado)' USING ERRCODE = '22023', HINT = 'quantidade_invalida';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(p_devolver) d
                WHERE d.value::text::int > 0 AND NOT EXISTS (SELECT 1 FROM public.options o WHERE o.id = d.key::uuid)) THEN
      RAISE EXCEPTION 'Material removido do catálogo: não há estoque para onde devolver (informe 0)' USING ERRCODE = '22023', HINT = 'material_removido';
    END IF;
  ELSIF p_devolver IS NOT NULL AND p_devolver <> '{}'::jsonb THEN
    -- Antes da produção a devolução é integral; sem reserva, não há o que decidir.
    RAISE EXCEPTION 'Este cancelamento não recebe decisão de materiais' USING ERRCODE = '22023', HINT = 'decisao_indevida';
  END IF;

  PERFORM set_config('essencia.devolucao_decidida', jsonb_build_object('pedido', p_pedido, 'materiais', p_devolver)::text, true);
  UPDATE public.orders SET status = 'cancelled' WHERE id = p_pedido;
  PERFORM set_config('essencia.devolucao_decidida', '', true);

  SELECT o.devolucao_estoque INTO v_resultado FROM public.orders o WHERE o.id = p_pedido;
  RETURN v_resultado;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cancelar_pedido(uuid, text, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.cancelar_pedido(uuid, text, jsonb) TO authenticated;

COMMENT ON FUNCTION public.cancelar_pedido(uuid, text, jsonb) IS
  'Cancela o pedido (só admin) se ele ainda estiver no status esperado, com a decisão de devolução por material para pedidos em produção ou prontos (item 39c-1). Devolve o registro da devolução.';
