# Proposta técnica — item 38: robustez do checkout

**Status:** revisada e aprovada (2026-12-12); implementada no PR #39; **em produção desde 2026-12-13** (migration `20261212000000` aplicada, deploy `f530746`, pedido de teste PED-ZLQBKMT7 validado e cancelado; §10). O caminho anterior foi **fechado em produção em 2026-12-13** (migration `20261213000000`, PR #41; §9.6). Este documento foi atualizado com o que a implementação adotou: as divergências em relação à proposta revisada estão na §9, com o motivo de cada uma; os ajustes da revisão final (2026-12-13), na §9.10; a implantação e a recuperação, na §10; as autorizações, na §11.
**Base:** `main` em `478486c` (proposta mesclada), produção com o item 37.
**Cobre:** COE-19, COE-21, COE-22, COE-23, COE-24 e COE-25, mais o risco de travamento mútuo (40P01) que ficou do item 37.

Convenção: **[F]** fato verificado (código, banco de produção só por leitura, documento oficial), **[I]** inferência, **[R]** recomendação.

---

## Resumo

A compra é identificada pelas **linhas da sacola** que ela leva: cada peça já ganha um id aleatório quando entra na sacola, que fica só no navegador, e o banco guarda o resumo (sha256) de cada uma com uma regra: **uma linha vira no máximo um item de pedido**. Repetir a mesma compra devolve o mesmo pedido: depois de um clique duplo, de duas abas, de uma falha de rede ou de recarregar a página, ninguém cria um segundo pedido nem faz uma segunda baixa. Isso também permite **repetir com segurança** uma chamada que falhou por motivo passageiro. (A proposta revisada previa um identificador por tentativa; a §9.1 explica a troca.)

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

   [R] No mesmo aparelho, a recuperação usa os ids das linhas da sacola, que só o navegador tem. Em outro aparelho, o padrão é a loja reenviar o PIX gravado, copiado do painel. O autoatendimento em outro aparelho fica como **decisão da Ana** (§8).

3. **"Validar a configuração antes de comprometer estoque"** muda uma regra atual. [F] Hoje, sem chave configurada, o pedido é criado e a tela manda combinar o pagamento pelo WhatsApp. Validar antes significa **recusar a compra** com a configuração ausente ou inválida. [R] Recusar, com um aviso no painel para a configuração errada não passar despercebida. Como isso afeta vendas, é **decisão da Ana** (§8).

4. **A identificação não precisa de uma tabela de tentativas.** [I] Uma tentativa só deixa rastro quando vira pedido, porque a criação é atômica: falhou, nada é gravado. [R] Bastam colunas: na implementação, o resumo de cada linha em `order_items` e o do conteúdo em `orders` (§9.1). Uma tabela de tentativas (com estados, limpeza e chave estrangeira) seria complexidade sem ganho.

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
linhas da sacola (ids que as peças  ──────▶ 1. valida as linhas (UUID, sem repetição)
já têm) + foto da compra (peças,            2. normaliza o conteúdo; conteudo_hash
entrega, cliente, valores exibidos)         3. busca pelos resumos das linhas ──────▶ SELECT em order_items.linha_hash
gravada no aparelho antes do envio             ├ mesmas linhas e conteúdo → devolve o pedido (sem baixar nada)
                                               └ alguma linha já comprada → mostra o pedido existente
                                           4. confere a configuração do PIX
                                           5. valida contra o catálogo (COE-24/25), recalcula
                                              preços, confere os valores exibidos
                                           6. gera o código; monta o copia-e-cola
                                              (txid = código sem hífen)
                                           7. RPC (com novas tentativas em falhas ─────▶ grava pedido e itens com linha_hash (único:
                                              passageiras)                                uma repetição simultânea espera e recebe o
                                                                                          mesmo pedido); trava o estoque em ordem de
                                                                                          option_id, somado por opção; baixa e grava
                                                                                          a reserva e o PIX
                                           8. lê o resumo do pedido ◀──────────────
◀── criado / já comprado / incerto / valores mudaram / recusado
remove da sacola só as peças compradas;
mostra o pagamento (consultando o status)
```

### Por que é simples

- Uma coluna de resumo nos itens (com índice único), uma de conteúdo e duas de PIX no pedido.
- Uma função de banco estendida, duas server actions (`finalizarCompra` e `consultarCompra`) e um store pequeno no navegador.
- Nenhuma fila, integração de pagamento, tabela nova ou custo.
- A "repetição segura" sai do mesmo mecanismo da idempotência: não há lógica separada de deduplicação.

---

## 3. Fluxo do checkout e recuperação de falhas

### 3.1 Estados de uma compra no navegador

Ficam em `essencia-arte-compras`, no `localStorage`. É uma lista curta: até 5 compras resolvidas, por até 30 dias (as sem resposta e as aguardando pagamento não saem pelo corte). O registro tem o id derivado das linhas, então duas abas com a mesma sacola usam o mesmo registro. Ele só guarda dados pessoais enquanto a compra não se resolve (§9.3).

| Estado | Quando | A gaveta mostra |
|---|---|---|
| `enviando` | do clique em "Confirmar e pagar" até a resposta; a foto da compra é gravada **antes** do envio | botão desabilitado; o formulário não muda |
| `incerto` | rede caiu, tempo esgotado ou erro depois de chamar o banco | "Não conseguimos confirmar se o pedido foi registrado." [Tentar de novo] (mesmas linhas, mesma foto) |
| `criado` | o servidor devolveu o pedido (novo ou já existente) | tela de pagamento, com o status consultado na hora |
| (descartada) | recusa **definitiva**: validação, esgotou, valores mudaram, PIX indisponível | volta ao checkout com a mensagem; as peças continuam na sacola. Se a compra já estava incerta, ela **continua incerta**: um envio anterior ainda pode ter criado o pedido (§9.2) |

### 3.2 Casos de falha

| Situação | O que acontece | Resultado |
|---|---|---|
| Clique duplo ou dois cliques rápidos | o 2º clique não envia (o botão trava); mesmo se enviasse, as mesmas linhas esperariam a 1ª no índice único | 1 pedido, 1 baixa |
| Duas abas confirmando a mesma compra, no mesmo instante | mesmas linhas: a 2ª chamada espera a 1ª no índice único e recebe o mesmo pedido; se a 1ª terminar antes, a sacola da 2ª aba esvazia e o aviso leva ao pagamento | 1 pedido; as duas abas no mesmo pagamento |
| A requisição não chega ao servidor | estado `incerto`; "Tentar de novo" envia a mesma compra | o pedido é criado na repetição |
| O pedido foi gravado, mas a resposta se perdeu | estado `incerto`; a repetição encontra as linhas | devolve **o mesmo** pedido; nenhuma baixa nova |
| Página recarregada com a compra em `enviando` ou `incerto` | aviso "Compra aguardando confirmação"; `consultarCompra` (só leitura) | existe: vira pedido (cada pedido com linhas dela ganha o seu registro) e as peças saem da sacola. Não existe: continua incerta, com [Tentar de novo], até 15 minutos depois do último envio; só então sai, **com aviso**, e as peças continuam na sacola (§9.2) |
| Falha passageira no banco (40P01, 55P03, 57014, conexão) | o servidor repete o RPC até 3 vezes, com espera curta | seguro: a repetição não duplica. Se alguma tentativa ficou sem resposta, o resultado final é `incerto`, mesmo que uma tentativa seguinte seja recusada (§9.10) |
| Colisão de código (≈1 em 10¹² por pedido) | violação de unicidade em `orders.code`; o servidor gera outro código e outro PIX e repete | transparente |
| Mesmas linhas com outros dados (aba desatualizada; endereço mudado depois de um resultado incerto) | o banco recusa (EA001); o servidor devolve o pedido existente | nenhum pedido novo; a tela mostra o existente e avisa que as mudanças não valeram |
| Outra compra, com outras peças, enquanto uma está incerta | permitida; uma peça que esteja nas duas não vira dois itens (o banco recusa a linha repetida) | sem pedido duplicado de nenhuma peça |
| Esgotou entre a montagem e a confirmação | recusa atômica; a mensagem cita as opções esgotadas | nada gravado; as peças continuam na sacola |
| Os valores mostrados (peças, frete, total, entrada) diferem dos do servidor | recusa antes da baixa; a tela passa a mostrar os valores do servidor | o cliente confirma de novo, com esses valores (mesmas linhas) |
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

"Voltar à loja" só fecha a gaveta: o registro fica, e o aviso no topo da sacola leva de volta ao pagamento enquanto o pedido aguarda pagamento. A sacola já está sem as peças compradas.

A mensagem de WhatsApp para a loja é montada com as **peças da compra** e os **valores do servidor**, e não com a sacola atual. Ela leva o código e não leva nome, telefone nem endereço: a loja tem tudo isso pelo código (§9.3).

---

## 4. Alterações necessárias

### 4.1 Banco: uma migration

Arquivo `supabase/migrations/20261212000000_checkout_robusto.sql`; reversão em `supabase/rollbacks/20261212000000_checkout_robusto_down.sql`.

- **`order_items.linha_hash`** (sha256 do id da linha da sacola), `UNIQUE` e com `CHECK` de formato. O banco não guarda o id em si: um backup ou o painel não expõem nada que permita consultar a compra.
- **`orders`**, colunas novas, todas anuláveis (os pedidos antigos ficam `NULL`): `conteudo_hash`, `pix_copia_e_cola` e `pix_txid`.
- **`CHECK orders_pix_coerente`**: ou tudo `NULL` (pedido anterior), ou conteúdo com 64 hex, código no formato novo, `pix_txid` = código sem hífen e `pix_confere(copia-e-cola, txid, entrada)` verdadeiro. A função `pix_confere` lê o TLV, confere o valor (campo 54), o txid (62/05) e o CRC. Mudar o código ou a entrada de um pedido com PIX é recusado.
- **Imutabilidade:** os gatilhos `orders_registro_compra_guard` e `order_items_linha_guard` recusam gravar ou alterar esses dados fora da criação, inclusive para admin e service role. É o mesmo padrão de `estoque_reservado`.
- **`create_order_from_cart`:** `DROP` + `CREATE` com 4 parâmetros novos de padrão `NULL` (`p_conteudo_hash`, `p_code`, `p_pix_copia_e_cola`, `p_pix_txid`). O resumo de cada linha vai em cada item (`p_items[].linha_hash`). Continua retornando `uuid`, só a service role executa e `SET lock_timeout = '5s'`.
  - **Mesma compra:** procura as linhas antes de tudo. Mesmas linhas e mesmo conteúdo: devolve o pedido, sem tocar no estoque. Senão: erro `EA001`, com o id do pedido no `DETAIL`.
  - **Ordem:** grava pedido e itens **antes** de travar o estoque. Uma repetição simultânea espera no índice único e, quando a primeira termina, cai no mesmo caminho (exceção `unique_violation` → pedido existente).
  - **Estoque:** soma por opção física (a mesma regra de antes), trava `inventory` em ordem de `option_id` (a do cancelamento), confere tudo e só então baixa. Faltando algo, erro `EA002` com a mensagem "Item fora de estoque: <opções>" (o app anterior reconhece por "fora de estoque") e o detalhe em JSON.
  - **COE-25:** adicional repetido no mesmo item → `22023` com a dica `adicional_repetido`.
  - **Código já usado:** `EA003` (o servidor gera outro código e outro PIX).
  - **Caminho anterior** (13 parâmetros, o app publicado): cria como antes (código gerado no banco, sem PIX nem linhas), já com a soma e a nova ordem das travas. Recusa linhas ou PIX sem o resumo do conteúdo.
- **Reversão:** restaura a função do item 37 idêntica (md5 do `prosrc` conferido pelo `pnpm test:compat`) e remove colunas, gatilhos e `CHECK`. **Recusa se houver qualquer pedido ou item com o registro da compra, em qualquer status** (aberto, pago, cancelado ou entregue), a não ser com `essencia.confirmo_perder_registro_compra = 'sim'`, depois de exportar. Não mexe em `estoque_reservado`.

### 4.2 Servidor

- **`src/lib/pix.ts`** reescrito:
  - `normalizarChave(valor, tipo?)` com os formatos do DICT: celular `+55DDNNNNNNNNN` (9 dígitos), e-mail em minúsculas, CPF e CNPJ com dígito verificador (inclusive o CNPJ alfanumérico; o exemplo do manual, `12ABC34501DE35`, passa), chave aleatória.
  - **Tipo da chave:** a variável nova e opcional `PIX_KEY_TYPE` (`celular`, `cpf`, `cnpj`, `email` ou `aleatoria`). Sem ela, só formatos inequívocos são aceitos; **11 dígitos sem `+` exigem o tipo** (§9.4). A configuração de produção (celular `+55`) continua válida sem mudança.
  - Nome e cidade sem acentos, só ASCII, cortados em 25 e 15 caracteres, com aviso no painel; o valor vem de centavos inteiros; tamanhos e CRC em bytes; txid `PED` mais os 8 caracteres do código.
  - `conferirConfiguracaoPix()` devolve a configuração normalizada, ou a lista de problemas, sem repetir a chave.
- **`src/lib/checkout/servidor.ts`:** resumo das linhas e do conteúdo, código do pedido e validação das peças (COE-23, COE-24, COE-25).
- **`confirmacao/actions.ts`:**
  - `finalizarCompra({ itens: [{ linha, peca }], entrega, cliente, exibido })` segue a §2 e devolve `criado`, `ja_comprado`, `valores_mudaram`, `recusado` (com o motivo: `dados`, `esgotado`, `pagamento_indisponivel` ou `temporario`) ou `incerto`.
  - **Repetição:** até 4 tentativas em `40P01`, `40001`, `55P03`, `57014`, conexão e falha sem resposta. Uma falha **sem SQLSTATE** é tratada como resultado desconhecido: pode ter gravado. Repetir é seguro, porque a mesma compra não vira dois pedidos. Esgotadas as tentativas, a resposta é `incerto`.
  - `consultarCompra(linhas)`: só leitura. Devolve código, status, valores e o PIX **só se `pending_payment`**. Não devolve nome, telefone nem endereço. O código público não serve de chave.
  - Saíram `createCartOrderAction` e `createPixPayload`, a ação pública que montava PIX para qualquer valor.
  - Fim do "Nada foi gravado" falso: antes de chamar o banco a resposta é `recusado`; depois, `incerto`.
  - Os logs têm só o código do erro e a mensagem, sem linha, PIX ou dados pessoais. Os testes unitários conferem isso em todos os casos.

### 4.3 Interface

- **`src/stores/compras-store.ts`** (novo): o registro das compras deste aparelho.
  - O id do registro vem das linhas.
  - Cada mudança parte do que está gravado **junto** com o que a aba sabe e nunca anda para trás: `criado` vale mais que `incerto`, que vale mais que `enviando`. Um pedido conhecido não se perde, e a aba que sabe mais regrava ao receber o evento `storage` (§9.5).
  - Com o armazenamento bloqueado, a compra segue funcionando e a tela avisa que a recuperação depois de recarregar não funciona.
- **`src/stores/cart-store.ts`:** toda mudança na sacola parte do que está gravado e aplica só a sua alteração. Abrir ou fechar a gaveta não regrava a sacola, e as outras abas se atualizam pelo evento `storage`. `removerLinhas` tira só as linhas compradas.
- **`cart-drawer.tsx`:**
  - a compra é gravada no aparelho antes do envio, e o envio tem `try/catch`;
  - estados `enviando`, `incerto` ("Tentar de novo" e "Rever a compra") e `criado`;
  - recusa com motivo; nova confirmação quando os valores mudam;
  - aviso de pendências no topo da sacola e do checkout;
  - checkout vazio quando a outra aba já comprou;
  - tela de pagamento que consulta o status antes de mostrar o QR;
  - mensagem de WhatsApp com as peças da compra e os valores do servidor.
- **Assistente de compra:** nome só com espaços não conta como personalização (COE-23).
- **Sem Web Locks:** a coordenação entre abas fica no banco (§9.1).

### 4.4 Painel

- **Página do pedido:** um cartão "Pagamento (PIX)" com o txid e, enquanto o pedido aguarda pagamento, o copia-e-cola gravado, com botão de copiar. É o caminho da recuperação em outro aparelho: a loja reenvia. Pedidos anteriores mostram "combine pelo WhatsApp".
- **Lista de pedidos:** um alerta quando `conferirConfiguracaoPix()` aponta problema ("o site não está aceitando pedidos", com o motivo e sem a chave) e uma nota com os avisos (nome ou cidade cortados ou sem acento).

---

## 5. Compatibilidade

| Com | Situação |
|---|---|
| Pedidos existentes (13, todos cancelados) | colunas novas `NULL`; acompanhamento, painel e cancelamento iguais; sem QR na recuperação |
| App no ar durante a janela (banco já novo) | [F] chama com os 13 parâmetros de hoje e os novos assumem o padrão `NULL`: cria como hoje, já com a soma e a ordem das travas. Testado pelo PostgREST local (`pnpm test:compat`): 40 chamadas do app publicado durante a migration (aplicada numa transação, em 84 ms), nenhuma falha; a chamada do app novo funcionou na hora, sem esperar a recarga do esquema |
| Sacolas guardadas nos navegadores | formato da sacola inalterado; o store de compras é uma chave nova, sem migração |
| Reserva e cancelamento do item 37 | formato da reserva e gatilho inalterados |
| Script de reversão do item 37 | fica obsoleto depois do 38. O do 38 volta ao estado do 37, com a função idêntica (md5 do `prosrc`, `50afe32f…` no banco local) |
| Rollback do app na Vercel, depois do deploy | o app anterior volta a funcionar com o banco novo (caminho anterior), sem mexer no banco (§9.6) |
| Códigos antigos (`PED-` + 4 hex, SEC-3) | todos cancelados. Como o código não dá acesso ao pagamento (recomendação 1.2.2), nada muda. Se a Ana escolher o autoatendimento por código, valerá só para o formato novo e só com o pedido em aberto |
| `track_order` | inalterado |

---

## 6. Riscos, dependências e sequência

### Riscos

| Risco | Mitigação |
|---|---|
| Resumo do conteúdo normalizado de forma diferente entre duas chamadas iguais (falso "já comprado") | uma função única de normalização, com testes de igualdade (ordem das peças e dos adicionais, espaços) e de diferença |
| A configuração de produção ser recusada pelo validador novo e bloquear as vendas | conferir antes do deploy, só por leitura (§10, passo 2); o alerta do painel cobre o depois |
| `localStorage` indisponível ou cheio | a compra funciona (a identidade está nas linhas e no banco); a tela avisa que a recuperação depois de recarregar não funciona |
| Leitura do `localStorage` atrasada entre abas | registro com id derivado das linhas e junção que não anda para trás (§9.5); na sacola, resta uma janela de milissegundos, sem pedido duplicado |
| Id de linha roubado por XSS | dá acesso só ao status, aos valores e ao QR de um pedido em aberto; nenhum dado pessoal |
| Contenção numa opção muito vendida | travas curtas, `lock_timeout` de 5 s e repetição segura. [I] Irrelevante no volume atual |
| Falsos positivos de "valores mudaram" | comparação em centavos inteiros, com o mesmo cálculo dos dois lados |
| Caminho anterior aberto depois do deploy | só a service role; fechar com uma migration pequena depois da validação (§9.6) |

### Dependências

- Nenhuma de infraestrutura ou custo. Nenhuma mudança de configuração obrigatória (`PIX_KEY_TYPE` é opcional).
- Para a verificação final: a Ana conferir se o **extrato do banco mostra o txid** (COE-21), no primeiro pagamento real (OPS-5).

### Sequência

Um PR (migration, reversão, banco, servidor, interface, painel, testes e documentação). Implantação e recuperação: §10.

---

## 7. Critérios de aceite e testes

### Critérios de aceite

1. Nenhuma sequência de cliques, abas, recargas ou falhas de rede produz dois pedidos ou duas baixas para as mesmas peças da sacola.
2. Depois de criar o pedido, fechar a gaveta, recarregar ou voltar do app do banco leva de volta ao pagamento, com o status real.
3. Só pedidos `pending_payment` mostram QR. O QR é o gravado no pedido e tem o txid do código.
4. Uma configuração de PIX inválida recusa a compra antes de gravar qualquer coisa.
5. Criação e cancelamento simultâneos sobre as mesmas opções não produzem 40P01.
6. Os 5 bugs passam a ser testes de regressão verdes, e `bugs:abertos` fica sem esses casos.
7. O valor da tela de confirmação, do QR, da tela de pagamento e da mensagem de WhatsApp é o mesmo, o calculado pelo servidor.

### Resultado dos critérios (local, 2026-12-12; refeito em 2026-12-13, depois da revisão final)

| # | Critério | Evidência |
|---|---|---|
| 1 | Sem segundo pedido nem segunda baixa | corridas (mesma compra em duas conexões; primeira desfeita), e2e (clique duplo, duas abas no mesmo instante, resposta perdida e "Tentar de novo", aba desatualizada), unitários (repetição, falha sem resposta) |
| 2 | O pagamento volta | e2e (fechar e reabrir, recarregar, página recarregada com compra sem resposta) |
| 3 | QR só com `pending_payment`, o gravado, txid = código | e2e (pago e cancelado sem QR; QR na tela = o do banco), banco (`CHECK` e `pix_confere`), unitários |
| 4 | PIX inválido recusa antes de gravar | unitários, e2e `--pix-invalido` (cliente e painel) |
| 5 | Criar × cancelar sem 40P01 | `test:compat` reproduz o 40P01 no estado do item 37; corridas e `test:compat` sem 40P01 no estado novo (app anterior e novo) |
| 6 | Os 5 bugs viram regressões | `bugs:abertos` vazio; COE-22 (3 casos) e COE-23 em `pix.test.ts` e `precos.test.ts`, COE-24 e COE-25 em `checkout.test.ts` e `checkout.sql` |
| 7 | Mesmo valor na confirmação, no QR, no pagamento e no WhatsApp | e2e (valores mudaram: nova confirmação com o total do servidor; WhatsApp com os valores do servidor) |

### Testes

| Comando | Resultado | O que cobre |
|---|---|---|
| `pnpm test` | 148 de 148 (6 arquivos) | PIX, preços, a compra no servidor com o banco simulado (inclusive logs sem dados pessoais e a classificação das falhas), sacola e compras com várias abas, respostas atrasadas, retenção e armazenamento bloqueado (jsdom) |
| `pnpm test:db` | 165 de 165 (44 em `checkout.sql`) | identidade, PIX coerente, soma, faltas, COE-25, imutabilidade, quem lê o quê, caminho anterior, permissões |
| `pnpm test:concorrencia` | 6 de 6 (item 37) e 6 de 6 (criação) | mesma compra em duas conexões, primeira desfeita, outros dados, última unidade (6 sessões), criar × cancelar |
| `pnpm test:compat` | 10 de 10 | reversão (recusa e função idêntica), 40P01 antes, migration com o app publicado chamando a API, app novo, permissões pela API, sem 40P01 depois |
| `pnpm test:checkout` | 19 de 19, e 3 de 3 com `--pix-invalido` | navegador, contra `next dev` e contra o build de produção local; inclui recusa atrasada, armazenamento bloqueado e linhas em dois pedidos |
| `pnpm test:painel` | 7 de 7 | painel do item 37, sem regressão |
| `tsc`, `next build`, lint | ok, ok, os mesmos 9 apontamentos da `main` (HIG-8) | |

---

## 8. Decisões da Ana (2026-12-12)

1. **Pagamento em outro aparelho, sem login:** a loja reenvia o PIX gravado, copiado do painel. O código público não dá acesso ao PIX; não há autoatendimento pelos dígitos do telefone. O acesso autenticado aos próprios pedidos foi avaliado (§9.7).
2. **PIX ausente ou inválido:** recusar a compra, com mensagem ao cliente e alerta no painel.
3. **OPS-1:** encerrada a pendência sobre o nome mostrado ao pagador. Continuam a validação dos campos e a futura conferência do recebedor efetivo.
4. **Depois do deploy:** conferir se o extrato mostra o txid.
5. Confirmação de pagamento continua manual.

**Fora do escopo** (não antecipado): expiração ou sinalização de pedidos vencidos e limite de criação (item 39, SEC-11), reembolso (OPS-10), rastreio (OPS-8) e embalagem (OPS-9). Até o item 39, o QR de um pedido em aberto continua disponível enquanto ele estiver em aberto.

---

## 9. O que mudou na implementação, e por quê

### 9.1 A compra é identificada pelas linhas da sacola (complementos 3.1 e 3.2)

- **Proposta revisada:** `orders.tentativa_hash`, um identificador gerado no clique.
- **Problema** (apontado na revisão): duas abas podem gerar identificadores diferentes antes de se sincronizarem. Depois de um resultado incerto, uma nova tentativa com identificador novo pode duplicar as peças.
- **Por que não Web Locks:** [I] a gravação no `localStorage` chega às outras abas de forma assíncrona, sem ordem garantida em relação à trava (confirmado na prática, §9.5). Além disso, a trava não cobre outro aparelho.
- **Adotado:** cada peça já tem um id aleatório desde que entrou na sacola (`CartItem.id`, `crypto.randomUUID`, nunca editado). A compra é identificada por esses ids, e o banco garante que uma linha vira no máximo um item (`order_items.linha_hash UNIQUE`). Resultado:
  - duas abas com a mesma sacola mandam as mesmas linhas e recebem o mesmo pedido, sem coordenação no navegador;
  - comprar de novo as mesmas peças, de propósito, exige pô-las de novo na sacola. Linhas novas fazem um pedido novo, mesmo com produtos iguais: repetição e compra intencional se distinguem;
  - uma tentativa com outras linhas depois de um incerto não duplica as peças que estavam nas duas.
- **Limitação:** mesmas linhas com outros dados de contato ou entrega não são aplicadas. A tela mostra o pedido existente, com aviso; mudar dados de um pedido já feito é pelo atendimento.

### 9.2 Resultado incerto (complemento 3.2)

- **"Não encontrado" não prova nada logo depois do envio.** O registro só sai quando a consulta acha o pedido (vira "criado") ou quando não acha **15 minutos depois do último envio**, contados até o **início** da consulta. Antes disso, a compra continua incerta, com "Tentar de novo", que reenvia exatamente o mesmo conteúdo.
- **Os 15 minutos são uma referência operacional, não prova absoluta** (revisão final). Base: nenhuma chamada daquele envio ainda pode gravar depois disso.
  - [F] A função do servidor dura no máximo 300 s: é o padrão da Vercel, e o projeto não configura `maxDuration`. O teto configurável sem o beta por função é 800 s (documentação da Vercel, atualizada em 2026-08-24).
  - [F] No banco local, o papel `authenticator` tem `statement_timeout = 8s`. Pelo PostgREST, a transação de criar pedido não passa disso. A conferência em produção está no passo 1 da §10.
  - [I] A espera por conexão no PostgREST é de até 10 s (padrão `db-pool-acquisition-timeout`).
  - Total abaixo de 14 minutos. Resta o relógio do aparelho, que o cliente pode mudar.
  - **A integridade não depende desse prazo:** as peças continuam na sacola, e confirmar de novo devolve o pedido, se ele existir. Ao descartar, a tela avisa: "Não encontramos pedido registrado para a compra que estava sem confirmação. As peças continuam na sacola…".
- **Recusa depois de um incerto não apaga o registro.** Se o reenvio for recusado (valores mudaram, esgotou), a compra continua incerta, com o aviso, porque o primeiro envio pode estar em andamento.
- **Repetição com a primeira em andamento:** a segunda espera no índice único e recebe o mesmo pedido. Se a primeira for desfeita, a segunda cria (corridas).
- **Mudanças entre requisições simultâneas:** a busca vem antes de recalcular. Se a primeira gravou, vale o pedido dela, com os valores em que foi feito; senão, a segunda decide com o preço, o estoque e a configuração de agora.
- **Recusa definitiva x resultado desconhecido:** o servidor responde `recusado` só quando nada foi gravado por aquele envio e por nenhuma tentativa anterior dele (§9.10). Erros de conexão ou de servidor que podem ter acontecido no COMMIT contam como sem resposta, mesmo com código.
- **Limite de 5 e 30 dias:** vale só para compras resolvidas (pagas, canceladas, entregues). Compras sem resposta e pedidos aguardando pagamento não saem por idade nem pelo corte.

### 9.3 Dados no aparelho e logs (complemento 3.3)

- **Enquanto a compra não se resolve,** o aparelho guarda o envio exato, necessário para repetir igual. Depois, os dados pessoais saem, e o PIX nunca é guardado.
- **Mensagem de WhatsApp:** deixou de levar nome, telefone e endereço. A loja tem tudo pelo código, e o telefone aparece no próprio WhatsApp. É reversível, se a Ana preferir como era.
- **Armazenamento bloqueado:** a compra funciona; a tela avisa antes de confirmar e, na tela de pagamento, pede para anotar o código (§9.10).
- **"Voltar à loja"** não apaga nada.
- **Logs:** só o código e a mensagem do erro. [F] No build de produção local, o servidor não registra os argumentos das server actions; só o `next dev` os mostra, no terminal local (documentação do Next 16, `logging.serverFunctions`).
- **Permissões das colunas novas** (testadas no SQL e pela API): visitante e outro cliente não leem nada; o dono logado lê o PIX do próprio pedido; o acompanhamento público não mudou.

### 9.4 Tipo da chave PIX declarado (complemento 3.4)

- **Contradição apontada na revisão:** aceitar CPF e, ao mesmo tempo, recusar 11 dígitos.
- **Adotado:** `PIX_KEY_TYPE`, opcional.
  - Sem ela, 11 dígitos sem `+` são recusados como ambíguos (o erro de 2026-12-08).
  - Com `cpf`, a chave precisa ter dígito verificador válido.
  - Com `celular`, o `+55` é acrescentado.
- **Compatibilidade:** a configuração de produção (`+55`) passa sem mudança. Nome e cidade mantêm os valores de reserva de antes.
- **Formato x existência:** o validador confere formato e dígito verificador. Que a chave existe e é da loja, só o banco confirma (leitura do QR no app do banco, como em 2026-12-08).

### 9.5 Várias abas: achados dos testes de ponta a ponta

- **O registro de uma aba voltava a "enviando".** Com duas abas confirmando no mesmo instante, uma regravou "enviando" por cima do "criado" da outra, porque leu o armazenamento atrasado. O pedido era um só (o banco garante), mas a outra aba mostrava "não conseguimos confirmar", em 1 de cada 5 repetições.
  - Correção: o id do registro vem das linhas, e a junção entre abas não anda para trás.
  - Depois da correção: 10 de 10 sem falha.
- **A aba com a sacola esvaziada pela compra feita na outra ficava num checkout vazio, sem caminho para o pagamento.** Agora o aviso de pendências aparece também no checkout.
- **Resíduo na sacola:** duas abas mudando a sacola no mesmo instante ainda podem perder uma peça recém-posta (janela de milissegundos). Isso nunca vira pedido duplicado.

### 9.6 O caminho anterior continua aberto depois do deploy (complemento 3.6): divergência

- **Problema:** "uma migration", "compatível com o app no ar" e "nenhum caminho legado depois da implantação" não cabem juntos. Fechar o caminho exige um passo no banco depois do deploy.
- **Evidência:**
  - o caminho anterior só é chamável pela service role, que já pode gravar em `orders` direto;
  - ele cria com as garantias novas de estoque (soma, ordem das travas, COE-25), mas sem identidade e sem PIX gravado;
  - é ele que permite voltar o app na Vercel sem mexer no banco.
- **[R] Recomendação:** manter aberto até a validação em produção. Depois, uma migration pequena que torna obrigatórios os 4 parâmetros novos, com autorização própria.
- **Alternativa:** incluí-la agora, como segunda migration aplicada no fim da janela. Custa uma etapa a mais no banco e tira a possibilidade de voltar o app sem mexer no banco.
- **Feito e aplicado em produção (PR #41, 2026-12-13):** migration `20261213000000_fechar_caminho_anterior.sql`.
  - `CREATE OR REPLACE` da mesma função, e não DROP + CREATE: mesmo OID, mesmas permissões (só a service role) e a assinatura que o PostgREST já conhece. Uma chamada em andamento termina com o corpo anterior; as seguintes usam o novo assim que a transação confirma.
  - Os padrões `NULL` dos 4 parâmetros continuam na assinatura, porque o Postgres não deixa removê-los sem DROP. A recusa fica no corpo: sem `p_conteudo_hash`, `EA004` ("o site foi atualizado; recarregue a página"), sem gravar nada. Saem os ramos que só serviam ao caminho anterior (código gerado no banco).
  - **Clientes com a versão anterior:** só o servidor chama a função. Com o deploy `f530746`, o app anterior deixou de existir em produção; uma aba aberta antes dele chama ações que não existem mais no servidor novo. A chamada de 13 parâmetros só voltaria com um rollback do app na Vercel para antes do item 38: depois do fechamento, esse rollback exige rodar antes a reversão do fechamento.
  - **Reversão:** `supabase/rollbacks/20261213000000_fechar_caminho_anterior_down.sql` devolve o corpo do item 38, copiado literalmente (md5 conferido), e apaga o registro do histórico. Não depende de dados.
  - **Em produção:** md5 da função igual ao local (`065332bd…`), mesmas permissões, 22 migrations. Numa transação somente leitura, a chamada de 13 parâmetros recebe EA004, e a nova passa por todas as conferências até o INSERT. **Voltar o app a uma versão anterior ao item 38 exige rodar antes a reversão do fechamento**: só com necessidade e autorização específica.
  - **Testes:** `checkout.sql` (recusa sem gravar nem baixar, mesma assinatura e permissões); `test:compat` (recusa pela API, reversão idêntica, fechamento aplicado com o app novo criando pedidos pela API: 41 chamadas, nenhuma falha); corridas, painel e navegador com os pedidos de apoio pela chamada nova.

### 9.7 Acesso autenticado aos próprios pedidos (decisão 1)

[F] O banco já permite: o dono logado lê o PIX do próprio pedido, e só ele (testado no SQL e pela API). [F] Não há tela com os pedidos do cliente ("Minha conta" não tem lista). Fazê-la é trabalho de interface próprio (UI-11, item 40). **Não implementado.** Quando for, basta ler pela sessão do cliente, sem mudança no banco.

### 9.8 Valores comparados (complemento 3.5)

- **O que se compara:** peças, frete, total e entrada, o que a tela de confirmação mostra. O saldo não aparece e não é comparado; é total menos entrada, a mesma conta dos dois lados.
- **Sem ciclo de recusas:** a nova confirmação manda exatamente os valores devolvidos pelo servidor. Ela só falha de novo se o catálogo mudar outra vez nesse intervalo.
- O item 14 não foi reaberto: a sacola continua uma estimativa até a confirmação.

### 9.9 Outros

- **40P01:** reproduzido no estado do item 37 e ausente no estado novo. Outros travamentos possíveis (por exemplo, uma transação que trave várias linhas de estoque em outra ordem) não estão descartados; em 40P01 o servidor repete, com segurança.
- **Um teste do item 37 não provava o que dizia:** "confirmar de novo sem status esperado: sem efeito (nem updated_at)". A subconsulta da leitura era avaliada antes do UPDATE (InitPlan). Ação e leitura foram separadas, e o teste continua passando, agora de verdade.
- **`pnpm dev:local`** usa um PIX fictício (o `.env.local` tem o de produção).

### 9.10 Revisão final (2026-12-13): ajustes

As cinco ressalvas foram conferidas no código. As quatro primeiras se confirmaram, e a 2.4 tinha um caso mais grave que o apontado. Cada ajuste tem teste de regressão, e cada teste novo falha com o código anterior (conferido por mutação).

| Ressalva | Confirmada? | Ajuste | Regressão |
|---|---|---|---|
| 2.1 Recusa atrasada apagava o registro de pedido criado | **sim**: `resolverRecusa` removia qualquer registro sem `incertoDesde`, e "criado" nunca tem | uma resposta só vale para o envio que a pediu. Registro "criado", ou com envio mais novo, fica como está. Enviar por cima de um "enviando" (outra aba, página fechada) marca a compra como incerta. O mesmo cuidado na consulta: um "não encontrado" velho não apaga o que mudou enquanto ela andava | unitários (4); e2e: a recusa chega depois do pedido criado na outra aba, já fechada (com o código antigo, o registro some) |
| 2.2 Pedido aguardando pagamento saía aos 30 dias | **sim**: o filtro de idade valia para todo "criado" | idade e corte só para compras resolvidas. Pedido que deixou de existir (apagado na loja) sai, para não ficar "aguardando" para sempre | unitários (2) |
| 2.3 Incerteza perdida entre tentativas | **sim**: a classificação final olhava só o último erro | uma tentativa sem resposta deixa a compra incerta até o fim. Recusa de estoque numa tentativa seguinte vira `incerto`. Adicional repetido continua recusa, porque o conteúdo é o mesmo e a anterior também foi recusada | unitários |
| 2.3 Erro com código tratado como "nada gravado" | **sim**: todo SQLSTATE ou PGRST contava como prova | podem ter gravado: classe 08, 57P01, 57P02, classes 58 e XX, PGRST001, PGRSTX… e erros sem código. Não gravaram: os demais SQLSTATE (erro na função, trava, tempo de comando) e PGRST000, 002, 003 e 1xx a 3xx (recusa antes de executar, fila de conexões) | unitários (9 códigos) |
| 2.3 Prazo de 15 minutos apresentado como prova | **sim**, na redação | referência operacional com a base declarada; contado até o início da consulta; descarte com aviso (§9.2) | unitários; e2e (aviso) |
| 2.4 `gravou` ignorado | **sim** | a compra segue: pedido e PIX ficam no servidor, e repetir continua seguro. A tela de pagamento pede para anotar o código | e2e: com a gravação falhando, aviso no checkout e no pagamento; depois de recarregar, confirmar de novo mostra o mesmo pedido |
| 2.4 Ler `window.localStorage` lança | **sim, e mais grave:** `typeof window.localStorage` chama o getter, e a exceção nos efeitos da gaveta derrubava a página, não só a compra | `disponivel()` com `try` na sacola e nas compras; sem armazenamento alternativo | unitário; e2e: com o código antigo, a página não chega a abrir a sacola |
| 2.5 Linhas em pedidos diferentes | **sim**: a busca devolvia só o primeiro pedido (por data); um pagamento pendente podia ficar escondido atrás de um cancelado | a busca devolve todos (primeiro os que aguardam pagamento), e cada pedido ganha o seu registro e sai da sacola. Duas consultas simples pela API, em vez de filtro embutido | unitários; e2e pela API local: um cancelado e um aguardando |
| 2.5 Permissões | conferidas | colunas novas: escrita só pelo servidor e pelo admin (RLS), com os gatilhos de imutabilidade; leitura só do dono e do admin (testado pela API). Funções: `create_order_from_cart` só pela service role; `compra_existente` e os gatilhos por ninguém. `pix_confere` continua executável: o CHECK roda no papel de quem grava, e o admin muda status pela API (sem ela, confirmar pagamento falharia). Ela é pura, sem tabela e sem SECURITY DEFINER | `checkout.sql` (nova verificação), `test:compat` |
| 2.5 Valores na recuperação parcial | **sim**, na mensagem: a lista de peças da compra e o total do pedido inteiro não batiam quando o pedido tinha peças de outra compra | o servidor devolve quantas peças o pedido tem; a mensagem de WhatsApp diz "e mais N peças no mesmo pedido". Os valores são sempre os do pedido, os mesmos do PIX | unitário |

**Fora do escopo, registrado:** `favoritos/favorites-grid.tsx` e `admin-home.tsx` também acessam o `localStorage` sem proteção. Não fazem parte do checkout, e a página de favoritos já era assim antes do item 38.

---

## 10. Implantação e recuperação (procedimento B adaptado)

**Pré-condições:** PR revisado; a Ana fora do painel durante a janela; nenhum pedido em aberto (conferir).

1. **Leitura do banco:**
   - projeto `ACTIVE_HEALTHY`;
   - pedidos em aberto;
   - nomes livres (colunas, funções, gatilhos e restrições novas);
   - md5 de `create_order_from_cart` igual ao da migration do item 37;
   - 20 migrations no histórico;
   - gatilhos de evento do PostgREST (`pgrst_ddl_watch`, `pgrst_drop_watch`) presentes;
   - `statement_timeout` dos papéis `authenticator` e `service_role` (base do prazo de 15 minutos, §9.2).
2. **Configuração do PIX de produção, só leitura:**
   - montar um QR pela ação pública ainda no ar (`createPixPayload`, como em 2026-12-10);
   - extrair a chave (campo 26), o nome (59) e a cidade (60);
   - rodar o validador novo localmente com esses dados.
   - Se não passar: parar. Corrigir na Vercel exige autorização.
3. **Backup e linha de base:** `pnpm backup:completo` (integridade, cobertura e recuperação da estrutura) e `pnpm linha-de-base`.
4. **Migration e registro no histórico** numa transação (Management API), com a trava de nomes no início, como no item 37.
5. **Leitura de conferência:**
   - colunas, `CHECK` e gatilhos;
   - função com 17 parâmetros, executável só pela service role, com md5 igual ao local;
   - 21 migrations;
   - linha de base comparada: só os objetos do item 38.
6. **Merge do PR, deploy e leitura do site:** rotas com 200 e `/admin` redirecionando para o login.
7. **Pedido de teste controlado** (escrita, autorização própria):
   - criar pelo site;
   - conferir no banco as linhas, o conteúdo, o PIX e o txid igual ao código;
   - recarregar e fechar a gaveta, e confirmar que não sai um segundo pedido;
   - conferir o cartão do PIX no painel;
   - a Ana confirma e cancela;
   - conferir o estoque restituído.
8. **Depois de validado:** a migration que fecha o caminho anterior (§9.6), com autorização própria.

**Execução em 2026-12-13** (autorizada na revisão final; a Ana disponível durante a janela):

| Passo | Resultado |
|---|---|
| 1. Leitura | `ACTIVE_HEALTHY`, Postgres 17.12.0.002; 13 pedidos, todos cancelados; nomes livres; `create_order_from_cart` igual à do item 37 (`50afe32f…`), só service role; 20 migrations; gatilhos do PostgREST presentes; `statement_timeout = 8s` no `authenticator` (base do prazo de 15 minutos, §9.2) |
| 2. PIX de produção | pela ação pública ainda no ar, sem imprimir valores: chave de celular com +55, nome de 15 e cidade de 8 caracteres ASCII; **validador novo: OK, sem avisos** |
| 3. Backup e linha de base | `completo-producao-2026-12-13-14-10-37-cabc`: 45 tabelas, 407 linhas, recuperação da estrutura 14/14, permissões 700/600; linha de base gravada |
| 4. Migration | ensaiada antes no banco local com o mesmo texto (reversão ao item 37, aplicação em 32 ms, segunda aplicação recusada pela trava); em produção, um POST, HTTP 201 em 532 ms |
| 5. Conferência | colunas, restrições e gatilhos ativos; função com 17 parâmetros, md5 igual ao local (`5dc7a77a…`), só service role; auxiliares fechadas; 21 migrations, registro igual ao arquivo; linha de base: só os objetos do item 38 |
| 6. Merge e deploy | PR #39 mesclado (`f530746`), deploy OK; rotas 200, `/admin` → login; `finalizarCompra` e `consultarCompra` no ar, `createPixPayload` e `createCartOrderAction` fora |
| 7. Pedido de teste | **PED-ZLQBKMT7** ("TESTE item 38", Caneta Avião + Folha de ouro, retirada): R$ 13,50, entrada R$ 6,75; txid `PEDZLQBKMT7`; PIX gravado = PIX da tela (md5) e aceito pelo `pix_confere`; reserva {Folha de ouro: 1}; estoque 50 → 49. A mesma compra repetida devolveu o mesmo código e o mesmo PIX, sem segunda baixa. Fechar, reabrir e recarregar: a tela de pagamento voltou com o mesmo PIX. A Ana conferiu o cartão do PIX no painel e confirmou o pagamento (sem pagar): o site deixou de mostrar o QR e o aviso de pendência. A Ana cancelou: estoque de volta a 50, PIX e txid preservados, 14 pedidos cancelados, nenhum em aberto. Nenhum erro de JavaScript; nenhum WhatsApp enviado; nenhum pedido apagado |

**Recuperação:**

| Quando | O que fazer |
|---|---|
| Falha no passo 4 | a transação se desfaz e nada muda |
| Falha no passo 5, sem pedido pelo checkout novo | o script de reversão (se houver registro de compra, ele recusa sozinho) |
| Depois do merge | rollback do app na Vercel: o app anterior funciona com o banco novo, e o banco fica |
| Depois de qualquer pedido pelo checkout novo, inclusive o de teste | correção progressiva (nova migration). A reversão apagaria o PIX, o txid e as linhas desses pedidos, em qualquer status; só com exportação e confirmação explícita |

---

## 11. Autorizações necessárias para publicar

1. Leitura da configuração do PIX de produção (§10, passo 2). É só leitura, pela ação pública, e não muda nada.
2. Backup, linha de base e aplicação da migration `20261212000000` em produção, no roteiro da §10.
3. Merge do PR funcional e deploy.
4. Pedido de teste controlado em produção: criar, repetir, confirmar e cancelar (pela Ana).
5. Depois da validação: a migration que fecha o caminho anterior (§9.6).

Nenhuma mudança de configuração ou de credencial é necessária, e não há custo.

**Situação em 2026-12-13:** 1 a 5 autorizados e executados (§10 e §9.6). O item 38 está encerrado.
