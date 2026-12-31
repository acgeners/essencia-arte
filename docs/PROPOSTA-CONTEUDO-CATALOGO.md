# Conteúdo do catálogo e da vitrine: ficha e proposta (etapa 4)

> Escrito em 2026-12-31 para a Ana e os revisores, como a atividade B da etapa 4, autorizada pela Ana em 2026-12-31. A atividade A, o refinamento das instruções da descrição, está no PR #104.
>
> **Só proposta.** Nada foi alterado no catálogo, na vitrine nem no código, e não houve chamada paga. O banco foi lido em transação somente leitura. As fotos foram lidas pelos endereços públicos, sem abrir nenhuma imagem e sem registrar nomes de arquivo, endereços nem valores de metadados. O resto vem dos registros já existentes, sem refazer testes nem auditorias.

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
- **Na finalização do pedido:**
  - a embalagem normal, inclusa, ou para presente (R$ 3);
  - o envio por PAC (R$ 12,50), SEDEX (R$ 19,50) ou transportadora, ou a retirada. A Placa não tem transportadora.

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

### 2.4 O que depende da Ana

A Ana pode responder com frases curtas. Eu as transformo em instruções da sugestão de descrição e nos textos da vitrine.

1. **A resina:** todas as peças são de resina? Se não, quais não são?
2. **O tamanho aproximado** de cada peça, ou "não informar".
3. **Caneta Angel:**
   - o que o "Angel" é na peça;
   - a corrente vem com a caneta?
4. **Caneta Avião:** o que o "Avião" é na peça.
5. **Caneta Nome:** como o nome aparece.
6. **Chaveiro Profissões:**
   - como a profissão aparece;
   - o que é o adicional "Chaveiro" neste produto.
7. **Letra Nome:**
   - o que é a peça e para que serve;
   - como o cliente indica a letra.
8. **Placa personalizada:**
   - o que vai escrito e quantos caracteres cabem;
   - o uso;
   - como se fixa ou fica de pé.
9. **O tassel:** a peça com glitter já vem com um tassel? Ou o tassel só existe como o adicional de R$ 2? (seção 3.1)
10. **As ocasiões** em que a Ana quer que os textos falem de presente: aniversário, formatura, lembrança. Sem resposta, os textos não citam ocasiões.
11. **As fotos:** alguma peça fotografada foi feita para uma cliente real e mostra, além de um primeiro nome, algo que a identifique, como o nome completo, uma data com evento ou um rosto? (seção 5)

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
- **[I]** A regra pode ser intencional, se a peça com glitter já leva um tassel. Também pode ser uma sobra do assistente original. Só a Ana sabe (pergunta 9).
- **As propostas:**
  - **A, se o tassel vem com o glitter:** manter a regra e acrescentar uma ajuda ao campo ("O tassel acompanha a peça com glitter"). Falta dizer então o que é o adicional Tassel;
  - **B, se o tassel é só o adicional:** a condição passa a ser "Adicionais inclui Tassel". [F] O motor da loja aceita "inclui" em qualquer campo de escolha (`condicaoCumprida`, em `src/lib/montagem/motor.ts`). [I] É a opção mais coerente com o preço.
- **Onde mudar:**
  - no padrão de Canetas, que se propaga para a Caneta Angel e a Caneta Avião;
  - nas personalizações próprias da Caneta Nome, do Chaveiro Profissões e da Letra Nome.

### 3.2 O adicional "Chaveiro" no Chaveiro Profissões

- **[F]** Os cinco adicionais estão vinculados a todos os produtos, exceto à Placa. Isso inclui o "Chaveiro", de R$ 2,50, no Chaveiro Profissões.
- **[I]** Num chaveiro, o adicional "Chaveiro" parece redundante, ou então é outra coisa, como uma argola ou uma corrente.
- **[R]** A Ana diz o que é o adicional (pergunta 6). Se ele transforma a peça em chaveiro, deve ser desvinculado deste produto.
- **[R]** Na Letra Nome, a Ana confere se o tassel, o pompom, o pingente e a folha de ouro se aplicam à peça.

### 3.3 Letra Nome: não há como escolher a letra, e o nome é opcional e pago

- **[F]** Nenhum campo pede a letra. O nome é opcional, por R$ 2, com até 15 caracteres.
- **[I]** Se a peça é uma letra com um nome, a letra ou o nome deveria ser obrigatório. Talvez devesse estar incluído no preço, como na Caneta Nome.
- **[R] Depende do que a peça é** (pergunta 7). As opções:
  - um campo "Letra", obrigatório, com um caractere;
  - o nome obrigatório e incluído no preço, com a letra sendo a inicial dele;
  - manter como está.

### 3.4 Placa personalizada: o texto é opcional, pago e curto, e há dois campos vazios

- **[F] O texto:** o único é o "Nome personalizado", opcional, por R$ 2, com até 15 caracteres.
- **[F] Os campos vazios:** "Cor do tassel" e "Adicionais" não têm nenhuma opção vinculada, por isso não aparecem na loja. É a regra do motor, e os dados da IA seguem a mesma regra.
- **[I]** Numa placa de R$ 45, o texto costuma ser o centro da personalização, e 15 caracteres podem não bastar.
- **[R]** Depende do que vai escrito (pergunta 8). O texto pode passar a ser obrigatório e incluído no preço, com o limite que a Ana indicar. Os dois campos vazios podem sair: é só uma limpeza, sem efeito na loja.

### 3.5 O que está coerente [F]

- A Caneta Nome tem o nome obrigatório e incluído, por R$ 14. A Caneta Angel e a Caneta Avião com nome chegam aos mesmos R$ 14.
- No Chaveiro Profissões, "Qual profissão?" é obrigatório e só aparece com "Outra profissão".

### 3.6 Como aplicar

- **Pelo painel:** o editor de padrões e o formulário do produto, sem migration.
- **A autorização:** são alterações do catálogo de produção. A Ana as faz, ou eu as faço pelas mesmas funções do painel, como na 3a.
- **A ordem:** cada mudança gera uma nova versão da personalização. As descrições vêm depois, porque dependem dela.

## 4. A vitrine e os textos institucionais

Os textos propostos usam só fatos verificados. Os trechos entre colchetes, como "[em resina]", dependem da pergunta 1.

| # | Onde | Hoje | Por que muda | Proposta |
|---|---|---|---|---|
| 1 | Banner, slide 1 (`promo-banner.tsx`) | Rótulo "Dia das Mães". "Surpreenda com uma peça exclusiva em resina artesanal. Cada detalhe personalizado com amor." Botão "Ver kits de presente" | Data comemorativa fixa no código, que aparece em dezembro. Não há kits | Rótulo "Feito à mão". Título "Presentes únicos, feitos à mão." (mantido). "Canetas, chaveiros, letras e placas artesanais [em resina], personalizados sob encomenda com as cores e os detalhes que você escolher." Botão "Personalizar uma peça" |
| 2 | Banner, slide 2 | Rótulo "Mais vendido". "Personalize com seu nome, cores favoritas e glitter. Uma caneta única, como você." Selo "A partir de R$ 12,00" fixo | Não há base de vendas: a loja está em modo demonstração. O preço fixo no código pode ficar errado sem aviso ([L] a oferta vincula, CDC art. 30) | Rótulo "Destaque". "Escolha as cores e, se quiser, acrescente glitter e um nome. Cada caneta é feita sob encomenda." [R] Calcular o selo pelo menor preço publicado da categoria, ou retirá-lo |
| 3 | Banner, slide 3 | Rótulo "Promoção". "Chaveiros para toda ocasião." "Do simples ao sofisticado: chaveiros artesanais personalizados para presentear ou usar." | Não há promoção. Há um só chaveiro | Rótulo "Coleção". Título "Chaveiros com a sua profissão." "Escolha a profissão e as cores, e acrescente um nome se quiser." Botão "Ver chaveiros" (mantido) |
| 4 | Início, "Nossa história" (`page.tsx`) | "Somos uma ateliê especializada em peças de resina artesanal, onde cada item é criado à mão…" | "Uma ateliê": a palavra é masculina. A resina depende da pergunta 1 | "Somos um ateliê de peças artesanais [em resina], feitas à mão e personalizadas sob encomenda." A frase seguinte, sobre o valor de um presente personalizado, fica |
| 5 | Início, "Nossa história" | "De canetas a porta-alianças, tudo começa com a sua ideia e termina em uma peça única que conta a sua história." | Não há porta-alianças no catálogo | "Canetas, chaveiros, letras e placas: cada peça começa com as suas escolhas e termina feita à mão." |
| 6 | Início, selos | "WhatsApp: sempre disponível". "Qualidade: artesanal premium" | Disponibilidade prometida. "Premium" é superlativo | "WhatsApp: tire dúvidas antes do pedido". "Feito à mão: sob encomenda". "Compra segura" e "Entrega: todo o Brasil" ficam ([F] PAC e SEDEX) |
| 7 | Início, depoimentos (`testimonials.tsx`) | Quatro depoimentos ilustrativos | Decisão da Ana | Remover a seção e o componente |
| 8 | Início, "Como funciona" | Quatro etapas, com "Pague 50% de entrada" | [F] Coerente com a loja: a entrada de 50% (`constants.ts`) e o PIX | Mantido |
| 9 | Cabeçalho, selos (`header.tsx`) | "Acompanhamento em tempo real" | [F] O acompanhamento mostra a etapa registrada pela loja, sem atualização automática. Fora do estoque do painel, nada usa tempo real | "Acompanhamento do pedido" |
| 10 | Cabeçalho, selos | "Pagamento seguro" | Genérico, mas não contraria o catálogo | Opcional: "Pagamento por PIX" ([F] é a única forma) |
| 11 | Menu de coleções e assistente (`header.tsx` e `step-product.tsx`, com textos duplicados) | Chaveiros: "Artesanais em resina colorida". Letras e Placas sem texto, com o padrão "Peças exclusivas artesanais". Porta-alianças: "Perfeitos para casamentos". Lembranças: "Kits e presentes especiais" | A resina depende da pergunta 1. Os textos das categorias vazias apareceriam se elas ganhassem produtos | Canetas: "Com as suas cores, glitter e nome". Chaveiros: "Com a profissão que você escolher". Letras: depende da pergunta 7. Placas: "Personalizadas sob encomenda". Os das categorias vazias saem. [R] Uma fonte só para os dois lugares |
| 12 | Cabeçalho, código | O comentário "Mais Vendidos — dropdown" e a variável `isBestsellerOpen` | Nome antigo, sem efeito na tela | Renomear para "Coleções" |
| 13 | Minha conta (`minha-conta-content.tsx`) | "Veja o status atualizado em tempo real" | O mesmo do item 9 | "Veja a etapa atual do pedido" |
| 14 | Página do produto sem descrição (`produto/[id]/page.tsx`) | "Cada peça da Essência Arte é confeccionada artesanalmente em resina… Você escolhe cores, glitter, nome e adicionais…" | Falta o "&" no nome. A resina depende da pergunta 1. A Placa não tem adicionais | "Cada peça da Essência & Arte é feita à mão e personalizada sob encomenda, com as opções disponíveis para este produto." Com as seis descrições preenchidas, este texto só aparece num produto novo sem descrição. A frase do envio "para todo o Brasil" fica |
| 15 | Metadados do site (`layout.tsx`) | Descrição: "…Canetas, chaveiros, porta-alianças e lembranças personalizadas feitas com amor." Palavras-chave com "porta-alianças" e "lembranças personalizadas" | Não há porta-alianças nem lembranças no catálogo | Descrição: "Peças artesanais personalizadas sob encomenda: canetas, chaveiros, letras e placas feitos à mão." Palavras-chave: sem as duas, e com "letras personalizadas" e "placas personalizadas". A descrição do Open Graph fica |

**Fica como está** [F]:
- o rodapé;
- o chamado final ("Transformamos ideias em lembranças únicas"), que é subjetivo e não promete nada do catálogo;
- os números de "Nossa história" (100% artesanal, à mão, único), que batem com os fatos da loja.

**[I] A lista das categorias está escrita nos textos 1, 5 e 15.** Ela envelhece se o catálogo mudar. [R] Aceitar, porque o texto é curto e revisto junto com o catálogo. Gerar o texto pelas categorias seria complexidade sem ganho, com só quatro categorias.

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
- **[L] Não presumo exposição.** A pergunta 11 decide. Se alguma peça mostrar dado de cliente real, a foto sai ou é trocada por uma com nome fictício.

### 5.3 A recomendação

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

## 6. A sequência e as autorizações

1. **As respostas da Ana** (seção 2.4) e a revisão deste documento.
2. **O PR #104, das instruções da descrição:**
   - o merge, com autorização própria;
   - depois, uma geração no Chaveiro Profissões, com os mesmos dados de 2026-12-31, para comparar as duas versões. É paga, a cerca de US$ 0,0002.
3. **As correções da personalização** (seção 3), pelo painel: alteração do catálogo, com autorização. Vêm antes das descrições.
4. **As fotos** (seção 5): o reenvio e, se a Ana quiser, a edição com IA. Alteração do catálogo, com autorização.
5. **As seis descrições:**
   - uma geração por produto, com os fatos da ficha nas instruções, a cerca de US$ 0,0013 no total;
   - eu confiro a fidelidade, a Ana aprova, e o salvamento é uma alteração do catálogo;
   - essas gerações também validam os cenários que ficaram para o uso normal (§4.1 da proposta das ferramentas): as instruções, "Usar" e o salvamento.
6. **A vitrine** (seção 4): um PR de código com os textos aprovados. O merge depende de autorização.
7. **A conferência final:**
   - as páginas dos produtos, as meta descrições e o modo demonstração;
   - a comparação com a linha de base;
   - o registro.

**As gerações pagas previstas:** até 7 de descrição, por cerca de US$ 0,0015 no total, além das fotos que a Ana autorizar.
