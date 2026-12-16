# Procedimento: anonimização seletiva dos dados de produção (RV-42)

> **Situação:** preparado e ensaiado no local em 2026-12-16 (9/9). **Não executado em produção:** a execução depende de autorização específica.
>
> Marcação: **[F]** fato · **[I]** inferência · **[R]** recomendação.

## 1. Decisões da Ana (2026-12-15)

1. Preservar integralmente as duas contas de administração.
2. Anonimizar os dados pessoais dos pedidos de teste.
3. Neutralizar e bloquear a conta de cliente, sem excluí-la.
4. Preservar o PIX, os hashes e os registros financeiros.
5. Manter os backups protegidos.

## 2. O que há na produção (só por contagem, sem ler valores) [F]

| Onde | O que | O que muda |
|---|---|---|
| `orders` (14, todos cancelados) | Nome e telefone em 14, e-mail em 4, observação em 3, endereço em 2 | Nome "Cliente de teste NN", telefone fictício, e-mail `@example.invalid` (só onde havia), observação apagada, endereço fictício válido (CEP e UF no formato) |
| `order_items` (15) | Nome personalizado em 3 | "Nome Exemplo" |
| `customers` (3) | Perfil da conta de cliente (nome e telefone) | Só o da conta de cliente: "Conta neutralizada", sem telefone, e-mail fictício. Os 2 de administração ficam |
| `auth.users` (3: 2 de administração, 1 de cliente) | E-mail, senha e metadados (`phone`, `full_name`) da conta de cliente | Passo 1 pela API administrativa do Auth: e-mail `conta-neutralizada-<8 caracteres do id>@example.invalid`, senha aleatória que ninguém guarda, bloqueio por 100 anos. Passo 2: metadados sem telefone. Nada é excluído |
| `auth.identities` | E-mail da identidade da conta de cliente | O e-mail fictício |
| `auth.sessions` e `auth.refresh_tokens` | A conta de cliente tem 0 sessões | Encerradas, se houver |
| PIX gravado e `conteudo_hash` (1 pedido) | Chave, nome e cidade da loja; sha256 do conteúdo | **Mantidos** (decisão 4) |
| Livro, confirmações, origens, recusas | 0 linhas | Nada |
| Backups em `../backups` (700/600) | Têm os dados originais | **Mantidos e protegidos** (decisão 5) |

## 3. Como [F]

**Dois passos, nesta ordem:**
1. **Auth**, pela API administrativa (o caminho suportado pelo Supabase): e-mail, senha, metadados e bloqueio da conta de cliente.
2. **SQL**, um comando só, numa transação implícita (tudo ou nada), pela Management API, com o papel `postgres`. Ele:
   - confere o perfil (a trava);
   - anonimiza;
   - encerra as sessões;
   - compara a **impressão digital** do que deve ficar igual, antes e depois.

**A trava do passo 2 recusa sem mudar nada se:**
- já houver pedido anonimizado;
- o perfil for outro (contas, pedidos, itens, campos pessoais, PIX, endereços, livro e confirmações);
- o passo 1 não estiver feito (e-mail fictício e bloqueio);
- a loja não estiver em modo demonstração.

**Impressão digital (tem de ser igual antes e depois):**
- pedidos: identificadores, código, status, valores, cliente, reservas, PIX, hashes e devolução;
- itens: tudo menos o nome personalizado;
- adicionais;
- perfis e contas de administração: e-mail, senha, metadados e bloqueio;
- tamanho das tabelas financeiras e do catálogo;
- estoque.

**Nenhum gatilho de guarda é desligado.** Os de status, do registro da compra, das linhas e da devolução não disparam para as colunas de contato. Isso foi conferido no código e confirmado no ensaio.

**Senha da conta de cliente:** 32 bytes aleatórios, nunca impressos nem guardados. Ninguém a conhece.

## 4. Ensaio local (2026-12-16) [F]

Cenário com o perfil exato da produção, todo fictício:
- 2 contas de administração e 1 de cliente com sessão aberta;
- 14 pedidos cancelados, 15 itens, 3 nomes, 4 e-mails, 3 observações, 2 endereços e 1 PIX.

O SQL é **o mesmo** da produção (md5 abaixo). Resultado: **9 de 9.**

| Verificação | Resultado |
|---|---|
| Passo 2 sem o passo 1 | Recusado pela trava, nada muda |
| Passo 1 | E-mail fictício, bloqueio por 100 anos |
| Passo 2 | 14 pedidos anonimizados, 3 nomes trocados, PIX mantido, impressão digital igual |
| Entrar com a conta neutralizada (e-mail antigo ou novo) | HTTP 400 |
| Renovar a sessão antiga | HTTP 400 |
| Token de acesso antigo | Auth: 403 (sessão encerrada). API do banco: gravação recusada pela trava da demonstração (EA008) |
| Contas de administração | Entram normalmente (200/200) |
| Conta de cliente | Existe, sem dado pessoal |
| Rodar de novo | Recusado ("já anonimizado") |

**Limite conhecido [F]:** um token de acesso já emitido continua aceito pela API do banco até expirar (até 1 hora), só para ler os próprios dados; gravar é recusado pela trava. Na produção, a conta de cliente não tem sessão nem token, então isso não se aplica.

## 5. Execução em produção (depende de autorização específica)

1. Backup completo, conferência da restauração e linha de base.
2. Leitura sem escrita: o perfil de contas (1 de cliente e 2 de administração), sem imprimir identificadores nem e-mails.
3. Passo 1 (Auth), com a chave da service role do `.env.local`, sem imprimi-la.
4. Passo 2 (SQL), o texto do anexo, md5 `8a7536f23c7c7ed16346816f86575d82`.
5. Linha de base: só o conteúdo dos dados muda, nada na estrutura.
6. Leitura sem escrita: conta de cliente bloqueada e sem sessões; nomes de teste em 14 pedidos.
7. Conferência da loja sem escrita.

**[F] O script de execução** fica fora do repositório, como os das migrations. O caminho de produção dele está **desligado** nesta etapa. A ligação final com a produção usa o mesmo SQL (md5) e a mesma função do passo 1 do ensaio, e será escrita e revisada na etapa de execução.

## Anexo: o SQL do passo 2 (md5 `8a7536f23c7c7ed16346816f86575d82`)

```sql
SELECT set_config('lock_timeout', '5s', true);
DO $anon$
DECLARE
  v_cliente uuid;
  v_email text;
  v_antes text;
  v_depois text;
BEGIN
  -- Trava: nada anonimizado antes, e o perfil da produção.
  IF EXISTS (SELECT 1 FROM public.orders WHERE customer_name LIKE 'Cliente de teste %') THEN
    RAISE EXCEPTION 'trava: os pedidos já foram anonimizados';
  END IF;
  IF (SELECT count(*) FROM auth.users) <> 3
     OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'role' = 'admin') <> 2 THEN
    RAISE EXCEPTION 'trava: contas diferentes do esperado';
  END IF;
  SELECT id INTO STRICT v_cliente FROM auth.users WHERE coalesce(raw_app_meta_data->>'role', '') <> 'admin';
  v_email := 'conta-neutralizada-' || left(v_cliente::text, 8) || '@example.invalid';
  IF (SELECT email FROM auth.users WHERE id = v_cliente) IS DISTINCT FROM v_email
     OR coalesce((SELECT banned_until FROM auth.users WHERE id = v_cliente), '-infinity') < now() + interval '50 years' THEN
    RAISE EXCEPTION 'trava: a conta de cliente ainda não foi neutralizada no Auth (passo 1)';
  END IF;
  IF (SELECT count(*) FROM public.orders) <> 14
     OR EXISTS (SELECT 1 FROM public.orders WHERE status <> 'cancelled')
     OR (SELECT count(*) FROM public.order_items) <> 15
     OR (SELECT count(*) FROM public.order_items WHERE nullif(btrim(personalization_name), '') IS NOT NULL) <> 3
     OR (SELECT count(*) FROM public.orders WHERE nullif(btrim(customer_email), '') IS NOT NULL) <> 4
     OR (SELECT count(*) FROM public.orders WHERE nullif(btrim(customer_notes), '') IS NOT NULL) <> 3
     OR (SELECT count(*) FROM public.orders WHERE shipping_street IS NOT NULL OR shipping_zip_code IS NOT NULL) <> 2
     OR (SELECT count(*) FROM public.orders WHERE pix_copia_e_cola IS NOT NULL) <> 1
     OR (SELECT count(*) FROM public.customer_addresses) <> 0
     OR (SELECT count(*) FROM public.movimentos_do_pedido) <> 0
     OR (SELECT count(*) FROM public.confirmacoes_do_pedido) <> 0 THEN
    RAISE EXCEPTION 'trava: pedidos, itens ou registros diferentes do perfil esperado';
  END IF;
  IF (SELECT modo_demonstracao FROM public.configuracao_loja) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'trava: a loja precisa estar em modo demonstração';
  END IF;

  v_antes := md5(concat_ws('#',
  (SELECT string_agg(concat_ws('|', id, code, status, subtotal, shipping_cost, total, deposit, balance, created_at, customer_id,
     estoque_reservado::text, conteudo_hash, pix_copia_e_cola, pix_txid, devolucao_estoque::text), ';' ORDER BY id) FROM public.orders),
  (SELECT string_agg(concat_ws('|', id, order_id, product_id, primary_color_id, secondary_color_id, glitter_id, tassel_color_id,
     packaging_id, shipping_id, price, linha_hash), ';' ORDER BY id) FROM public.order_items),
  (SELECT string_agg(t::text, ';' ORDER BY t::text) FROM public.order_item_extras t),
  (SELECT string_agg(concat_ws('|', c.id, c.full_name, c.email, c.phone), ';' ORDER BY c.id) FROM public.customers c
     JOIN auth.users u ON u.id = c.id WHERE u.raw_app_meta_data->>'role' = 'admin'),
  (SELECT string_agg(concat_ws('|', id, email, encrypted_password, raw_app_meta_data::text, raw_user_meta_data::text, banned_until), ';' ORDER BY id)
     FROM auth.users WHERE raw_app_meta_data->>'role' = 'admin'),
  (SELECT count(*) FROM public.movimentos_do_pedido), (SELECT count(*) FROM public.confirmacoes_do_pedido),
  (SELECT count(*) FROM public.livro_financeiro), (SELECT count(*) FROM public.products), (SELECT count(*) FROM public.options),
  (SELECT string_agg(option_id || '=' || quantity, ';' ORDER BY option_id) FROM public.inventory)));

  -- Pedidos: contato e endereço fictícios, numerados pela data (o resto fica).
  WITH n AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS i FROM public.orders)
  UPDATE public.orders o SET
    customer_name = 'Cliente de teste ' || lpad(n.i::text, 2, '0'),
    customer_phone = '1190000' || lpad(n.i::text, 4, '0'),
    customer_email = CASE WHEN nullif(btrim(o.customer_email), '') IS NULL THEN NULL ELSE 'cliente-teste-' || lpad(n.i::text, 2, '0') || '@example.invalid' END,
    customer_notes = NULL,
    shipping_street = CASE WHEN o.shipping_street IS NULL THEN NULL ELSE 'Rua de Demonstração' END,
    shipping_number = CASE WHEN o.shipping_number IS NULL THEN NULL ELSE '100' END,
    shipping_complement = NULL,
    shipping_district = CASE WHEN o.shipping_district IS NULL THEN NULL ELSE 'Centro' END,
    shipping_city = CASE WHEN o.shipping_city IS NULL THEN NULL ELSE 'São Paulo' END,
    shipping_state = CASE WHEN o.shipping_state IS NULL THEN NULL ELSE 'SP' END,
    shipping_zip_code = CASE WHEN o.shipping_zip_code IS NULL THEN NULL ELSE '01001000' END
  FROM n WHERE n.id = o.id;

  UPDATE public.order_items SET personalization_name = 'Nome Exemplo'
   WHERE nullif(btrim(personalization_name), '') IS NOT NULL;

  -- Conta de cliente: perfil, metadados e sessões (o e-mail, a senha e o bloqueio vieram do passo 1).
  UPDATE public.customers SET full_name = 'Conta neutralizada', phone = NULL, email = v_email, updated_at = now() WHERE id = v_cliente;
  UPDATE auth.users SET raw_user_meta_data = (coalesce(raw_user_meta_data, '{}') - 'phone' - 'name') || jsonb_build_object('full_name', 'Conta neutralizada'),
    phone = NULL, updated_at = now()
   WHERE id = v_cliente;
  UPDATE auth.identities SET identity_data = (identity_data - 'phone' - 'name' - 'full_name') || jsonb_build_object('email', v_email)
   WHERE user_id = v_cliente;
  DELETE FROM auth.refresh_tokens WHERE user_id = v_cliente::text;
  DELETE FROM auth.sessions WHERE user_id = v_cliente;

  v_depois := md5(concat_ws('#',
  (SELECT string_agg(concat_ws('|', id, code, status, subtotal, shipping_cost, total, deposit, balance, created_at, customer_id,
     estoque_reservado::text, conteudo_hash, pix_copia_e_cola, pix_txid, devolucao_estoque::text), ';' ORDER BY id) FROM public.orders),
  (SELECT string_agg(concat_ws('|', id, order_id, product_id, primary_color_id, secondary_color_id, glitter_id, tassel_color_id,
     packaging_id, shipping_id, price, linha_hash), ';' ORDER BY id) FROM public.order_items),
  (SELECT string_agg(t::text, ';' ORDER BY t::text) FROM public.order_item_extras t),
  (SELECT string_agg(concat_ws('|', c.id, c.full_name, c.email, c.phone), ';' ORDER BY c.id) FROM public.customers c
     JOIN auth.users u ON u.id = c.id WHERE u.raw_app_meta_data->>'role' = 'admin'),
  (SELECT string_agg(concat_ws('|', id, email, encrypted_password, raw_app_meta_data::text, raw_user_meta_data::text, banned_until), ';' ORDER BY id)
     FROM auth.users WHERE raw_app_meta_data->>'role' = 'admin'),
  (SELECT count(*) FROM public.movimentos_do_pedido), (SELECT count(*) FROM public.confirmacoes_do_pedido),
  (SELECT count(*) FROM public.livro_financeiro), (SELECT count(*) FROM public.products), (SELECT count(*) FROM public.options),
  (SELECT string_agg(option_id || '=' || quantity, ';' ORDER BY option_id) FROM public.inventory)));
  IF v_depois IS DISTINCT FROM v_antes THEN
    RAISE EXCEPTION 'trava: mudou algo que devia ficar igual (impressão digital)';
  END IF;
  -- Nada pessoal sobrou nas colunas tratadas.
  IF EXISTS (SELECT 1 FROM public.orders WHERE customer_name NOT LIKE 'Cliente de teste %' OR customer_notes IS NOT NULL
               OR (customer_email IS NOT NULL AND customer_email NOT LIKE '%@example.invalid'))
     OR EXISTS (SELECT 1 FROM public.order_items WHERE personalization_name IS NOT NULL AND personalization_name <> 'Nome Exemplo')
     OR (SELECT raw_user_meta_data ? 'phone' FROM auth.users WHERE id = v_cliente)
     OR EXISTS (SELECT 1 FROM auth.sessions WHERE user_id = v_cliente) THEN
    RAISE EXCEPTION 'trava: sobrou dado pessoal ou sessão';
  END IF;
  PERFORM set_config('essencia.anonimizacao', v_antes, true);
END
$anon$;
SELECT json_build_object('anonimizada', true, 'impressao_preservada', current_setting('essencia.anonimizacao', true),
  'pedidos', (SELECT count(*) FROM public.orders), 'com_nome_de_teste', (SELECT count(*) FROM public.orders WHERE customer_name LIKE 'Cliente de teste %'),
  'itens_com_nome', (SELECT count(*) FROM public.order_items WHERE personalization_name IS NOT NULL),
  'com_pix', (SELECT count(*) FROM public.orders WHERE pix_copia_e_cola IS NOT NULL),
  'contas', (SELECT count(*) FROM auth.users), 'bloqueadas', (SELECT count(*) FROM auth.users WHERE banned_until > now()),
  'sessoes_bloqueadas', (SELECT count(*) FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id WHERE u.banned_until > now()),
  'horario', clock_timestamp()) AS r;
```
