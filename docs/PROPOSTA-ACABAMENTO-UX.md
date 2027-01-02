# Etapa 5: acabamento visual e de UX

> **Situação em 2027-01-02: etapa encerrada.** A avaliação e a proposta foram aprovadas pela Ana, junto com os alinhamentos da §2. As **quatro entregas** estão **em produção** desde 2027-01-02 (#109, §5.5; #110, §6.6; #111, §7.8; #112, §8.9). A **avaliação final** de acessibilidade e desempenho (§10) encontrou cinco defeitos, corrigidos no PR da avaliação e cobertos por testes. A etapa se encerra com a publicação dessas correções (§10.6).
>
> **Objetivo** (decisão da Ana, 2027-01-01): demonstrar a qualidade de um software de comércio eletrônico de produtos personalizados, como portfólio. As melhorias devem beneficiar o sistema **independentemente dos produtos cadastrados**. O aprimoramento individual do catálogo não é retomado (etapa 4 encerrada: [`PROPOSTA-CONTEUDO-CATALOGO.md`](PROPOSTA-CONTEUDO-CATALOGO.md), §7).

Legenda: [F] fato verificado; [I] inferência; [R] recomendação.

## 1. Como foi avaliado

- **Planejamento:** o diagnóstico (§0 e §5 a §7), a §6 do [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md), o VF-16 e a §8.7 de [`MELHORIAS-PAINEL.md`](MELHORIAS-PAINEL.md).
- **Código:** duas revisões só de leitura, uma da loja e do checkout, outra do painel e das ferramentas de IA. Os achados principais foram conferidos no código.
- **Produção, só leitura:** só passaram leituras, e toda imagem foi trocada por uma imagem sintética. Nenhuma foto real foi baixada, e as capturas só mostram a interface.
- **Limites:** sem aparelhos reais. O painel foi avaliado pelo código.

## 2. Decisões e alinhamentos da Ana (2027-01-01)

**Aprovados:**
- a direção e a sequência das quatro entregas (§4);
- a grade única com filtros na vitrine;
- a foto inteira com ampliação na página do produto;
- o "Continuar" habilitado, que leva ao primeiro campo pendente, desde que a validação impeça o avanço inválido;
- o `@axe-core/playwright` como dependência de desenvolvimento, com uma referência inicial e verificações direcionadas já na entrega 1. A avaliação geral fica para o fim da etapa.

**Alinhamentos:**
- a alteração de uma peça da sacola contempla a substituição do item certo, o cancelamento, várias peças, a revalidação de preço e disponibilidade, as falhas, a compatibilidade com as sacolas gravadas e o fim do estado de alteração;
- nas próximas entregas, nada de elementos interativos aninhados nos cartões, e os produtos relacionados não são completados só para preencher espaço;
- as páginas e funções "Em breve" fora do escopo podem ter o acesso ocultado, sem implementar nada novo;
- o WhatsApp no modo demonstração pode virar uma indicação informativa discreta;
- a cor será avaliada depois, por comparação visual.

**Fora de escopo nesta etapa:** migrations, chamadas pagas, alterações no catálogo de produção e operações destrutivas. O merge depende de aprovação.

## 3. O que a avaliação encontrou

### 3.1 As duas hipóteses da avaliação das fotos

**O recorte quadrado** [F]:
- 14 das 15 fotos não são quadradas, e o recorte mostra de 46% a 56% de cada uma;
- a página do produto também recorta (`object-cover`, [`product-gallery.tsx`](../src/components/public/product-gallery.tsx)), e nenhuma tela mostra a foto inteira: 0 das 6 páginas têm ampliação;
- nos cartões, o recorte uniforme é o padrão de qualquer loja.

[R] Manter o recorte nos cartões e mostrar a foto inteira, com ampliação, na página do produto (entrega 2). Rejeitado por ora: um ponto focal por foto, que exigiria migration e uma interface nova no painel.

**A vitrine por categorias** [F, medido na produção]:
- no computador (1440×900), Chaveiros, Letras e Placas ocupam 1 de 4 colunas, com 75% da fileira vazia;
- o catálogo ocupa cerca de 2.500 px para 6 produtos, quase três telas; no celular, cerca de 2.300 px;
- "Ver todos" leva à montagem, e não a uma lista.

[R] Uma grade única com filtros por categoria, que serve a 6 ou a 60 produtos. Rejeitados: o layout condicional (dois layouts) e o carrossel por categoria (não resolve o vazio no computador).

### 3.2 Outros achados

**Fluxo de compra** [F]:
- revisar uma peça da sacola e salvar criava uma segunda peça. Reproduzido na produção, só no navegador;
- a sacola e o menu do celular não eram janelas: sem Esc, sem foco preso, e a página rolava por trás;
- a montagem só voltava ao topo no celular, o foco não acompanhava a troca de passo, e o valor ficava abaixo dos botões no celular;
- o formulário da compra não ligava os erros aos campos nem levava o foco ao primeiro erro.

**Base da loja** [F]:
- sem `h1` no início, na busca e na montagem;
- títulos com a marca repetida;
- nenhum `nav`;
- pontos de 6×6 px;
- o banner passa sozinho sem pausa;
- o cabeçalho fixo ocupa 193 px no computador e 125 px no celular, e as âncoras usam 144 px.

**Contraste** [F, calculado]:
- branco sobre a cor primária: 3,43:1;
- a primária sobre o fundo: 3,20:1;
- o mínimo para texto pequeno é 4,5:1.

Um tom como #9E6158 daria 4,88:1 e 4,55:1. É decisão de identidade visual.

**Painel** [F] (o que aparece nas capturas; ele não é público):
- o preço "30.00";
- o tipo cru no Estoque ("tassel_color"), embora o UI-9 esteja marcado como resolvido;
- dois padrões de título;
- páginas "Em breve";
- um caminho interno da documentação na tela;
- nenhuma foto de produto nas listas;
- a capa só muda pelas setas;
- o X da sugestão de descrição descarta o texto sem confirmar.

**Desempenho** [F]: resposta inicial com mediana de 38 a 49 ms e primeiro conteúdo entre 0,35 e 0,42 s, com as imagens bloqueadas. O EF-1 e o EF-3 continuam adiados.

## 4. As quatro entregas

| Entrega | Conteúdo | Esforço e risco | Critérios de aceite |
|---|---|---|---|
| **1. Sacola e montagem** | UI-13; alterar uma peça (UI-14); sacola e menu como janelas (UI-15); montagem (UI-16); formulário da compra (UI-17); referência de acessibilidade | Médio a grande; risco moderado (a sacola é o centro do checkout) | §5 |
| **2. Vitrine, cartões e produto** | Grade única com filtros; um só cartão, sem elementos interativos aninhados; Favoritos levando ao produto; foto inteira com ampliação e deslizar; relacionados só quando existem | Médio; risco baixo a moderado (âncoras e `test:vitrine`) | A grade funciona com 0, 1 e 7 ou mais produtos por categoria; os links de categoria do cabeçalho continuam funcionando; a foto inteira amplia por teclado e toque; capturas com imagens sintéticas nas proporções das 15 fotos, para a aprovação visual |
| **3. Base de acessibilidade, SEO e identidade** | `h1`, títulos, `nav`, link para pular ao conteúdo; sitemap com produtos; banner com pausa e menos movimento; alvos de 24 px; altura do cabeçalho nas âncoras; WhatsApp na demonstração como indicação discreta; texto mínimo de 12 px onde informa; a cor, depois da comparação visual | Médio; risco funcional baixo, visual moderado | Um `h1` por página; axe sem violações sérias nas páginas gerais; contraste AA se a cor for aprovada |
| **4. Painel e ferramentas de IA** | Cabeçalho de página comum; "30,00"; tipo em português no Estoque; `formatBRL`; menu lateral fixo; "Tornar capa"; miniaturas nas listas; o X da sugestão só recolhe; login com erro anunciado; aviso de foto não quadrada no envio; páginas "Em breve" ocultadas | Médio; risco baixo a moderado (baterias `painel-*`) | As telas das capturas com o mesmo padrão; nenhum valor cru nem caminho interno; a capa muda num clique |

**Fora de prioridade:**
- LAY-8 (o `noindex` já evita a indexação);
- EF-1, EF-3, EF-6 e UI-12;
- Minha conta (o cadastro está desligado);
- endereços de produto com nome, que exigiriam migration;
- ponto focal por foto;
- ajustes só cosméticos.

## 5. Entrega 1: sacola e montagem (em produção desde 2027-01-02)

### 5.1 O que mudou

**Alterar uma peça da sacola (UI-14)** ([`src/lib/montagem/edicao.ts`](../src/lib/montagem/edicao.ts), `wizard-store`, `cart-store`, `wizard-shell`, `cart-drawer`):
- A montagem guarda qual linha está alterando (`edicao`). Salvar troca essa linha no mesmo lugar (`substituirItem`), com o preço e o prazo do catálogo de agora, e com a disponibilidade conferida pelas mesmas regras do servidor. Um aviso no topo explica a alteração e oferece "Cancelar edição".
- **A peça alterada ganha um id novo.** O id da linha identifica a peça na compra (item 38), e a versão nova não é a mesma peça.
- **A linha sumiu da sacola** (removida ou comprada, nesta ou em outra aba): nada é acrescentado sozinho. O cliente escolhe "Adicionar como peça nova" ou "Descartar alterações".
- **A peça está numa compra enviada e ainda sem resposta:** não entra em alteração. A versão nova ficaria fora de uma compra que talvez vire pedido.
- **O estado de alteração termina** ao salvar, ao cancelar e ao começar outra peça por um link. A alteração não vira rascunho do produto.
- **Compatibilidade:** os estados gravados antes não têm o campo, e valem como peça nova. A peça de antes do bloco F é convertida como antes. As sacolas gravadas não mudam de formato.
- **Remover tem "Desfazer",** dentro da própria sacola. Como a sacola é uma janela, a página atrás fica inerte, e um aviso flutuante fora dela não receberia o clique.

**A sacola e o menu do celular são janelas (UI-15):**
- usam o `Sheet` do Base UI, que o painel já usava;
- o foco entra, fica preso dentro e volta ao botão de origem;
- o Esc fecha, e a página atrás não rola nem é lida pelo leitor de tela;
- o menu abre com o foco no título, e não na busca: no celular, focar o campo abriria o teclado sozinho;
- o botão do menu ganhou nome; o botão da sacola diz quantas peças há, começando pelo texto visível.

**UI-13:** cada tela da sacola (sacola, finalizar, pagamento) começa no topo, e o foco vai para o título dela.

**Montagem (UI-16):**
- o "Continuar" fica habilitado. Com pendência, ele não avança, leva o foco ao primeiro campo pendente e mostra o que falta ao lado do campo, ligado por `aria-describedby`. No resumo, uma pendência leva de volta à personalização;
- ao mudar de passo, em qualquer tamanho de tela, a página volta ao topo e o foco vai ao título do passo;
- no celular, antes do resumo, a navegação fica presa ao pé da tela com o valor da peça e o que falta. No último passo não, porque a barra ficaria alta demais com três botões;
- o indicador de passos ganhou lista, `aria-current` e nomes nos botões;
- no resumo, "Texto escrito corretamente" (uma conferência que ninguém fez) virou "Confira a escrita dos textos", e o estado pendente ganhou ícone próprio, não só outra cor;
- o botão do WhatsApp sobe acima da barra na montagem do celular.

**Formulário da compra (UI-17):**
- os erros ficam ligados aos campos (`aria-invalid` e `aria-describedby`);
- o foco vai ao primeiro campo com problema (entrega, nome, telefone, e-mail);
- `autocomplete` e tipos de campo;
- o CEP ganhou rótulo associado;
- as escolhas de entrega e de modalidade expõem o estado (`aria-pressed`);
- os campos travados da demonstração têm aparência de travados;
- na demonstração, a nota de pagamento não promete mais um QR Code.

**Teste automático de acessibilidade:** `pnpm test:acessibilidade`, com o `@axe-core/playwright`:
- as áreas desta entrega precisam estar limpas, menos o contraste, que aguarda a comparação de cores;
- as páginas gerais são comparadas com a referência inicial em [`tests/fixtures/acessibilidade-referencia.json`](../tests/fixtures/acessibilidade-referencia.json), gravada por modo.

### 5.2 Testes

| Bateria | Resultado |
|---|---|
| Unidade (`pnpm test`) | 813 de 813, com 15 novos em `tests/unit/sacola-edicao.test.ts` |
| Lint e tipos | Sem erros |
| `test:sacola` (novo) | Comum: 14 de 14, com o formulário da compra e os dois casos de concorrência (§5.3). Demonstração: 11 de 11 antes dos casos de concorrência |
| `test:acessibilidade` (novo) | 12 de 12 nos dois modos, com a referência inicial gravada para cada um |
| `test:montagem` | 10 de 10 nos dois modos, com as verificações do "Continuar" ajustadas ao comportamento aprovado |
| `test:demonstracao` e `test:vitrine` | 16 de 16 e 12 de 12 |
| `test:checkout`, `test:limites` e `test:conta` | 21 de 21, 11 de 11 e 7 de 7 |
| `test:fluxos`, `test:situacao`, `test:padroes` e `test:janelas` | 10 de 10, 16 de 16, 14 de 14 e 18 de 18 |
| `test:personalizacao` | 15 de 16, com a verificação da loja ajustada ao "Continuar" novo. A que falha é do ambiente: os 4 rascunhos da avaliação da IA, mantidos no banco local a pedido da Ana, levam o piso calculado pelos dados a O3 (o teste espera F2b). **Confirmado na `main` anterior (`14039a8`), com o mesmo banco: a mesma verificação falha ("piso O3\|O3"), 15 de 16.** Não é regressão |
| `test:hidratacao` (dois builds de produção) | 19 de 19 |

**Evidências visuais:** as capturas de antes e depois estão em [`docs/capturas/acabamento-entrega-1/`](capturas/acabamento-entrega-1/), tiradas no app local, no modo demonstração, com toda foto trocada por imagem sintética.

**Antes, no código anterior** (as mesmas capturas) [F]:
- depois de revisar, a sacola tinha 3 peças em vez de 2;
- no celular, a tela de pagamento abria rolada;
- o menu não era uma janela;
- "Continuar" sem a cor não fazia nada, e o foco ficava na página.

### 5.3 Concorrência entre abas (verificação pedida na revisão, 2027-01-01)

A sacola e o registro das compras são do aparelho (`localStorage`) e valem para todas as abas; cada aba fica sabendo das mudanças das outras pelo evento `storage`, que chega alguns milissegundos depois. As proteções que já existiam:
- toda mudança na sacola parte do que está gravado (item 38);
- a compra é gravada no aparelho antes do envio;
- o servidor nunca transforma a mesma linha em dois pedidos: uma compra com uma linha que já está num pedido recebe "já comprado", com o pedido existente, e a sacola tira as linhas dele.

**Começar uma compra enquanto outra aba salva a alteração da mesma peça:**
- **Falha reproduzida (cenário J do `test:sacola`):** outra aba registrou a compra da peça, e esta aba, sem o aviso ainda, salvava a alteração. A trava "peça numa compra sem resposta" olhava só a memória da aba. A compra virava pedido com a versão antiga, e a versão alterada ficava na sacola como outra linha. Não havia pedido duplicado da mesma linha (o servidor protege), mas a trava falhava dentro da janela.
- **Correção mínima:** na hora de salvar (e de começar a alteração), as compras são lidas do que está gravado, juntas com as da aba (`comprasDoAparelho`, em `compras-store`). É o mesmo princípio da sacola. O cenário J falha no código anterior e passa com a correção.
- **O caso inverso, sem mudança** [R]: a alteração é salva e outra aba confirma a compra antes do aviso. Nesse caso, a compra sai com a versão que aquela aba mostrava no momento da confirmação. A versão alterada tem id novo, continua na sacola e só vira pedido se o cliente a confirmar. Nada se duplica nem se perde. Detectar a divergência antes do envio mudaria o checkout, o fluxo mais sensível, sem um dano demonstrado.
- **A troca do id ajuda aqui:** se a versão alterada mantivesse o id, a compra dela seria respondida com o pedido antigo, e a alteração seria descartada sem aviso.

**"Desfazer" depois que a linha removida virou pedido em outra aba:**
- **Falha reproduzida (cenário K):** a peça voltava para a sacola. Uma nova confirmação receberia "já comprado" (sem segundo pedido), mas a sacola ficava incoerente.
- **Correção mínima:** o "Desfazer" confere as compras gravadas. Uma peça que já é pedido não volta, e a sacola avisa. O cenário K falha no código anterior e passa com a correção.

Nenhum mecanismo novo de sincronização foi introduzido.

**Limitação conhecida** (aceita pela Ana em 2027-01-02, sem reabrir o checkout): continua a janela de alguns milissegundos entre uma aba gravar a sacola e as outras receberem o aviso. No caso inverso acima, a compra sai com a versão que a aba que confirma mostrava, e a versão alterada fica na sacola. O servidor continua impedindo que a mesma peça vire dois pedidos.

### 5.4 Riscos remanescentes

- A sacola e o menu trocaram a animação do framer-motion pela do Base UI. O deslizar continua, a janela agora também esmaece, e a mola virou uma transição de 200 ms.
- O botão do WhatsApp sobe na rota da montagem inteira, também no último passo, onde não há barra. O tratamento dele fica para a entrega 3.
- O contraste das áreas tocadas continua abaixo de AA até a decisão da cor (entrega 3).

### 5.5 A publicação (2027-01-02)

- **As verificações pedidas na revisão,** antes do merge: a do `test:personalizacao` na `main` anterior e a concorrência entre abas (§5.3), as duas satisfatórias.
- **O merge e o deploy,** autorizados pela Ana depois das verificações: #109 por squash (`779c178`), às 00:49:38 UTC. O deploy de produção terminou às 00:50:08, com a CI verde no último commit (qualidade, segredos e a prévia da Vercel).
- **As verificações pós-publicação,** na produção (modo demonstração):
  - só leitura, com a compra simulada da demonstração (`simularCompra`, que não grava) e as imagens trocadas por imagens sintéticas;
  - 11 de 12 no roteiro: a montagem que orienta, a sacola como janela, alterar sem duplicar, cancelar, remover e desfazer, o axe na sacola, o menu do celular, a barra do celular e a compra simulada com a tela de pagamento no topo;
  - a que falhou era a expectativa do roteiro: a sacola tinha sido aberta sozinha depois de "Cancelar edição", um botão que deixa de existir, e o foco foi para um ponto lógico da página. Aberta pelo botão do cabeçalho, ela devolve o foco a ele (conferido à parte);
  - a guarda só deixou passar a compra simulada, e nada foi bloqueado;
  - linha de base antes e depois, sem mudança.

## 6. Entrega 2: vitrine, cartões e página do produto (em produção desde 2027-01-02)

### 6.1 O que mudou

**A vitrine do início** ([`vitrine-com-filtros.tsx`](../src/components/public/vitrine-com-filtros.tsx)):
- uma grade só, com filtros por categoria ("Todas" e as categorias com produto na loja, cada uma com a quantidade), no lugar das seções por categoria;
- o filtro vai para o endereço (`?categoria=`), e os links de categoria do cabeçalho, do menu do celular e da página do produto passaram a usá-lo;
- os links antigos (`/#canetas`) continuam funcionando;
- o HTML traz todos os produtos, e o filtro só esconde os outros; uma região de aviso anuncia a quantidade ao filtrar;
- o "Ver todos", que levava à montagem, saiu;
- [F, medido no app local com 7 produtos em 4 categorias] a distância entre o primeiro e o último cartão caiu de 1.813 para 452 px no computador e de 1.815 para 1.022 px no celular.

**O cartão único** ([`product-card.tsx`](../src/components/public/product-card.tsx)), no início, na busca, nos favoritos e nos relacionados:
- **sem elementos interativos aninhados** (alinhamento da Ana): o link principal é o nome, esticado sobre o cartão inteiro, e leva ao produto também pelo clique na foto. É um link de verdade, que abre em outra aba;
- "Personalizar" (que abre a montagem já no produto) e o favorito são irmãos do link, por cima dele;
- o nome da categoria aparece no cartão, útil agora que a grade é uma só;
- com mais de uma foto, um indicador sempre visível ("3 fotos"), no lugar das setas e dos pontos que só apareciam com o mouse e não funcionavam no toque;
- o favorito ganhou nome acessível com o produto e estado (`aria-pressed`).

**Favoritos:** o cartão leva ao produto (antes, nada levava), "Personalizar" abre a montagem no produto (antes, recomeçava do zero), a categoria aparece pelo nome (antes, pelo slug), e a lista vazia leva ao catálogo.

**Busca:** o mesmo cartão, com o nome da categoria.

**A página do produto** ([`product-gallery.tsx`](../src/components/public/product-gallery.tsx)):
- a foto principal aparece **inteira** (`object-contain`), e não recortada no quadrado; os cartões mantêm o recorte, como qualquer vitrine;
- um toque ou clique **amplia** a foto em tela cheia, com setas, teclado (← e →), deslizar no toque, contador e Esc;
- no toque, deslizar a foto principal também troca de foto;
- as miniaturas expõem a selecionada (`aria-pressed`).

**Relacionados:** o mesmo cartão, só da mesma categoria. Uma categoria com um produto não ganha a seção, sem preencher a lista com outros produtos (alinhamento da Ana).

**Removido:** o carrossel de fotos dos cartões (`product-image-carousel.tsx`), que só a vitrine usava.

### 6.2 Decisões técnicas

- **O filtro é o endereço:** a vitrine lê `?categoria=` com `useSearchParams`, sem estado próprio, e o botão só troca o endereço com `history.replaceState`, que o Next integra ao roteador. A página não é refeita no servidor, e a lista vem inteira no HTML. A primeira versão guardava o filtro num estado local iniciado pelo servidor, que divergia do endereço com o componente montado (§6.4).
- **As setas do teclado na ampliação são ouvidas na fase de captura:** o Base UI interrompe a propagação das teclas dentro da janela (visto numa sonda), e antes disso as setas não funcionavam.
- **A região de aviso da vitrine fica fora do ocultamento da janela da sacola:** o Base UI mantém acessíveis as regiões de aviso e os ancestrais delas, para os anúncios continuarem; o conteúdo da página continua oculto. O `test:sacola` passou a conferir o conteúdo, e não a tag `main` inteira.

### 6.3 Testes

| Bateria | Resultado |
|---|---|
| Unidade | 815 de 815 |
| Lint e tipos | Sem erros |
| `test:produtos` (novo) | 12 de 12: a grade e os filtros, o cartão, os favoritos, a foto inteira e a ampliação (teclado e toque), os relacionados, a sincronização do filtro com o endereço e uma categoria com oito produtos (§6.4) |
| Unidade da vitrine (novo) | 2 de 2: o catálogo vazio, e uma categoria inexistente no endereço |
| `test:vitrine` | 12 de 12 nos dois modos |
| `test:sacola` | Comum: 14 de 14. Demonstração: 13 de 13 |
| `test:montagem` | 10 de 10 |
| `test:acessibilidade` | 12 de 12 nos dois modos, sem regra nova nas páginas gerais |
| `test:conta` | 7 de 7 |
| `test:demonstracao` | 16 de 16 |
| `test:hidratacao` (dois builds de produção) | 19 de 19 |

**Capturas:** em [`docs/capturas/acabamento-entrega-2/`](capturas/acabamento-entrega-2/), tiradas no app local, no modo demonstração. Três produtos de ensaio, um por categoria como na produção, tinham fotos sintéticas nas proporções das fotos reais (verticais de 0,46 a 0,56, uma horizontal e uma quadrada) e foram apagados no fim. O "antes" foi tirado no código da `main` publicada. O catálogo local de exemplo tem um produto com nome de personagem de terceiros, que ficou arquivado durante as capturas e voltou a publicado no fim, pelas transições permitidas.

### 6.4 A sincronização do filtro com o endereço (verificação pedida na revisão, 2027-01-02)

- **Falha reproduzida** [F]: com o componente montado, o estado local iniciado por `categoriaInicial` divergia do endereço depois do `history.replaceState`. A chave de remontagem só mudava quando mudava a categoria vinda do servidor. Quatro casos falharam no teste novo:
  - entrar por uma categoria, trocar pelo filtro e voltar à primeira pelo cabeçalho: a grade ficava na segunda;
  - filtrar, abrir um produto e voltar pelo navegador: o endereço tinha a categoria, e a grade mostrava tudo;
  - com um filtro, o rodapé ("Produtos") e o logotipo: o endereço ficava sem filtro, e a grade continuava filtrada;
  - a âncora antiga (`#letras`) trocada com a página aberta: não filtrava.
- **Correção mínima:**
  - o filtro passou a ser lido do endereço (`useSearchParams`);
  - saíram o estado local, a chave de remontagem e a leitura no servidor;
  - a âncora antiga vira `?categoria=` ao abrir a página e a cada troca de âncora.
- **Resultado:** os quatro casos passam agora (`test:produtos`, cenário F).
- **Sete ou mais produtos numa categoria** (cenário G): uma categoria de ensaio com oito produtos mostra os oito, em fileiras de quatro no computador, e o botão diz a quantidade.
- **Catálogo vazio:** com mensagem própria e sem botões de filtro (teste de unidade). Esvaziar o catálogo local para um teste de navegador mexeria nos dados locais.

### 6.5 Riscos remanescentes

- **Foto inteira com fotos muito verticais:** ela ocupa cerca de metade da largura do quadro, com faixas laterais. É o preço de mostrar a peça inteira (decisão aprovada).
- **Botões de filtro no celular:** com nomes longos de categoria, eles quebram em mais linhas. Com as quatro categorias da produção, cabem em duas.
- **O banner, o contraste e o botão do WhatsApp** continuam para a entrega 3.

### 6.6 A publicação (2027-01-02)

- **A verificação pedida na revisão:** a sincronização do filtro com o endereço (§6.4), com a falha reproduzida e corrigida antes do merge.
- **O merge e o deploy,** autorizados pela Ana: #110 por squash (`4f3647b`), às 01:38:45 UTC. O deploy de produção terminou às 01:39:10, com a CI verde no último commit.
- **As verificações pós-publicação** na produção, só leitura (nenhuma ação do servidor liberada, imagens sintéticas): 6 de 6.
  - A vitrine tem 6 produtos e 5 botões de filtro, nenhum elemento interativo aninhado e o indicador de fotos.
  - O filtro acompanha o endereço pelo botão, pelo cabeçalho, pelo voltar do navegador, pelo rodapé e pela âncora antiga (com a página aberta e no acesso direto).
  - A página do produto mostra a foto inteira, com ampliação pelo teclado e o Esc. Os relacionados são só da mesma categoria.
  - Os favoritos levam ao produto.
  - No celular, os filtros cabem em duas linhas e deslizar troca a foto.
  - O axe no início mostrou só o que aguardava a entrega 3.
  - A linha de base ficou sem mudança.

## 7. Entrega 3: acessibilidade, SEO e identidade visual (em produção desde 2027-01-02)

### 7.1 A paleta acessível

**Mesma identidade, mais legível:** o rosé cobre da marca, mais escuro onde vira texto ou fundo de texto. A comparação visual está em [`docs/capturas/acabamento-entrega-3/paleta-comparacao.png`](capturas/acabamento-entrega-3/paleta-comparacao.png). Ela mostra a mesma folha de componentes nas duas paletas: botões (normal, passar o mouse, foco e desabilitado), textos, links, selos e filtros, com o contraste de cada par. As telas reais de antes e depois estão na mesma pasta.

| Papel | Atual | Proposta | Contraste (mínimo AA: 4,5:1 para texto; 3:1 para texto grande e contornos) |
|---|---|---|---|
| Primária (botões, links, destaques) | #BA7A72 | #95574F | branco sobre ela: 3,43 → 5,59; ela sobre o fundo: 3,20 → 5,22; sobre o fundo cinza-rosado: 2,85 → 4,64 |
| Passar o mouse | #A6685F | #7E4740 | 4,41 → 7,34 |
| Texto secundário | #8A6860 | #76564E | sobre o fundo cinza-rosado: 4,12 → 5,43 |
| Sucesso, aviso e erro (texto) | #6B9080, #C9884A, #B85050 | #3B6554, #8A5622, #A23E3E | nos selos (texto sobre o tom claro da própria cor): 2,84, 2,41 e 3,75 → 4,98, 4,63 e 4,76 |
| Rosado sobre o banner escuro | #BA7A72 | #D9A49B (novo: `--primary-claro`) | 4,94 → 7,87 |
| Decoração | — | #BA7A72 (`--brand`) | o rosé original, para o que é só decoração |

**Outros ajustes de cor:**
- o texto da faixa final do início passou de 70% para 90% de branco;
- o botão do slide 3 do banner passou a ter contraste suficiente;
- os verdes do WhatsApp no modo comum (o botão de enviar o comprovante e o botão flutuante) ficaram com contraste suficiente para o texto e o ícone.

**Resultado** [F, axe]: o axe não detectou violações nas telas e estados avaliados: as 9 páginas da loja e o finalizar, no computador e no celular, no estado inicial de cada página, com as regras de WCAG 2.0 a 2.2 nível AA, inclusive contraste e tamanho dos alvos. Antes eram de 1 a 27 violações de contraste por página. Isso não é uma certificação de conformidade integral com a WCAG:
- o axe não avalia estados de mouse e foco;
- ele deixa como "incompleto", sem medir, o texto sobre degradê, como o do banner;
- ele não substitui a avaliação com leitor de tela.

Esses pontos foram medidos à parte na revisão antes do merge (§7.7). A paleta foi aprovada em 2027-01-02 e fica no commit `dc6a0d9` do PR.

### 7.2 Acessibilidade e SEO

- **Títulos e estrutura:**
  - um `h1` por página (no início e na montagem, só para leitores de tela; na busca, visível);
  - títulos sem a marca repetida;
  - `nav` no cabeçalho ("Categorias") e nos grupos de links do rodapé;
  - "Pular para o conteúdo" como primeiro Tab.
- **Sitemap:** com as páginas dos produtos publicados e a da demonstração.
- **Banner (WCAG 2.2.2):**
  - botão de pausa;
  - a passagem para com o mouse em cima; o foco de teclado a para até o cliente retomar (padrão de carrossel do WAI-ARIA); com a preferência por menos movimento, não passa sozinha;
  - pontos com 32 px de área;
  - semântica de carrossel e um aviso só para leitores de tela quando está parado;
  - no celular, as setas saíram de cima do texto e foram para a barra de controles.
- **Menos movimento:** as animações do framer-motion (banner, janelas) seguem a preferência do sistema (`MotionConfig`).
- **Âncoras abaixo do cabeçalho fixo:** a altura real do cabeçalho vira a variável `--altura-cabecalho` e o recuo das âncoras do conteúdo (`scroll-margin-top`). O resumo da montagem também gruda abaixo dele.
- **Texto mínimo de 12 px** onde ele informa, na loja. O painel fica para a entrega 4. Casos corrigidos:
  - os nomes das cores;
  - o acréscimo e o "Sem estoque";
  - a faixa da demonstração;
  - o menu de categorias;
  - os selos de confiança;
  - o "Meu pedido".
- **Botões e campos:**
  - o botão de mostrar a senha ganhou nome e estado e entrou no Tab (LAY-7);
  - a busca do cabeçalho ganhou rótulo;
  - "Coleções" ganhou `aria-expanded` e fecha com Esc.

### 7.3 O WhatsApp na demonstração (todos os acessos)

Na demonstração, um "WhatsApp" que não abre conversa dava a impressão de um canal que não existe. O modo comum fica como estava.

| Acesso | Na demonstração |
|---|---|
| Botão flutuante | Sai (também cobria o conteúdo no celular: LAY-7) |
| Cabeçalho ("Fale conosco pelo WhatsApp") | "Loja de demonstração", que leva à página da demonstração, na mesma aba |
| Rodapé ("Fale no WhatsApp") | "Sobre a demonstração", na mesma aba |
| Tela de erro da loja ("Falar no WhatsApp") | Sai, junto com o convite no texto |
| "Minha conta" (atalho de atendimento) | Sai (a área já fica fechada na demonstração) |
| Selo do início ("WhatsApp: tire dúvidas antes do pedido") | "Atendimento: pelo WhatsApp, na loja real" |
| Compra simulada ("Enviar comprovante no WhatsApp") | Fica desativado, com a explicação que já existia |

### 7.4 Problemas encontrados e corrigidos durante a entrega

- **Hidratação:** a preferência por menos movimento era lida no navegador já na primeira renderização e divergia do HTML do servidor. Agora é lida com `useSyncExternalStore`, que usa o valor do servidor durante a hidratação.
- **O aviso do banner:** ele envolvia o conteúdo do slide. Com a sacola aberta, o Base UI mantém as regiões de aviso acessíveis, então o título e o botão do banner vazavam para o leitor de tela. O aviso virou um texto à parte.
- **O recuo das âncoras:** a primeira versão usava `scroll-padding-top` no `<html>`. Com ele, o Chrome rolava a página ao levar o foco para as janelas fixas (sacola, menu). A troca por `scroll-margin-top` nos alvos do conteúdo resolveu. O `test:sacola` pegou o problema, e uma sonda isolou a causa.

### 7.5 Testes

| Bateria | Resultado |
|---|---|
| `test:base` (novo) | 9 de 9 no modo demonstração: `h1` e títulos, `nav` e o link para pular, o sitemap, o banner (pausa, foco, menos movimento, alvos e controles fora do texto), as âncoras, o texto mínimo, o botão da senha e o WhatsApp |
| `test:acessibilidade` | 12 de 12, agora com o contraste nas verificações direcionadas. A referência do modo demonstração foi regravada com as 14 páginas sem violações |
| `test:demonstracao` | 16 de 16, com a verificação do WhatsApp atualizada (nenhum acesso; a indicação no cabeçalho e no rodapé) |
| `test:vitrine`, `test:produtos`, `test:sacola`, `test:montagem` | 12 de 12, 12 de 12, 13 de 13 e 10 de 10 no modo demonstração |
| `test:hidratacao` (dois builds de produção) | 19 de 19 |
| Unidade | 815 de 815; depois da revisão (§7.7), com o teste novo dos estados da cor principal: 817 de 817 |
| Depois da revisão, no modo comum | `test:base` 9 de 9, agora exigindo também que o conteúdo fique visível abaixo do cabeçalho; acessibilidade 12 de 12; sacola 14 de 14; checkout 21 de 21; vitrine 12 de 12; produtos 12 de 12; montagem 10 de 10. Lint e tipos sem erros |

### 7.6 Riscos remanescentes

- **A cor muda a aparência da loja inteira:** mesmo matiz, mais escuro. A decisão é da Ana, pela comparação visual, e a reversão é um commit.
- **O contorno do foco mais forte vale para a loja e para o painel:** é a mesma cor da marca, sem transparência; só fica mais visível.
- **O `h1` do início e o da montagem são só para leitores de tela:** o banner troca de slide, e cada passo tem o seu título visível.
- **O selo "Atendimento pelo WhatsApp" da faixa do cabeçalho** continua na demonstração. É descrição da loja real e não um acesso, e a faixa do topo já diz que é uma demonstração.

### 7.7 Revisão antes do merge (pedido da Ana, a partir da revisão do ChatGPT)

**1. Estados de mouse na cor principal.**
- **O problema:** a comparação visual mostrava o token `primary-hover` (#7E4740), mas vários botões ainda usavam a cor principal translúcida com o mouse em cima. O texto branco ficava com:

| Estado | Contraste | Onde |
|---|---|---|
| `/85` | 4,1:1 | produto, montagem e favoritos |
| `/80` | 3,7:1 | componentes base de botão e selo, quando são links |
| `/90` | 4,5 a 4,6:1, no limite | banner, cartão, início, busca e a sugestão de descrição do painel |

- **A correção:** todos passaram a `primary-hover`, que dá 7,3:1. Um teste de unidade novo (`estados-da-cor-principal`) recusa a cor principal translúcida, de /20 para cima, em qualquer estado interativo. Os tons bem claros (/5 a /15), usados como fundo de destaque com texto na cor principal, continuam permitidos: medem 4,56:1 ou mais sobre o branco.
- **O contorno padrão do foco:** era a cor do `--ring` a 50%, com 2,0 a 2,1:1 sobre os fundos claros. Isso vem de antes da paleta; com a cor antiga era ainda mais fraco. Passou à cor inteira, com 5,2 a 5,6:1, sem mudar a paleta.

**2. Os três slides do banner.**
- **Por que a avaliação anterior não bastava:**
  - com menos movimento, o banner fica parado no primeiro slide, então só ele era avaliado;
  - em todos os slides, o axe deixa o texto sobre degradê como "incompleto", sem medir.
- **Como foi medido:** uma sonda mediu cada slide no computador e no celular, no pior ponto do degradê (o tom mais claro, com o brilho branco de 5% por cima). Ela cobriu o selo, o título, o destaque, a descrição, o selo "A partir de", o botão (normal, com o mouse em cima e com foco) e o contorno do foco.

| Slide | Elemento | Antes | Depois |
|---|---|---|---|
| 2 | Selo "A partir de" (branco a 70%) | 4,24:1 | branco a 90% |
| 3 | Selo do topo (`emerald-300`) | 4,35:1 | `emerald-200` |
| 3 | Botão com o mouse em cima (`emerald-600`) | 3,65:1 | `emerald-800`, que escurece em vez de clarear |

- **O foco:** o botão e os controles (pontos, pausa e setas) ganharam contorno branco explícito. O Chrome já desenhava um anel branco por fora do contorno padrão, mas a visibilidade não pode depender do navegador.
- **Resultado:** nenhuma falha nos três slides, nos dois aparelhos.

**3. "Pular para o conteúdo".**
- **O problema:** o link levava o foco ao `main`, mas o navegador o alinhava ao topo da tela, atrás do cabeçalho fixo (191 px no computador e 125 px no celular). O começo da página ficava escondido em 9 de 10 casos, nas 5 páginas medidas, abertas do topo ou já roladas. O recuo das âncoras valia para os alvos dentro do `main`, e não para ele.
- **A correção:** o `main` entrou na regra de recuo. Agora o conteúdo começa logo abaixo do cabeçalho nos 20 casos, e o foco continua no `main`.

**4. Sitemap.**
- **Domínio:** [F] o de produção é `https://essencia-arte.vercel.app`. Ele vem da variável `NEXT_PUBLIC_SITE_URL`, a mesma do robots e do `metadataBase`; o sitemap atual da produção já sai com esse domínio.
- **Conteúdo:** só páginas públicas indexáveis:
  - o início;
  - a montagem;
  - o acompanhamento;
  - a demonstração;
  - os produtos publicados, porque a consulta filtra a situação e rascunhos e arquivados ficam de fora.
- **O que fica fora:** o painel, o login, a API, a conta, a busca e os favoritos.
- **Verificação local:** os 9 endereços responderam 200 com `index, follow`.
- **Geração:** como a consulta lê a sessão, o sitemap é gerado a cada acesso, e não congelado no build. Um produto publicado depois do deploy entra sem novo deploy.
- **Sem mudança necessária.**

### 7.8 Publicação

- **Merge:** PR #111 por squash (`e59ffc8`), às 03:49:34 UTC de 2027-01-02, depois da revisão da §7.7 e com a `segredos` verde no último commit. A produção respondeu com a versão nova às 03:50:11.
- **Verificações na produção** (só leitura, imagens sintéticas, nenhuma ação do servidor): 8 de 10.
  - Passaram:
    - o sitemap (domínio de produção, as 4 páginas fixas e os 6 produtos publicados, nada do painel, do login, da API, da busca, dos favoritos nem da conta; o robots aponta para ele);
    - um `h1` por página e os títulos sem a marca repetida, nas 7 páginas, no computador e no celular;
    - nenhum acesso ao WhatsApp na demonstração;
    - o "Pular para o conteúdo" com o conteúdo abaixo do cabeçalho;
    - o botão do produto e o do slide 3 escurecendo com o mouse;
    - o contorno branco no banner.
  - **As 2 falhas**, iguais no computador e no celular: o axe acusou `label-content-name-mismatch` na página de um produto com várias fotos. O contador "1/3" ficava dentro do botão da foto principal, como texto visível fora do nome acessível (WCAG 2.5.3). Isso vem da entrega 2. O local não pegou porque a página avaliada era a de um produto com uma foto só, sem contador: é o limite já registrado do resultado do axe, que vale para as telas, os estados e os dados avaliados. A correção entrou na entrega 4 (§8.4), com uma verificação no `test:produtos` num produto de três fotos.
- **Banco de produção:** a linha de base, antes (`03-49-00`) e depois (`03-52-12`), difere só no horário da própria gravação.

## 8. Entrega 4: painel e ferramentas de IA (em produção desde 2027-01-02)

Autorizada pela Ana em 2027-01-02, junto com o merge da entrega 3. O pedido: considerar o efeito dos novos tokens no painel (navegação lateral, selos e formulários), priorizar a consistência visual, a produtividade e a correção dos problemas já identificados (§3 e §4), sem funções novas fora do escopo.

### 8.1 O que a avaliação do painel encontrou

Medido no painel local, no computador e no celular, com as 16 páginas, um pedido de apoio e imagens sintéticas [F]:
- **Menu lateral:**
  - no computador, subia com a página;
  - no celular, a gaveta fechada só saía da tela: os links continuavam no Tab e no leitor de tela, sem foco preso nem Esc;
  - os rótulos "Principal", "Catálogo" e "Gestão" tinham 10 px e a cor a 80%, com 3,96:1. Era a violação do axe em todas as páginas.
- **Títulos:**
  - dois padrões de `h1` (a fonte da marca em 30 px e a Inter em negrito, 24 px), com nomes que não batiam com o menu ("Gerenciar Produtos", "Controle de Estoque", "Gestão de Clientes");
  - títulos de aba em quatro formatos ("Home Admin", "Pedidos | Essência & Arte", "Clientes | Admin | Essência & Arte");
  - a página do pedido sem título próprio;
  - no Estoque, o título abaixo do quadro de reservas.
- **Valores:**
  - "30.00" no campo de preço ao abrir um produto;
  - o tipo cru no Estoque ("packaging", "extra");
  - "R$" montado à mão na lista de pedidos;
  - o caminho `docs/PROCEDIMENTO-MODO-DEMONSTRACAO.md` no aviso de demonstração.
- **Texto abaixo de 12 px:** 48 ocorrências no painel, mais os rótulos do gráfico de vendas. Esses rótulos encolhiam com a tela, e chegavam a cerca de 4 px no celular.
- **axe, além do menu:**
  - na lista de produtos, o botão de personalização com nome que não começava pelo texto visível (5) e o filtro de categoria sem nome (que também tirava o contorno do foco);
  - no pedido, o telefone do cliente como um link dentro de um botão e o verde do WhatsApp com 2,88:1;
  - no Financeiro, um link só distinguido pela cor (1,16:1).
- **Achados da §3 confirmados:**
  - nenhuma foto nas listas;
  - a capa só mudava pelas setas;
  - o X da sugestão de descrição descartava uma sugestão que já tinha contado na cota;
  - o erro do login não era anunciado, e o foco se perdia porque os campos ficam desabilitados durante o envio;
  - "Em breve" em Integrações, Configurações e no "Exportar" dos Relatórios.

### 8.2 Consistência e navegação

- **Cabeçalho comum** ([`cabecalho-da-pagina.tsx`](../src/components/admin/cabecalho-da-pagina.tsx)):
  - todas as páginas abrem com o mesmo título (a fonte da marca), a descrição e as ações à direita;
  - os nomes seguem o menu: Produtos, Categorias, Opções, Estoque, Clientes e "Início" no lugar de "Home";
  - o pedido mostra o botão de voltar e a situação ao lado do título;
  - o padding duplicado de Clientes, Estoque e da personalização saiu (LAY-5).
- **Títulos de aba:** um padrão só, pelo `title.template` do layout: "Pedidos · Painel | Essência & Arte". O pedido mostra o código ("Pedido #PED-…").
- **Menu lateral:**
  - fixo ao rolar no computador;
  - no celular, a gaveta virou o `Sheet` do Base UI, como o menu da loja na entrega 1: foco preso, Esc, o resto da página inerte e o foco de volta ao botão. Fechada, ela sai do documento, e fecha sozinha se a tela passar ao tamanho do computador;
  - rótulos de 12 px na cor secundária inteira, e o item atual com `aria-current`;
  - **Integrações e Configurações saíram do menu** (alinhamento da §2: as duas só tinham funções "Em breve"; as páginas continuam no endereço, sem link). O "Exportar" dos Relatórios saiu.
- **Texto mínimo de 12 px** em todo o painel (LAY-4). O gráfico de vendas passou a desenhar na largura real do contêiner, com rótulos de 12 px; com pouco espaço, mostra uma data sim, outra não.

### 8.3 Produtos e ferramentas de IA

- **Miniaturas:** a capa de cada produto na lista, no computador e no celular; sem imagem, um quadro neutro ao lado do selo "Sem imagem".
- **"Tornar capa":** cada imagem que não é a capa ganhou "Capa", entre as setas, que a leva para o primeiro lugar num clique. A ordem das outras se mantém.
- **Aviso de foto não quadrada:** o formulário lê a proporção de cada prévia (as enviadas agora e as já salvas) e lista as que não são quadradas: "no cartão da vitrine, aparecem recortadas no centro; na página do produto, inteiras".
- **"30,00"** no campo de preço ao abrir um produto (o leitor de preço já aceitava a vírgula).
- **Sugestão de descrição:** o X do canto só recolhe. A sugestão, as instruções e um pedido em andamento ficam guardados e voltam ao reabrir, e o aviso ao lado do campo diz isso. Só "Descartar" apaga.
- **Editor de fotos e sugestão:** textos de 12 px, e o selo "simulado" passou ao token `warning`, sem a cor fixa.
- **Tipos em português** no Estoque e nas Opções, por um mapa único ([`tipos.ts`](../src/lib/opcoes/tipos.ts)). O UI-9 estava marcado como resolvido, mas o Estoque ainda mostrava o nome interno.

### 8.4 Efeitos da paleta no painel e outras correções

| Onde | Antes | Depois |
|---|---|---|
| Rótulos do menu | 10 px, cor secundária a 80%: 3,96:1 | 12 px, cor inteira: 6,3:1 |
| Item atual do menu | rosé sobre rosé a 10% | igual, com `aria-current` (4,7:1) |
| Selo "Em produção" | cor principal sobre ela mesma a 15%: 4,27:1 sobre o fundo creme | `primary-hover`: 5,6:1 ou mais |
| Verde do WhatsApp no pedido (texto) | #1da851 sobre verde claro: 2,88:1 | #0C6535: 6,2:1 ou mais |
| "Enviar mensagem no WhatsApp" | branco sobre #25D366: 1,98:1 | branco sobre #0F7A40: 5,41:1 (com o mouse, #0C6535) |
| Link no texto do Financeiro | só a cor: 1,16:1 contra o texto | sublinhado |
| Filtro de categoria dos produtos | sem nome e sem contorno do foco | "Filtrar por categoria" e o anel do foco no quadro |
| Telefone do cliente no pedido | link dentro de um botão | um link só, com "Conversar no WhatsApp" para o leitor de tela |
| Erro do login | só visual; o foco se perdia | `role="alert"`, os campos apontam para ele e o foco volta à senha |

**Da entrega 2, na loja:** o contador "1/3" da foto principal saiu de dentro do botão (§7.8).

### 8.5 Borda dos campos (aprovada pela Ana em 2027-01-02)

[F] A borda dos campos (`--input`, #E5D2CA) mede 1,46:1 sobre o branco do cartão e 1,36:1 sobre o creme de dentro dos campos. O contorno que identifica um campo precisa de 3:1 (WCAG 1.4.11). Isso vem de antes da paleta (o `--input` não mudou na entrega 3) e vale para a loja e para o painel. O axe não mede isso.

[R] Trocar só esse token por #A08A84, um cinza-rosado da família da marca: 3,25:1 sobre o cartão e 3,03:1 sobre o creme. Os campos do painel que usavam a borda decorativa (`border-border`) passam ao mesmo token.
- **Comparação visual:** [`docs/capturas/acabamento-entrega-4/campos-comparacao.png`](capturas/acabamento-entrega-4/campos-comparacao.png). Mostra a mesma folha de formulário nas duas versões, com o foco e o erro.
- **Reversível:** a troca fica num commit separado, fácil de reverter se não for aprovada, como foi a paleta.
- **Decisão:** a Ana aprovou o #A08A84. A revisão seguinte conferiu os campos restantes e os fundos diferentes (§8.8).

### 8.6 Testes

| Bateria | Resultado (modo comum, app e banco locais) |
|---|---|
| `test:painel-base` (novo) | 10 de 10: cabeçalho comum e títulos de aba nas 14 páginas do menu; nenhum texto abaixo de 12 px, valor cru, caminho interno nem "Em breve"; o axe sem violações detectadas nas 14 páginas, no estado inicial; o menu fixo; a gaveta como janela; miniaturas, "Tornar capa" e o aviso de foto não quadrada; o erro do login anunciado; o login sem comunicação (§8.8); o contorno e o foco dos campos (§8.8) |
| `test:ia-descricao` | 22 de 22, com as verificações novas: o X recolhe sem descartar, e a sugestão volta ao reabrir; recolher durante uma geração que termina bem e durante uma que falha (§8.8) |
| `test:acessibilidade` | 14 de 14, com a verificação nova do contorno e do foco dos campos da loja nos dois aparelhos (§8.8) |
| `test:produtos` | 12 de 12, com o axe na página de um produto com três fotos (a falha da §7.8) |
| `test:janelas` | 18 de 18 (a gaveta do celular conferida como janela) |
| `test:personalizacao` | 15 de 16. A falha é o piso "O3\|O3", do ambiente: vem dos rascunhos locais da avaliação da IA e já acontecia na `main` anterior |
| Demais baterias do painel | catálogo 15/15, situação 16/16, melhorias 7/7, padrões 14/14, imagens 17/17, fotos com IA 23/23, status 7/7, pagamentos 8/8, fluxos 10/10, revisão 11/11, devolução 8/8, instantâneo 5/5, segundo fator 37/37 |
| Loja | `test:vitrine` 12/12 e `test:base` 9/9 |
| Unidade, lint e tipos | 817 de 817; sem erros |

Duas falhas da primeira rodada foram corrigidas e refeitas:
- **O foco do login:** o foco dado logo depois do erro às vezes chegava antes de o React reabilitar os campos. Ele passou para um efeito, que roda depois da atualização.
- **Um seletor de teste:** `getByLabel("Categoria")` passou a achar também o filtro "Filtrar por categoria". A busca foi restrita à janela do formulário.

### 8.7 Riscos remanescentes

- **Integrações e Configurações** continuam no endereço, sem link. Elas são informativas, e apagá-las seria implementar uma decisão que não foi pedida.
- **A gaveta do celular fecha ao passar para a tela do computador:** o comportamento antigo a deixava aberta fora da tela.
- **O título do início (`h1` "Início") é visível:** antes era "Home".
- **O gráfico de vendas mede a largura no navegador:** até a medição, usa a largura de referência, a mesma do servidor, então a hidratação não diverge.

### 8.8 Revisão antes do merge (pedido da Ana, a partir da revisão do ChatGPT)

**1. O login preso em "Entrando...".**
- **Confirmado [F].** O `catch` da chamada ao login descartava qualquer erro. O redirecionamento da action chega ao navegador como um erro do Next.js, e por isso o `catch` existia. Mas uma falha de comunicação (sem conexão, o servidor fora do ar, a action trocada por uma publicação) também caía ali, e o botão ficava em "Entrando..." com os campos desabilitados.
- **A correção:** o `catch` separa os dois casos com `unstable_rethrow`, a função pública do Next para reconhecer os próprios erros.
  - **O redirecionamento:** segue como antes. O roteador já está navegando, e o botão fica em "Entrando..." até a página trocar. Relançar o erro faria o Next navegar de novo, e por isso ele não é relançado.
  - **Qualquer outro erro:** reabilita o formulário e mostra "Não foi possível falar com o servidor. Confira a conexão e tente de novo; se continuar, recarregue a página.", com o foco na senha.
- **Teste:** o `test:painel-base` derruba o envio na rede e confere o aviso, o botão "Entrar", os campos habilitados e o foco. Com o código anterior, a bateria falhou nesse ponto. Todas as baterias do painel entram pelo formulário real (login, código, painel), então o redirecionamento normal segue coberto por elas.

**2. A sugestão de descrição recolhida durante uma geração.**
- **Confirmado [F]:**
  - recolhido o painel, o aviso "continua sendo gerada" não mudava quando o pedido terminava;
  - ao reabrir, `abrir()` apagava a falha, e um erro vindo com o painel recolhido nunca aparecia.
- **A correção:**
  - recolhido, o aviso ao lado do botão segue o estado atual: "continua sendo gerada", "ficou pronta e guardada", ou "não foi gerada (o motivo)";
  - reabrir não apaga mais a falha, que some ao gerar de novo, ao usar ou ao descartar;
  - reabrir só lê a cota, sem gerar de novo nem contar na cota.
- **Teste:** o `test:ia-descricao`, com o provedor simulado, retém o pedido na rota. Ele confere os dois casos (uma geração que termina bem e uma que falha), ambos com o painel recolhido, e que reabrir não manda pedido novo.

**3. As bordas dos controles que dependem delas.**
- **Como foi medido:** uma medida no navegador, do contorno e do foco de cada campo de texto, contra o fundo real de **fora** do campo. É o que o W3C faz nos exemplos do critério 1.4.11 ("the 'adjacent color' to the component would be the white external background"). Ela passou a fazer parte dos testes (`tests/helpers/contraste-dos-campos.mjs`).
- **Cobertura:**
  - na loja: cabeçalho, montagem, finalizar, endereço (com o CEP simulado), entrar e criar conta, acompanhamento e menu do celular;
  - no painel: as 14 páginas, o formulário do produto, a sugestão aberta e os formulários de um pedido de apoio (confirmar pagamento, registrar recebimento);
  - o campo de quantidade da devolução ao estoque ficou de fora da medição no navegador, porque precisaria de material reservado. Seu valor foi calculado.
- **Confirmados e corrigidos [F]:**

| Campo | Antes | Depois |
|---|---|---|
| "Instruções adicionais" e o texto da sugestão (painel) | `border-border`: 1,38:1 | `border-input`: 3,08:1 |
| Busca do cabeçalho, no computador e no menu do celular (loja) | `border-border`: 1,45 e 1,36:1 | `border-input`: 3,24 e 3,03:1 |
| Entrar e criar conta (loja) | `border-border`: 1,36:1 | `border-input`: 3,03:1 |
| Quantidade que volta ao estoque no cancelamento (painel) | `border-border`: cerca de 1,4:1 (calculado) | `border-input`: 3,02:1 (calculado, sobre `destructive/5` no cartão branco) |
| Quantidade com estoque baixo (painel) | `destructive/40`: 1,91:1 | `destructive`: 6,37:1. O texto "Atenção" continua indicando o estado |
| Campo obrigatório vazio no endereço (loja) | `primary/50`, mais clara que a normal: 2,1:1 (calculado) | `primary`: 5,2 a 5,6:1 (passa na medição do teste) |
| Foco da busca e dos campos da conta (loja) | a borda clareava e o anel era `primary/20`: 2,07 a 2,12:1 | o anel do token de foco, como nos outros campos: 5,2 a 5,6:1 |

- **Os fundos diferentes:** sobre os tons tingidos (`muted`, `primary/5`, `destructive/5`), o #A08A84 cai para 2,7 a 3,04:1. Na medição, todo campo nesses tons fica num cartão branco e passa com 3,02 a 3,08:1. A folga é pequena. [R] Um campo novo sobre `bg-muted` ou sobre o creme tingido precisaria de um tom mais escuro, por exemplo #977F78, com 3,1:1 sobre `muted`. O teste acusa esse caso.
- **Bordas decorativas:** a única que o token novo tinha escurecido sem necessidade era a do botão "Adicionar outro aplicativo" (Segurança), que tem texto. Ela voltou à borda decorativa. Continuam com o token, por serem o limite do controle: a moldura do filtro de categoria, a área de envio de fotos e o círculo de seleção do editor de fotos.
- **Resultado:** 23 campos no painel e 21 por aparelho na loja, todos com contorno e foco de 3:1 ou mais. É o que foi medido nessas telas e nesses estados: não é uma certificação de conformidade.

### 8.9 Publicação

- **Merge:** PR #112 por squash (`0635ebf`), às 06:44:19 UTC de 2027-01-02, depois da revisão da §8.8, com os testes e a CI verdes e a `segredos` verde no último commit (autorizado pela Ana sem nova rodada). A produção respondeu com a versão nova às 06:44:59.
- **Verificações na produção** (só leitura, imagens sintéticas, nenhuma ação do servidor): 10 de 10, no computador e no celular.
  - **A galeria:** nos 6 produtos publicados, todos com várias fotos, o contador "1/N" fica fora do botão da foto, e o axe não detecta violações nessas páginas. São as 2 falhas da §7.8, resolvidas.
  - **Os campos da loja:** contorno e foco de 3:1 no cabeçalho, no menu do celular, em entrar, em criar conta e no acompanhamento.
  - **O login sem comunicação:** com o envio bloqueado no navegador, o aviso aparece, o botão volta a "Entrar" e o foco vai à senha. Nenhum pedido chegou ao servidor.
  - **O painel sem sessão** leva ao login.
- **Banco de produção:** a linha de base, antes (`06-43-46`) e depois (`06-46-27`), difere só no horário da própria gravação.

## 9. Sequência

1. Entrega 1: ✅ em produção desde 2027-01-02 (#109).
2. Entrega 2: ✅ em produção desde 2027-01-02 (#110).
3. Entrega 3: ✅ em produção desde 2027-01-02 (#111).
4. Entrega 4: ✅ em produção desde 2027-01-02 (#112).
5. Avaliação final de acessibilidade e desempenho: ✅ feita em 2027-01-02 (§10), com as correções no PR da avaliação.
6. Etapa 6 (documentação e apresentação do portfólio), com as capturas do README tiradas depois do acabamento: proposta apresentada à Ana em 2027-01-02.

Cada entrega é um PR, com a documentação dentro, e o merge depende de aprovação.

## 10. Avaliação final de acessibilidade e desempenho (2027-01-02)

Prevista na §9 e no VF-16 (`docs/PLANO-VALIDACAO-FUNCIONAL.md`). Feita na produção, só leitura, logo depois da publicação da entrega 4 (`0635ebf`). Os estados que pedem interação foram avaliados no local. Os números são medidos [F]; as leituras estão marcadas.

### 10.1 Acessibilidade: cobertura

- **Produção, no Chromium:** computador (1366×900) e celular (iPhone 13), com menos movimento e imagens sintéticas. Só passaram leituras, e nenhuma ação do servidor.
  - **As 17 páginas públicas:** início, busca (com e sem resultado), os 6 produtos publicados, favoritos, montagem (com e sem produto), acompanhamento, demonstração, conta, login e a página de erro.
  - **O axe,** com as regras da WCAG 2.2 A e AA, nas 34 telas (17 páginas nos dois aparelhos).
  - **O teclado,** no computador: Tab do topo até voltar ao começo e Shift+Tab de volta, em cada página, com 447 paradas. Em cada parada, o indicador de foco contra o fundo de fora (1.4.11) e se o elemento focado ficou inteiro atrás do cabeçalho fixo (2.4.11).
  - **A reorganização:** as 17 páginas em 320 px de largura, o equivalente a 1280 px com 400% de zoom (1.4.10).
- **No local, modo comum:** os estados que uma leitura da produção não alcança.
  - **Na loja,** pelo `test:acessibilidade`: a montagem com pendência e o resumo, a sacola com "Desfazer", o finalizar, o endereço (com o CEP simulado), o menu do celular, entrar e criar conta.
  - **No painel,** pelo `test:painel-base`: as 14 páginas do menu, o formulário do produto, a sugestão de descrição e os formulários de um pedido de apoio, além das baterias do painel.

### 10.2 Acessibilidade: resultados

| Verificação | Na produção, antes das correções | Depois |
|---|---|---|
| axe, 34 telas | nenhuma violação detectada | igual |
| Contraste que o axe não decide ("incompleto") | 69 elementos, texto sobre degradê ou imagem (o banner) | o banner foi medido à parte na entrega 3, sem falhas (§7.7) |
| Foco escondido pelo cabeçalho fixo (2.4.11), com Shift+Tab | 3 elementos inteiros atrás do cabeçalho: o favorito de um cartão na busca, "Ver produtos" nos favoritos e um filtro do acompanhamento. A navegação do topo do produto ficava parcialmente coberta, o que o nível AA aceita | nenhum |
| Indicador de foco (1.4.11) | o botão base, em "Entrar" e "Criar conta": anel a 50%, com 2,07:1; "Criar minha peça agora", no fim do início: contorno na cor da própria seção, com 1:1 | 5,2 a 5,6:1; contorno branco |
| 320 px (1.4.10) | 16 de 17 páginas. O início rolava na horizontal (346 px): a linha de números da "Nossa história" não quebrava | as 17 |
| Contorno e foco dos campos (1.4.11) | conferidos na revisão da entrega 4 (§8.8) | 21 campos por aparelho na loja e 23 no painel |

O indicador do botão "Criar minha peça agora" não depende do degradê: a seção é da cor principal, sólida, e o contorno padrão usa essa mesma cor. No Chrome sobrava um halo branco, mas a visibilidade não pode depender do navegador (§7.7).

### 10.3 Desempenho: cobertura e resultados

- **Como foi medido:**
  - na produção, a partir desta máquina;
  - 4 páginas: início, um produto, busca e montagem com produto;
  - 3 carregamentos sem cache por página, contando a mediana.
- **Perfis:**
  - **celular:** iPhone 13, com a rede "4G lento" (150 ms de latência e 1,6 Mbps de descida) e a CPU 4× mais lenta, que é o perfil móvel do Lighthouse;
  - **computador:** sem limitação.
- **Fotos:** as reais carregaram, porque o LCP depende delas, sem captura nem gravação. Nenhum envio além de leituras.

| Página | Celular: FCP | Celular: LCP | Celular: CLS | Celular: transferido (JS) | Computador: FCP | Computador: LCP | Computador: CLS |
|---|---|---|---|---|---|---|---|
| Início | 2,66 s | 2,96 s (texto do banner) | 0,002 | 772 KB (353 KB) | 0,37 s | 0,74 s | 0 |
| Produto | 2,27 s | 3,97 s (foto principal) | 0,002 | 716 KB (308 KB) | 0,32 s | 0,64 s | 0 |
| Busca | 2,20 s | 2,96 s (foto de um cartão) | 0,003 | 630 KB (307 KB) | 0,34 s | 0,46 s | 0 |
| Montagem | 2,26 s | 2,26 s | **0,353** | 664 KB (318 KB) | 0,36 s | 0,70 s | **0,363** |

- **O bloqueio do processamento** (TBT) ficou abaixo de 30 ms em todas as medições.
- **O tempo até o primeiro byte da resposta final,** medido com o `curl` (5 vezes por página), ficou entre 200 e 250 ms.
  - Uma função que partiu a frio levou cerca de 1,07 s num dos carregamentos.
  - O navegador informa cerca de 40 ms porque conta a primeira resposta, as Early Hints (103) que a Vercel manda da borda.
- **O CLS da montagem:** a montagem desenhava primeiro um cartão curto (a preparação da entrada), e o rodapé entrava na tela. Cerca de 40 ms depois, a montagem o empurrava de novo. É a faixa ruim do Core Web Vitals (acima de 0,25). Com a montagem ocupando pelo menos a altura da tela, o CLS foi a 0 no local, nos dois aparelhos.

**Leitura [I]:**
- **No computador:** tudo fica dentro dos limites bons do Core Web Vitals (LCP até 2,5 s, CLS até 0,1), com a montagem corrigida.
- **No celular, com a limitação forte:**
  - o LCP fica entre 2,3 e 4,0 s, na faixa "precisa melhorar" no produto, no início e na busca;
  - o primeiro desenho passa de 2 s por causa do JavaScript (307 a 353 KB comprimidos) na rede lenta;
  - o processamento é baixo, então o custo é de transferência;
  - a foto principal do produto já é pré-carregada (`preload`).

**[R]** O desempenho no celular não bloqueia a apresentação do portfólio. Uma melhoria seria uma frente própria, fora desta etapa:
- o EF-1: a loja inteira é renderizada a cada acesso, e um cache das páginas do catálogo reduziria o tempo do servidor;
- a redução do JavaScript da loja.

### 10.4 Limitações reais das medições

- **Ferramentas e navegador:**
  - só automática e no Chromium;
  - sem leitor de tela real (VoiceOver, TalkBack, NVDA);
  - sem Safari nem Firefox;
  - sem aparelhos reais (o VF-08 segue com a Ana).
- **Critérios avaliados:** o axe detecta só parte dos critérios da WCAG. As medidas próprias cobrem o contorno e o foco (1.4.11), o foco escondido (2.4.11) e a reorganização (1.4.10), nas telas avaliadas. Não foram avaliados:
  - o texto ampliado a 200% (1.4.4);
  - o espaçamento do texto (1.4.12);
  - a ordem e a estrutura lidas por um leitor de tela;
  - a compreensão dos textos.
- **Contraste sobre degradê:** fica fora da medida automática; o banner foi medido à parte na entrega 3.
- **A produção está em modo demonstração:** o checkout comercial foi avaliado no local.
- **O painel** foi avaliado no local, nas 14 páginas e nos formulários principais. O painel da produção pede o login da Ana e não foi avaliado aqui.
- **Desempenho:**
  - é medição de laboratório, a partir de uma máquina e de um lugar, com 3 carregamentos por página;
  - não são dados de campo, de pessoas reais;
  - o perfil do celular simula a rede e a CPU, e não um aparelho.
- **Não é certificação:** o resultado vale para as telas, os estados e os dados avaliados, e não é uma certificação de conformidade com a WCAG.

### 10.5 Correções (PR da avaliação final)

| Defeito | Correção | Teste |
|---|---|---|
| Foco escondido pelo cabeçalho (2.4.11) | o recuo das âncoras (`scroll-margin-top`) vale também para os links, botões, campos e elementos com `tabindex` do `main`. As janelas fixas (sacola e menu) ficam fora dele, como antes, então o motivo de não usar o `scroll-padding` no `<html>` continua valendo | `test:acessibilidade`: teclado em 6 páginas, ida e volta, nada escondido |
| Anel de foco do botão base (2,07:1) | a cor inteira do token, com 2 px de afastamento do botão | o mesmo, com o indicador de 3:1 |
| "Criar minha peça agora" (1:1) | contorno branco explícito, afastado do botão | o mesmo |
| Início em 320 px | o espaço entre os números da "Nossa história" passa a 12 px abaixo de 375 px de largura (24 px a partir daí, como antes) | `test:acessibilidade`: 10 páginas em 320 px |
| CLS da montagem (0,35) | a montagem e a espera dela ocupam pelo menos a altura da tela | `test:base`: CLS abaixo de 0,1, com e sem produto, nos dois aparelhos. Com o código anterior, ele acusou 0,378 e 0,18 |

O auxiliar novo `tests/helpers/foco-pelo-teclado.mjs` percorre a página com Tab e Shift+Tab e mede cada parada.

### 10.6 Encerramento

- **Critérios [F]:**
  - os critérios de aceite das quatro entregas (§4) foram atendidos e publicados, com as verificações na produção;
  - a avaliação final foi feita, com a cobertura e as limitações registradas;
  - os defeitos encontrados foram corrigidos e cobertos por testes, no PR da avaliação.
- **A etapa 5 se encerra** com a publicação desse PR e as verificações habituais na produção.
- **Sem migration, chamada paga nem alteração do catálogo** em toda a etapa.
- **Ficam registrados, sem bloquear:**
  - o LCP no celular com a limitação forte (§10.3) e o EF-1;
  - a folga pequena da borda dos campos nos fundos tingidos (§8.8);
  - as validações que dependem da Ana: aparelhos reais (VF-08) e o painel publicado.
