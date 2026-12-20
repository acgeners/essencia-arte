# Proposta: personalização configurável por produto (bloco F: RO-16 e RO-28)

> **Situação: aprovada em 2026-12-16, com os ajustes do §17**, que valem sobre o texto anterior quando houver diferença. Autorizada a implementação local do F1, do F2a e do F2b; publicação só com autorização própria.
> - **Aprovado:** as decisões de produto D1 a D8, pela Ana, e as confirmações técnicas T1 e T3 a T6, pelos revisores. A T2 foi aprovada conceitualmente: o servidor responde pelas regras, o banco pelas garantias de integridade.
> - **Esta versão:** registra as decisões (§1) e responde aos cinco pontos técnicos da revisão (§4). A arquitetura e as etapas foram ajustadas.
> - **Nada implementado:** nenhuma migration, nenhum código funcional e nada em produção. A implementação espera a revisão final.
> - **Base:** leitura do código, banco local (30 migrations, igual à produção) e consultas só de leitura na produção, apenas com contagens e sem dado pessoal.
>
> Marcação: **[F]** fato verificado · **[I]** inferência · **[R]** recomendação.

## 0. Resumo

**Arquitetura (mantida):**
- **Configuração:** um documento `jsonb` por produto, com campos de **texto** e de **escolha** sobre a biblioteca de opções que já existe (preço, estoque, ativação).
- **Condições:** só sobre campo anterior, sem ciclos por construção.
- **Regras:** um motor único, usado pela montagem, pelo servidor e pela pré-visualização.
- **Pedido:** cada item guarda um **instantâneo** imutável do que foi contratado.

**Ajustes desta versão (§4):**
1. **Versão única do catálogo** (§4.1). O banco confere se o catálogo usado na validação ainda é o atual e recusa a gravação se mudou. O servidor valida de novo e repete uma vez. Fecha uma janela de inconsistência que **já existe hoje** (A11) e não duplica as regras no banco.
2. **Índice de referências** (§4.2), mantido por gatilho, com chaves estrangeiras reais:
   - opção usada não se exclui;
   - opção usada numa condição não se desvincula;
   - tipo e "físico" ficam imutáveis.

   O estoque conta cada escolha, inclusive referências repetidas ao mesmo material.
3. **Todo o esquema no F1** (§4.3), inclusive `cor_hex` e a gravação do painel. A configuração inicial é **uniforme** e não cita ids de opções, de modo que o painel atual, até o F3, só mexe no que a loja já lê: produto, vínculos, opções e estoque.
4. **Leitores antes de escritores** (§4.4). O F2 é dividido em F2a (lê o instantâneo) e F2b (grava). Uma vez gravado um pedido com instantâneo, o app só volta até o F2a. Reversão do app, reversão da migration e recuperação de dados passam a ter regras próprias, e há histórico das configurações.
5. **Repetição de compras** (§4.5). [F] O que impede pedido duplicado é a linha da sacola, não o resumo. O resumo antigo é mantido para as sacolas antigas, e o novo não depende da configuração, então a repetição continua reconhecida.

Pedidas na revisão final: as confirmações C1 a C6 (§14).

## 1. Decisões aprovadas e o efeito no desenho

| # | Decisão | No desenho |
|---|---|---|
| D1 | Cores: campo único, mínimo e máximo configuráveis; a 1ª é a principal, preservando a ordem | Campo de escolha com `min` e `max`. A ordem das escolhas fica nas respostas e no instantâneo; a tela mostra "1ª cor (principal)" |
| D2 | Sacola desatualizada: indicar a peça e pedir revisão; nada muda em silêncio | O servidor devolve **qual** linha falhou, e a sacola marca "revise esta peça". Nenhuma escolha ou preço é ajustado sozinho |
| D3 | Produto novo começa sem personalização, com cópia de outro produto | No painel novo (F3). Exceção temporária, entre o F2 e o F3, para o painel atual: confirmação C5 |
| D4 | Preço padrão global na biblioteca; preço por produto via lista própria, sem duplicar material ou estoque | A escolha de lista aponta o **mesmo** material (mesmo estoque), com preço próprio |
| D5 | Uma unidade por escolha | Cada escolha ligada a material físico consome 1 unidade |
| D6 | Texto livre: uma linha, caracteres imprimíveis | Sem quebras de linha nem caracteres de controle; normalizado (NFC); limite por caractere Unicode |
| D7 | Produtos demonstrativos depois do painel | Cadastro da Ana, depois do F3 |
| D8 | Bloco F antes do acabamento visual e da documentação definitiva | Sequência do §10 |
| T1 | Documento `jsonb` por produto | Mantido |
| T2 | Regras no servidor; integridade no banco (conceitual) | O banco passa a garantir também a versão do catálogo, as referências e o estoque por escolha (§4) |
| T3 | Uma condição por elemento, só sobre campo anterior, quatro operadores | Mantido |
| T4 | Remover a regra implícita (A3) e `option_ids` (A2) | A regra implícita no F2b; `option_ids` deixa de ser usado no F3 e sai no F4 |
| T5 | Pedidos antigos sem instantâneo retroativo | Mantido |
| T6 | Limites: 30 campos, 100 escolhas por lista, 200 caracteres, rótulos de até 60 | Mantido |

## 2. O que existe hoje [F]

| Estrutura | O que faz | Aproveitamento |
|---|---|---|
| `options` (`type`, `price`, `is_tangible`, `is_active`) | Biblioteca de cores, glitters, cores de tassel, adicionais, embalagens e envios | Mantida: é a biblioteca das escolhas |
| `inventory` | Estoque (`quantity >= 0`, COE-37) | Mantido |
| `product_options` (chave primária produto + opção) | Opções da biblioteca que cada produto oferece | Mantida: define as escolhas dos campos de biblioteca |
| `products.option_ids` | Cópia dos vínculos em vetor | Divergente (A2) |
| `src/lib/montagem/regras.ts` | `opcaoDisponivel` (COE-35) e `escolhasIncompletas` (COE-39) | Vira o motor |
| `calculatePrice` / `problemaDaPeca` | Preço e validação da peça | Generalizados pelo motor |
| `create_order_from_cart` | Grava o pedido; trava, confere e baixa o estoque; registra a reserva | Recebe o instantâneo e a versão do catálogo |
| `cancelar_pedido` e `estoque_reservado` | Devolução por material (chave = id da opção) | Sem mudança |
| `order_items` (colunas fixas) e `order_item_extras` | Ids escolhidos, o nome e os preços | Lidos nos pedidos antigos |

Na produção [F]:
- **Catálogo:** 6 produtos e 37 opções (12 cores, 8 glitters, 6 cores de tassel, 5 adicionais, 2 embalagens e 4 envios). Só os adicionais e uma embalagem são físicos.
- **Pedidos:** 14, todos de teste e cancelados, com 15 itens.
- **Modo:** demonstração. Nenhum pedido é gravado (EA008).

### Achados

| # | Achado [F] | Evidência | Consequência |
|---|---|---|---|
| A1 | O preço de cor, glitter e cor do tassel é ignorado pelo cálculo, embora o painel deixe preenchê-lo | `calculate.ts:30,38`; `option-form.tsx:79`. Na produção, todos custam R$ 0 | Com a D4, toda escolha cobra o próprio preço (C4) |
| A2 | `products.option_ids` está vazio em 5 dos 6 produtos, que têm 37 vínculos cada; só a Placa coincide (25). A loja não o lê | Consulta só de leitura | Sai (T4) |
| A3 | Opção sem vínculo vale para todos os produtos | `step-customization.tsx:22-33`; `servidor.ts:131` | Sai (T4). Na produção não há opção sem vínculo |
| A4 | O pedido não guarda os nomes: o painel os busca na hora de exibir | `orders.ts:68-81` | Instantâneo (§5.7) |
| A5 | Salvar um produto são três gravações separadas, sem transação | `produtos/actions.ts:178-212` | `salvar_produto` (§5.8); até o F3, coberto pela versão do catálogo (§4.1) |
| A6 | O painel não edita nome nem preço de opção | `opcoes/actions.ts` | F3 |
| A7 | A cor da amostra está numa tabela do código, pelo nome | `src/lib/colors.ts` | `options.cor_hex` (§4.3) |
| A8 | A função de pedido não recalcula os preços. Só o servidor a chama (permissão `service_role`) | Função e permissões | Mantido; §4.1 |
| A9 | O resumo da compra é a versão 1 dos campos fixos | `servidor.ts:90` | §4.5 |
| A10 | A cor do tassel só aparece com o glitter ligado | Levantamento §3 | Migrada como está; a Ana corrige pelo painel |
| A11 | **Janela de inconsistência já existente:** o catálogo da validação são 7 consultas paralelas, cada uma na sua transação, sem retrato único; e a função de pedido grava os preços recebidos | `catalog.ts` (`getFullCatalog`); A8 | Uma mudança de preço, vínculo ou ativação entre a validação e a gravação passa para o pedido. §4.1 |
| A12 | O painel define tipo e "físico" de uma opção só na criação; depois, muda apenas `is_active` | `opcoes/actions.ts` (`createOption`, `toggleOptionActive`) | Torná-los imutáveis no banco não muda nada no uso atual (§4.2) |
| A13 | O pedido duplicado é impedido pela linha da sacola (`linha_hash` único e travas por linha), não pelo resumo. O resumo só separa "mesma compra" de "compra sobreposta" (EA001) | `create_order_from_cart` (passos 2a e 2b); `compra_existente` | §4.5 |

## 3. Avaliação crítica dos requisitos

| Requisito | Avaliação | No desenho |
|---|---|---|
| Nome, limite, cores, glitter e adicionais | São casos dos dois tipos de campo | Nome = texto; os demais = escolha de biblioteca |
| Dependências condicionais | Sem limite, viram um motor de regras | Uma condição por elemento, só sobre campo anterior, quatro operadores (T3) |
| Preços gratuitos ou pagos | Preço da biblioteca hoje ignorado fora dos adicionais (A1) | Preço por escolha e por texto preenchido (D4) |
| Estoque de materiais físicos | Já existe | 1 unidade por escolha (D5), contando referências repetidas (§4.2) |
| Ativação manual | Existe nas opções | Também em campos e escolhas de lista |
| Impedir esgotados | A montagem usa o estoque lido ao abrir a página | O banco continua sendo a autoridade (EA002); sem estoque ao vivo |
| Validar no servidor | Repetir as regras em SQL duplicaria o motor | Regras no servidor; o banco confere versão do catálogo, formato, soma, referências e estoque (T2, §4.1) |
| Preservar o contratado | Não atendido hoje para os nomes (A4) | Instantâneo |
| Não ampliar o escopo | A versão anterior propunha um selo "indisponível" na vitrine, que nenhum requisito pede | **Retirado.** O campo obrigatório sem escolha disponível mostra a mensagem na montagem e impede o avanço, como hoje (sem cores, a montagem não avança) |

## 4. Respostas à revisão técnica

### 4.1 Concorrência entre a validação e a criação do pedido

**Problema [F]:** a janela já existe (A11) e o bloco F a amplia, porque configuração, vínculos e preços passam a pesar mais na validação.
- **Leitura sem retrato único:** o servidor lê o catálogo em 7 consultas independentes.
- **Gravação parcial:** o painel salva em 3 passos (A5).
- **Preços sem conferência:** a função de pedido grava os preços sem compará-los.
- **O que já é seguro:** o estoque. A função trava as linhas e confere (EA002).

**Solução [R]: versão única do catálogo.**
1. **Contador:** uma tabela de uma linha, `catalogo_versao`. Gatilhos por comando em `products`, `options` e `product_options` somam 1 a cada mudança: configuração, preço, nome, vínculo, ativação e envio.
   - `inventory` **não** entra: muda a cada pedido e já é conferido sob trava.
2. **Leitura:** o servidor lê a versão **antes** do catálogo, na primeira consulta de `getFullCatalog`, e a devolve junto com ele.
   - Qualquer mudança gravada depois dessa leitura, inclusive durante ela, muda a versão.
3. **Envio:** a versão vai para a função de pedido como parâmetro novo com valor padrão (`p_catalogo_versao`), no padrão do `p_origem` da 39b.
4. **Conferência:** a função compara a versão **depois** de reconhecer uma repetição, que não depende do catálogo, e **antes** dos limites e do estoque. Ela lê a versão com `FOR SHARE`:
   - uma mudança de catálogo espera o pedido em andamento terminar, e o pedido espera a mudança;
   - nada muda entre a conferência e a gravação;
   - versão diferente: **EA010**, e nada é gravado.
5. **Resposta ao EA010:** o servidor relê o catálogo e valida de novo.
   - Se as peças continuam válidas e os valores iguais aos mostrados, repete **uma vez**, sem intervenção. É seguro, porque a idempotência vem das linhas (A13).
   - Senão, devolve "valores mudaram" ou indica a peça a revisar (D2).

**Por que não duplica o motor:** o banco compara um número; as regras continuam só no servidor. O que o banco garante é que **o catálogo usado na validação é o atual no momento da gravação**.

**Ordem das travas:** versão (compartilhada), depois estoque (por opção), igual em todo pedido. As mudanças de catálogo não travam estoque na mesma transação, então não há ciclo. O teste de concorrência confirma (§12).

**Chamadas sem a versão:** só o app anterior ao F2a. Ficam como hoje, sem conferência, e só ocorrem nos minutos entre a migration e o F2a, ou numa reversão abaixo do piso, que é proibida (§4.4).

**Alternativas:**
- *Versão por produto e por opção:* mais fina, mas exige travas em várias linhas e cria risco de impasse.
- *Repetir as regras no banco:* é a duplicação que a revisão pede para evitar.
- *Recomendada:* a versão global, porque o catálogo muda raramente e a repetição automática absorve as mudanças sem relação com a compra.

### 4.2 Integridade das referências

**Onde a configuração cita opções:**
- **Campo de biblioteca:** cita o tipo, sem id. As escolhas vêm dos vínculos do produto.
- **Escolha de lista:** cita o material (id de opção).
- **Condição sobre escolhas de um campo de biblioteca:** cita ids de opção, que precisam estar vinculadas ao produto.
- **Condição sobre lista ou campo:** cita ids internos do documento, conferidos pelo validador.

**Solução [R]: índice de referências derivado.** A tabela `personalizacao_referencias` (produto, opção, uso, campo) é reescrita por gatilho a cada gravação da configuração e não aceita escrita direta. As chaves estrangeiras reais são:
- opção → `options`, `ON DELETE RESTRICT`;
- (produto, opção) → `product_options`, `RESTRICT`, verificada no fim da transação (`DEFERRABLE`), só para as condições sobre escolhas da biblioteca;
- produto → `products`, `ON DELETE CASCADE`.

O próprio Postgres recusa, pelo painel, pelo SQL ou pelo `service_role`. O índice também permite ao painel dizer **onde** uma opção é usada.

| Evento na opção | Efeito |
|---|---|
| Nome, preço ou cor alterados | Permitido. A loja usa o novo valor; os pedidos guardam o contratado; a versão do catálogo muda |
| Tipo ou "físico" alterados | **Imutáveis depois da criação** (gatilho). Sem impacto no uso atual (A12). Evita uma condição apontar para escolha de outro tipo e reservas desencontradas |
| Removida | **Recusado** se a configuração a usa (23503; a mensagem do catálogo já trata esse código). Pedidos com instantâneo não impedem: o instantâneo é autossuficiente, e a devolução de material removido já é tratada (informar 0) |
| Desativada | Permitido, porque é o controle de disponibilidade. A escolha some, e uma condição sobre ela deixa de se cumprir. Num campo obrigatório que fica sem escolha disponível, a montagem avisa e não avança. Antes de desativar, o painel mostra onde a opção é usada |
| Desvinculada do produto | **Recusado** se a opção é usada numa condição daquele produto, venha do formulário do produto ou do da opção. Sem condição, a escolha some do campo, como hoje |

**Referências repetidas ao mesmo material:**
- **Registro:** cada escolha feita grava no instantâneo a opção que dá o estoque (`opcao`).
- **Necessidade:** é **`count(*)` por opção**, somando todos os campos e todos os itens, **sem `DISTINCT`**. É a mesma agregação que a função de pedido usa hoje [F].
- **Reserva e devolução:** a reserva grava a contagem, e a devolução vai até ela.
- **Validação:** uma escolha não se repete no mesmo campo. Escolhas diferentes com o mesmo material consomem uma unidade cada (D5).
- **Exemplo:** o adicional "Tassel" e uma escolha de lista ligada ao mesmo material, feitos na mesma peça, consomem 2 unidades.

### 4.3 Compatibilidade entre as etapas

**Todo o esquema entra no F1:**
- a configuração e a sua validação;
- o índice de referências e o histórico;
- a versão do catálogo;
- o instantâneo;
- `salvar_produto`;
- `cor_hex`;
- a imutabilidade de tipo e "físico".

O F2 e o F3 são só app, e não há migration entre eles.

**Configuração inicial uniforme:**
- todos os produtos recebem os mesmos 5 campos de biblioteca (Cores 1 a 2, Glitter, Cor do tassel condicionada ao glitter, Nome com 15 caracteres e R$ 2, Adicionais);
- **nenhum id de opção** é citado;
- o que cada produto oferece continua vindo de `product_options`, que o painel atual já gerencia;
- campo sem opção vinculada fica oculto, como hoje a seção vazia, e a Placa continua sem tassel e sem adicionais [F].

Produto criado sem configuração (painel atual ou SQL) recebe essa configuração por gatilho, até o F4 (C5).

| Ação do painel atual entre o F2 e o F3 | Efeito na loja | Diverge? |
|---|---|---|
| Criar produto | Configuração padrão; os vínculos gravados em seguida definem as escolhas | Não |
| Editar produto (dados, vínculos, `option_ids`) | A configuração não é tocada; os vínculos aparecem nos campos. Gravação parcial (A5) coberta pela versão do catálogo | Não |
| Vincular uma opção a produtos | Aparece ou some nos campos | Não. A configuração padrão não cita ids, então o índice não bloqueia nada |
| Criar opção | Aparece onde for vinculada. Um preço posto numa cor passa a ser cobrado | Mudança aprovada pela D4 (C4) |
| Ativar ou desativar opção | Disponibilidade | Não |
| Ajustar estoque | Disponibilidade (EA002 no banco) | Não |
| Excluir produto | Configuração, referências e histórico saem junto | Não |

**`cor_hex`:**
- é criada no F1, sem valor obrigatório e com formato conferido;
- é preenchida a partir do `COLOR_MAP` para os nomes atuais;
- o F2b desenha `cor_hex`, ou o `COLOR_MAP` pelo nome quando estiver vazia;
- o painel atual não preenche a coluna, então uma cor nova sai cinza, como hoje;
- o F3 passa a editá-la.

**Motor completo desde o F2b:** o F2b já entende texto, listas e condições. O F3 não muda formato nenhum, e voltar do F3 para o F2b é seguro.

### 4.4 Reversão segura

**Correção da versão anterior desta proposta:** ela dizia que o app anterior poderia voltar sem mexer no banco. **Não pode.**
- O app anterior ao bloco lê só as colunas fixas.
- Um pedido com instantâneo apareceria no painel sem cores, nome ou adicionais.
- O risco é produzir a peça errada.

**Solução [R]: leitores antes de escritores, com piso de reversão.**

1. **F2a (leitura):**
   - o painel (detalhe e lista) e o acompanhamento leem o instantâneo, quando existe;
   - o servidor envia a versão do catálogo;
   - a gravação continua no formato antigo;
   - nada muda para quem usa.
2. **F2b (gravação):** os pedidos passam a ter instantâneo.
3. **Piso:**
   - depois do primeiro pedido com instantâneo, o app só volta até o F2a;
   - a conferência é `count(*)` de `order_items` com `personalizacao`;
   - **na produção em demonstração, nenhum pedido é gravado, então o piso só sobe com uma reativação comercial** [F].
4. **Sem gravação dupla:** gravar também as colunas fixas criaria duas fontes para o mesmo pedido e o risco de reservar o estoque duas vezes. A leitura antes da escrita resolve a reversão sem isso.

| Tipo | Quando | Como | Limite |
|---|---|---|---|
| **Reversão da aplicação** | Defeito do app | A Ana volta o deployment na Vercel | Nunca abaixo do piso. O procedimento de publicação registra o piso vigente |
| **Reversão da migration** | Defeito do esquema antes do uso | Script em `supabase/rollbacks/`, com trava. Recusa se houver pedido com instantâneo, ou configuração própria ou editada (pelo conteúdo, em qualquer versão, ou histórico com edição) sem exportação prévia (§18.4) | Depois do uso, só correção para a frente |
| **Recuperação de dados** | Configuração errada salva, ou dado corrompido | **Configuração:** o histórico (`personalizacao_historico`, gravado por gatilho a cada versão) permite regravar uma versão anterior, que vira versão nova, sem restaurar o banco. **Banco:** backup completo antes do F1 e antes de cada publicação. **Pedido:** instantâneo imutável; corrigir exige procedimento próprio, com autorização e registro | — |

### 4.5 Repetição de compras e formatos do resumo

**Fatos:**
- [F] **O que impede o pedido duplicado** é a linha da sacola: `linha_hash` único e travas por linha (A13). Isso não depende do resumo, que só separa "a mesma compra" (devolve o pedido) de "compra sobreposta" (EA001 e "já comprado").
- [F] A compra cujo resultado ficou incerto é repetida com o **envio exato** guardado no aparelho (`compras-store`, campo `envio`).

**Regras:**
1. **Sem reescrita:** nem a tela nem o servidor reescrevem peças guardadas. A conversão das peças antigas acontece na memória e no servidor. Assim a repetição chega no mesmo formato da primeira tentativa.
2. **Formato do resumo:**
   - todas as peças no formato antigo: **versão 1, idêntica à de hoje** (função congelada);
   - senão, versão 2, com cada peça **no próprio formato** (campos antigos ou respostas). Não depende da configuração atual, então uma mudança na configuração entre as tentativas não altera o resumo.
3. **Repetição antes de tudo:** a busca pela repetição vem antes da validação e da conferência da versão do catálogo, como hoje. Mudanças no catálogo não impedem reconhecer uma repetição.
4. **Conversão restrita:**
   - usa só os campos marcados como `legado` e só as escolhas enviadas, com a mesma normalização da versão 1;
   - toda escolha convertida tem de pertencer ao campo atual;
   - se não pertencer, a peça é indicada para revisão (D2);
   - nunca associa a outro campo nem cria resposta.

**Resultado:** a mesma compra devolve o mesmo pedido; uma compra sobreposta mostra o pedido existente; em nenhuma combinação nasce um segundo pedido com a mesma linha. O §12 lista os testes.

## 5. Arquitetura

### 5.1 Visão geral

```
options + inventory (biblioteca)   product_options (oferta por produto)
        │                                   │
        ▼                                   ▼
products.personalizacao (jsonb) ── gatilho: valida; reescreve personalizacao_referencias
        │                                   (chaves reais); grava personalizacao_historico
        │   catalogo_versao  ◄── gatilhos em products, options, product_options
        ▼
src/lib/montagem/ (motor único) ── montagem, pré-visualização, servidor
        ▼
create_order_from_cart ── confere versão do catálogo (FOR SHARE), formato,
        │                  soma, materiais e estoque; grava
        ▼
order_items.personalizacao (instantâneo imutável)
```

### 5.2 Configuração de um produto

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
      "min": 0, "max": null, "ativo": true, "legado": "adicionais" }
  ]
}
```

Essa é a configuração inicial, a mesma para todos os produtos. Os ids reais são UUIDs.

**Campo de lista própria**, como o painel poderá criar. Exemplo:

```json
{ "id": "f-prof", "tipo": "escolha", "rotulo": "Profissão", "min": 1, "max": 1, "ativo": true,
  "origem": { "lista": [
    { "id": "e-1", "rotulo": "Professora", "preco": 0, "ativo": true },
    { "id": "e-2", "material": "<id de opção física>", "preco": 5.00, "ativo": true,
      "condicao": { "campo": "f-glitter", "operador": "vazio" } } ] } }
```

- **Texto:** `obrigatorio`, `limite` de 1 a 200 e `preco` cobrado se preenchido (D6).
- **Escolha de biblioteca:** as opções daquele tipo vinculadas ao produto.
- **Escolha de lista:** cada escolha tem rótulo, `material` opcional (com rótulo e preço vazios, usa os do material), `preco` (D4), `ativo` e `condicao`.
- **`min` e `max`:** `min` 0 é opcional; `max` nulo é sem limite. A ordem fica guardada (D1).
- **`legado`:** marca só os 5 campos iniciais e serve só para converter peças antigas (§4.5). O painel preserva a marca, mas não a cria.
- **`versao`:** sobe a cada gravação. Serve para a gravação concorrente (§5.8) e fica registrada no histórico e no instantâneo.

### 5.3 Condições

Formato: `{ campo, operador, escolhas? }`. Os operadores são `preenchido`, `vazio`, `inclui` e `nao_inclui`.
- **Onde:** em campos e em escolhas de lista. A condição só aponta para um campo **anterior**.
- **Fora de aplicação:** fica oculto e não é obrigatório. Uma resposta que deixa de se aplicar é retirada, com aviso.
- **Esgotado e inativo:** o esgotado aparece desabilitado; o inativo fica oculto.

### 5.4 Preço

- **Cálculo:** base + texto preenchido + Σ das escolhas, em centavos inteiros, no motor. É o mesmo na tela, no servidor e na simulação.
- **Constantes:** `PERSONALIZATION_FEE` e `DEFAULT_NAME_CHAR_LIMIT` passam a ser valores do campo "Nome" da configuração inicial.

### 5.5 Estoque e disponibilidade

- **Consumo:** 1 unidade por escolha com material físico (D5), contando as repetições (§4.2).
- **Regras mantidas:** `opcaoDisponivel`, a trava, a baixa, a reserva e a devolução.

### 5.6 Onde cada regra é conferida

| Camada | Confere |
|---|---|
| **Painel** | O mesmo que o banco, com a mensagem no campo. Avisos que não bloqueiam: campo obrigatório sem escolha disponível agora; condição sobre escolha inativa; opção sem vínculo num campo |
| **Banco: gatilho de `products`** | Formato e limites (T6); ids únicos; condição só sobre campo anterior, com escolhas daquele campo; materiais existentes e de tipo permitido (não envio nem embalagem); `versao` de 1 em 1. Reescreve o índice de referências e o histórico |
| **Banco: chaves do índice** | Opção usada não se exclui; opção de condição não se desvincula |
| **Banco: gatilho de `options`** | Tipo e "físico" imutáveis |
| **Motor** (montagem e servidor) | Aplicabilidade, obrigatoriedade, limites, quantidades, disponibilidade e preço |
| **Servidor** | O motor contra o catálogo e a configuração atuais, com a versão lida antes. Recusa o que viola a configuração e monta o instantâneo |
| **Banco: função de pedido** | Versão do catálogo; formato do instantâneo; soma dos preços igual ao preço do item; materiais existentes; estoque por contagem |

O validador da aplicação e a função do banco executam os mesmos casos de configuração, guardados em arquivos JSON compartilhados.

### 5.7 Instantâneo no pedido

`order_items.personalizacao` é gravado só pela criação do pedido e é imutável depois, como `linha_hash`:

```json
{ "v": 1, "config_versao": 4, "catalogo_versao": 118,
  "produto": { "nome": "Caneta Nome", "preco_base": 12.00 },
  "campos": [
    { "id": "f-nome", "rotulo": "Nome personalizado", "tipo": "texto", "texto": "Maria", "preco": 2.00 },
    { "id": "f-cores", "rotulo": "Cores", "tipo": "escolha",
      "escolhas": [ { "id": "<opção>", "rotulo": "Rosa", "opcao": "<opção>", "preco": 0 } ] } ] }
```

- **Colunas antigas:** os pedidos novos não as preenchem, nem a `order_item_extras` (§4.4).
- **Reserva:** é calculada pelos `opcao` do instantâneo.
- **`track_order`:** a função do acompanhamento passa a usar o nome do produto guardado no instantâneo, quando existe. A mudança é no banco, no F1.

### 5.8 Gravação no painel e histórico

`salvar_produto(p_produto, p_versao_esperada, p_dados)` grava numa transação:
- os dados do produto;
- a configuração;
- os vínculos.

Ela é exclusiva da administração. Se a versão gravada não for a esperada, nada é gravado (**EA009**), e o histórico guarda cada versão da configuração.

Ela fica no F1, mas só o painel do F3 a usa.

## 6. Alternativas consideradas

| Tema | Alternativa | Avaliação |
|---|---|---|
| Modelo | Colunas fixas no produto | Não cobre campos novos nem condições |
| Modelo | Tabelas normalizadas | Viável, com mais tabelas, políticas e gatilhos entre linhas para o mesmo resultado (T1) |
| Modelo | Motor de regras genérico | Contraria a orientação da etapa |
| Concorrência | Repetir as regras no banco | Duplica o motor (rejeitada na revisão) |
| Concorrência | Versão por produto e por opção | Mais fina; mais travas e risco de impasse |
| Concorrência | **Versão global do catálogo** | Recomendada (§4.1) |
| Referências | Gatilho que procura dentro do `jsonb` ao excluir ou desvincular | Funciona, mas cada regra vira código. Sem "onde é usada" |
| Referências | **Índice derivado com chaves reais** | Recomendada (§4.2) |
| Reversão | Gravar também as colunas antigas | Duas fontes por pedido; risco de reserva dobrada |
| Reversão | **Leitores antes de escritores, com piso** | Recomendada (§4.4) |

## 7. Funcionamento

### 7.1 Painel (F3)

**Produto › Personalização:** lista ordenada de campos com o resumo de cada um.
- **Adicionar campo:** texto ou escolha.
- **Condição:** só sobre campos anteriores. Mover um campo para antes daquele de que depende, ou remover um campo usado numa condição, é recusado com o nome do dependente.
- **Pré-visualização:** o mesmo componente da loja, com o preço.
- **Copiar:** "copiar de outro produto".
- **Produto novo:** começa vazio (D3).
- **Salvar:** um envio, tudo ou nada.

**Biblioteca:**
- edição de nome, preço e cor;
- tipo **Material**, para as listas;
- "onde é usada" (índice), mostrado antes de desativar ou desvincular.

O tipo e o "físico" continuam definidos só na criação.

### 7.2 Montagem (F2b)

- **Campos:** os aplicáveis, na ordem. As cores aparecem como amostras (`cor_hex`, ou o `COLOR_MAP` pelo nome); as demais escolhas, como botões, ou lista suspensa a partir de 12. O texto tem contador.
- **Avanço:** "Continuar" e "Adicionar à sacola" exigem os obrigatórios aplicáveis.
- **Preço:** atualizado a cada escolha, com o detalhamento por campo.
- **Sacola:** indica a peça a revisar (D2).

**Mudanças de apresentação**, com regras e preços iguais aos de hoje (C1):
- as cores passam a ser um campo de 1 a 2 (D1);
- o glitter vira uma escolha opcional, com "sem glitter", em vez de chave liga/desliga;
- o nome vira um campo opcional, sem chave;
- os adicionais ficam visíveis quando o produto os tem.

### 7.3 Modos

- **Demonstrativo:** `simularCompra` usa o mesmo motor e nada grava. A trava recusa pedidos (EA008) em qualquer formato. O painel é mostrado por capturas e na execução local.
- **Comercial:** como descrito.

## 8. Impactos

| Área | Impacto |
|---|---|
| Montagem | Desenhada a partir da configuração (F2b). Os rascunhos da aba passam à versão 4, e os antigos são descartados, como na versão 3 |
| Preço | Pelo motor; cobra o preço de toda escolha (C4) |
| Sacola | Peças antigas convertidas na memória, sem reescrita (§4.5); peça a revisar indicada |
| Checkout | Versão do catálogo (F2a); validação pelo motor, instantâneo e resumo v1/v2 (F2b); uma repetição automática no EA010 |
| Função de pedido | Dois formatos; versão do catálogo; soma; materiais; estoque por contagem |
| Estoque e cancelamento | Sem mudança de regra |
| Detalhes do pedido e acompanhamento | Leem o instantâneo (F2a; `track_order` no F1) |
| WhatsApp | Sem impacto [F]: as mensagens listam o nome e o preço da peça, não a personalização |
| Painel atual (até o F3) | Sem mudança de código; coerente por construção (§4.3) |
| Anonimização | Os textos do instantâneo podem ter dados pessoais. Uma operação futura como a do RV-42 precisa incluí-los |
| Backup e restauração | `backup:completo` leva os objetos novos [I]. A conferência de restauração ganha a verificação dos gatilhos de validação e de referências |
| Tipos | `src/types/database.ts` regenerado |

## 9. Migração dos dados

1. **Configuração:** os 6 produtos recebem a configuração uniforme (§4.3). Equivalência provada por:
   - teste das regras e preços antigos (cópia congelada) contra o motor, em todas as combinações do catálogo de teste e em amostras;
   - o mesmo sobre o catálogo de produção restaurado no local.
2. **Pedidos antigos:** sem instantâneo retroativo (T5); lidos pelas colunas antigas. Na produção, os 14 de teste.
3. **Sacolas e compras guardadas no aparelho:** convertidas na memória (§4.5).
4. **`cor_hex`:** preenchida a partir do `COLOR_MAP` para os nomes existentes.
5. **Regra implícita (A3):** sai no F2b. **`option_ids` (A2):** sai do código no F3 e da tabela no F4.

## 10. Etapas, dependências e publicação

| Etapa | Conteúdo | Depende de | Tamanho |
|---|---|---|---|
| **F1. Banco** | Uma migration aditiva com todo o esquema (§4.3), mais o script de reversão com trava. Testes de banco, de concorrência e de compatibilidade (o app atual contra o esquema novo) | Revisão final | Médio a grande |
| **F2a. Leitura** | Painel e acompanhamento leem o instantâneo; o servidor envia a versão do catálogo. Nenhuma mudança visível | F1 | Pequeno |
| **F2b. Motor e gravação** | Motor, montagem, preço, sacola, checkout, instantâneo, resumo v2, repetição no EA010, peça a revisar, fim da regra implícita | F2a publicado | Grande |
| **F3. Painel** (só app) | Editor, pré-visualização, cópia, biblioteca, `salvar_produto`, "onde é usada", fim do uso de `option_ids` | F2b | Grande |
| **F4. Limpeza** | Fim do formato antigo na função de pedido, de `option_ids`, da configuração padrão automática e do recurso ao `COLOR_MAP`. **Dividido em F4a (catálogo) e F4b (pedido) na reavaliação de 2026-12-20 (§18.9)** | F3 publicado; piso no F2a ou acima; sem sacolas antigas (revistos no §18.9) | F4a pequeno; F4b médio, pela migração dos testes |

**Publicação do F1, F2a e F2b**, no mesmo dia, em sequência:
1. Backup completo, restauração conferida e linha de base.
2. Migration por script com trava, ensaiado no local com controles negativos.
3. Deploy do F2a e conferência: leitura, versão do catálogo, loja igual.
4. Deploy do F2b e conferências sem escrita:
   - cada produto mostra os mesmos campos;
   - os preços simulados são iguais aos registrados antes;
   - nenhuma regressão nas conferências existentes.
5. Registro do piso de reversão.

Cada escrita em produção tem autorização própria. O F3 é publicado depois; o F4, com autorização própria.

**Prioridade (D8):** o bloco F inteiro antes do acabamento visual e da documentação definitiva.

## 11. Critérios de aceite

**Configuração**
1. Por produto, a administração cria, edita, reordena, desativa e remove campos de texto e de escolha, sem código.
2. Texto: obrigatório ou opcional, limite de 1 a 200, uma linha, caracteres imprimíveis e preço quando preenchido.
3. Escolha: biblioteca ou lista própria; mínimo e máximo; preço por escolha; escolha de lista com preço próprio usa o mesmo material e o mesmo estoque.
4. Cores: um campo com mínimo e máximo, em que a 1ª escolhida é a principal, e a ordem é preservada até o pedido.
5. Condições sobre campos anteriores, pelos quatro operadores.
6. Configuração inválida, contraditória ou circular é recusada pelo painel **e** pelo banco; nada é gravado em parte.
7. Gravações concorrentes do mesmo produto: a segunda é recusada (EA009), e a primeira fica intacta.
8. Opção usada na configuração não pode ser excluída; usada numa condição, não pode ser desvinculada daquele produto. Tipo e "físico" ficam imutáveis. Desativar é permitido, com aviso de onde é usada.
9. Produto novo começa vazio, e copiar de outro produto funciona.

**Loja**

10. Mostra só o aplicável. O que deixa de se aplicar é retirado, com aviso.
11. Os obrigatórios aplicáveis são exigidos.
12. Esgotado não se escolhe; inativo não aparece.
13. O preço se atualiza a cada escolha e é igual na tela, no servidor e na simulação.
14. O servidor recusa a peça que viola a configuração e indica qual peça da sacola revisar, sem ajustar nada.

**Pedidos e concorrência**

15. Uma mudança no catálogo entre a validação e a gravação nunca produz pedido com dados antigos. O banco recusa (EA010), e o servidor valida de novo: se nada mudou para a compra, grava; se mudou, informa.
16. O pedido guarda o contratado; mudanças posteriores não o alteram, nem o que o painel mostra dele.
17. Referências repetidas ao mesmo material reservam e devolvem a quantidade certa; faltando estoque, nada é gravado (EA002).
18. O banco recusa um instantâneo cuja soma não feche com o preço, ou que traga material inexistente.

**Compatibilidade, reversão e repetição**

19. Depois da migração, sem nenhuma ação da administração, cada produto tem os mesmos campos, regras e preços de antes. As diferenças são só as de apresentação aprovadas (C1).
20. Até o F3, nenhuma ação do painel atual faz a configuração, os vínculos e a loja divergirem (roteiros do painel atual rodando sobre F1 e F2).
21. Com o F2a no ar, os pedidos com instantâneo aparecem completos. O script de reversão da migration recusa quando existe pedido com instantâneo.
22. A repetição de uma compra enviada antes da publicação devolve o mesmo pedido. Sacolas mistas têm resumo determinístico. Nenhuma combinação grava um segundo pedido com a mesma linha.
23. Na demonstração: mesmas regras e preços na simulação, nada gravado, trava ativa.

## 12. Plano de testes

| Camada | O que entra |
|---|---|
| Unidade | Validador, com os casos compartilhados; motor (visibilidade, obrigatoriedade, disponibilidade, poda, preço em centavos, Unicode, ordem das cores); conversão restrita das peças antigas; resumo v1 (igual ao congelado) e v2 (independente da configuração); instantâneo; **equivalência** |
| Banco (`personalizacao.sql`) | Gatilhos (formato, ordem, ciclo, tipo de material, versão); índice e chaves (excluir, desvincular, cascata do produto); imutabilidade de tipo e "físico"; versão do catálogo (cada tabela soma; estoque não soma); função de pedido nos dois formatos (EA010, soma, material, estoque por contagem com repetições, imutabilidade do instantâneo); cancelamento com repetições; `salvar_produto` (só administração, EA009, tudo ou nada); histórico; trava da demonstração; script de reversão recusando com instantâneo |
| Concorrência | Mudança de preço, vínculo ou ativação entre a validação e a gravação (pausa controlada), com EA010 e repetição; salvar × pedido × ajuste de estoque em laço, sem impasse; salvar × salvar |
| Compatibilidade | O app atual (sem versão, formato antigo) grava contra o esquema do F1; o F2a lê pedidos do F2b |
| Navegador | `test:montagem` ampliado; `test:checkout` (instantâneo no painel; mudança posterior não altera); compra incerta guardada antes e repetida depois; sacola antiga e peça a revisar; roteiros do painel atual sobre F1+F2 (`test:catalogo`); `painel-personalizacao` novo; `test:demonstracao` e `test:hidratacao` |
| Regressão | Todas as suítes existentes |
| Produção (sem escrita) | Conferências da publicação; preços simulados iguais aos de antes; linha de base; advisors |

## 13. Riscos e limitações remanescentes

- **Versão global:** uma mudança em outro produto durante uma compra também causa o EA010. A repetição automática absorve isso. Duas mudanças seguidas podem levar à mensagem "valores mudaram" sem mudança real para aquela compra (raro).
- **Regras só no servidor:** um defeito no motor pode aceitar uma resposta indevida. O banco garante versão, formato, soma, referências e estoque, mas não as regras. Mitigação: casos compartilhados, equivalência e testes de navegador.
- **Chamadas sem versão:** possíveis nos minutos entre a migration e o F2a, como hoje.
- **Piso de reversão:** a partir do primeiro pedido com instantâneo, voltar o app abaixo do F2a é proibido. A regra é do procedimento: a Vercel não a impede.
- **Validação na produção:** em demonstração, a gravação de pedidos com instantâneo só é exercitada no local.
- **Dados pessoais no instantâneo:** os textos livres entram na conta de uma anonimização futura.
- **Tamanho:** é o maior bloco do portfólio. A divisão em F1, F2a, F2b, F3 e F4 limita o risco de cada publicação.

## 14. Confirmações pedidas na revisão final

| # | Confirmação |
|---|---|
| C1 | Mudanças de apresentação da montagem no F2b, com regras e preços iguais (§7.2) |
| C2 | Versão global do catálogo, com uma repetição automática (§4.1) |
| C3 | Divisão F2a/F2b e o piso de reversão (§4.4) |
| C4 | Cobrança do preço da biblioteca para cor, glitter e cor do tassel a partir do F2b. É consequência da D4; hoje todos estão em R$ 0, então nada muda até a Ana definir um preço |
| C5 | Produto criado pelo painel atual entre o F2 e o F3 recebe a configuração padrão, como exceção temporária à D3 (§4.3) |
| C6 | Histórico de configurações (tabela nova), para recuperar uma versão sem restaurar o banco (§4.4) |

## 15. Fora do escopo, de propósito

- **Regras:** E/OU entre condições; exclusões no mesmo campo (viram escolha única); fórmulas e preço condicional.
- **Escolhas:** mais de uma unidade por escolha (D5); modelos compartilhados entre produtos.
- **Campos:** tipos data, número e arquivo; texto em várias linhas (D6); prévia visual da peça.
- **Loja:** estoque ao vivo na montagem; selo "indisponível" na vitrine.
- **Já tratados em outros itens:** embalagem (COE-34, OPS-9); envio por produto (COE-13); ativação de produto.

## 16. O que esta proposta pede

1. **Revisão final** dos ajustes (§4), das etapas (§10), dos critérios (§11) e dos testes (§12).
2. **As confirmações C1 a C6.**
3. **Autorizações separadas, quando chegar a hora:**
   - o merge desta proposta;
   - a implementação local de cada etapa;
   - a migration do F1 em produção;
   - cada merge e publicação;
   - o F4.

## 17. Ajustes da aprovação (2026-12-16)

Aprovados a arquitetura e as confirmações C1 a C6, com os ajustes abaixo, incorporados à implementação.

1. **Gravação atômica já no F2a.**
   - **Lacuna apontada pela revisão:** a versão do catálogo não impede que o servidor leia um estado intermediário **já gravado** pelos passos separados do painel atual (A5).
   - **Ajuste:** `salvar_produto` (produto e vínculos) e `vincular_opcao` (os vínculos de uma opção) entram no F2a, usados pela interface atual do painel, que não muda.
   - **Fora:** a criação de opção continua em dois passos, porque o estado intermediário (opção física ainda sem linha de estoque) é só "indisponível" e nunca aceita nada indevido.
2. **Ordem das travas, inclusive as de gatilhos e chaves estrangeiras.**
   - **Mudanças do catálogo:** a versão sobe por gatilhos `BEFORE` por comando. A trava exclusiva da versão vem **antes** de qualquer trava de linha do catálogo, e `salvar_produto` e `vincular_opcao` a pegam primeiro.
   - **Pedido:** a função de pedido pega a trava compartilhada da versão **antes** das travas `FOR KEY SHARE` que as chaves estrangeiras de `order_items` põem em `products` e `options`. Depois vêm as do estoque.
   - **Sem ciclo:** `UPDATE` comum (`FOR NO KEY UPDATE`) não conflita com `FOR KEY SHARE`, e excluir um produto passa antes pela versão.
   - **Teste:** um teste de concorrência em laço procura impasses (40P01).
3. **Chaves diferidas:** `RESTRICT` não pode ser diferido no PostgreSQL. A chave (produto, opção) → `product_options` usa `NO ACTION DEFERRABLE INITIALLY DEFERRED`; a chave para `options` usa `NO ACTION`.
4. **Permissões**, no padrão das migrations atuais:
   - **Tabelas novas:** RLS ligado e `REVOKE ALL` de `PUBLIC`, `anon`, `authenticated` e `service_role`.
   - **Leitura:** a versão do catálogo é lida por todos; as referências e o histórico, só pela administração.
   - **Escrita:** só pelos gatilhos e pelas funções `SECURITY DEFINER` com `search_path` vazio. `salvar_produto` e `vincular_opcao` conferem `is_admin()`.
   - **Advisors:** devem continuar iguais.
5. **Piso de reversão pelos formatos em uso**, e não só pelos pedidos:

| Situação nos dados | Piso do app |
|---|---|
| Configurações só na forma inicial (pelo conteúdo, em qualquer versão) e nenhum pedido com instantâneo | Qualquer versão |
| Algum pedido com instantâneo | F2a |
| Alguma configuração diferente da inicial, criada já assim (como o F3 fará) ou editada | F2b, porque versões sem o motor ignorariam campos e regras |
| Depois do F4 | A versão publicada com o F4 (sem caminho antigo nem `option_ids`) |

   - **Função de apoio:** `piso_de_reversao()`, só para a administração, calcula o piso a partir dos dados, e o procedimento de publicação a consulta antes de qualquer reversão.
   - **Formato da configuração:** o documento leva `"formato": 1`. O motor trata um formato desconhecido como produto indisponível e nunca o interpreta pela metade.
6. **Confirmação de preços em toda finalização.**
   - **[F] Hoje:** o servidor já compara, em **toda** finalização, os valores calculados com os exibidos ao cliente, mas só os totais (subtotal, frete, total e entrada).
   - **Ajuste:** o envio passa a levar o preço **de cada peça** exibido, comparado peça a peça. Envio sem esses preços, como o de uma sacola antiga, recebe "valores mudaram" e é confirmado de novo.
   - **Depois do EA010:** a comparação é sempre com o que o cliente viu, nunca com a primeira leitura do servidor. Uma mudança de preço anterior à leitura inicial também é mostrada ao cliente.

## 18. Implementação e publicação (F1, F2a e F2b em produção desde 2026-12-17)

### 18.1 F1: banco (PR próprio)

**O que entrou:**
- **Migration** `supabase/migrations/20261222000000_personalizacao.sql`, com todo o esquema do §4.3 e os ajustes do §17.
- **Reversão** `supabase/rollbacks/20261222000000_personalizacao_down.sql`, com as travas do §4.4.
- **Validador do app** `src/lib/montagem/configuracao.ts`, espelho de `personalizacao_problemas`. O app ainda não o usa; a montagem passa a usá-lo no F2b.

**Testes:**
- **Banco:** `supabase/tests/personalizacao.sql`, com 57 verificações (69 depois da revisão, §18.4).
- **Concorrência:** `tests/concorrencia/personalizacao.mjs`, com 5 corridas, entre elas um laço de 12 rodadas em ordem aleatória, sem impasse.
- **Paridade:** `tests/compat/personalizacao-paridade.mjs`, que roda os 99 casos compartilhados de `tests/fixtures/personalizacao/casos.mjs` e 600 variações aleatórias de semente fixa (também com 5.000) no banco e no app, com os mesmos códigos e o mesmo tamanho.
- **Reversão:** `tests/compat/personalizacao-reversao.mjs`, com 5 verificações (6 depois da revisão, §18.4).
- **Unidade:** `tests/unit/personalizacao-configuracao.test.ts`, com 103 casos.

**Defeitos achados pelos próprios testes e corrigidos antes do commit:**
1. As funções auxiliares devolviam NULL para valor ausente. Um `IF NOT NULL` não dispara, e um CHECK com NULL **passa**: um instantâneo sem `produto` seria aceito. Agora elas devolvem `false`, e as conversões ficam protegidas por CASE, porque o AND do Postgres não garante a ordem de avaliação.
2. O gatilho de guarda dos itens só disparava com `linha_hash` na lista do UPDATE, e o instantâneo podia ser alterado. Agora dispara também com `personalizacao`.
3. O piso de reversão aceitava qualquer papel numa conexão `postgres`. Agora confere o papel da requisição.

**Ajustes em testes existentes:**
- **Tipo e "físico" imutáveis:** `supabase/tests/pedidos.sql` alternava o "físico" de uma opção. Agora confere a recusa (EA011) e desliga a guarda só na transação desfeita, para manter a prova de que a devolução não depende dela. `tests/e2e/montagem.mjs` cria uma cor física só para o teste.
- **Testes históricos do item 38 e do 39b:** eles revertem e reaplicam a própria camada. Agora tiram o F1 antes e o recolocam depois (`tests/helpers/camada-personalizacao.mjs`).
- **Contagem de parâmetros:** a função de pedido passou de 18 para 19.

**Tipos do banco:** `src/types/database.ts` é regenerado no F2a.
- O arquivo atual já estava desatualizado: faltam tabelas de etapas anteriores.
- Regenerado agora, ele exigiria `personalizacao` na inserção direta de produto, que só sai com o `salvar_produto` do F2a.

### 18.2 F2a: leitura do instantâneo, versão do catálogo e gravação atômica (PR próprio, sobre o F1)

Nenhuma mudança visível na loja. O que muda:
- **Versão do catálogo (§4.1):** `lerCatalogo` lê a versão antes do catálogo, e o servidor a envia na criação do pedido. No EA010, o servidor relê o catálogo e valida de novo, sempre contra o que o cliente viu:
  - se nada mudou para a compra, tenta uma vez mais;
  - se mudou, devolve "valores mudaram";
  - num segundo EA010 seguido, recusa sem gravar.
- **Preço de cada peça (§17.6):** a sacola envia o preço de cada peça como a tela mostra, e o servidor compara peça a peça, além dos totais. Um envio sem esses preços, de antes, recebe "valores mudaram".
- **Painel e acompanhamento:** o detalhe e a lista de pedidos leem o instantâneo (`src/lib/pedidos/itens.ts`); os pedidos antigos continuam pelas colunas de antes. O acompanhamento já usa o nome contratado desde o F1.
- **Gravação atômica (§17.1):**
  - o formulário de produto passa a usar `salvar_produto`, com a interface igual;
  - o da opção, `vincular_opcao`;
  - as embalagens de um formulário antigo são ignoradas pelo banco, nem criadas nem apagadas, como antes (COE-34).
- **Mensagens novas do painel:** EA009, EA011, opção em uso na personalização, vínculo inexistente e item não encontrado.
- **Tipos:** `src/types/database.ts` regenerado, só o esquema `public`.

**Testes:**
- **Unidade:** 450/450. Inclui EA010 com nova tentativa ou com "valores mudaram", segundo EA010, preços que se compensam no total, envio sem preço por peça, as especificações contratadas e a guarda contra separadores de linha Unicode literais.
- **Navegador, app do F2a:** as 12 suítes comuns, a demonstração (16/16) e o roteiro novo `test:instantaneo` (5/5), que mostra o contratado no detalhe, na lista e no acompanhamento mesmo depois de renomear o produto e o material, mudar o preço e a configuração.
- **`test:catalogo`:** 15/15 com a gravação atômica.

### 18.3 F2b: motor e gravação do instantâneo (PR próprio, sobre o F2a)

**Motor e peças:**
- **Motor** (`src/lib/montagem/motor.ts`): aplicabilidade campo a campo, com as condições sobre as respostas já podadas; problemas; preço em centavos; instantâneo.
- **Ponte com o catálogo** (`peca.ts`): avalia uma peça nova ou de antes.
- **Conversão das peças de antes** (`legado.ts`): na memória, sem reescrever nada, com as regras de antes (COE-23, COE-24 e COE-39).
- **Resumo da compra** (`src/lib/checkout/conteudo.ts`): versão 1 idêntica à de antes, para envios só com peças de antes; versão 2 sem depender da configuração.

**Catálogo:**
- uma lista única da biblioteca (com tipo, estoque, `cor_hex` e vínculos) e a configuração de cada produto;
- sem a regra implícita (T4): opção sem vínculo não aparece.

**Montagem:**
- os campos vêm da configuração (`campos-personalizacao.tsx`);
- cores como amostras numeradas na ordem (D1);
- escolha única opcional com "Sem ...";
- lista suspensa a partir de 12 escolhas;
- texto com contador por caractere Unicode, cortado no limite;
- o que deixa de se aplicar é retirado, com aviso;
- "Continuar" exige o que o motor exige e diz o que falta.

**Rascunhos:** os da aba passam à versão 4.

**Sacola:**
- as peças de antes ficam como estão e são convertidas na memória;
- a peça recusada pelo servidor é indicada com "Revisar esta peça" (D2);
- a revisão de uma peça antiga converte as escolhas na montagem.

**Checkout:**
- o servidor valida pelo motor (estrito) e envia o instantâneo;
- sem a versão do catálogo, recusa sem gravar.

**Diferença de comportamento, admitida e coberta por teste:** antes, a mesma cor como principal e 2ª passava no servidor (a tela não deixava). Agora a escolha repetida é recusada.

**Testes:**
- **Unidade:** 465/465.
  - **Equivalência:** mais de 20 mil combinações do catálogo de teste, com as regras e os preços de antes (cópia congelada) contra o caminho novo. Aceita, recusa e cobra igual, salvo a diferença admitida.
  - **Motor:** condições em cascata, obrigatórios, texto por caractere Unicode, repetidas, esgotadas, modo estrito, preço exato (0,1 + 0,2), instantâneo com a ordem das cores e o material repetido.
  - **Resumo da compra:** versão 1 igual à cópia congelada de antes; versão 2 independente da configuração e determinística em sacola mista.
- **Navegador:**
  - `test:montagem` reescrito (9/9), com o produto da configuração inicial e um produto de teste com lista obrigatória, texto condicionado e escolha paga;
  - `test:checkout` passa a conferir o instantâneo gravado de uma peça de antes;
  - as demais suítes ficam como estão: elas injetam peças no formato de antes e provam a conversão.

### 18.4 Revisão dos PRs #71 a #73 (2026-12-16)

Os três achados da revisão procedem. Foram corrigidos nos PRs de cada etapa, com testes que falham sem a correção.

**1. Campo obrigatório sem opções (motor, PR #73).**
- **[F] Problema:** o motor só considerava aplicável a escolha com ao menos uma opção. Sem vínculo, com todas as opções inativas ou com a lista toda desativada, a obrigatoriedade sumia. Também contrariava o §4.2 ("num campo obrigatório que fica sem escolha disponível, a montagem avisa e não avança") e o comportamento de antes, em que o servidor sempre exigia a cor principal (COE-24).
- **Correção:** três casos distintos:
  - oculto por configuração ou condição: não se aplica;
  - opcional sem opções: oculto, como a seção vazia de antes;
  - obrigatório sem opções: aparece, diz que não há opção (`sem_opcao`) e impede a conclusão, na montagem e no servidor.
- **Mínimo maior que o disponível:** também fica pendente, por exemplo quando há uma só opção com estoque e o mínimo é 2.
- **Testes:**
  - unidade, para ausência de vínculos, desativação de todas as opções, falta de estoque e disponíveis abaixo do mínimo;
  - equivalência com um produto sem vínculos: sem a correção, peças sem cor eram aceitas nele, e antes eram recusadas;
  - navegador: lista toda inativa e campo de cores sem vínculo.

**2. Materiais ativos no banco (função de pedido, PR #71).**
- **[F] Problema:** a função conferia só a existência dos materiais do instantâneo. Além disso, a conferência vinha **antes** do reconhecimento da repetição (2b). A nova tentativa automática de uma chamada já gravada, cuja resposta se perdeu, seria recusada se o material tivesse sido excluído nesse meio-tempo. Isso foi reproduzido no banco local com a migration anterior.
- **Correção:**
  - a conferência passou para depois da repetição e da trava da versão do catálogo (2b'');
  - exige material existente e **ativo**, como a loja o lê (`is_active = true`); dica `material_indisponivel`.
- **Pedidos já gravados:** continuam reconhecidos, qualquer que seja o estado atual dos materiais. O CHECK do instantâneo não depende do catálogo.
- **[F] Alcance:** com a versão conferida, o app já não ofereceria material inativo. A conferência fecha a chamada direta e um eventual defeito do app.
- **Produto:** não tem "ativo" (a loja mostra todos), e a chave estrangeira do item garante que existe.

**3. Piso de reversão pelo conteúdo (PR #71).**
- **[F] Problema:** o piso contava como "alterada" só a configuração com versão acima de 1. Um produto criado já com outra configuração, na versão 1, não era reconhecido. O F3 fará isso, e `salvar_produto` já aceita uma configuração na criação.
- **Correção:**
  - `personalizacao_modelo(ids)`: a configuração inicial com os ids dados, base de `personalizacao_padrao()`;
  - `personalizacao_e_inicial(doc)`: diz se a configuração é a inicial, com os próprios ids, em qualquer versão;
  - o piso conta `configuracoes_proprias` por essa comparação;
  - na comparação, a ordem das chaves e a escrita dos números (2 e 2.00) não contam; um texto de ajuda conta.
- **Reversão do F1:** recusa, sem a declaração de exportação, configuração própria (pelo conteúdo) ou histórico com edição.
- **Condição para publicar o F3 e o F4:** uma mudança no formato aceito pelo banco (`personalizacao_problemas`) ou no instantâneo atualiza `piso_de_reversao` e o seu teste no mesmo PR. O modelo da configuração inicial não muda.

### 18.5 Publicação do F1, F2a e F2b (2026-12-17)

Autorizada na etapa "Autorização de publicação de F1, F2a e F2b", depois da revisão do §18.4. Nenhuma divergência material; nenhuma condição de interrupção ocorreu. Horários em UTC. Nenhum pedido foi criado e nenhum pagamento foi testado.

1. **Leitura (transação somente leitura, 02:48):**
   - 30 migrations, a última `20261221000000`, sem o F1;
   - `create_order_from_cart` `2f72de44…` (39b, 18 parâmetros), `order_items_linha_guard` `845cc7bf…` e `track_order` `51d4f162…`;
   - nomes livres;
   - 14 pedidos, todos cancelados, com 15 itens;
   - 6 produtos, todos com cor ativa;
   - nenhuma opção sem vínculo;
   - nenhuma cor, glitter ou cor de tassel com preço: a C4 não muda nenhum preço atual.
2. **Backup completo** `completo-producao-2026-12-17-02-48-20-9cc4`: 49 tabelas, 424 linhas e 19 arquivos do Storage conferidos; restauração da estrutura 19/19.
3. **Linha de base** `linha-de-base-2026-12-17-02-52-00`, igual à de depois da anonimização (`2026-12-16-01-58-20`). Advisors registrados.
4. **Ensaio local**, com o banco no estado da produção (30 migrations):
   - script de aplicação: trava de pré-condições, a migration lida do commit revisado `bc463d0` (md5 do arquivo `ffda8910…`) e o registro no histórico, numa transação;
   - aplicou em 80 ms;
   - a segunda execução foi recusada pela trava;
   - controle negativo: com o acompanhamento alterado, recusada sem mudar nada.
5. **Aplicação em produção às 02:55:08** (HTTP 201, 891 ms): 31 migrations.
   - **Estrutura igual à do ensaio:** 21 funções (md5, `SECURITY DEFINER`, configurações e permissões), 8 gatilhos ativos, 3 tabelas (RLS e permissões), 3 colunas, 14 restrições e 3 políticas; o histórico guarda o md5 do arquivo.
   - **Dados:** os 6 produtos na configuração inicial (versão 1), com o histórico; nenhuma referência; versão do catálogo 3; cor da amostra em 12 de 12 cores e 6 de 6 cores de tassel; piso "qualquer".
   - **Linha de base:** só o previsto (objetos novos, as três funções substituídas e, nos dados, `products`, `options` e a coluna nova de `order_items`). Pedidos, clientes e as demais tabelas não mudaram.
   - **Advisors:** três avisos novos de função `SECURITY DEFINER` executável por usuário logado (`salvar_produto`, `vincular_opcao` e `piso_de_reversao`, que conferem a administração por dentro) e dois índices ainda não usados (as referências começam vazias). Nenhum aviso novo para visitante.
6. **#71 (F1):** squash `6628841` às 02:56:23, árvore idêntica à revisada (`bc463d0`); deploy às 02:56:46. Conferência na produção sem escrita: 6/6.
7. **#72 (F2a):**
   - base trocada para a `main`, e a `main` trazida ao ramo com a estratégia `ours` (`cc2cd1e`): árvore idêntica à revisada (`56d42b4`), só os arquivos do F2a no PR, verificações verdes;
   - squash `197a7eb` às 02:59:29, árvore idêntica à revisada; deploy às 02:59:59;
   - conferência 6/6: a loja igual e a mesma sacola antiga com o mesmo total; o visitante lê a versão do catálogo e não o histórico (42501); linha de base sem mudança.
8. **Equivalência sobre o catálogo da produção** (lido como a loja o lê, antes do F2b): 1.080.352 combinações nos 6 produtos; 407.400 aceitas antes e agora, todas com o mesmo preço; nenhuma diferença fora da admitida (11.640 com a mesma cor como principal e 2ª).
9. **#73 (F2b):** o mesmo caminho do F2a (`040f5d6`, árvore idêntica à revisada `77262fb`; verificações verdes); squash `209cb19` às 03:03:29; deploy às 03:04:05.
10. **Conferência final na produção, sem escrita** (12/12). A guarda de rede deixa passar só ações de leitura e a simulação da compra, e nenhum POST ao Supabase:
    - cada produto mostra os campos de antes, pelos vínculos;
    - sem cor, a montagem não avança; a cor do tassel só aparece com glitter, e nunca na Placa;
    - preço do painel igual às regras de antes: R$ 16,50 nas canetas, no chaveiro e na letra (base, nome e adicional); R$ 47,00 na Placa;
    - sacola no formato antigo, com uma peça de cada produto e os preços de antes (R$ 129,50): convertida sem peça a revisar e simulada sem "novos valores", no computador e no celular;
    - peça nova: da montagem à simulação, gravada na sacola no formato novo;
    - proteções da demonstração: dados de exemplo travados, código `DEMO-`, nenhum PIX, acompanhamento fictício, cadastro desativado, só a administração entra.
11. **Banco depois do F2b (03:10):**
    - linha de base sem mudança desde a aplicação; advisors iguais aos de depois do F1;
    - 14 pedidos cancelados e 15 itens, nenhum com instantâneo;
    - função de pedido `65531637…` (19 parâmetros).

**Piso de reversão vigente (03:10): "qualquer".** Nenhuma configuração própria e nenhum pedido com instantâneo: na demonstração nada é gravado. O app pode voltar a qualquer versão sobre o esquema do F1. Antes de qualquer reversão, consultar `piso_de_reversao()`. A reversão da migration segue o §4.4.

**A Ana confere no painel publicado** (sem login de administração, isto não foi conferido aqui):
- lista e detalhe de pedidos, que leem o instantâneo e, sem ele, as colunas antigas;
- edição de produto e de vínculos de opção, que agora gravam numa transação (`salvar_produto` e `vincular_opcao`). Gravar um produto sobe a versão do catálogo; a configuração e o histórico só mudam quando a configuração muda.

### 18.6 F3: painel da personalização (local; PR próprio)

**O que entrou:**
- **Editor por produto** (`/admin/produtos/<id>/personalizacao`), aberto pelo botão "Personalização" na lista de produtos:
  - lista ordenada de campos, cada um com o resumo e a edição;
  - campos de texto (obrigatório, limite e preço) e de escolha (de uma lista própria ou da biblioteca, com mínimo e máximo);
  - condições nos campos e nas opções de lista, só sobre campos anteriores, com os quatro operadores;
  - ativar e desativar campos e opções;
  - preço por opção; materiais nas opções de lista;
  - "Copiar de outro produto";
  - "Salvar", tudo ou nada; "Descartar".
- **Validação enquanto se edita:** a mesma do banco (`configuracao.ts`), com mensagens no campo e na opção, para quem não é técnico. O banco confere de novo ao gravar.
- **Recusas com o nome do dependente** (`src/lib/montagem/editor.ts`):
  - mover um campo para antes daquele de que depende;
  - remover um campo ou uma opção usados numa condição;
  - desmarcar uma opção citada numa condição;
  - trocar a origem de um campo citado.
- **Avisos que não bloqueiam (§5.6):**
  - campo sem opção marcada: obrigatório não deixa concluir a peça, opcional some da loja;
  - menos opções disponíveis que o mínimo;
  - condição que cita opção desativada.
- **Pré-visualização:** o mesmo componente e o mesmo motor da loja, sobre o rascunho, com o preço e o que falta.
- **Biblioteca (Opções):**
  - edição de nome, preço e cor da amostra; o tipo e o "físico" continuam fixos (EA011);
  - tipo **Material**, para as listas;
  - "Onde é usada": pelos vínculos e pelo índice do banco;
  - aviso antes de desativar uma opção em uso.
- **Produto novo começa vazio (D3)** e o formulário segue para o editor. A exceção C5 acaba para o painel; o gatilho continua dando a configuração inicial a quem cria produto sem ela (SQL), até o F4.

**Decisões técnicas tomadas na implementação** (reversíveis, só no app):
1. **Gravação concorrente em qualquer tela.**
   - **[F] Problema:** `salvar_produto` regrava todos os dados do produto e só recusa a segunda gravação (EA009) quando a versão da configuração mudou. Três telas gravam o mesmo produto: o formulário, os vínculos da opção e o editor. Sem ajuste, uma gravação desfaria a outra sem aviso.
   - **Ajuste:**
     - toda gravação de produto sobe a versão da configuração e passa a versão que a tela leu;
     - os vínculos vão como diferença;
     - cada tipo de opção é editado num lugar só: envio no formulário do produto; cores, glitters, cores do tassel, adicionais e materiais na Personalização.
   - Na primeira versão, a mescla dos vínculos era feita no app. A revisão mostrou que isso não bastava, e ela passou para o banco (§18.7).
   - **Efeito colateral:** o histórico ganha uma versão a cada gravação do produto, mesmo sem mudança na configuração.
2. **Cópia:**
   - ids novos para os campos e as opções de lista, com as condições remapeadas;
   - as opções da biblioteca e as marcas `legado` ficam;
   - nos tipos usados pelos campos copiados, os vínculos passam a ser os do produto de origem, então o que as condições citam continua vinculado.
3. **Colunas na montagem:** os botões de escolha única passaram a seguir a largura do espaço (consulta de contêiner), e não a da janela, para caber na prévia. A loja fica igual nas larguras medidas (390, 640, 768, 1024 e 1366 px); entre 610 e 639 px de janela, passa a 4 colunas onde elas já cabem.
4. **Texto corrigido:** a tela de vínculos de uma opção ainda dizia "sem produto marcado, aparece em todos" e "Global (Todos)", o que deixou de valer no F2b (T4).

**Compatibilidade e reversão (§18.4):**
- o F3 não muda o formato aceito pelo banco nem o instantâneo, e o piso não muda de regra. A migration da §18.7 só troca funções;
- publicado, a primeira configuração editada leva o piso a F2b (já previsto na §17.5).

**Testes:**
- **Unidade:**
  - `personalizacao-editor.test.ts` (14): criação, dependências, cópia, mensagens, avisos, vínculos e prévia;
  - `personalizacao-painel.test.ts` (8): gravação do editor e edição de opções;
  - os testes do formulário do produto em `montagem.test.ts` foram atualizados.
- **Navegador:**
  - `test:personalizacao` (12), nos dois modos;
  - `test:catalogo` adaptado: o produto novo segue para o editor.

**Limitações:**
- **Vínculos por produto:** as opções marcadas valem para todos os campos do mesmo tipo do produto (o modelo é por produto). Para conjuntos diferentes por campo, use uma lista própria com materiais.
- **Página de opções:** "Vincular produtos" de uma opção não sobe a versão dos produtos. Desde a §18.7, as duas telas gravam diferenças aplicadas no banco, e nada se perde.
- **Exclusão de opção:** o painel não exclui opções (não foi pedido). O banco continua recusando a exclusão de opção em uso.
- **`option_ids`:** a função do banco continua preenchendo; a coluna sai no F4.

**Capturas da interface** (banco local, dados de teste): `docs/capturas/f3/`. Mostram o editor, a validação, a prévia, a lista com material, "onde é usada", a edição de opção, o conflito, o produto novo vazio, a cópia, o celular, a biblioteca e a lista de produtos.

### 18.7 Revisão do PR #75 (2026-12-17): gravações sem perda

**1. Concorrência dos vínculos.**
- **[F] Procede, e era maior que o apontado.**
  - O app lia os vínculos, mesclava as mudanças da tela e mandava o conjunto pronto, e entre a leitura e a gravação outra tela podia ser desfeita.
  - Pior: a página de opções gravava o conjunto inteiro de produtos de uma opção, montado com o que ela carregou. Aberta há algum tempo, desfazia o que o editor gravou depois, sem janela nenhuma.
  - O controle negativo das corridas reproduz a perda.
- **Solução** (migration `20261223000000_painel_personalizacao`, só funções):
  - **Diferença aplicada no banco.** As três telas mandam só o que marcaram e desmarcaram em relação ao que leram. O banco aplica a diferença sob a trava exclusiva da versão do catálogo, que todas já pegam primeiro.
    - Mudanças em pares diferentes se somam.
    - No mesmo par, vale a última, como numa fila.
    - Não há versionamento novo.
  - **`salvar_produto`, com a mesma assinatura:**
    - `vinculos_adicionar` e `vinculos_remover`;
    - na edição, muda só o que foi enviado (o editor não manda nome nem preço);
    - toda edição sobe a versão da configuração pelo próprio banco, e com `p_versao_esperada` a segunda de duas gravações concorrentes é recusada (EA009) em qualquer tela, sem leitura prévia no app;
    - o modo antigo (`vinculos`, o conjunto inteiro) continua aceito para o app publicado antes do F3.
  - **`alterar_vinculos_da_opcao(p_opcao, p_adicionar, p_remover)`** para a página de opções. `vincular_opcao` fica para o app anterior ao F3.
  - **F4:** o modo antigo de `salvar_produto` e `vincular_opcao` saem.
- **O que deixou de existir no app:** a leitura prévia do produto, a mescla dos vínculos e o envio da configuração pelo formulário do produto.

**2. Salvamento do editor.**
- **[F] Procede:**
  - o que se digitava durante a gravação se perdia, porque a página remontava o editor ao mudar a versão;
  - uma falha de comunicação deixava o botão preso em "Salvando...". O mesmo valia para os formulários do produto e de opção.
- **Solução:**
  - durante a gravação, a área de edição fica desabilitada (campos, inclusão, remoção, ordem) e também "Copiar" e "Descartar". A prévia continua utilizável;
  - o editor não remonta: passa a partir do produto como ficou no banco, que a gravação devolve, inclusive com o que outras telas gravaram;
  - falha de comunicação ou demora (prazo de 30 s): a tela destrava, com o rascunho intacto e o aviso de conferir o que ficou gravado. Se a gravação tiver acontecido, a próxima tentativa recebe "alterado em outra tela" e nada é aplicado duas vezes;
  - os formulários do produto e de opção, e os vínculos de opção, também destravam numa falha.

**Publicação:**
- a migration `20261223000000` vai antes do app do F3;
- o app publicado hoje (F2b) continua funcionando com ela, pelo modo antigo;
- reversão: primeiro o app, depois a migration (`supabase/rollbacks/20261223000000_painel_personalizacao_down.sql`, que volta a `salvar_produto` do F1);
- a reversão do F1 agora recusa enquanto o F3 estiver aplicado.

**Testes:**
- **Banco:** `supabase/tests/painel.sql` (12): diferença, edição parcial, versão, modo antigo, entradas inválidas, condição protegida nas duas telas, produto novo e permissões. Dois testes do F1 foram atualizados para a regra de que toda edição sobe a versão. Total: 436/436.
- **Concorrência:** `tests/concorrencia/painel.mjs` (6), com sessões reais:
  - controle negativo do jeito antigo;
  - editor × página de opções, nas duas ordens;
  - remoções simultâneas;
  - o mesmo par, marcar × desmarcar;
  - formulário × editor com a mesma versão (EA009);
  - laço de 10 rodadas com 6 sessões e edição do nome, conferindo par a par.
- **Compatibilidade:**
  - `tests/compat/painel-reversao.mjs` (4): reversão e reaplicação idênticas, e o app anterior gravando nos dois estados;
  - o auxiliar de camadas tira e recoloca F3 e F1 na ordem certa;
  - a reversão do F1: 7/7.
- **Unidade:** 498/498 (diferença e prazo; ações sem leitura prévia).
- **Navegador:** `test:personalizacao` 15/15 nos dois modos, com três cenários novos:
  - vínculo pela página de opções com o editor aberto e por uma página desatualizada;
  - gravação lenta com a edição travada;
  - falha de comunicação.
- **Correção num roteiro existente:** em `test:catalogo`, a leitura da página do produto excluído às vezes pegava a tela de carregamento (reproduzido em 1 de 12; com espera, 12 de 12). O roteiro passou a esperar o texto: 6 rodadas seguidas com 15/15.

**Capturas:** `docs/capturas/f3/15-salvando-travado.jpg` e `16-falha-de-comunicacao.jpg`.

### 18.8 Publicação do F3 (2026-12-17)

Autorizada na etapa "Autorização de publicação do F3", depois da revisão do PR #75 e da validação administrativa da versão anterior pela Ana. Nenhuma divergência; nenhuma condição de interrupção. Horários em UTC. Nenhum pedido criado.

1. **Leitura (somente leitura, 05:58):**
   - 31 migrations, a última do F1; o F3 ausente;
   - `salvar_produto` do F1 (`08d1971f…`) e `vincular_opcao` (`2354071a…`);
   - 6 produtos na configuração inicial (versão 1), com os vínculos de antes (37 em cinco, 25 na Placa); a Caneta Angel com as 12 cores;
   - 14 pedidos cancelados; piso "qualquer".
2. **Efeito das alterações da Ana** (comparado com a linha de base anterior):
   - os vínculos estão idênticos: a remoção e a reposição da cor Verde se compensaram;
   - mudaram só a versão do catálogo (de 3 para 20) e `products`: as funções do F1 recalcularam `option_ids` dos produtos ligados à Verde. A coluna agora acompanha os vínculos em todos, quando antes estava vazia em 5 de 6 (A2). Preços, prazos e imagens não mudaram.
3. **Backup** `completo-producao-2026-12-17-05-58-57-eab9`: 52 tabelas e 433 linhas conferidas; restauração da estrutura 19/19. Linha de base `linha-de-base-2026-12-17-06-02-23`. Advisors registrados.
4. **Ensaio local** (banco no estado da produção, 31 migrations):
   - script com trava; migration lida do commit revisado `67f61fa` (md5 do arquivo `3d9ba277…`);
   - aplicou em 34 ms;
   - a segunda execução foi recusada;
   - controle negativo (`salvar_produto` alterada): recusado, nada mudou.
5. **Aplicação em produção às 06:04:21** (HTTP 201, 357 ms): 32 migrations.
   - **Estrutura igual à do ensaio:** `salvar_produto` `db138c0a…`; `alterar_vinculos_da_opcao` só para usuários logados, com a verificação de administração dentro; o histórico guarda o md5 do arquivo.
   - **Linha de base:** só o registro da migration, a função trocada e a nova, com as permissões. Nenhum dado mudou.
   - **Advisors:** um aviso novo de função `SECURITY DEFINER` executável por usuário logado (a nova); nenhum para visitante.
6. **Merge do #75:** squash `7d393d0` às 06:04:49, árvore idêntica à revisada (`67f61fa`), verificações verdes. Deploy às 06:05:23.
7. **Conferências sem escrita** (12/12), com a guarda de rede (só leituras e a simulação; nada de POST ao Supabase):
   - os 6 produtos com os campos e os preços de antes;
   - sacola antiga convertida e simulada sem "novos valores" (R$ 129,50), no computador e no celular;
   - peça nova da montagem à simulação;
   - proteções da demonstração intactas.
8. **Banco depois do deploy (06:06):**
   - linha de base sem mudança;
   - 6 produtos na configuração inicial; 210 vínculos; estoque intacto (151 unidades em 5 linhas); 14 pedidos cancelados, nenhum com instantâneo;
   - o painel novo e os demais redirecionam quem não está logado para o login.

**Piso de reversão vigente (06:06): "qualquer".** Na primeira configuração editada pelo painel (ou num produto criado com outra configuração), ele passa a F2b. Reversão: primeiro o app, depois a migration do F3; a do F1 recusa enquanto o F3 estiver aplicado.

**Validação funcional pela Ana** (falta; sem login de administração, não foi feita aqui): o roteiro está no relatório da publicação.

### 18.9 F4a: limpeza do catálogo (local; PR próprio)

Autorizado na etapa de início do F4 (2026-12-20), com a reavaliação prévia do escopo, dos pré-requisitos e do impacto nas ondas 3 e 4 (`docs/MELHORIAS-PAINEL.md`).

**1. O F4 foi dividido em dois.**
- **[F] O fim do formato antigo na função de pedido não é "pequeno"** (tamanho previsto no §10):
  - a função de pedido e o app publicado não dependem dele, porque o app manda o instantâneo desde o F2b e converte a sacola antiga (`legado.ts`);
  - mas cerca de 35 arquivos de teste e de apoio criam pedidos, e a maior parte no formato antigo (`extras`, sem `personalizacao`):
    - as suítes do banco `checkout`, `pedidos`, `devolucao`, `financeiro`, `fluxos`, `limites`, `rls` e `demonstracao`;
    - a concorrência e a compatibilidade (`postgrest-*`);
    - os roteiros de navegador;
    - `tests/helpers/compra-sql.mjs`;
    - `scripts/backup-restaurar-local.mjs`.
  - Os testes de compatibilidade das camadas anteriores (38, 39b e 39c) chamam a função das versões de antes do bloco F, que só aceitam o formato antigo. Eles precisam de um desenho próprio, e não de uma troca mecânica.
- **[F] O que é do catálogo independe do pedido** e cabe numa migration pequena: `option_ids`, os modos antigos de `salvar_produto` e `vincular_opcao`, a configuração padrão automática e o recurso ao `COLOR_MAP`.
- **Divisão:**
  - **F4a (este):** o catálogo;
  - **F4b (proposto, depende de alinhamento):** a função de pedido só com o instantâneo e a migração dos testes. Aprovado em seguida, antes da onda 3 (§18.10).

**2. Pré-requisitos revistos.**
- **"F3 publicado":**
  - [F] o F3 está em produção desde 2026-12-17 (#75);
  - [F] o app publicado (#78, `main` `92b5a45`) não usa `option_ids`, `vincular_opcao` nem o modo antigo (`git grep` na `main`). Ele usa o `COLOR_MAP` só quando falta a cor da amostra, e nenhuma cor de produção está sem ela.
- **"Piso no F2a ou acima":**
  - com o F4a, o piso passa a ser o **F3**, pela estrutura;
  - o motivo: o app anterior ao F3 grava vínculos pelo modo antigo e por `vincular_opcao`;
  - para voltar a um app anterior ao F3, é preciso reverter esta migration antes.
- **"Sem sacolas antigas":**
  - [I] não é verificável, porque as sacolas ficam no navegador de cada cliente;
  - também não é necessário: o F4a não mexe no pedido; no F4b, a conversão continua no app.
- **Cores:** [F] na produção (leitura de 2026-12-20), as 18 cores e cores do tassel têm `cor_hex`. A regra nova não recusaria nenhuma linha. Se houvesse alguma sem a cor, a migration falharia inteira, sem aplicar nada.

**3. Migration `20261224000000_limpeza_catalogo`.**
- **`salvar_produto`:**
  - mesma assinatura e permissões;
  - sem o modo antigo: `vinculos` (o conjunto inteiro) é recusado com `22023` e a dica `modo_antigo`;
  - ficam `vinculos_adicionar` e `vinculos_remover`.
- **`alterar_vinculos_da_opcao`:** não mantém mais `option_ids`.
- **`vincular_opcao`:** sai.
- **`products.option_ids`:** sai (A2, T4). Os vínculos ficam só em `product_options`.
- **Sem a configuração padrão automática (C5):** produto sem configuração é recusado (`23502`, dica `sem_personalizacao`). O painel manda a configuração dele desde o F3.
- **Cor da amostra obrigatória:** nas cores e cores do tassel (`options_cor_obrigatoria`).
- **`piso_de_reversao()`:**
  - ganha `piso_pelos_dados` (qualquer, F2a ou F2b, como antes) e `piso_pela_estrutura` ("F3");
  - `piso` vale "F3".

**4. App.**
- **Fim do `COLOR_MAP`:**
  - `src/lib/colors.ts` guarda só a cor neutra de quem não tem amostra;
  - a loja e o painel desenham a amostra só pela `cor_hex`;
  - `ColorSwatchGroup`, que estava sem uso, saiu.
- **Cadastro de cor:**
  - a cor da amostra é obrigatória: o campo exige `#RRGGBB`, e o servidor recusa a cor vazia;
  - a recusa do banco tem mensagem própria, e não "fora do permitido". Isso protege também o painel publicado se a migration vier antes do app.
- **Tipos:** `src/types/database.ts` foi regenerado, sem `option_ids` e sem `vincular_opcao`.

**5. Reversão.**
- **`supabase/rollbacks/20261224000000_limpeza_catalogo_down.sql`:**
  - roda numa transação, com as tabelas travadas;
  - recoloca `option_ids`, recalculada dos vínculos, e tira a regra da cor;
  - devolve os corpos exatos das funções do F3 e do F1.
  - Nada se perde: `option_ids` é derivada.
  - O app do F3 ou posterior funciona nos dois estados.
- **Reversão do F3:** passa a recusar enquanto o F4a estiver aplicado.
- **Testes de compatibilidade:** os do F1 e do F3 tiram o F4a antes e o recolocam no fim.

**6. Ordem de publicação proposta.**
1. **O app primeiro.** O app do F4a funciona com o esquema de antes: não usa nada do que a migration tira e já exige a amostra.
2. **A migration depois.**
- Na ordem inversa, criar uma cor sem amostra pelo painel publicado seria recusado com "Algum valor está fora do permitido", sem nada gravado.

**7. Impacto nas ondas 3 e 4.**
- **Onda 3 (arquivamento e rascunho):**
  - mexe em `products`, em `salvar_produto` (criar como rascunho e publicar), nas leituras públicas e na função de pedido (recusar produto não publicado);
  - com o F4a, `salvar_produto` tem um modo só, e a criação sempre traz a configuração, sem gatilho preenchendo por fora;
  - [I] a recusa de produto não publicado entra na parte comum da função de pedido, a leitura do produto, e não depende do formato. O F4b não bloqueia a onda 3;
  - mas os dois reescrevem a mesma função, então precisam vir em sequência, nunca em paralelo.
- **Onda 4 (personalização por categoria):**
  - o fim da configuração padrão automática evita duas fontes de padrão (o gatilho e a categoria);
  - o fim de `option_ids` faz a propagação dos vínculos tocar só `product_options`;
  - a regra `sem_personalizacao` garante que nenhum produto nasça sem configuração quando a D3 revista entrar.

**8. Testes (local, banco recriado com as 33 migrations).**
- **Banco:** `test:db` 441/441. Inclui:
  - o modo antigo recusado e a mesma mudança pela diferença;
  - produto sem configuração recusado;
  - a configuração vazia (D3) aceita, na criação e ao esvaziar um produto;
  - `vincular_opcao` e `option_ids` ausentes;
  - a regra da cor;
  - o piso pelos dados e pela estrutura.
- **Concorrência:** 53 de 53 corridas. No painel, o controle negativo é o conjunto inteiro dos vínculos recusado, com o vínculo intacto.
- **Compatibilidade:**
  - 39b 6/6, 38 15/15, 39c-1 12/12, 39c-2a 9/9 e 39c-2b 9/9;
  - paridade 699/699;
  - reversões do F1 7/7, do F3 4/4 e do F4a 5/5;
  - a do F4a compara cada função revertida com o corpo de origem (md5) e com as permissões de antes, confere a definição original da coluna e reaplica com a estrutura idêntica;
  - a reconstrução dos vínculos também é conferida pelo comportamento, inclusive com vínculos mudados durante o F4a: a lista é a esperada, as funções do F3 não a mudam ao gravar, e a `vincular_opcao` do F1, que acha os produtos por ela, desvincula certo;
  - controle negativo: sem a reconstrução, o item falha (lista vazia, 6 produtos divergentes).
- **Unidade:** 513/513. `tsc` sem erros. Lint sem achados nos arquivos alterados; os 6 erros que restam já estão na `main`, em arquivos fora deste PR.
- **Navegador, modo comum:**
  - catálogo 15/15 e personalização 16/16. Item novo: a cor sem amostra é barrada no navegador e, sem a trava dele, recusada pelo servidor com mensagem clara, sem nada criado;
  - janelas 18/18, melhorias 7/7, montagem 10/10, instantâneo 5/5 e checkout 21/21;
  - vitrine 4/4, conta 7/7, painel 7/7, revisão 11/11 e limites 11/11;
  - devolução 8/8, pagamentos 8/8 e fluxos 10/10;
  - demonstração com a trava do banco 4/4.
- **Navegador, modo demonstração:** demonstração 16/16, janelas 18/18, melhorias 7/7, montagem 10/10 e personalização 16/16. Hidratação 13/13 (dois builds de produção).

**9. Limitações.**
- **Produto criado por SQL sem configuração** passa a ser recusado (antes recebia a inicial). Os testes e os scripts de apoio foram ajustados. Quem inserir produto à mão tem de mandar a configuração, por exemplo `personalizacao_padrao()`, só para a administração do banco.
- **Uma cor sem amostra cadastrada pelo painel publicado,** entre a migration e o deploy, seria recusada com mensagem genérica. A ordem proposta (§6) evita isso.
- **Na reversão,** `option_ids` volta no fim da tabela, e não na posição original. Nenhum leitor depende da ordem das colunas.
- **Não verificado aqui:** a produção. Nada foi publicado nem aplicado; a publicação do F4a pede autorização própria.

**10. Conferência da produção (somente leitura, 2026-12-20).** Uma consulta numa transação `READ ONLY` pela Management API; nada gravado.
- **Migrations:** 32, a última do F3; o F4a ausente.
- **Regra da cor:** as 12 cores e as 6 cores do tassel têm amostra, todas no formato `#RRGGBB`. A regra nova não recusa nenhuma linha.
- **Produtos:** os 6 têm configuração válida, e nenhum está vazio.
- **Vínculos:** em todos, `option_ids` é **exatamente** (na ordem) a lista que a reversão reconstrói de `product_options`, com 210 vínculos. A reversão devolveria os mesmos valores de hoje.
- **Dependentes de `option_ids`:** só as três funções que o F4a troca ou tira e o valor padrão da própria coluna. Nenhuma view, policy, índice ou rotina agendada.
- **Dependentes de `vincular_opcao`:** nenhuma função a chama.
- **Funções que a reversão restaura:** o md5 das cinco em produção é igual ao dos corpos que a reversão devolve, com as mesmas permissões.
- **Definição da coluna:** `uuid[]`, nula, padrão `ARRAY[]::uuid[]`. A reversão a recria igual, só que no fim da tabela.
- **Piso:** "qualquer".
- **Pedidos:** 14 pedidos, todos cancelados, com 15 itens, todos sem instantâneo. O último foi criado em 2026-12-13, antes do F2b.

### 18.10 F4b: a função de pedido só com o instantâneo (local; PR próprio, sobre o F4a)

Autorizado depois do alinhamento sobre a divisão do F4 (2026-12-20), em etapa própria: primeiro os testes, depois a migration.

**1. Consumidores do formato que sai** (fatos verificados).
- **App:**
  - só `src/app/(public)/pedido/confirmacao/actions.ts` chama a função;
  - toda peça vai com o instantâneo e a versão do catálogo (`instantaneoDaPeca`), e sem a versão o app nem chama;
  - a sacola antiga é convertida antes, no app (`legado.ts`);
  - o código publicado (`main`) é igual nesses arquivos;
  - em modo demonstração, a compra é recusada antes de qualquer acesso ao banco.
- **Banco de produção** (leitura de 2026-12-20, transação `READ ONLY`):
  - uma só função, idêntica ao corpo do F1 (md5);
  - nenhuma função do banco e nenhuma rotina agendada a chama;
  - os 15 itens existentes estão no formato antigo, em 14 pedidos de teste cancelados, o último de 2026-12-13 (antes do F2b); `order_item_extras` tem 9 linhas.
- **Scripts:** `backup-restaurar-local.mjs` só confere que o visitante não executa a função (42501), o que não depende do formato.
- **Testes:** os que criavam pedidos no formato antigo foram migrados (item 3).
- [I] **Prévias antigas da Vercel** (atrás de login) que ainda apontem para a produção seriam recusadas com `formato_antigo`, sem gravar nada.

**2. Migration `20261225000000_pedido_so_instantaneo`.**
- `create_order_from_cart` tem a mesma assinatura (19 parâmetros) e as mesmas permissões (só service role). É o corpo do F1 com o mínimo trocado:
  - peça sem instantâneo é recusada (`22023`, dica `formato_antigo`), sozinha ou misturada com peças com instantâneo, sem gravar nada nem tocar no estoque;
  - a versão do catálogo passa a ser sempre exigida;
  - saem a checagem do adicional repetido do formato antigo (`adicional_repetido`), a contagem do estoque pelos campos fixos e pelos adicionais, e a gravação deles. No instantâneo, a mesma escolha repetida no campo já era recusada pela regra do instantâneo (escolhas com ids distintos), desde o F1.
- **Mantido de propósito:**
  - a chamada de 13 parâmetros continua com `EA004` ("o site foi atualizado"), porque a recusa nova vem depois dela;
  - as colunas dos campos fixos e `order_item_extras` ficam, porque guardam os pedidos antigos.
- **Considerado e descartado:** uma regra de tabela exigindo o instantâneo. Mesmo `NOT VALID`, ela valeria na atualização de um item antigo, como na anonimização.
- **Reversão:**
  - devolve o corpo do F1, idêntico;
  - nada a perder ou converter;
  - a reversão do F4a passa a recusar enquanto o F4b estiver aplicado, e a pilha do bloco F continua linear;
  - o piso continua o do F4a (F3), acima do F2b que o F4b exige.

**3. Testes migrados, com os objetivos preservados.**
- **Peça antiga convertida em instantâneo equivalente:** as mesmas opções como escolhas de campos de biblioteca, com o id da opção como id da escolha e o nome dela como rótulo, como o app grava (`motor.ts`). Também a mesma reserva de estoque e o mesmo preço. São dois conversores:
  - na suíte do banco, `pg_temp.instantaneos` e `pg_temp.com_versao` em `_harness.sql`;
  - nos scripts, `comInstantaneo`, `corpoDaCompra` e a detecção da camada em `tests/helpers/compra-sql.mjs`.
- **Testes históricos (38 e 39b):** tiram o bloco F e continuam no formato da época. O auxiliar detecta a camada aplicada.
- **Testes da 39c (devolução, livro e fluxos):** "o app publicado criando pedidos" passa a ser o app de hoje, com o instantâneo.
- **Pedidos antigos de verdade:**
  - criados pelo próprio código do F1, copiado da migration para uma função temporária da sessão (`pg_temp.pedido_legado`, `tests/helpers/pedido-legado.mjs`), sem nada no esquema `public`;
  - o teste de compatibilidade confere que ela grava exatamente o que a função do F1 de verdade grava;
  - usados onde o cenário é sobre dados antigos:
    - itens alterados depois do pedido e opção da reserva apagada (`pedidos.sql`);
    - material removido do catálogo (`devolucao.sql`);
    - "o pedido antigo continua aparecendo como antes" (`test:instantaneo`);
    - o backup e a restauração (`test:backup-registros`).
- **COE-25:** a mesma escolha repetida continua recusada (corrigido na revisão, item 7).
- **Checagens que perderam o sentido sem aviso,** porque apagavam linhas de `order_item_extras` que o pedido novo não tem: passaram a usar pedidos antigos.
- **Restauração de backups anteriores:**
  - [F] o script recria a estrutura a partir do próprio dump. O F4b só troca uma função e não muda tabelas, então os dados de pedidos antigos voltam iguais;
  - `test:backup-registros` passa a levar um pedido antigo pelo backup e pela restauração.

**4. Publicação proposta** (quando autorizada).
- O F4b não muda o app. É só a migration, aplicada depois da do F4a.
- O app publicado já manda o instantâneo em toda peça.
- A reversão pode ser feita a qualquer momento, sem exigir nada do app.

**5. Testes (local; banco recriado com as 34 migrations).**
- **Dois commits:** primeiro os testes migrados e depois a migration.
  - Os testes migrados passam também no estado do F4a: banco 442/442, corridas 53/53, compatibilidade verde, `test:instantaneo` 5/5 e `test:checkout` 21/21.
  - Com o F4b, o banco passa 443/443: o item novo é a recusa do formato antigo. Depois da revisão (item 7), 446/446.
- **Concorrência:** 53/53 corridas.
- **Compatibilidade:**
  - 39b 6/6, 38 15/15, 39c-1 12/12, 39c-2a 9/9 e 39c-2b 9/9;
  - paridade 699/699;
  - reversões do F1 7/7, do F3 4/4 e do F4a 6/6, com a recusa nova;
  - F4b 10/10; 12/12 depois da revisão (item 7).
- **Controle negativo:** sem a recusa do formato antigo, o teste do F4b cai para 7/10 e o checkout do banco para 44/45.
- **Unidade:** 513/513; `tsc` sem erros; tipos gerados iguais.
- **Navegador, modo comum:**
  - instantâneo 5/5 e checkout 21/21;
  - catálogo 15/15, personalização 16/16, janelas 18/18, melhorias 7/7 e montagem 10/10;
  - vitrine 4/4, conta 7/7, painel 7/7, revisão 11/11 e limites 11/11;
  - devolução 8/8, pagamentos 8/8 e fluxos 10/10;
  - demonstração com a trava do banco 4/4.
- **Navegador, modo demonstração:** demonstração 16/16, janelas 18/18, melhorias 7/7, montagem 10/10, personalização 16/16 e instantâneo 5/5. Hidratação 13/13.
- **Backup e restauração** (`test:backup-registros`): 7/7, com o pedido antigo; a restauração passou 22/22.

**6. Limitações.**
- **Intermitência:** a primeira rodada de `test:instantaneo`, com o servidor recém-iniciado, leu a lista de pedidos antes de ela chegar. O item não depende do formato. O roteiro passou a esperar a linha do pedido.
- **Pedidos antigos nos testes:** saem da cópia do código do F1 tirada do arquivo da migration. Se esse arquivo mudasse, o que não se faz com migration aplicada, a cópia mudaria junto, e o teste de compatibilidade acusaria a diferença.
- **Nos estados do F1 ao F4a,** os testes passam a usar só o formato novo. O formato antigo nesses estados fica coberto pelos testes de reversão e pelos testes históricos.
- **As colunas dos campos fixos e `order_item_extras` continuam** (pedidos antigos). Tirá-las exigiria migrar os dados e não está proposto.
- **Não verificado aqui:** a produção, além da leitura. Nada foi aplicado nem publicado; o F4b não foi enviado ao GitHub.

**7. Revisão: COE-25 e a ordem das reversões (2026-12-20).**
- **A ressalva procede** [F]:
  - a regra vigente (item 38; §4.2) separa a mesma escolha repetida no campo, que é recusada, de escolhas diferentes com o mesmo material, que são legítimas e consomem uma unidade cada (D5);
  - no app, a escolha de um campo de biblioteca tem o id da opção (`motor.ts`), e o servidor recusa a repetição (código `repetida`) antes do banco;
  - o banco recusa porque o instantâneo exige ids de escolha distintos no campo (`instantaneo_valido`; `22023`, dica `personalizacao_invalida`).
- **O erro estava só nos testes:**
  - os conversores do item 3 davam um id aleatório a cada adicional. O mesmo adicional duas vezes virava, assim, duas escolhas diferentes com o mesmo material;
  - a checagem do COE-25 tinha passado a afirmar que isso era aceito;
  - nenhuma regra do banco nem do app mudou.
- **Correções (só testes):**
  - **Conversores:** as escolhas de biblioteca têm o id da opção, como no app.
  - **COE-25 (`checkout.sql`):** o mesmo adicional duas vezes no mesmo item é recusado (`22023`), sem pedido gravado e com o estoque intacto. Também pela API (`pedido-reversao.mjs`), com a dica `personalizacao_invalida`.
  - **Mesma escolha repetida (`personalizacao.sql`):** a mesma escolha de lista duas vezes no campo, com o preço batendo, é recusada, sem pedido gravado e com o material intacto.
  - **Escolhas diferentes com o mesmo material** (o exemplo do §4.2: o adicional e uma escolha de lista ligada a ele, em campos diferentes, em `checkout.sql`):
    - o preço inclui as duas; o item sem uma delas é recusado pela soma (`personalizacao_invalida`);
    - a reserva e a baixa contam 2 unidades;
    - o cancelamento devolve as 2.
  - O caso no mesmo campo já estava coberto (`personalizacao.sql`, §5).
- **Ordem das reversões e piso** (`pedido-reversao.mjs`, novo item 0):
  - com as quatro camadas aplicadas, o piso é o F3 (pela estrutura), acima do F2b que o F4b exige;
  - as reversões do F4a, do F3 e do F1 são recusadas, cada uma pela camada de cima, e nada muda;
  - revertido o F4b, o piso continua o F3, o do F4a;
  - a recusa do F3 enquanto o F4a estiver aplicado não tinha teste, e agora tem.
- **Observação, sem mudança** [R]:
  - no app, o tratamento da dica `adicional_repetido` só servia ao formato antigo. Não pode mais acontecer e não atrapalha;
  - tirá-lo é uma limpeza do app, fora deste PR, que não muda o app.

### 18.11 Publicação do F4a e do F4b (2026-12-20)

Autorizada na etapa de publicação do F4, com a sequência proposta. Horários em UTC. Nenhum pedido criado; nenhum dado comercial alterado; a loja continua em modo demonstração.

**1. Avaliação da sequência.** Não houve divergência material. Quatro ajustes técnicos:
- **PR #81:** trouxe a `main` ao ramo com a estratégia `ours`, depois do squash do #80, como nas publicações empilhadas anteriores. O diff ficou idêntico ao revisado.
- **Compatibilidade dos dados:** conferida de novo dentro da própria transação de cada migration, pela trava.
- **Ensaio:** no banco local com a estrutura da produção e dados fictícios, porque o backup de produção tem dados pessoais.
- **Publicação do app:** confirmada pelo registro de deploy do GitHub e pela troca dos pacotes no site.

**2. Leitura da produção (somente leitura, 03:16).**
- **Migrations:** 32, a última do F3.
- **Funções:** as cinco que o F4a troca e a de pedido estão com o md5 esperado.
- **Dados compatíveis com o F4a:**
  - nenhuma cor sem amostra;
  - nenhum produto sem configuração;
  - `option_ids` exatamente igual aos 210 vínculos.
- **Pedidos e estoque:** 14 pedidos cancelados, com 15 itens e 9 adicionais; estoque de 151 unidades em 5 linhas.
- **Catálogo e loja:** versão do catálogo 39; modo demonstração ligado no banco; piso "qualquer".
- **Linha de base** `linha-de-base-2026-12-20-03-16-22`: igual à de depois das ondas 1a e 1b.
- **Advisors:** registrados.

**3. Backup** `completo-producao-2026-12-20-03-16-40-2608`.
- 52 tabelas e 439 linhas conferidas, mais 19 arquivos do Storage.
- Permissões 700 na pasta e 600 nos arquivos.
- Restauração da estrutura: 19/19.

**4. Ensaio local** (estrutura da produção, 32 migrations, comparada campo a campo com a produção: idêntica).
- **Scripts de aplicação:**
  - trava de pré-condições: histórico, md5 das funções e dados (cores com amostra, produtos com configuração, `option_ids` igual aos vínculos);
  - migration lida do commit revisado (md5 do arquivo: F4a `b9a5a545…`, F4b `39af9a37…`);
  - registro no histórico;
  - tudo numa transação.
- **Controles:** o F4b antes do F4a e o F4a com uma cor sem amostra foram recusados pela trava, sem mudar nada.
- **Aplicação e repetição:** o F4a aplicou em 32 ms e o F4b em 27 ms; as repetições foram recusadas.
- **Reversão:** a do F4a foi recusada com o F4b aplicado; as reversões, na ordem, voltaram ao estado de antes, e a reaplicação deu a mesma estrutura.
- **Dado local ajustado:** no banco recém-criado, `option_ids` estava desatualizada em 5 produtos, como na produção antes do F3. A trava recusou a aplicação, como devia. A coluna foi recalculada a partir dos vínculos, como está na produção.
- **Falha do meu script de ensaio:**
  - a primeira comparação de estrutura descartava as chaves internas (uso errado do `JSON.stringify`), então funções, colunas e restrições não foram de fato comparadas;
  - refeita campo a campo, depois da aplicação do F4a e antes do F4b;
  - a estrutura local com o F4a é igual à da produção com o F4a (5 funções, 9 colunas, 8 restrições e 6 gatilhos);
  - a reversão do F4a devolve exatamente a estrutura da produção de antes;
  - o F4b muda só a função de pedido e o histórico, e a reversão dele é exata.

**5. Sequência executada.**
1. **Base do #81 trocada para a `main`.** Verificações verdes nos commits a mesclar (`e2ce930` e `31ad328`).
2. **#80 (F4a):**
   - squash `f92b4f0` às 03:23:03, com a árvore idêntica à revisada;
   - deploy de produção do `f92b4f0` às 03:23:30, pelo registro do GitHub; os pacotes da página inicial mudaram.
3. **Migration do F4a às 03:24:48** (HTTP 201, 379 ms): 33 migrations; o histórico guarda o arquivo (md5 `b9a5a545…`). A linha de base não tinha mudado desde o backup.
4. **Conferências do F4a:**
   - **Estrutura:** igual à do ensaio.
   - **Dados:** iguais aos de antes. São eles:
     - os produtos, nas colunas que ficaram;
     - as opções e os vínculos;
     - os pedidos, os itens e os adicionais;
     - o estoque, a versão do catálogo e o modo demonstração.
   - **Piso:** F3.
   - **Linha de base:** só o previsto. Entraram a migration, as quatro funções trocadas, a `vincular_opcao` removida, as colunas e as restrições, e o checksum de `products` (pela coluna removida).
   - **Advisors:** segurança de 26 para 25 avisos; saiu o da `vincular_opcao`.
   - **Loja:** 12/12, no computador e no iPhone, sem escrita.
5. **#81 (F4b):**
   - a `main` foi trazida com `ours` (`23f650b`), a árvore ficou igual à revisada (`31ad328`), e o diff no GitHub ficou idêntico ao revisado, com 32 arquivos;
   - verificações verdes, inclusive `segredos`;
   - squash `741ea22` às 03:27:24, com a árvore idêntica à revisada; deploy às 03:27:44.
6. **Migration do F4b às 03:28:12** (HTTP 201, 425 ms): 34 migrations; md5 `39af9a37…`. A linha de base não tinha mudado desde o F4a.
7. **Conferências do F4b:**
   - **Estrutura:** igual à do ensaio (32 itens).
   - **Dados:** iguais aos de depois do F4a.
   - **Linha de base:** só a migration e a função de pedido.
   - **Advisors:** iguais.
   - **Loja:** 12/12, com o modo demonstração ligado no banco e no site.

**Piso de reversão vigente: F3.**
- A reversão começa pelo F4b, sem exigir nada do app, e segue pelo F4a, com o app no F3 ou depois.
- A reversão do F4a recusa enquanto o F4b estiver aplicado.

**Pendências:**
- **Validação funcional pela Ana no painel:**
  - o cadastro de cor com a amostra obrigatória;
  - a gravação do produto e dos vínculos.
- **Limpeza do app** [R]: o tratamento da dica `adicional_repetido`, que não ocorre mais. Fica para outra etapa.
