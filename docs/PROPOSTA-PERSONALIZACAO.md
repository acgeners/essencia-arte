# Proposta: personalização configurável por produto (bloco F: RO-16 e RO-28)

> **Situação:** proposta para revisão (2026-12-16), sobre os requisitos alinhados entre a Ana e o ChatGPT. **Nada foi implementado**: nenhuma migration, nenhum código funcional e nada em produção. Base da investigação:
> - leitura do código;
> - banco local (30 migrations, igual à produção);
> - consultas só de leitura na produção, apenas com contagens e sem dado pessoal.
>
> Marcação: **[F]** fato verificado · **[I]** inferência · **[R]** recomendação.

## 0. Resumo

**Recomendação [R]:** um **documento de personalização por produto** (coluna `jsonb`), feito de campos de dois tipos, **texto** e **escolha**, sobre a biblioteca de opções que já existe (`options`, com preço, estoque e ativação).
- Nome, cores, glitter, cor do tassel e adicionais deixam de ser recursos fixos do código. Viram campos configuráveis, e é isso que tira a loja do formato dos seis produtos atuais.
- **Condições:** cada campo, ou cada escolha de lista própria, pode depender de **um campo anterior**, com quatro operadores. Depender só de um campo anterior torna os ciclos impossíveis por construção.
- **Regras:**
  - num módulo só, usado pela montagem, pelo servidor e pela pré-visualização do painel;
  - o banco confere o formato da configuração, a soma dos preços, os materiais e o estoque.
- **Pedido:** cada item guarda um **instantâneo** do que foi contratado (rótulos, textos, escolhas e preços). Mudanças posteriores na configuração não alteram o pedido.
- **Migração:** cada produto recebe uma configuração **equivalente à de hoje**, provada por um teste de equivalência. Nenhuma regra nova do ateliê é presumida; a Ana muda depois, pelo painel.
- **Etapas:**
  - **F1** banco e **F2** loja e pedidos, publicados juntos com o comportamento igual ao de hoje;
  - **F3** painel;
  - **F4** limpeza, com autorização própria.

Decisões pedidas: §11.

## 1. O que existe hoje [F]

| Estrutura | O que faz | Aproveitamento |
|---|---|---|
| `options` (`type`, `price`, `is_tangible`, `is_active`) | Biblioteca de cores, glitters, cores de tassel, adicionais, embalagens e envios | **Mantida**: vira a biblioteca das escolhas |
| `inventory` (uma linha por opção física) | Estoque, com `quantity >= 0` (COE-37) | **Mantida** |
| `product_options` | Quais opções da biblioteca cada produto oferece | **Mantida** para os campos que usam a biblioteca |
| `products.option_ids` | Cópia dos vínculos em vetor | **Divergente** (achado A2); sair no F4 |
| `src/lib/montagem/regras.ts` | `opcaoDisponivel` (COE-35) e `escolhasIncompletas` (COE-39), usados pela tela e pelo servidor | **Vira o motor** da personalização |
| `calculatePrice` | Preço base + R$ 2 do nome + adicionais | Generalizado: base + preço de cada campo |
| `problemaDaPeca` (servidor) | Confere a peça contra o catálogo antes do banco | Passa a conferir contra a configuração |
| `create_order_from_cart` | Grava o pedido, confere e baixa o estoque e registra a reserva | Aceita o instantâneo e tira dele os materiais |
| `cancelar_pedido` e `estoque_reservado` | Devolução por material (chave = id da opção) | **Sem mudança**: já é genérica |
| `order_items` (colunas fixas) e `order_item_extras` | Ids das opções escolhidas, o nome e os preços | Continuam lidos para os pedidos antigos |

**Hoje [F]:**
- a montagem tem as mesmas seções para todos os produtos (`step-customization.tsx`);
- os vínculos só escondem as seções que ficam vazias;
- na produção há 6 produtos e 37 opções (12 cores, 8 glitters, 6 cores de tassel, 5 adicionais, 2 embalagens e 4 envios);
- só os adicionais e uma embalagem são físicos;
- dos 14 pedidos, todos de teste e cancelados, saíram 15 itens.

### Achados que afetam a proposta

| # | Achado [F] | Evidência | Consequência |
|---|---|---|---|
| A1 | O preço de cor, glitter e cor do tassel é **ignorado**: o cálculo soma só a base, o nome e os adicionais. O painel deixa preencher esse preço | `calculate.ts:30,38`; `option-form.tsx:79`. Na produção, todas essas opções custam R$ 0 | Hoje não há diferença de valor. No modelo novo, **toda** escolha cobra o próprio preço |
| A2 | `products.option_ids` diverge dos vínculos: está **vazio em 5 dos 6 produtos**, que têm 37 vínculos cada; só a Placa coincide (25). A loja lê só `product_options` | Consulta só de leitura na produção | Fonte duplicada e errada; deixa de ser usada no F3 e sai no F4 |
| A3 | **Regra implícita:** uma opção sem vínculo vale para **todos** os produtos | `step-customization.tsx:22-33`; `servidor.ts:131` | Contraria "exibir só o aplicável". Na produção **nenhuma** opção está sem vínculo, então removê-la não muda nada hoje |
| A4 | O pedido **não guarda os nomes**: o painel busca os nomes do produto e das opções na hora de exibir. Os preços do item e dos adicionais ficam gravados, mas a taxa do nome não aparece separada | `orders.ts:68-81` | Renomear uma opção ou um produto muda os pedidos antigos. O requisito de preservação **não é atendido hoje** |
| A5 | Salvar um produto são **três gravações separadas** (produto, remoção e inclusão de vínculos), sem transação | `produtos/actions.ts:178-212` | Mais configuração aumenta o risco de gravação parcial. Proposta: uma gravação atômica (§3.8) |
| A6 | O painel **não edita** nome nem preço de opção: só cria, ativa ou desativa e vincula | `opcoes/actions.ts` | "Preços adicionais" exige editar o preço |
| A7 | A cor da amostra vem de uma **tabela no código**, pelo nome; uma cor nova aparece cinza | `src/lib/colors.ts` (`COLOR_MAP`) | "Sem alterar o código" exige a cor na biblioteca (`options.cor_hex`) |
| A8 | A função de pedido aceita os preços que o servidor calculou e não os recalcula. Só o servidor a chama (permissão só para `service_role`, no local) | `create_order_from_cart`; permissões | Mantido. O banco passa a conferir a soma do instantâneo e os materiais (§3.6) |
| A9 | O resumo da compra (`conteudo_hash`) é a versão 1 dos campos fixos | `servidor.ts:90` | Mudar o formato muda o resumo; a repetição de compras anteriores precisa continuar reconhecida (§7) |
| A10 | A cor do tassel só aparece com o glitter ligado, embora o adicional "Tassel" seja outra coisa | Levantamento §3 | Migrada **como está**; a Ana corrige pelo painel (exemplo no §5.1) |

## 2. Avaliação crítica dos requisitos

| Requisito | Avaliação | Proposta |
|---|---|---|
| Nome (disponível ou obrigatório), limite de caracteres, cores, glitter e adicionais | Listados como recursos separados. **[R]** São casos dos dois tipos de campo. Tratá-los à parte manteria o código preso aos produtos atuais | Nome = campo de texto. Cores, glitter, cor do tassel e adicionais = campos de escolha da biblioteca |
| "Quantidade de cores permitidas" | Hoje: cor principal obrigatória e uma 2ª opcional | Campo de escolha com **mínimo e máximo** (ex.: de 1 a 2). A incompletude do COE-39 deixa de existir por construção. Decisão D1 |
| Campos de texto livre e de lista | Atendidos pelos dois tipos | A lista própria aceita rótulos livres (ex.: profissões) e, se for material físico, aponta para uma opção da biblioteca |
| Dependências condicionais | Sem limite, viram um motor de regras (E/OU, exclusões, fórmulas), justamente o que a etapa pede para evitar | **Uma** condição por campo ou por escolha de lista, só sobre campo **anterior**, com os operadores "preenchido", "vazio", "inclui alguma de" e "não inclui nenhuma de" |
| Preços gratuitos ou pagos | Já há preço por opção, mas é ignorado fora dos adicionais (A1) | Preço por escolha e por texto preenchido; zero é gratuito |
| Estoque de materiais físicos | Já existe: opção física, linha de estoque, baixa, reserva e devolução | Escolha ligada a uma opção física consome **1 unidade** por peça. Decisão D5 |
| Ativação e desativação manual | Existe para as opções da biblioteca | Também para campos e escolhas de lista |
| "Impedir materiais esgotados" | A montagem usa o estoque lido ao abrir a página; o banco é a autoridade final (EA002) | Mantido. Estoque ao vivo na montagem fica fora (§12) |
| "Validar no servidor" | Repetir todas as regras em SQL duplicaria o motor | As regras são conferidas no servidor da aplicação, o único que cria pedidos (A8). O banco confere o formato, a soma, os materiais (existentes e ativos) e o estoque. Confirmação T2 |
| Preservar o contratado | Não atendido para os nomes (A4) | Instantâneo por item (§3.7) |
| Modo demonstrativo | A produção está em demonstração: nenhum pedido é gravado (EA008) | A simulação usa o mesmo motor; nada é gravado (§5.3) |
| Não presumir regras do ateliê | — | A migração reproduz o comportamento atual, inclusive o A10. Nenhuma regra nova |

**Requisitos implícitos que esta proposta torna explícitos:**
- o que acontece com uma peça já na sacola quando a configuração muda (D2);
- o produto sem nenhuma escolha disponível num campo obrigatório: aparece como "indisponível no momento";
- os limites contra abuso (T6).

## 3. Arquitetura recomendada

### 3.1 Visão geral

```
options + inventory  (biblioteca: preço, físico, estoque, ativo)
        │ product_options (quais opções da biblioteca o produto oferece)
        ▼
products.personalizacao (jsonb)  ── validada pelo banco (gatilho) e pelo painel
        │
        ▼
src/lib/montagem/  (motor único: visibilidade, obrigatoriedade,
        │           disponibilidade, poda, preço em centavos)
        ├─ montagem (wizard) e pré-visualização do painel
        ├─ servidor (finalizarCompra / simularCompra): valida e recalcula
        ▼
create_order_from_cart ── confere soma, materiais e estoque; grava
        ▼
order_items.personalizacao (instantâneo imutável)
```

### 3.2 A configuração de um produto

Exemplo da configuração migrada de uma caneta, mais um campo novo ("Profissão"), que é como ficaria o Chaveiro Profissões se a Ana quiser. Os ids reais são UUIDs; aqui estão abreviados.

```json
{
  "versao": 1,
  "campos": [
    { "id": "f-cores", "tipo": "escolha", "rotulo": "Cores", "origem": { "biblioteca": "color" },
      "min": 1, "max": 2, "ativo": true, "legado": "cores" },
    { "id": "f-glitter", "tipo": "escolha", "rotulo": "Glitter", "origem": { "biblioteca": "glitter" },
      "min": 0, "max": 1, "ativo": true, "legado": "glitter" },
    { "id": "f-tassel", "tipo": "escolha", "rotulo": "Cor do tassel", "origem": { "biblioteca": "tassel_color" },
      "min": 0, "max": 1, "ativo": true, "legado": "cor_tassel",
      "condicao": { "campo": "f-glitter", "operador": "preenchido" } },
    { "id": "f-nome", "tipo": "texto", "rotulo": "Nome personalizado", "obrigatorio": false,
      "limite": 15, "preco": 2.00, "ativo": true, "legado": "nome" },
    { "id": "f-adic", "tipo": "escolha", "rotulo": "Adicionais", "origem": { "biblioteca": "extra" },
      "min": 0, "max": null, "ativo": true, "legado": "adicionais" },
    { "id": "f-prof", "tipo": "escolha", "rotulo": "Profissão", "min": 1, "max": 1, "ativo": true,
      "origem": { "lista": [
        { "id": "e-1", "rotulo": "Professora", "preco": 0, "ativo": true },
        { "id": "e-2", "material": "<id de uma opção física>", "ativo": true,
          "condicao": { "campo": "f-glitter", "operador": "vazio" } } ] } }
  ]
}
```

**Campo de texto:**
- `obrigatorio`;
- `limite`, de 1 a 200 caracteres, contados por caractere Unicode e não por unidade de JavaScript;
- `preco` cobrado se o campo for preenchido.

O texto é gravado sem espaços nas pontas, normalizado (NFC) e sem caracteres de controle. Só espaços conta como vazio (COE-23).

**Campo de escolha:**
- **Origem `biblioteca`:** são as opções daquele tipo vinculadas ao produto em `product_options`. Nome, preço, físico e ativo vêm da biblioteca.
- **Origem `lista`:** as escolhas são definidas no próprio campo. Cada uma tem rótulo, `material` opcional (uma opção da biblioteca, que cede o estoque e, se o rótulo e o preço ficarem vazios, também o nome e o preço), `preco`, `ativo` e `condicao`.
- **Quantidade:** `min` 0 é opcional; `max` nulo é sem limite. A ordem das escolhas é guardada, e assim a 1ª cor continua sendo a principal.

**`legado`:** marca os cinco campos migrados. Serve **só** para converter as peças que já estavam na sacola (§7). Campos novos não o usam.

**`versao`:** sobe a cada gravação. Serve para recusar edições concorrentes e fica registrada no pedido.

### 3.3 Condições

- **Forma:** `{ campo, operador, escolhas? }`. Operadores: `preenchido`, `vazio`, `inclui` (alguma das escolhas) e `nao_inclui` (nenhuma delas).
- **Onde:** em qualquer campo e nas escolhas de **lista própria**. Para condicionar uma escolha da biblioteca, o campo vira lista própria, apontando para os mesmos materiais.
- **Sem ciclos por construção:** a condição só pode apontar para um campo **anterior**. Mover um campo para antes daquele de que ele depende é recusado.
- **Efeito:**
  - o que não é aplicável fica **oculto** e não é obrigatório;
  - uma resposta que deixa de ser aplicável é retirada, com aviso na tela;
  - **esgotado** aparece desabilitado, com "sem estoque";
  - **inativo** fica oculto.

Exemplos, que dependem das regras do ateliê e da escolha da Ana:
- "Cor do tassel" pode passar a aparecer quando "Adicionais" **inclui** "Tassel", corrigindo o A10;
- "Folha de ouro" pode ficar disponível só quando "Glitter" está **vazio**;
- "no máximo 2 adicionais" é o `max` do campo;
- "Pompom ou Tassel, não os dois" vira um campo de escolha única "Acabamento".

### 3.4 Preço

- **Preço da peça:** base + texto preenchido + Σ das escolhas.
- **Cálculo:** em centavos inteiros, no motor, igual na tela, no servidor e na simulação.
- **Detalhamento:** a montagem mostra o valor por campo.
- **Migração:** a taxa do nome deixa de ser a constante `PERSONALIZATION_FEE` e passa a ser o preço do campo migrado (R$ 2). O limite de 15 caracteres deixa de ser `DEFAULT_NAME_CHAR_LIMIT`.

### 3.5 Estoque e disponibilidade

- Cada escolha ligada a uma opção física consome 1 unidade por peça.
- Valem a regra do COE-35 (`opcaoDisponivel`) e, no banco, a baixa, a reserva e a devolução já existentes.
- **Produto indisponível:** se um campo obrigatório **sem condição** não tiver nenhuma escolha disponível, a vitrine e a montagem mostram "indisponível no momento".
- **Casos com condição:** a montagem impede o avanço e diz qual escolha anterior trocar.

### 3.6 Onde cada regra é conferida

| Camada | Confere |
|---|---|
| **Painel** (antes de salvar) | Tudo da linha "Banco", com a mensagem no campo, mais avisos que não bloqueiam: campo obrigatório sem escolha disponível agora; condição sobre escolha inativa; lista com todas as escolhas condicionadas |
| **Banco**, gatilho em `products` (vale para o painel, o SQL e o `service_role`) | Formato e limites: até 30 campos, até 100 escolhas por lista, rótulos de até 60 caracteres, preços válidos sem NaN, `min <= max`, `min` até o tamanho da lista. Mais: ids únicos; condição só sobre campo anterior e com escolhas daquele campo; materiais existentes e de tipo permitido; `versao` sobe de 1 em 1 |
| **Motor** (montagem e servidor) | Aplicabilidade, obrigatoriedade, limites, quantidades, disponibilidade e preço |
| **Servidor** (`finalizarCompra`, `simularCompra`) | O motor contra a configuração e o catálogo **atuais**. Recusa campo desconhecido, não aplicável, inativo ou acima dos limites, venha de onde vier. Monta o instantâneo |
| **Banco**, função de pedido | Formato do instantâneo; soma dos preços igual ao preço do item; materiais existentes e **ativos**; estoque (EA002, como hoje) |

Os mesmos casos de configuração, válidos e inválidos, ficam em arquivos JSON compartilhados, executados pelo validador da aplicação e pela função do banco. Isso impede que as duas implementações divirjam.

### 3.7 Registro no pedido (instantâneo)

`order_items.personalizacao` (`jsonb`), gravado só pela criação do pedido e imutável depois, como `linha_hash`:

```json
{ "v": 1, "config_versao": 4,
  "produto": { "nome": "Caneta Nome", "preco_base": 12.00 },
  "campos": [
    { "id": "f-nome", "rotulo": "Nome personalizado", "tipo": "texto", "texto": "Maria", "preco": 2.00 },
    { "id": "f-cores", "rotulo": "Cores", "tipo": "escolha",
      "escolhas": [ { "id": "<opção>", "rotulo": "Rosa", "material": null, "preco": 0 } ] } ] }
```

- **Leitura:** o painel e o acompanhamento leem daqui. Os pedidos sem instantâneo, que são os antigos, continuam lidos das colunas fixas.
- **Colunas antigas:** os pedidos novos não as preenchem, nem a `order_item_extras`.
- **Reserva:** é calculada a partir dos materiais do instantâneo, mais as colunas fixas enquanto o caminho antigo existir.

### 3.8 Gravação no painel

`salvar_produto(p_produto, p_versao_esperada, p_dados jsonb)` grava numa transação só:
- os dados do produto;
- a configuração;
- os vínculos com a biblioteca.

**Regras da gravação:**
- **Acesso:** só a administração (`is_admin()`).
- **Concorrência:** se a versão gravada não for a esperada, nada é gravado e a mensagem pede para recarregar (código novo, EA009).
- **Achado A5:** essa gravação única resolve o risco de gravação parcial.

## 4. Alternativas consideradas

| Alternativa | Benefício | Limitação | Avaliação |
|---|---|---|---|
| **Colunas fixas no produto** (nome sim/não/obrigatório, limite, nº de cores, glitter sim/não) | Mínima | Não cobre campos novos nem dependências | Insuficiente para os requisitos aprovados |
| **Documento `jsonb` sobre a biblioteca** (recomendada) | Uma gravação atômica com versão; validação do conjunto num ponto só, o que facilita a ordem e impede ciclos; cópia entre produtos e instantâneo triviais; uma coluna nova | Referências às opções sem chave estrangeira, cobertas por gatilho; consultas por dentro do documento são raras | Simples e suficiente |
| **Tabelas normalizadas** (campos, escolhas, condições) | Chaves estrangeiras; colunas com `CHECK` | 3 tabelas, políticas de acesso e junções; a ordem e os ciclos exigem gatilhos entre linhas; ainda precisa da gravação única; o instantâneo tem de ser montado | Viável. Mais peças para o mesmo resultado |
| **Motor de regras genérico** (expressões E/OU, exclusões, fórmulas) | Cobre qualquer regra | Complexidade de validar, testar e explicar à administração; risco de regras contraditórias | Contraria a orientação da etapa |
| **Modelos compartilhados entre produtos** | Uma mudança vale para vários produtos | Mais um nível de indireção; com 6 produtos, "copiar de outro produto" resolve | Adiar |
| **Regras conferidas em SQL na função de pedido** | Defesa em profundidade | Duplica o motor em PL/pgSQL; a função já é exclusiva do servidor (A8) | Não. O banco confere a soma, os materiais e o estoque |

## 5. Funcionamento

### 5.1 Painel (F3)

**Produto › Personalização:** lista ordenada de cartões, um por campo. Cada cartão mostra o resumo, por exemplo "Cor do tassel · opcional · aparece quando Glitter está preenchido", e tem as ações editar, mover, desativar e remover.

- **Adicionar campo:**
  - **Texto:** rótulo, texto de ajuda, obrigatório, limite e preço quando preenchido.
  - **Escolha:** rótulo, origem, mínimo e máximo.
    - *Biblioteca:* tipo, com as opções vinculadas ao produto marcadas ali mesmo.
    - *Lista própria:* linhas com rótulo, material, preço, ativo e condição.
- **Condição:**
  - formato: "Mostrar: sempre | quando [campo anterior] [está preenchido | está vazio | inclui alguma de | não inclui nenhuma de] [escolhas]";
  - a lista só oferece campos anteriores;
  - remover um campo de que outro depende é recusado com o nome do dependente.
- **Pré-visualização ao lado:** o **mesmo componente da loja**, com a configuração em edição e o preço.
- **Validação e gravação:**
  - os erros bloqueiam e os avisos não (§3.6);
  - "Copiar personalização de outro produto";
  - salvar é um envio só, tudo ou nada (§3.8).
- **Biblioteca (Opções):**
  - editar o nome, o preço e a cor da amostra (A6, A7);
  - novo tipo **Material**, para materiais físicos usados nas listas;
  - ativar, desativar e vincular continuam como hoje;
  - "físico" continua definido só na criação, para não desencontrar as reservas.

**Exemplo:** para fazer a cor do tassel depender do adicional "Tassel", corrigindo o A10, a Ana edita a condição do campo para "Adicionais inclui Tassel" e move o campo para depois de "Adicionais". Não precisa de código.

### 5.2 Montagem (loja, F2)

- **Campos:** o passo "Personalização" mostra os campos aplicáveis, na ordem da configuração.
  - Escolhas de cor (tipos `color` e `tassel_color`) aparecem como amostras, com `cor_hex`.
  - As demais aparecem como botões, ou como lista suspensa a partir de 12 escolhas.
  - Os textos têm contador.
- **Avanço:** "Continuar" e "Adicionar à sacola" exigem os obrigatórios aplicáveis e mostram a mensagem ao lado do campo.
- **Preço:** atualizado a cada escolha, com o detalhamento.
- **Revisão:** o resumo e a sacola listam rótulo e valor de cada campo.

### 5.3 Modos comercial e demonstrativo

- **Comercial:** como descrito.
- **Demonstrativo:**
  - `simularCompra` usa o mesmo motor e os mesmos preços, e nada é gravado;
  - a trava do banco continua recusando pedidos (EA008), em qualquer formato;
  - o painel não é público: a configuração aparece no portfólio por capturas e na execução local.
  - **Para mostrar a novidade**, a Ana configura pelo menos um produto de forma diferente (D7).

## 6. Impactos sobre o que existe

| Área | Impacto |
|---|---|
| Montagem (`step-customization`, `wizard-shell`, `step-review`) | Reescrita: deixa de ter seções fixas e passa a desenhar os campos da configuração. O rascunho da aba (`sessionStorage`) passa à versão 4 e os rascunhos antigos são descartados, como na versão 3 |
| Preço (`calculatePrice`) | Lê a configuração; cobra o preço de toda escolha (A1) |
| Sacola (`cart-store`) | Peças guardam `respostas`. As peças antigas são **convertidas**, não descartadas (§7). A mensagem de peça inválida passa a dizer **qual** peça rever |
| Checkout (`finalizarCompra`, `problemaDaPeca`, `conteudoDaCompra`) | Valida pelo motor e monta o instantâneo. Resumo da compra na versão 2, mantendo a versão 1 para compras que vêm de sacolas antigas (§7) |
| Função de pedido | Aceita item com instantâneo ou no formato antigo; confere a soma, os materiais e o estoque |
| Estoque e cancelamento | Sem mudança de regra: a reserva e a devolução já são por material |
| Detalhes do pedido (painel) e acompanhamento | Leem o instantâneo, ou as colunas antigas nos pedidos antigos |
| Mensagens do WhatsApp | Sem impacto: não listam a personalização [F] |
| Catálogo (`getFullCatalog`) | Lê `personalizacao`; a regra implícita do A3 sai |
| Painel de produtos e opções | Editor novo; gravação atômica; edição de opções; `option_ids` deixa de ser usado |
| Anonimização | Os textos do instantâneo podem conter dados pessoais. Uma operação futura como a do RV-42 precisa incluí-los (registrar no procedimento) |
| Backup e restauração | `backup:completo` leva as colunas e funções novas [I]. A conferência de restauração ganha a verificação do gatilho de validação |
| Tipos (`src/types/database.ts`) | Regenerados |

## 7. Preservação e migração dos dados

1. **Configuração inicial:** a migration gera a configuração de cada produto a partir dos vínculos atuais.
   - **Campos:** Cores (1 a 2), Glitter (0 a 1), Cor do tassel (condicionada ao glitter), Nome (opcional, 15 caracteres, R$ 2) e Adicionais (sem limite).
   - **Só os aplicáveis:** cada campo só entra se o produto tiver opções vinculadas daquele tipo. A cor do tassel só entra se houver glitter, como hoje.
   - **Placa:** fica sem tassel e sem adicionais [F].
   - **Validação:** um teste de equivalência compara as regras e os preços atuais (cópia congelada como oráculo) com o motor novo, em todas as combinações do catálogo de teste e em amostras aleatórias. O mesmo é feito sobre o catálogo de produção restaurado no local.
2. **Pedidos antigos:**
   - não recebem instantâneo retroativo, porque ele registraria os nomes de hoje como se fossem os contratados (T5);
   - continuam exibidos pelas colunas antigas;
   - na produção, são 14 pedidos de teste, todos cancelados [F].
3. **Sacolas antigas (`localStorage`):**
   - as peças no formato antigo são convertidas pelo servidor e pela tela por meio das marcas `legado`;
   - continuam compráveis enquanto a configuração do produto não mudar;
   - se mudou e a peça não serve mais, a sacola aponta a peça e pede para montar de novo (D2).
4. **Repetição de compra:**
   - se todas as peças estão no formato antigo, o resumo é calculado na versão 1, exatamente como antes;
   - assim, uma compra gravada antes da publicação e repetida depois continua reconhecida como a mesma compra (A9).
5. **Regra implícita (A3):** sai no F2. Hoje não há opção sem vínculo [F].
6. **`products.option_ids` (A2):** deixa de ser lida e gravada no F3 e sai no F4. Os dados vêm de `product_options`.
7. **Reversão:**
   - a função de pedido aceita os dois formatos, então o app pode voltar à versão anterior sem mexer no banco;
   - a migration terá um script de reversão (`supabase/rollbacks/`), usado só com autorização;
   - reverter desfaz a configuração gravada depois; os pedidos com instantâneo ficam, porque o caminho de leitura antigo os ignora.

## 8. Etapas, dependências e prioridades

| Etapa | Conteúdo | Depende de | Tamanho |
|---|---|---|---|
| **F1. Banco** | Migration aditiva: `products.personalizacao` com o gatilho de validação e a configuração inicial; `order_items.personalizacao` com formato e imutabilidade; função de pedido nos dois formatos (soma, materiais ativos, estoque). Testes de banco e de concorrência | Aprovação desta proposta | Médio |
| **F2. Loja e pedidos** | Motor; montagem; preço; sacola (conversão); checkout (instantâneo, resumo v2); detalhes do pedido e acompanhamento; vitrine com "indisponível"; fim da regra implícita. Teste de equivalência e roteiros de navegador | F1 | Grande |
| **F3. Painel** | Editor com pré-visualização e cópia; gravação atômica `salvar_produto` (migration pequena); biblioteca (nome, preço, `cor_hex` com valores iniciais tirados do `COLOR_MAP`, tipo Material); fim do uso de `option_ids` | F2 | Grande |
| **F4. Limpeza** | Tirar o formato antigo da função de pedido; apagar `option_ids`; deixar de ler as constantes antigas | F3 publicada e um período sem sacolas antigas | Pequeno |

**Publicação**, no padrão do #65 e #66:
1. **F1 com F2:**
   - backup e restauração conferida;
   - migration antes do app, por script com trava ensaiado no local;
   - merge e deploy;
   - conferências sem escrita: cada produto mostra os mesmos campos de antes, e os preços simulados são iguais aos registrados antes da publicação;
   - linha de base e advisors.

   O comportamento visível é o de hoje, com uma diferença: as cores passam a ser um campo de 1 a 2, conforme a decisão D1.
2. **F3** depois, com a sua migration.
3. **F4** com autorização própria.

Cada passo em produção depende de autorização específica.

**Prioridade:**
- **[R]** F1 e F2 antes do README definitivo, que poderá apresentar a configuração como destaque técnico. F3 logo em seguida.
- **Diante das demais pendências do portfólio** (HIG-8, LAY-7, COE-40), quem decide é a Ana (D8).

## 9. Critérios de aceite

**Configuração (painel)**
1. Por produto, a administração cria, edita, reordena, desativa e remove campos de texto e de escolha, sem código.
2. Texto: obrigatório ou opcional, limite de 1 a 200 e preço quando preenchido (zero = gratuito).
3. Escolha: origem na biblioteca ou em lista própria; mínimo e máximo; preço por escolha (zero = gratuito); escolha ligada a material físico usa o estoque dele.
4. Um produto pode ficar sem nome, ter nome obrigatório com outro limite, ter de 1 a N cores, não ter glitter ou ter só alguns adicionais.
5. Um campo, ou uma escolha de lista própria, pode depender de um campo anterior, pelos quatro operadores.
6. Configuração inválida, contraditória ou circular é recusada, com a mensagem do problema, pelo painel **e** pelo banco. Nada é gravado em parte.
7. Duas edições simultâneas do mesmo produto: a segunda é recusada (EA009), e a primeira fica intacta.
8. Opções da biblioteca, escolhas de lista e campos podem ser ativados e desativados; nome, preço e cor das opções podem ser editados.

**Loja**

9. A montagem mostra só o aplicável ao produto e às escolhas feitas. O que deixa de ser aplicável é retirado, com aviso.
10. "Continuar" e "Adicionar à sacola" exigem os obrigatórios aplicáveis.
11. Escolha esgotada não pode ser selecionada; inativa não aparece.
12. O preço muda a cada escolha, com o detalhamento por campo, e é igual na tela, no servidor e na simulação.
13. O servidor recusa a peça que viole a configuração (campo desconhecido, não aplicável, obrigatório vazio, texto longo, escolha fora da lista, acima do máximo ou inativa) e recalcula o preço.
14. O banco recusa item cujo instantâneo não feche com o preço, ou que traga material inexistente, inativo ou sem estoque.

**Pedidos**

15. O pedido guarda o produto, os rótulos, os textos, as escolhas e os preços contratados. Mudar ou remover depois campos, opções, preços ou o nome do produto não altera o pedido nem o que o painel mostra dele.
16. A reserva e a devolução funcionam para materiais escolhidos em qualquer campo.

**Compatibilidade e modos**

17. Depois da migração, sem nenhuma ação da administração, cada produto tem os mesmos campos, regras e preços de antes (teste de equivalência).
18. Os pedidos antigos continuam exibidos como antes.
19. Peças antigas na sacola continuam compráveis enquanto o produto não muda; se a peça deixou de servir, a sacola indica qual rever.
20. A repetição de uma compra feita antes da publicação continua reconhecida.
21. Na demonstração, a simulação usa as mesmas regras e preços, nada é gravado e a trava continua recusando pedidos (EA008).

## 10. Plano de testes

| Camada | O que entra |
|---|---|
| Unidade (`pnpm test`) | Validador com os casos compartilhados; motor (visibilidade, obrigatoriedade, disponibilidade, poda, preço em centavos, contagem por caractere Unicode); conversão das peças antigas; resumo v1 e v2; instantâneo; **equivalência** com a cópia congelada das regras atuais |
| Banco (`pnpm test:db`, `supabase/tests/personalizacao.sql`) | Recusas do gatilho (ordem, ciclo, referência inexistente, NaN, limites, versão); configuração inicial equivalente aos vínculos; função de pedido nos dois formatos (soma, material inativo, estoque, imutabilidade do instantâneo); cancelamento devolvendo os materiais do instantâneo; `salvar_produto` (só administração, versão, tudo ou nada); trava da demonstração |
| Concorrência (`pnpm test:concorrencia`) | Salvar × salvar; compra × desativação de material; compra × ajuste de estoque |
| Navegador | `test:montagem` ampliado (obrigatório, condição, lista, preço, esgotado); `test:checkout` (instantâneo no pedido e no painel; mudança posterior não altera o pedido); sacola antiga injetada; `painel-personalizacao` novo (editor, recusas, conflito, pré-visualização, cópia); `test:demonstracao` e `test:hidratacao` |
| Regressão | Todas as suítes existentes: unidade, banco, corridas, compatibilidade e navegador |
| Produção (sem escrita) | Conferências da publicação; preços simulados iguais aos de antes; linha de base; advisors |

## 11. Decisões necessárias

**Da Ana (produto):**

| # | Decisão | Recomendação [R] |
|---|---|---|
| D1 | Cores: um campo "Cores" de 1 a N, em que a ordem define a 1ª e a 2ª cor, ou um campo por cor? A ordem importa na produção? | Um campo; a 1ª escolhida é a principal |
| D2 | Peça na sacola que deixou de servir depois de uma mudança na configuração | Recusar e indicar a peça para montar de novo, sem ajuste automático silencioso |
| D3 | Produto novo começa sem personalização ou com o padrão atual? | Sem personalização, com "copiar de outro produto" a um clique |
| D4 | Preço de uma opção da biblioteca igual em todos os produtos? | Sim. Preço diferente por produto, só pela lista própria |
| D5 | Mais de uma unidade do mesmo material na peça (ex.: 2 pingentes)? | Fora por enquanto |
| D6 | Texto livre: uma linha e qualquer caractere imprimível? | Sim. Restrições (só letras, várias linhas) depois, se o ateliê precisar |
| D7 | Que produtos configurar de forma diferente para mostrar na demonstração? É cadastro da Ana, depois do F3 | — |
| D8 | Prioridade do bloco F diante do README, HIG-8, LAY-7 e COE-40 | F1 e F2 antes do README |

**Dos revisores (técnica):**

| # | Confirmação |
|---|---|
| T1 | Documento `jsonb` por produto, em vez de tabelas normalizadas (§4) |
| T2 | Regras no servidor da aplicação; o banco confere formato, soma, materiais e estoque (§3.6) |
| T3 | Condições: uma por elemento, só sobre campo anterior, quatro operadores, sem E/OU |
| T4 | Remover a regra implícita (A3) no F2 e `option_ids` (A2) no F4 |
| T5 | Pedidos antigos sem instantâneo retroativo |
| T6 | Limites: 30 campos por produto, 100 escolhas por lista, 200 caracteres por texto, rótulos de até 60 |

## 12. Fora do escopo, de propósito

- **Regras:** E/OU entre condições; exclusões dentro do mesmo campo (modeladas como escolha única); fórmulas e preço condicional.
- **Escolhas:** quantidade por escolha; preço da biblioteca diferente por produto; modelos compartilhados entre produtos.
- **Campos:** tipos data, número, arquivo e imagem; texto em várias linhas; prévia visual da peça.
- **Estoque:** estoque ao vivo durante a montagem.
- **Já tratados em outros itens:** embalagem (COE-34, OPS-9); envio por produto (COE-13: a entrega é da compra); ativação de produto.

Cada um pode entrar depois sem refazer o modelo.

## 13. O que esta proposta pede

1. **Revisão e aprovação ou ajuste** da arquitetura (§3), das etapas (§8) e dos critérios (§9).
2. **As decisões D1 a D8** (Ana) e **as confirmações T1 a T6** (revisores).
3. **Autorizações separadas, quando chegar a hora:**
   - a implementação de cada etapa no local;
   - as migrations do F1 e do F3 em produção;
   - cada merge e publicação;
   - o F4.
