# Etapa 5: acabamento visual e de UX

> **Situação em 2027-01-01.** A avaliação e a proposta foram aprovadas pela Ana, junto com os alinhamentos da §2. A **entrega 1** (sacola e montagem) está implementada no local, num PR para revisão, sem merge (§5). As entregas 2 a 4 aguardam autorização própria.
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

## 5. Entrega 1: sacola e montagem (implementada no local)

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

### 5.4 Riscos remanescentes

- A sacola e o menu trocaram a animação do framer-motion pela do Base UI. O deslizar continua, a janela agora também esmaece, e a mola virou uma transição de 200 ms.
- O botão do WhatsApp sobe na rota da montagem inteira, também no último passo, onde não há barra. O tratamento dele fica para a entrega 3.
- O contraste das áreas tocadas continua abaixo de AA até a decisão da cor (entrega 3).

## 6. Sequência

1. Entrega 1 (este PR).
2. Entrega 2.
3. Entrega 3.
4. Entrega 4.
5. Avaliação geral de acessibilidade (axe em todas as páginas) e medição dos tempos.
6. Etapa 6, com as capturas do README tiradas depois do acabamento.

Cada entrega é um PR, com a documentação dentro, e o merge depende de aprovação.
