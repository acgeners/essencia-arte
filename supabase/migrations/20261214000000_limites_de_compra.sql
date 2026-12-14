-- Item 39b: proteção contra criação abusiva de pedidos (SEC-11).
-- Proposta: docs/PROPOSTA-ITEM-39B.md, aprovada em 2026-12-13 com ajustes.
--
-- 1. Limites atômicos na função de criar pedido:
--    - até 3 pedidos aguardando pagamento por telefone normalizado (EA005);
--    - por origem da conexão (HMAC do IP, calculado no servidor): até 5 pedidos
--      aguardando pagamento criados em 72 h e até 10 pedidos novos por hora (EA006).
--    Travas, sempre na mesma ordem: as linhas da sacola (em ordem), a busca pela
--    compra existente, e só então telefone, origem e limites. Uma compra com
--    linhas em comum espera a outra terminar e encontra o pedido dela: repetir
--    ou recuperar uma compra nunca consome nem esbarra em limite.
-- 2. A origem vai como parâmetro (p_origem), e não como cabeçalho, para não
--    aparecer em logs de requisição. Muda a assinatura: DROP + CREATE (como no
--    item 38); a chamada do app atual (17 parâmetros, sem p_origem) continua
--    valendo como "app_anterior" (só o limite por telefone).
-- 3. compras_por_origem: origem e situação de cada pedido, fora de orders, sem
--    acesso pela API; recusas_por_limite: contador sem dados pessoais. Os dois
--    ficam fora dos backups (scripts/backup-completo.mjs).
-- 4. Retenção pelo próprio banco (pg_cron, de hora em hora): origem por 72 h
--    (até ~73 h na prática), recusas e histórico da rotina por 7 dias.
--    estado_protecao_compras() mostra ao admin se a rotina roda e se há falhas.
--
-- Reversão: supabase/rollbacks/20261214000000_limites_de_compra_down.sql.

-- Telefone normalizado: só dígitos, sem o 55 do começo quando sobram 10 ou 11.
CREATE FUNCTION public.telefone_normalizado(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
           WHEN d ~ '^55' AND length(d) IN (12, 13) THEN substr(d, 3)
           ELSE d
         END
    FROM (SELECT regexp_replace(coalesce(p, ''), '\D', '', 'g') AS d) x
$$;

COMMENT ON FUNCTION public.telefone_normalizado(text) IS
  'Telefone só com dígitos e sem o DDI 55 (quando sobram 10 ou 11 dígitos): a chave do limite de pedidos por telefone (item 39b).';

CREATE INDEX orders_aguardando_por_telefone
  ON public.orders (public.telefone_normalizado(customer_phone))
  WHERE status = 'pending_payment';

-- Origem de cada pedido (item 39b). Sem acesso pela API: só a função de criar
-- pedido grava, a rotina de limpeza apaga e o painel lê contagens por uma função.
CREATE TABLE public.compras_por_origem (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  origem text CHECK (origem ~ '^[0-9a-f]{64}$'),
  situacao text NOT NULL CHECK (situacao IN ('ok', 'sem_configuracao', 'sem_ip', 'app_anterior')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((situacao = 'ok') = (origem IS NOT NULL))
);
CREATE INDEX compras_por_origem_origem ON public.compras_por_origem (origem, criado_em);
CREATE INDEX compras_por_origem_criado_em ON public.compras_por_origem (criado_em);
ALTER TABLE public.compras_por_origem ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.compras_por_origem FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.compras_por_origem IS
  'Origem pseudonimizada (HMAC do IP) de cada pedido, para os limites do item 39b. Apagada em 72 h; fora dos backups.';

-- Recusas por limite, sem dados pessoais (para o painel e para o gatilho do desafio contra robôs).
CREATE TABLE public.recusas_por_limite (
  id bigserial PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('telefone', 'origem')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.recusas_por_limite ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recusas_por_limite FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.recusas_por_limite_id_seq FROM PUBLIC, anon, authenticated, service_role;

-- A recusa desfaz a transação da compra: o servidor registra o contador à parte.
CREATE FUNCTION public.registrar_recusa_limite(p_tipo text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.recusas_por_limite (tipo) VALUES (p_tipo)
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_recusa_limite(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_recusa_limite(text) TO service_role;

-- Limpeza (rodada pela tarefa agendada; também chamável pelo dono do banco).
CREATE FUNCTION public.limpar_dados_de_origem()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_origens int;
  v_recusas int;
BEGIN
  DELETE FROM public.compras_por_origem WHERE criado_em < now() - interval '72 hours';
  GET DIAGNOSTICS v_origens = ROW_COUNT;
  DELETE FROM public.recusas_por_limite WHERE criado_em < now() - interval '7 days';
  GET DIAGNOSTICS v_recusas = ROW_COUNT;
  -- O histórico da própria rotina também não cresce para sempre.
  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    DELETE FROM cron.job_run_details
     WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'essencia-limpeza-origem')
       AND end_time < now() - interval '7 days';
  END IF;
  RETURN jsonb_build_object('origens', v_origens, 'recusas', v_recusas);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.limpar_dados_de_origem() FROM PUBLIC, anon, authenticated, service_role;

-- Estado da proteção, para o painel (só admin): pedidos por situação da origem
-- nas últimas 24 h, recusas por limite e a saúde da rotina de limpeza.
CREATE FUNCTION public.estado_protecao_compras()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limpeza jsonb := jsonb_build_object('tarefa', false);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administração' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('cron.job') IS NOT NULL THEN
    SELECT jsonb_build_object(
             'tarefa', true,
             'ativa', j.active,
             -- O agendador do pg_cron está rodando? (sem ele, a rotina nunca executa)
             'agendador', EXISTS (SELECT 1 FROM pg_stat_activity WHERE backend_type = 'pg_cron launcher'),
             'execucoes', (SELECT count(*) FROM cron.job_run_details d WHERE d.jobid = j.jobid),
             'ultima_execucao', (SELECT max(d.end_time) FROM cron.job_run_details d WHERE d.jobid = j.jobid),
             'ultimo_sucesso', (SELECT max(d.end_time) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.status = 'succeeded'),
             'ultima_falha', (SELECT max(d.end_time) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.status = 'failed'))
      INTO v_limpeza
      FROM cron.job j WHERE j.jobname = 'essencia-limpeza-origem';
    v_limpeza := coalesce(v_limpeza, jsonb_build_object('tarefa', false));
  END IF;
  RETURN jsonb_build_object(
    'agora', now(),
    'pedidos_24h', (SELECT coalesce(jsonb_object_agg(situacao, n), '{}'::jsonb)
                      FROM (SELECT situacao, count(*) AS n FROM public.compras_por_origem
                             WHERE criado_em > now() - interval '24 hours' GROUP BY situacao) s),
    'recusas_24h', (SELECT coalesce(jsonb_object_agg(tipo, n), '{}'::jsonb)
                      FROM (SELECT tipo, count(*) AS n FROM public.recusas_por_limite
                             WHERE criado_em > now() - interval '24 hours' GROUP BY tipo) r),
    'registro_mais_antigo', (SELECT min(criado_em) FROM public.compras_por_origem),
    'limpeza', v_limpeza
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.estado_protecao_compras() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.estado_protecao_compras() TO authenticated;

-- Função de criar pedido com o parâmetro novo (a assinatura muda: DROP + CREATE;
-- as permissões são reaplicadas abaixo).
DROP FUNCTION public.create_order_from_cart(text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text);

CREATE FUNCTION public.create_order_from_cart(
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_customer_notes text,
  p_customer_id uuid,
  p_subtotal numeric,
  p_shipping_cost numeric,
  p_total numeric,
  p_deposit numeric,
  p_balance numeric,
  p_shipping_id uuid,
  p_shipping_address jsonb,
  p_items jsonb,
  p_conteudo_hash text DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_pix_copia_e_cola text DEFAULT NULL,
  p_pix_txid text DEFAULT NULL,
  p_origem jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET lock_timeout TO '5s'
AS $function$
DECLARE
  v_order_id uuid;
  v_order_code text;
  v_order_item_id uuid;
  v_item jsonb;
  v_extra record;
  v_hashes text[] := '{}';
  v_existente uuid;
  -- Unidades por opção física: a baixa e o registro da reserva (item 37).
  v_necessidade jsonb;
  v_faltas jsonb;
  v_constraint text;
  -- Limites contra abuso (item 39b)
  v_telefone text := public.telefone_normalizado(p_customer_phone);
  v_origem text;
  v_situacao_origem text;
  v_h text;
BEGIN
  -- 1. Formato -------------------------------------------------------------
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'O pedido precisa ter de 1 a 20 itens' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i
              WHERE jsonb_typeof(i) <> 'object' OR (i->>'product_id') IS NULL) THEN
    RAISE EXCEPTION 'Item sem produto' USING ERRCODE = '22023';
  END IF;
  -- COE-25: um adicional uma vez por item (antes, a chave de order_item_extras
  -- dava um erro genérico no meio da gravação).
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(p_items) WITH ORDINALITY AS i(item, n),
           jsonb_array_elements(coalesce(i.item->'extras', '[]'::jsonb)) AS x(extra)
     GROUP BY i.n, x.extra->>'id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Adicional repetido no mesmo item' USING ERRCODE = '22023', HINT = 'adicional_repetido';
  END IF;

  -- Caminho anterior fechado: sem a identificação da compra (o app publicado
  -- antes do item 38 chamava com 13 parâmetros), nada é gravado.
  IF p_conteudo_hash IS NULL THEN
    RAISE EXCEPTION 'Pedido sem a identificação da compra: o site foi atualizado. Recarregue a página e confirme de novo.'
      USING ERRCODE = 'EA004', HINT = 'caminho_anterior_fechado';
  END IF;
  SELECT coalesce(array_agg(i.item->>'linha_hash' ORDER BY i.n), '{}') INTO v_hashes
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS i(item, n);
  IF p_conteudo_hash !~ '^[0-9a-f]{64}$'
     OR p_code IS NULL OR p_code !~ '^PED-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
     OR p_pix_txid IS DISTINCT FROM replace(p_code, '-', '')
     OR p_pix_copia_e_cola IS NULL
     OR EXISTS (SELECT 1 FROM unnest(v_hashes) h WHERE h IS NULL OR h !~ '^[0-9a-f]{64}$')
     OR (SELECT count(DISTINCT h) FROM unnest(v_hashes) h) <> cardinality(v_hashes) THEN
    RAISE EXCEPTION 'Compra com identificação ou pagamento inválidos' USING ERRCODE = '22023';
  END IF;

  -- Origem da conexão (item 39b): {"situacao": "ok", "hash": "<HMAC>"}, ou
  -- {"situacao": "sem_configuracao" | "sem_ip"}. Sem o parâmetro: app anterior
  -- à 39b. Sem origem, só o limite por telefone vale (a loja continua vendendo).
  IF p_origem IS NULL THEN
    v_situacao_origem := 'app_anterior';
  ELSE
    v_situacao_origem := p_origem->>'situacao';
    v_origem := p_origem->>'hash';
    IF v_situacao_origem IS NULL OR v_situacao_origem NOT IN ('ok', 'sem_configuracao', 'sem_ip')
       OR (v_situacao_origem = 'ok') <> (v_origem IS NOT NULL)
       OR (v_origem IS NOT NULL AND v_origem !~ '^[0-9a-f]{64}$') THEN
      RAISE EXCEPTION 'Origem da compra inválida' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- 2a. Travas pelas linhas da sacola, em ordem (sem ciclo entre compras com
  --     linhas em comum). Uma compra com alguma linha igual, em andamento em
  --     outra transação, é esperada aqui: quando ela termina, a busca abaixo vê
  --     o pedido dela (gravado) ou nada (desfeito). Assim uma repetição ou uma
  --     compra sobreposta nunca é confundida com compra nova nem esbarra em limite.
  FOR v_h IN SELECT DISTINCT h FROM unnest(v_hashes) h ORDER BY h LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:linha:' || v_h, 0));
  END LOOP;

  -- 2b. Compra já registrada: devolve o pedido, sem tocar no estoque nem nos
  --     limites (recuperar uma compra nunca é uma compra nova).
  v_existente := (SELECT oi.order_id FROM order_items oi
                   WHERE oi.linha_hash = ANY (v_hashes)
                   ORDER BY oi.created_at, oi.id LIMIT 1);
  IF v_existente IS NOT NULL THEN
    RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
  END IF;

  -- 2c. Travas por telefone e por origem, nessa ordem e sempre depois das
  --     linhas: dois pedidos novos simultâneos da mesma pessoa se esperam e não
  --     passam juntos do limite.
  PERFORM pg_advisory_xact_lock(hashtextextended('essencia:telefone:' || v_telefone, 0));
  IF v_origem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('essencia:origem:' || v_origem, 0));
  END IF;

  -- 2d. Limites (item 39b, aprovados em 2026-12-13). Pedidos cancelados ou pagos
  --     não contam como "aguardando pagamento"; o limite por hora conta todo
  --     pedido novo da origem, qualquer que seja o status depois.
  IF (SELECT count(*) FROM orders o
       WHERE o.status = 'pending_payment' AND public.telefone_normalizado(o.customer_phone) = v_telefone) >= 3 THEN
    RAISE EXCEPTION 'Limite de pedidos aguardando pagamento para este telefone'
      USING ERRCODE = 'EA005', HINT = 'limite_telefone';
  END IF;
  IF v_origem IS NOT NULL AND (
       (SELECT count(*) FROM compras_por_origem c JOIN orders o ON o.id = c.order_id
         WHERE c.origem = v_origem AND o.status = 'pending_payment' AND c.criado_em > now() - interval '72 hours') >= 5
       OR (SELECT count(*) FROM compras_por_origem c
            WHERE c.origem = v_origem AND c.criado_em > now() - interval '1 hour') >= 10) THEN
    RAISE EXCEPTION 'Limite de pedidos para esta origem'
      USING ERRCODE = 'EA006', HINT = 'limite_origem';
  END IF;

  -- 3. Quanto sai de cada opção física (as mesmas regras de antes: as opções
  --    de cada item, a forma de envio uma vez por item e os adicionais).
  SELECT coalesce(jsonb_object_agg(u.option_id::text, u.n), '{}'::jsonb) INTO v_necessidade
    FROM (
      SELECT x.option_id, count(*)::int AS n
        FROM (
          SELECT unnest(ARRAY[(i->>'primary_color_id')::uuid, (i->>'secondary_color_id')::uuid,
                              (i->>'glitter_id')::uuid, (i->>'tassel_color_id')::uuid,
                              (i->>'packaging_id')::uuid, p_shipping_id]) AS option_id
            FROM jsonb_array_elements(p_items) i
          UNION ALL
          SELECT (e->>'id')::uuid
            FROM jsonb_array_elements(p_items) i,
                 jsonb_array_elements(coalesce(i->'extras', '[]'::jsonb)) e
        ) x
        JOIN options o ON o.id = x.option_id AND o.is_tangible
       GROUP BY x.option_id
    ) u;

  -- 4. Código: o do servidor (é o txid do PIX).
  v_order_code := p_code;

  -- 5. Pedido e itens. As linhas são gravadas ANTES de travar o estoque: uma
  --    repetição simultânea da mesma compra espera aqui (índice único) e, quando
  --    a primeira termina, devolve o mesmo pedido, sem disputar o estoque.
  PERFORM set_config('essencia.criando_pedido', 'on', true);
  PERFORM set_config('essencia.registrando_reserva', 'on', true);
  BEGIN
    INSERT INTO orders (
      code, status, customer_name, customer_phone, customer_email, customer_notes,
      subtotal, shipping_cost, total, deposit, balance, customer_id,
      shipping_zip_code, shipping_street, shipping_number, shipping_complement,
      shipping_district, shipping_city, shipping_state,
      estoque_reservado, conteudo_hash, pix_copia_e_cola, pix_txid
    ) VALUES (
      v_order_code, 'pending_payment', p_customer_name, p_customer_phone, p_customer_email, p_customer_notes,
      p_subtotal, p_shipping_cost, p_total, p_deposit, p_balance, p_customer_id,
      NULLIF(btrim(p_shipping_address->>'zip_code'), ''),
      NULLIF(btrim(p_shipping_address->>'street'), ''),
      NULLIF(btrim(p_shipping_address->>'number'), ''),
      NULLIF(btrim(p_shipping_address->>'complement'), ''),
      NULLIF(btrim(p_shipping_address->>'district'), ''),
      NULLIF(btrim(p_shipping_address->>'city'), ''),
      NULLIF(btrim(p_shipping_address->>'state'), ''),
      v_necessidade, p_conteudo_hash, p_pix_copia_e_cola, p_pix_txid
    ) RETURNING id INTO v_order_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
      -- created_at pelo relógio: os itens ficam na ordem da sacola.
      INSERT INTO order_items (
        order_id, product_id, personalization_name, primary_color_id, secondary_color_id,
        glitter_id, tassel_color_id, packaging_id, shipping_id, price, linha_hash, created_at
      ) VALUES (
        v_order_id,
        (v_item->>'product_id')::uuid,
        NULLIF(btrim(v_item->>'personalization_name'), ''),
        (v_item->>'primary_color_id')::uuid,
        (v_item->>'secondary_color_id')::uuid,
        (v_item->>'glitter_id')::uuid,
        (v_item->>'tassel_color_id')::uuid,
        (v_item->>'packaging_id')::uuid,
        p_shipping_id,
        (v_item->>'price')::numeric,
        v_item->>'linha_hash',
        clock_timestamp()
      ) RETURNING id INTO v_order_item_id;

      FOR v_extra IN
        SELECT * FROM jsonb_to_recordset(coalesce(v_item->'extras', '[]'::jsonb)) AS x(id uuid, price numeric)
      LOOP
        INSERT INTO order_item_extras (order_item_id, extra_option_id, price)
        VALUES (v_order_item_id, v_extra.id, v_extra.price);
      END LOOP;
    END LOOP;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    PERFORM set_config('essencia.criando_pedido', 'off', true);
    PERFORM set_config('essencia.registrando_reserva', 'off', true);
    IF v_constraint = 'order_items_linha_hash_key' THEN
      -- Outra transação gravou a mesma linha e terminou: a compra existe.
      v_existente := (SELECT oi.order_id FROM order_items oi
                       WHERE oi.linha_hash = ANY (v_hashes)
                       ORDER BY oi.created_at, oi.id LIMIT 1);
      RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
    ELSIF v_constraint = 'orders_code_key' THEN
      -- Colisão de código (~1 em 10^12): o servidor gera outro código e outro PIX.
      RAISE EXCEPTION 'Código de pedido já usado' USING ERRCODE = 'EA003';
    END IF;
    RAISE;
  END;

  -- 6. Estoque: trava em ordem de option_id (a do cancelamento), confere tudo
  --    e só então baixa. Faltando algo, nada é gravado.
  PERFORM 1
     FROM inventory inv
    WHERE inv.option_id IN (SELECT k::uuid FROM jsonb_object_keys(v_necessidade) k)
    ORDER BY inv.option_id
      FOR UPDATE OF inv;

  SELECT jsonb_agg(jsonb_build_object('opcao', o.name, 'disponivel', coalesce(inv.quantity, 0), 'pedido', n.value::int)
                   ORDER BY o.name)
    INTO v_faltas
    FROM jsonb_each_text(v_necessidade) n
    JOIN options o ON o.id = n.key::uuid
    LEFT JOIN inventory inv ON inv.option_id = n.key::uuid
   WHERE coalesce(inv.quantity, 0) < n.value::int;

  IF v_faltas IS NOT NULL THEN
    -- "fora de estoque" na mensagem (o app anterior reconhecia por ela).
    RAISE EXCEPTION 'Item fora de estoque: %',
      (SELECT string_agg(f->>'opcao', ', ') FROM jsonb_array_elements(v_faltas) f)
      USING ERRCODE = 'EA002', DETAIL = v_faltas::text;
  END IF;

  UPDATE inventory inv
     SET quantity = inv.quantity - n.value::int
    FROM jsonb_each_text(v_necessidade) n
   WHERE inv.option_id = n.key::uuid;

  PERFORM set_config('essencia.criando_pedido', 'off', true);
  PERFORM set_config('essencia.registrando_reserva', 'off', true);

  -- 7. Origem do pedido (item 39b): na mesma transação; uma recusa desfaz tudo,
  --    então só pedido gravado conta. Apagada em 72 h (limpar_dados_de_origem).
  INSERT INTO compras_por_origem (order_id, origem, situacao) VALUES (v_order_id, v_origem, v_situacao_origem);

  RETURN v_order_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text, jsonb
) TO service_role;

-- Rotina de limpeza, no próprio banco (não depende da hospedagem do site).
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('essencia-limpeza-origem', '7 * * * *', 'SELECT public.limpar_dados_de_origem()');
