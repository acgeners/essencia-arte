-- Edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4 a §5.8):
-- o registro das chamadas ao provedor e a cota mensal, no banco, sob trava.
--
-- Só o servidor usa: a rota da ferramenta confere a administração (requireAdmin,
-- aal2) e chama as funções com a service role, passando a conta. A tabela tem RLS
-- sem nenhuma política e fica revogada para anon e authenticated, e as funções só
-- executam com a service role: o navegador não lê o registro, não grava custo nem
-- estado e não fura a cota pela API do banco (§5.7, ponto 2).
--
-- Uma linha por chamada (ao provedor real ou ao simulado). Não guarda imagens, o
-- texto do pedido nem as instruções adicionais: só se houve instruções
-- (com_instrucoes, §5.8). Guarda a impressão digital (SHA-256) do resultado, para
-- reconhecer a imagem gerada quando o produto é salvo, e depois o caminho dela no
-- Storage (products/ia-<uuid>.<ext>, §5.7, ponto 4).
--
-- A conta do mês segue o fuso da loja (America/Sao_Paulo) e vale por ferramenta:
--   - gerações: todas as linhas do mês, menos as sem cobrança (credencial recusada
--     ou conexão que nem chegou a ser feita);
--   - dólares: o custo real das concluídas que trouxeram o uso; o valor reservado
--     de todas as outras (reservadas, incertas, recusadas e concluídas sem uso).
--     Assim, uma chamada sem resposta pesa o pior caso, nunca menos.
-- Os limites e a reserva vêm do código (src/lib/ia/fotos/custos.ts), que os testa
-- contra o pior caso; aqui só se confere que estão numa faixa plausível.
--
-- Esta migration só acrescenta: o app anterior não usa nada daqui (o piso de
-- reversão não muda). Reversão: supabase/rollbacks/20261229000000_edicao_de_fotos_ia_down.sql.

CREATE TABLE public.ia_chamadas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ferramenta text NOT NULL CHECK (ferramenta IN ('fotos')),
  -- A conta de administração que pediu (auth.users). Sem chave estrangeira: o
  -- registro de custos fica, mesmo que a conta seja removida.
  conta uuid NOT NULL,
  produto uuid REFERENCES public.products(id) ON DELETE SET NULL,
  -- A chave de idempotência do clique: o mesmo pedido não sai duas vezes.
  chave uuid NOT NULL UNIQUE,
  modelo text NOT NULL CHECK (length(modelo) BETWEEN 1 AND 80),
  modo text NOT NULL CHECK (modo IN ('aprimorar', 'estudio', 'decorativo')),
  paleta text CHECK (paleta IN ('offwhite', 'branco', 'rosa', 'lavanda')),
  presets_versao text NOT NULL CHECK (length(presets_versao) BETWEEN 1 AND 20),
  com_instrucoes boolean NOT NULL DEFAULT false,
  estado text NOT NULL DEFAULT 'reservada'
    CHECK (estado IN ('reservada', 'concluida', 'recusada', 'incerta', 'sem_cobranca')),
  custo_reservado numeric(10, 4) NOT NULL CHECK (custo_reservado > 0 AND custo_reservado <= 1),
  custo_real numeric(12, 6) CHECK (custo_real >= 0),
  uso jsonb CHECK (uso IS NULL OR jsonb_typeof(uso) = 'object'),
  -- O id do pedido no provedor e o código do erro (nunca a mensagem inteira).
  pedido text CHECK (length(pedido) <= 120),
  erro text CHECK (length(erro) <= 120),
  resultado_sha256 text CHECK (resultado_sha256 ~ '^[0-9a-f]{64}$'),
  caminho text UNIQUE CHECK (caminho ~ '^products/ia-[^/?#]+$'),
  criada_em timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz,
  -- Preenchida à mão (SQL do dono do banco) depois de conferir uma chamada que custou
  -- mais que a reserva: até lá, a ferramenta não reserva outra (§5.7, ponto 1).
  revisada_em timestamptz,
  CHECK (estado <> 'concluida' OR resultado_sha256 IS NOT NULL),
  CHECK ((modo = 'aprimorar') = (paleta IS NULL))
);
CREATE INDEX ia_chamadas_mes ON public.ia_chamadas (ferramenta, criada_em);
CREATE INDEX ia_chamadas_impressao ON public.ia_chamadas (conta, resultado_sha256) WHERE resultado_sha256 IS NOT NULL;

ALTER TABLE public.ia_chamadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_chamadas FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.ia_chamadas_id_seq FROM anon, authenticated;

-- O início do mês corrente no fuso da loja.
CREATE FUNCTION public.ia_inicio_do_mes()
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
$$;
REVOKE ALL ON FUNCTION public.ia_inicio_do_mes() FROM PUBLIC, anon, authenticated, service_role;

-- As contas do mês de uma ferramenta: gerações, o comprometido em dólares, se há uma
-- geração em andamento e se há uma chamada acima da reserva sem revisão. Uma reserva
-- parada há mais de 10 minutos não está "em andamento" (vira incerta na próxima
-- reserva), mas continua pesando o valor reservado.
CREATE FUNCTION public.ia_resumo_do_mes(p_ferramenta text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'geracoes', count(*) FILTER (WHERE c.criada_em >= public.ia_inicio_do_mes() AND c.estado <> 'sem_cobranca'),
    'comprometido', coalesce(sum(
        CASE WHEN c.estado = 'sem_cobranca' THEN 0
             WHEN c.estado = 'concluida' AND c.custo_real IS NOT NULL THEN c.custo_real
             ELSE c.custo_reservado END
      ) FILTER (WHERE c.criada_em >= public.ia_inicio_do_mes()), 0),
    'em_andamento', coalesce(bool_or(c.estado = 'reservada' AND c.criada_em >= now() - interval '10 minutes'), false),
    'revisao_pendente', coalesce(bool_or(c.custo_real > c.custo_reservado AND c.revisada_em IS NULL), false))
  FROM public.ia_chamadas c
  WHERE c.ferramenta = p_ferramenta
$$;
REVOKE ALL ON FUNCTION public.ia_resumo_do_mes(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_resumo_do_mes(text) TO service_role;

-- Reserva uma chamada antes do envio ao provedor, sob a trava da ferramenta:
--   - as reservas paradas há mais de 10 minutos (o servidor parou no meio; a função
--     da Vercel não passa de 300 s) viram incertas e passam a pesar o pior caso;
--   - a mesma chave de idempotência não sai duas vezes;
--   - uma chamada acima da reserva, sem revisão, pausa a ferramenta;
--   - uma geração por vez na loja (cobre duas abas, duas contas e o clique duplo);
--   - a cota do mês: em número e em dólares (o comprometido somado à reserva nova).
-- Devolve {"ok": true, "id": n} ou {"ok": false, "motivo": ...}; nada é gravado na recusa.
CREATE FUNCTION public.ia_reservar(
  p_ferramenta text,
  p_conta uuid,
  p_produto uuid,
  p_chave uuid,
  p_modelo text,
  p_modo text,
  p_paleta text,
  p_presets_versao text,
  p_com_instrucoes boolean,
  p_reserva numeric,
  p_limite_dolares numeric,
  p_limite_geracoes integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_resumo jsonb;
  v_id bigint;
BEGIN
  IF p_ferramenta IS NULL OR p_conta IS NULL OR p_chave IS NULL OR p_com_instrucoes IS NULL THEN
    RAISE EXCEPTION 'Reserva sem ferramenta, conta, chave ou instruções' USING ERRCODE = '22023';
  END IF;
  IF p_reserva IS NULL OR p_reserva <= 0 OR p_reserva > 1
     OR p_limite_dolares IS NULL OR p_limite_dolares <= 0 OR p_limite_dolares > 100
     OR p_limite_geracoes IS NULL OR p_limite_geracoes < 1 OR p_limite_geracoes > 1000 THEN
    RAISE EXCEPTION 'Reserva ou limites fora da faixa' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('ia_chamadas:' || p_ferramenta, 0));

  UPDATE public.ia_chamadas
     SET estado = 'incerta', erro = 'expirada', concluida_em = now()
   WHERE ferramenta = p_ferramenta AND estado = 'reservada' AND criada_em < now() - interval '10 minutes';

  IF EXISTS (SELECT 1 FROM public.ia_chamadas WHERE chave = p_chave) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'repetida');
  END IF;

  v_resumo := public.ia_resumo_do_mes(p_ferramenta);
  IF (v_resumo->>'revisao_pendente')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'revisao');
  END IF;
  IF (v_resumo->>'em_andamento')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'em_andamento');
  END IF;
  IF (v_resumo->>'geracoes')::integer + 1 > p_limite_geracoes THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'cota_geracoes');
  END IF;
  IF (v_resumo->>'comprometido')::numeric + p_reserva > p_limite_dolares THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'cota_dolares');
  END IF;

  INSERT INTO public.ia_chamadas (ferramenta, conta, produto, chave, modelo, modo, paleta, presets_versao, com_instrucoes, custo_reservado)
  VALUES (p_ferramenta, p_conta, p_produto, p_chave, p_modelo, p_modo, p_paleta, p_presets_versao, p_com_instrucoes, p_reserva)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$$;
REVOKE ALL ON FUNCTION public.ia_reservar(text, uuid, uuid, uuid, text, text, text, text, boolean, numeric, numeric, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_reservar(text, uuid, uuid, uuid, text, text, text, text, boolean, numeric, numeric, integer)
  TO service_role;

-- Conclui uma reserva: só a conta que reservou, e só de "reservada" para um estado
-- final. Na concluída, grava o uso, o custo real (calculado no servidor pelos preços
-- do código, a partir do uso que o provedor devolveu) e a impressão digital do
-- resultado. Um custo real acima da reserva fica gravado e pausa a ferramenta até a
-- revisão (ia_reservar). Devolve se concluiu.
CREATE FUNCTION public.ia_concluir(
  p_id bigint,
  p_conta uuid,
  p_estado text,
  p_custo_real numeric,
  p_uso jsonb,
  p_pedido text,
  p_erro text,
  p_sha256 text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_estado IS NULL OR p_estado NOT IN ('concluida', 'recusada', 'incerta', 'sem_cobranca') THEN
    RAISE EXCEPTION 'Estado final inválido' USING ERRCODE = '22023';
  END IF;
  IF p_estado = 'concluida' AND p_sha256 IS NULL THEN
    RAISE EXCEPTION 'Geração concluída sem a impressão digital do resultado' USING ERRCODE = '22023';
  END IF;
  UPDATE public.ia_chamadas
     SET estado = p_estado,
         custo_real = CASE WHEN p_estado = 'concluida' THEN p_custo_real END,
         uso = CASE WHEN p_estado = 'concluida' THEN p_uso END,
         pedido = left(p_pedido, 120),
         erro = left(p_erro, 120),
         resultado_sha256 = CASE WHEN p_estado = 'concluida' THEN p_sha256 END,
         concluida_em = now()
   WHERE id = p_id AND conta = p_conta AND estado = 'reservada';
  RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION public.ia_concluir(bigint, uuid, text, numeric, jsonb, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_concluir(bigint, uuid, text, numeric, jsonb, text, text, text) TO service_role;

-- Ao salvar o produto: das impressões digitais dos arquivos novos, as que são de
-- gerações concluídas da mesma conta. Só essas recebem o caminho products/ia-...
CREATE FUNCTION public.ia_impressoes_conhecidas(p_conta uuid, p_sha256 text[])
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(DISTINCT c.resultado_sha256), '{}'::text[])
    FROM public.ia_chamadas c
   WHERE c.conta = p_conta AND c.estado = 'concluida' AND c.resultado_sha256 = ANY (p_sha256)
$$;
REVOKE ALL ON FUNCTION public.ia_impressoes_conhecidas(uuid, text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_impressoes_conhecidas(uuid, text[]) TO service_role;

-- Depois da gravação do produto: liga o arquivo salvo à geração (a mais recente da
-- conta com aquela impressão digital e ainda sem caminho). Devolve se ligou.
CREATE FUNCTION public.ia_registrar_caminho(p_conta uuid, p_sha256 text, p_caminho text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.ia_chamadas
     SET caminho = p_caminho
   WHERE id = (SELECT c.id FROM public.ia_chamadas c
                WHERE c.conta = p_conta AND c.resultado_sha256 = p_sha256 AND c.estado = 'concluida' AND c.caminho IS NULL
                ORDER BY c.id DESC
                LIMIT 1);
  RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION public.ia_registrar_caminho(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_registrar_caminho(uuid, text, text) TO service_role;
