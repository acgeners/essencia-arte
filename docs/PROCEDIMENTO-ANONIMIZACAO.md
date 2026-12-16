# Procedimento: anonimização seletiva dos dados de produção (RV-42)

> **Situação:** **concluído.** Executado em produção em 2026-12-16, às 01:57:20 UTC, com autorização. No mesmo dia, a Ana e os revisores deram o bloco por concluído (PR #68 mesclado, `e38504c`). Antes da execução, o procedimento foi revisado (§3a) e ensaiado de novo no local (10/10). Resultado na §5. **Os limites da §6 continuam valendo.**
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

## 3a. Revisão antes da execução (condições dos revisores, 2026-12-16)

| Condição | Antes (md5 `8a7536f2…`) | Depois (md5 `6a2ff63c…`) |
|---|---|---|
| Pré-condições antes de qualquer alteração no Auth | Só o passo 2 conferia o perfil; o passo 1 já teria rodado | Uma conferência **só de leitura**, com todas as condições do passo 2 (menos a do passo 1), roda antes do Auth. Se algo diferir, nada é alterado |
| Identificar a conta de cliente sem ambiguidade | A única conta sem o papel "admin" | O mesmo, exigindo exatamente 3 contas e 2 de administração, sem ler e-mails. Uma segunda conta sem "admin" faz a operação parar antes do Auth (ensaiado) |
| Retomada segura se o Auth mudar e o banco falhar | Rodar de novo refaria o passo 1 | O script reconhece o estado "Auth já neutralizado e pedidos originais" e roda **só o passo 2**. A transação do banco é tudo ou nada (ensaiado: falha por concorrência, depois retomada) |
| Alterações concorrentes | Nada impedia gravações entre as duas impressões digitais | O passo 2 trava contra gravação (`SHARE ROW EXCLUSIVE`) as tabelas da impressão digital e as linhas das contas (`FOR UPDATE`) até o fim; espera no máximo 5 s e desiste sem mudar nada |
| Revisar o caminho de produção, sem contornar bloqueios | Desligado | Escrito e revisado antes de usar. Ele usa a mesma função `executar` do ensaio; só roda com o md5 do SQL como confirmação e com um backup completo da última hora; não imprime identificadores, e-mails nem chaves. Na etapa anterior, o classificador de segurança bloqueou uma chamada a esse caminho, e ela não foi contornada |
| Mensagens para o endereço antigo | Não avaliado | Conferido na configuração do Auth de produção: os avisos de troca de senha e de e-mail estão **desligados**. A mudança pela API administrativa com `email_confirm` não pede confirmação por e-mail |

## 4. Ensaio local (2026-12-16) [F]

Cenário com o perfil exato da produção, todo fictício:
- 2 contas de administração e 1 de cliente com sessão aberta;
- 14 pedidos cancelados, 15 itens, 3 nomes, 4 e-mails, 3 observações, 2 endereços e 1 PIX.

O SQL é **o mesmo** da produção (md5 abaixo). Primeira versão: 9 de 9. **Versão revisada (§3a): 10 de 10**, com os cenários novos abaixo.

| Verificação | Resultado |
|---|---|
| Perfil diferente (uma segunda conta sem "admin") | Recusado nas pré-condições, **antes do Auth**; nada muda |
| Gravação concorrente segurando os pedidos | O passo 2 desiste pela trava (5 s); banco intacto; Auth já neutralizado (estado "retomar") |
| Retomada | Pula o passo 1 e conclui o passo 2 |
| Passo 2 sem o passo 1 (só o SQL) | Recusado pela trava, nada muda |
| Passo 1 | E-mail fictício, bloqueio por 100 anos |
| Passo 2 | 14 pedidos anonimizados, 3 nomes trocados, PIX mantido, impressão digital igual |
| Entrar com a conta neutralizada (e-mail antigo ou novo) | HTTP 400 |
| Renovar a sessão antiga | HTTP 400 |
| Token de acesso antigo | Auth: 403 (sessão encerrada). API do banco: gravação recusada pela trava da demonstração (EA008) |
| Contas de administração | Entram normalmente (200/200) |
| Conta de cliente | Existe, sem dado pessoal |
| Rodar de novo | Recusado ("já anonimizado") |

**Limite conhecido [F]:** um token de acesso já emitido continua aceito pela API do banco até expirar (até 1 hora), só para ler os próprios dados; gravar é recusado pela trava. Na produção, a conta de cliente não tem sessão nem token, então isso não se aplica.

## 5. Execução em produção (2026-12-16) [F]

1. **Backup completo** `completo-producao-2026-12-16-01-52-55-f6b9` (49 tabelas, 424 linhas) e **linha de base**.
2. **Restauração da estrutura: 19/19.** A primeira rodada deu 17 de 18: a conferência "cliente altera o próprio cadastro" era anterior ao SEC-19. Na restauração só da estrutura, a configuração da loja vem vazia, e a trava recusa ("na dúvida, recusa"). **Era a ferramenta, não o backup.** A conferência foi corrigida (`scripts/backup-restaurar-local.mjs`): a permissão por coluna é conferida com a loja comum, e uma verificação nova confere a trava do SEC-19 restaurada. 19 de 19.
3. **Pré-condições** (só leitura): perfil exato; conta de cliente identificada pelo papel; estado "novo".
4. **Passo 1 (Auth):** HTTP 200; e-mail fictício; bloqueio confirmado.
5. **Passo 2 (SQL)**, às 01:57:20 UTC: 14 pedidos com nome de teste, 3 nomes de item trocados, PIX mantido (coerente pela `pix_confere`), impressão digital igual antes e depois.
6. **Conferência final** (só leitura):

| Verificação | Resultado |
|---|---|
| Conta de cliente | Bloqueada até 2126 (pelo banco e pela API administrativa do Auth); e-mail `@example.invalid`; metadados só com `full_name` e `email_verified`; identidade sem telefone; 0 sessões; 0 tokens ativos. **Não excluída** |
| Contas de administração | 2, nenhuma bloqueada; perfis preservados (dentro da impressão digital) |
| Pedidos | Nenhum nome, telefone, e-mail ou observação real; 2 endereços fictícios; 14 pedidos, todos ainda cancelados |
| Registros financeiros | Livro e confirmações vazios, como antes; PIX e hashes iguais |
| Linha de base | Só o conteúdo de `orders`, `order_items`, `customers` e das contas do Auth mudou; **nada na estrutura** |
| Loja | Conferências sem escrita: 11/11 (demonstração, acompanhamento, montagem, conta, imagens, só ações permitidas) |
| Advisors | Iguais (22 e 36) |

## 6. Limites registrados

- **Entrada real não testada em produção:** a senha nova é aleatória e ninguém a conhece. O bloqueio foi confirmado pelo banco e pela API administrativa do Auth, e o comportamento (entrada e renovação recusadas, token antigo recusado pelo Auth) foi provado no ensaio.
- **Token já emitido:** continuaria lendo os próprios dados pela API do banco até expirar (até 1 hora). Na produção, a conta não tinha sessão nem token.
- **Mantidos por decisão:** o PIX gravado (com a chave da loja) e o `conteudo_hash` do pedido de teste, que é um sha256 dos dados de contato originais. Também os backups anteriores à operação, com os dados originais, protegidos (700/600) em `../backups`.
- **Prazo de guarda desses backups:** não definido (decisão 5 da [proposta](PROPOSTA-CORRECOES-REQUISITOS.md), §5). Eles ficam protegidos até a Ana decidir. Nada foi apagado.
- **Fora do alcance:** registros de acesso da hospedagem e do Supabase, que não são lidos daqui.
- **A retomada só avança:** se o Auth fosse neutralizado e o banco falhasse, o caminho seria concluir o passo 2. Reverter o e-mail original não é possível sem lê-lo, e isso nunca foi feito.

## Anexo: o SQL do passo 2, versão executada (md5 `6a2ff63c1616f35ca29bc82a758859f9`)

```sql
SELECT set_config('lock_timeout', '5s', true);
-- Nenhuma gravação concorrente nas tabelas da impressão digital até o fim (leituras continuam).
LOCK TABLE public.orders, public.order_items, public.order_item_extras, public.customers, public.customer_addresses,
  public.inventory, public.products, public.options, public.movimentos_do_pedido, public.confirmacoes_do_pedido,
  public.livro_financeiro IN SHARE ROW EXCLUSIVE MODE;
DO $anon$
DECLARE
  v_cliente uuid;
  v_email text;
  v_antes text;
  v_depois text;
BEGIN
  -- As três contas ficam travadas até o fim (nenhuma alteração concorrente no Auth).
  PERFORM 1 FROM auth.users FOR UPDATE;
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
