# Item 39: resultado consolidado e plano de validação funcional da loja

**Status:** 2026-12-15: **objetivo mudou para portfólio, sem operação comercial real.** A sequência de fases (§6) e a recomendação da §9.5 foram substituídas pela §7 de [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md): sem pagamentos reais, com validação usando dados fictícios e VF-04 suspenso. O resto deste documento fica como registro. Estratégia aprovada pelos revisores em 2026-12-14. **Fase 0 executada e encerrada** (somente leitura; resultados na §9; encerramento, SEC-15 corrigido e decisões na §10). VF-07 corrigido e proposta de varredura de segredos em 2026-12-14 (§9.4, §10.2 e §10.3). Nada aqui foi executado em produção além do que está registrado nas §1 e §9. Ele não autoriza implementações, refatorações nem escritas em produção. Cada fase com escrita em produção precisa de autorização própria.
**Base:** `main` em `0daaf19`, com os itens 35 a 39 em produção e 26 migrations aplicadas.
**Fontes:**
- requisitos e decisões: [`DIAGNOSTICO-E-PLANO.md`](../DIAGNOSTICO-E-PLANO.md) §0 a §2 e §11, e as propostas dos itens [38](PROPOSTA-ITEM-38.md), [39](PROPOSTA-ITEM-39.md), [39b](PROPOSTA-ITEM-39B.md), [39c](PROPOSTA-ITEM-39C.md) e [39c-2](PROPOSTA-ITEM-39C2.md);
- pendências: as tabelas COE, EF, SEC, OPS e HIG do diagnóstico;
- funcionalidades: as rotas em `src/app` e as suítes de teste do [README](../README.md).

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação, **[L]** questão jurídica (precisa de orientação profissional).

---

## 1. Resultado consolidado do item 39 (pedidos vencidos, abuso, cancelamento e reembolso)

### 1.1 O que o item resolveu

| Requisito de origem | Situação antes | Entrega | Em produção |
|---|---|---|---|
| **EF-5**: PIX abandonado segura o estoque | Pedidos aguardando pagamento ficavam sem sinalização | **39a:** prazo de 48 h para pagar e cancelamento elegível depois de 72 h, numa fonte só (`src/lib/pedidos/prazo.ts`). Pedidos "a revisar" e "pode cancelar" na lista, no início do painel e no estoque. Roteiro de conferência e lembrete pelo WhatsApp. Cliente vê a data-limite. **Sem cancelamento automático** (decisão de 2026-12-10) | 2026-12-13, PR #43 (`3e36ed7`) |
| **SEC-11**: criação de pedidos pública e sem limite | Qualquer pessoa reservava estoque à vontade | **39b:** limites atômicos no banco: 3 pedidos aguardando pagamento por telefone; por origem pseudonimizada, 5 aguardando em 72 h e 10 por hora. Uma repetição da mesma compra nunca esbarra no limite. Dados de origem com retenção (pg_cron); no painel, aviso de proteção por origem inativa e contador de recusas. **Sem desafio contra robôs:** o BotID ficou fora por depender da Vercel (OPS-11), e o ALTCHA está preparado, com gatilhos de ativação ([proposta 39b](PROPOSTA-ITEM-39B.md) §5) | 2026-12-14, PR #45 (`e02fdf7`) |
| **COE-29 / OPS-10 (1) e (2)**: cancelar em produção ou pronto devolvia material já usado | Todo cancelamento devolvia todo o reservado | **39c-1:** antes da produção, a devolução é integral e automática. Em produção ou pronto, a administradora decide quanto de cada material volta. Cancelamento, devolução e registro acontecem numa transação, com o registro imutável | 2026-12-14, PR #47 (`1a26e91`) |
| **OPS-10 (4)**: o reembolso não era registrado; pagamento depois do cancelamento (proposta 39, §3.2) | Só o status "pago", sem valores | **39c-2:** livro financeiro só de acréscimos (recebimentos, saídas, anulações e aplicações entre pedidos). Confirmar pagamento e entrega exige o recebimento registrado, com o registro da confirmação. A entrega com saldo é uma exceção justificada. Há devolução pelo PIX original. Financeiro, Pagamentos, pendências e conciliação são calculados pelo livro. O cliente não recebe cobrança sem verificação | 2026-12-14, PRs #49 e #50 (`0daaf19`) |

### 1.2 Estado verificado em produção (2026-12-14) [F]

- 26 migrations.
- Gatilho de status: pago e entregue só pelas funções de confirmação.
- Livro vazio, com o início gravado em 2026-12-14.
- 14 pedidos, todos cancelados e "anteriores ao registro". Dois deles são os pedidos de teste PED-M3L64Y8R e PED-ZLQBKMT7, que não serão excluídos.
- Rotina de limpeza da origem (pg_cron) ativa.
- Linha de base sem mudança entre a migration e o deploy.

### 1.3 Testes automatizados (todos locais, sem escrita em produção) [F]

| Suíte | Resultado |
|---|---|
| Unitários (`pnpm test`) | 256/256 |
| Banco (`pnpm test:db`) | 295/295 |
| Corridas entre sessões (`pnpm test:concorrencia`) | 38/38 |
| Compatibilidade e reversões pela API (`pnpm test:compat`) | 51/51 |
| Navegador (fluxos, pagamentos, painel, devolução, revisão, checkout, limites) | 74/74 (9, 8, 7, 8, 11, 20, 11) |
| Backup e restauração dos registros (`pnpm test:backup-registros`) | 6/6 (restauração 21/21) |
| `tsc` e `next build` | OK |
| Lint | 9 problemas antigos (HIG-8) |

### 1.4 O que o item 39 não cobre (continua registrado)

- **OPS-13 [L]:**
  - retenção, desconto, prazo e forma do reembolso dependem de orientação jurídica;
  - até lá, nenhuma retenção: um cancelado com valor recebido fica "a devolver" pelo integral.
- **OPS-11 e OPS-12:** hospedagem comercial e política de privacidade. São requisitos de lançamento.
- **HIG-18:** as reversões dos itens 37 e 38 conferem os registros sem travar `orders`.
- **Riscos residuais aceitos:**
  - o livro e o consentimento são declarações da administradora; a defesa é a conciliação com o extrato;
  - a 2b não se reverte depois da primeira confirmação;
  - a sacola verifica de novo ao voltar à página, não em tempo real;
  - as prévias da Vercel usam o banco de produção: não operar pedidos nelas;
  - ALTCHA adiado;
  - COE-27 e COE-28 (limites do registro no aparelho).
- **Validação funcional em produção:** o ciclo com pagamento real (OPS-5) e o primeiro uso do livro ainda não aconteceram. É o objeto deste plano.

---

## 2. Princípios da validação

1. **O que já tem teste automatizado não precisa ser refeito à mão.** A validação em produção cobre o que só existe lá:
   - configuração (PIX, WhatsApp, segredo da origem);
   - o app do banco lendo o QR e o pagamento real;
   - aparelhos reais;
   - a Vercel e as rotinas agendadas;
   - a operação feita pela Ana.
2. **Antes de cada fase com escrita em produção:**
   - todas as suítes verdes;
   - backup completo e linha de base;
   - autorização específica.
3. **Os registros financeiros de teste são permanentes.** O livro e as confirmações só aceitam acréscimos. Um pagamento de teste em produção fica no livro e no Financeiro para sempre; dá para anular ou reembolsar, mas não para apagar. Todo lançamento de teste leva "TESTE" na observação. Os pedidos de teste nunca são excluídos.
4. **Nenhum dado pessoal real em documentos, prints versionados ou no Git.** Como evidência, valem o código do pedido e os valores. **Identificadores bancários** (E2E, chave PIX, agência e conta, nome do recebedor ou do pagador) aparecem só mascarados, com no máximo os 4 últimos caracteres; o identificador completo fica só no livro e no extrato. Sem nome, CPF, telefone, e-mail ou endereço.
5. **Defeitos encontrados são registrados e propostos, não corrigidos durante a validação** (sem implementações nem refatorações sem alinhamento).
6. **Quem faz o quê:**
   - a Ana executa o que exige o login de admin, aparelho ou conta bancária;
   - eu faço as conferências somente leitura no banco e na API, a navegação sem escrita e o registro.

---

## 3. Inventário do que será validado

| Área | Funcionalidades |
|---|---|
| **Vitrine** | Início, busca, página do produto, favoritos, 404, sitemap e robots |
| **Compra** | Montagem guiada (produto, modelo, personalização, entrega, resumo); adicionais e preço calculado no servidor; sacola; retirada ou Correios com frete; checkout com identificação da compra pelas linhas da sacola (sem duplicar); PIX estático com txid; prazo de 48 h; limites contra abuso |
| **Pós-compra (cliente)** | Tela de pagamento que volta depois de recarregar; pagamento parcial e "o que falta"; nova verificação ao voltar à página; acompanhamento pelo código, sem valores |
| **Conta do cliente** | Cadastro e login (SEC-5: e-mail autoconfirmado), "Minha conta" (UI-11: sem mensagens; item 40) |
| **Painel: pedidos** | Lista, filtros e "a revisar"; detalhe; mudança de status protegida contra tela desatualizada; mensagens prontas do WhatsApp (sem envio automático); lembrete; cancelamento com devolução de materiais |
| **Painel: financeiro** | Registro de recebimentos e saídas; anulação; confirmação de pagamento e de entrega pelo livro; entrega com saldo justificada; aplicação entre pedidos com consentimento; devolução pelo PIX original; páginas Pagamentos (pendências e conciliação) e Financeiro (caixa, interno, posição) |
| **Painel: catálogo e cadastros** | Produtos (com imagens no Storage), categorias, opções e adicionais por produto, estoque (com o reservado por pedidos aguardando pagamento), clientes, relatórios, configurações, integrações (informativa) |
| **Operação** | Ping diário (plano gratuito, OPS-0 e OPS-7), rotina pg_cron da 39b, backup completo e restauração, linha de base |

---

## 4. Cenários de ponta a ponta

Prioridades:
- **P0:** necessário antes do primeiro pedido real ou do lançamento;
- **P1:** antes de divulgar a loja;
- **P2:** melhoria e acompanhamento.

Ambientes:
- **L:** local, já automatizado;
- **PL:** produção, somente leitura;
- **PC:** produção controlada, com escrita autorizada e a Ana.

### 4.1 P0

| ID | Cenário | Amb. | Passos (resumo) | Critérios de aceite |
|---|---|---|---|---|
| **VF-01** | **Compra completa com pagamento real** (retirada), cobrindo o pagamento parcial e a robustez do checkout | PC | 1. No celular, montar um produto de baixo valor com um adicional, pôr na sacola e finalizar. 2. Recarregar a página com a tela de pagamento aberta e fechar e reabrir a sacola. 3. Pagar **parte da entrada** por PIX no app do banco (conferir o nome do recebedor, o valor e a identificação). 4. No painel, registrar o recebimento como está no extrato (valor, data no banco, meio, identificador E2E). 5. No celular, voltar à página: aparece "faltam R$ x", sem PIX da entrada inteira; o lembrete do painel cobra só o que falta. 6. Pagar o restante da entrada e confirmar o pagamento pelo painel de confirmação, com o recebimento. 7. Levar por produção, pronto e enviado, e confirmar a entrega registrando o pagamento do restante do total. 8. Conferir Financeiro, Pagamentos e o acompanhamento | Um pedido só, mesmo com recarga e reabertura. Preço e entrada iguais aos da tela. O PIX lido no banco tem o valor e o txid do pedido. Cada lançamento é igual ao extrato, centavo por centavo. "Faltam" está certo, e nenhuma tela pede a entrada inteira depois do pagamento parcial. A confirmação só passa com a entrada coberta. A situação final é "quitado". O caixa do Financeiro soma o mesmo que o extrato no período; a conciliação lista os lançamentos com o identificador. O estoque foi baixado uma vez. Nenhum erro na tela. As mensagens do WhatsApp estão prontas e corretas, sem envio automático |
| **VF-02** | **Cancelamento com reembolso pelo PIX original**, em produção (decisão de materiais) | PC | 1. Segundo pedido de baixo valor, entrada paga por PIX e confirmada. 2. Levar a "em produção". 3. Cancelar informando quanto de cada material volta. 4. Conferir que a situação está "a devolver" pelo integral. 5. Devolver o valor pelo app do banco (devolução do PIX recebido). 6. Registrar o reembolso apontando o PIX original | Material devolvido exatamente como decidido, com o registro imutável. "A devolver" pelo integral, sem retenção (OPS-13). O reembolso não passa do recebido. A situação final é "devolvido". O Financeiro mostra o reembolso no caixa. A conciliação bate com o extrato (entrada e devolução) |
| **VF-03** | **Configuração e rotinas de produção** | PL | Validação da configuração do PIX (o servidor recusa e alerta "PIX com problema"); número do WhatsApp; `node scripts/diagnostico-origem.mjs` (segredo da origem igual ao da Vercel); execuções do pg_cron (`cron.job_run_details`); ping diário (OPS-7, no painel da Vercel, pela Ana); Security e Performance Advisors | Tudo conforme o registrado; nenhuma execução agendada falhando; nenhum alerta novo de segurança além dos intencionais (SEC-12) |
| **VF-04** | **Requisitos de lançamento** (não são testes: são condições) | — | OPS-11 (hospedagem comercial), OPS-12 (política de privacidade), OPS-13 (orientação jurídica sobre cancelamento e reembolso, e informação ao cliente) | **Resolvidos de fato, com evidência; uma decisão registrada não basta.** OPS-11: o projeto num plano que permita uso comercial, ou migrado, conferido no painel ou na fatura. OPS-12: a política publicada no site e acessível no checkout. OPS-13: a orientação jurídica recebida e refletida nas regras e nas informações ao cliente. Depois da mudança de hospedagem: repetir VF-03, a fumaça e uma versão curta do VF-01 |

### 4.2 P1

| ID | Cenário | Amb. | Passos (resumo) | Critérios de aceite |
|---|---|---|---|---|
| **VF-05** | **Pedido vencido** (39a) e cancelamento antes da produção | PC | Um pedido de teste sem pagamento, de produto com estoque folgado, deixado por 72 h. Conferir a lista, o início do painel, o estoque reservado, o lembrete e o cartão de prazo; depois, cancelar | "A revisar" depois de 48 h e "pode cancelar" depois de 72 h. A data-limite do cliente é igual à do painel. O cancelamento devolve exatamente o reservado (39c-1, automático). A mensagem pronta pede para não usar mais o PIX |
| **VF-06** | **Entrega pelos Correios** | PC ou L | Montar com endereço e frete (pode ser o VF-01 ou o VF-02, se a Ana preferir) | Frete no total e na entrada (50% do total, com o frete). Endereço completo no painel. Mensagem de "enviado" decidida (OPS-8: rastreio prometido sem campo) |
| **VF-07** | **Catálogo pelo painel** (**decidido em 2026-12-14: só no ambiente local**, sem publicar produtos fictícios; §10.4). **Passos corrigidos em 2026-12-14 (§9.4):** produto não tem estado "inativo" [F]. Ele aparece na vitrine assim que é criado e só sai quando é excluído. Só as opções (cores, glitters, adicionais etc.) podem ser desativadas | L | 1. Anotar o estoque de um material. 2. Criar a categoria "TESTE" e, nela, o produto "TESTE", com imagem, preço, prazo, uma cor e um adicional com estoque. 3. Conferir na vitrine e na montagem. 4. Editar o preço, o prazo e as opções e trocar a imagem; conferir de novo. 5. Desativar o adicional em Opções, conferir a montagem e reativar. 6. Ajustar o estoque do material e voltar ao valor anotado. 7. Tentar excluir um produto que já tem pedido local. 8. Tentar excluir a categoria "TESTE" com o produto dentro, inclusive por uma aba aberta antes de o produto existir (página desatualizada). 9. Excluir o produto "TESTE" e depois a categoria | Na vitrine, o produto aparece na categoria certa, com o preço, o prazo, as opções e a imagem do cadastro. A imagem carrega do Storage local. As edições aparecem sem dados antigos. A opção desativada some da montagem e volta ao ser reativada. O estoque volta exatamente ao valor anotado. A exclusão de produto com pedido é recusada e o pedido fica intacto; anotar a mensagem exibida, que hoje é o erro do banco [I]. A exclusão de categoria com produto é recusada. Depois da correção do COE-31, que é necessária antes do lançamento, o banco também recusa, mesmo pela aba desatualizada. O produto excluído some da vitrine; anotar que a imagem fica no Storage, porque o código não a apaga [F]. No fim, nada "TESTE" sobra |
| **VF-08** | **Vitrine e navegação em aparelhos reais** | PL | Celular Android (Chrome) e iPhone (Safari), além do computador: início, busca, produto, favoritos, 404 e montagem até o resumo, **sem finalizar** | Sem erro; textos legíveis (LAY-4 registrado); imagens nítidas; o preço muda com os adicionais; favoritos persistem; o tempo de carregamento é aceitável |
| **VF-09** | **Conta do cliente** | PC | Cadastro com uma conta de teste, login, "Minha conta", logout | Funciona como hoje; anotar o que confirmar o SEC-5 (autoconfirmação) e o UI-11 (mensagens), sem corrigir agora (item 40). A conta de teste é removida depois, com autorização |
| **VF-10** | **Painel com duas abas e conexão ruim** | PC | Durante o VF-01 ou o VF-02: mudar o status numa aba com a outra desatualizada; repetir uma confirmação com a rede desligada no meio | Nada muda com a tela desatualizada (a mensagem diz o status atual). Com a resposta perdida, a tela fica "incerta" e a verificação seguinte resolve sem duplicar |
| **VF-11** | **Relatórios e início do painel** | PL | Comparar os números do painel com consultas somente leitura no banco | Os números do início, dos Relatórios, do Financeiro e de Pagamentos batem com o banco |
| **VF-12** | **Recuperação** | L | Backup completo e restauração da estrutura (já feitos em 2026-12-14); decidir o OPS-0 (plano Pro) antes de pedidos reais | Restauração 18/18; decisão do OPS-0 registrada |

### 4.3 P2

| ID | Cenário | Amb. | Observação |
|---|---|---|---|
| VF-13 | Aplicação de valor entre pedidos, em caso real | L (feito) e PC quando acontecer | Coberta pelos testes locais. Em produção, no primeiro caso real, seguindo o roteiro do painel: consentimento registrado, titulares conferidos |
| VF-14 | Entrega com saldo pendente (exceção) | L (feito) e PC quando acontecer | Só para uma entrega de fato realizada sem quitação; a justificativa fica registrada; o saldo continua pendente. Não é venda a prazo |
| VF-15 | Limites contra abuso em produção | L (feito) e PL | Não criar 4 pedidos de teste em produção: a origem já foi validada na Vercel (39b), e os limites estão cobertos por testes locais e corridas. Em produção, só a conferência somente leitura dos contadores e da rotina |
| VF-16 | Desempenho, acessibilidade e SEO | PL | EF-1 (render dinâmico), LAY-4 e LAY-5, metadados e sitemap. Medir antes de propor |

---

## 5. Critérios gerais de aceite

Valem para todo cenário:

- **Integridade:**
  - estoque = antes − baixas + devoluções registradas;
  - cada pedido tem no máximo um registro de compra;
  - a situação financeira de cada pedido é coerente com o livro;
  - nenhuma confirmação sem recebimento suficiente, salvo a entrega com saldo justificada.
- **Idempotência:** recarregar, clicar duas vezes, voltar ou reenviar nunca duplica pedido, lançamento ou confirmação.
- **Mensagens:** sucesso, recusa e incerteza são distinguíveis, e nenhuma afirma um sucesso que não houve.
- **Cliente:** nenhuma cobrança sem a situação verificada, e nenhum dado de outro pedido visível.
- **Evidência:**
  - código do pedido e valores; identificadores bancários só mascarados (§2, item 4); sem dados pessoais;
  - conferência no banco (somente leitura) antes e depois;
  - linha de base sem mudança fora do esperado.

---

## 6. Sequência proposta

> **Substituída em 2026-12-15** pela §7 de [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md) (portfólio, sem pagamentos reais).

| Fase | Conteúdo | Escrita em produção | Depende de |
|---|---|---|---|
| 0 | VF-03, VF-08 (parte sem login), VF-11, VF-12: conferências somente leitura e navegação | Não | Autorização de leitura |
| 1 | VF-01 (com VF-10), depois VF-02 | Sim: 2 pedidos e pagamentos reais de baixo valor, registros permanentes | D1, D2 e **OPS-11 resolvido** (D3, decidido em 2026-12-14) |
| 2 | VF-05, VF-06, VF-09 em produção; VF-07 no local | Sim: pedidos e conta de teste (o VF-07 não escreve em produção) | Fase 1 sem pendências materiais |
| 3 | VF-04: depois da hospedagem comercial e da política de privacidade, repetir VF-03, a fumaça e o VF-01 curto | Sim: 1 pedido | OPS-11, OPS-12 |
| 4 | P2, conforme os casos reais | Conforme o caso | — |

**Decidido em 2026-12-14 (D3): a hospedagem comercial (OPS-11) se resolve antes dos pagamentos reais de teste.** A recomendação anterior fica como registro: [R] A Fase 1 pode começar antes do OPS-11: os fluxos de negócio não dependem da hospedagem, e repetir na Fase 3 só a parte que depende dela custa pouco. [L] Se a Ana preferir não fazer pagamentos reais antes da mudança de hospedagem (o plano Hobby da Vercel é para uso não comercial), as Fases 1 e 2 ficam para depois do OPS-11.

---

## 7. Decisões que dependem da Ana

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| D1 | **Pagamentos reais de teste** | (a) Dois pedidos de baixo valor (VF-01 e VF-02), pagos por alguém de confiança, com reembolso no VF-02. (b) Só o VF-01. (c) Nenhum: esperar o primeiro pedido real | (a): o primeiro uso do livro, do reembolso e da conciliação com um caso controlado. O dinheiro vai para a conta da própria loja e, no VF-02, volta a quem pagou. Não há custo além de eventuais tarifas e do material, se a peça do VF-01 for produzida |
| D2 | **Registros permanentes** | Os lançamentos e as confirmações de teste ficam no livro e no Financeiro de dezembro, marcados como "TESTE" | Aceitar: não há como apagar sem desfazer a garantia de só acréscimos |
| D3 | **Ordem em relação ao OPS-11** | Validar agora e repetir só o que depende da hospedagem, ou esperar a mudança | **Decidido em 2026-12-14: resolver o OPS-11 antes dos pagamentos reais de teste** |
| D4 | **Ambiente de homologação separado** | Hoje: local, mais produção controlada. Um projeto Supabase separado custaria o plano Pro ou outra conta (o limite de projetos gratuitos já está em uso) | Não agora: o local cobre quase tudo, e a produção controlada cobre o resto |
| D5 | **Decisões de produto que afetam a validação** | OPS-8 (rastreio prometido na mensagem de envio) e OPS-9 (embalagem para presente) | Decidir o OPS-8 antes do VF-06 |
| D6 | **Aparelhos** | Quais celulares estão disponíveis (Android e iPhone) | Pelo menos um de cada, se possível |

---

## 8. Pendências mantidas

- **Requisitos de lançamento:** OPS-11 (hospedagem comercial), OPS-12 (política de privacidade) e OPS-13 (orientação jurídica).
- **Correção necessária antes do lançamento:** COE-31 (exclusão de categoria apagando produtos), tratada junto com o VF-07 (reclassificada em 2026-12-14).
- **Registradas:** HIG-18 (trava nas reversões dos itens 37 e 38).
- **Operacionais e de produto:** OPS-0, OPS-7, OPS-8, OPS-9.
- **Item 40** (UI-11 "Minha conta", SEC-12, OPS-8, HIG-8) e SEC-5.
- **Melhorias registradas:** COE-27, COE-28, EF-1, EF-3, EF-4, EF-6, EF-7, LAY-4, LAY-5, HIG-9, HIG-10, HIG-14, HIG-15, HIG-16.

Nada disso será implementado sem alinhamento.

---

## 9. Fase 0: resultados (2026-12-14, somente leitura)

**Autorização:** merge do PR #51 (feito: `8974ac0`, deploy de produção às 23:27 UTC) e conferências não destrutivas, sem escrita em produção, sem pagamentos, pedidos, mudanças de configuração ou correções.

**Nada foi gravado [F]:**
- Linha de base antes (23:27:33 UTC) e depois (23:37:47): "Nada mudou". Ela também é igual à de depois do deploy da 39c-2 (21:04:59).
- Consultas ao banco: em transação `READ ONLY`.
- Navegação: com uma guarda que só deixava passar as ações do servidor de leitura.
  - Foram chamadas só `trackOrder` e `getCheckoutCustomerData`; nenhuma foi bloqueada.
  - "Confirmar e pagar" nunca foi clicado.
  - Nenhuma escrita foi enviada ao Supabase.

### 9.1 Resultado por cenário

| Cenário | Resultado | Evidência | Critérios de aceite |
|---|---|---|---|
| **VF-03** Configuração e rotinas | **Atendido, com 2 conferências da Ana** (PIX atual e ping) e 1 achado novo (SEC-15) | **[F] PIX:** o último PIX gravado (PED-ZLQBKMT7, 2026-12-13) confere: formato, CRC, chave válida do tipo celular, QR estático, moeda, país, nome com 15 e cidade com 8 caracteres ASCII, valor igual à entrada e txid igual ao código. A configuração atual da Vercel não é legível daqui: sem login, o único sinal seria criar um pedido.<br>**[F] Origem:** `diagnostico-origem.mjs` OK. O segredo da Vercel confere com o do Chaveiro, e um `X-Forwarded-For` forjado não prevalece.<br>**[F] pg_cron:** 21 execuções de 21, todas com sucesso, de hora em hora desde 03:07 UTC, sem lacuna (maior duração: 72 ms). O painel lê "limpeza ativa".<br>**[I] Ping (OPS-7):** a consulta do `/api/keep-alive` rodou 29 vezes desde 2026-12-10. Isso é compatível com o agendamento, mas não o comprova: a contagem não tem horário, e a rota é pública.<br>**[F] WhatsApp:** o link do site tem o formato 55 + DDD + 9 dígitos.<br>**[F] Advisors de segurança:** 21 alertas, todos intencionais ou já registrados (SEC-12; detalhe na SEC-12 do diagnóstico).<br>**[F] Advisors de desempenho:** 36, nenhum crítico; os 7 novos são do livro vazio (EF-7).<br>**[F] Auth:** cadastro aberto, e-mail autoconfirmado (SEC-5), senha de 6 ou mais caracteres, sem verificação de senhas vazadas, sem captcha. **`site_url` é `http://localhost:3000`, e a lista de redirecionamento está vazia (SEC-15).**<br>**[F] Supabase:** plano **free** (OPS-0), projeto saudável, Postgres 17.12.0.002, região us-east-1; as funções da Vercel rodam em iad1, na mesma região | Nenhuma execução agendada falhando ✅. Nenhum alerta de segurança novo além dos intencionais ✅. Configuração "conforme o registrado": PIX gravado ✅; PIX atual e ping: **a Ana confere** |
| **VF-08** Vitrine sem login (parte automática) | **Atendido no funcional**, com achados de conteúdo (COE-30) e de acessibilidade (LAY-7) | **[F] Ambiente:** Chromium com 3 perfis: computador 1366×768, iPhone 13 e Pixel 7 emulados (não são aparelhos reais).<br>**[F] Páginas:** início, busca, produto, favoritos, 404, acompanhar e minha conta, todas com o status esperado. Sem erro de JavaScript (só o 404 esperado na página 404), nenhuma imagem quebrada, todas com `alt`, sem rolagem lateral, deslocamento de layout 0.<br>**[F] Montagem:** categoria, modelo, cor e resumo, depois a sacola, depois "Finalizar Pedido" (formulário com 4 campos) **sem enviar**. Preço igual em todas as telas (R$ 12,00).<br>**[F] Favoritos:** persistem no aparelho.<br>**[F] Código inexistente:** "Pedido não encontrado".<br>**[F] Tempos (curl, sem limitar a rede):** HTML do início em 0,54 s (167 KB, render dinâmico, EF-1); demais páginas em 0,2 a 0,3 s.<br>**[F] Cabeçalhos:** HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` e `Permissions-Policy`; sem CSP (SEC-17).<br>**[F] Rotas:** `/admin` → `/login`; `/api/origem` → 404 sem token. `robots.txt` bloqueia `/admin/`, `/api/` e `/login`. O sitemap tem 3 URLs, sem as páginas de produto (LAY-7) | Sem erro ✅. Preço muda e confere ✅. Favoritos persistem ✅. Textos legíveis: **não**, com textos de 10 px (LAY-4) e alvos pequenos (LAY-7). Aparelhos reais: **a Ana confere** (D6) |
| **VF-11** Início, relatórios e financeiro | **Números esperados calculados**; comparação no painel pela Ana | **[F] Banco (somente leitura, como admin):**<br>- aguardando pagamento: 0; a produzir: 0; prontos ou enviados: 0; a receber: R$ 0,00;<br>- pedidos do mês: 0 ativos e 9 cancelados; vendas: R$ 0,00;<br>- recentes: PED-ZLQBKMT7, PED-M3L64Y8R, PED-NUQ2AWGQ, PED-3L2CWMY4, PED-A6ZB98TA, PED-DUBLYMT5;<br>- Financeiro: caixa 0, 0 lançamentos, 0 aplicações;<br>- Pagamentos: 0 pendências; posição "anterior ao registro": 14 pedidos;<br>- proteção: ativa, 0 recusas em 24 h | Batem com o banco: **a Ana confere**. [R] Com tudo zerado, a comparação vale pouco; repetir o VF-11 depois da Fase 1, com lançamentos reais |
| **VF-12** Recuperação | **Atendido sem repetir** | **[F] Backup:** backup completo `…20-57-58-cb20` e restauração da estrutura 18/18, em 2026-12-14. A linha de base não mudou desde então, então o backup reflete o estado atual.<br>**[F] Plano:** Supabase no plano free, sem restauração pelo painel | Restauração 18/18 ✅. Decisão do OPS-0 antes de pedidos reais: **pendente (Ana)** |
| **VF-04** Requisitos de lançamento (conferência) | **Não atendido** (esperado: são condições abertas) | **OPS-11:**<br>- [F] o site roda na Vercel, no escopo `acgeners-projects`;<br>- [F] os Termos da Vercel, relidos em 2026-12-14, dizem: "You shall only use the Services under a Hobby plan for your personal or non-commercial use";<br>- [I] o nome do escopo é o padrão das contas pessoais: compatível com o Hobby, mas não prova o plano;<br>- o plano não é visível sem o painel.<br>**OPS-12:** [F] não há política de privacidade nem link para ela; o site exibe o selo "Dados protegidos".<br>**OPS-12 e OPS-13:** [F] o rodapé não identifica a loja: nome, CPF ou CNPJ, endereço e e-mail. [L] Decreto 7.962/2013, art. 2º | Resolvidos de fato: **não** (OPS-11, OPS-12 e OPS-13 abertos) |
| **Permissões** (complemento da Fase 0) | **Atendido** | **[F] Tabelas:**<br>- RLS ligada nas 16 tabelas do `public`;<br>- nenhuma política de escrita para visitante;<br>- livro, movimentos e confirmações: sem acesso de visitante; leitura só para admin;<br>- `situacao_financeira` com `security_invoker`.<br>**[F] Funções executáveis por visitante:**<br>- `track_order` (intencional);<br>- `handle_new_user` (SEC-12);<br>- 4 validadoras imutáveis, que rodam com as permissões de quem chama (sem `SECURITY DEFINER`).<br>**[F] Storage:** bucket público só para as imagens dos produtos, sem políticas de escrita; o envio é pelo servidor depois de `requireAdmin`.<br>**[F] Contas:** 2 admins e 3 contas, todas confirmadas.<br>**[F] Histórico do Git (público, SEC-16):** a varredura de padrões de segredo (JWT, token da Supabase, chave do Asaas, URL do Postgres com senha) não achou nada.<br>**[I] Higiene (SEC-17):** os privilégios padrão do Supabase dão ao visitante `TRUNCATE` e afins em 11 tabelas antigas, mas nem a API nem o GraphQL executam `TRUNCATE` | Visitante sem acesso a dados de outros ✅ |

### 9.2 Problemas encontrados

Nenhum bloqueia a Fase 1. Impacto: o efeito, se acontecer. Prioridade: P0 (antes do primeiro pedido real), P1 (antes de divulgar), P2 (melhoria).

| ID | Problema | Impacto | Prioridade | Encaminhamento |
|---|---|---|---|---|
| **COE-30** | **Vitrine com promessas sem base [F]:**<br>- o banner do início tem "Dia das Mães" fixo no código (em dezembro), "Promoção" nos chaveiros sem promoção, "Mais vendido" sem vendas e "Ver kits de presente" sem kits;<br>- "Nossa história" cita porta-alianças, que não estão no catálogo;<br>- os depoimentos ilustrativos (UI-8) citam porta-alianças e kits | Médio: credibilidade; [L] oferta e publicidade (CDC, arts. 30 e 37) | P1 | Decisão de conteúdo da Ana; a correção é simples depois de alinhada |
| **SEC-15** | **Auth com `site_url` em `http://localhost:3000`** e lista de redirecionamento vazia [F] | Hoje baixo [I]: nenhum fluxo do site manda e-mail com link (autoconfirmação ligada, sem recuperação de senha). Alto se a confirmação de e-mail (SEC-5) ou a recuperação de senha forem ligadas: os links levariam a `localhost` | P1, e antes do SEC-5 | Ajuste de configuração no Supabase (sem código), com autorização |
| **SEC-16** | **O repositório no GitHub é público [F].** Expõe a arquitetura, as análises de segurança, os procedimentos e os códigos dos pedidos de teste. Não há segredos nem dados pessoais no histórico (varredura acima) | Baixo a médio: a defesa está no banco, não no sigilo, mas o mapa facilita o ataque | P1 (decisão) | A Ana decide. Torná-lo privado não tem custo [I]; conferir o deploy da Vercel depois da mudança |
| **LAY-7** | **Acessibilidade e SEO da vitrine [F]:**<br>- sem `h1` no início, na busca e na montagem;<br>- título com a marca duplicada ("Busca \| Essência & Arte \| Essência & Arte");<br>- pontos do carrossel com 6×6 px;<br>- botão de mostrar senha sem nome acessível;<br>- no celular, o botão do WhatsApp cobre parte do conteúdo e as setas do banner ficam sobre o texto;<br>- sitemap sem as páginas de produto | Baixo | P2 (VF-16) | Junto com LAY-4 e LAY-5 |
| **SEC-17** | **Higiene de base [F]:**<br>- conexões diretas ao banco sem SSL obrigatório e sem restrição de rede (padrões do Supabase);<br>- privilégios padrão de visitante (inclusive `TRUNCATE`) em 11 tabelas antigas, sem efeito pela API [I];<br>- sem CSP | Baixo | P2 | Junto com a SEC-12 |
| **UI-12** | **Sem recuperação de senha** para clientes (a conta é opcional; a compra não exige conta) [F] | Baixo | P2 | Item 40, com SEC-5 e SEC-15 |
| — | **Plano: o VF-07 não funciona como escrito [F].** Produtos não têm "inativo" (só as opções têm `is_active`). Um produto de teste criado pelo painel aparece na vitrine na hora | — | Antes da Fase 2 | ✅ VF-07 corrigido em 2026-12-14 (§4.2 e §9.4) |

### 9.3 Verificações que dependem só da Ana

1. **Painel:**
   - Pedidos sem o alerta "PIX com problema";
   - cartão de proteção "ativa", com 0 recusas;
   - início, Financeiro e Pagamentos com os números da §9.1 (VF-11).
2. **Vercel:**
   - o plano do projeto (OPS-11), em Settings → Billing;
   - a execução diária do `/api/keep-alive` (OPS-7), em Settings → Cron Jobs ou nos Logs.
3. **WhatsApp:** o número do botão do site é o da loja, e as mensagens chegam.
4. **Aparelhos reais (D6):**
   - iPhone (Safari) e Android (Chrome), da vitrine até o formulário, sem finalizar;
   - anotar a legibilidade e se o botão do WhatsApp atrapalha.
5. **Decisões:**
   - D1 a D3;
   - conteúdo da vitrine (COE-30);
   - ajuste do Auth (SEC-15);
   - visibilidade do repositório (SEC-16);
   - OPS-0 antes de pedidos reais.

### 9.4 Correção do VF-07

A premissa "criar um produto inativo" é falsa. Há duas alternativas:
- **(a) [R]** Validar o cadastro de produtos no ambiente local, onde ele já é coberto. Em produção, conferir só que as imagens dos produtos existentes carregam do Storage (feito na Fase 0).
- **(b)** Criar o produto de teste em produção num horário sem movimento, com nome "TESTE" e excluí-lo em seguida. Ele fica visível a qualquer visitante enquanto existir.

Criar um estado "inativo" para produtos seria uma implementação, que exige alinhamento.

**Correção aplicada em 2026-12-14:** alternativa (a), decidida no encerramento da Fase 0 (§10.4). Os passos e os critérios do VF-07 (§4.2) passaram a seguir o modelo real [F]:
- **Produto:** nome, preço, prazo, uma categoria, imagens (Storage) e opções vinculadas. Não tem estado "ativo" e aparece na vitrine do momento em que é criado até ser excluído.
- **Opções** (cores, glitters, adicionais, embalagens e fretes): têm `is_active`. A vitrine só mostra as ativas.
- **Estoque:** um valor por material, gravado por cima do anterior. O ajuste não deixa histórico.
- **Exclusões:** o banco recusa excluir produto que tem pedido (`order_items` sem cascata). A tela recusa excluir categoria com produtos. Mas o banco apagaria os produtos junto com a categoria (`ON DELETE CASCADE`), por isso a COE-31.
- **Imagens:** excluir um produto não apaga as imagens dele do Storage.

### 9.5 Recomendação para a próxima fase

- **[R] Fase 1 tecnicamente liberada:** nada na Fase 0 bloqueia a compra, o pagamento, o registro no livro ou o reembolso.
- **Antes dela:**
  1. As conferências 1 a 3 da §9.3, porque com o PIX mal configurado a compra é recusada.
  2. As decisões D1 a D3.
  3. A decisão sobre o OPS-0 para pedidos de teste. [R] O plano free basta para dois pedidos de teste; o Pro antes de vender.
  4. Backup completo e linha de base no dia.
  5. Autorização específica.
- **Antes de divulgar, independentes da Fase 1:** COE-30 e SEC-15.
- **[L] Pagamentos de teste no plano Hobby:** se são uso comercial depende de orientação (OPS-11). A ressalva da §6 continua.

---

## 10. Encerramento da Fase 0 (2026-12-14)

**Autorizado:**
- merge do PR #52;
- correção do `site_url` do Auth (SEC-15), com conferência antes e depois;
- verificações não destrutivas.

**Não autorizado:**
- mudar a visibilidade do repositório;
- iniciar a Fase 1;
- pagamentos;
- contratações;
- outras alterações em produção.

### 10.1 O que foi feito [F]

- **PR #52:** mesclado (`f0d76fd`), com deploy de produção concluído.
- **SEC-15 corrigido** às 00:28:30 UTC de 2026-12-15 (21:28 de 2026-12-14 em Brasília).
  - **Mudança:** o `site_url` do Auth passou de `http://localhost:3000` para `https://essencia-arte.vercel.app`, o mesmo endereço de `NEXT_PUBLIC_SITE_URL` usado pelo sitemap. O pedido à Management API levou só esse campo.
  - **Conferência:** a configuração completa foi gravada antes e depois, fora do repositório (`../backups/auth-config-…-antes.json` e `…-depois.json`, com permissão 600, porque podem conter segredos). Das 244 chaves, **só `site_url` mudou**.
  - **Serviço de login:** a configuração pública continua igual (cadastro aberto, e-mail autoconfirmado, só o provedor de e-mail), e a saúde responde 200.
  - **Páginas:** `/`, `/login`, `/minha-conta` e `/pedido/acompanhar` respondem 200; `/admin` redireciona para `/login`.
  - **Banco:** linha de base sem mudança.
  - **Fluxos locais preservados:**
    - o banco local tem a própria configuração (`supabase/config.toml`: `127.0.0.1:3000`), que não mudou;
    - nenhum fluxo do app usa o `site_url`: o login é por senha, o cadastro é autoconfirmado, não há `redirectTo`, recuperação de senha, link mágico nem OAuth;
    - a lista de redirecionamentos continua vazia, como pedido ("preservar as demais configurações"). Se um fluxo futuro precisar voltar para `localhost`, será preciso incluí-lo nela, com autorização.

### 10.2 SEC-16: tornar o repositório privado é compatível?

**Sim, com três condições e uma perda.**

| Ponto | Situação | Fonte |
|---|---|---|
| Vercel Hobby e repositório privado | O Hobby publica a partir de repositório privado **de conta pessoal**; de organização, não. O repositório é da conta pessoal `acgeners` | [F] documentação da Vercel (Git, "Deploying private Git repositories"); API do GitHub |
| Autor dos commits | No Hobby, o autor de cada commit precisa ser o dono da conta da Vercel, conferido pelas "Login Connections". Os commits da `main` desde junho são todos da conta `acgeners`; os 27 sem conta vinculada são de abril e não afetam deploys futuros. **A Ana confere** que a conta da Vercel está ligada ao GitHub `acgeners`. Um commit feito com outra identidade deixaria de ser publicado | [F] documentação da Vercel; [F] API do GitHub; [I] o escopo `acgeners-projects` sugere a ligação |
| Acessos ao repositório | Só a dona (`acgeners`, admin). Sem forks, webhooks, chaves de deploy, Actions, Pages ou regras de proteção de branch. O GitHub App da Vercel já tem acesso | [F] API do GitHub |
| Revisores | Antigravity usa o clone local e o `gh` com a conta da dona, então não é afetado. **O ChatGPT precisa de outro caminho se hoje lê o repositório pela web pública** (por exemplo, o conector do GitHub autorizado na conta, ou textos colados) | [I] depende de como a leitura é feita hoje |
| **Perda** | **A varredura de segredos e o bloqueio de push com segredo, hoje ligados, só são gratuitos em repositórios públicos.** Num repositório privado de conta pessoal, os dois somem | [F] documentação do GitHub (secret scanning, push protection) |
| O que já foi público | Público desde 2026-04-28. Tornar privado não apaga cópias ou índices feitos até lá | [I] |

**[R] Recomendação:**
- Tornar privado é viável e coerente com uma loja que vai operar.
- Faça isso junto com o OPS-11, porque mudar de hospedagem ou ir para a Vercel Pro muda as regras de autor e de membros.
- Faça com um roteiro curto:
  1. confirmar a "Login Connection" da Vercel;
  2. confirmar o acesso dos revisores;
  3. mudar a visibilidade;
  4. publicar um commit só de documentação e ver o deploy;
  5. repor a varredura de segredos com uma checagem local antes do commit (exige alinhamento, por ser implementação).

Até lá, a disciplina atual continua: nada sensível no Git.

**Decisão dos revisores (2026-12-14):**
- Tornar o repositório privado, de preferência junto com o OPS-11.
- Antes disso, a varredura de segredos que substitui a do GitHub precisa estar funcionando. A proposta está em [`PROPOSTA-VARREDURA-SEGREDOS.md`](PROPOSTA-VARREDURA-SEGREDOS.md): Gitleaks antes do commit e no GitHub Actions, com custo zero.
- O ChatGPT lê o repositório pelo conector autenticado do GitHub. Depois da mudança, conferir que esse acesso continua.
- A visibilidade só muda com autorização.
- **Camadas 1 e 2 implementadas em 2026-12-14** ([proposta](PROPOSTA-VARREDURA-SEGREDOS.md) §7). A camada 3 foi adiada. Antes da mudança de visibilidade, falta a Ana confirmar no Billing do GitHub que o Actions não vai gerar cobrança.

### 10.3 Contas administrativas

**[F] Leitura somente leitura do Auth:** 3 contas, todas com e-mail confirmado, só provedor de e-mail, sem MFA, nenhuma bloqueada.

| Conta | Admin | Criada | Último login | Sessões ativas (último uso) |
|---|---|---|---|---|
| Admin A | sim | 2026-04-29 | 2026-12-08 | 2: uma em uso (2026-12-14) e uma sem uso desde 2026-05-08 |
| Admin B | sim | 2026-04-29 | 2026-04-30 | 2: sem uso desde 2026-06-10 e desde 2026-04-30 |
| Conta de teste (domínio `exemplo.com`) | não | 2026-04-27 | nunca | 0 |

- **Quem é cada conta: a Ana confirma.** Não há lista documentada de admins; o README só descreve como promover alguém. Os e-mails não vão para este documento, porque o repositório é público.
- **[F] As sessões não expiram:** no plano gratuito, limitar a duração das sessões ou o tempo sem uso é recurso só do Pro (documentação do Supabase). Uma sessão antiga de admin, num aparelho esquecido, continua dando acesso ao painel. Registrado como **SEC-18**.
- **Saídas possíveis, sem mexer em permissões nem excluir contas:**
  - a Ana sai ("Sair") nos aparelhos que reconhece;
  - com autorização, encerrar as sessões sem uso (só as sessões; as contas ficam).

**Complemento de 2026-12-14: o que acontece quando uma sessão é encerrada.** Testado no Supabase local, com um usuário temporário que foi removido no fim:

| Depois de apagar a sessão | Resultado | Fonte |
|---|---|---|
| Painel e "Minha conta" | Recusam na hora. O app confere a sessão no servidor de login a cada acesso (`getUser()` em `src/proxy.ts`, no layout do painel e em `requireAdmin`), e a resposta é `session_not_found` | [F] teste local; código |
| Renovar o acesso | Recusado (`refresh_token_not_found`). Os tokens de renovação são apagados junto com a sessão | [F] teste local; [F] na produção, a mesma regra de cascata em `auth.refresh_tokens` |
| Token de acesso já emitido, usado direto na API do banco | **Continua aceito até expirar**, porque a API do banco não confere a sessão | [F] teste local; [F] documentação do Supabase |
| Validade do token de acesso | **1 hora** (`jwt_exp` = 3600 s, na produção e no local) | [F] configuração do Auth |

- **Validade residual nas sessões sem uso: nenhuma [I].** O último token de acesso delas foi emitido no último uso (abril a junho) e venceu uma hora depois. Encerrar essas sessões corta tudo na hora.
  - A versão do serviço de login da produção (v2.199.0) é mais nova que a do local (v2.188.1). [I] O comportamento é o mesmo.
- **Na sessão em uso**, encerrar deixa no máximo 1 hora de acesso direto à API para quem já tem o token. Pelo painel, o acesso acaba na hora.
- **[F] O "Sair" do site encerra todas as sessões da conta, não só a do aparelho.** O app chama `signOut()` sem escopo, e o padrão da biblioteca é `global`. Isso permite um caminho sem escrita nossa em produção:
  - **Admin A:** a dona da conta clica em "Sair" uma vez e entra de novo. Isso encerra também a sessão sem uso desde maio.
  - **Admin B:** se a Ana controla essa conta, ela entra com ela e clica em "Sair", o que encerra as duas sessões antigas. Se não controla, o caminho é apagar as duas sessões pelo banco, com autorização específica, ou tratar da permissão, que é outra decisão.
- **Nada foi alterado em produção:** o teste foi local, e na produção só houve leituras.

### 10.4 Alinhamentos registrados

- **VF-07:** o cadastro de produtos é validado no ambiente local, sem publicar produtos fictícios.
  - [F] Hoje, o fluxo do painel (criar, editar e excluir produto, com imagem e categoria) não tem teste automatizado; só há os testes de RLS.
  - Na Fase 2 será preciso um roteiro local novo, como os de `tests/e2e`.
  - O envio de imagem para o Storage de produção fica sem teste até o primeiro cadastro real da Ana. As imagens existentes carregam (Fase 0).
- **OPS-0:** o Supabase continua no plano gratuito durante a validação.
- **OPS-11:** resolvido antes dos pagamentos reais de teste (D3). A Fase 1 espera o OPS-11.
- **SEC-16:** a visibilidade do repositório não muda sem autorização (§10.2).
- **Demais pendências:** mantidas (§8 e diagnóstico).

### 10.5 Verificações que ainda dependem da Ana

1. **Painel:** as conferências 1 a 3 da §9.3 (alerta do PIX, proteção, números; plano da Vercel e ping; WhatsApp).
2. **Contas administrativas:**
   - confirmar quem é a Admin A e quem é a Admin B, e se a B ainda deve ser admin. ✅ Decidido: a Ana confirmou a manutenção das duas contas de administração (2026-12-16);
   - reconhecer os aparelhos com sessões abertas (§10.3).
3. **Vercel:** a "Login Connection" da conta é o GitHub `acgeners` (para o SEC-16).
4. **Revisores:** ✅ respondido em 2026-12-14: o ChatGPT lê pelo conector autenticado do GitHub. Conferir o acesso depois da mudança de visibilidade.
5. **Aparelhos reais (D6)** e as decisões de conteúdo (COE-30).
6. **OPS-11:** plano atual e caminho (Vercel Pro ou alternativa). Ele agora antecede a Fase 1.
7. **Varredura de segredos** ([proposta](PROPOSTA-VARREDURA-SEGREDOS.md) §6):
   - aprovar a proposta;
   - confirmar que o Claude Code e o Antigravity trabalham na mesma pasta;
   - conferir no Billing do GitHub se há forma de pagamento.

---

## 11. Validação com dados fictícios (2026-12-15, blocos 1 a 4 de `PLANO-PORTFOLIO.md` §13)

**Como foi feita:**
- **Onde:** toda escrita no ambiente local (banco do Supabase local e app em `pnpm dev:local`), com dados fictícios. Na produção, só leituras.
- **Roteiros:** passadas guiadas no navegador, com o cliente no iPhone e o painel no computador, com capturas para o portfólio (`../capturas/validacao-2026-12-15`, fora do repositório, 24 imagens).
- **Sem repetição:** o que as suítes automatizadas já cobrem no mesmo código não foi refeito.
- **Limpeza:** no fim de cada bloco, sem resíduo no banco local (pedidos, contas e produtos de teste removidos; estoque e opções como antes).

**Pré-condição: HIG-20 publicado [F].**
- PR #59 mesclado (`d86fbc9`).
- `<html data-modo-demonstracao="1">` em `/`, `/login` e na 404.
- Conferências do procedimento §6: 6 de 6, sem erro de hidratação, com a linha de base igual antes e depois.

### 11.1 Critérios por cenário

| Cenário | Resultado | Evidência [F] |
|---|---|---|
| **VF-01** compra completa | **Atendido** (no local, com o pagamento registrado à mão no lugar do PIX real) | Um pedido, preço e entrada do servidor. PIX decodificado com o valor da entrada e o txid do código. Estoque baixado uma vez. A entrada parcial não confirma; o cliente vê "faltam R$ 1,00", sem o PIX da entrada inteira. O complemento confirma sem duplicar. Produção, pronto, enviado e entregue com a quitação: o livro soma o total, centavo por centavo. Conciliação do dia igual ao total. O acompanhamento mostra "entregue" |
| **VF-02** cancelamento com reembolso | **Atendido** | Cancelado em produção com decisão por material (o material voltou ao estoque). "A devolver" pelo integral. Reembolso pelo PIX original. Situação final "devolvido" |
| **VF-05** pedido vencido | **Atendido**, pela suíte `test:revisao` (11/11) no mesmo código | Não repetido |
| **VF-06** Correios | **Atendido.** O OPS-8 (rastreio) segue como decisão | Frete no total e na entrada (50% do total, com frete). Endereço completo no pedido e no painel. O ViaCEP foi respondido por uma rota simulada: nenhum CEP saiu da máquina |
| **VF-07** catálogo | **Atendido com ressalvas** (§11.2: COE-31, COE-32, HIG-21) | Cadastro (preço, prazo, cor e adicional), vitrine com preço e prazo, edição com imagem nova no Storage. Opção desativada some do catálogo público e volta. Estoque ajustado e devolvido exatamente. Produto com pedido: exclusão recusada, mas com o erro bruto do banco. Categoria com produto: a tela recusa. **COE-31 reproduzido.** Exclusão final sem sobras; as imagens ficam no Storage |
| **VF-09** conta do cliente | **Atendido**, com o UI-11 confirmado | Cadastro cria o cliente; "Minha conta" abre; o nome é editado; sair encerra a sessão. Nenhuma mensagem de confirmação na loja (o `<Toaster>` só existe no painel) |
| **VF-10** duas abas e conexão ruim | **Atendido**, pelas suítes `test:painel` (7/7) e `test:checkout` (20/20) | Não repetido |
| **VF-03** configuração da produção (leitura) | **Atendido** | 27 migrations, trava ligada e gatilho ativo. 43 execuções das rotinas agendadas, 0 falhas. Auth com `disable_signup`. Advisors: 22 de segurança (+1 intencional: `configuracao_loja` com RLS e sem políticas) e 36 de desempenho (sem mudança) |
| **Modo demonstração** | **Atendido** | No local: `test:demonstracao` 14/14 e `test:hidratacao` 13/13, no mesmo código. Na produção, na publicação do HIG-20: 6/6, sem gravar nada |
| VF-08 (aparelhos reais) e VF-11 (números do painel) | **Dependem da Ana** | §11.4 |

### 11.2 Problemas encontrados, por tipo

| ID | Tipo | O que é [F] | Prioridade |
|---|---|---|---|
| **HIG-19** | **Defeito de interface** e teste sensível ao tempo | Depois de "Registrar só o recebimento", o diálogo fecha e a página atualiza sem esperar (`router.refresh()`). Reaberto na hora, ele mostra "R$ 0,00 · falta R$ 7,25"; 1,5 s depois, "R$ 6,25 · falta R$ 1,00". O teste lia nesse intervalo, por isso a intermitência. O servidor confere tudo contra o livro, mas por cerca de 1 s quem opera vê um "falta" errado e pode registrar a mais | **P1.** Correção proposta: travar o botão enquanto a atualização não chega, e o teste esperar o valor novo |
| **COE-31** | **Defeito funcional (integridade)** | Reproduzido: uma aba aberta antes de o produto existir exclui a categoria, e o produto some junto, sem aviso (`ON DELETE CASCADE`) | **P1**, antes de qualquer lançamento. Correção proposta: `RESTRICT` no banco e conferência no servidor |
| **COE-32** (novo) | Defeito de mensagem | Excluir um produto com pedido é recusado (certo), mas a tela mostra o erro bruto do banco, em inglês ("update or delete on table products violates foreign key constraint…") | P1 (acabamento) |
| **COE-33** (novo) | Limitação do fluxo | Na matriz de status, "pronto" só vai para "enviado", inclusive na retirada: o pedido retirado precisa passar por "enviado" antes de "entregue", e a mensagem de "enviado" fala em envio | P2 (junto com o OPS-8) |
| **LAY-8** (novo) | Observação (SEO) | Página inexistente (ex.: produto excluído) mostra "Página não encontrada", com `noindex`, mas responde **HTTP 200**, também na produção. O carregamento progressivo (`loading.tsx`) envia o status antes do `notFound()` | P2 (o `noindex` evita a indexação) |
| **UI-11** | Limitação conhecida, confirmada | Sem mensagens de confirmação na loja ("Minha conta") | P1 (já registrada) |
| **HIG-21** (novo) | Limitação do ambiente local | As imagens do Storage local (`127.0.0.1`) não aparecem no `next/image`, porque o `next.config` só libera `*.supabase.co`: a imagem do VF-07 não dá para conferir na vitrine local (em produção, o domínio é liberado) | P2. Liberar o endereço local só em desenvolvimento |
| **HIG-22** (novo) | Problema de teste | Os roteiros que injetam a sacola no `localStorage` logo depois de abrir a página podem ser sobrescritos pelo próprio app, que grava o estado ao carregar. Apareceu na conferência da produção depois do layout dinâmico do HIG-20 e foi resolvido esperando a página assentar. Os testes `tests/e2e` usam o mesmo padrão e podem ficar intermitentes | P2 |
| Observação | Comportamento atual | Excluir um produto não apaga as imagens dele do Storage (ficam órfãs). **Resolvido na onda 3 (2026-12-20):** a fila `imagens_descartadas` e a limpeza segura (`src/server/catalogo/imagens.ts`, `docs/MELHORIAS-PAINEL.md` §8) | P2 |

### 11.3 Para as capturas do portfólio

- As 24 capturas cobrem a compra (celular), o PIX, o "faltam", o painel do pedido, a entrega quitada, o financeiro, a conciliação, o cancelamento com devolução, o catálogo, a entrega pelos Correios e a conta do cliente.
- [R] Para o README, refazer a partir de um **build de produção local**: sem o selo de desenvolvimento do Next e com o cabeçalho de origem configurado, para o painel não mostrar o aviso de origem ausente, que é próprio do ambiente local.

### 11.4 O que depende da Ana

1. **VF-08:** a vitrine e a montagem em aparelhos reais (Android e iPhone), em modo demonstração.
2. **VF-11:** os números do início, dos relatórios e do financeiro no painel de produção (hoje: 14 pedidos de teste cancelados e nada no livro).
3. **Painel em modo demonstração:** o aviso em Pedidos e o PIX oculto num pedido antigo.
4. **Decisões:** as correções do HIG-19, do COE-31 e do COE-32 (P1), e a ordem das demais. **Atualização (2026-12-15):** corrigidas no local; ver §11.5.

### 11.5 Correções pós-validação e classificação final (2026-12-15)

**Onde:** tudo no ambiente local, em dois PRs empilhados: o **#61** (catálogo) e o **#62** (painel e loja). **Publicados em 2026-12-15**, com autorização: migration do COE-31 às 22:55:45 UTC, antes do app; #61 em `ccc4466` e #62 em `e52ae0a`. Conferências na produção sem escrita: 8/8 (`DIAGNOSTICO-E-PLANO.md`, log). A limitação residual do HIG-19 está no HIG-24.

#### 11.5.1 Correções

| ID | O que mudou | Como foi verificado [F] | PR |
|---|---|---|---|
| **COE-31** | Migration `20261219000000`: `products.category_id` com `RESTRICT` no lugar da cascata. `deleteCategory` confere os produtos no servidor | Banco 9/9 (admin e service role recusados; categoria e produto ficam). Corridas incluir × excluir, nas duas ordens, 2/2: quem chega depois espera a trava e é recusado. `test:catalogo`: a aba desatualizada é recusada com mensagem clara | #61 |
| **COE-32** | As recusas do banco no catálogo viram mensagens claras; as restrições do banco ficam iguais | Unidade; `test:catalogo`: produto com pedido recusado com a mensagem nova, sem o texto técnico | #61 |
| **HIG-21** | O `next.config` libera só as imagens do Supabase configurado; o IP local, só quando o Supabase é local | Unidade (três configurações); imagem carregada na vitrine local. Em produção, o host do projeto, que é o das 14 imagens atuais | #61 |
| **HIG-19** | Servidor: toda operação financeira leva a versão do livro que a tela mostrou e é recusada se ela mudou, sem gravar. Tela: a página se atualiza numa transição só, com os botões travados até os dados novos chegarem. **Sem espera fixa** | Unidade (4). `test:fluxos`: o diálogo reaberto logo depois do registro mostra o valor novo; uma aba desatualizada é recusada com aviso, nada é gravado, e o mesmo envio, conferido, confirma. 10/10 em 9 rodadas seguidas (antes: falhava em 3 de 4) | painel e loja |
| **UI-11** | `<Toaster>` no layout da loja | `test:conta` 5/5: "Nome atualizado!", uma mensagem de erro, um só lugar de mensagens | painel e loja |
| **HIG-22** | Os testes gravam a sacola e as compras antes de o app carregar (`addInitScript`), em vez de esperar | `checkout`, `demonstracao`, `hidratacao`, `limites` e `fluxos` verdes; nenhuma espera fixa nova | painel e loja |
| **HIG-23** (novo) | O rascunho financeiro sonda o armazenamento uma vez por página, e o aviso reage só às chaves de rascunho. Antes, duas abas de pedido abertas se provocavam sem fim e travavam o navegador; **o problema está em produção desde a 39c-2** | 2 testes de unidade, que falham sem a correção. `test:fluxos` com duas abas: de 41 a 76 s, com travamentos, para cerca de 28 s | painel e loja |

**Limite conhecido do HIG-19 [F]:** a versão é conferida pelo app, antes da chamada ao banco. Entre a conferência e a gravação há uma janela de milissegundos, então ela não é atômica. Os limites que importam já são atômicos no banco, com trava: o disponível na origem, o que falta no destino, o reembolso até o recebido e a chave única. [R] Levar a versão para dentro das funções do banco só se um caso real mostrar necessidade: exigiria migration e autorização para produção.

#### 11.5.2 Classificação de todos os cenários

| Cenário | Situação | Evidência |
|---|---|---|
| VF-01 compra completa | **Atendido** (local) | §11.1 |
| VF-02 cancelamento com reembolso | **Atendido** (local) | §11.1 |
| VF-03 configuração da produção | **Atendido** (só leitura) | §11.1 |
| VF-04 requisitos de lançamento | **Suspenso** | Sem operação comercial (`PLANO-PORTFOLIO.md` §7). OPS-11, OPS-12 e OPS-13 só voltam se houver venda |
| VF-05 pedido vencido | **Atendido** | `test:revisao` 11/11, também no ramo das correções |
| VF-06 Correios | **Atendido** | §11.1 |
| VF-07 catálogo | **Atendido**, com as ressalvas corrigidas (#61) | `test:catalogo` 11/11. Na produção, a migration do COE-31 está aplicada desde 2026-12-15, 22:55:45 UTC: o banco recusa a exclusão de categoria com produto |
| VF-08 aparelhos reais | **Depende da Ana** | §11.4 |
| VF-09 conta do cliente | **Atendido**, com o UI-11 corrigido no local | `test:conta` 5/5 |
| VF-10 duas abas e conexão ruim | **Atendido** | `test:painel` 7/7 e `test:checkout` 20/20; no financeiro, a aba desatualizada do HIG-19 (`test:fluxos`) |
| VF-11 números do painel | **Depende da Ana** | §11.4 |
| VF-12 recuperação | **Atendido** | Na publicação do modo demonstração (2026-12-15): backup completo da produção e restauração local 18/18. OPS-0 decidido: plano gratuito enquanto for portfólio (`PLANO-PORTFOLIO.md` §1) |
| VF-13 aplicação de valor | **Atendido no local** | `test:fluxos` "aplicação" (consentimento, titulares diferentes, os dois lados gravados, destino coberto sem recebimento novo) e corridas de `fluxos.mjs`. Em produção, só no primeiro caso real, que não acontece enquanto for portfólio |
| VF-14 entrega com saldo | **Atendido no local** | `test:fluxos` "confirmar entrega": sem justificativa não passa; com ela, saldo pendente, declaração registrada e visível. Em produção, como no VF-13 |
| VF-15 limites contra abuso | **Atendido no local** | `test:limites` 11/11 e 3/3 sem o segredo; corridas dos limites 8/8; compatibilidade da 39b 6/6. Em produção, a rotina de limpeza (VF-03: 43 execuções, 0 falhas); os contadores não foram lidos à parte |
| VF-16 desempenho, acessibilidade e SEO | ✅ **Executado em 2027-01-02**, como avaliação final da etapa 5 ([`PROPOSTA-ACABAMENTO-UX.md`](PROPOSTA-ACABAMENTO-UX.md) §10): o axe, o teclado, 320 px e os tempos na produção; os estados com interação e o painel no local. Cinco defeitos corrigidos com testes; o LCP no celular com limitação forte fica registrado (EF-1). O SEO entrou na entrega 3 (LAY-7 e o sitemap); o LAY-8 segue sem prioridade |
| Modo demonstração | **Atendido** | `test:demonstracao` 14/14 e 3/3 (trava do banco); `test:hidratacao` 13/13 |

#### 11.5.3 Próxima etapa

Revisão sistemática dos requisitos originais e vigentes contra o que está implementado: preparada em [`PLANO-REVISAO-REQUISITOS.md`](PLANO-REVISAO-REQUISITOS.md) e **executada em 2026-12-15**, com o resultado em [`REVISAO-REQUISITOS.md`](REVISAO-REQUISITOS.md).
