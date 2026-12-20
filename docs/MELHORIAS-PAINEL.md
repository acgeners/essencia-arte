# Melhorias do painel depois da validação do F3

Origem: a validação funcional do F3 pela Ana, em 2026-12-19. Não houve falha funcional, mas surgiram oito propostas de melhoria. A avaliação, a sequência e as decisões abaixo foram aprovadas pela Ana e pelos revisores no mesmo dia.

Marcação: [F] fato verificado; [I] inferência; [R] recomendação.

## 1. Sequência aprovada

| Onda | Conteúdo | Migration |
|---|---|---|
| **1a** | Diálogos próprios e aviso ao sair com alterações (item 6 e achado A); acesso à Personalização na lista (item 1); dica do nome apagado (item 3) | Não |
| **1b** | Prévia (item 2); "Onde é usada" (item 8, sem a parte de herança); campos obrigatórios e nota da entrega (item 4) | Não |
| **2** | F4 (limpeza do bloco F), com autorização própria | Sim |
| **3** | Arquivamento e rascunho (item 7), com a exigência de imagem para publicar | Sim |
| **4** | Personalização por categoria (item 5), com proposta técnica própria antes do código | Sim |

O F4 vem antes das ondas 3 e 4 porque tira os caminhos antigos da função de pedido e de `salvar_produto`. Assim, as ondas 3 e 4 não precisam carregá-los.

## 2. Decisões da Ana (2026-12-19)

- **Rascunho:** produto novo nasce como rascunho e só vai para a loja com a publicação explícita.
- **Imagem:** pelo menos uma é exigida para publicar, mas não para cadastrar um rascunho.
- **Personalização:** continua opcional, com aviso ao publicar um produto sem campos.
- **Entrega:** não é exigida por produto enquanto não tiver efeito (COE-13). A seção do formulário vira uma nota informativa, e os dados ficam guardados.
- **Padrão da categoria:**
  - inclui os vínculos das opções de personalização;
  - as alterações chegam sozinhas aos produtos que o seguem.
- **D3 revista:** o produto novo segue o padrão da categoria quando houver, mantendo no cadastro três caminhos: usar o padrão, partir de uma cópia dele ou começar do zero.
- **Arquivados e rascunhos:**
  - não aparecem na loja nem podem ser comprados;
  - o acesso direto mostra uma página amigável de "não encontrado";
  - o histórico de pedidos é preservado.
- **Exclusão definitiva:** avaliar a limpeza das imagens sem apagar arquivo compartilhado e sem que uma falha no Storage comprometa os dados.
- **Remoção de endereço (loja):** entra na padronização dos diálogos.

## 3. Complementos técnicos e a avaliação deles

- **Perda de alterações não salvas é falha funcional.** [F] Concordo. Reproduzida no ambiente local em 2026-12-19, e tratada na onda 1a (§4.2).
- **Arquivamento: produtos não publicados nas consultas públicas diretas** (onda 3).
  - [F] Hoje a tabela `products` é legível pela chave pública; a loja filtra no app.
  - [R] A proposta da onda 3 deve comparar duas proteções:
    - a política de leitura (RLS) restrita a publicados;
    - o filtro só nas leituras do app.
  - Antes, é preciso levantar quem lê `products` por fora das funções `SECURITY DEFINER`, como as consultas de pedidos e de favoritos, para não quebrar o histórico.
- **Categoria: identificadores, atualização atômica, divergência e arquivados** (onda 4).
  - [F] A sacola guarda as respostas pelo **id do campo** (`Respostas = Record<id do campo, Resposta>`, `src/lib/montagem/motor.ts`). A versão da configuração vai para o instantâneo, mas a sacola não depende dela.
  - Por isso, adotar um padrão que troque os ids dos campos invalida as peças na sacola, mesmo com a configuração efetiva igual.
  - [R] A cópia derivada deve preservar os ids do produto (um mapeamento campo do padrão → campo do produto), e uma adoção sem mudança efetiva não deve regravar a configuração.
  - A mudança de versão do catálogo, se houver, só causa uma nova conferência automática (EA010), sem invalidar a peça.
- **Sacolas não invalidadas sem necessidade:** decorre do item anterior. Entra como critério de aceite da onda 4.
- **Modais:** preservar avisos, validações, proteções e acessibilidade. Concordo. É critério da onda 1a (§4.1).

## 4. Onda 1a (local; sem migration)

### 4.1 Diálogos próprios (item 6)

- **Componentes compartilhados** (Base UI, já instalado):
  - `src/components/ui/confirmacao.tsx`: confirmação no lugar do `confirm()` do navegador. Traz:
    - título com o objeto e as consequências;
    - botão que diz a ação ("Excluir produto", nunca "OK") e "Cancelar";
    - foco inicial em "Cancelar"; Esc cancela; o clique fora não fecha;
    - o foco volta a quem abriu.
    - Com `executar`, a ação roda com a janela aberta ("Excluindo...") e a recusa aparece nela, sem fechar.
  - `Janela` em `src/components/ui/dialog.tsx`: as janelas do painel, com foco preso, Esc e o título lido pelo leitor de tela. Num formulário com algo preenchido:
    - o clique fora não fecha;
    - Esc pergunta "Fechar sem salvar?";
    - "Fechar" e "Cancelar" continuam fechando direto, porque são pedidos explícitos.
- **Diálogos nativos substituídos (6):**
  - no painel: excluir produto, excluir categoria, desativar opção usada, remover campo e descartar alterações;
  - na loja: remover endereço, em Minha conta.
  - Avisos e proteções mantidos: a recusa do banco (produto com pedido, categoria com produto) continua a mesma e agora aparece na própria janela.
- **Janelas feitas à mão migradas (6):** formulários de produto, categoria e opção, "Onde é usada", "Vincular" e "Copiar de outro produto". Antes não fechavam com Esc nem prendiam o foco.
- **Acessibilidade, de passagem:**
  - o seletor de imagens do produto era uma `div` clicável e passou a ser um botão;
  - os controles das imagens aparecem também com o foco do teclado e têm nome;
  - os botões só de ícone (Editar, Excluir) dizem o produto ou a categoria.
- **O formulário de categoria** passou a destravar numa falha de comunicação, como os demais desde a revisão do F3.

### 4.2 Aviso de saída com alterações não salvas (achado A)

- **[F] Causa:** os links do painel trocam de página sem descarregá-la, e o editor só tinha o `beforeunload`. O `cacheComponents`, que preservaria o estado, não está ligado.
- **Solução** (`src/components/admin/aviso-de-saida.ts`), ativa enquanto há alterações:
  - **links internos** (topo do editor, barra lateral no computador e na gaveta do celular): o clique é interceptado antes do Next, e a janela pergunta "Sair sem salvar?";
  - **"Voltar" do navegador:** uma entrada-sentinela no histórico, no mesmo endereço, faz o Voltar cair nela sem sair da página. Ficando, a sentinela volta; saindo, o histórico segue para a página anterior;
  - **depois de salvar ou descartar:** a sentinela sai do histórico, e o Voltar sai de primeira;
  - **fechar ou recarregar a aba, ou sair do site:** continua o aviso do navegador, porque nenhum navegador permite janela própria nesse caso.
- **Gaveta do celular:** passa a fechar quando a página muda, inclusive numa saída confirmada.
- **Revisão antes do merge (2026-12-19): dois eventos de histórico.**
  - [F] O Next trata o `popstate` antes deste aviso: no próprio `window`, o Chromium chama os ouvintes na ordem de registro, e o do Next vem primeiro. Então o aviso não consegue impedi-lo, só reagir depois.
  - [F] Com a pergunta aberta, um 2º Voltar levava o Next para a página anterior: o editor saía da tela e o rascunho se perdia sem pergunta. Com a pergunta de um link pendente, um Voltar perdia a sentinela, e o Voltar seguinte saía sem perguntar.
  - **Correção:** a página nunca fica parada na entrada original. A cada Voltar, volta na hora para a sentinela, então o Next só restaura este mesmo editor. A pergunta é uma só; cancelando, a proteção continua; confirmando, o histórico segue para a página anterior.
  - **Teste:** cenários novos em `test:janelas`. Com o código antigo, o roteiro quebra no 2º Voltar (controle negativo).
  - **Limitação:** um salto de vários passos pelo menu do histórico (segurando o botão Voltar e escolhendo uma página mais antiga) vai direto para a página escolhida, sem pergunta, e o rascunho se perde. Já era assim antes. Interceptá-lo pediria outra estratégia (a Navigation API, que ainda não existe em todos os navegadores, ou guardar o rascunho no navegador), a alinhar.

### 4.3 Acesso à Personalização na lista (item 1)

- **Botão "Personalização" com a contagem de campos:**
  - no computador, numa coluna própria, que substitui a antiga "Opções", com os vínculos por tipo, inclusive a entrega sem efeito;
  - no celular, na largura do cartão.
- **"Sem campos"** aparece em destaque.
- **Nome acessível:** "Personalização de <produto>: <n> campos".

### 4.4 Dica do nome apagado (item 3)

- Apagado o nome de um campo salvo, a dica em cinza mostra o nome salvo, e o cabeçalho do cartão diz "(sem nome) · antes: <nome>".
- O valor continua vazio, e a validação continua impedindo salvar.
- Nas opções de lista sem material vale o mesmo. Com material, a dica continua sendo o nome do material, que é o valor efetivo na loja.

### 4.5 Testes

- **Unidade:**
  - `navegacao.test.ts`: quais cliques passam pelo aviso;
  - a dica do nome em `personalizacao-editor.test.ts`;
  - total 500/500.
- **Navegador, roteiro novo `pnpm test:janelas`** (16/16, nos dois modos):
  - lista no computador e no celular;
  - saída por link, barra lateral, Voltar e gaveta do celular;
  - Voltar de primeira depois de salvar;
  - `beforeunload` ao fechar a aba;
  - foco inicial, foco preso, Esc e foco devolvido;
  - dica do nome; remover campo; descartar;
  - formulário com Esc e clique fora;
  - desativar opção; "Onde é usada"; excluir produto.
- **Roteiros ajustados para a janela própria:**
  - `test:catalogo` (15/15): a recusa do produto com pedido e a da categoria pela aba desatualizada são lidas na janela;
  - `test:personalizacao` (15/15, nos dois modos);
  - `test:conta` (7/7).
- **Regressão:**
  - montagem 10, checkout 21, limites 11, painel 7, revisão 11, devolução 8, pagamentos 8, fluxos 10, vitrine 4, instantâneo 5;
  - demonstração 16/16; hidratação 13/13 (build de produção).
- **Lint:** os mesmos 8 problemas que já existem na `main`.

### 4.6 Limitações

- **Foco preso com Tab em sequência muito rápida:** a guarda de foco do Base UI devolve o foco de forma assíncrona.
  - Com teclas a 60 ms entre si (repetição de tecla segurada), o foco fica dentro da janela.
  - Sem intervalo nenhum, o que só acontece em automação, ele passa um instante pela página.
- **"Recarregar a versão atual"** (conflito no editor) recarrega com a sentinela ainda no histórico; depois disso, é preciso um Voltar a mais.
- **Na loja,** só a remoção de endereço mudou. O formulário de endereço e a gaveta da sacola continuam com as janelas próprias que já tinham.

### 4.7 Capturas

Banco local, dados de teste: `docs/capturas/onda-1a/`.
