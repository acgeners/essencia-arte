# Proposta definitiva: etapa 39c (cancelamento, materiais, pagamentos e reembolsos)

**Status:** proposta, 2026-12-14. **39c-1 em produção desde 2026-12-14** (§7; migration aplicada às 17:42:24 UTC, PR #47 em `1a26e91`). A decisão 1 da §5 foi aprovada pela Ana. **39c-2 em produção desde 2026-12-14** (registro de pagamentos, reembolsos e confirmações): a proposta detalhada, a implementação e a publicação estão em [`PROPOSTA-ITEM-39C2.md`](PROPOSTA-ITEM-39C2.md), que substitui a §3 abaixo; as regras de reembolso dependem da orientação jurídica (OPS-13).
**Base:** `main` em `e02fdf7`, com os itens 37, 38, 39a e 39b em produção. **Cobre:** COE-29 (devolução de material já usado), OPS-10 (cancelamento, estoque e reembolso) e o pagamento recebido depois do cancelamento (proposta do item 39, §3.2).

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação, **[L]** questão legal a confirmar com orientação jurídica (esta proposta não é parecer jurídico).

---

## Resumo

1. **Material reaproveitável, decidido no cancelamento e devolvido na mesma transação.**
   - Antes da produção (aguardando pagamento, pago), o cancelamento continua devolvendo tudo, como hoje.
   - Em produção ou pronto, o cancelamento passa a exigir a decisão da administradora, por material: quanto volta ao estoque, de 0 até o reservado.
   - O status, a devolução e o registro do que voltou acontecem de uma vez, ou nada acontece.
   - Fim do COE-29.
2. **Registro de pagamentos e reembolsos separado do status:** um livro de movimentos do pedido (recebimentos e reembolsos, com valor, data e identificação no extrato). Só se acrescentam linhas, nunca se alteram. O saldo ("reembolso pendente") é calculado a partir dele.
3. **Pagamento depois do cancelamento:** é registrado no pedido cancelado e aparece como reembolso pendente até ser resolvido: reembolso integral ou aplicação num pedido novo.
4. **A matriz de status não muda.** Nenhum status novo.
5. **Duas etapas independentes:**
   - **39c-1** (materiais), primeiro, porque corrige um risco de integridade que já existe;
   - **39c-2** (registro financeiro), depois das decisões comerciais e da orientação jurídica.

---

## 1. Fatos que orientam o desenho

- **[F] Cancelamento hoje (item 37, gatilho `orders_status_guard`):** é possível cancelar até "pronto". Todo cancelamento devolve exatamente `estoque_reservado`, travando o estoque em ordem de `option_id`, em qualquer status de origem. Não há como dizer que parte do material foi usada.
- **[F] Não há registro de dinheiro:**
  - a confirmação do pagamento é só a mudança de status (pela conferência manual do extrato);
  - não existe valor recebido, data do pagamento, reembolso nem motivo do cancelamento;
  - o pedido guarda `deposit`, `balance`, `total` e o PIX (item 38).
- **[F] O PIX é estático e não expira** (item 38). Um cliente pode pagar depois do cancelamento com o copia-e-cola guardado. O site deixa de mostrar o QR do pedido cancelado (verificado em produção).
- **[F] Painel:**
  - o diálogo de cancelamento só confirma ("o estoque volta");
  - a mensagem pronta de cancelamento de pedido não pago pede para não usar mais o PIX (39a).
- **[F] Volume:** até hoje, só pedidos de teste.

---

## 2. Materiais reaproveitáveis (39c-1)

### 2.1 Regra técnica

| Status de origem | Devolução no cancelamento |
|---|---|
| Aguardando pagamento, pago | **Integral e automática** (como hoje): nada foi produzido |
| Em produção, pronto | **Decidida pela administradora**, por material: de 0 até o reservado de cada um. Sem a decisão, o cancelamento é recusado |
| Enviado, entregue | Não cancela (como hoje; trocas e devoluções ficam fora deste item) |

### 2.2 Desenho

- **Uma função no banco:** `cancelar_pedido(p_pedido, p_status_esperado, p_devolver jsonb)`, só para admin.
  - Confere o status esperado (como o painel do item 37 já faz contra tela desatualizada).
  - Valida a decisão: chaves = materiais reservados; valores inteiros de 0 ao reservado.
  - Muda o status, devolve as quantidades decididas e grava o que voltou numa coluna nova, `estoque_devolvido` (imutável, como `estoque_reservado`).
  - Tudo numa transação.
- **O gatilho do item 37 muda pouco:**
  - para cancelamentos a partir de "em produção" ou "pronto", passa a exigir que a mudança venha da função (com uma sinalização da transação, como no item 38) e devolve o decidido;
  - os demais cancelamentos continuam devolvendo tudo;
  - cancelar pela API direto, a partir desses status, passa a ser recusado com mensagem clara.
- **Travas:** as mesmas, em ordem de `option_id`. Nenhuma ordem nova de trava.
- **Painel:**
  - o diálogo de cancelamento de um pedido em produção ou pronto lista os materiais reservados, cada um com "quanto volta ao estoque";
  - [R] sem valor pré-preenchido, para obrigar a decisão;
  - a confirmação mostra o resumo.
- **Pedidos antigos sem `estoque_reservado`** (anteriores ao item 37): a regra antiga continua. Só há pedidos de teste nessa situação.

### 2.3 Testes

- Banco: cada status de origem; limites da decisão (negativa, acima do reservado, material que não estava reservado); status desatualizado; imutabilidade de `estoque_devolvido`; permissões.
- Corridas: cancelar com decisão × criar pedido com o mesmo material, sem 40P01.
- Navegador: o diálogo com a decisão.

---

## 3. Registro de pagamentos e reembolsos (39c-2)

> **Substituída** pela proposta detalhada em [`PROPOSTA-ITEM-39C2.md`](PROPOSTA-ITEM-39C2.md) (2026-12-14). Mantida aqui como histórico.

### 3.1 Desenho

- **Livro de movimentos do pedido**, `movimentos_do_pedido`. Cada linha tem:
  - `tipo`: `recebimento` (entrada, saldo ou outro valor) ou `reembolso`;
  - `valor` (positivo), `data_no_banco` (quando aconteceu no extrato) e `meio` (PIX ou outro);
  - `identificador` (txid ou código do extrato, opcional) e `observacao`;
  - quem registrou e quando.
- **Só se acrescentam linhas.** Uma correção é uma linha que anula outra (referência e motivo), sem apagar nada.
- **Valores derivados**, numa consulta e não gravados: recebido, reembolsado e saldo. Num pedido cancelado, saldo positivo é **reembolso pendente**.
- **Relação com o status** [R]: ao "Confirmar pagamento", o painel pede o valor recebido (pré-preenchido com a entrada) e a data, e registra o recebimento na mesma transação da mudança de status. O status continua sendo a referência do fluxo, e o livro registra o dinheiro.
- **Painel:**
  - um cartão "Pagamentos" no pedido;
  - uma lista "Reembolsos pendentes";
  - no cancelamento de um pedido com recebimento, o aviso "há R$ X recebidos: registre o reembolso quando fizer".
- **Pagamento depois do cancelamento:** a administradora registra o recebimento no pedido cancelado, e ele aparece como reembolso pendente. A resolução pode ser:
  - (a) **reembolso:** registrar o reembolso;
  - (b) **novo pedido:** registrar a aplicação do valor num pedido novo (pelo site), como movimento de saída do pedido cancelado e de entrada no novo, ligados entre si.
- **Permissões:** só o admin registra e lê. O cliente não vê o livro nesta etapa.

### 3.2 Testes

- Banco: só acrescentar; anulação; saldo derivado; registro junto com a confirmação; permissões.
- Navegador: confirmação com valor; reembolso pendente; pagamento depois do cancelamento.

---

## 4. O que é técnico, comercial ou legal

| Tema | Técnico (decisão minha, a confirmar pelos revisores) | Comercial (Ana) | Legal [L] (orientação jurídica) |
|---|---|---|---|
| Material no cancelamento | Devolução atômica; decisão obrigatória em produção ou pronto; registro imutável | Valor pré-preenchido ou não; quem pode decidir | — |
| Registro financeiro | Livro só de acréscimos; saldo derivado; registro junto com a confirmação | Exigir valor e data na confirmação | Guarda de comprovantes (prazos fiscais) |
| Reembolso de pedido cancelado | Reembolso pendente calculado; aviso | Prazo e forma (devolução do PIX) | Direito de arrependimento nas compras a distância (CDC, art. 49: 7 dias, devolução imediata do que foi pago, corrigido) e se ele se aplica a produto personalizado. **Não descontar material sem essa avaliação** |
| Desconto de material no reembolso | Possível no livro (reembolso parcial), mas **desligado até a decisão legal** | Se, quando e quanto | Se é permitido, e em que casos |
| Pagamento depois do cancelamento | Registro no pedido cancelado; reembolso ou aplicação em pedido novo | Oferecer as duas opções ao cliente | — |
| Informação ao cliente | Texto no site e na mensagem de cancelamento | Política de cancelamento e reembolso | Comércio eletrônico (Decreto 7.962/2013): informar de forma clara o direito de arrependimento e como exercê-lo; ligado ao OPS-12 (política de privacidade) |

---

## 5. Decisões que dependem da Ana

1. **Material em cancelamento em produção ou pronto:** confirmar que a decisão é sempre dela, por material, sem valor pré-preenchido.
2. **Confirmação de pagamento:** registrar o valor e a data na confirmação (recomendado) ou registrar o pagamento à parte.
3. **Política de reembolso**, depois da orientação jurídica:
   - prazo para reembolsar;
   - forma: [I] devolução do PIX pelo banco, conferir o prazo e o procedimento no banco da loja;
   - tratamento de produto personalizado.
4. **Pagamento depois do cancelamento:** oferecer ao cliente reembolso integral ou pedido novo (recomendado na proposta do item 39, §3.2).
5. **Texto ao cliente:** a política de cancelamento e reembolso no site, com o OPS-12.

---

## 6. Etapas, riscos e implantação

- **39c-1 (materiais) primeiro:**
  - corrige o COE-29 (risco de integridade do estoque) sem depender de regra comercial nova além da decisão 1;
  - tem migration (função, coluna e ajuste do gatilho), ensaio, compatibilidade com o painel atual e implantação com trava, como nas etapas anteriores;
  - risco: mexe no gatilho de status, coberto por testes de banco, corridas e compatibilidade (o painel atual continua cancelando pedidos antes da produção).
- **39c-2 (registro financeiro) depois** das decisões 2 a 5:
  - migration aditiva (tabela nova);
  - a confirmação de pagamento ganha um passo;
  - risco baixo para o fluxo de compra.
- **Até a 39c-1:** vale o aviso do COE-29 (evitar cancelar pedido em produção ou pronto ou, se necessário, ajustar o estoque em seguida).
- Nada disso gera custo.

---

## 7. Implementação da 39c-1 (2026-12-14)

**Decisão aprovada (Ana, 2026-12-14):** em pedidos em produção ou prontos, a administradora define explicitamente a quantidade reaproveitável de cada material, **sem valores pré-preenchidos**. Antes da produção, a devolução continua integral e automática.

**Branch:** `item39c1-materiais`, **PR #47**. Publicação: §7.9. **Migration:** `supabase/migrations/20261215000000_devolucao_de_materiais.sql`. **Reversão:** `supabase/rollbacks/20261215000000_devolucao_de_materiais_down.sql`.

### 7.1 O que mudou em relação à §2, e por quê

| Proposta (§2) | Implementado | Motivo |
|---|---|---|
| Coluna `estoque_devolvido` com o que voltou | Coluna `devolucao_estoque` com `modo`, `materiais`, `nao_devolvidos` e `em` | Distinguir os casos pedidos na revisão: devolução integral, decisão (inclusive zeros), pedido sem materiais, pedido sem registro da reserva e material removido do catálogo |
| Pedidos antigos sem `estoque_reservado`: a regra antiga continua | **Nada é devolvido automaticamente** (modo `sem_registro`); a administradora ajusta em Estoque, se for o caso | Pedido da revisão: não presumir devolução integral. [F] Em produção, os 12 pedidos nessa situação já estão cancelados; nenhum efeito prático |
| — | Material removido do catálogo depois do pedido: registrado em `nao_devolvidos`; na decisão, só aceita 0 | O registro tem de bater com o que de fato voltou (não há linha de estoque para onde devolver) |
| Cancelar pela API direto, de produção ou pronto, recusado | Recusado também pela função antiga `cancel_order_restore_stock` (versão de 2026-12-10) | Nenhum caminho alternativo contorna a decisão |
| — | No painel, `updateOrderStatus` deixa de cancelar; só `cancelarPedido` cancela | Um caminho só no app |

### 7.2 O que foi feito

**Banco (uma migration):**
- `orders.devolucao_estoque jsonb`, com formato conferido por restrição (`orders_devolucao_estoque_formato`) e só em pedido cancelado (`orders_devolucao_so_cancelado`).
- Guarda `orders_devolucao_guard`: ninguém escreve o registro à mão (admin e service role incluídas), nem ao criar o pedido; depois de gravado, não muda (nem para nulo). Erro 42501.
- `orders_status_guard` (gatilho do item 37), no cancelamento:

  | Situação do pedido | O que volta | Registro (`modo`) |
  |---|---|---|
  | Aguardando pagamento ou pago, com reserva | Tudo o que foi reservado | `integral` |
  | Em produção ou pronto, com reserva | O decidido, material por material (0 a reservado) | `decisao` |
  | Em produção ou pronto, sem decisão | Nada: o cancelamento é recusado (23514, motivo `decisao_obrigatoria`) | — |
  | Reserva vazia (`{}`) | Nada | `sem_materiais` |
  | Sem registro da reserva (anterior ao item 37) | Nada | `sem_registro` |

  O estoque é travado na ordem de `option_id`, como na criação e no item 37. A decisão chega ao gatilho por uma sinalização da transação, presa ao pedido: a de outro pedido é ignorada, e ela é limpa depois de um cancelamento.
- `cancelar_pedido(p_pedido, p_status_esperado, p_devolver)`: só admin (EXECUTE só para `authenticated`, com `is_admin` dentro; visitante e service role não executam). Trava o pedido, confere o status que a tela mostrava (EA007, com o status atual), valida a decisão (22023, com o motivo: `decisao_obrigatoria`, `decisao_incompleta`, `material_nao_reservado`, `quantidade_invalida`, `material_removido`, `decisao_indevida`) e cancela. Cancelamento, devolução e registro acontecem juntos, ou nada acontece. `lock_timeout` de 5 s.

**Painel:**
- Diálogo de cancelamento:
  - em produção ou pronto: um campo por material, vazio, de 0 até o reservado. "Sim, cancelar" só libera com todos preenchidos; o campo vazio nunca vale 0. Material removido do catálogo aparece fixo em 0;
  - antes da produção: a lista do que volta inteiro, sem campos;
  - sem materiais e pedido antigo: um aviso, sem campos;
  - os avisos da 39a continuam para pedidos aguardando pagamento.
- Depois de cancelar: aviso com o resumo do que voltou, cartão "Devolução ao estoque" na página do pedido (o registro gravado pelo banco, só leitura) e o convite para avisar o cliente pelo WhatsApp (a mensagem de "não use mais o PIX" para pedido não pago).
- Tela desatualizada ou resposta perdida: aviso, o diálogo fecha e a página recarrega. Decisão recusada: o diálogo fica aberto para corrigir.
- Regras da tela num módulo puro (`src/lib/pedidos/devolucao.ts`), com testes unitários.

**Ferramentas:**
- HIG-17 corrigido: a linha de base usa a data até os segundos e nunca grava por cima de um arquivo existente nem da referência da comparação (`scripts/arquivo-novo.mjs`, com teste unitário; a escrita usa `wx`).
- A impressão digital do backup passou a comparar também as restrições das tabelas (51 no banco local, entre elas as duas da 39c-1). Backups anteriores continuam comparáveis.
- A reversão da 39c-1 roda numa transação explícita: se a conferência inicial recusar, nada depois dela é executado, mesmo num `psql` sem `ON_ERROR_STOP`.

### 7.3 Testes (ambiente local)

| Suíte | Resultado | O que é novo |
|---|---|---|
| `pnpm test:db` | 212/212 | `supabase/tests/devolucao.sql` (21): cada modo, zeros, validações, EA007, repetição, legado, material removido, imutabilidade, permissões, sinalização de outro pedido. `pedidos.sql`: em produção ou pronto → cancelado agora pela função; o legado não devolve |
| `pnpm test` | 212/212 | Regras da tela (10), `cancelarPedido` com o banco simulado (8), HIG-17 (4), erros que podem ter acontecido no COMMIT (4, §7.8) |
| `pnpm test:concorrencia` | 26/26 | `devolucao.mjs` (6): dois cancelamentos simultâneos (o 2º recebe EA007 e nada volta de novo); cancelar × painel publicado; enviar × cancelar; cancelar × marcar como pronto; cancelar com decisão × compra nova com os mesmos materiais em ordem oposta, sem 40P01; opção apagada do catálogo durante o cancelamento (§7.8) |
| `pnpm test:compat` | 33/33 | `postgrest-devolucao.mjs` (12), pela API: a reversão durante um cancelamento em andamento (§7.8); o painel publicado cancela antes da produção (integral, registrado) e é recusado em produção (23514), também pela função antiga; a função nova e seus erros pela API; a reversão recusa com registros e, confirmada, devolve o gatilho do item 37 idêntico (md5); migration reaplicada com o painel publicado criando e cancelando sem parar: nenhuma chamada falhou |
| `pnpm test:devolucao` (novo, navegador) | 8/8 | Campos vazios e botão travado; acima do reservado pendente; 0 é decisão; registro e cartão; integral com avisos da 39a e a mensagem do PIX; legado; sem materiais; material removido; tela desatualizada |
| `test:painel`, `test:revisao`, `test:checkout`, `test:limites` | 7/7, 11/11, 20/20, 11/11 | `painel-status` cancela em produção informando a devolução; `painel-revisao` espera o novo aviso |
| Backup e restauração local | 19/19 | Restrições comparadas |
| `tsc`, `next build` | OK | — |
| Lint | 9 apontamentos, os mesmos da `main` (HIG-8) | — |

### 7.4 Compatibilidade

- **[F] Painel publicado (até a 39b) com a migration aplicada:**
  - cancelar pedido aguardando pagamento ou pago funciona como hoje, agora com registro `integral`;
  - cancelar pedido em produção ou pronto é recusado. O painel mostra "Essa mudança não é permitida: de Em produção para Cancelado. O banco recusou; esta ação não alterou nada."; nada muda no banco.
- **[F] Produção hoje:** 14 pedidos, todos cancelados. Nenhum pedido seria afetado nessa janela.
- **[I] Painel novo sem a migration** (ordem errada de implantação): cancelar falharia sem alterar nada (a função não existe). Por isso, a migration vem antes do merge.

### 7.5 Reversão

- **Sem registros de devolução:** a reversão devolve o gatilho do item 37 idêntico (md5 conferido no teste) e apaga a função, a guarda, as restrições, a coluna e a linha do histórico.
- **Com registros** (algum pedido cancelado depois da 39c-1): a reversão é **recusada**, para não apagar o registro do que voltou ao estoque. Caminhos recomendados:
  - correção progressiva (nova migration); ou
  - voltar só o app na Vercel: o painel anterior continua cancelando antes da produção, e o cancelamento em produção ou pronto fica recusado (seguro).
- Reverter mesmo assim exige exportar os registros e `SET essencia.confirmo_perder_registro_devolucao = 'sim'`.

### 7.6 Riscos residuais

- **[I] A decisão é uma declaração da administradora.** O banco garante os limites (0 a reservado, materiais certos), não a contagem física. Um número digitado errado fica no registro; o estoque pode ser corrigido em Estoque, mas o registro do cancelamento não muda.
- **[F] Janela entre a migration e o deploy:** o painel publicado não cancela pedidos em produção ou prontos (recusa segura). Hoje não há nenhum.
- **[F] Pedidos cancelados antes da 39c-1** não têm registro de devolução nem o cartão; só os novos cancelamentos terão.
- **[F] A função antiga `cancel_order_restore_stock`** continua existindo (é o caminho do painel de 2026-12-10). Antes da produção, cancela com devolução integral; em produção ou pronto, é recusada. Apagá-la fica para uma limpeza futura.
- **[I] Quantidade fora do tipo inteiro** (acima de 2.147.483.647) só chega ao banco por chamada manual da API; é recusada com mensagem genérica, sem alterar nada.
- **[F] A fumaça em produção não exercita o gatilho:** numa transação somente leitura, o UPDATE para antes do gatilho (25006). A garantia vem do md5 igual ao do código testado localmente.

### 7.7 Implantação recomendada (quando autorizada)

1. **Leitura (só leitura):** `orders_status_guard` igual ao do item 37 (md5 do corpo `19ec80b1…`, conferido localmente; [I] em produção, a confirmar); 23 migrations, a última `20261214000000`; coluna `devolucao_estoque` e `cancelar_pedido` inexistentes; pedidos por status (nenhum em produção ou pronto, para a janela não afetar ninguém).
2. **Backup completo e linha de base**, com o HIG-17 corrigido.
3. **Migration com trava**, ensaiada antes no banco local com o mesmo texto, a partir do estado da produção. A trava recusa se a 39c-1 já estiver aplicada, se o gatilho não for o do item 37 ou se a última migration não for a da 39b; `lock_timeout` curto para não segurar o site se `orders` estiver ocupada. Um POST à Management API, com o registro em `schema_migrations`.
4. **Conferência:** gatilho com md5 `d909cee3…` e `cancelar_pedido` com md5 `6947ef66…` (iguais aos do banco local); EXECUTE de `cancelar_pedido` só para `authenticated`; guarda e restrições presentes; 24 migrations; linha de base comparada: no esquema, só os objetos da 39c-1; nos dados, contagens iguais e checksums iguais, exceto o de `orders`, que muda só porque cada linha ganha a coluna nova, vazia (conferir que nenhum pedido tem `devolucao_estoque` gravado).
5. **Merge e deploy.** Fumaça sem escrita: rotas 200; numa transação somente leitura, `cancelar_pedido` sem admin dá 42501 e a validação do formato aceita e recusa os exemplos certos.
6. **Verificação pela Ana no painel publicado** (não tenho login de administrador em produção): abrir um pedido cancelado (sem cartão, porque é anterior à 39c-1). O primeiro cancelamento real mostrará o diálogo novo e o cartão.

Sem pedido de teste novo em produção: os cancelamentos foram exercitados no banco local, com corridas reais, pela API e no navegador.

### 7.8 Revisão final (2026-12-14): ajustes

As três ressalvas da revisão do PR #47 foram confirmadas, corrigidas e cobertas por testes que falhavam antes da correção.

| Ressalva | Avaliação | Correção | Teste |
|---|---|---|---|
| 1. Opção removida entre a identificação e a devolução | **[F] Confirmada, alcance limitado.** O gatilho decidia o que "não volta" numa leitura e escrevia no estoque depois; se a opção fosse apagada e confirmada entre as duas, o estoque não recebia nada, mas o registro dizia que voltou. [F] O painel não apaga opções, e o banco recusa apagar uma opção usada nos itens de um pedido (`order_item_extras` e as cores de `order_items`, sem `CASCADE`): só acontece se alguém apagar também os itens à mão | O registro sai do resultado da própria escrita (`INSERT … ON CONFLICT … RETURNING`): o que a escrita alterou entra como devolvido; o resto com quantidade, como não devolvido | Corrida: a opção é apagada (junto com a linha de estoque dela) enquanto o cancelamento espera essa linha. Antes: registro "1 voltou", estoque sem a linha. Agora: "não devolvido" |
| 2. Conferência da reversão válida até apagar a coluna | **[F] Confirmada.** A conferência rodava sem trava; um cancelamento ainda não confirmado escapava dela, e a coluna (com o registro dele) era apagada logo depois | `LOCK TABLE orders IN ACCESS EXCLUSIVE MODE` antes da conferência, com `lock_timeout` de 5 s (com `orders` ocupada, a reversão desiste sem mudar nada) | Pela API e com duas sessões: reversão durante um cancelamento em andamento. Antes: a reversão passava e apagava o registro. Agora: espera, vê o registro e recusa |
| 3. `recusaDoBanco` nas ações do painel | **[F] Confirmada.** Qualquer código do banco era tratado como "nada foi alterado", inclusive conexão perdida ou servidor parando (classe 08, `57P01`/`57P02`, classes 58 e XX, `PGRST001`), que podem ter acontecido no `COMMIT` | A regra do item 38 (`podeTerGravado`) foi para `src/lib/supabase/erros.ts` e vale para o checkout e para as duas ações do painel; nesses casos, o resultado é incerto e o status é relido | Unitários: cada código dos dois grupos, nas duas ações. Os novos testes falham com a versão anterior das ações |

**Achado relacionado (HIG-18):** as reversões dos itens 37 e 38 conferem os registros sem trava, com a mesma lacuna. Não foram alteradas: estão fora do escopo e nenhuma reversão está prevista.

### 7.9 Publicação (2026-12-14, autorizada)

| Passo | Resultado |
|---|---|
| Leitura | Postgres 17.12; 23 migrations, a última `20261214000000`; `orders_status_guard` do item 37 (`19ec80b1…`, o que a reversão restaura); `create_order_from_cart` da 39b (`2f72de44…`); nomes novos livres; 14 pedidos, todos cancelados (12 sem registro da reserva); nenhum em produção ou pronto |
| Backup e linha de base | `completo-producao-2026-12-14-17-38-05-930a`: 45 tabelas, 415 linhas, 19 arquivos do Storage; recuperação da estrutura 17/17 (com as restrições); pasta 700. Linha de base `linha-de-base-2026-12-14-17-41-13.json` |
| Ensaio | No banco local, a partir do estado da produção (39c-1 desfeita), com o mesmo texto: aplicada em 40 ms; a segunda aplicação recusada pela trava; md5 iguais; registro no histórico igual ao arquivo |
| Migration | Arquivo do commit `0970ad0` (md5 `5108a381…`). Trava: histórico, funções do item 37 e da 39b, nomes livres, nenhum pedido em produção ou pronto, `lock_timeout` de 5 s. Um POST à Management API: **HTTP 201, 471 ms, às 17:42:24 UTC** |
| Conferência | 24 migrations, registro igual ao arquivo. `orders_status_guard` `d909cee3…` e `cancelar_pedido` `6947ef66…`, iguais aos do ensaio. `cancelar_pedido`: só `authenticated` (anon e service role sem EXECUTE), `SECURITY DEFINER`, `search_path` vazio, `lock_timeout` 5 s. Os quatro gatilhos de `orders` ativos; as duas restrições validadas; nenhum registro de devolução; rotina da 39b ativa. `devolucao_estoque_valida` executável por todos (função pura, usada na restrição) |
| Linha de base comparada | Esquema: só os objetos da 39c-1 (4 funções, 1 gatilho, coluna, restrições, histórico). Dados: contagens iguais; só o checksum de `orders` mudou, porque cada linha ganhou a coluna nova, vazia; estoque e demais tabelas iguais |
| Merge e deploy | PR #47 mesclado (`1a26e91`) às 17:44 UTC; deploy de produção concluído (status da Vercel no commit) |
| Fumaça, sem escrita | Rotas `/`, `/pedido/novo`, `/pedido/acompanhar`, `/busca`, `/login`: 200; `/admin` e `/admin/pedidos` levam ao login. Numa transação somente leitura: `cancelar_pedido` sem admin dá 42501; com a identidade de uma administradora, passa pela conferência de admin e para na trava do pedido (25006), sem gravar. A API pública enxerga a função e recusa visitante (401, 42501), então o painel publicado a encontra |
| Linha de base depois do deploy | Igual à de logo depois da migration: nada mudou com a fumaça |

**Pendente:** a verificação do painel publicado pela Ana (não tenho login de administrador em produção). Num pedido cancelado antes da 39c-1, não aparece o cartão "Devolução ao estoque"; o diálogo novo aparece no próximo cancelamento real.
