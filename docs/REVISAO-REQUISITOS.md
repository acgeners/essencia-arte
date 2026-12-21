# Revisão sistemática dos requisitos (2026-12-15)

> **Situação:** executada em 2026-12-15, conforme [`PLANO-REVISAO-REQUISITOS.md`](PLANO-REVISAO-REQUISITOS.md). Só documentação: nenhum requisito novo implementado e nenhuma correção feita. As decisões necessárias estão na §6.
>
> **Depois da revisão:** as tabelas abaixo mostram a situação de 2026-12-15. O andamento de cada correção está na [proposta consolidada](PROPOSTA-CORRECOES-REQUISITOS.md). O RV-42 (anonimização, D1) foi executado e concluído em 2026-12-16 ([procedimento](PROCEDIMENTO-ANONIMIZACAO.md)).
>
> Marcação: **[F]** fato verificado (código, teste ou consulta) · **[I]** inferência · **[R]** recomendação.
>
> **Atualização (2026-12-15, depois desta revisão; só no local, não publicado):** PR #65 corrigiu COE-36 e COE-37. PR #66 corrigiu SEC-19, COE-34, COE-35, COE-39 e a fase 1 do COE-38; implementou o acompanhamento fictício da demonstração (RV-41); e cobriu com testes a montagem, os endereços, a senha, a busca, os favoritos, a previsão de entrega e as mensagens (HIG-25). Com isso, a cobertura do RV-28, do RV-30 e de parte dos originais (RO-01 a RO-07, RO-29 e RO-30) deixa de ser "nenhuma" ou "parcial" só na tela. As tabelas abaixo ficam como o retrato da revisão; o estado atual de cada achado está no `DIAGNOSTICO-E-PLANO.md`. O levantamento do RO-16 e do RO-28 está em [`LEVANTAMENTO-PERSONALIZACAO.md`](LEVANTAMENTO-PERSONALIZACAO.md).

## 1. Como foi feita

- **Fontes originais:** os três textos de abril de 2026 (especificação, checklist e modelo de banco), na pasta acima do repositório. Eles são a referência inicial; a §7 registra o que pode faltar neles.
- **Fontes vigentes:** `DIAGNOSTICO-E-PLANO.md`, as propostas dos itens 38 a 39c-2, `PLANO-PORTFOLIO.md`, `PROCEDIMENTO-MODO-DEMONSTRACAO.md`, `PLANO-VALIDACAO-FUNCIONAL.md` e o README.
- **Evidência:** código lido com arquivo e linha; testes existentes (unidade, banco, corridas, compatibilidade e navegador), com os resultados de 2026-12-15; cenários VF; produção só por leitura.
- **Ajuste do método [R]:** a classificação do plano misturava perguntas diferentes. Atendendo aos revisores (não presumir abandono; distinguir suspensão comercial de ausência de implementação; distinguir o que está implementado do que está integralmente testado), cada requisito recebe **três eixos**:

| Eixo | Valores |
|---|---|
| **Implementação** (o que o código faz) | **Implementado** · **Parcial** (falta parte do comportamento) · **Divergente** (faz outra coisa) · **Não implementado** |
| **Cobertura de teste** (o que os testes conferem) | **Integral**: o comportamento descrito é conferido por teste em todas as camadas onde existe (tela, servidor e banco) · **Parcial**: só parte, por exemplo a regra do servidor sem a tela, ou só alguns casos · **Nenhuma** · "—" quando não se aplica |
| **Vigência** (o que foi decidido) | **Vigente** · **Suspenso no portfólio** (existe, mas a demonstração o desliga; volta numa operação comercial) · **Adiado por ser comercial** (decisão registrada de adiar, sem abandonar) · **Decisão pendente** (nada decidido: **não** é abandono) · **Substituído** (outro requisito ocupa o lugar, com decisão registrada) · **Objetivo** (meta, não requisito testável) |

Um requisito "não implementado" sem decisão registrada fica com a vigência **decisão pendente**, nunca "abandonado". Os cenários VF feitos à mão contam como evidência de funcionamento, mas não como cobertura de teste: não se repetem sozinhos.

**Correção depois da revisão dos revisores (2026-12-15):** a primeira versão desta revisão usava um eixo só ("verificado") e classificou mal o RV-28: os endereços têm telas e ações completas, mas **nenhum teste**, nem das políticas do banco. A versão atual separa implementação de cobertura e corrige o RV-28.

## 2. Resumo

| Implementação | Originais (33) | Vigentes (45) |
|---|---|---|
| Implementado | 26 | 35 |
| Parcial | 4 | 5 |
| Divergente | 1 (o modelo de banco, substituído pelo esquema atual) | 0 |
| Não implementado | 1 (embalagem) | 5 |
| Objetivo, não testável | 1 | 0 |

| Cobertura de teste (dos implementados e parciais) | Originais (30) | Vigentes (40) |
|---|---|---|
| Integral | 9 | 29 |
| Parcial | 17 | 5 |
| Nenhuma | 3 | 3 |
| Não se aplica (testes, conteúdo, documentação) | 1 | 3 |

| Vigência | Originais | Vigentes |
|---|---|---|
| Vigente | 25 | 42 |
| Suspenso no portfólio | 2 (pagamento por PIX; WhatsApp) | 2 (PIX pagável; cadastro de clientes) |
| Adiado por ser comercial | 1 (embalagem, OPS-9) | 0 |
| Decisão pendente | 3 (transferência; adicionais condicionais; campos por produto) | 1 (acompanhamento na demonstração) |
| Substituído | 1 (modelo de banco) | 0 |
| Objetivo | 1 | 0 |

**Conclusões [F]:**
1. **O núcleo da especificação original está implementado,** mas só 9 dos 30 requisitos originais implementados têm **cobertura integral**. A maior parte (17) tem as regras do servidor e do banco testadas, sem teste da tela: montagem, personalização, opções, entrega. É o que o HIG-25 trata. Os requisitos vigentes, que nasceram com testes (itens 37 a 39c-2), estão quase todos cobertos (29 de 40).
2. **A implementação vai além do original em integridade:** pedido criado só pelo servidor, compra idempotente, livro só de acréscimos, limites contra abuso e devolução de material.
3. **Nenhum requisito original foi abandonado sem registro.** A embalagem está adiada por decisão (OPS-9). Três requisitos têm decisão pendente (§6): transferência, adicionais condicionais e campos por produto. Os dois últimos estão detalhados, com exemplos, na proposta consolidada.
4. **Oito achados novos (§5).** COE-36 e COE-37 são problemas de **integridade** e devem ser resolvidos **antes da conclusão do portfólio**. SEC-19 mostra que a restrição da demonstração não cobre as contas já existentes.
5. **Lacunas do portfólio:** a troca dos dados atuais por dados fictícios, o acompanhamento na demonstração e o README (depois das correções e do acabamento visual).

## 3. Requisitos originais (RO)

| ID | Requisito original | Implementação | Cobertura de teste | Vigência | O que existe e evidência [F] | Teste |
|---|---|---|---|---|---|---|
| RO-01 | Montagem passo a passo | Implementado | Nenhuma | Vigente | Quatro passos: "Produto" (escolhe a categoria), "Modelo" (o produto), "Personalização" e "Resumo". A entrega fica na sacola (COE-13). `wizard-shell.tsx:22-44` | Nenhum teste percorre a montagem: os roteiros gravam a sacola pronta (HIG-25) |
| RO-02 | Preço em tempo real | Implementado | Parcial | Vigente | `calculatePrice` recalcula a cada mudança, e o painel lateral mostra as linhas. `calculate.ts:13-55`, `order-summary-panel.tsx` | `precos.test.ts` (o cálculo); a atualização na tela não tem teste |
| RO-03 | Experiência guiada, automação dos pedidos, redução de erros | — | — | Objetivo | Realizados pelos requisitos que os concretizam: montagem (RO-01), pedido e estoque automáticos no banco (RV-01 a RV-06), validações do servidor e do banco | — |
| RO-04 | Escolha de produto | Implementado | Parcial | Vigente | O passo "Produto" escolhe a **categoria**; o nome do passo não corresponde ao que ele faz. `step-product.tsx:24-46` | Sem teste de tela; o servidor recusa produto inexistente (`checkout.test.ts`) |
| RO-05 | Escolha de modelo | Implementado | Parcial | Vigente | "Modelo" é o produto dentro da categoria; não existe a entidade "modelo". `step-model.tsx` | Como no RO-04 |
| RO-06 | Personalização | Implementado | Parcial | Vigente | Cor principal (obrigatória), 2ª cor opcional, "Glitter & Efeitos" com a cor do tassel, nome e adicionais. Tela: `step-customization.tsx:41-221`; servidor: `servidor.ts:121-151` | `checkout.test.ts` (cor e adicional de outro produto, COE-24, COE-25); sem teste de tela |
| RO-07 | Adicionais | Implementado | Parcial | Vigente | Lista com preço, filtrada por produto | `precos.test.ts`, `checkout.test.ts` |
| RO-08 | Embalagem: "para mim" ou "presente", com embalagem especial | **Não implementado** | — | **Adiado por ser comercial** (OPS-9; `PLANO-PORTFOLIO.md` §6) | Retirada do fluxo em 2026-06-24 (COE-3: o passo era inalcançável e a taxa era cobrada). Ficaram restos sem efeito: o estado `packaging` da montagem, as embalagens carregadas no catálogo, `packaging_id: null` gravado pelo servidor (`confirmacao/actions.ts:408`) e o painel, que ainda cadastra e vincula embalagens (COE-34) | — |
| RO-09 | Entrega: retirada ou envio, com frete e prazo | Implementado | Parcial | Vigente | Retirada, Correios e Transportadora ("a combinar"). PAC e SEDEX por **tabela própria** (UF e distância do CEP); o ViaCEP só completa o endereço. `freight.ts:8-63`, `delivery-form.tsx` | `frete-entrega.test.ts`; VF-06. O prazo (`estimateDelivery`) não tem teste |
| RO-10 | Resumo antes de pagar | Implementado | Parcial | Vigente | Passo "Resumo" e sacola com frete, total e entrada | `test:checkout` (a sacola mostra o total do servidor) |
| RO-11 | Pagamento | Implementado | Integral | **Suspenso no portfólio** (nenhum PIX pagável); vigente na operação comercial | PIX estático com o valor da entrada e o código do pedido; o banco confere a coerência do PIX gravado. `pix.ts:232-250` | `pix.test.ts`, `checkout.sql`, `test:checkout` |
| RO-12 | Acompanhamento | Implementado | Integral | Vigente | Pelo código, sem login: status, prazo de pagamento e entrada parcial. Não mostra valores nem previsão de entrega. Função `track_order` | `acompanhar.test.ts`, `rls.sql`, `test:revisao`, `test:fluxos` |
| RO-13 | Nome com limite | Implementado | Parcial | Vigente | 15 caracteres, iguais para todos os produtos, conferidos na tela e no servidor. O banco não limita, mas só o servidor chama a função | `checkout.test.ts` ("nome acima do limite") |
| RO-14 | Cores | Implementado | Parcial | Vigente | Principal obrigatória, 2ª opcional. "2 cores" ligado sem escolher a 2ª é aceito e vira uma cor só (COE-39) | `checkout.test.ts` (COE-24, cor de outro produto) |
| RO-15 | Glitter e efeitos: intangíveis, ativados à mão no painel | Implementado | Parcial | Vigente | O glitter é intangível e se ativa no painel. **Não existe o tipo "efeito"**: a seção se chama "Glitter & Efeitos", e efeitos cabem como opções dela [I] | `test:catalogo` (opção desativada some; testado com um adicional, pelo mesmo caminho) |
| RO-16 | Adicionais condicionais | **Parcial** | Nenhuma | **Decisão pendente** | As condições estão fixas no código: cor do tassel só com glitter; 2ª cor só com "2 cores"; seção sem opções some. Nenhuma regra se configura pelo painel. `step-customization.tsx:70-125` | Sem teste |
| RO-17 | Itens tangíveis com estoque | Implementado | Integral | Vigente | `inventory` e `is_tangible`; o banco baixa o estoque e recusa o que falta (EA002). "Metal" não está no catálogo (é conteúdo, não código) | `checkout.sql`; corridas "pela última unidade"; `test:catalogo` |
| RO-18 | Estoque zerado desativa o item | **Parcial** | Parcial | Vigente | Nada muda `is_active` sozinho. O adicional sem estoque aparece desabilitado ("Sem estoque"), e o banco recusa qualquer item físico sem estoque. Divergências: o item físico **sem linha de estoque** aparece disponível e é recusado no checkout; cor, glitter e tassel físicos nunca aparecem esgotados (COE-35) | `checkout.sql`, `test:checkout` ("esgotado"); o selo "Sem estoque" não tem teste |
| RO-19 | Cada produto define as opções e os adicionais | Implementado | Parcial | Vigente | `product_options`: opção sem vínculo vale para todos. Vale para cores, glitter, tassel e adicionais, na tela e no servidor. Os vínculos de envio e embalagem são gravados, mas não têm efeito | `checkout.test.ts`; `test:catalogo`; `catalogo.sql` |
| RO-20 | Preço = base + adicionais + embalagem + frete | Implementado (sem a parcela da embalagem, adiada) | Integral | Vigente (a embalagem segue o RO-08) | Peça = base + R$ 2 do nome + adicionais; cores e glitter sem custo. Compra = peças + frete. O servidor recalcula e recusa valor diferente do exibido. `calculate.ts`, `confirmacao/actions.ts:309-339` | `precos.test.ts`, `checkout.test.ts` |
| RO-21 | Entrada parcial | Implementado | Integral | Vigente | 50% do total, arredondados para cima em centavos; o restante na entrega. A regra está no app; o banco confere o PIX contra a entrada | `precos.test.ts` (COE-17), `test:pagamentos`, `financeiro.sql` |
| RO-22 | Pagamento por PIX ou transferência | **Parcial** | Parcial | **Decisão pendente** (a confirmar) | O cliente vê só o PIX e o envio do comprovante pelo WhatsApp; nenhuma opção de transferência. No painel, "Transferência (TED/DOC)" é meio de recebimento registrável. A decisão de 2026-06-24, "somente PIX estático" (`DIAGNOSTICO-E-PLANO.md` §1), foi tomada ao descartar o Asaas e não menciona a transferência | `fluxos.sql` (recebimento por transferência) |
| RO-23 | Confirmação do pagamento | Implementado | Integral | Vigente | Manual no painel, só com a entrada coberta pelo livro | `pagamentos-actions.test.ts`, `fluxos.sql`, corridas, `test:painel`, `test:fluxos` |
| RO-24 | Painel: listar pedidos e alterar status | Implementado | Integral | Vigente | Lista com busca e filtros; matriz de status no banco | `status-pedido.test.ts`, `pedidos.sql`, `test:painel` |
| RO-25 | Painel: produtos com preço base | Implementado | Parcial | Vigente | Cadastro com preço, prazo, categoria, opções e imagens. **Preço zero ou negativo é aceito** (COE-36) | `test:catalogo`, `catalogo.sql` |
| RO-26 | Painel: ativar e desativar opções | Implementado | Integral | Vigente | `toggleOptionActive`; o catálogo público mostra só as ativas | `test:catalogo` |
| RO-27 | Painel: controlar o estoque | Implementado | Parcial | Vigente | Ajuste, reserva na criação, devolução no cancelamento e lista de reservas não pagas. O ajuste grava o valor absoluto: uma reserva feita entre abrir a tela e salvar é sobrescrita [I] (COE-37) | `pedidos.sql`, `devolucao.sql`, corridas, `test:catalogo`, `test:devolucao` |
| RO-28 | Campos dinâmicos de personalização | **Parcial** | Nenhuma | **Decisão pendente** | Só os vínculos de opções mudam a tela. Nome, limite e 2 cores valem para todos os produtos; além do prazo de produção, nada se configura por produto | Sem teste |
| RO-29 | Prazo de entrega | Implementado | Parcial | Vigente | Produção do produto mais os dias do envio, mostrado na vitrine, na montagem e na sacola. **Não é gravado no pedido** nem aparece no acompanhamento. A mensagem "em produção" promete "3–5 dias úteis" fixos (COE-38) | `estimateDelivery` sem teste; `test:catalogo` confere o prazo na vitrine |
| RO-30 | Integração com o WhatsApp | Implementado | Parcial | **Suspenso no portfólio** (os links levam a `/demonstracao`) | Mensagens prontas por link. No painel: status, lembrete e cancelamento; para o cliente: botões e envio do comprovante. Nada é enviado sozinho. A mensagem de envio promete um código de rastreio sem campo para ele (OPS-8, adiado) | `demonstracao.test.ts`, `livro.test.ts`, `test:checkout` |
| RO-31 | Testes gerais | Implementado | — | Vigente | Unidade, banco, corridas, compatibilidade, backup e 11 roteiros de navegador. Sem teste: montagem, previsão de entrega, busca e favoritos (HIG-25) | `package.json` |
| RO-32 | Modelo de banco (5 tabelas) | **Divergente** | — | **Substituído** pelo esquema das migrations [I] | Há correspondência para produtos, opções, estoque e pedidos. Mas `order_items` tem uma coluna por tipo de opção e `order_item_extras`, em vez de `opcao_id`. Tabelas novas: categorias, vínculos, clientes, endereços, transições, livro, limites e configuração | `test:db` cobre o esquema atual |
| RO-33 | Regras: tangíveis usam estoque; intangíveis, ativação manual; opções por produto | Implementado | Integral | Vigente | Como descrito, com a ressalva do RO-18 | `checkout.sql`, `checkout.test.ts` |

## 4. Requisitos vigentes (RV)

Extraídos das decisões registradas, por área (`PLANO-REVISAO-REQUISITOS.md` §5). Cada linha é um comportamento verificável. "Teste" cita a suíte e, quando ajuda, a verificação; os números são os da execução de 2026-12-15 (`DIAGNOSTICO-E-PLANO.md`, log).

### 4.1 Pedido e checkout

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-01 | O pedido só é criado pelo servidor; o visitante não grava em tabelas de pedido | SEC-4, SEC-9; item 38 | Implementado | Integral | Vigente | `create_order_from_cart` só para a service role. `test:db` (`rls.sql`, `checkout.sql`); `test:compat` (caminho anterior fechado) |
| RV-02 | Preço, entrada e frete recalculados no servidor; se mudaram, a tela pede para confirmar os valores novos | Item 38; EF-4 | Implementado | Integral | Vigente | `src/lib/checkout/valores.ts`, `servidor.ts`. `test:checkout` ("valores alterados"); unidade (`checkout.test.ts`) |
| RV-03 | Uma compra vira no máximo um pedido, mesmo com clique duplo, recarga, resposta perdida ou duas abas | COE-19; item 38 | Implementado | Integral | Vigente | Linhas da sacola como identidade. `test:checkout` 20/20; corridas de `checkout.mjs` 6/6; `test:db` |
| RV-04 | A tela de pagamento volta depois de fechar ou recarregar | COE-19; item 38 | Implementado | Integral | Vigente | `test:checkout` ("fechar e recarregar") |
| RV-05 | Estoque reservado na criação e devolvido no cancelamento, uma vez só, também em corridas | COE-20, COE-26; item 37 | Implementado | Integral | Vigente | Corridas de `pedidos.mjs` e `checkout.mjs`; `test:db` |
| RV-06 | Sem estoque, a compra é recusada sem gravar nada | Item 38 | Implementado | Integral | Vigente | `test:checkout` ("esgotado"); `test:db` ("sem estoque no 2º item: nada é gravado") |
| RV-07 | Navegador sem armazenamento não quebra a loja e a compra continua | Item 38 (revisão 2.4) | Implementado | Integral | Vigente | `test:checkout` ("sem armazenamento") |

### 4.2 Pagamento (PIX) e status

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-08 | Pagamento da entrada por PIX estático, com o valor exato e o código do pedido (txid), CRC conferido | §2 do DIAGNOSTICO; PIX-1 a PIX-5; COE-21 | Implementado | Integral | **Suspenso no portfólio** (nenhum PIX pagável); vigente na operação comercial | `src/lib/pix.ts`. Unidade (`pix.test.ts`); `test:checkout`; VF-01. Na produção, `test:demonstracao` confere que nenhum PIX aparece |
| RV-09 | Configuração do PIX validada antes de criar o pedido; inválida, recusa a compra e alerta no painel | COE-22; item 38 | Implementado | Integral | Vigente | `test:checkout --pix-invalido` 3/3 |
| RV-10 | Confirmação do pagamento feita à mão pela administração, sem conciliação automática | §2 do DIAGNOSTICO (PIX estático) | Implementado | Integral | Vigente | `test:painel`, `test:fluxos` |
| RV-11 | Status pela matriz do banco; ação feita com tela desatualizada não muda nada e explica o status atual | Item 37 | Implementado | Integral | Vigente | `test:painel` 7/7; `test:db` |
| RV-12 | Pedido aguardando pagamento: "a revisar" depois de 48 h e "pode cancelar" depois de 72 h, **sem cancelamento automático**; prazo informado ao cliente | Item 39a (`PROPOSTA-ITEM-39.md` §6) | Implementado | Integral | Vigente | `test:revisao` 11/11; VF-05 |
| RV-13 | Limites contra abuso por telefone e por conexão (origem pseudonimizada por HMAC), com limpeza agendada | Item 39b | Implementado | Integral | Vigente | `test:limites` 11/11 e 3/3; corridas dos limites 8/8; compatibilidade 6/6; rotina em produção (VF-03) |

### 4.3 Cancelamento e livro financeiro

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-14 | Antes da produção, cancelar devolve tudo ao estoque; em produção ou pronto, a administração decide quanto de cada material volta; enviado e entregue não cancelam | Item 39c-1; OPS-10 | Implementado | Integral | Vigente | `test:devolucao` 8/8; corridas 6/6; compatibilidade 12/12; VF-02 |
| RV-15 | Sem retenção nem desconto no reembolso até a orientação jurídica: devolve-se o integral | OPS-13 | Implementado | Parcial | Vigente (regra provisória) | VF-02 ("a devolver" pelo integral). A regra definitiva depende do OPS-13, adiado no portfólio |
| RV-16 | Livro financeiro só de acréscimos: anulação é lançamento novo; cada envio tem chave única e não duplica | Item 39c-2a | Implementado | Integral | Vigente | `test:db`; corridas do livro 5/5; compatibilidade 9/9; `test:pagamentos` 8/8 |
| RV-17 | Entrada parcial registrada; o cliente e o lembrete mostram só o que falta | Item 39c-2a | Implementado | Integral | Vigente | `test:pagamentos`; `test:fluxos`; VF-01 |
| RV-18 | Confirmar o pagamento só com a entrada coberta pelo livro | Item 39c-2b | Implementado | Integral | Vigente | `test:fluxos`; `test:db` |
| RV-19 | Confirmar a entrega com quitação, ou com saldo declarado e justificado (exceção, não venda a prazo) | Item 39c-2b | Implementado | Integral | Vigente | `test:fluxos`; VF-14 |
| RV-20 | Aplicação de valor entre pedidos, com consentimento registrado e conferência de titulares | Item 39c-2b | Implementado | Integral | Vigente | `test:fluxos`; corridas dos fluxos 7/7; VF-13 |
| RV-21 | Reembolso pelo PIX original, até o recebido | Item 39c-2a | Implementado | Integral | Vigente | `test:pagamentos`; corridas; VF-02 |
| RV-22 | Conciliação por data no banco e lista de pendências financeiras | Item 39c-2a | Implementado | Integral | Vigente | `test:pagamentos` ("pendências e conciliação"); VF-01. Os números do painel publicado: VF-11 (Ana) |
| RV-23 | Nenhuma operação financeira com base numa tela desatualizada | HIG-19 | **Parcial** | Parcial | Vigente | `test:fluxos` (aba desatualizada recusada). Limite: a conferência não é atômica e os totais e a versão vêm de leituras separadas (HIG-24) |
| RV-24 | Rascunho do lançamento guarda a chave do envio, e o reenvio não duplica | Item 39c-2a | Implementado | Integral | Vigente | Unidade (`livro.test.ts`, inclusive duas abas: HIG-23); `test:pagamentos` |

### 4.4 Catálogo e cliente

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-25 | Um produto pertence a uma categoria só | COE-6 (decisão de 2026-12-09) | Implementado | Nenhuma | Vigente | `products.category_id`; nenhum teste dedicado à regra |
| RV-26 | Categoria com produto não se exclui; produto com pedido não se exclui; mensagens claras | COE-31, COE-32 | Implementado | Integral | Vigente | `test:db` (`catalogo.sql` 9/9); corridas 2/2; `test:catalogo` 11/11 |
| RV-27 | Acompanhamento pelo código longo do pedido, sem expor dados pessoais | SEC-2, SEC-3, SEC-8; UI-2 | Implementado | Integral | Vigente | `track_order`. `test:db` (`rls.sql`); unidade (`acompanhar.test.ts`); `test:revisao` (acompanhamento) |
| RV-28 | Conta do cliente: cadastro, entrada, perfil, senha, endereços e sair, com mensagens | UI-11; Fase S | Implementado | Parcial | **Suspenso no portfólio** (o cadastro: `disable_signup`); vigente na operação comercial | Telas e ações em `minha-conta-content.tsx` e `minha-conta/actions.ts`: cadastro, entrada, perfil, senha, endereços (criar, editar, remover e marcar o padrão) e sair. Testes: `test:conta` 5/5 (cadastro, nome, erro de senha e sair); `test:demonstracao` (cadastro recusado). **Endereços sem nenhum teste:** nem de tela, nem de ação, nem das políticas de `customer_addresses`. Na demonstração, contas existentes ainda gravam perfil, senha e endereços (SEC-19) |
| RV-29 | "Minha conta" lista os pedidos do próprio cliente, com o PIX dos que aguardam pagamento | Item 40; proposta do item 38 §9.7 | **Não implementado** | — | Vigente (item 40, não feito) | O banco já permite a leitura (`rls.sql`). Sem tela |
| RV-30 | Busca de produtos pelo nome e favoritos no aparelho | UI-1 | Implementado | Nenhuma | Vigente | `searchProducts`; `favoritos/`. Nenhum teste automatizado encontrado |
| RV-31 | A vitrine só promete o que existe | COE-16 (corrigido); COE-30 | **Parcial** | — | Vigente | COE-16 corrigido. COE-30 aberto: "Dia das Mães", "Promoção", "Mais vendido", kits e porta-alianças |

### 4.5 Segurança e operação

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-32 | Acesso por RLS: o que visitante, cliente e administração leem e alteram | Fase S | Implementado | Parcial | Vigente | `test:db` (`rls.sql`). As políticas de `customer_addresses` não têm teste |
| RV-33 | Administração marcada no banco (`app_metadata.role`), não por variável | SEC-1; README "Administradores" | Implementado | Integral | Vigente | `test:db` |
| RV-34 | Sessões de administração antigas sob controle | SEC-18 | **Não implementado** | — | Vigente (depende da Ana) | Limite de sessão só no plano Pro. Contas: a Ana confirmou a manutenção das duas contas de administração (2026-12-16); falta o gerenciamento das sessões |
| RV-35 | Nenhum segredo no repositório (hook e verificação em todo push) | SEC-16 | Implementado | Integral | Vigente | `pnpm segredos:verificar`; verificação `segredos` |
| RV-36 | Backup completo e restauração conferida antes de mudanças no banco de produção | OPS-0; SEC-13; SEC-14 | Implementado | Integral | Vigente | 2026-12-15: restauração da estrutura 18/18 (VF-12) |
| RV-37 | Ping diário para o plano gratuito não pausar | OPS-0; OPS-7 | Implementado | Nenhuma | Vigente (essencial no portfólio) | `/api/keep-alive`, `vercel.json`. A execução agendada só a Ana confere (OPS-7) |

### 4.6 Portfólio e demonstração

| ID | Requisito vigente | Origem | Implementação | Cobertura de teste | Vigência | Evidência e teste |
|---|---|---|---|---|---|---|
| RV-38 | Demonstração completa sem nada sair do site: compra simulada, nenhum PIX, nenhum WhatsApp, cadastro desligado, coleta mínima | `PLANO-PORTFOLIO.md` §3, §10 e §12 | **Parcial** | Parcial | Vigente | `test:demonstracao` 14/14; `test:hidratacao` 13/13; produção 8/8 (2026-12-15). **Lacuna (SEC-19):** contas existentes (1 de cliente e 2 de administração) ainda entram e gravam perfil, senha e endereços; a trava do banco cobre só pedidos. Nenhum visitante cria conta (`disable_signup`) |
| RV-39 | Trava no banco: com a demonstração ligada, pedido nenhum é gravado (EA008) | §12; HIG-20 | Implementado | Integral | Vigente | `test:db` (21 verificações); `test:demonstracao --trava-banco` 3/3; ligada em produção |
| RV-40 | Fluxos comerciais preservados e reativáveis | §10 (complementos dos revisores) | Implementado | Integral | Vigente | Todas as suítes comerciais rodam com o app comum (2026-12-15) |
| RV-41 | "Acompanhar pedido" mostra códigos fictícios para o visitante testar | §3 (proposta) | **Não implementado** | — | **Decisão pendente**: conflita com "nenhum dado fictício gravado em produção" (§3, "Dados") | Nenhum código de demonstração em `pedido/acompanhar` [F] |
| RV-42 | Dados pessoais atuais (3 contas, 3 clientes, 14 pedidos de teste) trocados por dados fictícios | §3 e §10 (decidido) | **Não implementado** | — | Vigente, com autorização própria | `PROCEDIMENTO-MODO-DEMONSTRACAO.md`: os dados continuam |
| RV-43 | README para recrutadores, com capturas, arquitetura, decisões e testes; resumo em inglês | §8; §10 | **Não implementado** | — | Vigente (P1) | Capturas prontas fora do repositório (24) |
| RV-44 | Painel apresentado por capturas e vídeo, sem acesso público | §4; §10 | **Parcial** | — | Vigente | `../capturas/validacao-2026-12-15` |
| RV-45 | Qualidade visível: lint limpo, acessibilidade e SEO | HIG-8; LAY-4, LAY-5, LAY-7, LAY-8 | **Parcial** | — | Vigente (P1) | Lint com 7 erros; LAY-7 e LAY-8 abertos; VF-16 não executado |

## 5. Lacunas, divergências e parciais

### 5.1 Achados novos (registrados no `DIAGNOSTICO-E-PLANO.md`)

| ID | Achado [F] | Requisito | Prioridade |
|---|---|---|---|
| **COE-34** | Restos da embalagem sem efeito. O estado da montagem, as embalagens carregadas no catálogo e o servidor gravam sempre `packaging_id: null`. Mesmo assim, o painel deixa cadastrar e vincular embalagens a produtos, o que sugere um efeito que não existe | RO-08 | P2 |
| **COE-35** | A montagem não reflete o que o banco recusa. Um item físico **sem linha de estoque** aparece disponível e a compra é recusada (EA002). Cor, glitter e tassel físicos nunca aparecem como esgotados; só os adicionais aparecem | RO-18 | P2 |
| **COE-36** | O preço base do produto aceita zero ou negativo: a ação só recusa o que não é número, e o banco não tem `CHECK` | RO-25 | **P1: integridade, antes da conclusão do portfólio** (decisão dos revisores) |
| **COE-37** | O ajuste de estoque grava o valor absoluto, sem comparar com o que a tela mostrava. Uma reserva feita entre abrir a tela e salvar é sobrescrita: o estoque fica maior que o real [I sobre a frequência; o mecanismo é F]. É da mesma família do HIG-19 | RO-27 | **P1: integridade, antes da conclusão do portfólio** (decisão dos revisores) |
| **COE-38** | Prazo de entrega: a mensagem "em produção" promete "3–5 dias úteis" fixos, sem olhar o prazo do produto. A previsão mostrada antes da compra não é gravada no pedido nem aparece no acompanhamento | RO-29 | P2; a mensagem é condição para uma reativação comercial (promessa ao cliente) |
| **COE-39** | A montagem aceita escolhas incompletas: "2 cores" ligado sem a 2ª cor e glitter ligado sem glitter. O pedido sai com uma cor ou sem glitter, sem aviso | RO-14, RO-16 | P2 |
| **SEC-19** | A restrição da demonstração não cobre contas já existentes. Só o cadastro é recusado; quem tem conta entra e grava perfil, senha e endereços, e a trava do banco cobre só pedidos. Na produção [F]: 3 contas (2 de administração e 1 de cliente, que nunca entrou), nenhum endereço, cadastro desligado no Auth. Nenhum visitante consegue conta, então o risco é baixo, mas a regra "nada sai do site" não vale para essas contas | RV-28, RV-38 | P1 no portfólio, junto com a anonimização |
| **HIG-25** | Funcionalidades sem cobertura relevante: a montagem pelos passos (nenhum roteiro clica nela) com as regras da tela; a previsão de entrega (`estimateDelivery`); a busca; os favoritos; os endereços do cliente (tela, ações e políticas do banco); a troca de senha bem-sucedida; o texto das mensagens de status do WhatsApp. A montagem é a parte da demonstração que um avaliador mais usa | RO-01 a RO-07, RO-29, RO-30, RV-28, RV-30, RV-32 | P1 no portfólio (montagem e endereços); P2 (o resto) |

### 5.2 Já registrados, confirmados pela revisão

- **OPS-9** (embalagem), **OPS-8** (rastreio prometido), **HIG-24** (versão do livro), **COE-30** (promessas da vitrine), **SEC-18** (sessões), **OPS-7** (ping), **HIG-8**, **LAY-7** e **LAY-8**.
- **Item 40:** "Minha conta" sem a lista dos próprios pedidos.
- `products.option_ids` é gravado pelo painel, mas não é lido (as opções valem por `product_options`); é só redundância.

## 6. Decisões necessárias

Ordenadas por prioridade. "Portão comercial" quer dizer: resolver antes de uma eventual reativação comercial, como no HIG-24.

| # | Decisão | Opções | Recomendação [R] | Prioridade |
|---|---|---|---|---|
| D1 | **Anonimização seletiva dos dados atuais** (RV-42): 1 conta de cliente, os dados pessoais dos 14 pedidos de teste e os perfis, preservando as contas de administração necessárias e a integridade dos registros | Detalhada na proposta consolidada | Executar, com autorização própria, backup e linha de base | P0 do portfólio |
| D2 | **README para recrutadores** (RV-43) | — | **Depois das correções e do acabamento visual** (decisão dos revisores). Só anunciar o que está implementado, dizendo o que tem cobertura integral | P1, depois |
| D3 | **Testes da montagem** (HIG-25) | — | Um roteiro de navegador que monte uma peça pelos passos até a sacola | P1 no portfólio |
| D4 | **Acompanhamento na demonstração** (RV-41). A proposta previa códigos fictícios para testar, o que conflita com não gravar dados fictícios na produção | (a) Explicar em `/demonstracao` que o acompanhamento só funciona na loja real; (b) gravar pedidos fictícios na produção; (c) simular, no modo demonstração, o acompanhamento dos códigos `DEMO-`, sem banco | (a) agora, que é barato e honesto; (c) se a demonstração precisar mostrar o acompanhamento. (b) não, porque contraria a decisão de não gravar nada. **Feito (c)** no #66 (`a06db4b`; em produção desde 2026-12-16; RV-41: `src/lib/acompanhamento-demonstracao.ts`, `test:demonstracao`) | P2 |
| D5 | **Transferência para o cliente** (RO-22) | (a) Confirmar "somente PIX" como substituto e registrar; (b) oferecer dados para transferência | (a): o cliente paga por PIX, e "transferência" fica como meio de recebimento no painel. Só documentação | P2 |
| D6 | **Embalagem para presente** (RO-08, OPS-9) | Continua adiada (comercial). Enquanto isso, COE-34: (a) esconder as embalagens no painel; (b) só documentar | Manter adiada. COE-34 (a): remover a sugestão de efeito no painel, sem apagar dados | P2 |
| D7 | **Adicionais condicionais e campos por produto** (RO-16, RO-28) | (a) Registrar as regras fixas atuais como o comportamento vigente; (b) regras configuráveis pelo painel | (a) no portfólio; reavaliar só com um catálogo maior | P2 (só registro) |
| D8 | **Estoque zerado** (RO-18) | (a) Vale "o banco recusa e a montagem mostra esgotado"; (b) desligar a opção sozinha | (a), corrigindo o COE-35. Desligar a opção sozinha esconderia o motivo e exigiria religar à mão | P2 |
| D9 | **Portão comercial** | — | Antes de reativar a operação: **HIG-24** (mantido pelos revisores), a mensagem do COE-38, OPS-8, OPS-11, OPS-12, OPS-13 e as decisões D5 e D6. COE-36 e COE-37 saíram do portão: são corrigidos antes, no portfólio | Registro agora |
| D10 | **COE-39** (escolhas incompletas) | (a) A montagem exige a escolha ou desliga a opção; (b) o servidor recusa | (a) e (b), juntas: são pequenas | P2 |
| D11 | **Contas existentes na demonstração** (SEC-19) | (a) Na demonstração, o servidor recusa as gravações de perfil, senha e endereços de contas que não são de administração; (b) estender a trava do banco a `customers` e `customer_addresses`; (c) só documentar | Detalhada na proposta consolidada | P1 no portfólio |

**Correções de integridade antes da conclusão do portfólio** (decisão dos revisores, 2026-12-15): COE-36 e COE-37.

**Proposta consolidada:** [`PROPOSTA-CORRECOES-REQUISITOS.md`](PROPOSTA-CORRECOES-REQUISITOS.md), com COE-34 a COE-39, HIG-25, o acompanhamento demonstrativo, a anonimização seletiva, o SEC-19 e o detalhamento do RO-16 e do RO-28.

**Nenhuma decisão aqui pede implementação nesta etapa.** Cada correção, quando aprovada, segue o fluxo de sempre: proposta, implementação local, testes e PR.

## 7. Incompletude das fontes

- **Os textos originais são curtos** (cerca de 2,4 KB no total). Não trazem requisitos não funcionais (desempenho, segurança, privacidade, acessibilidade), regras de negócio explícitas (porcentagem da entrada, prazos, cancelamento, reembolso), papéis de administração nem regras de comunicação além de "Integração WhatsApp". Esses requisitos vieram de decisões posteriores, registradas nos documentos vigentes.
- **Item citado sem correspondência:** "Metal" entre os tangíveis não está no catálogo. É conteúdo, não código.
- **Fonte não lida:** uma imagem recebida pelo WhatsApp em abril de 2026, na mesma pasta, não foi aberta porque pode ter dados pessoais. Se tiver requisitos, a Ana pode resumi-los.
- **Decisões fora do repositório:** conversas com os revisores que não viraram texto nos documentos não entram na revisão. Quando uma decisão não está escrita, a vigência ficou "decisão pendente".

## 8. Execução

- **Evidência:** leitura do código com arquivo e linha, em parte coletada por dois agentes de leitura e conferida por amostragem nas afirmações que viraram achados (RO-08, RO-13, RO-14, RO-16, RO-18, RO-25, RO-27 e RO-29). Depois da revisão dos revisores: RV-28 reclassificado (endereços) e SEC-19 verificado no código e na produção, só com contagens. Resultados das suítes de 2026-12-15, todas verdes.
- **Testes locais direcionados:** nenhum foi necessário. Os achados vêm do código lido, e o único ponto inferido (a frequência do COE-37) está marcado [I].
- **Produção:** nenhuma consulta adicional além das conferências da publicação.
