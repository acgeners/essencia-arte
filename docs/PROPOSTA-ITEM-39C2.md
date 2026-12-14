# Proposta detalhada: etapa 39c-2 (registro de pagamentos e reembolsos)

**Status:** 2026-12-14. **39c-2a e 39c-2b em produção desde 2026-12-14** (§15.6): migrations aplicadas juntas às 21:01:53 UTC; PR #50 mesclado no #49 e o #49 na `main` (`0daaf19`), deploy às 21:04:10 UTC. Implementação nas §13 e §14; revisão final na §15. Substitui a §3 de [`PROPOSTA-ITEM-39C.md`](PROPOSTA-ITEM-39C.md). Onde a implementação reviu esta proposta, valem as §13 e §14.
**Base:** `main` em `1a26e91`, com os itens 37, 38, 39a, 39b e 39c-1 em produção.
**Cobre:** OPS-10 (reembolso), o pagamento recebido depois do cancelamento (proposta do item 39, §3.2) e a conciliação manual com o extrato.

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação, **[L]** questão jurídica a confirmar com orientação profissional (esta proposta não é parecer jurídico).

---

## Resumo

1. **Um livro de movimentos por pedido**, separado do status:
   - recebimentos, saídas (reembolso ou estorno pelo banco) e aplicações de valor num pedido novo;
   - só se acrescentam linhas; nada é alterado nem apagado.
2. **Correção auditável:** um lançamento errado é anulado por outro, com motivo, quem e quando. O original continua visível.
3. **Sem registro duplicado:**
   - uma chave por envio do formulário (repetir não duplica);
   - o identificador da transação no extrato só pode ser usado uma vez;
   - um aviso quando já existe um lançamento igual sem identificador.
4. **Valores calculados, nunca gravados:** recebido, devolvido, aplicado, líquido e a situação do pedido. Por exemplo: entrada parcial, restante a receber, excedente, a devolver.
5. **Pedido cancelado com dinheiro recebido aparece como "a devolver" pelo valor integral.** Nenhum desconto (de material ou de outra natureza) é presumido. Uma retenção só existirá se a Ana decidir, com orientação jurídica, e numa etapa própria.
6. **Pagamento depois do cancelamento:** é registrado no pedido cancelado e se resolve por reembolso ou por aplicação num pedido novo, com os dois lados ligados.
7. **Conciliação manual:** um relatório por período, com totais por dia e o identificador do extrato, para conferir contra o extrato do banco.
8. **Duas etapas:**
   - **39c-2a**, o livro e o registro manual, depende de poucas decisões;
   - **39c-2b**, a confirmação de pagamento com valor, a aplicação em pedido novo e o Financeiro calculado pelo livro, depende das decisões comerciais da §10.2.

---

## 1. Fatos que orientam o desenho

- **[F] Não existe registro de dinheiro:**
  - "Confirmar pagamento" é só a mudança de status, de aguardando para pago, depois da conferência manual do extrato (roteiro da 39a);
  - não há valor recebido, data, identificação da transação, reembolso nem saldo devolvido.
- **[F] Valores do pedido** (`orders`, `numeric(10,2)`):
  - `total` e `deposit` (entrada, 50% do total, arredondada para cima no centavo);
  - `balance` (restante, "pago na entrega", segundo `src/lib/pricing/calculate.ts`).
- **[F] O PIX é estático e não expira.** O txid é o código do pedido sem hífen. O cliente pode pagar depois do cancelamento, ou pagar duas vezes, com o copia-e-cola guardado.
- **[F] O Financeiro do painel deduz os números do status:**
  - "entrada recebida" = pedido pago ou além;
  - "a receber na entrega" = `balance` dos pagos ainda não entregues.
  - Não há como saber se o restante foi recebido, nem quanto.
- **[F] Cancelamento (39c-1):** cancela e devolve o material ao estoque, mas não trata de dinheiro.
- **[F] Produção:** 14 pedidos, todos de teste e cancelados. Nenhum pedido real.
- **[I] O extrato do banco é a única fonte da verdade sobre o dinheiro.** Sem integração bancária, o livro é um registro manual, conferido contra o extrato.

---

## 2. Princípios

| Princípio | Por quê |
|---|---|
| Só acréscimos; correção por anulação | Registro financeiro auditável: o que foi lançado, por quem e quando, e por que foi corrigido |
| Valores derivados, não gravados | Um saldo gravado pode divergir dos lançamentos; uma soma não diverge |
| Status e dinheiro separados | A matriz de status (item 37) não muda e nenhum status novo é criado. O dinheiro tem a sua própria trilha |
| Nenhuma presunção | Sem desconto no reembolso; sem "recebido" para pedido antigo sem registro (o mesmo princípio da 39c-1) |
| Atomicidade e corridas resolvidas no banco | O mesmo padrão dos itens 37, 38 e 39c-1: funções que travam o pedido, conferem e gravam juntas |
| Só a administração registra e lê | Dado financeiro; o cliente não vê o livro nesta etapa |

---

## 3. Modelo de dados

### 3.1 Tipos de movimento

| Tipo | Efeito no líquido do pedido | Exemplo | Tem identificador do extrato? |
|---|---|---|---|
| `recebimento` | + valor | PIX da entrada; restante na entrega; pagamento depois do cancelamento | Sim, quando houver |
| `saida` (motivo `reembolso`) | − valor | Devolução do PIX ao cliente | Sim, quando houver |
| `saida` (motivo `estorno_banco`) | − valor | O banco devolveu um PIX recebido (contestação ou fraude), sem ação da loja | Sim, quando houver |
| `aplicacao_saida` / `aplicacao_entrada` | − no pedido de origem, + no de destino | Valor de um pedido cancelado usado na entrada de um pedido novo | Não (não passa pelo banco) |
| `anulacao` | Desfaz o efeito de um lançamento | Lançamento digitado errado, ou que nunca aconteceu | Não |

**Anular e estornar são coisas diferentes:**
- a **anulação** diz que o lançamento estava errado: aquele dinheiro não se moveu;
- o **estorno pelo banco** diz que o dinheiro entrou e depois saiu.

### 3.2 Tabela `movimentos_do_pedido` [R]

| Campo | Regra |
|---|---|
| `id` | uuid |
| `order_id` | pedido; obrigatório; nunca apagado em cascata |
| `tipo`, `motivo` | Os da §3.1 |
| `valor` | `numeric(10,2)`, **maior que zero**, o mesmo tipo dos valores de `orders` |
| `data_no_banco` | Quando aconteceu no extrato; obrigatória em recebimento e saída |
| `meio` | `pix`, `dinheiro`, `cartao`, `outro` (lista a confirmar, decisão D6) |
| `id_no_extrato` | Identificador da transação (no PIX, o identificador fim a fim que aparece no comprovante e, em geral, no extrato). Opcional; **único entre os lançamentos não anulados** quando informado (revisto na §13: pode ser usado de novo depois de anulado) |
| `anula_id` | Na anulação: o lançamento anulado. Único: cada lançamento é anulado no máximo uma vez. Anulação não se anula |
| `par_id` | Na aplicação: liga a saída de um pedido à entrada do outro |
| `motivo_texto` | Obrigatório na anulação; opcional nos demais. Orientação de não escrever dados pessoais |
| `chave` | Gerada quando o formulário abre; **única**. Reenviar com a mesma chave devolve o lançamento existente |
| `registrado_por`, `registrado_em` | Quem (`auth.uid()`) e quando (horário do servidor) |

- **Imutável:** uma guarda recusa UPDATE e DELETE de qualquer papel, inclusive o servidor (service role), como a guarda do registro de devolução da 39c-1. INSERT só pelas funções da §4.
- **Fora do alcance da API:** RLS ligado; a administração lê pelas funções ou por uma política só de leitura; cliente e visitante não leem.
- **Nos backups:** é registro financeiro, ao contrário dos dados efêmeros da 39b. Entra no backup e na restauração.
- **[I] Dados pessoais:** não se grava nome, CPF ou conta de quem pagou. O identificador do extrato basta para conciliar. [L] Confirmar o prazo de guarda (LGPD e obrigações fiscais).

### 3.3 Situação financeira (calculada)

Para cada pedido, contando só os lançamentos não anulados:
- **Entradas (E):** recebimentos + aplicações recebidas.
- **Saídas (S):** reembolsos + estornos + aplicações enviadas.
- **Líquido (L):** E − S.

| Pedido | Situação | Condição |
|---|---|---|
| Ativo (não cancelado) | Sem registro | Nenhum lançamento, e o status já passou de "aguardando" (pedido confirmado antes da 39c-2, ou confirmado sem valor) |
| | Entrada pendente | L = 0, aguardando pagamento |
| | **Entrada parcial** | 0 < L < entrada: "faltam R$ X da entrada" |
| | Entrada coberta | entrada ≤ L < total: "restante a receber: R$ total − L" |
| | Quitado | L = total |
| | **Excedente** | L > total: "R$ L − total a mais" |
| Entregue | Restante sem registro | L < total: possível restante recebido e não lançado, a conferir |
| Cancelado | Nada a devolver | L = 0 |
| | **A devolver** | L > 0: **o valor integral**, sem desconto |
| Qualquer | **Inconsistente** | L < 0 (só por estorno do banco depois de um reembolso): "R$ X a recuperar" |

Listas do painel tiradas daqui: **"A devolver"**, **"Excedentes"** e **"Entradas parciais"**.

---

## 4. Operações (funções do banco, só administração)

Todas seguem o padrão de `cancelar_pedido`:
- `SECURITY DEFINER` com `is_admin`;
- EXECUTE só para `authenticated`;
- trava a linha do pedido (`FOR UPDATE`), com `lock_timeout` curto;
- confere, grava e devolve o lançamento.

Os erros trazem SQLSTATE e um motivo legível pelo painel (como os 22023 da 39c-1).

| Função | O que faz | Recusa quando |
|---|---|---|
| `registrar_recebimento(pedido, valor, data, meio, id_extrato, observacao, chave, confirmo_repetido)` | Lança um recebimento. Vale para pedido cancelado (pagamento depois do cancelamento) | Valor ≤ 0; data no futuro; `id_extrato` já usado; **lançamento igual** (mesmo pedido, tipo, valor e data, sem identificador) sem `confirmo_repetido` |
| `registrar_saida(pedido, motivo, valor, data, meio, id_extrato, observacao, chave)` | Reembolso ou estorno pelo banco | ~~Reembolso maior que o líquido~~ **Revisto na §13:** é um fato; registrado com confirmação explícita, e o pedido fica "inconsistente". Recusa só o impossível (ex.: devolver de um PIX mais do que ele valia) |
| `aplicar_valor(origem, destino, valor, chave)` | Dois lançamentos ligados por `par_id`, na mesma transação. Trava os dois pedidos em ordem de id (sem travamento mútuo) | Destino cancelado ou entregue; valor maior que o disponível na origem (em pedido cancelado, todo o líquido; em pedido ativo, só o excedente) |
| `anular_movimento(movimento, motivo, chave)` | Lança a anulação. A de uma aplicação anula os dois lados juntos | Já anulado; é uma anulação; motivo vazio; recebimento com devolução apontando para ele (anular a devolução antes). **Revisto na §13:** deixar as saídas maiores que as entradas pede confirmação, não recusa |
| `confirmar_pagamento(pedido, status_esperado, valor, data, meio, id_extrato, chave)` (39c-2b) | Na mesma transação, lança o recebimento e muda o status para pago | Status diferente do esperado (EA007, como na 39c-1); a regra de entrada parcial da decisão D2 |

**Duplicidade, em três camadas [R]:**
1. **Chave do envio:** clique duplo, rede instável e "tentar de novo" devolvem o mesmo lançamento. É a mesma ideia da identificação da compra do item 38. A mesma chave com conteúdo diferente é recusada.
2. **Identificador do extrato único:** a mesma transação do banco não entra duas vezes, nem em pedidos diferentes.
3. **Aviso de lançamento igual sem identificador:** pede confirmação explícita, porque dois pagamentos iguais no mesmo dia podem ser reais (o PIX estático permite).

**Corridas:**
- o pedido travado serializa os lançamentos do mesmo pedido;
- dois reembolsos simultâneos que, juntos, passariam do líquido: um é recusado;
- aplicação × reembolso na mesma origem: idem;
- as aplicações travam os dois pedidos sempre na mesma ordem.

**Resultado incerto:** as ações do painel usam `podeTerGravado` (`src/lib/supabase/erros.ts`, revisão final da 39c-1). Com a chave do envio, repetir é sempre seguro: se o primeiro envio gravou, o segundo devolve o mesmo lançamento.

---

## 5. Casos

| Caso | Como fica |
|---|---|
| **Pagamento parcial da entrada** | Lançado como recebimento; situação "entrada parcial, faltam R$ X". Confirmar o pedido assim depende da decisão D2 |
| **Restante pago na entrega** | Lançado como recebimento, com o meio (D6). [R] O painel oferece o lançamento ao "Confirmar entrega"; obrigatório ou não, decisão D6 |
| **Excedente** (pagou a mais ou duas vezes) | Situação "excedente". Resolve-se por reembolso do excedente ou por aplicação num pedido novo (D3) |
| **Pagamento depois do cancelamento** | Lançado no pedido cancelado; aparece em "A devolver" pelo valor integral. Resolve-se por reembolso ou aplicação (D4) |
| **Aplicação num pedido novo** | O cliente faz o pedido novo pelo site, que reserva o material, gera o PIX e aplica os limites da 39b. A administradora aplica o valor; a entrada do novo fica coberta e o pedido pode ser confirmado sem novo recebimento (39c-2b). [I] O site ainda mostra o PIX da entrada do pedido novo: a administradora avisa o cliente para não pagar (ver riscos) |
| **Cancelamento de pedido pago** | O cancelamento (39c-1) não mexe no dinheiro. Depois dele, o pedido aparece em "A devolver" pelo líquido integral, e o diálogo de cancelamento avisa "há R$ X recebidos". O reembolso é lançado quando feito no banco |
| **Reembolso parcial** | Possível no livro: o pedido continua em "A devolver" pelo que falta. **Não existe "retido"**: a diferença continua aparecendo até ser devolvida ou até existir uma regra aprovada (§10.3) |
| **Estorno pelo banco** | Lançado como saída (motivo `estorno_banco`). Se o valor já tinha sido reembolsado, o pedido fica "inconsistente, R$ X a recuperar" |
| **Lançamento errado** | Anulado com motivo e lançado de novo, certo. Os dois continuam visíveis |
| **PIX recebido sem pedido identificado** | Fora do livro nesta etapa (não há pedido onde lançar). O roteiro da 39a ajuda a identificar; sem identificação, devolver ao pagador é decisão da Ana (D5) |

---

## 6. Conciliação manual com o extrato

- **Relatório por período,** pela data no banco:
  - cada recebimento e cada saída, com o código do pedido, valor, meio e identificador do extrato;
  - totais por dia e do período, separados por meio;
  - filtro "sem identificador do extrato", que são os mais difíceis de conferir.
- **Roteiro de conferência,** no próprio relatório:
  1. Cada PIX do extrato no período aparece no relatório (pelo identificador, ou por valor e data).
  2. Cada lançamento do relatório aparece no extrato.
  3. Diferença: lançar o que falta ou anular o que está errado, com motivo.
- **[R] Registro da conferência (opcional, 39c-2b):** uma linha só de acréscimo, com período, totais conferidos, quem e quando. Mostra até onde o livro já foi conciliado.
- **Fora desta etapa:** importação de extrato (OFX/CSV) e integração com o banco.

---

## 7. Painel

- **Cartão "Pagamentos" no pedido:**
  - a situação (§3.3) e os lançamentos, com os anulados riscados e o motivo;
  - botões "Registrar recebimento", "Registrar reembolso" e "Aplicar em outro pedido".
  - Os formulários vêm sem valor pré-preenchido, salvo onde a Ana decidir. Por exemplo, a entrada no "Confirmar pagamento" (D1).
- **Listas:** "A devolver", "Excedentes", "Entradas parciais".
- **Cancelamento:** o diálogo da 39c-1 ganha a linha "há R$ X recebidos: depois de cancelar, o pedido fica em A devolver".
- **Financeiro (39c-2b):**
  - passa a somar o livro, e não o status;
  - os pedidos "sem registro" aparecem à parte, sem presumir valor.
- **Cliente:** nada muda nesta etapa. [R] Numa etapa futura, o acompanhamento pode mostrar "entrada coberta" para o pedido com valor aplicado.

---

## 8. Dados existentes, compatibilidade e reversão

- **Pedidos existentes:** nenhum lançamento é criado por presunção. Os 14 de produção são de teste e estão cancelados. **Revisto na §13:** ficam "anteriores ao registro", sem conclusão sobre o dinheiro (um deles teve pagamento confirmado).
- **Painel publicado durante a implantação:**
  - a 39c-2a é aditiva (tabela e funções novas); o painel anterior continua funcionando;
  - na 39c-2b, se a confirmação passar a exigir valor (D1), o padrão é o da 39c-1: [R] o banco **não** bloqueia a confirmação sem valor na primeira versão. O painel novo só oferece a confirmação com valor, e o painel anterior continua confirmando sem valor durante a janela. Bloquear no banco fica para depois, se a Ana quiser.
- **Reversão:**
  - recusada se houver qualquer lançamento (registro financeiro não se apaga);
  - trava a tabela antes de conferir, como a correção da reversão da 39c-1;
  - roda numa transação.

---

## 9. Testes (quando implementado)

- **Banco:**
  - só acréscimo (UPDATE e DELETE recusados para todos os papéis);
  - anulação (uma vez só; não anula anulação; motivo obrigatório; não deixa saídas maiores que entradas);
  - chave repetida devolve o mesmo lançamento; com conteúdo diferente, é recusada;
  - identificador do extrato único;
  - aviso de lançamento igual;
  - reembolso acima do líquido recusado;
  - aplicação com os dois lados juntos;
  - situação de cada caso da §3.3;
  - permissões (cliente, visitante, service role).
- **Corridas:** clique duplo com a mesma chave; dois reembolsos que juntos passam do líquido; aplicação × reembolso na mesma origem; duas aplicações em direções opostas (sem 40P01); confirmação × cancelamento.
- **Compatibilidade pela API:** o painel publicado durante e depois da migration; reversão recusada com lançamentos, inclusive durante um lançamento em andamento.
- **Navegador:** formulários; listas; pagamento depois do cancelamento até o reembolso; aplicação num pedido novo; resultado incerto e repetição.
- **Unitários:** situação derivada; mensagens por motivo; `podeTerGravado`.

---

## 10. Decisões

### 10.1 Técnicas (minhas, para os revisores)

T1. Livro só de acréscimos, imutável por guarda; correção por anulação.
T2. `numeric(10,2)` e valor maior que zero; o sinal vem do tipo.
T3. Os tipos da §3.1, com anulação separada de estorno.
T4. Duplicidade em três camadas (§4).
T5. Trava por pedido; aplicações travam os dois pedidos em ordem de id.
T6. ~~Invariante: as saídas não passam das entradas~~ **Revisto na §13:** fatos são registrados mesmo quando deixam o pedido inconsistente, com confirmação explícita; operações internas (aplicação, 39c-2b) continuam recusadas além do disponível.
T7. Situação calculada, nunca gravada.
T8. Status e dinheiro separados; nenhum status novo.
T9. Pedidos existentes sem lançamento presumido.
T10. Na primeira versão, o banco não bloqueia a confirmação sem valor.
T11. Reversão recusada com lançamentos, com trava.
T12. Só administração; o cliente não vê o livro.
T13. **Pedido cancelado deve o líquido integral; não existe retenção nem desconto** sem regra aprovada (§10.3).
T14. Sem dados pessoais do pagador no livro.

### 10.2 Comerciais (dependem da Ana)

| | Decisão | Recomendação |
|---|---|---|
| D1 | A confirmação de pagamento exige valor e data? | [R] Sim, com a entrada pré-preenchida e editável. É o único momento em que o extrato já foi conferido |
| D2 | Entrada parcial: confirmar o pedido mesmo assim, ou esperar o complemento? | [R] Esperar o complemento; confirmar só com aviso explícito, em caso excepcional |
| D3 | Excedente: devolver sempre, ou oferecer uso num pedido novo? Tolerância para centavos? | [R] Oferecer as duas opções ao cliente; sem tolerância automática (diferença de centavos também aparece) |
| D4 | Pagamento depois do cancelamento: reembolso integral ou pedido novo, à escolha do cliente | [R] Como na proposta do item 39, §3.2 |
| D5 | Reembolso: prazo e forma (devolução do PIX pelo app do banco ou transferência); PIX sem pedido identificado | [I] O banco costuma permitir devolver um PIX recebido por até 90 dias; conferir no banco da loja |
| D6 | Restante: como é recebido (PIX, dinheiro, cartão) e se o lançamento é obrigatório ao confirmar a entrega | [R] Lançar sempre; obrigatório ao "Confirmar entrega" |
| D7 | Valor aplicado em pedido novo: tem prazo para ser usado? | Depende também de orientação jurídica (L2) |
| D8 | Quem registra | Hoje só há a Ana como administradora |

### 10.3 Jurídicas [L] (orientação profissional antes de qualquer regra)

- **L1. Direito de arrependimento** (CDC, art. 49): nas compras fora do estabelecimento, 7 dias e devolução imediata dos valores pagos, atualizados. Falta saber se se aplica, e como, a produto personalizado. O CDC não traz exceção expressa, e o tema é discutido.
- **L2. Entrada e cancelamento a pedido do cliente:**
  - se alguma parte pode ser retida (arras do Código Civil, arts. 417 a 420, diante das cláusulas abusivas do CDC, art. 51), em que casos e com que limite;
  - se o custo do material usado pode ser descontado;
  - se um crédito para pedido novo pode substituir o reembolso, e com que prazo.
  - **Até essa orientação, nenhum desconto e nenhuma retenção (T13).**
- **L3. Informação ao cliente** (Decreto 7.962/2013): o que a política de cancelamento e reembolso precisa dizer no site, e como o cliente exerce o arrependimento. Junto com o OPS-12, a política de privacidade.
- **L4. Atualização monetária** no reembolso: quando e como.
- **L5. Fiscal:** emissão de nota, guarda de comprovantes e o regime da loja (com o contador).
- **L6. LGPD:** prazo de guarda do livro e dos comprovantes; minimização dos dados do pagador.

---

## 11. Etapas, riscos e implantação

**39c-2a (o livro):**
- tabela, guarda, funções de recebimento, saída e anulação;
- situação calculada, cartão "Pagamentos", listas;
- aviso no cancelamento e relatório de conciliação.
- Depende só de D5 e D6 (meios e forma do reembolso, que podem começar com "outro").
- Migration aditiva, com ensaio, trava e o mesmo procedimento da 39c-1.

**39c-2b (fluxos):**
- confirmação de pagamento com valor;
- aplicação em pedido novo;
- Financeiro pelo livro;
- registro opcional da conciliação.
- Depende de D1 a D4 e D7.

**Fora do código, depende da §10.3:** retenção ou desconto, prazo do crédito e o texto da política no site.

**Riscos:**
- [I] **Erro de digitação:** o livro é manual. O erro se corrige por anulação, que fica visível; a conciliação periódica é a defesa.
- [I] **Duplicidade sem identificador do extrato:** o aviso exige confirmação, mas não impede um segundo lançamento confirmado por engano. A conciliação o encontra.
- [I] **Pedido novo coberto por valor aplicado:** o site ainda mostra o PIX da entrada, e o cliente pode pagar de novo. O pagamento a mais aparece como excedente; a mitigação no site fica para uma etapa futura.
- [I] **Mais trabalho na confirmação** (valor e data). É o custo do registro.
- [F] **Sem custo novo:** nenhum serviço externo.

---

## 12. Fora desta proposta

- Integração bancária e importação de extrato.
- Pagamento por cartão ou por outro meio no site.
- Livro visível ao cliente.
- Nota fiscal.
- Retenção ou desconto no reembolso (§10.3).

---

## 13. Implementação da 39c-2a (2026-12-14, local, não publicada)

**Branch:** `item39c2a-livro`, **PR #49** (não mesclado). **Migration:** `supabase/migrations/20261216000000_livro_financeiro.sql` (NÃO aplicada em produção). **Reversão:** `supabase/rollbacks/20261216000000_livro_financeiro_down.sql`.

### 13.1 Decisões da Ana (2026-12-14)

| Decisão | Onde entra |
|---|---|
| Exigir valor e data do recebimento na confirmação do pagamento | 39c-2b (fluxo de confirmação) |
| Aguardar o complemento da entrada antes de confirmar | 39c-2b; na 2a, a situação "entrada parcial" e o lembrete com só o que falta |
| Cliente escolhe entre reembolso e aplicação do excedente em pedido novo | 2a: reembolso; 2b: aplicação |
| Pagamento depois do cancelamento: reembolso integral ou aplicação em pedido novo, com a concordância do cliente e estoque | 2a: registro e "a devolver"; 2b: aplicação |
| Preferir a devolução pelo PIX original | 2a: meio "devolução do PIX original", apontando o recebimento devolvido |
| Registrar obrigatoriamente o restante, inclusive na entrega | 2a: registro manual; 2b: obrigatório ao "Confirmar entrega" |
| Registrar os meios efetivamente usados | 2a: PIX, dinheiro, cartão de débito e de crédito, transferência, outro (com descrição) |
| Sem expiração de créditos nesta etapa | 2b (aplicação) |
| Só a administração registra | 2a |

Nenhuma retenção, desconto de material ou regra de reembolso que dependa de orientação jurídica foi implementada (OPS-13).

### 13.2 Complementos técnicos: avaliação e tratamento

| Complemento | Avaliação | Tratamento |
|---|---|---|
| Confirmação sem duplicar recebimentos já registrados | **[F]** É da 39c-2b (o fluxo de confirmação). A 2a já entrega a peça de que ele precisa: a situação calculada pelo banco | **[R] 2b:** `confirmar_pagamento` usa o que já foi registrado. Com o líquido ≥ entrada, confirma sem lançamento novo. Com menos, lança só a diferença (com a chave do envio) ou recusa até o complemento (decisão: aguardar). Nunca lança a entrada inteira por presunção |
| Reutilizar o identificador bancário de um lançamento anulado, sem duplicidade efetiva | **[F]** A proposta tinha unicidade em todo o livro; impediria a correção legítima (lançado no pedido errado, anulado, lançado de novo no certo) | Unicidade **entre os não anulados**, garantida na função com trava por identificador: o registro e a anulação do mesmo identificador nunca correm juntos. Um índice único não serve: não enxerga anulações sem tornar o lançamento mutável |
| TXID do pedido × identificador da transação | **[F]** O txid é o mesmo em todo pagamento do pedido (o PIX é estático); o identificador fim a fim é de UM pagamento | Campos e rótulos separados; o banco e a tela recusam o código ou o txid do pedido no lugar do identificador. Formato do PIX conferido (32 caracteres: uma letra, 20 números, 11 letras ou números). **[I]** Conferir com um comprovante real do banco da loja |
| Chave de idempotência diante de falha e recarga | **[F]** Uma chave nova a cada tentativa duplicaria o lançamento quando a resposta se perde depois de gravar | A chave nasce quando o formulário abre e fica no navegador com o rascunho, até o resultado ser certo. Resposta perdida: a ação procura o lançamento pela chave (achou = gravado). Recarga: o aviso e o rascunho voltam com a mesma chave. Sem armazenamento no navegador, o aviso de lançamento igual e o identificador continuam como defesa |
| Pagamento parcial sem orientar a pagar a entrada inteira de novo | **[F]** O site mostrava o PIX da entrada inteira até a confirmação, e o lembrete da 39a mandava a entrada inteira | Lembrete: o recebido, o que falta e um PIX só do que falta. Sacola: sem o PIX da entrada inteira, com o que falta. Acompanhamento público: aviso neutro, sem valores (basta o código para consultar). Leitura pelo servidor, por uma função que só ele executa; se falhar, as telas ficam como antes do livro |
| Registro fiel de fatos, inclusive reembolsos indevidos e inconsistências | **[F]** A proposta recusava reembolso maior que o líquido: o livro divergiria do banco num caso real | Fatos (recebimento, saída, anulação) são registrados com confirmação explícita quando deixam o pedido inconsistente. A situação "inconsistente" mostra o valor a recuperar. Recusado só o impossível ou malformado. Operações internas da 2b (aplicação) continuam limitadas ao disponível |
| Aplicações entre pedidos: consentimento, associação e atomicidade | **[F]** É da 39c-2b | **[R] 2b:** a aplicação registra como o consentimento foi dado (meio e data, obrigatórios) e confere que os dois pedidos são do mesmo cliente (telefone normalizado; outro cliente só com justificativa). Os dois lados entram numa transação, travando os pedidos em ordem de id |
| Externas × internas, sem dupla contagem | **[F]** Uma aplicação não passa pelo banco | Conciliação e Financeiro contam só recebimentos e saídas (externos). A aplicação (2b) é interna: muda o líquido dos dois pedidos, nunca os totais da conciliação. A conciliação da 2a já filtra por tipo |
| Pedidos antigos sem informação financeira | **[F]** A proposta presumia "nada a devolver" | "Anterior ao registro financeiro" para todo pedido criado antes do livro e sem lançamento, em qualquer status, sem conclusão. Com lançamento, a situação é calculada e marcada. Pedido do livro, cancelado sem lançamento: "nenhum lançamento registrado", nunca "nada a devolver" |
| Registros preservados em reversões e restaurações | **[F]** A reversão da 39c-1 aceitava confirmação; a restauração não conferia o conteúdo dos registros nem se as guardas continuavam ativas | Reversão: recusa com qualquer lançamento, **sem confirmação que libere**, travando a tabela antes de conferir (testado com um lançamento em andamento). Restauração: a impressão digital passou a comparar os checksums do livro e dos registros de reserva e de devolução, e o estado ativo de cada gatilho; ensaiada com registros reais (21/21) |

### 13.3 O que foi feito

- **Banco (uma migration, aditiva):**
  - `movimentos_do_pedido` (só acréscimos: guarda contra UPDATE, DELETE, TRUNCATE e INSERT direto, para todos os papéis, inclusive o dono);
  - `livro_financeiro` (o início do livro);
  - `registrar_recebimento`, `registrar_saida`, `anular_movimento` (só administração; trava o pedido e, quando há identificador, a transação);
  - a visão `situacao_financeira` (só administração);
  - `entrada_recebida` (só o servidor, para as telas do cliente).
  - Pedido com lançamento não pode ser apagado.
- **Painel:**
  - cartão "Pagamentos" no pedido (situação, lançamentos, anulados riscados com o motivo, formulários sem valores pré-preenchidos, confirmação explícita dos fatos, rascunho com a chave);
  - página "Pagamentos" (pendências por situação e conciliação por período, com totais por dia e por meio, anulados à parte e o roteiro de conferência);
  - aviso no diálogo de cancelamento ("há R$ X recebidos…");
  - lembrete da 39a com entrada parcial;
  - roteiro de conferência que pede o registro do recebimento.
- **Cliente:** sacola e acompanhamento não pedem a entrada inteira depois de um pagamento parcial.
- **Ferramentas:**
  - a regra de erros do item 38 aceita `null` nos campos de texto (como o supabase-js devolve);
  - a impressão digital do backup passou a conferir o conteúdo dos registros e as guardas ativas;
  - a limpeza dos testes apaga os lançamentos dos pedidos de teste antes (só no banco local, com as guardas desligadas na sessão).

### 13.4 Testes (ambiente local)

| Suíte | Resultado | Novo |
|---|---|---|
| `pnpm test:db` | 250/250 | `financeiro.sql` (38) |
| `pnpm test` | 242/242 | regras da tela, rascunho, lembrete (18); ações (10); sacola com pagamento registrado e com falha na leitura (2) |
| `pnpm test:concorrencia` | 31/31 | `financeiro.mjs` (5): mesma chave em duas abas; mesma transação em dois pedidos; anular × registrar de novo; dois reembolsos que juntos passam do recebido; cancelar × registrar |
| `pnpm test:compat` | 42/42 | `postgrest-financeiro.mjs` (9): o app publicado intacto; permissões pela API; reversão recusada, inclusive durante um lançamento; reversão limpa; migration com tráfego |
| `pnpm test:pagamentos` (novo, navegador) | 8/8 | Formulário vazio e txid barrado; entrada parcial no painel, no lembrete e no acompanhamento; lançamento igual e anulação; resposta perdida depois de gravar, recarga e reenvio sem duplicar; cancelamento com dinheiro, devolução pelo PIX original e duas confirmações seguidas; pendências e conciliação |
| `pnpm test:backup-registros` (novo) | 6/6 | Restauração com lançamentos, anulação e devolução: conteúdo e guardas iguais (21/21) |
| `test:painel`, `test:devolucao`, `test:revisao`, `test:checkout`, `test:limites` | 7, 8, 11, 20, 11 | — |
| `tsc`, `next build` | OK | — |
| Lint | 9 (os mesmos do HIG-8) | — |

### 13.5 Publicação: recomendação

**[R] Integrar e publicar a 39c-2a junto com a 39c-2b,** num só deploy, com as duas migrations aplicadas em sequência. A 2a sozinha deixaria informações contraditórias:
- todo pedido confirmado depois dela apareceria como "pago sem lançamento", porque "Confirmar pagamento" ainda não registra o recebimento;
- o Financeiro continuaria somando pelo status, e a página Pagamentos pelo livro: dois números para a mesma coisa;
- "Confirmar entrega" não exigiria o restante.

A 2a fica no PR funcional, sem publicação. A 2b é construída por cima, na mesma branch ou numa empilhada, e as duas passam juntas pela revisão final e pela implantação com trava.

**Alternativa (não recomendada):** publicar a 2a antes, com a página Pagamentos e o cartão escondidos do menu até a 2b. Isso só adia a contradição e acrescenta um estado a mais para testar.

### 13.6 Riscos residuais

- [I] **O livro é manual:** depende de a administradora lançar; a conciliação periódica é a defesa contra esquecimento e erro de digitação.
- [I] **Formato do identificador do PIX:** conferido pela estrutura do padrão (32 caracteres). Se o banco da loja mostrar outro formato, o campo é opcional; conferir com um comprovante real.
- [I] **Sem armazenamento no navegador** (modo privado), a chave do envio vive só enquanto a página estiver aberta. Restam o aviso de lançamento igual e o identificador da transação.
- [F] **A sacola só atualiza o aviso de pagamento parcial ao recarregar a página.** No mesmo acesso em que a compra foi feita, ela mantém o PIX recebido na criação. O aviso aparece na próxima visita.
- [F] **A sacola com pagamento parcial foi testada pelo servidor (unitários), não no navegador;** o acompanhamento e o lembrete foram testados no navegador.
- [F] **Prévias da Vercel usam o banco de produção, que ainda não tem o livro.** Numa prévia deste PR, o cartão "Pagamentos" avisa que não conseguiu ler e o resto da página do pedido funciona (testado tirando a leitura no banco local); a página "Pagamentos" falha. Não usar a prévia para operar pedidos.
- [F] **A lista de anulados da conciliação é lida por id.** Num período com muitos lançamentos (centenas), a consulta deve ser paginada; não é o caso hoje.
- [L] **Pendências jurídicas (OPS-13):** retenção, desconto, prazo e forma do reembolso, política no site, atualização monetária, guarda de comprovantes e dados.

### 13.7 Próximos passos recomendados

1. Revisão do PR funcional da 2a.
2. Autorização da 39c-2b com o desenho da §13.2:
   - confirmação de pagamento com valor e data, usando o já registrado e aguardando o complemento;
   - restante obrigatório ao "Confirmar entrega";
   - aplicação entre pedidos com consentimento, associação e atomicidade;
   - Financeiro pelo livro, só com movimentos externos;
   - registro opcional da conciliação.
3. Implantação conjunta da 2a e da 2b, com o procedimento da 39c-1 (leitura, backup e linha de base, ensaio, trava, conferência, merge, fumaça sem escrita, verificação pela Ana).
4. Em paralelo: OPS-11 (hospedagem comercial), OPS-12 (política de privacidade) e OPS-13 (orientação jurídica).

---

## 14. Implementação da 39c-2b (2026-12-14, local, não publicada)

**Branch:** `item39c2b-fluxos`, **PR #50**, empilhado sobre a da 2a (`item39c2a-livro`, PR #49). **Migration:** `supabase/migrations/20261217000000_fluxos_financeiros.sql` (NÃO aplicada). **Reversão:** `supabase/rollbacks/20261217000000_fluxos_financeiros_down.sql`.

A migration e a reversão são geradas a partir dos textos exatos das migrations anteriores: o gatilho de status da 39c-1 e as funções da 2a. Assim a reversão devolve o que havia, conferido por md5.

### 14.1 Ajustes na 39c-2a

| Ajuste | Por quê | Teste |
|---|---|---|
| Confirmação explícita só com `TRUE` | **[F] Confirmado:** com `NOT p_confirmo AND ...`, um parâmetro `NULL` (null pela API) tornava a condição nula e pulava a confirmação. O lançamento igual, a saída maior que o recebido e a anulação inconsistente eram registrados sem confirmação | `financeiro.sql`: os testes com NULL falhavam antes |
| "Lançamento igual" passa a considerar o meio | 5,00 em PIX e 5,00 em dinheiro no mesmo dia são fatos distintos. Pedir confirmação nesse caso era falso alarme | `fluxos.sql` (entrega com o restante em dinheiro) |

### 14.2 Complementos técnicos: avaliação e tratamento

| Complemento | Tratamento |
|---|---|
| Usar os recebimentos já registrados, sem duplicar | `confirmar_pagamento` soma o já registrado. Com a entrada coberta, confirma sem lançamento novo. Com recebimento informado, lança só ele, com a chave do envio (o mesmo envio de novo devolve o mesmo resultado) |
| Não confirmar com o líquido insuficiente | Recusa (`entrada_insuficiente`, com o que falta), e **nada fica gravado**, nem o recebimento informado. A tela oferece "Registrar só o recebimento": o pedido continua aguardando o complemento |
| Não presumir que a diferença foi paga | Nada vem preenchido. O que falta aparece como informação, nunca como valor proposto |
| Entrega: considerar o registrado e exigir o recebimento ocorrido, sem lançamento fictício | `confirmar_entrega`: com o restante registrado, ou com a declaração explícita de que ficou saldo a receber. Sem nenhum dos dois, recusa (`restante_pendente`). Com o saldo declarado, a situação fica "Entregue com saldo a receber" |
| Atomicidade entre lançamento e status | Na mesma função e transação. O gatilho de status só aceita "pago" e "entregue" sinalizados por elas, presos ao pedido |
| Encerrar os caminhos legados | **[R] Encerrados no banco.** O UPDATE direto (painel publicado, API, servidor, SQL comum) não confirma pagamento nem entrega (23514, `confirmar_pelo_livro`). No app, `updateOrderStatus` recusa esses destinos. **Implantação segura:** na janela entre a migration e o deploy, o painel publicado recebe a recusa e nada muda. Hoje não há pedido ativo em produção |
| Falha na leitura do livro não volta a mostrar o PIX integral | Sacola: sem PIX, com "Não foi possível verificar o pagamento agora", prazo escondido e "Verificar de novo". Acompanhamento: aviso neutro, sem pedir a entrada |
| Atualizar a tela ao voltar do app do banco | A sacola consulta de novo o pedido que aguarda pagamento quando a página volta a ficar visível, no máximo uma vez a cada 15 s. Pagamento parcial, aplicação ou confirmação aparecem sem recarregar |
| Sem cobrança integral com a entrada coberta, inclusive por aplicação | O líquido inclui as aplicações recebidas. Entrada coberta: "Recebemos o pagamento da entrada", sem PIX nem prazo |
| Testar no navegador | `pnpm test:fluxos`, com 7 verificações: sacola com PIX → parcial percebido ao voltar à página → coberta por aplicação → livro indisponível → verificação de novo |
| Privacidade do acompanhamento | Só mensagens neutras, sem valores: basta o código do pedido para consultar |
| Consentimento registrado e confirmação administrativa | `aplicar_valor` exige `cliente_concordou: true`, meio, data (não futura) e descrição (≥ 10 caracteres). A administradora confirma. Tudo fica gravado nos dois lados |
| Telefone não é prova de identidade | O consentimento vale sempre, mesmo com nome e telefone iguais. Qualquer diferença (nome, telefone normalizado, cliente cadastrado) exige confirmar que o dono do valor autorizou (`titulares_diferentes`) |
| Nem no próprio pedido, nem acima do disponível | `mesmo_pedido`; disponível = líquido de um cancelado ou só o excedente de um ativo (`valor_acima_do_disponivel`); e não passar do que falta no destino (`valor_acima_do_devido_destino`). São operações internas, por isso são recusadas, e não registradas com confirmação |
| Atomicidade, idempotência e correção dos dois lados | Os dois lados numa transação, ligados por `par_id`, travando os pedidos em ordem de id. A mesma chave devolve o mesmo par. Anular qualquer lado anula os dois |
| Aplicação × anulação × estorno × devolução do PIX original | **[F] Lacuna do meu desenho, corrigida.** O dinheiro aplicado estava no destino, e o PIX original na origem. Agora a devolução do PIX original pode apontar o PIX do pedido de origem (uma aplicação, não anulada), com o teto somando as devoluções em qualquer pedido. A aplicação usada para isso não pode ser anulada antes da devolução. O estorno pelo banco na origem depois da aplicação deixa a origem "inconsistente", o que é visível e verdadeiro |
| Interno não conta como recebimento externo | A situação separa recebido e saídas (externos) de aplicado de/em outro pedido (internos). A conciliação e o caixa do Financeiro contam só os externos; as aplicações aparecem à parte |
| Relatórios sem truncamento | **[F] Confirmado:** a API devolve no máximo 1000 linhas, e `getStatsOrders` lia os pedidos sem paginar. Agora pagina. Conciliação, pendências e resumo vêm de funções do banco que devolvem um valor só. Teste com 1005 lançamentos: a leitura direta para em 1000; a conciliação e o resumo trazem todos |
| Booleanos NULL | §14.1; as funções novas também exigem `TRUE` (`IS NOT TRUE`) |
| Resultados incertos e chaves | As três ações novas guardam a chave no rascunho. Com a resposta perdida: na confirmação com recebimento, achá-lo pela chave (com o status já mudado) prova a confirmação; sem recebimento, o resultado é incerto, com o status lido; na aplicação, a busca é pela chave do lado de saída |
| Recebido, reembolsado, transferido e devido | Financeiro e cartão do pedido mostram cada um separado; a posição lista o que falta receber, o que falta devolver, excedentes e inconsistências |
| Caixa × faturamento × lucro | Financeiro: "caixa" (externo, pela data no banco), "aplicado entre pedidos" (interno) e "valor dos pedidos (não é caixa)". Lucro não é calculado: o sistema não conhece os custos. No início do painel, "Vendas no mês" ganhou "(valor dos pedidos, não é caixa)", e o que falta receber vem do livro |

### 14.3 O que foi feito

- **Banco:**
  - colunas `par_id`, `pedido_relacionado` e `consentimento` no livro, com os tipos de aplicação;
  - funções: `confirmar_pagamento`, `confirmar_entrega`, `aplicar_valor`, `pix_devolviveis`, `resumo_financeiro`, `conciliacao` e `pendencias_financeiras`;
  - versões novas de `liquido_do_pedido`, `registrar_saida` (devolução do PIX pela aplicação), `anular_movimento` (dos dois lados) e da visão (internos separados);
  - gatilho de status com as duas confirmações pelo livro.
- **Painel:**
  - painel de confirmação de pagamento e de entrega;
  - aplicação em outro pedido, com busca do destino, consentimento e titulares;
  - aplicações no cartão do pedido, com links e consentimento;
  - Financeiro reescrito sobre o livro;
  - início do painel e Pagamentos lendo agregados do banco.
- **Cliente:** falha da leitura sem PIX; nova verificação ao voltar à página; acompanhamento neutro.

### 14.4 Testes (ambiente local)

| Suíte | Resultado | Novo |
|---|---|---|
| `pnpm test:db` | 288/288 | `fluxos.sql` (34); `financeiro.sql` com NULL (40); auxiliares antigos com o atalho de teste para as confirmações (`pg_temp.libera_confirmacoes`), com a matriz conferindo que o UPDATE direto é recusado |
| `pnpm test` | 252/252 | ações da 2b (9); disponível para aplicar; `updateOrderStatus` recusa pago e entregue; sacola com falha de leitura sem PIX |
| `pnpm test:concorrencia` | 36/36 | `fluxos.mjs` (5): confirmar × cancelar; mesma confirmação em duas abas; duas aplicações acima do disponível; aplicar × anular pelos lados opostos; anular o mesmo par pelos dois lados (sem 40P01) |
| `pnpm test:compat` | 50/50 | `postgrest-fluxos.mjs` (8): painel publicado recusado sem mudar nada; API e permissões; truncamento; reversão recusada com aplicação, inclusive em andamento; reversão limpa com md5 da 39c-1 e da 2a; migration com tráfego. Os testes da 39c-1 e da 2a desfazem e reaplicam a 2b em volta deles |
| `pnpm test:fluxos` (novo, navegador) | 7/7 | §14.2 |
| `pnpm test:backup-registros` | 6/6 | Com aplicação entre pedidos (21/21 na restauração) |
| Navegador: pagamentos, painel, devolução, revisão, checkout, limites | 8, 7, 8, 11, 20, 11 | Painel: confirmar pagamento pelo painel de recebimento |
| `tsc`, `next build` | OK | — |
| Lint | 9 (os mesmos do HIG-8) | — |

### 14.5 Riscos residuais

- [I] **O livro e o consentimento são declarações da administradora.** O sistema garante a forma, os limites e a trilha, não a verdade do que foi digitado. A conciliação com o extrato é a defesa.
- [F] **Janela da implantação:** entre a migration e o deploy, o painel publicado não confirma pagamento nem entrega (recusa segura) e não cancela em produção ou pronto (39c-1). Hoje nenhum pedido ativo.
- [F] **Sinalização de transação:** uma sessão SQL direta no banco (dono, servidor com SQL) pode sinalizar a confirmação, como na 39c-1. Pela API, não. É o mesmo limite de confiança dos itens anteriores.
- [F] **Devolução do PIX original pela aplicação:** um passo só. Numa cadeia de duas aplicações, a devolução se registra como transferência, com observação.
- [I] **Paginação das estatísticas:** pedidos criados durante a leitura podem deslocar páginas (uma linha repetida ou pulada). Afeta só os gráficos do início e dos Relatórios; os totais financeiros vêm agregados do banco.
- [F] **Sacola:** a nova verificação acontece ao voltar à página (com intervalo mínimo de 15 s), não em tempo real.
- [F] **Prévias da Vercel** usam o banco de produção, sem o livro: confirmar pagamento numa prévia falha (a função não existe), sem gravar. Não operar pedidos em prévias.
- [L] **OPS-13:** retenção, desconto, prazo e forma do reembolso dependem de orientação jurídica; nada disso foi implementado.

### 14.6 Publicação: o que muda para a Ana

- "Confirmar pagamento" e "Confirmar entrega" passam a pedir o recebimento (valor, data no banco, meio) ou, na entrega, a declaração de saldo.
- O Financeiro mostra o caixa pelo livro: o que não foi lançado não aparece.
- Pedidos antigos (os 14 de teste) ficam "anteriores ao registro".

### 14.7 Procedimento de publicação conjunta (2a + 2b), quando autorizado

1. **Leitura (só leitura):** 24 migrations, a última `20261215000000`; `orders_status_guard` `d909cee3…` (39c-1); nenhum objeto do livro; pedidos por status (de preferência nenhum ativo; com algum aguardando pagamento, ele passa a exigir o registro do recebimento para confirmar).
2. **Backup completo** (com a restauração da estrutura conferida, inclusive gatilhos ativos) e **linha de base**.
3. **Ensaio local a partir do estado da produção:** desfazer 2b e 2a no banco local e aplicar o **script único** (2a + 2b, com os dois registros no histórico, numa transação) com a trava; conferir md5; a segunda aplicação é recusada.
4. **Produção:** o mesmo script, num POST à Management API. **As duas migrations entram juntas ou nenhuma**, sem estado intermediário. Trava:
   - 24 migrations e a última da 39c-1;
   - o gatilho da 39c-1;
   - nomes livres;
   - `lock_timeout` curto.
5. **Conferência:**
   - md5 iguais aos do ensaio; permissões; gatilhos ativos; restrições; 26 migrations; livro vazio; início do livro gravado;
   - linha de base: só objetos novos; nenhum dado alterado (a 2a e a 2b não mexem em `orders`).
6. **Merge:** primeiro o PR da 2b na branch da 2a, sem apagar branches; depois o #49 na `main`, num commit só. Deploy.
7. **Fumaça sem escrita:**
   - rotas;
   - numa transação somente leitura: `confirmar_pagamento` sem admin dá 42501 e, com admin, para na trava; `resumo_financeiro` e `conciliacao` como admin devolvem zeros;
   - a API enxerga as funções e recusa visitante;
   - linha de base igual depois do deploy.
8. **Verificação pela Ana** no painel publicado: Pagamentos, Financeiro e o primeiro pagamento real pelo painel de confirmação.

## 15. Revisão final da 39c-2 (2026-12-14)

Ressalvas dos revisores antes da publicação conjunta. As quatro foram verificadas no código e nos testes; três eram lacunas reais (confirmadas por teste ou por leitura do código) e foram corrigidas na branch da 2b (PR #50). A quarta é uma regra de negócio mantida com registro auditável.

### 15.1 Ressalvas: avaliação e tratamento

| Ressalva | Avaliação | Tratamento | Teste |
|---|---|---|---|
| **1. Devoluções simultâneas do mesmo PIX original** | **[F] Confirmada por teste antes da correção.** Devoluções simultâneas do mesmo PIX de 5,00 na origem (4,00) e no destino da aplicação (3,00) passavam: 7,00 devolvidos. E anular o PIX na origem enquanto o destino registrava uma devolução dele deixava uma devolução apontando um PIX anulado. Causa: as travas eram por pedido (origem e destino são pedidos diferentes) e por identificador da transação (a devolução não tem um) | Trava consultiva por PIX original (`essencia:pix-original:<id>`): em `registrar_saida`, quando a saída devolve um PIX; em `anular_movimento`, ao anular um PIX recebido ou uma devolução. Nas duas, ela vem antes da trava do identificador da transação: a mesma ordem, sem 40P01 | `fluxos.mjs`, corridas 6 e 7 (falhavam antes): a segunda espera e é recusada (`devolucao_acima_do_original`; `anular_devolucoes_antes`) |
| **2. Idempotência das confirmações** | **[F] Confirmada.** No app, `resolverConfirmacao` tomava "o recebimento com a chave existe e o status mudou" como prova de que aquela solicitação confirmou. Um recebimento registrado à parte com a mesma chave, ou uma mudança de status feita por outra pessoa, resultavam em sucesso indevido. No banco, a repetição também era reconhecida pelo recebimento da chave | **Registro das confirmações** (`confirmacoes_do_pedido`), só de acréscimos e com chave única. Guarda o pedido, a operação (pagamento ou entrega), o status anterior, o recebimento informado, o líquido no momento, o saldo declarado, a justificativa, quem registrou e quando. As duas funções exigem a chave (`chave_obrigatoria`). Uma repetição só é reconhecida quando a confirmação daquela chave é do mesmo pedido, da mesma operação e tem o mesmo recebimento (e, na entrega, a mesma justificativa). Qualquer outra correspondência resulta em `chave_reutilizada`. No app, a resposta perdida é resolvida pelo registro: sem ele, o resultado fica **incerto**, com o status lido, nunca como sucesso | `fluxos.sql` §1b: um recebimento registrado à parte com a chave não confirma (EA007 com o status atual); a chave com outro recebimento ou em outro pedido é recusada; UPDATE, DELETE e INSERT direto no registro são recusados (42501). Testes unitários de `resolverConfirmacao` (outra operação e outro pedido resultam em incerto) |
| **3. Cobranças desatualizadas** | **[F] Três lacunas, confirmadas na leitura do código.** (a) `entrada_recebida` cortava a lista em 20 códigos sem avisar, e o app tratava o pedido ausente da resposta como "sem pagamento", ou seja, mostrava o PIX da entrada inteira. (b) Na sacola, uma verificação que falhava mantinha na tela o PIX obtido antes. (c) A situação guardada no aparelho (pagamento registrado, prazo) aparecia antes da verificação desta visita | (a) A função devolve nenhuma linha para mais de 50 códigos, em vez de cortar. No app, um pedido aguardando pagamento que falta na resposta fica como **não verificado**, sem PIX: vale para a sacola, para a confirmação da compra e para o acompanhamento. (b) Quando a verificação falha, o PIX e o prazo saem da tela, e aparece "Verificar de novo". (c) Enquanto verifica, a tela mostra só "Verificando o pedido..." | `financeiro.sql` (51 códigos: nenhuma linha). Testes unitários de `consultarCompra` e de `trackOrder` (pedido fora da resposta). `test:fluxos`: a situação guardada não aparece antes da verificação; com a verificação falhando ao voltar à página, o PIX sai e "Verificar de novo" o traz de volta |
| **4. Entrega com saldo pendente** | Mantida como **exceção**, para registrar uma entrega que de fato aconteceu sem quitação. Não autoriza venda a prazo | `confirmar_entrega` exige a confirmação explícita (`TRUE`) e uma justificativa com pelo menos 10 caracteres (`declaracao_obrigatoria`). As duas ficam no registro da confirmação, com o saldo, quem registrou e quando, e aparecem no cartão Pagamentos do pedido. O saldo continua "a receber" nas pendências e na situação ("Entregue com saldo a receber"). A tela avisa: "Exceção: registra uma entrega já realizada sem quitação. Não é venda a prazo; o saldo continua como pendência a receber". Não há prazo, parcela nem crédito | `fluxos.sql` (sem justificativa, a entrega é recusada; a declaração fica registrada); `postgrest-fluxos.mjs`; `test:fluxos` (sem justificativa não confirma; com ela, a declaração é registrada e aparece no cartão) |

### 15.2 Consequências e outras mudanças

- **[F] A reversão da 2b passa a recusar também quando há confirmação registrada.** Apagar o registro perderia a trilha das confirmações, inclusive das declarações de saldo. Na prática, nada muda muito: a reversão da 2a já recusava com o primeiro lançamento, e quase toda confirmação de pagamento tem um. Depois do primeiro uso real, a recuperação é por correção progressiva, como antes.
- A impressão digital do banco (backup completo, restauração e linha de base) inclui o checksum do registro das confirmações. O teste de backup cria uma confirmação de pagamento e uma entrega com saldo declarado: 21/21 na restauração.
- Mudanças na migration da 2a feitas na branch da 2b (PR #50): `entrada_recebida` sem o corte em 20.
- O helper de limpeza dos testes apaga as confirmações antes do livro, e só quando as tabelas existem (os testes de compatibilidade desfazem migrations).

### 15.3 Testes (ambiente local, depois da revisão)

| Suíte | Resultado (antes → depois) |
|---|---|
| `pnpm test` | 252 → **256/256** (novo `acompanhar.test.ts`; `consultarCompra` com pedido fora da resposta; `resolverConfirmacao` pelo registro; justificativa da entrega) |
| `pnpm test:db` | 288 → **295/295** |
| `pnpm test:concorrencia` | 36 → **38/38** (`fluxos.mjs` 7/7) |
| `pnpm test:compat` | 50 → **51/51** (`postgrest-fluxos.mjs` 9/9: entrega só com a justificativa; reversão recusada com uma confirmação) |
| `pnpm test:fluxos` | 7 → **9/9** |
| Navegador: pagamentos, painel, devolução, revisão, checkout, limites | 8, 7, 8, 11, 20, 11 (sem mudança) |
| `pnpm test:backup-registros` | **6/6**, com 2 confirmações (restauração 21/21) |
| `tsc`, `next build` | OK |
| Lint | 9 (os mesmos do HIG-8) |

### 15.4 Riscos residuais acrescentados

- [F] **A 2b não se reverte depois da primeira confirmação** (§15.2).
- [I] **A justificativa é uma declaração da administradora.** O sistema garante que ela exista e fique registrada com autoria e data, não que seja verdadeira.
- [F] **Na sacola, durante uma nova verificação, o PIX some por um instante** ("Verificando o pedido..."). É uma escolha conservadora: nada de cobrança sem a situação verificada.
- [I] **Mais de 50 pedidos numa consulta** ficam todos "não verificados". Uma compra da sacola tem poucos pedidos.

### 15.5 Arquivos para a publicação

| Migration | md5 do arquivo |
|---|---|
| `20261216000000_livro_financeiro.sql` (2a) | `a319cbf15d45d134c379cb90e916e78b` |
| `20261217000000_fluxos_financeiros.sql` (2b) | `865a317e8c3361022a39d5532d7e5d68` |

O procedimento é o da §14.7. A conferência pós-aplicação inclui a tabela `confirmacoes_do_pedido` (RLS, permissões, guardas ativas, vazia).

### 15.6 Publicação conjunta (2026-12-14)

Autorizada na etapa "Revisão final e publicação conjunta da 39c-2", depois das ressalvas resolvidas e dos testes. Nenhuma divergência material; nenhuma condição de interrupção ocorreu. Horários em UTC.

1. **Leitura (transação somente leitura):**
   - 24 migrations, a última `20261215000000` (39c-1), nenhuma da 39c-2;
   - `orders_status_guard` `d909cee3…`, `cancelar_pedido` `6947ef66…` e `create_order_from_cart` `2f72de44…`, como esperado;
   - nomes novos livres;
   - 14 pedidos, todos cancelados;
   - a linha de base igual à de depois da 39c-1 (a produção não mudou desde então).
2. **Backup completo** `completo-producao-2026-12-14-20-57-58-cb20`: 45 tabelas, 416 linhas e 19 arquivos do Storage conferidos; restauração da estrutura 18/18. **Linha de base** `linha-de-base-2026-12-14-21-00-56`.
3. **Ensaio local** com o script definitivo (as duas migrations do commit `7046cd4`, com md5 dos arquivos conferidos, e os dois registros no histórico, numa transação, com trava):
   - o banco local foi levado ao estado da produção pelas reversões da 2b e da 2a;
   - o script aplicou em 47 ms;
   - a segunda execução foi recusada pela trava.
4. **Aplicação em produção às 21:01:53** (HTTP 201, 806 ms): 26 migrations; livro e confirmações vazios.
5. **Conferência:** tudo igual ao ensaio:
   - funções (md5, permissões, `SECURITY DEFINER`, configurações);
   - tabelas e visão (RLS, permissões), colunas, restrições, índices, políticas;
   - gatilhos, todos ativos;
   - registros do histórico com o md5 dos arquivos;
   - quem executa e quem lê: só `authenticated` (com a verificação de admin dentro); `entrada_recebida` só pelo servidor; visitante nada.

   **Linha de base:** só objetos novos e o gatilho de status trocado; nenhum dado existente mudou.
6. **Merge:**
   - PR #50 na branch da 2a (`316142a`, árvore idêntica à revisada), sem apagar branches;
   - prévia da Vercel OK;
   - PR #49 na `main` num commit só (`0daaf19`);
   - **deploy de produção às 21:04:10**.
7. **Fumaça sem escrita:**
   - rotas: início e acompanhamento 200; páginas do painel redirecionam para o login;
   - no banco, numa transação somente leitura:
     - `confirmar_pagamento` sem admin dá 42501;
     - com admin, `confirmar_pagamento` e `confirmar_entrega` param na trava (25006);
     - `resumo_financeiro`, `conciliacao` e `pendencias_financeiras` devolvem zeros e listas vazias; os 14 pedidos aparecem como "anteriores ao registro";
   - pela API pública, como visitante: as funções novas, o livro, as confirmações e a situação são recusados (42501, com as funções já visíveis); o acompanhamento funciona.
8. **Linha de base depois do deploy** (`linha-de-base-2026-12-14-21-04-59`): nada mudou em relação à de depois da migration.

**A Ana confere no painel publicado** (só leitura, sem criar pedidos): o cartão Pagamentos de um pedido cancelado, a página Pagamentos e o Financeiro. O primeiro pagamento real passa pelo painel de confirmação (OPS-5).

**Reversão:** possível enquanto não houver lançamento nem confirmação: primeiro a da 2b, depois a da 2a, só com autorização. Depois do primeiro uso, a recuperação é por correção progressiva (§15.2).

