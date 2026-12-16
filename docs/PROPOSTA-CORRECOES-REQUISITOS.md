# Proposta consolidada: correções da revisão de requisitos (2026-12-15)

> **Situação:** aprovada em 2026-12-15, com ajustes (PR #64). **Blocos A (#65), B, D e E (#66) em produção desde 2026-12-16.** A anonimização (bloco C) foi executada em 2026-12-16 e dada por concluída pela Ana e pelos revisores ([`PROCEDIMENTO-ANONIMIZACAO.md`](PROCEDIMENTO-ANONIMIZACAO.md); limites na §6 de lá). O bloco F teve os requisitos alinhados entre a Ana e o ChatGPT; a proposta técnica está em [`PROPOSTA-PERSONALIZACAO.md`](PROPOSTA-PERSONALIZACAO.md), em revisão (o [levantamento](LEVANTAMENTO-PERSONALIZACAO.md) foi o insumo). Fora da anonimização autorizada, nenhum dado de produção foi alterado. Nenhuma conta foi excluída. Base: [`REVISAO-REQUISITOS.md`](REVISAO-REQUISITOS.md) e as orientações dos revisores de 2026-12-15.
>
> Marcação: **[F]** fato verificado (código ou consulta só de leitura na produção, com contagens e sem ler dados pessoais) · **[I]** inferência · **[R]** recomendação.

## 0. Resumo e ordem recomendada

| Bloco | Itens | Prioridade | Migration | Escrita em produção | Esforço [I] |
|---|---|---|---|---|---|
| **A. Integridade** | COE-36 (preços), COE-37 (ajuste de estoque) | P1, antes da conclusão do portfólio | Sim, no COE-36 (`CHECK`) | Só a migration | Pequeno |
| **B. Demonstração e dados** | SEC-19 (contas existentes), acompanhamento demonstrativo (RV-41), COE-34 (embalagem no painel) | P1 | Sim, no SEC-19 (opção b) | Só a migration | Médio |
| **C. Anonimização seletiva** | Dados atuais da produção (RV-42) | P0 do portfólio | Não | **Sim: operação própria** | Médio |
| **D. Montagem coerente** | COE-35 (disponibilidade), COE-39 (escolhas incompletas), COE-38 fase 1 (mensagem de prazo) | P2 | Não | Não | Pequeno |
| **E. Testes** | HIG-25 | P1 (montagem e endereços), P2 (o resto) | Não | Não | Médio |
| **F. Requisitos com decisão pendente** | RO-16 e RO-28 (§9) | Decisão da Ana | Depende da opção | — | Médio a grande |
| **Portão comercial** | HIG-24, COE-38 fase 2, OPS-8, OPS-11, OPS-12, OPS-13 | Antes de reativar | — | — | — |

**[R] Sequência:**
1. **PR 1:** A, com os testes dele.
2. **PR 2:** B e D, com o E (os testes da montagem servem às duas partes).
3. **Operação C:** depois do PR 2, porque a trava do SEC-19 fecha a porta antes de neutralizar a conta. Tem backup, ensaio e autorização próprios.
4. **F:** depende da decisão da Ana.

O README definitivo fica para depois das correções e do acabamento visual.

## 1. COE-36: preços sem validação de sinal

**Problema [F]:**
- **Produto:** `createProduct` e `updateProduct` só recusam o que não é número. Zero e negativo passam, e o banco não tem `CHECK` em `products.base_price`.
- **Opções:** `parseFloat(price) || 0` aceita negativo e transforma texto inválido em zero, sem avisar.

**Na produção [F]:**
- preços base de R$ 12 a R$ 45;
- preço mínimo das opções: R$ 0 (as cores são gratuitas).

Os `CHECK` propostos valem para os dados atuais.

**Proposta:**

| Camada | Mudança |
|---|---|
| Ação (painel) | Preço base: número finito, maior que zero, até R$ 99.999,99, com até 2 casas. Preço de opção: maior ou igual a zero, com os mesmos limites. Texto inválido é recusado com mensagem, sem virar zero |
| Banco (migration) | `CHECK (base_price > 0)` em `products` e `CHECK (price >= 0)` em `options` |
| Mensagem | O `mensagemDoCatalogo` já traduz o 23514 (COE-32) |

**Compatibilidade:** o app publicado nunca grava preço negativo pela tela de propósito. Com o `CHECK`, uma tentativa é recusada com a mensagem clara que já existe.

**Testes:**
- unidade das ações;
- banco: o `CHECK` recusa o negativo e aceita o zero na opção;
- navegador: o `test:catalogo` tenta um preço inválido.

**Decisão:** [R] produto com preço zero **não** (um brinde seria um adicional); opção com preço zero **sim** (as cores).

## 2. COE-37: ajuste de estoque sobrescreve reservas

**Problema [F]:** `updateInventory` grava a quantidade digitada (`upsert`) sem compará-la com a que a tela mostrava.

Exemplo: a tela abre com 10. Um pedido reserva 1, e o banco fica com 9. A administradora conta 15 peças novas e salva 25: o banco grava 25, quando o certo seria 24. O estoque fica maior que o real.

**Alternativas:**

| | Como | Benefício | Limite |
|---|---|---|---|
| **(a) Gravação condicional** | A ação envia a quantidade que a tela mostrou; o banco só atualiza se ela não mudou. Se mudou, recusa: "O estoque mudou desde que a tela abriu (reservas de pedidos): agora são 9. Confira e salve de novo" | Fecha a perda sem migration; mesmo padrão do HIG-19 | Quem ajusta precisa reler |
| **(b) Ajuste por diferença** | A tela pede "entrou" ou "saiu" uma quantidade; o banco soma ao valor atual | Nunca perde reserva | Contagem física ("tenho 25") vira conta manual |
| **(c) Função no banco com histórico** | `ajustar_estoque(opção, esperado, novo, motivo)`, com um registro de cada ajuste | Auditoria completa | Migration e tela nova |

**[R]** (a) agora: resolve a integridade sem migration. A gravação condicional é atômica no banco (`UPDATE … WHERE quantity = esperado`). Para um item sem linha de estoque, a linha é criada só se não existir; se outra gravação chegar antes, a ação recusa e pede para reler. A (c) fica como opção se a auditoria de estoque for desejada numa operação comercial.

**Testes:**
- unidade;
- corrida: reserva × ajuste, nas duas ordens;
- navegador: duas abas.

## 3. SEC-19: contas existentes na demonstração

**Problema [F]:**
- No modo demonstração só o cadastro é recusado. Quem já tem conta entra e grava perfil, senha e endereços.
- O RLS permite ao cliente gravar o próprio cadastro (nome e telefone) e os próprios endereços **direto pela API do banco**, sem passar pelo app. Uma trava só no app não cobre isso.
- A trava do banco (`configuracao_loja`) cobre só pedidos.

**Na produção [F]:** 3 contas (2 de administração e 1 de cliente, que nunca entrou), nenhum endereço, cadastro desligado no Auth.

**Alternativas:**

| | Como | Cobre |
|---|---|---|
| **(a) No app** | Na demonstração, `updateProfile`, `updatePassword` e as ações de endereço recusam contas que não são de administração, com o aviso "Na demonstração, a conta não é alterada" | A tela |
| **(b) No banco** | A trava da demonstração ganha gatilhos em `customers` e `customer_addresses`: com `modo_demonstracao` ligado, quem não é administração não grava (EA008, como nos pedidos) | A tela **e** a API direta |
| **(c) Neutralizar a conta de cliente** | Parte da anonimização (§5) | A única conta de cliente de hoje |

**[R]** (b) e (a), mais a (c) na anonimização.
- A senha é trocada pelo Auth, fora do banco da loja, e não dá para travá-la por gatilho. A (a) cobre a tela, e a (c) neutraliza a única conta existente.
- As contas de administração continuam livres: o painel é da Ana.

**Testes:**
- banco: com a trava, o cliente não grava e a administração grava; sem a trava, tudo como hoje;
- navegador: na demonstração, perfil e endereço recusados com o aviso.

## 4. Acompanhamento demonstrativo (RV-41), sem gravar nada

**Problema [F]:** a proposta do modo demonstração previa códigos fictícios para testar o acompanhamento, mas isso não foi feito. A compra simulada mostra um código `DEMO-`, que não leva a nada.

**Proposta:**
- No modo demonstração, `trackOrder` responde a um pequeno conjunto **fixo** de códigos fictícios, definidos no código do servidor, **sem consultar o banco**: `DEMO-PAGAMENTO`, `DEMO-PRODUCAO`, `DEMO-ENVIADO`, `DEMO-ENTREGUE` e `DEMO-CANCELADO`. Os nomes são ilustrativos; o formato final segue a validação de código.
- Cada código mostra a tela real de acompanhamento num estágio diferente, com produto e datas fictícios.
- A página de acompanhamento lista esses códigos na demonstração.
- A tela da compra simulada aponta para eles: "Veja como fica o acompanhamento".
- O código `DEMO-` da compra simulada mostra "aguardando pagamento (simulação)", calculado sem banco.
- Códigos reais continuam consultando o banco como hoje. Depois da anonimização, só há pedidos de teste cancelados, sem dados pessoais.

**Benefício:** o recrutador vê o acompanhamento completo sem nenhum dado gravado, coerente com "nada de demonstração na produção".

**Testes:**
- unidade: os códigos fictícios não chamam o banco;
- navegador, no modo demonstração: cada estágio aparece e a consulta ao banco não acontece.

## 5. Anonimização seletiva dos dados de produção (RV-42)

**Objetivo:** tirar os dados pessoais dos registros de teste, preservando:
- as contas de administração necessárias;
- os identificadores, códigos, status, valores, itens, reservas e datas dos pedidos;
- as travas do banco.

**Mapa dos dados pessoais, só por contagem [F]:**

| Onde | O que há | Proposta |
|---|---|---|
| `orders` (14, todos cancelados) | Nome em 14, telefone em 14, e-mail em 4, observação em 3, endereço em 2 | Trocar por valores fictícios no formato válido: "Cliente de teste N", telefone fictício, e-mail `@example.invalid` ou nulo, observação nula, endereço fictício que respeite os `CHECK` de CEP e UF |
| `order_items` (15) | Nome personalizado em 3 | Nomes fictícios de até 15 caracteres |
| `customers` (3) | Telefone em 1 | Cliente: dados fictícios. Administração: a Ana decide (§5, decisões) |
| `customer_addresses` | 0 linhas | Nada |
| `auth.users` (3) | E-mails; 2 de administração e 1 de cliente | Administração: preservadas. Cliente: **neutralizada, sem excluir**: e-mail `@example.invalid`, metadados fictícios, senha aleatória e sessões encerradas |
| `orders.pix_copia_e_cola` e `pix_txid` (1 pedido) | O PIX gravado tem a chave, o nome e a cidade **da loja** | [R] Manter: é dado da própria Ana, imutável por gatilho, e a demonstração já não o mostra nem no painel. Opção: regenerar com chave fictícia (§5, decisões) |
| `orders.conteudo_hash` (1) | sha256 do conteúdo da compra, com o contato de teste: dado pseudonimizado | [R] Manter: imutável por gatilho; só se reverte por força bruta, com dados de teste |
| Livro, confirmações, origens e recusas | 0 linhas (a linha de `livro_financeiro` é só a data de início) | Nada |
| Auth: sessões e tokens | 4 sessões e 42 tokens de renovação | Encerrar os da conta neutralizada. Os de administração seguem o SEC-18 |
| Storage | 19 arquivos de catálogo | Nada |
| Backups locais (`../backups`, 700/600) | Têm os dados originais | Prazo de retenção: decisão da Ana |

**Como, sem quebrar a integridade:**
- Os gatilhos de guarda **não** disparam para as colunas de contato. O de status só dispara quando o status muda; os do registro da compra, só para o PIX, o `conteudo_hash`, `linha_hash` e `estoque_reservado`. O de devolução dispara em todo `UPDATE`, mas só confere as colunas da devolução [F no código; o ensaio confirma]. **Nenhum gatilho é desligado.**
- **Script com trava**, no padrão das migrations:
  - pré-condições: contagens iguais às de hoje; contas de administração identificadas pelo `app_metadata`, sem listar e-mails;
  - um só comando, numa transação;
  - impressão digital das colunas não pessoais antes e depois (id, código, status, valores, itens, reservas e datas), que **tem de ser igual**.
- **Ensaio local** num Supabase restaurado só com a estrutura de produção e dados fictícios no mesmo formato; depois, a mesma conferência.
- **Na produção:**
  1. backup completo e linha de base;
  2. aplicação;
  3. linha de base de novo: só o conteúdo das colunas anonimizadas muda; nada na estrutura;
  4. conferência sem escrita na loja.
- **Autorização própria:** é escrita em dados de produção. Esta etapa não a inclui.

**Decisões da Ana:**
1. As **duas** contas de administração continuam necessárias? Liga-se ao SEC-18: quem é a Admin B. **Respondida:** sim, as duas ficam (decisão da Ana de 2026-12-15, confirmada em 2026-12-16). O SEC-18 segue pendente só quanto às sessões.
2. Os perfis (`customers`) das contas de administração: manter os nomes reais ou trocar por fictícios?
3. A conta de cliente: neutralizar (recomendado) ou, depois, excluir, com autorização própria?
4. O PIX gravado no pedido de teste: manter (recomendado) ou regenerar com chave fictícia, usando a exceção já prevista no gatilho e registrando-a?
5. Por quanto tempo guardar os backups anteriores à anonimização.

## 6. COE-34: embalagem sem efeito no painel

**Problema [F]:**
- a embalagem saiu da montagem (COE-3), mas o painel ainda cadastra opções de embalagem e as vincula a produtos;
- na produção: 2 embalagens e 12 vínculos, sem efeito na loja.

**Proposta:**
- **Opções:** o tipo "Embalagem" sai da lista de criação. As embalagens existentes aparecem com o selo "Não usada na loja (OPS-9)", sem botão de vínculo.
- **Produto:** o formulário esconde as embalagens.
- **Dados:** nada é apagado. Vínculos e opções ficam no banco, e voltar a oferecer a embalagem (OPS-9) é só reexibir.
- **Catálogo público:** deixa de carregar as embalagens. O estado `packaging` da montagem fica como está: mexer nele mudaria o formato salvo no navegador, sem ganho.

**Testes:** navegador (o tipo não aparece; o selo aparece) e unidade.

## 7. Montagem coerente (COE-35, COE-39, COE-38 fase 1)

**COE-35, disponibilidade [F]:**
- o catálogo calcula "em estoque" só para adicionais e trata o item físico sem linha de estoque como disponível; o banco o recusa (EA002);
- na produção, só os 5 adicionais são físicos, e todos têm linha. O problema está latente; hoje só afetaria a embalagem para presente, que está fora do fluxo.

**[R]** Uma função única de disponibilidade, igual à regra do banco (físico sem linha ou com zero = esgotado), usada para todos os tipos na montagem. O esgotado aparece desabilitado com o selo, como os adicionais hoje.

**COE-39, escolhas incompletas [F]:** "2 cores" ligado sem a 2ª cor e glitter ligado sem glitter passam pela tela e pelo servidor.

**[R]**
- A tela não avança enquanto a escolha ligada estiver vazia, com a mensagem ao lado do campo.
- O servidor recusa: "Uma peça da sacola tem uma escolha incompleta. Remova-a e monte de novo", como nos casos do COE-24.
- Sacolas antigas com o problema são recusadas com essa mensagem.

**COE-38, prazo:**
- **[F]** A mensagem "em produção" diz "3–5 dias úteis" fixo. Hoje todos os 6 produtos têm prazo de 3 a 5 dias, então ela está certa por coincidência. Mas não acompanha mudanças de cadastro nem soma o envio.
- **Fase 1, agora [R]:** a mensagem usa o maior prazo de produção dos itens do pedido, lido dos produtos, sem migration. Diz "previsão", e o envio aparece só quando houver.
- **Fase 2, portão comercial:** gravar a previsão no pedido, na criação, e mostrá-la no acompanhamento. Exige migration da função de pedido e ensaio de compatibilidade.

**Testes:** unidade (disponibilidade, validação e mensagem) e navegador (o esgotado aparece; a escolha incompleta não avança).

## 8. HIG-25: testes sem cobertura relevante

| Teste novo | O que confere | Prioridade |
|---|---|---|
| **Montagem no navegador** (`test:montagem`) | Pelos passos, como um cliente: categoria, produto, cor e 2ª cor, glitter e tassel, nome no limite de 15, adicional esgotado desabilitado, preço lateral a cada passo igual ao do servidor, resumo e sacola gravada. Nos dois modos, comum e demonstração | P1 |
| **Endereços** | Navegador: criar, editar, marcar o padrão, remover. Banco: políticas de `customer_addresses` (cada cliente só vê e altera os seus; visitante, nada) | P1 |
| **Previsão de entrega** | Unidade de `estimateDelivery`: dias úteis, retirada, Correios e transportadora | P2 |
| **Busca e favoritos** | Navegador: a busca encontra pelo nome; o favorito persiste e aparece em Favoritos | P2 |
| **Troca de senha** | Navegador: com sucesso e com a senha atual errada | P2 |
| **Mensagens de status** | Unidade: o texto de cada status (inclusive o prazo da fase 1 do COE-38) | P2 |

## 9. RO-16 e RO-28: o que falta, com exemplos

Os dois **não** foram abandonados: a decisão está pendente. Exemplos com o catálogo atual [F]:
- **Produtos:** Caneta Avião, Caneta Angel, Caneta Nome, Chaveiro Profissões, Letra Nome e Placa personalizada.
- **Adicionais:** Chaveiro, Folha de ouro, Pingente, Pompom e Tassel.

Exemplos marcados [I] são hipóteses para a Ana confirmar.

### 9.1 RO-16: adicionais condicionais (regras entre opções)

**Hoje [F]:** três condições fixas no código.
- A cor do tassel só aparece com o glitter ligado.
- A 2ª cor só aparece com "2 cores".
- A seção sem opções some.

**Exemplos do que falta:**
1. **[F] Incoerência atual:** o adicional físico "Tassel", que tem preço e estoque, não pede a cor. A "Cor do tassel" só aparece dentro de "Glitter & Efeitos". Quem escolhe o adicional "Tassel" numa caneta sem glitter não tem como dizer a cor. [I] O certo é a cor do tassel depender do adicional "Tassel"; a Ana confirma a regra do ateliê.
2. **[I] Exclusão:** "Pompom" ou "Tassel", não os dois na mesma peça.
3. **[I] Dependência de material:** "Folha de ouro" só com algumas cores ou só sem glitter.
4. **[I] Limite de quantidade:** no máximo 2 adicionais por peça.

**Alternativas:**

| | Como | Benefício | Custo |
|---|---|---|---|
| (a) Regras fixas, corrigidas | Corrigir o exemplo 1 no código (cor do tassel ligada ao adicional) e registrar as regras fixas como o comportamento vigente | Resolve a incoerência real, sem migration | Toda regra nova exige código |
| (b) Regras configuráveis | Tabela de regras entre opções ("exige", "exclui", "no máximo N"), editada no painel e conferida na tela e no servidor | A Ana cria regras sem programador | Migration, tela de regras, validação dupla e testes; risco de regras contraditórias |

**[R]** (a) agora, se a Ana confirmar a regra do tassel. (b) só se o catálogo crescer a ponto de as regras mudarem com frequência.

### 9.2 RO-28: campos de personalização por produto

**Hoje [F]:**
- todos os produtos mostram os mesmos campos: nome opcional (15 caracteres), cor principal e 2ª cor opcional;
- os vínculos de opções só escondem as seções vazias;
- o único campo por produto é o prazo de produção.

**Exemplos do que falta:**
1. **Chaveiro Profissões:** não há onde escolher a profissão. [I] Hoje o cliente usaria a observação.
2. **Caneta Nome e Letra Nome:** o nome é a peça, mas é **opcional** como em qualquer produto. [I] Deveria ser obrigatório.
3. **Placa personalizada:** [I] pode comportar mais que 15 caracteres, ou duas linhas (nome e frase, ou nome e data).
4. **Caneta Avião e Angel:** [I] talvez não aceitem nome ou 2ª cor; hoje os dois aparecem.
5. **Letra Nome:** [I] talvez seja de uma cor só.

**Alternativas:**

| | Como | Benefício | Custo |
|---|---|---|---|
| (a) Configuração simples no produto | Colunas no produto: nome (não aceita, opcional, obrigatório), limite de caracteres, número de cores (1 ou 2), aceita glitter. A montagem e o servidor leem | Cobre os exemplos 2 a 5 com pouca complexidade | Migration; não cobre a profissão nem a frase |
| (b) Campos dinâmicos por produto | O produto tem uma lista de campos (texto, escolha, data), cada um com obrigatoriedade e limite; as respostas ficam no item do pedido | Cobre todos os exemplos, inclusive 1 e 3 | Migration maior, tela de campos, validação genérica, mensagens do WhatsApp e do painel com os campos |
| (c) Híbrida | (a) agora; (b) só com os tipos "texto" e "escolha", quando um produto real precisar | Entrega rápido e cresce sob demanda | Duas etapas |

**[R]** (c): a (a) resolve os casos mais comuns e já melhora a demonstração. Mostrar a Caneta Nome com o nome obrigatório e o limite certo é visível para um avaliador. A (b) entra quando houver um produto que precise dela.

**Decisões da Ana:**
1. Confirmar as hipóteses [I] dos exemplos.
2. Escolher a alternativa.
3. Se for implementar no portfólio, em que ordem diante dos blocos A a E.

## 10. Mantido

- **HIG-24** continua condição para uma reativação comercial (decisão dos revisores).
- **COE-38 fase 2**, **OPS-8**, **OPS-11**, **OPS-12** e **OPS-13**: no portão comercial.
- **README definitivo:** depois das correções e do acabamento visual.

## 11. O que esta proposta pede

1. **Aprovação ou ajuste** dos blocos A, B, D e E, das recomendações e da sequência da §0.
2. **As decisões da Ana:** §5 (anonimização) e §9 (RO-16 e RO-28).
3. **Autorizações separadas, quando chegar a hora:**
   - as migrations do COE-36 e do SEC-19 (b) em produção;
   - a operação de anonimização;
   - a publicação de cada PR.
