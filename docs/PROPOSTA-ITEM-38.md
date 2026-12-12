# Proposta técnica — item 38: robustez do checkout

**Status:** proposta para revisão (2026-12-12). Nada foi implementado.
**Base:** `main` em `8dfed7d`, produção com o item 37.
**Cobre:** COE-19, COE-21, COE-22, COE-23, COE-24 e COE-25, mais o risco de travamento mútuo (40P01) que ficou do item 37.

Convenção: **[F]** fato verificado (código, banco de produção só por leitura, documento oficial), **[I]** inferência, **[R]** recomendação.

---

## Resumo

Toda tentativa de compra ganha um **identificador privado**, gerado no navegador e guardado nele, que o banco torna único. Repetir a mesma tentativa devolve o mesmo pedido: depois de um clique duplo, de uma falha de rede ou de recarregar a página, ninguém cria um segundo pedido nem faz uma segunda baixa. Isso também permite **repetir com segurança** uma chamada que falhou por motivo passageiro.

**O pedido guarda o próprio PIX.** O copia-e-cola é montado e validado no servidor **antes** de baixar o estoque, com o código do pedido como txid, e é gravado na mesma transação da criação. Assim, o que se paga não muda depois, mesmo que a configuração mude.

**A sacola perde só as peças compradas, no momento em que o pedido é criado.** A tela de pagamento passa a ser recuperável no mesmo aparelho: ao fechar a gaveta, recarregar a página ou voltar do app do banco. O status real é consultado antes de mostrar o QR de novo.

**Criação e cancelamento travam o estoque na mesma ordem.** As quantidades são somadas por opção antes da baixa.

**Os cinco bugs documentados são corrigidos** e viram testes de regressão.

Tudo cabe em **um PR e uma migration**. A implantação segue o roteiro do procedimento B: banco primeiro, app em seguida, porque o app no ar continua funcionando com o banco novo.

---

## 1. Avaliação crítica e alternativas

### 1.1 Fatos que orientam o desenho

| | Fato | Onde |
|---|---|---|
| [F] | O pedido feito e o PIX ficam **só no estado do componente** da gaveta. Fechar ou recarregar perde a tela; a sacola só esvazia em "Voltar à loja". | `cart-drawer.tsx` (`placedOrder`, `pixPayload`, `handleFinish`) |
| [F] | `handleSubmit` não tem `try/catch`: uma falha de rede deixa o botão travado em "enviando". | `cart-drawer.tsx` |
| [F] | O `catch` da ação diz "Nada foi gravado" **mesmo quando a falha vem depois do RPC**, na leitura do código. Essa frase pode ser falsa. | `confirmacao/actions.ts` |
| [F] | O PIX é montado **depois** da criação e da baixa, por uma server action pública (`createPixPayload`) que aceita **qualquer valor**. | `confirmacao/actions.ts` |
| [F] | O CRC e os tamanhos são contados em caracteres UTF-16, e não em bytes. A chave não é normalizada (COE-22). | `src/lib/pix.ts` |
| [F] | A criação gera o código no banco e baixa o estoque **unidade a unidade, na ordem dos itens**. O cancelamento trava **por `option_id`**. Ordens diferentes podem levar a um travamento mútuo (40P01). | migration `20261210000000` |
| [F] | `inventory.option_id` é único: há uma linha de estoque por opção. `order_item_extras` tem chave (item, adicional), e é daí que vem o erro genérico do COE-25. | produção, só leitura |
| [F] | `track_order` (público) devolve só código, status, data e nome de um produto, **sem valor**. Entregar o PIX pelo código exporia mais do que hoje. | produção, só leitura |
| [F] | Os itens da sacola têm `id` (UUID) e **nunca são editados**, só adicionados ou removidos. A sacola fica no `localStorage`, sem sincronização entre abas. | `cart-store.ts` |
| [F] | O assistente de compra **sempre** exige a cor principal (passo 2). | `wizard-shell.tsx` (`canProceed`) |
| [F] | Manual de Padrões para Iniciação do Pix, v2.10.0, §2.6.2: o txid de QR estático tem **até 25 caracteres**, só `a-z`, `A-Z` e `0-9`, usa `***` quando ausente e é **retransmitido intacto** para a conciliação. §2.5.1: formatos das chaves (celular `+55DDNNNNNNNNN`, CPF/CNPJ só com dígitos ou CNPJ alfanumérico, chave aleatória com hífens). O CRC usa polinômio 0x1021 com valor inicial 0xFFFF. | manual do BCB |
| [F] | Mesmo manual, nota 26: **"O nome a apresentar ao pagador será necessariamente o nome retornado na consulta ao DICT. O MerchantName será ignorado pelo pagador."** | manual do BCB |
| [I] | Os limites de 25 caracteres para o nome (59) e 15 para a cidade (60) vêm da especificação EMV citada pelo manual, e não do texto dele. O gerador atual já os aplica. | — |

### 1.2 Onde divirjo, ou preciso, das premissas da etapa

1. **"Recuperar o pedido existente mesmo que preço, catálogo ou estoque tenham mudado"** só é possível se **(a)** a busca pela tentativa vier **antes** de validar e recalcular o preço e **(b)** a "vinculação ao conteúdo" **não incluir preços**. Se o resumo do conteúdo incluísse os valores, uma mudança de preço transformaria a repetição de uma tentativa já concluída em "outro conteúdo". [R] O resumo cobre só o que o cliente escolheu (peças, opções, entrega e dados de contato), e a busca vem primeiro.

2. **O código público não deve dar acesso ao pagamento.** Concordo com a cautela da etapa, pelas evidências:
   - [F] hoje o código não revela valor;
   - [I] ele circula na mensagem de WhatsApp e no acompanhamento;
   - [F] não há limite de tentativas (SEC-11, item 39).

   [R] No mesmo aparelho, a recuperação usa o identificador privado. Em outro aparelho, o padrão é a loja reenviar o PIX gravado, copiado do painel. O autoatendimento em outro aparelho fica como **decisão da Ana** (§8).

3. **"Validar a configuração antes de comprometer estoque"** muda uma regra atual. [F] Hoje, sem chave configurada, o pedido é criado e a tela manda combinar o pagamento pelo WhatsApp. Validar antes significa **recusar a compra** com a configuração ausente ou inválida. [R] Recusar, com um aviso no painel para a configuração errada não passar despercebida. Como isso afeta vendas, é **decisão da Ana** (§8).

4. **O identificador não precisa de uma tabela de tentativas.** [I] Uma tentativa só deixa rastro quando vira pedido, porque a criação é atômica: falhou, nada é gravado. [R] Bastam colunas em `orders`. Uma tabela de tentativas (com estados, limpeza e chave estrangeira) seria complexidade sem ganho.

5. **A idempotência tem de estar no banco.** [F] A Vercel roda o servidor em várias instâncias sem memória compartilhada. [R] Um índice único no banco é a única garantia contra duas requisições simultâneas sem infraestrutura nova nem custo. Trava em memória, KV ou fila foram descartadas.

6. **Guardar o PIX pronto, e não os parâmetros.** As alternativas eram regenerar a cada exibição (muda se a configuração mudar, que é exatamente o que a etapa quer evitar) ou guardar chave, nome e cidade e remontar depois (mais colunas e a mesma garantia). [R] Gravar o copia-e-cola final e o txid, imutáveis.

7. **Uma função estendida, e não uma função nova.** [R] Acrescentar parâmetros **com valor padrão** a `create_order_from_cart`, mantendo o retorno `uuid`. Assim o app no ar continua chamando com os 13 parâmetros de hoje durante a janela de implantação, e não é preciso uma segunda migration para apagar uma função antiga.
   - [I] O PostgREST aceita omitir parâmetros com valor padrão. **Isso precisa de teste** com o PostgREST local (§7).
   - Alternativa, se não funcionar: uma função nova mais uma migration de limpeza depois do deploy (duas etapas no banco).

8. **COE-25: recusar, e não deduplicar em silêncio.** [F] A interface alterna o adicional (liga ou desliga), então uma repetição só vem de sacola adulterada ou corrompida. [R] O servidor recusa com uma mensagem clara, e a função do banco também, como defesa extra.

9. **Valor exibido igual ao valor cobrado.** [F] Hoje o servidor recalcula e cobra o valor certo, mas a tela de confirmação mostra a estimativa da sacola. Conciliar a *exibição* da sacola foi adiado (item 14, EF-4). [R] **Sem reabrir o item 14:** o navegador envia o total que mostrou no "Confirmar e pagar". Se o do servidor for diferente, a compra é recusada **antes de baixar o estoque**, com o total novo e um pedido de nova confirmação. A sacola continua sendo uma estimativa até esse momento.

---

## 2. Solução recomendada

```
navegador                                   servidor (server action)                 banco (uma transação)
---------                                   ------------------------                 ---------------------
tentativa = crypto.randomUUID()   ──────▶  1. valida o formato da tentativa
foto da compra (itens, entrega,            2. normaliza o conteúdo; conteudo_hash
cliente, total exibido) gravada            3. busca por sha256(tentativa) ─────────▶ SELECT por tentativa_hash
no localStorage antes do envio                 ├ existe, mesmo conteúdo → devolve o pedido (sem baixar nada)
                                               └ existe, outro conteúdo → recusa e mostra o pedido existente
                                           4. valida contra o catálogo (COE-24/25),
                                              recalcula preços, confere o total exibido
                                           5. valida a configuração do PIX; gera o código;
                                              monta o copia-e-cola (txid = código)
                                           6. RPC (com novas tentativas em falhas ─────▶ INSERT … ON CONFLICT (tentativa_hash)
                                              passageiras)                                trava o estoque em ordem de option_id,
                                                                                          com as quantidades somadas por opção;
                                                                                          baixa, grava a reserva, os itens e o PIX
                                           7. lê o resumo do pedido ◀──────────────
◀── criado / incerto / recusado ─────────
remove da sacola só as peças compradas;
mostra o pagamento (consultando o status)
```

### Por que é simples

- Duas colunas de hash, duas de PIX e um índice único.
- Uma função de banco estendida, duas server actions (`finalizarCompra` e `consultarCompra`) e um store pequeno no navegador.
- Nenhuma fila, integração de pagamento, tabela nova ou custo.
- A "repetição segura" sai do mesmo mecanismo da idempotência: não há lógica separada de deduplicação.

---

## 3. Fluxo do checkout e recuperação de falhas

### 3.1 Estados de uma compra no navegador

Ficam em `essencia-arte-compras`, no `localStorage`. É uma lista curta: até 5 compras, por até 30 dias.

| Estado | Quando | A gaveta mostra |
|---|---|---|
| `enviando` | do clique em "Confirmar e pagar" até a resposta; a foto da compra é gravada **antes** do envio | botão desabilitado; o formulário não muda |
| `incerto` | rede caiu, tempo esgotado ou erro depois de chamar o banco | "Não conseguimos confirmar se o pedido foi registrado." [Tentar de novo] (mesma tentativa, mesma foto) |
| `criado` | o servidor devolveu o pedido (novo ou já existente) | tela de pagamento, com o status consultado na hora |
| (descartada) | recusa **definitiva**: validação, esgotou, preço mudou, PIX indisponível | volta ao checkout com a mensagem; a próxima tentativa recebe identificador novo |

### 3.2 Casos de falha

| Situação | O que acontece | Resultado |
|---|---|---|
| Clique duplo ou dois cliques rápidos | mesmo identificador; o 2º espera o 1º no índice único | 1 pedido, 1 baixa |
| Duas abas confirmando a mesma compra | mesmo identificador (store compartilhado; as abas se atualizam pelo evento `storage`) | 1 pedido |
| A requisição não chega ao servidor | estado `incerto`; "Tentar de novo" envia a mesma tentativa | o pedido é criado na repetição |
| O pedido foi gravado, mas a resposta se perdeu | estado `incerto`; a repetição encontra a tentativa | devolve **o mesmo** pedido; nenhuma baixa nova |
| Página recarregada com a compra em `enviando` ou `incerto` | aviso "Sua compra pode ter sido registrada"; `consultarCompra` (só leitura) | existe: mostra o pagamento. Não existe: [Tentar de novo] ou [Voltar à sacola] |
| Falha passageira no banco (40P01, 55P03, 57014, 5xx) | o servidor repete o RPC até 2 vezes, com espera curta | seguro: a repetição não duplica |
| Colisão de código (≈1 em 10¹² por pedido) | violação de unicidade em `orders.code`; o servidor gera outro código e outro PIX e repete | transparente |
| Mesma tentativa com conteúdo diferente | recusa sem criar; devolve o resumo do pedido já registrado | a gaveta mostra o pedido existente e oferece começar uma compra nova |
| Esgotou entre a montagem e a confirmação | recusa atômica; a mensagem cita as opções esgotadas | nada gravado; tentativa descartada |
| O preço mudou desde que a sacola foi montada | recusa antes da baixa, com o total novo | o cliente confirma de novo, com identificador novo |
| PIX sem configuração válida | recusa antes da baixa; "Pagamento indisponível no momento" (ver decisão em §8) | nada gravado; aviso no painel |
| Gaveta fechada ou página recarregada **depois** de criar | o store de compras sobrevive | a gaveta abre na tela de pagamento ou mostra o aviso de pagamento pendente |
| O cliente adiciona peças durante a tela de pagamento | só as peças da foto saem da sacola (por `id`) | as peças novas continuam na sacola |

### 3.3 Tela de pagamento

Ela sempre consulta o status antes de mostrar o QR.

| Status | Mostra |
|---|---|
| `pending_payment` | QR e copia-e-cola **gravados no pedido**, valor da entrada e código |
| de `payment_confirmed` a `delivered` | "Pagamento confirmado", sem QR, com o código para acompanhar |
| `cancelled` | "Pedido cancelado", sem QR, com o contato da loja |
| pedido sem PIX gravado (os 13 anteriores) | o texto de hoje: combinar pelo WhatsApp |

"Voltar à loja" só apaga o registro da compra no aparelho. A sacola já está sem as peças compradas.

A mensagem de WhatsApp para a loja passa a ser montada a partir da **foto da compra** e dos valores devolvidos pelo servidor, e não da sacola atual.

---

## 4. Alterações necessárias

### 4.1 Banco: uma migration

- **`orders`**, colunas novas, todas anuláveis (os pedidos antigos ficam `NULL`):
  - `tentativa_hash text UNIQUE`: sha256 em hexadecimal do identificador. O banco **não guarda o identificador em si**, então um backup ou o painel não expõem um token utilizável;
  - `conteudo_hash text`;
  - `pix_copia_e_cola text`, com `CHECK` de que começa por `000201`;
  - `pix_txid text`, com `CHECK ~ '^[A-Za-z0-9]{1,25}$'`;
  - `CHECK` de que as quatro colunas estão todas preenchidas ou todas vazias. Isso pressupõe a decisão 2 recomendada (sem PIX válido não há compra); se a Ana preferir manter o comportamento de hoje, o PIX passa a ser opcional nessa regra.
- **Imutabilidade:** um gatilho de guarda recusa alterar essas colunas depois da criação, inclusive para admin e service role. É o mesmo padrão de `estoque_reservado`.
- **`create_order_from_cart`:** `DROP` + `CREATE` com 5 parâmetros novos, todos com padrão `NULL` (`p_tentativa_hash`, `p_conteudo_hash`, `p_code`, `p_pix_copia_e_cola`, `p_pix_txid`). Continua retornando `uuid`, e as permissões são reaplicadas como hoje (só a service role executa).
  - **Idempotência:** `INSERT … ON CONFLICT (tentativa_hash) DO NOTHING`. Se já existir, compara o `conteudo_hash`: igual devolve o `id` existente **sem tocar no estoque**; diferente lança um erro específico.
  - **Código:** usa `p_code` quando vier; senão, gera como hoje (compatível com o app no ar).
  - **Estoque:** soma as necessidades por opção física (cores, glitter, borla, embalagem, entrega por item e adicionais, a mesma regra de hoje) e trava `inventory` com `ORDER BY option_id FOR UPDATE`, **a mesma ordem do cancelamento**. Depois confere tudo e só então baixa. Se faltar algo, lança um erro com as opções e as quantidades, e nada é gravado. A reserva tem o mesmo formato `{option_id: unidades}`, então o cancelamento do item 37 não muda.
  - **COE-25:** um adicional repetido no mesmo item lança um erro claro (22023), e não mais a violação de chave.
  - **Coerência do PIX** (defesa extra): se vier `p_pix_copia_e_cola`, a função confere que o valor no campo 54 é a entrada (`p_deposit`) e que o txid no campo 62 é `p_pix_txid`.
- **Reversão:** `supabase/rollbacks/<versão>_down.sql` restaura a função do item 37 (md5 `676ce213…`) e remove as colunas. Ela recusa se existir pedido em aberto com PIX gravado, a não ser com confirmação explícita, no mesmo padrão do item 37.

### 4.2 Servidor

- **`src/lib/pix.ts`** reescrito:
  - `normalizarChave`, por tipo: celular para `+55DDNNNNNNNNN`; e-mail em minúsculas; CPF e CNPJ (inclusive o alfanumérico) com dígito verificador; chave aleatória em minúsculas com hífens;
  - **11 dígitos sem `+` são recusados como ambíguos** (podem ser CPF ou celular sem +55, que foi o caso do COE-22);
  - nome e cidade sem acentos, só ASCII imprimível, com no máximo 25 e 15 caracteres;
  - valor a partir de **centavos inteiros**;
  - tamanhos e CRC em bytes;
  - txid `PED` mais os 8 caracteres do código (11, alfanumérico).
  - `conferirConfiguracaoPix()` devolve "ok" ou a lista de problemas, sem expor a chave.
- **`confirmacao/actions.ts`:**
  - `finalizarCompra({ tentativa, itens, entrega, cliente, totalExibidoCentavos })` segue o fluxo da §2 e devolve `{ estado: 'criado' | 'incerto' | 'recusado' | 'tentativa_usada', … }`.
  - `consultarCompra(tentativa)`: só leitura. Devolve o código, o status, os valores e o PIX **só se `pending_payment`**. Não devolve nome, telefone nem endereço: o navegador já os tem.
  - Sai `createPixPayload`, a ação pública que montava PIX para qualquer valor.
  - O `catch` passa a distinguir "antes do banco" (recusado, nada gravado) de "depois de chamar o banco" (incerto). Acaba o "Nada foi gravado" falso.
  - Nenhum log com a tentativa ou com o copia-e-cola.
- **Validações:**
  - COE-23: a taxa e o nome gravado usam o nome sem espaços nas pontas; só espaços equivale a sem nome;
  - COE-24: cor principal obrigatória e permitida para o produto;
  - COE-25: adicional repetido é recusado.

### 4.3 Interface

- **`src/stores/compras-store.ts`** (novo): a lista de compras da §3.1. Junto com a sacola, escuta o evento `storage` para se atualizar entre abas.
- **`cart-drawer.tsx`:**
  - envio com `try/catch` e estados `enviando`, `incerto`, `criado` e recusado;
  - a foto da compra é gravada antes do envio;
  - em caso de sucesso, remove da sacola **só os `id` da foto**;
  - a tela de pagamento lê o registro e consulta o status;
  - aviso de "pagamento pendente" no topo da gaveta;
  - "Tentar de novo" e "Voltar à sacola";
  - a mensagem de WhatsApp é montada a partir da foto.
- **Assistente de compra:** um nome só com espaços não conta como personalização (COE-23).

### 4.4 Painel

- **Página do pedido:** copia-e-cola gravado, com botão de copiar e txid, enquanto `pending_payment`. É o caminho da recuperação em outro aparelho: a loja reenvia.
- **Lista de pedidos:** aviso quando `conferirConfiguracaoPix()` aponta problema.

---

## 5. Compatibilidade

| Com | Situação |
|---|---|
| Pedidos existentes (13, todos cancelados) | colunas novas `NULL`; acompanhamento, painel e cancelamento iguais; sem QR na recuperação |
| App no ar durante a janela (banco já novo) | chama com os 13 parâmetros de hoje e os novos assumem o padrão `NULL`: cria como hoje, já com a soma e a ordem das travas. [I] Depende de o PostgREST aceitar a omissão (teste obrigatório, §7) |
| Sacolas guardadas nos navegadores | formato da sacola inalterado; o store de compras é uma chave nova, sem migração |
| Reserva e cancelamento do item 37 | formato da reserva e gatilho inalterados |
| Script de reversão do item 37 | fica obsoleto depois do 38. O do 38 volta ao estado do 37 |
| Códigos antigos (`PED-` + 4 hex, SEC-3) | todos cancelados. Como o código não dá acesso ao pagamento (recomendação 1.2.2), nada muda. Se a Ana escolher o autoatendimento por código, valerá só para o formato novo e só com o pedido em aberto |
| `track_order` | inalterado |

---

## 6. Riscos, dependências e sequência

### Riscos

| Risco | Mitigação |
|---|---|
| Resumo do conteúdo normalizado de forma diferente entre duas chamadas iguais (falso "tentativa usada") | uma função única de normalização, com testes de igualdade e diferença |
| O PostgREST não aceitar parâmetros omitidos | teste no stack local antes; se falhar, a alternativa da §1.2.7 |
| A configuração da Vercel ser recusada pelo validador novo e bloquear as vendas | antes do deploy, conferir a configuração de produção por leitura, como em 2026-12-10 (chave `+55`, nome "Essencia e Arte", cidade "PAULINIA": passaria); o aviso do painel cobre o depois |
| `localStorage` indisponível (modo privado restrito) | identificador só na memória: o clique duplo continua protegido; a recuperação depois de recarregar não. Aviso discreto |
| Token roubado por XSS | dá acesso só ao valor e ao QR de um pedido em aberto; nenhum dado pessoal |
| Contenção numa opção muito vendida | travas curtas, `lock_timeout` de 8 s e repetição segura. [I] Irrelevante no volume atual |
| Falsos positivos de "preço mudou" | comparação em centavos inteiros, com o mesmo cálculo dos dois lados |

### Dependências

- Nenhuma de infraestrutura ou custo.
- Para a verificação final: a Ana conferir se o **extrato do banco mostra o txid** (COE-21).

### Sequência: um PR, implantação no roteiro do procedimento B

1. **PR único** com migration, reversão, banco, servidor, interface, painel, testes e documentação. Ordem de trabalho dentro dele: banco e testes de banco → módulo PIX e testes → ação e testes → interface e testes de ponta a ponta → concorrência.
2. **Revisão.**
3. **Janela**, com a Ana fora do painel: backup e linha de base → conferências de leitura → conferir a configuração do PIX de produção → migration com trava, numa transação → leitura e comparação com a linha de base → merge → deploy → testes de leitura.
4. **Pedido de teste controlado**, com autorização própria, como no item 37:
   - txid igual ao código e copia-e-cola gravado;
   - repetir o envio na mesma tentativa e confirmar que não sai um segundo pedido;
   - fechar e reabrir a gaveta;
   - confirmar e cancelar pelo painel, com o estoque restituído.
5. **Reversão:** antes de existir um pedido com tentativa, o script. Depois, correção progressiva.

---

## 7. Critérios de aceite e testes

### Critérios de aceite

1. Nenhuma sequência de cliques, abas, recargas ou falhas de rede produz dois pedidos ou duas baixas para a mesma tentativa.
2. Depois de criar o pedido, fechar a gaveta, recarregar ou voltar do app do banco leva de volta ao pagamento, com o status real.
3. Só pedidos `pending_payment` mostram QR. O QR é o gravado no pedido e tem o txid do código.
4. Uma configuração de PIX inválida recusa a compra antes de gravar qualquer coisa.
5. Criação e cancelamento simultâneos sobre as mesmas opções não produzem 40P01.
6. Os 5 bugs passam a ser testes de regressão verdes, e `bugs:abertos` fica sem esses casos.
7. O valor da tela de confirmação, do QR, da tela de pagamento e da mensagem de WhatsApp é o mesmo, o calculado pelo servidor.

### Testes

**Unitários (Vitest):**
- PIX: acentos, limites em bytes, CRC conferido por uma implementação de referência, txid, valor em centavos, cada tipo de chave, os 11 dígitos ambíguos e CNPJ alfanumérico;
- normalização e resumo do conteúdo: a ordem dos adicionais não importa, espaços nas pontas, preço fora do resumo;
- preço: COE-23;
- validação: COE-24 e COE-25;
- ação com o RPC simulado: repetição, conteúdo diferente, incerto, repetição em 40P01/55P03, colisão de código, total exibido diferente.

**Banco (`test:db`, local):**
- unicidade da tentativa;
- mesma tentativa com o mesmo conteúdo devolve o mesmo `id` com o estoque intacto; com outro conteúdo, erro;
- soma: 2 peças com Folha de ouro baixam 2, e a reserva registra 2;
- falta numa opção da soma: nada gravado;
- adicional repetido: erro claro;
- colunas de PIX imutáveis; `CHECK` do txid; coerência do valor e do txid;
- permissões (só a service role);
- **chamada com os 13 parâmetros antigos pelo PostgREST local**;
- cancelamento devolvendo a reserva somada.

**Concorrência (`test:concorrencia`, local):**
- duas criações simultâneas com a mesma tentativa: 1 pedido, 1 baixa;
- criação e cancelamento com as mesmas opções em ordens de item opostas: sem 40P01 (o caso que hoje pode travar);
- N criações disputando a última unidade: exatamente 1 vence, e o estoque nunca fica negativo.

**Ponta a ponta (Playwright, app e banco locais):**
- clique duplo: 1 pedido;
- fechar e reabrir a gaveta e recarregar depois de criar: pagamento de volta;
- resposta abortada depois de gravar (rota interceptada), "Tentar de novo": o mesmo pedido;
- status mudado no banco para pago ou cancelado: a tela correspondente, sem QR;
- peça adicionada em outra aba durante o pagamento: continua na sacola;
- conteúdo da URL de WhatsApp interceptado: valores do servidor e peças da foto;
- configuração de PIX inválida: recusa sem gravar.

---

## 8. Decisões que dependem da Ana

1. **Recuperação do pagamento em outro aparelho, para quem compra sem login.**
   - **(a) [recomendada]** A loja reenvia: o painel mostra o copia-e-cola gravado para copiar no WhatsApp. Não expõe nada novo.
   - (b) Autoatendimento por código **mais os 4 últimos dígitos do telefone**: mostra o QR só com o pedido em aberto. Expõe o valor a quem tiver o código e o telefone.
   - (c) Só pelo código: expõe o valor a quem tiver o código (que circula no WhatsApp). Não recomendada.
2. **Configuração do PIX ausente ou inválida.** **[recomendado]** Recusar a compra com "Pagamento indisponível no momento" e aviso no painel. A alternativa é manter o comportamento de hoje (criar o pedido e combinar pelo WhatsApp), mas aí o estoque fica comprometido sem instrução de pagamento confiável.
3. **OPS-1 (nome do recebedor no QR).** O manual do BCB diz que o pagador vê o nome cadastrado na chave (DICT), e não o do QR. A pendência de confirmar o nome do QR pode ser **encerrada**. O campo continua sendo preenchido e validado.
4. **Verificação depois do deploy:** conferir se o extrato do banco da loja mostra o identificador `PEDXXXXXXXX` (COE-21). Se não mostrar, a conciliação continua pelo valor e pelo nome, sem prejuízo.

**Fora do escopo** (não antecipado): expiração ou sinalização de pedidos vencidos e limite de criação (item 39, SEC-11), reembolso (OPS-10), rastreio (OPS-8) e embalagem (OPS-9). Até o item 39, o QR de um pedido em aberto continua disponível enquanto ele estiver em aberto.
