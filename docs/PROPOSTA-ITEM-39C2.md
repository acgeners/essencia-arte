# Proposta detalhada: etapa 39c-2 (registro de pagamentos e reembolsos)

**Status:** proposta, 2026-12-14. **Nada implementado.** Substitui a §3 de [`PROPOSTA-ITEM-39C.md`](PROPOSTA-ITEM-39C.md).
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
| `id_no_extrato` | Identificador da transação (no PIX, o identificador fim a fim que aparece no comprovante e, em geral, no extrato). Opcional; **único em todo o livro** quando informado |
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
| `registrar_saida(pedido, motivo, valor, data, meio, id_extrato, observacao, chave)` | Reembolso ou estorno pelo banco | **Reembolso maior que o líquido do pedido** (não se devolve mais do que entrou). O estorno pelo banco não é recusado: o banco já o fez, e o pedido fica "inconsistente", para ser resolvido |
| `aplicar_valor(origem, destino, valor, chave)` | Dois lançamentos ligados por `par_id`, na mesma transação. Trava os dois pedidos em ordem de id (sem travamento mútuo) | Destino cancelado ou entregue; valor maior que o disponível na origem (em pedido cancelado, todo o líquido; em pedido ativo, só o excedente) |
| `anular_movimento(movimento, motivo, chave)` | Lança a anulação. A de uma aplicação anula os dois lados juntos | Já anulado; é uma anulação; motivo vazio; **deixaria as saídas maiores que as entradas** (anular um recebimento já reembolsado exige anular o reembolso antes) |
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

- **Pedidos existentes:** nenhum lançamento é criado por presunção. Os 14 de produção são de teste e estão cancelados: ficam "nada a devolver".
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
T6. Invariante: as saídas não passam das entradas, salvo o estorno pelo banco, que fica visível como inconsistência.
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
