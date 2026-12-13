-- Item 38: checkout robusto (COE-19, COE-21, COE-22, COE-25 e o 40P01 do item 37).
-- Proposta e decisões: docs/PROPOSTA-ITEM-38.md.
--
-- 1. Cada linha da sacola vira no máximo UM item de pedido, para sempre:
--    order_items.linha_hash (sha256 do id da linha, gerado no navegador quando a
--    peça entra na sacola) é único. Repetir a compra (clique duplo, duas abas,
--    falha de rede, recarregar a página) devolve o pedido que já existe, sem
--    baixar o estoque de novo. Uma compra nova das mesmas peças tem linhas novas.
-- 2. orders.conteudo_hash: o resumo do que o cliente escolheu (peças, entrega,
--    dados de contato; sem preços). Mesmas linhas com outro conteúdo = a compra
--    já foi feita com outros dados: erro EA001, com o id do pedido existente.
-- 3. O pedido guarda o PIX (copia-e-cola e txid), montado e validado pelo
--    servidor ANTES de baixar o estoque. O CHECK orders_pix_coerente amarra o
--    txid ao código, o valor do PIX à entrada e confere o CRC; um gatilho torna
--    esses dados imutáveis depois da criação (inclusive para admin e service role).
-- 4. Estoque: as quantidades são somadas por opção e as linhas de inventory são
--    travadas em ordem de option_id, a mesma do cancelamento (item 37). Resolve
--    o travamento mútuo conhecido entre criar e cancelar; não promete eliminar
--    qualquer travamento possível (ex.: outra transação que trave várias linhas
--    de estoque em outra ordem).
-- 5. COE-25: adicional repetido no mesmo item é recusado com mensagem própria.
--
-- Compatível com o app publicado antes do item 38: ele chama a função com os 13
-- parâmetros de sempre, e os 4 novos têm padrão NULL ("caminho anterior": cria
-- como antes, já com a soma por opção e a nova ordem das travas). Testado pelo
-- PostgREST local (tests/compat/postgrest-checkout.mjs). Ordem de implantação:
-- banco primeiro, app depois. Desfazer:
-- supabase/rollbacks/20261212000000_checkout_robusto_down.sql

-- 1. Colunas -------------------------------------------------------------------

ALTER TABLE public.orders
  ADD COLUMN conteudo_hash text,
  ADD COLUMN pix_copia_e_cola text,
  ADD COLUMN pix_txid text;

COMMENT ON COLUMN public.orders.conteudo_hash IS
  'sha256 (hex) do conteúdo da compra como o cliente escolheu (peças, entrega, contato; sem preços). NULL = pedido anterior ao item 38. Gravado só por create_order_from_cart; imutável.';
COMMENT ON COLUMN public.orders.pix_copia_e_cola IS
  'PIX estático (copia-e-cola) da entrada, montado pelo servidor na criação do pedido. Imutável; o CHECK orders_pix_coerente confere valor, txid e CRC.';
COMMENT ON COLUMN public.orders.pix_txid IS
  'txid do PIX: o código do pedido sem o hífen (PEDXXXXXXXX), para a conciliação no extrato.';

ALTER TABLE public.order_items ADD COLUMN linha_hash text;

COMMENT ON COLUMN public.order_items.linha_hash IS
  'sha256 (hex) do id da linha da sacola que virou este item. Único: uma linha nunca é comprada duas vezes. O banco não guarda o id em si. NULL = item anterior ao item 38. Imutável.';

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_linha_hash_formato CHECK (linha_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT order_items_linha_hash_key UNIQUE (linha_hash);

-- 2. Coerência do PIX ------------------------------------------------------------

-- O copia-e-cola é um BR Code válido (TLV que fecha, CRC16-CCITT conferido), com
-- o valor = p_valor e o txid = p_txid. Só ASCII imprimível: tamanho em bytes =
-- tamanho em caracteres. Função pura, usada pelo CHECK.
CREATE FUNCTION public.pix_confere(p_payload text, p_txid text, p_valor numeric)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_campos jsonb := '{}'::jsonb;
  v_sub jsonb := '{}'::jsonb;
  v_texto text;
  i int;
  n int;
  v_crc int := 65535;
  k int;
  j int;
BEGIN
  IF p_payload IS NULL OR p_txid IS NULL OR p_valor IS NULL
     OR p_payload !~ '^[ -~]+$' OR length(p_payload) > 512 THEN
    RETURN false;
  END IF;

  -- Campos de primeiro nível (id de 2 dígitos, tamanho de 2 dígitos, valor).
  i := 1;
  WHILE i <= length(p_payload) LOOP
    IF substr(p_payload, i, 4) !~ '^[0-9]{4}$' THEN RETURN false; END IF;
    n := substr(p_payload, i + 2, 2)::int;
    IF i + 3 + n > length(p_payload) THEN RETURN false; END IF;
    v_campos := v_campos || jsonb_build_object(substr(p_payload, i, 2), substr(p_payload, i + 4, n));
    i := i + 4 + n;
  END LOOP;

  -- Dados adicionais (62): o txid fica no subcampo 05.
  v_texto := coalesce(v_campos->>'62', '');
  i := 1;
  WHILE i <= length(v_texto) LOOP
    IF substr(v_texto, i, 4) !~ '^[0-9]{4}$' THEN RETURN false; END IF;
    n := substr(v_texto, i + 2, 2)::int;
    IF i + 3 + n > length(v_texto) THEN RETURN false; END IF;
    v_sub := v_sub || jsonb_build_object(substr(v_texto, i, 2), substr(v_texto, i + 4, n));
    i := i + 4 + n;
  END LOOP;

  IF v_campos->>'00' IS DISTINCT FROM '01'
     OR v_campos->>'01' IS DISTINCT FROM '12'
     OR left(coalesce(v_campos->>'26', ''), 18) IS DISTINCT FROM '0014br.gov.bcb.pix'
     OR v_campos->>'53' IS DISTINCT FROM '986'
     OR v_campos->>'54' IS DISTINCT FROM to_char(p_valor, 'FM999999999990.00')
     OR v_sub->>'05' IS DISTINCT FROM p_txid
     OR right(p_payload, 8) !~ '^6304[0-9A-F]{4}$'
     OR v_campos->>'63' IS DISTINCT FROM right(p_payload, 4) THEN
    RETURN false;
  END IF;

  -- CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) de tudo até "6304".
  FOR k IN 1 .. length(p_payload) - 4 LOOP
    v_crc := v_crc # (ascii(substr(p_payload, k, 1)) << 8);
    FOR j IN 1 .. 8 LOOP
      IF (v_crc & 32768) <> 0 THEN
        v_crc := ((v_crc << 1) # 4129) & 65535;
      ELSE
        v_crc := (v_crc << 1) & 65535;
      END IF;
    END LOOP;
  END LOOP;
  RETURN upper(lpad(to_hex(v_crc), 4, '0')) = right(p_payload, 4);
END;
$$;

COMMENT ON FUNCTION public.pix_confere(text, text, numeric) IS
  'true se o copia-e-cola é um BR Code válido com o valor e o txid dados (CRC conferido). Usada pelo CHECK orders_pix_coerente.';

-- Ou o pedido é anterior ao item 38 (tudo NULL), ou tem conteúdo, código no
-- formato novo, txid = código sem hífen e um PIX da entrada exata. Vale para
-- qualquer gravação: mudar o código ou a entrada de um pedido com PIX é recusado.
ALTER TABLE public.orders ADD CONSTRAINT orders_pix_coerente CHECK (
  (conteudo_hash IS NULL AND pix_copia_e_cola IS NULL AND pix_txid IS NULL)
  OR (
    conteudo_hash ~ '^[0-9a-f]{64}$'
    AND code ~ '^PED-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
    AND pix_txid = replace(code, '-', '')
    AND public.pix_confere(pix_copia_e_cola, pix_txid, deposit)
  )
);

-- 3. Imutabilidade ----------------------------------------------------------------

-- Só create_order_from_cart grava estes dados, uma vez, sinalizando com
-- essencia.criando_pedido na própria transação (a API não expõe set_config).
-- Mesmo padrão de estoque_reservado (item 37). Uma restauração de backup
-- (session_replication_role = replica) não dispara gatilhos.
CREATE FUNCTION public.orders_registro_compra_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_setting('essencia.criando_pedido', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT'
     AND (NEW.conteudo_hash IS NOT NULL OR NEW.pix_copia_e_cola IS NOT NULL OR NEW.pix_txid IS NOT NULL) THEN
    RAISE EXCEPTION 'o registro da compra (conteúdo e PIX) só é gravado pela criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE'
     AND (NEW.conteudo_hash, NEW.pix_copia_e_cola, NEW.pix_txid)
         IS DISTINCT FROM (OLD.conteudo_hash, OLD.pix_copia_e_cola, OLD.pix_txid) THEN
    RAISE EXCEPTION 'o registro da compra (conteúdo e PIX) não pode ser alterado depois da criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orders_registro_compra_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER orders_registro_compra_guard
  BEFORE INSERT OR UPDATE OF conteudo_hash, pix_copia_e_cola, pix_txid ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_registro_compra_guard();

CREATE FUNCTION public.order_items_linha_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_setting('essencia.criando_pedido', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.linha_hash IS NOT NULL THEN
    RAISE EXCEPTION 'linha_hash só é gravado pela criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.linha_hash IS DISTINCT FROM OLD.linha_hash THEN
    RAISE EXCEPTION 'linha_hash não pode ser alterado depois da criação do pedido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.order_items_linha_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER order_items_linha_guard
  BEFORE INSERT OR UPDATE OF linha_hash ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_linha_guard();

-- 4. Compra já registrada -----------------------------------------------------------

-- O pedido p_order_id tem alguma das linhas da compra. Se é a mesma compra
-- (exatamente as mesmas linhas e o mesmo conteúdo), devolve o id: é uma
-- repetição. Senão, erro EA001 com o id no DETAIL: as peças já foram compradas
-- com outros dados (ou junto com outras peças).
CREATE FUNCTION public.compra_existente(p_order_id uuid, p_hashes text[], p_conteudo_hash text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF (SELECT o.conteudo_hash FROM public.orders o WHERE o.id = p_order_id) IS NOT DISTINCT FROM p_conteudo_hash
     AND (SELECT array_agg(oi.linha_hash ORDER BY oi.linha_hash) FROM public.order_items oi WHERE oi.order_id = p_order_id)
         = (SELECT array_agg(h ORDER BY h) FROM unnest(p_hashes) h) THEN
    RETURN p_order_id;
  END IF;
  RAISE EXCEPTION 'As peças desta compra já estão em outro pedido'
    USING ERRCODE = 'EA001', DETAIL = p_order_id::text;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.compra_existente(uuid, text[], text) FROM PUBLIC, anon, authenticated, service_role;

-- 5. Criação do pedido ----------------------------------------------------------------

-- Os parâmetros novos mudam a assinatura: CREATE OR REPLACE criaria uma segunda
-- função, e a chamada com 13 parâmetros ficaria ambígua. DROP + CREATE, e as
-- permissões são reaplicadas abaixo (uma função nova nasce executável por todos).
DROP FUNCTION public.create_order_from_cart(text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb);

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
  p_pix_txid text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET lock_timeout TO '5s'
AS $function$
DECLARE
  -- Checkout do item 38 (com identificação da compra e PIX) ou caminho anterior
  -- (app publicado antes do item 38: 13 parâmetros).
  v_novo constant boolean := p_conteudo_hash IS NOT NULL;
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

  IF v_novo THEN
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
  ELSIF p_code IS NOT NULL OR p_pix_copia_e_cola IS NOT NULL OR p_pix_txid IS NOT NULL
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i WHERE i ? 'linha_hash') THEN
    RAISE EXCEPTION 'Identificação ou PIX sem o resumo do conteúdo da compra' USING ERRCODE = '22023';
  END IF;

  -- 2. Compra já registrada: devolve o pedido, sem tocar no estoque --------
  IF v_novo THEN
    v_existente := (SELECT oi.order_id FROM order_items oi
                     WHERE oi.linha_hash = ANY (v_hashes)
                     ORDER BY oi.created_at, oi.id LIMIT 1);
    IF v_existente IS NOT NULL THEN
      RETURN public.compra_existente(v_existente, v_hashes, p_conteudo_hash);
    END IF;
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

  -- 4. Código: o do servidor (é o txid do PIX) ou, no caminho anterior, gerado
  --    aqui como antes (SEC-3).
  IF v_novo THEN
    v_order_code := p_code;
  ELSE
    LOOP
      SELECT 'PED-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(r.b, g.i) % 32, 1), '' ORDER BY g.i)
        INTO v_order_code
        FROM (SELECT extensions.gen_random_bytes(8) AS b) r, generate_series(0, 7) AS g(i);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM orders WHERE code = v_order_code);
    END LOOP;
  END IF;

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
    ELSIF v_constraint = 'orders_code_key' AND v_novo THEN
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
    -- "fora de estoque" na mensagem: o app anterior reconhece por ela.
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

  RETURN v_order_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_order_from_cart(
  text, text, text, text, uuid, numeric, numeric, numeric, numeric, numeric, uuid, jsonb, jsonb, text, text, text, text
) TO service_role;
