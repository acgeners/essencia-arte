# Proposta definitiva: etapa 39c (cancelamento, materiais, pagamentos e reembolsos)

**Status:** proposta, 2026-12-14. **Nada implementado.** As regras comerciais e as obrigações legais da §5 precisam ser decididas antes da implementação.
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
