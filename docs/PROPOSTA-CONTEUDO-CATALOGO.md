# Conteúdo do catálogo e da vitrine: ficha e proposta (etapa 4)

> Escrito em 2026-12-31 para a Ana e os revisores, como a atividade B da etapa 4, autorizada pela Ana em 2026-12-31. A atividade A, o refinamento das instruções da descrição, está no PR #104.
>
> **Só proposta.** Nada foi alterado no catálogo, na vitrine nem no código, e não houve chamada paga. O banco foi lido em transação somente leitura. As fotos foram lidas pelos endereços públicos, sem abrir nenhuma imagem e sem registrar nomes de arquivo, endereços nem valores de metadados. O resto vem dos registros já existentes, sem refazer testes nem auditorias.
>
> **Revisão de 2026-12-31, depois do merge do #104 e deste documento (#105).** A Ana decidiu que:
> - não haverá geração só para validar o refinamento: a validação vem na produção das descrições;
> - as regras da personalização vêm antes das descrições;
> - as fotos são decididas uma a uma (manter, melhorar ou substituir) antes do reenvio.
>
> Por isso, a seção 2.4 consolida as questões em regras, fatos necessários e opcionais, a seção 5.4 traz a decisão por foto e a seção 6 traz a sequência revista. A revisão corrige ainda três fatos da primeira versão: a embalagem e o frete (seção 2.1) e o número de fotos em resolução de WhatsApp (seção 5.4).
>
> **Segunda revisão (2026-12-31), depois do merge do #106, com as ressalvas da Ana:**
> - a seção 3.1 corrige o que eu disse sobre o modelo inicial: produtos novos não herdam a regra do tassel;
> - a seção 5.4 passa a ter como critério a avaliação visual das fotos;
> - as próximas decisões ficam nas regras comerciais e nas características dos produtos.
>
> **Terceira revisão (2026-12-31), no PR #108, com as regras do catálogo de demonstração:**
> - a seção 3.7 avalia as regras propostas pela Ana, ensaiadas no banco local, e traz a comparação dos preços;
> - pela regra das descrições, os fatos não confirmados ficam de fora (seção 2.4).
>
> **A aplicação (2026-12-31), autorizada pela Ana:** as regras da seção 3.7, com os três ajustes, foram aplicadas na produção pelo painel, e a vitrine (PR #108) foi publicada logo depois (seções 3.7 e 4.1).
>
> **Etapa encerrada pela Ana em 2027-01-01** (seção 7): as seis descrições foram salvas, e as fotos ficam como estão. As melhorias de apresentação das imagens seguem na etapa 5, como melhorias do sistema ([`PROPOSTA-ACABAMENTO-UX.md`](PROPOSTA-ACABAMENTO-UX.md)).

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação · [L] questão jurídica

## 1. As decisões da Ana (2026-12-31) diante do código e do banco

| Decisão | O que o código e o banco mostram | Efeito |
|---|---|---|
| A terceira ferramenta de IA, de conteúdo promocional, sai do escopo | [F] O MVP das ferramentas já tinha só duas funções (`PROPOSTA-FERRAMENTAS-IA.md`, §1). A terceira estava no planejamento (`DIAGNOSTICO-E-PLANO.md`, §0) | Os textos da vitrine estão na seção 4, para aprovação, e entram num PR de código |
| As categorias vazias ficam ocultas | [F] Já ficam. O menu e o início só listam categorias com produto publicado (`getCategories`, com o filtro `NA_LOJA`). Acessórios, Lembranças e Outros não aparecem | Nada a fazer. Os textos dessas categorias no código ficam sem uso e saem (seção 4, item 11) |
| Os depoimentos ilustrativos saem | [F] Um componente (`testimonials.tsx`), usado só no início. Os textos citam porta-alianças, kits e Dia das Mães | Remover o componente e a seção |
| As alegações de popularidade ou venda viram destaques editoriais | [F] Só o banner diz "Mais vendido". O menu do cabeçalho já se chama "Coleções" na tela. "Mais vendidos" só aparece num comentário e num nome de variável do código. O banco não tem marca de destaque, e a loja não vende desde 2026-12-15 (modo demonstração) | O banner troca o rótulo por "Destaque". [R] Os destaques ficam no código, como o banner já está, sem migration |
| As promessas incompatíveis com o catálogo saem | [F] 15 trechos conferidos em 8 arquivos: 13 mudam, 1 fica e 1 é opcional (seção 4) | Seção 4 |

**Correção de um relato anterior meu:** recomendei "trocar ou retirar o menu Mais vendidos". [F] O rótulo visível já é "Coleções". Resta só renomear o comentário e a variável (seção 4, item 12).

## 2. A ficha dos seis produtos

### 2.1 O que vale para os seis [F]

- **No cadastro:**
  - todos publicados, sem descrição, com prazo de produção de 3 a 5 dias úteis;
  - cadastrados em abril de 2026: a Placa em 29/04, os outros em 26/04.
- **Os fatos gerais da loja**, confirmados em 2026-12-30 e enviados à IA:
  - as peças são artesanais e personalizadas sob encomenda;
  - a personalização segue as opções de cada produto;
  - pode haver pequenas variações entre as peças.
- **A personalização comum.** É o modelo inicial, que reproduz o assistente original da loja:
  - **Cores:** uma ou duas, entre 12 (Amarelo, Azul, Branco, Coral, Dourado, Lilás, Preto, Rosa Claro, Rosa Escuro, Roxo, Verde e Vermelho), sem acréscimo;
  - **Glitter:** opcional, um entre 8 (Azul, Dourado, Holográfico, Prata, Rosa, Roxo, Verde e Vermelho), sem acréscimo;
  - **Cor do tassel:** opcional, uma entre 6 (Azul, Branco, Dourado, Lilás, Preto e Rosa). Só aparece quando há glitter (seção 3.1);
  - **Nome personalizado:** até 15 caracteres. É opcional, por R$ 2, exceto na Caneta Nome;
  - **Adicionais:** Tassel (R$ 2), Chaveiro (R$ 2,50), Folha de ouro (R$ 1,50), Pingente (R$ 1,50) e Pompom (R$ 2), quantos o cliente quiser. Valem em todos os produtos, exceto na Placa.
- **Na finalização do pedido** (corrigido na revisão):
  - o envio por PAC ou SEDEX, com o preço calculado por uma tabela da loja a partir do CEP e da UF (`src/lib/pricing/freight.ts`): o PAC vai de R$ 12,90 a R$ 34,90, e o SEDEX, de R$ 24,90 a R$ 55,90. Os preços cadastrados nas opções (R$ 12,50 e R$ 19,50) não são usados para os Correios;
  - a transportadora, com o valor e o prazo combinados pelo WhatsApp, ou a retirada. A Placa não tem transportadora;
  - **a embalagem não é oferecida.** Ela saiu da montagem no COE-3, e a de presente ficou para uma reativação comercial (OPS-9). A primeira versão desta ficha dizia o contrário.

### 2.2 Produto a produto

**Caneta Angel:** Canetas, R$ 12, 3 fotos. Segue o padrão da categoria.
- **Já se sabe** [F]:
  - a personalização comum completa;
  - a foto 1 mostra glitter, transparência e pompom, e o texto da Ana na prova das fotos (2026-12-27) cita a corrente e o pompom desta caneta. O pompom é um adicional.
- **Falta:**
  - o que o "Angel" é na peça;
  - o tamanho aproximado;
  - se a corrente vem com a caneta ou é um adicional. Isso decide se a descrição pode citá-la.

**Caneta Avião:** Canetas, R$ 12, 3 fotos, uma delas editada com IA (2026-12-30). Segue o padrão da categoria.
- **Já se sabe** [F]:
  - a personalização comum completa;
  - a peça tem detalhes finos, e na foto 1 ocupa cerca de 4% da imagem.
- **Falta:**
  - o que o "Avião" é na peça (o tema e onde ele fica);
  - o tamanho aproximado.

**Caneta Nome:** Canetas, R$ 14, 2 fotos. Tem personalização própria.
- **Já se sabe** [F]:
  - o nome é obrigatório e está incluído no preço, com até 15 caracteres (decisão da 3a: "o nome entra no preço");
  - o resto é a personalização comum.
- **Falta:**
  - como o nome aparece na caneta;
  - o tamanho aproximado.

**Chaveiro Profissões:** Chaveiros, R$ 12, 2 fotos. Tem personalização própria.
- **Já se sabe** [F]:
  - a profissão é obrigatória: Medicina, Enfermagem, Odontologia, Psicologia, Medicina Veterinária, Direito, Engenharia, Pedagogia, Fisioterapia ou outra, informada pelo cliente;
  - o resto é a personalização comum.
- **Falta:**
  - como a profissão aparece: o símbolo, o nome ou os dois;
  - o tamanho aproximado;
  - o que é o adicional "Chaveiro" neste produto (seção 3.2).

**Letra Nome:** Letras, R$ 12, 2 fotos. Usa a personalização comum.
- **Já se sabe** [F]:
  - a personalização comum, com o nome opcional por R$ 2;
  - a foto 1 mostra um nome.
- **Falta:**
  - o que é a peça;
  - como o cliente escolhe a letra (seção 3.3);
  - o tamanho;
  - o uso.

**Placa personalizada:** Placas, R$ 45, 3 fotos. Usa a personalização comum, sem tassel e sem adicionais.
- **Já se sabe** [F]:
  - as cores, o glitter e o nome opcional, por R$ 2, com até 15 caracteres;
  - a peça é transparente, com reflexos;
  - a foto 3 mostra um nome.
- **Falta:**
  - o que vai escrito e se cabe em 15 caracteres (seção 3.4);
  - o tamanho;
  - o uso: porta, mesa ou parede;
  - como ela se fixa ou fica de pé.

### 2.3 Um fato que os registros já indicam: a resina

- **[F] O site diz que as peças são de resina em quatro lugares:**
  - o banner;
  - "Nossa história";
  - a descrição da categoria Chaveiros no menu e no assistente;
  - o texto da página do produto sem descrição.
- **[F] Os registros do projeto também tratam as peças como resina:** as decisões de 2026-12-22 citam "as particularidades da resina (transparências, reflexos e detalhes pequenos)", e a prova das fotos repete isso.
- **[F] A resina não está entre os fatos gerais confirmados em 2026-12-30,** por isso a IA hoje não a usa.
- **[R] Uma resposta resolve o material dos seis e os textos da vitrine:** "todas são de resina" ou a lista das que não são.

### 2.4 O que depende da Ana (consolidado na revisão)

> **Atualização de 2026-12-31:**
> - **as regras (A)** foram decididas pela Ana (seção 3.7);
> - **os fatos (B)** deixaram de ser necessários. Pela regra das descrições, o que não for confirmado fica de fora: nenhuma característica física, material, dimensão, acabamento ou acessório incluso é inventado. Eles continuam bem-vindos, como opcionais;
> - **a resina (F1)** fica fora da vitrine e das descrições enquanto não for confirmada.

Esta lista substitui as 11 perguntas da primeira versão e as separa em quatro grupos.
- **As regras (A) e os fatos necessários (B) vêm numa rodada só,** porque as quatro regras dependem de um fato da peça.
- **Os opcionais (C)** podem vir quando a Ana quiser.
- **As fotos (D)** correm em paralelo: [F] a sugestão de descrição não usa as fotos (`src/lib/ia/descricao/dados.ts`).

Respostas curtas bastam. Eu as transformo em instruções da sugestão de descrição e nos textos da vitrine. [F] O campo de instruções aceita 500 caracteres (`LIMITE_INSTRUCOES`), em que uma ou duas frases por produto cabem com folga.

**A. Regras de negócio e da personalização.** São definidas antes das descrições e aplicadas pelo painel, sem migration (seção 3).

| # | A decisão | As opções | Recomendação |
|---|---|---|---|
| R1 | O tassel (seção 3.1) | **A:** a peça com glitter já vem com um tassel. A regra fica, com uma ajuda no campo, e falta dizer o que é o adicional Tassel.<br>**B:** o tassel é só o adicional, e a cor aparece quando o cliente escolhe o adicional Tassel. O campo da cor passa para depois de "Adicionais" e fica com mínimo 1 (seção 3.1).<br>**C:** toda peça vem com tassel, e a cor aparece sempre | [R] B, se o tassel não acompanha a peça. É a mais coerente com o preço |
| R2 | Os adicionais (seção 3.2) | O que é o adicional "Chaveiro", de R$ 2,50, e se ele sai do Chaveiro Profissões. Quais dos cinco adicionais valem na Letra Nome | [R] Desvinculá-lo do Chaveiro Profissões, se ele transforma a peça em chaveiro |
| R3 | A letra e o nome da Letra Nome (seção 3.3) | **a)** a letra é a inicial do nome, e o nome passa a ser obrigatório e incluído no preço.<br>**b)** um campo "Letra", obrigatório, com um caractere. [F] O banco aceita limites de 1 a 200 caracteres.<br>**c)** fica como está | [R] Depende de F6. Se a peça é uma letra com um nome, a opção a |
| R4 | O texto da Placa (seção 3.4) | Se o texto passa a ser obrigatório e incluído no preço, e com que limite (hoje, 15 caracteres) | [R] Obrigatório, incluído e com o limite que a Ana indicar. Os dois campos vazios saem |

**B. Fatos necessários para descrever cada produto.** Sem eles, a descrição fica vaga ou pode errar.

| # | Produto | O fato |
|---|---|---|
| F1 | Os seis e a vitrine | O material: todas as peças são de resina? Se não, quais não são? (seção 2.3) |
| F2 | Caneta Angel | O que o "Angel" é na peça, e se é uma personagem ou marca de terceiros. [L] Se for, a Ana decide como a peça aparece no portfólio (seção 5.4). E a corrente citada no texto da prova das fotos acompanha a caneta? |
| F3 | Caneta Avião | O que o "Avião" é na peça: o tema e onde ele fica |
| F4 | Caneta Nome | Como o nome aparece: dentro da resina, na superfície ou de outro jeito |
| F5 | Chaveiro Profissões | Como a profissão aparece: o símbolo, o nome ou os dois |
| F6 | Letra Nome | O que é a peça e para que serve. Decide a R3 |
| F7 | Placa personalizada | O que vai escrito, para que serve e como fica de pé ou se fixa. Decide a R4 |

**C. Opcionais.** A descrição fica correta sem eles.

| # | O dado | Sem resposta |
|---|---|---|
| O1 | O tamanho aproximado de cada peça | A descrição não cita medidas, e "Pode melhorar com" continua a sugerir o tamanho. [R] Vale a pena na Placa e na Letra Nome, em que o uso depende do tamanho |
| O2 | As ocasiões de presente, como aniversário, formatura ou lembrança | Os textos não citam ocasiões |

**D. As fotos (seção 5.4)**

| # | A pergunta |
|---|---|
| P1 | Alguma foto mostra dado de cliente real além de um primeiro nome, como o nome completo, uma data com evento ou um rosto? |
| P2 | Alguma foto mostra um item vendido à parte, como o pompom da foto 1 da Caneta Angel, ou que não acompanha a peça? Se sim, a descrição pode dizer, por exemplo, "na foto, com pompom (adicional)" |
| P3 | Os arquivos originais existem em resolução maior que a publicada? Isso pesa sobretudo nas seis fotos em resolução de WhatsApp |
| P4 | Para cada foto: manter, melhorar, substituir ou excluir, pela avaliação visual (seção 5.4) |

**O que não depende da Ana agora** [F]:
- **A embalagem para presente:** está fora da loja desde o COE-3, e a decisão ficou para uma reativação comercial (OPS-9).
- **A Placa sem transportadora e os estoques dos adicionais** (o adicional Chaveiro tem 1 unidade): só pesam com vendas, e a loja está em modo demonstração.
- **Os textos da vitrine (seção 4):** já estão propostos. Dependem só de F1 e de F6.

## 3. Inconsistências da personalização

### 3.1 A cor do tassel depende do glitter (os seis produtos e o padrão de Canetas)

- **[F] O que acontece hoje:**
  - "Cor do tassel" só aparece quando há glitter;
  - o Tassel também é vendido como adicional, a R$ 2.
- **[F] A origem:**
  - o assistente original da loja tinha uma seção "Glitter & Efeitos", com o glitter e a cor do tassel juntos (`step-customization.tsx`, antes do #71);
  - o modelo inicial da personalização reproduziu isso (migration `20261222000000`), e a 3a manteve.
- **O efeito:**
  - quem acrescenta o adicional Tassel sem glitter não escolhe a cor;
  - quem escolhe glitter sem o adicional escolhe a cor de um tassel que não comprou, ou que talvez já venha com a peça.
- **[I]** A regra pode ser intencional, se a peça com glitter já leva um tassel. Também pode ser uma sobra do assistente original. Só a Ana sabe (R1, seção 2.4).
- **As propostas:**
  - **A, se o tassel vem com o glitter:** manter a regra e acrescentar uma ajuda ao campo ("O tassel acompanha a peça com glitter"). Falta dizer então o que é o adicional Tassel;
  - **B, se o tassel é só o adicional:** a condição passa a ser "Adicionais inclui Tassel". [F] O motor da loja aceita "inclui" em qualquer campo de escolha (`condicaoCumprida`, em `src/lib/montagem/motor.ts`). [I] É a opção mais coerente com o preço;
  - **C, se toda peça vem com tassel** (acrescentada na revisão): a condição sai, a cor aparece sempre, e o adicional Tassel deixa de fazer sentido.
- **Onde mudar:**
  - no padrão de Canetas, que se propaga para a Caneta Angel e a Caneta Avião;
  - nas personalizações próprias da Caneta Nome, do Chaveiro Profissões e da Letra Nome.
- **Na opção B, a ordem dos campos muda** [F]:
  - o banco só aceita uma condição que aponte para um campo anterior (`personalizacao_condicao_problemas`, que confere os campos já vistos), e o editor só oferece os anteriores (`condicao.tsx`);
  - por isso, "Cor do tassel" passa para depois de "Adicionais". O editor move campos (`moverCampo`), sem migration;
  - para o cliente, a ordem fica natural: ele escolhe o adicional Tassel, e então aparece a cor;
  - [R] a cor passa a ter mínimo 1. Hoje o mínimo é 0, e quem compra o tassel poderia deixar a cor sem escolha. [F] Um campo cuja condição não se cumpre não se aplica (`motor.ts`), então o mínimo só vale quando a cor aparece;
  - uma sacola guardada no aparelho antes de 2026-12-22, com a cor do tassel e sem o adicional, teria a cor retirada pelo motor (`retiradas`, em `motor.ts`). [I] No modo demonstração, isso não tem efeito.
- **Uma quarta forma, considerada e não recomendada:** um campo só, "Tassel", com a cor e o acréscimo de R$ 2, no lugar do adicional. A tela ficaria mais simples, mas seria preciso pôr o preço nas seis cores, tirar o Tassel dos adicionais e refazer o estoque, que hoje é do adicional (30 unidades). Muda mais do que a regra pede.
- **Produtos novos não herdam a regra antiga** (corrigido na revisão de 2026-12-31). A versão anterior desta seção dizia que um produto novo começaria com ela, e isso está errado [F]:
  - **Desde o F4a, o banco não dá configuração a ninguém** (migration `20261224000000`, em produção). O gatilho de produtos recusa um produto sem configuração e não chama mais `personalizacao_padrao()`: "quem cria o produto manda a configuração".
  - **Conferido na produção, em leitura:** nenhuma função chama `personalizacao_padrao()`, e as duas estão fechadas para o app (`REVOKE`). O modelo só serve a `personalizacao_e_inicial`, e esta só serve ao piso de reversão.
  - **Pelo painel, um produto novo começa de três formas** (`createProduct`, em `src/app/(admin)/admin/produtos/actions.ts`): vazio (D3), seguindo o padrão da categoria ou com uma cópia dele. Depois, o editor oferece "Copiar de outro produto".
- **O efeito:**
  - corrigidos os seis produtos e o padrão de Canetas, todo caminho do painel começa vazio ou já com a regra corrigida;
  - a regra antiga só voltaria por uma cópia de um produto ainda não corrigido. Por isso, [R] a correção cobre os seis produtos e o padrão de uma vez.
- **O modelo fica como está** [R]. Hoje ele é só a referência do piso de reversão. A Ana concordou com esta conclusão e com a solução sem migration em 2026-12-31.
  - [F] O piso na produção é "O4", por causa do padrão e dos 2 produtos que o seguem. Há 2 configurações próprias, e corrigir os seis produtos não muda esse piso.
  - As alternativas, todas sem tocar nas migrations históricas, foram descartadas:
    1. uma migration nova que redefina `personalizacao_padrao()`: não teria efeito, porque ninguém a chama;
    2. uma migration nova que redefina o modelo: mudaria o que o piso considera "inicial", sem efeito em nenhum produto;
    3. remover as duas funções: uma limpeza fora do escopo, com uma migration a mais.
- **Se a Ana quiser que os produtos novos já nasçam configurados,** o caminho da arquitetura atual é o padrão da categoria, criado pelo painel, sem migration. [I] Com um produto por categoria, fora de Canetas, não vejo ganho agora: "Copiar de outro produto" cumpre o mesmo papel.

### 3.2 O adicional "Chaveiro" no Chaveiro Profissões

- **[F]** Os cinco adicionais estão vinculados a todos os produtos, exceto à Placa. Isso inclui o "Chaveiro", de R$ 2,50, no Chaveiro Profissões.
- **[I]** Num chaveiro, o adicional "Chaveiro" parece redundante, ou então é outra coisa, como uma argola ou uma corrente.
- **[R]** A Ana diz o que é o adicional (R2). Se ele transforma a peça em chaveiro, deve ser desvinculado deste produto.
- **[R]** Na Letra Nome, a Ana confere se o tassel, o pompom, o pingente e a folha de ouro se aplicam à peça.

### 3.3 Letra Nome: não há como escolher a letra, e o nome é opcional e pago

- **[F]** Nenhum campo pede a letra. O nome é opcional, por R$ 2, com até 15 caracteres.
- **[I]** Se a peça é uma letra com um nome, a letra ou o nome deveria ser obrigatório. Talvez devesse estar incluído no preço, como na Caneta Nome.
- **[R] Depende do que a peça é** (F6 e R3). As opções:
  - um campo "Letra", obrigatório, com um caractere;
  - o nome obrigatório e incluído no preço, com a letra sendo a inicial dele;
  - manter como está.

### 3.4 Placa personalizada: o texto é opcional, pago e curto, e há dois campos vazios

- **[F] O texto:** o único é o "Nome personalizado", opcional, por R$ 2, com até 15 caracteres.
- **[F] Os campos vazios:** "Cor do tassel" e "Adicionais" não têm nenhuma opção vinculada, por isso não aparecem na loja. É a regra do motor, e os dados da IA seguem a mesma regra.
- **[I]** Numa placa de R$ 45, o texto costuma ser o centro da personalização, e 15 caracteres podem não bastar.
- **[R]** Depende do que vai escrito (F7 e R4). O texto pode passar a ser obrigatório e incluído no preço, com o limite que a Ana indicar. Os dois campos vazios podem sair: é só uma limpeza, sem efeito na loja.

### 3.5 O que está coerente [F]

- A Caneta Nome tem o nome obrigatório e incluído, por R$ 14. A Caneta Angel e a Caneta Avião com nome chegam aos mesmos R$ 14.
- No Chaveiro Profissões, "Qual profissão?" é obrigatório e só aparece com "Outra profissão".

### 3.6 Como aplicar

- **Pelo painel:** o editor de padrões e o formulário do produto, sem migration.
- **A autorização:** são alterações do catálogo de produção. A Ana as faz, ou eu as faço pelas mesmas funções do painel, como na 3a.
- **A ordem:** cada mudança gera uma nova versão da personalização. As descrições vêm depois, porque dependem dela.

### 3.7 As regras do catálogo de demonstração (decisão da Ana, 2026-12-31)

A Ana decidiu tratar o catálogo atual como um catálogo de demonstração do portfólio:
- regras comerciais coerentes;
- as características conhecidas preservadas;
- nenhuma informação física inventada.

As regras abaixo são a proposta dela, avaliada aqui e ensaiada no banco local. **Aprovadas pela Ana, com os três ajustes, e aplicadas na produção em 2026-12-31** ("A aplicação na produção", abaixo).

**As regras diante do sistema** [F, salvo marcação]:

| Regra da Ana | O que o sistema exige | Avaliação |
|---|---|---|
| Preços base preservados | — | Sem mudança |
| Glitter e tassel independentes | Só a condição da cor do tassel liga os dois | Resolvido pela regra da cor do tassel |
| Tassel como adicional de R$ 2 | O adicional já custa R$ 2 | Sem mudança no preço |
| Cor do tassel obrigatória e só com o adicional | A condição passa a ser "Adicionais inclui Tassel". O banco só aceita condição sobre um campo anterior, então a cor vai para depois de "Adicionais", com mínimo 1 | Compatível pelo editor. O painel não deixa desvincular o Tassel enquanto a condição existir (`podeDesvincular`) |
| Chaveiro desvinculado e mantido na biblioteca | Na Angel e na Avião, pelo padrão, porque os seguidores não editam a própria personalização. Na Caneta Nome, no Chaveiro e na Letra, pelo editor de cada um. A Placa não o tem | Compatível. A opção continua ativa, sem produto |
| Demais opções preservadas, se compatíveis | — | [I] A compatibilidade física não é conhecida: os vínculos vieram iguais para todos no cadastro de abril. [R] Manter todos até a Ana dizer o contrário. O ponto em aberto é a Letra Nome (Tassel, Pompom, Pingente e Folha de ouro) |
| Caneta Nome: nome obrigatório e incluído | Já é assim | Só recebe a regra do tassel e perde o Chaveiro |
| Chaveiro Profissões: profissão obrigatória, nome opcional | Já é assim, com o nome a R$ 2 | O acréscimo de R$ 2 fica, porque a regra não o muda |
| Letra Nome: letra e nome, obrigatórios e incluídos | Um campo de texto novo, "Letra", obrigatório, com 1 caractere e sem acréscimo. O nome passa a obrigatório e sem acréscimo | Compatível. A loja corta a digitação no limite, e o motor conta uma letra acentuada como um caractere (NFC). [I] O campo aceita também um algarismo ou um símbolo |
| Placa: texto obrigatório e incluído, 15 caracteres | O campo do nome passa a obrigatório e sem acréscimo | Compatível |

**Três ajustes além das regras** [R]:
1. **Na Placa, o rótulo "Texto da placa"** no lugar de "Nome personalizado". Ele serve para um nome e para qualquer outro texto, sem supor o que vai escrito.
2. **Na Placa, retirar "Cor do tassel" e "Adicionais",** que não têm opção e não aparecem na loja.
   - Sem isso, a Placa guardaria, invisível, a condição antiga do glitter.
   - E o mínimo 1 não pode ser posto nela: com o glitter escolhido, o campo sem opção travaria a compra.
3. **Na Letra, a ajuda "Uma letra."** no campo novo.

**Alternativas consideradas e não recomendadas:**
- **"Letra" como lista de A a Z:** garante uma letra, mas obriga a decidir se há acentos e Ç, o que seria supor o que a peça aceita. Fica o texto de 1 caractere, com a ajuda.
- **Um campo único "Tassel",** com o preço nas cores (seção 3.1): mais mudanças, sem ganho para o cliente.
- **A Caneta Nome seguindo o padrão:** seguir quer dizer ter a mesma configuração, e ela perderia o nome obrigatório.

**Efeitos colaterais** [F]:
- **As versões:** cada produto ganha uma versão nova da personalização, e o histórico guarda a anterior. A exportação feita em leitura para o ensaio também guarda a de hoje.
- **A brecha some:** hoje, com glitter, o cliente escolhe a cor de um tassel sem pagar o adicional.
- **As sacolas antigas:** uma sacola com essa combinação teria a cor retirada pelo motor. [I] No modo demonstração, isso não tem efeito.
- **Os dados da sugestão de descrição** (conferidos no ensaio):
  - a cor do tassel aparece como dependente do adicional;
  - a letra e o nome aparecem como obrigatórios;
  - a Placa aparece sem tassel e sem adicionais.
- **Um detalhe de texto:** com o limite 1, o resumo do editor e os dados da IA dizem "até 1 caracteres". O cliente não vê, porque a loja corta a digitação. [R] Corrigir o plural numa próxima entrega de código, sem PR próprio.

**A comparação:**

| Produto e preço base | Hoje | Proposta |
|---|---|---|
| Caneta Angel e Caneta Avião (padrão de Canetas), R$ 12 | Cores (1 a 2), Glitter (0 a 1), Cor do tassel (0 a 1, só com glitter), Nome (opcional, +R$ 2) e Adicionais (5, com o Chaveiro) | Cores, Glitter e Nome sem mudança; Adicionais (4, sem o Chaveiro); Cor do tassel (obrigatória, só com o adicional Tassel), depois dos adicionais |
| Caneta Nome, R$ 14 | O mesmo das canetas, com o nome obrigatório e incluído | O mesmo das canetas na proposta, com o nome obrigatório e incluído |
| Chaveiro Profissões, R$ 12 | Profissão (obrigatória) e "Qual profissão?" (com "Outra"), mais os campos das canetas | Profissão e "Qual profissão?" sem mudança, mais os campos das canetas na proposta |
| Letra Nome, R$ 12 | Os campos das canetas, com o nome opcional (+R$ 2) | Letra (obrigatória, 1 caractere, incluída), Cores, Glitter, Nome (obrigatório, incluído), Adicionais (4) e Cor do tassel (só com o Tassel) |
| Placa personalizada, R$ 45 | Cores, Glitter, Nome (opcional, +R$ 2) e dois campos sem opção | Cores, Glitter e Texto da placa (obrigatório, incluído, 15 caracteres) |

**O preço final** (hoje → proposta, em reais; ✓ quando conferido na loja do ensaio):

| Produto | Mínimo | Com nome ou texto | Com o Tassel | Máximo (nome e todos os adicionais) |
|---|---|---|---|---|
| Angel e Avião | 12 → 12 ✓ | 14 → 14 | 14 → 14 ✓, com a cor exigida | 23,50 → 21,00 ✓ |
| Caneta Nome | 14 → 14 ✓ (nome incluído) | 14 → 14 ✓ | 16 → 16 ✓ | 23,50 → 21,00 |
| Chaveiro Profissões | 12 → 12 ✓ | 14 → 14 ✓ | 14 → 14 ✓ | 23,50 → 21,00 |
| Letra Nome | 12 → 12 ✓ (agora com a letra e o nome) | 14 → 12 ✓ | 14 → 14 ✓ | 23,50 → 19,00 |
| Placa | 45 → 45 ✓ (agora com o texto) | 47 → 45 ✓ | — | 47 → 45 ✓ |

Com glitter, a cor do tassel sem o adicional custa R$ 12 hoje. Na proposta, essa combinação deixa de existir: com o Tassel, são R$ 14.

**O ensaio local** [F]. O roteiro fica no scratchpad da sessão, fora do Git, porque depende de uma exportação da produção que envelhece com a aplicação.
- **A réplica:**
  - os seis produtos, com a configuração e os vínculos exportados da produção em leitura;
  - o padrão de Canetas, criado pelo painel e seguido pela Angel e pela Avião.
- **A loja antes:** a cor do tassel só aparece com glitter, e o Chaveiro é oferecido.
- **A aplicação, só pelo painel:**
  - o editor do padrão, com a confirmação "Salvar e aplicar", que lista o efeito nos dois seguidores;
  - o editor de cada produto;
  - sem migration e sem código.
- **O banco:** a condição, a ordem, o mínimo, os vínculos, a propagação e as versões.
- **A loja depois:** as condições, a obrigatoriedade e os preços acima, nos seis produtos.
- **Os dados da IA:** conferidos na prévia de "Dados usados", sem gerar.
- **O resultado:** 17 de 17 verificações. A réplica foi apagada no fim.

**A aplicação na produção** (autorizada pela Ana em 2026-12-31) [F]. Foi feita pelo painel publicado, por automação do navegador. A Ana fez o login e o segundo fator. Sem migration, sem código e sem chamada paga.
- **Antes:**
  - um retrato em leitura dos seis produtos, do padrão e da biblioteca, igual à exportação usada no ensaio;
  - a linha de base da produção;
  - a loja como estava: a cor do tassel só com glitter, o Chaveiro oferecido e nenhum campo para a letra.
- **A guarda:**
  - a janela só deixava passar a leitura, a entrada e um salvamento por passo;
  - cada envio só passava se fosse exatamente a configuração do retrato transformada pelas regras: os campos, a ordem, a condição, os vínculos, o alvo e a versão;
  - o roteiro foi ensaiado antes no app local, numa réplica, com um controle negativo: um envio diferente do esperado foi bloqueado, e nada foi gravado.
- **Os cinco salvamentos,** entre 23:31 e 23:32 UTC, na ordem do ensaio:
  1. o padrão de Canetas. A confirmação listou só a Angel e a Avião: "a personalização muda; deixam de ser oferecidas Chaveiro";
  2. a Caneta Nome;
  3. o Chaveiro Profissões;
  4. a Letra Nome;
  5. a Placa.

  Todos os envios conferiram, e nada foi bloqueado.
- **O banco** (16 de 16, em leitura):
  - cada produto ficou com a configuração esperada e ganhou uma versão nova: Angel v3, Avião v4, Caneta Nome v3, Chaveiro v3, Letra v2 e Placa v2;
  - o padrão está na v2, com os mesmos dois seguidores;
  - os vínculos passaram de 210 para 205, porque o Chaveiro saiu dos cinco produtos e do padrão. Ele continua ativo na biblioteca;
  - ficaram intactos os preços base, os nomes, as descrições, as imagens, os prazos, a biblioteca de opções (37), os pedidos e as chamadas de IA;
  - as versões anteriores ficam no histórico (`personalizacao_historico`, de 11 para 17 linhas). O padrão não tem histórico próprio: a configuração anterior dele é igual à versão 2 da Angel, que está no histórico dela.
- **A linha de base:** só mudaram as tabelas do catálogo que as regras tocam:
  - os produtos, os vínculos e o histórico;
  - o padrão;
  - as referências das condições, que passam a proteger o vínculo do Tassel.

  O esquema, as migrations, o estoque, os pedidos, as contas e o Storage ficaram iguais.
- **A loja** (7 de 7, sem login e só com leitura): os preços da tabela acima, nos seis produtos.
- **Os dados da sugestão de descrição,** na prévia de "Dados usados", sem gerar: os seis acompanham as regras, e nenhuma descrição foi alterada.
- **A vitrine** (PR #108) foi publicada logo depois, com o texto de Letras (seção 4.1).

**As descrições futuras** (regra da Ana, 2026-12-31): o que não estiver confirmado fica de fora, sem características físicas, materiais, dimensões, acabamentos ou acessórios inclusos inventados.
- [F] As instruções do modelo já proíbem inventar.
- [I] O risco que resta é o nome: "Caneta Angel" e "Caneta Avião" podem levar o modelo a deduzir um tema ou uma decoração.
- [R] Nessas gerações, entra a instrução da administração "Não descreva o que o nome sugere (tema, decoração ou forma); cite só o nome.". Não é preciso mudar código.
- "Pode melhorar com" vai continuar a sugerir o material e o tamanho. É só uma dica para a administração.

## 4. A vitrine e os textos institucionais

Os textos propostos usam só fatos verificados. Os trechos entre colchetes, como "[em resina]", ficam de fora enquanto F1 não for confirmada (regra da Ana de 2026-12-31, seção 3.7).

| # | Onde | Hoje | Por que muda | Proposta |
|---|---|---|---|---|
| 1 | Banner, slide 1 (`promo-banner.tsx`) | Rótulo "Dia das Mães". "Surpreenda com uma peça exclusiva em resina artesanal. Cada detalhe personalizado com amor." Botão "Ver kits de presente" | Data comemorativa fixa no código, que aparece em dezembro. Não há kits | Rótulo "Feito à mão". Título "Presentes únicos, feitos à mão." (mantido). "Canetas, chaveiros, letras e placas artesanais [em resina], personalizados sob encomenda com as cores e os detalhes que você escolher." Botão "Personalizar uma peça" |
| 2 | Banner, slide 2 | Rótulo "Mais vendido". "Personalize com seu nome, cores favoritas e glitter. Uma caneta única, como você." Selo "A partir de R$ 12,00" fixo | Não há base de vendas: a loja está em modo demonstração. O preço fixo no código pode ficar errado sem aviso ([L] a oferta vincula, CDC art. 30) | Rótulo "Destaque". "Escolha as cores e, se quiser, acrescente glitter e um nome. Cada caneta é feita sob encomenda." [R] Calcular o selo pelo menor preço publicado da categoria, ou retirá-lo |
| 3 | Banner, slide 3 | Rótulo "Promoção". "Chaveiros para toda ocasião." "Do simples ao sofisticado: chaveiros artesanais personalizados para presentear ou usar." | Não há promoção. Há um só chaveiro | Rótulo "Coleção". Título "Chaveiros com a sua profissão." "Escolha a profissão e as cores, e acrescente um nome se quiser." Botão "Ver chaveiros" (mantido) |
| 4 | Início, "Nossa história" (`page.tsx`) | "Somos uma ateliê especializada em peças de resina artesanal, onde cada item é criado à mão…" | "Uma ateliê": a palavra é masculina. A resina depende de F1 | "Somos um ateliê de peças artesanais [em resina], feitas à mão e personalizadas sob encomenda." A frase seguinte, sobre o valor de um presente personalizado, fica |
| 5 | Início, "Nossa história" | "De canetas a porta-alianças, tudo começa com a sua ideia e termina em uma peça única que conta a sua história." | Não há porta-alianças no catálogo | "Canetas, chaveiros, letras e placas: cada peça começa com as suas escolhas e termina feita à mão." |
| 6 | Início, selos | "WhatsApp: sempre disponível". "Qualidade: artesanal premium" | Disponibilidade prometida. "Premium" é superlativo | "WhatsApp: tire dúvidas antes do pedido". "Feito à mão: sob encomenda". "Compra segura" e "Entrega: todo o Brasil" ficam ([F] PAC e SEDEX) |
| 7 | Início, depoimentos (`testimonials.tsx`) | Quatro depoimentos ilustrativos | Decisão da Ana | Remover a seção e o componente |
| 8 | Início, "Como funciona" | Quatro etapas, com "Pague 50% de entrada" | [F] Coerente com a loja: a entrada de 50% (`constants.ts`) e o PIX | Mantido |
| 9 | Cabeçalho, selos (`header.tsx`) | "Acompanhamento em tempo real" | [F] O acompanhamento mostra a etapa registrada pela loja, sem atualização automática. Fora do estoque do painel, nada usa tempo real | "Acompanhamento do pedido" |
| 10 | Cabeçalho, selos | "Pagamento seguro" | Genérico, mas não contraria o catálogo | Opcional: "Pagamento por PIX" ([F] é a única forma) |
| 11 | Menu de coleções e assistente (`header.tsx` e `step-product.tsx`, com textos duplicados) | Chaveiros: "Artesanais em resina colorida". Letras e Placas sem texto, com o padrão "Peças exclusivas artesanais". Porta-alianças: "Perfeitos para casamentos". Lembranças: "Kits e presentes especiais" | A resina depende de F1. Os textos das categorias vazias apareceriam se elas ganhassem produtos | Canetas: "Com as suas cores, glitter e nome". Chaveiros: "Com a profissão que você escolher". Letras: depende de F6. Placas: "Personalizadas sob encomenda". Os das categorias vazias saem. [R] Uma fonte só para os dois lugares |
| 12 | Cabeçalho, código | O comentário "Mais Vendidos — dropdown" e a variável `isBestsellerOpen` | Nome antigo, sem efeito na tela | Renomear para "Coleções" |
| 13 | Minha conta (`minha-conta-content.tsx`) | "Veja o status atualizado em tempo real" | O mesmo do item 9 | "Veja a etapa atual do pedido" |
| 14 | Página do produto sem descrição (`produto/[id]/page.tsx`) | "Cada peça da Essência Arte é confeccionada artesanalmente em resina… Você escolhe cores, glitter, nome e adicionais…" | Falta o "&" no nome. A resina depende de F1. A Placa não tem adicionais | "Cada peça da Essência & Arte é feita à mão e personalizada sob encomenda, com as opções disponíveis para este produto." Com as seis descrições preenchidas, este texto só aparece num produto novo sem descrição. A frase do envio "para todo o Brasil" fica |
| 15 | Metadados do site (`layout.tsx`) | Descrição: "…Canetas, chaveiros, porta-alianças e lembranças personalizadas feitas com amor." Palavras-chave com "porta-alianças" e "lembranças personalizadas" | Não há porta-alianças nem lembranças no catálogo | Descrição: "Peças artesanais personalizadas sob encomenda: canetas, chaveiros, letras e placas feitos à mão." Palavras-chave: sem as duas, e com "letras personalizadas" e "placas personalizadas". A descrição do Open Graph fica |

**Fica como está** [F]:
- o rodapé;
- o chamado final ("Transformamos ideias em lembranças únicas"), que é subjetivo e não promete nada do catálogo;
- os números de "Nossa história" (100% artesanal, à mão, único), que batem com os fatos da loja.

**[I] A lista das categorias está escrita nos textos 1, 5 e 15.** Ela envelhece se o catálogo mudar. [R] Aceitar, porque o texto é curto e revisto junto com o catálogo. Gerar o texto pelas categorias seria complexidade sem ganho, com só quatro categorias.

### 4.1 A implementação (PR #108, publicado em 2026-12-31)

A Ana autorizou a implementação local dos itens aprovados que independem das decisões pendentes, com o PR para revisão e a identidade visual preservada. [F] Situação de cada item:

| Itens | Situação |
|---|---|
| 1 a 7, 9 e 11 a 15 | Implementados, com as ressalvas abaixo |
| 8, "Como funciona" | Mantido, como proposto |
| 10, "Pagamento por PIX" | Não feito. Era opcional, e a Ana não o escolheu |
| 11, o texto de Letras | "Com a letra e o nome que você escolher", que segue a regra da Letra Nome (seção 3.7). Foi ao ar logo depois da aplicação dessa regra |
| A resina (itens 1 e 4) | Fica de fora. Pela regra da Ana de 2026-12-31, material não confirmado não entra na vitrine nem nas descrições. Os itens 11 e 14 já não a citavam na proposta, então a loja deixa de dizer "resina" |

**As divergências da proposta, com evidência:**
- **O slide 1 ficou mais curto:** "Canetas, chaveiros, letras e placas artesanais, personalizados sob encomenda.".
  - [F] O texto aprovado ocupava três linhas no celular, num banner de altura fixa (280 px). O botão descia, e os indicadores de slide caíam sobre ele (capturas locais, antes e depois).
  - O texto curto volta às duas linhas do original e mantém a lista das categorias. Saiu só "com as cores e os detalhes que você escolher", que os slides 2 e 3 já dizem.
- **O selo "A partir de" é calculado,** e não retirado. A proposta deixava as duas opções.
  - O cálculo mantém o visual e acompanha o preço do catálogo: é o menor preço base publicado da categoria (`menorPrecoPorCategoria`, em `src/lib/vitrine.ts`).
  - Sem produto publicado, o selo some.
- **Os ícones acompanham os rótulos:**
  - no slide 1, a mão com coração no lugar do presente;
  - no slide 3, a chave no lugar da etiqueta de preço;
  - no selo "Feito à mão", a mão com coração no lugar da estrela.

  As cores, a tipografia, os emojis e o arranjo ficam iguais.
- **As entradas `porta-aliancas` dos mapas de emoji e de ícone saíram.** [F] Essa categoria não existe no banco de produção, e as entradas não tinham efeito.
- **A fonte única** (item 11): `descricaoDaCategoria`, em `src/lib/vitrine.ts`, usada pelo cabeçalho e pelo assistente.

**Encontrados na conferência e deixados para o acabamento (etapa 5)** [F], porque já existiam antes:
- no celular, as setas do banner ficam sobre o texto dos slides, e os indicadores encostam no botão;
- o botão flutuante do WhatsApp cobre o último selo do início quando a tela para ali.

**Os testes:**
- **unidade:** 798 de 798. O arquivo novo, `tests/unit/vitrine.test.ts`, tem 7 testes:
  - o selo calculado;
  - a fonte única;
  - uma varredura do código da loja contra as promessas retiradas.
- **navegador** (`pnpm test:vitrine`): 12 de 12, com 4 verificações novas, no computador e no celular:
  - os três rótulos do banner, nenhuma promessa e nenhum depoimento;
  - o selo pelo menor preço;
  - o cabeçalho, o menu de coleções e os metadados.

  Três delas falham com o código anterior. A do selo passa nos dois casos, porque o preço fixo antigo coincide com o banco local; por isso o cálculo tem teste de unidade.
- **`pnpm test:montagem`:** 10 de 10.
- **lint e typecheck** sem erros.
- **Não rodados:**
  - `test:hidratacao`, que exige parar o app local e fazer dois builds;
  - `test:demonstracao`, que exige reiniciar o app no modo demonstração.

  As mudanças não tocam no código específico desses dois casos.

## 5. As fotos

### 5.1 O que foi verificado [F]

- **A origem das 15 fotos publicadas:**
  - só uma passou pelo envio do app: a da Caneta Avião editada com IA;
  - as outras 14 vêm do cadastro de abril, anterior ao envio atual (2026-12-22): 11 estão fora da pasta do app, e 3 estão dentro dela com o nome original.
- **O nome original do arquivo é público:** ele faz parte do endereço da imagem, que aparece no código da página.
- **O que os 14 nomes contêm:**
  - 4 têm uma palavra além dos termos do produto e do aparelho, que pode ser um primeiro nome;
  - nenhum tem sobrenome, telefone, número de pedido nem termo de pedido;
  - os números longos dos três nomes da Placa são carimbos de tempo.
- **Os metadados da câmera:**
  - 8 das 14 fotos guardam EXIF e XMP (as 3 da Caneta Angel, as 2 da Caneta Nome, as 2 da Letra Nome e uma da Placa): o fabricante e o modelo do celular, o programa, a data da foto, as notas do fabricante e um identificador da imagem;
  - nenhuma tem a localização (GPS), o autor, os direitos autorais, o nome do dono nem o número de série.
- **O tamanho:**
  - as 14 têm até 2,1 MB, em JPEG ou PNG, sem a redução do app;
  - [F] a loja mostra versões otimizadas pelo Next, e o visitante não baixa o original.
- **Os registros anteriores:** a prova das fotos (2026-12-27) já apontava um nome visível na Letra Nome (foto 1) e na Placa (foto 3), para a Ana conferir antes do envio à OpenAI. As duas foram enviadas com a autorização dela.

### 5.2 A avaliação

- **[I] O risco é baixo** pelo que dá para verificar sem olhar as fotos. Um primeiro nome numa peça de vitrine, ou num nome de arquivo, não identifica uma cliente sozinho. Ele só vira dado pessoal ligado a uma cliente quando vem com outro dado que a identifique: o nome completo, a data de um evento, um rosto, um contato ou um pedido.
- **[I] Os metadados** revelam o aparelho e a data da foto. Não revelam a cliente nem o lugar.
- **[L] Não presumo exposição.** A P1 decide (seção 2.4). Se alguma peça mostrar dado de cliente real, a foto sai ou é trocada por uma com nome fictício.

### 5.3 A recomendação

- **A ordem, decidida pela Ana na revisão:** primeiro a decisão foto a foto (seção 5.4), depois o reenvio de uma vez. Quando uma foto é mantida, a mesma imagem é reenviada pelo formulário.
- **[R] Reenviar as 14 fotos pelo formulário do produto,** mesmo sem dado pessoal. As vantagens [F]:
  - o nome do arquivo fica aleatório;
  - os metadados saem;
  - a foto é reduzida a 2.000 px;
  - a limpeza do app passa a cobrir os arquivos. Ela nunca remove os que estão fora da pasta do app.
- **Duas formas:**
  - **a)** a Ana, no painel, tira e põe de novo cada foto, a partir dos arquivos originais;
  - **b)** eu, pela automação do navegador, com o login dela, a partir das imagens públicas atuais, sem abri-las. [I] Gravar de novo um JPEG perde um pouco de qualidade.
- **Os arquivos antigos** continuam no armazenamento e acessíveis pelo endereço antigo até serem apagados. Apagar é uma operação destrutiva e precisa de autorização própria. [R] Apagar depois que a loja mostrar as fotos novas, com a lista conferida.
- **A edição com IA** continua opcional: foto a foto, com autorização, a cerca de US$ 0,06 cada.

### 5.4 A decisão por foto (revisão)

**O que pesa na decisão** [F]:
- **O corte da loja:**
  - a loja mostra cada foto num quadrado cortado ao centro (`object-cover`, em `product-gallery.tsx` e `product-image-carousel.tsx`);
  - as 14 fotos de abril são verticais ou horizontais, com proporção de 0,46 a 0,56 ou de 2,16. O quadrado mostra só de 46% a 56% do lado maior.
- **As medidas:**
  - são as da prova local de 2026-12-23 (`poc/imagens/local`, fora do Git), feitas sem olhar as fotos;
  - "cabe num quadrado" quer dizer que a peça, com 10% de margem, cabe num quadrado dentro da foto. Isso não garante que o corte central da loja a pegue inteira, porque a peça pode estar fora do centro;
  - nada novo foi medido: estes números já existiam.
- **A resolução:**
  - a página do produto pede a foto principal na largura da tela, no celular, e na metade dela, no computador (`sizes`, em `product-gallery.tsx`);
  - [I] num celular comum ou num monitor de alta densidade, isso costuma passar de 1.000 px;
  - **seis fotos** têm o lado menor de 704 a 851 px, a resolução de WhatsApp. São as fotos 1 e 3 da Caneta Avião, as duas do Chaveiro e as fotos 1 e 2 da Placa. O registro da prova local (`PROPOSTA-FERRAMENTAS-IA.md`, §5.1) dizia cinco;
  - [I] o navegador amplia essas seis, e elas tendem a parecer menos nítidas.
- **As canetas:**
  - [I] a área da peça é pequena porque ela é fina, e o que pesa é o comprimento;
  - [F] nenhuma das 7 fotos originais de canetas cabe com margem num quadrado.

**Os caminhos:**
- **Manter:** a peça aparece inteira e nítida no quadrado da loja, sem dado de cliente. Mesmo mantida, a foto é reenviada (seção 5.3).
- **Melhorar,** por uma destas formas:
  - reenquadrar ou recortar no celular, de graça;
  - reenviar o original em resolução maior (P3);
  - usar a edição com IA, paga, a cerca de US$ 0,06 por foto, com o envio à OpenAI autorizado foto a foto. [F] O "Aprimorar original" põe a peça inteira no quadrado e, para isso, pode estender o cenário, nunca a peça. Já foram enviadas à OpenAI a foto 1 da Caneta Angel, a foto 1 da Caneta Avião, a foto 1 da Letra Nome e a foto 3 da Placa.
- **Substituir:** uma foto nova, quando:
  - a peça está cortada na própria foto, o que nenhuma edição corrige sem inventar;
  - a resolução não basta;
  - há dado de cliente.

  [R] Para as fotos novas:
  - a peça inteira, com espaço em volta, pensando no quadrado (nas canetas, na diagonal);
  - fundo liso e claro, com luz natural difusa;
  - pelo menos 1.200 px no lado menor;
  - um nome fictício, quando a peça leva nome.

**A avaliação visual decide** (ressalva da Ana, 2026-12-31). Manter, melhorar, substituir ou excluir uma foto depende de olhar a foto, e não só das dimensões do arquivo. As medidas e os registros não decidem. Eles apontam o que vale conferir:
- **O que as medidas não veem:**
  - a nitidez real;
  - a luz e a fidelidade da cor à peça;
  - o enquadramento no quadrado da loja;
  - os reflexos da resina;
  - o que aparece na foto além da peça.
- **O que continua valendo sem olhar** [F]:
  - mesmo mantida, a foto é reenviada pelo formulário, por causa do nome do arquivo e dos metadados (seção 5.3);
  - **excluir uma foto do produto** é diferente de **apagar o arquivo do armazenamento**. As duas coisas exigem autorização, e nenhuma está autorizada agora.
- **Quem avalia:** a Ana. Eu não abro as fotos, pela restrição em vigor. São três formas possíveis:
  - **a)** nas páginas dos produtos, que já mostram o corte quadrado;
  - **b)** [R] numa página local de conferência, que eu monto sem abrir as imagens. Cada foto aparece inteira, ao lado do corte da loja, com as medidas, os pontos da tabela e um campo para a decisão e a observação. A foto inteira mostra o que o corte esconde. A página só lê os endereços públicos e não altera nada;
  - **c)** com uma autorização específica, eu vejo as fotos e faço uma pré-avaliação. Isso as envia à Anthropic, inclusive as duas que mostram um nome.

**A tabela.** A coluna da direita diz o que conferir na avaliação visual, e não a decisão.

| Foto | Hoje [F] | O que as medidas e os registros mostram [F] | O que conferir |
|---|---|---|---|
| Angel 1 (capa) | Abril, 1848×4000, com EXIF | Não cabe com margem. Parte da peça está cortada na própria foto (registro da etapa 8). Mostra o pompom, um adicional. Foi enviada à OpenAI na prova | Se o corte da peça compromete a foto. O fundo escuro. F2 e P2 |
| Angel 2 | Abril, 1848×4000, com EXIF | Não cabe com margem | Se a peça aparece inteira no quadrado. O fundo escuro |
| Angel 3 | Abril, 1848×4000, com EXIF | Não cabe com margem. Das três, é a que tem a maior área de peça (32%) | O mesmo da foto 2, e se serve de capa |
| Avião 1 (capa) | Abril, 720×1280, com 40 kB (compressão forte) | Não cabe com margem. A peça aparece inteira, e a foto 2 foi feita a partir desta | A nitidez. Se a foto 2 a substitui como capa, porque as duas mostram a mesma cena |
| Avião 2 | Pelo app, 1024×1024, sem metadados e com nome aleatório | Quadrada. Aprovada na etapa 8 | Se passa a ser a capa |
| Avião 3 | Abril, 720×1280, com 32 kB (compressão forte) | Não cabe com margem | A nitidez, e se os detalhes finos da peça se veem |
| Nome 1 (capa) | Abril, 4000×1848 (horizontal), com EXIF | Não cabe com margem. O quadrado da loja mostra 46% da largura | Se o quadrado corta as pontas da caneta ou o nome. P1 |
| Nome 2 | Abril, 4000×1848 (horizontal), com EXIF | O mesmo da foto 1 | O mesmo da foto 1 |
| Chaveiro 1 (capa) | Abril, 851×1843 | Cabe num quadrado. É o fundo com mais textura do catálogo | A nitidez em 851 px e o fundo |
| Chaveiro 2 | Abril, 851×1843 | Não cabe com margem | Se a peça aparece inteira no quadrado, e a nitidez |
| Letra 1 (capa) | Abril, 1848×4000, com EXIF | Cabe num quadrado. Mostra um nome. Foi enviada à OpenAI na prova | P1 |
| Letra 2 | Abril, 1848×4000, com EXIF | Não cabe com margem | Se a peça aparece inteira no quadrado |
| Placa 1 (capa) | Abril, 704×1472, PNG | Cabe num quadrado. A peça ocupa 44% da foto, a maior área do catálogo | A nitidez em 704 px |
| Placa 2 | Abril, 704×1472, PNG | Cabe num quadrado | A nitidez em 704 px |
| Placa 3 | Abril, 1848×4000, com EXIF | Não cabe com margem. A peça ocupa 10% da foto. Mostra um nome. Foi enviada à OpenAI na prova | Se a peça, pequena na foto, aparece bem no quadrado. P1 |

**Duas observações:**
- **O fundo das três fotos da Caneta Angel é o mais escuro do catálogo:** luminância de 95 a 107, contra 132 a 171 nas outras, numa escala até 255.
- **A Caneta Angel** (F2): [I] o nome do produto pode se referir a uma personagem de terceiros. Não presumo nada sem a resposta da Ana. [L] Se for, as opções são três:
  - manter a peça no portfólio, sem citar a personagem nos textos;
  - trocar as fotos por uma peça de desenho próprio;
  - despublicar o produto.

  [R] Em qualquer caso, nenhum texto da loja cita a personagem pelo nome.

A contagem de sugestões da versão anterior saiu, porque a decisão depende da avaliação visual.

[R] Com as respostas, a ordem natural é:
1. a avaliação visual da Ana, por uma das formas acima;
2. as fotos novas e as melhoradas;
3. o reenvio de tudo de uma vez;
4. a troca das capas;
5. a conferência na loja;
6. só então apagar os arquivos antigos, com autorização própria.

## 6. A sequência e as autorizações (revista em 2026-12-31)

A sequência foi decidida pela Ana na revisão. A avaliação dela vem logo depois.

1. ✅ **Os merges do #104 e deste documento (#105), com os deploys,** em 2026-12-31.
2. ✅ **As respostas da Ana:** as regras do catálogo de demonstração (seção 3.7), em 2026-12-31. Os fatos não confirmados ficam de fora das descrições.
3. ✅ **As regras da personalização** (seção 3.7): aplicadas na produção pelo painel em 2026-12-31, antes das descrições.
4. ✅ **As seis descrições:** geradas e salvas em 2027-01-01 (seção 7.2).
   - **primeiro um produto,** só com os fatos confirmados nas instruções e, na Angel e na Avião, a instrução de não descrever o que o nome sugere (seção 3.7). Essa geração também valida o refinamento (§4.1 da proposta das ferramentas), sem uma geração só de teste;
   - **se o texto cumprir os critérios,** vêm os outros cinco. Se não cumprir, as instruções são ajustadas num PR antes das demais gerações;
   - **o custo:** cerca de US$ 0,0002 por geração, ou US$ 0,0012 no total;
   - **a conferência:** eu confiro a fidelidade, e a Ana aprova. O salvamento é uma alteração do catálogo.
5. ✅ **As fotos:** avaliadas visualmente pela Ana, e encerradas sem alteração em 2027-01-01 (seção 7.3).
6. ✅ **A vitrine** (seção 4): os textos aprovados, no PR #108 (seção 4.1). Publicada em 2026-12-31, logo depois do passo 3, por causa do texto de Letras.
7. ✅ **A conferência final:** feita no salvamento das descrições, com as páginas, as meta descrições e a linha de base (seção 7.2). O registro é a seção 7.

**As gerações pagas previstas:** seis de descrição, por cerca de US$ 0,0012, além das fotos que a Ana autorizar.

### 6.1 A avaliação da sequência

- **As regras antes das descrições: concordo.** [F] Os dados da sugestão saem da personalização: os campos, as opções e as condições (`montarDados`, em `src/lib/ia/descricao/dados.ts`). Mudar o tassel, a letra ou o texto da Placa muda o texto da descrição.
- **A validação na própria produção das descrições: concordo.** [F] Nada é salvo sem revisão, então o risco fica contido. A única cautela é gerar um produto primeiro, para que um problema nas instruções apareça antes das outras cinco gerações.
- **Ajuste 1, uma rodada só para as regras e os fatos** [R]. As quatro regras dependem de um fato:
  - a R1, do que acompanha a peça;
  - a R2, do que é o adicional;
  - a R3, de F6;
  - a R4, de F7.

  Separar as regras dos fatos pediria duas rodadas de respostas.
- **Ajuste 2, as fotos em paralelo** [R]. [F] A descrição não usa as fotos, por isso a decisão sobre elas não atrasa as descrições. A Ana preferiu decidir primeiro as regras e as características. As fotos vêm depois, sem prejuízo para as descrições. O único ponto em comum é a P2, sobre os itens vendidos à parte que aparecem nas fotos, que entra nas instruções da descrição.
- **Ajuste 3, o material** [R]. Se todas as peças são de resina, o fato é geral:
  - ele entra agora nas instruções de cada geração;
  - depois passa para os fatos gerais da loja (`FATOS_DA_LOJA`, em `dados.ts`) no PR da vitrine, que já mexe nos textos da resina. Assim não é preciso um PR de código só para isso.
- **Uma alternativa considerada e descartada:** mostrar as fotos inteiras na loja (`object-contain`), em vez do corte quadrado.
  - Resolveria o corte sem mexer nas fotos.
  - Mas as fotos verticais ocupariam menos da metade do quadro e destoariam da foto quadrada da Caneta Avião.
  - **Revisto em 2027-01-01:** na etapa 5, a Ana aprovou a foto inteira, com ampliação, só na página do produto. Os cartões mantêm o corte quadrado ([`PROPOSTA-ACABAMENTO-UX.md`](PROPOSTA-ACABAMENTO-UX.md), entrega 2).

## 7. O encerramento da etapa (2027-01-01)

### 7.1 A decisão da Ana

O objetivo do projeto é demonstrar a qualidade de um software de comércio eletrônico de produtos personalizados, como portfólio, e não preparar um catálogo para operação comercial. Por isso:
- as seis descrições, as regras da personalização e os textos da vitrine bastam para a demonstração;
- as ferramentas de IA estão validadas em produção: a edição de fotos (etapa 8) e a sugestão de descrição, usada nas seis descrições;
- não haverá geração paga, tratamento, substituição nem exclusão de fotos só para melhorar o catálogo atual;
- a versão com IA da Caneta Avião é a candidata preferencial a capa. A troca fica para a próxima utilização do painel, sem uma sessão de administração só para isso;
- o registro vai na próxima entrega pertinente (a entrega 1 da etapa 5), sem PR nem deploy só de documentação.

### 7.2 As seis descrições (registro)

- **As gerações,** autorizadas pela Ana em 2026-12-31:
  - uma por produto, com a Caneta Angel primeiro, avaliada antes das outras;
  - registros 3 a 8 de `ia_chamadas`, em 2027-01-01, entre 00:14 e 00:15 UTC;
  - custo real de US$ 0,001278, contra US$ 0,0012 estimados (a Avião custou US$ 0,000392).
- **As instruções da administração,** por produto: o nome não autoriza deduzir tema, forma ou uso; nada de tinta, argola, material nem tamanho; uma ênfase diferente em cada um.
- **Uma lição:** a instrução da Avião ("Comece pelo nome…") conflitou com a regra do modelo para a primeira frase e deu uma abertura torta. Nas instruções, não mandar começar por outra coisa que não o produto.
- **A revisão:** eu fiz os ajustes editoriais sem nova chamada; depois, a Ana reescreveu os seis textos e os aprovou. Conferi a fidelidade: nenhuma inconsistência factual. Duas observações sem erro: a Letra Nome lista os complementos como lista fechada, sem o pingente; a Avião e a Placa têm a mesma estrutura de frase.
- **O salvamento:** pelo painel, com a Ana fazendo o login e o segundo fator, das 00:32:52 às 00:33:07 UTC de 2027-01-01. Uma só autenticação serviu para gerar e salvar.
- **A conferência:**
  - banco: 14 de 14. Só a descrição mudou; a versão da personalização sobe 1 a cada salvamento, como em todo salvamento pelo formulário, o histórico foi de 17 para 23 linhas, e as referências das condições foram regravadas com o mesmo conteúdo;
  - loja: 6 de 6 (texto, meta descrição e título). A meta descrição é cortada com "…" acima de 160 caracteres, em 4 dos 6 produtos;
  - montagem: 7 de 7;
  - linha de base: mudaram só os produtos, o histórico, as referências, `ia_chamadas` e o contador do catálogo.

### 7.3 As fotos (registro e limitações)

- **A avaliação:** feita pela Ana, com o apoio do ChatGPT, numa página local de comparação (fora do Git, sem incorporar ao aplicativo). A página mostrava a vitrine simulada, as 15 fotos inteiras contra o recorte e os números de cada uma. As fotos foram lidas pelos endereços públicos, sem envio a serviços de IA.
- **O resultado:** há oportunidades de melhorar a apresentação, mas não se justifica aprimorar cada produto.
- **As limitações que ficam** [F]:
  - a loja recorta todas as fotos no quadrado central, em todos os lugares. 14 das 15 não são quadradas, e o recorte mostra de 46% a 56% de cada uma;
  - sete fotos têm resolução abaixo do que a foto principal pede em tela 2× (1.168 px): Avião 1 e 3 (720 px), a versão com IA da Avião (1.024 px), Chaveiro 1 e 2 (851 px) e Placa 1 e 2 (704 px).
- **O que segue como melhoria do sistema** (etapa 5, entrega 2): a foto inteira com ampliação na página do produto. No painel (entrega 4): o aviso de foto não quadrada no envio e o botão "Tornar capa".

