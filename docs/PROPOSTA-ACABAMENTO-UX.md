# Etapa 5: acabamento visual e de UX

> **Situação em 2027-01-02.** A avaliação e a proposta foram aprovadas pela Ana, junto com os alinhamentos da §2. A **entrega 1** (sacola e montagem) está **em produção** desde 2027-01-02 (#109, §5.5). A **entrega 2** (vitrine, cartões e página do produto) está implementada no local, num PR para revisão, sem merge (§6). As entregas 3 e 4 aguardam autorização própria.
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

## 6. Entrega 2: vitrine, cartões e página do produto (implementada no local)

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

## 7. Sequência

1. Entrega 1: ✅ em produção desde 2027-01-02 (#109).
2. Entrega 2: PR para revisão.
3. Entrega 3.
4. Entrega 4.
5. Avaliação geral de acessibilidade (axe em todas as páginas) e medição dos tempos.
6. Etapa 6, com as capturas do README tiradas depois do acabamento.

Cada entrega é um PR, com a documentação dentro, e o merge depende de aprovação.
