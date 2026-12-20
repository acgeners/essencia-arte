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

**Reavaliação de 2026-12-20:** o F4 foi dividido (`docs/PROPOSTA-PERSONALIZACAO.md` §18.9).
- **F4a (catálogo):** tira os caminhos antigos de `salvar_produto`, `vincular_opcao`, `option_ids`, a configuração padrão automática e o `COLOR_MAP`.
- **F4b (pedido):** o fim do formato antigo na função de pedido, com a migração dos testes. Aprovado em seguida, antes da onda 3; implementado no local (§18.10).
- [I] A onda 3 não depende do F4b: a recusa de produto não publicado entra na parte comum da função de pedido. Mas as duas mudanças reescrevem a mesma função e precisam vir em sequência.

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
- **Navegador, roteiro novo `pnpm test:janelas`** (16/16 na 1a; 17/17 depois da revisão final, com o cenário de recarregar, nos dois modos):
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

### 4.6 Limitações (investigadas na revisão final, §6)

- **Foco preso com Tab em sequência muito rápida:** sem impacto real; nada mudou no código (§6.2).
- **"Recarregar a versão atual" pedia um Voltar a mais:** corrigido (§6.3).
- **Na loja,** só a remoção de endereço mudou. O formulário de endereço e a gaveta da sacola continuam com as janelas próprias que já tinham.

### 4.7 Capturas

Banco local, dados de teste: `docs/capturas/onda-1a/`.

## 5. Onda 1b (local; sem migration)

### 5.1 Prévia (item 2)

- **[F] Por que a prévia não acompanhava a página:** o `overflow-x-hidden` do layout do painel (no contêiner e no `main`) transforma o `main` num contêiner de rolagem que não rola. A janela é que rola, então o `sticky` da barra de ações e da prévia do editor não tinha efeito.
  - **Medido em 1366×768, com a página rolada:** com o layout antigo, a barra e a prévia ficavam fora da tela (−2196 px e −2112 px); com a correção, a barra fica em 0→64 px e a prévia em 80→728 px, com o preço em 662→727 px.
  - **Correção:** `overflow-x-clip`, que corta o excesso horizontal do mesmo jeito, sem criar esse contêiner.
  - **Alcance:** só o editor usa `sticky` no painel.
- **Telas a partir de 1280 px:**
  - a prévia fica ao lado, presa abaixo da barra de ações, sem passar da altura da janela;
  - o corpo tem rolagem própria, que não arrasta a página;
  - o **preço da peça** fica num rodapé sempre visível, com o número de pontos que faltam;
  - "Recolher" deixa só o preço, numa coluna estreita, e "Expandir" volta. Os dois funcionam pelo teclado (`aria-expanded`), e a escolha fica guardada no navegador.
- **Celular e telas até 1279 px:**
  - em vez da prévia no fim da página, uma barra fixa no pé mostra o preço e "Ver prévia". A partir de 1024 px, a barra começa depois do menu lateral;
  - "Ver prévia" abre a prévia numa gaveta, que fecha com Esc;
  - as respostas ficam no editor, então a barra mostra o preço do que se escolheu na gaveta.
- **Por que 1280 px, e não 1024:** em 1024 px, com o menu lateral (256 px) e a prévia de 24 rem ao lado, a coluna de edição ficava com uns 250 px, e os nomes dos campos quebravam palavra por palavra. Isso já acontecia antes da 1b, porque a grade era a mesma.
- **Barra de ações do editor:** passa a ficar presa no topo ao rolar, a partir de 1024 px. No celular continua no lugar: presa, ocupava duas linhas (108 px), e, somada à barra do pé, tomava cerca de 28% da tela. O preço já fica na barra do pé.
- **Loja pública:** sem mudança. Só a moldura da prévia no painel mudou; o componente dos campos é o mesmo da montagem.

### 5.2 Campos obrigatórios e entrega (item 4)

- **Uma regra só, na tela e no servidor** (`src/lib/catalogo/produto.ts`):
  - nome, sem contar espaços (antes, "   " passava);
  - preço base maior que zero (COE-36);
  - prazos inteiros em dias úteis, com o mínimo a partir de 1 e o máximo igual ou maior (antes, o servidor truncava "3,5" para 3);
  - categoria.
- **Tela:**
  - marca de obrigatório com legenda;
  - mensagem em cada campo, ligada a ele para o leitor de tela;
  - foco no primeiro erro;
  - a mensagem some ao corrigir;
  - os prazos ganharam rótulos de verdade.
- **Servidor:** devolve as mesmas mensagens por campo.
- **Entrega:**
  - a seção de marcação virou uma nota (decisão da Ana), e o formulário deixou de mandar vínculos;
  - os vínculos de entrega já gravados ficam como estão: `salvar_produto` sem tipos editados não cria nem apaga vínculo;
  - a página de produtos deixou de carregar as opções, que só serviam a essa seção.
- **Imagem e personalização:** continuam opcionais no cadastro. A exigência de imagem e o aviso de produto sem campos são da publicação (onda 3).

### 5.3 "Onde é usada" (item 8)

- **Dados estruturados** (`src/lib/catalogo/usos.ts`): cada uso tem um tipo (campo, material, condição, marcada sem campo, envio, embalagem). A tela não decide mais pelo começo das frases.
- **Janela:**
  - cabeçalho da opção: amostra, tipo, preço, estoque e situação;
  - "usada em N produtos (M com efeito na loja)" e a contagem por tipo de uso;
  - produtos agrupados por categoria e, dentro dela, pelos mesmos usos (menos repetição);
  - selo "protegida" em condição e material, com a explicação também para o leitor de tela;
  - link para a personalização de cada produto.
- **Desativar:**
  - a confirmação mostra o mesmo resumo e, pela **regra dos avisos do editor**, o que muda em cada produto: campo obrigatório que fica sem opção ou com menos que o mínimo, campo opcional que some, condição que deixa de se cumprir;
  - as proteções do banco não mudam.
- **Herança** (padrão da categoria × individual): fica para a onda 4.

### 5.4 Testes

- **Unidade:** 512/512 (validador do produto, usos das opções, ações do produto).
- **Navegador, roteiro novo `pnpm test:melhorias`** (7/7, nos dois modos; quatro rodadas seguidas sem falha):
  - prévia em 1366×768: dentro da janela, com rolagem própria, acompanhando a página e com o preço visível;
  - recolher pelo teclado, guardado ao recarregar;
  - o preço segue o que se escolhe (R$ 20 → R$ 22 com o nome);
  - no celular: barra, gaveta e o mesmo preço nas duas;
  - formulário: obrigatórios, mensagens, foco e nota da entrega; os vínculos de entrega gravados ficam como estão;
  - "Onde é usada" e a desativação com o produto afetado primeiro.
- **Resoluções** (script de medição; capturas em `docs/capturas/onda-1b/`): 1920×1080, 1440×900, 1366×768, 1280×720, 1279×800, 1024×768, 768×1024, 390×844 e 360×740. Todas sem transbordar na horizontal e com o preço sempre visível. A barra de ações não fica sob o botão do menu, a barra do pé não cobre o menu lateral nem o fim do editor, e a gaveta tem rolagem própria.
- **Console do editor:** sem erros (nem de hidratação) com a prévia aberta, recolhida e no celular.
- **Regressão:**
  - modo comum: catálogo 15, personalização 15, janelas 17, conta 7, montagem 10, checkout 21, limites 11, painel 7, revisão 11, devolução 8, pagamentos 8, fluxos 10, vitrine 4, instantâneo 5;
  - demonstração: demonstração 16, janelas 17, melhorias 7, personalização 15; hidratação 13/13 (build de produção);
  - banco 436/436.
- **Lint:** 7 problemas, um a menos que na `main`. A prévia de imagem do formulário usa `<img>` de propósito, para arquivos locais (`blob:`), e ganhou a justificativa no código.

### 5.5 Limitações

- **Prévia recolhida ao abrir o editor:** o servidor não lê a preferência guardada no navegador, então a prévia aparece aberta por um instante e recolhe quando a página termina de carregar.
  - É só um piscar, sem erro.
  - Evitar pediria um cookie ou um script antes da hidratação, complexidade desproporcional.
- **Checkout, falha intermitente já conhecida:** "o roteiro chegou ao fim" (10 de 11) apareceu uma vez nesta revisão.
  - Já tinha aparecido antes das ondas, na revisão do F3, e o checkout não usa nada do que as ondas mudaram.
  - Seis rodadas seguintes deram 21/21. A mensagem não foi capturada.

### 5.6 Capturas

Banco local, dados de teste: `docs/capturas/onda-1b/`. Itens 01 a 08: o roteiro em 1366×768 e no iPhone 13. Itens 10 a 16: as resoluções.

## 6. Revisão final das ondas 1a e 1b (2026-12-19)

### 6.1 Ambiente local

- **[F] O que aconteceu:** às 19:19, o motor do Docker Desktop recebeu um pedido de desligamento do próprio Docker Desktop e desligou de forma ordenada ("shutdown complete" em 2,8 s). A origem do pedido (interface, economia de recursos ou atualização) não aparece no registro, e nenhum comando desta sessão pediu o desligamento. O processo de fundo do Docker ficou travado: `docker desktop start` dizia que já estava aberto, e o reinício normal não conseguiu parar esse processo.
- **Com a autorização da Ana:**
  - verifiquei os impactos antes: nenhum programa conectado ao Docker e, nos registros, só contêineres deste projeto;
  - usei a parada forçada oficial (`docker desktop stop --force`) e liguei de novo;
  - nada foi apagado: 14 imagens, os volumes e os 6 contêineres voltaram (os 5 do Supabase deste projeto e um de outro projeto local, que voltou ao estado em que estava).
- **Integridade do banco local:**
  - o Postgres fez a recuperação automática pelo registro de transações e aplicou um registro pendente;
  - 32 migrations;
  - todas as tabelas lidas por inteiro sem erro;
  - consultas por índice e por varredura com o mesmo resultado;
  - nenhuma sobra de teste;
  - suíte do banco 436/436.

### 6.2 Foco preso com Tab rápido (limitação da 1a)

- **[F] Causa:** quando o foco chega à guarda no fim da janela, o Base UI só o devolve ao primeiro elemento no quadro de animação seguinte (`enqueueFocus` com `requestAnimationFrame`, `FloatingFocusManager`). Um segundo Tab antes desse quadro leva o foco para fora.
- **Medido (40 Tabs por caso):**

  | Intervalo entre as teclas | Processador | Foco fora da janela |
  |---|---|---|
  | nenhum (só automação) | normal | 17 de 40 |
  | 16 ms | normal | 0 |
  | 33 ms | normal | 0 |
  | 16 ms | 4× mais lento | 0 |
  | 33 ms | 4× mais lento | 0 |
  | 60 ms | 4× mais lento | 0 |

  A repetição de tecla mais rápida do macOS e do Windows fica em torno de 30 ms.
- **Conclusão:** sem impacto real. Um controle manual do foco seria complexidade sem ganho, então nada mudou no código. O roteiro passou a usar 33 ms, o pior caso realista.

### 6.3 Um Voltar a mais depois de "Recarregar a versão atual" (limitação da 1a)

- **[F] Causa:** reproduzida. A página recarregava em cima da entrada extra que o aviso de saída põe no histórico, e a entrada original, com o mesmo endereço, ficava logo atrás.
- **Correção:**
  - `useAvisoDeSaida` devolve `recarregar`, que tira a entrada extra antes de recarregar;
  - o editor usa essa função nos dois pontos que recarregam: o conflito e a releitura que falha depois de gravar.
- **Teste:** cenário novo em `test:janelas`. No conflito, recarregar não pergunta nada, e um Voltar leva à lista.

### 6.4 Decisões por dados estruturados (item 8)

- **[F] O que decide na página de Opções:**
  - perguntar ao desativar: `temEfeitoNaLoja` (tipo de uso campo, material ou condição);
  - impedir de desmarcar: `protegidaPorCondicao` (tipo condição);
  - o alerta: os produtos com `aoDesativar`, calculado pela regra dos avisos do editor.
- **O texto (`descreverUso`) só aparece na tela** (`resumo-de-usos.tsx`). Não sobrou nenhuma comparação com o começo de frases.
- **Comparação de antes e depois (corrigida antes dos PRs):**
  - [F] Ela usava o par (campo, mensagem), o que escondia ocorrências distintas com o mesmo texto. O aviso de condição é um só por condição ("cita uma opção desativada"). Se a condição cita Rosa ou Azul e a Azul já está desativada, desativar a Rosa faz o campo nunca mais aparecer, mas o aviso tinha o mesmo campo e o mesmo texto e não aparecia na confirmação.
  - [F] Os avisos das condições de **opções de lista** eram descartados pelo filtro.
  - **Correção:** cada aviso do editor ganhou uma identidade estruturada (`chave`: tipo, campo, opção da lista e, nas condições, quais opções citadas estão desativadas). A comparação usa essa identidade e inclui as opções de lista. O texto não mudou.
  - **Teste:** um teste de unidade com os dois casos, que falha com a comparação antiga (controle negativo) e passa com a nova.

### 6.5 Ajustes feitos na revisão final

- **Telas entre 1024 e 1279 px:** passaram a usar a barra com a gaveta.
- **Barra do pé:** começa depois do menu lateral a partir de 1024 px.
- **Barra de ações:** fica presa ao rolar só a partir de 1024 px.
- **Campo de preço:** voltou a ficar inválido na hora com a regra do COE-36, que `test:catalogo` confere, mesmo com as mensagens por campo.
- **Desativar:** a confirmação mostra primeiro o produto afetado.
- **Roteiros:**
  - `test:melhorias` passou a exercitar o preço de fato (o banco de testes não tem adicional com preço) e a esperar a hidratação antes de conferir a prévia recolhida;
  - `test:janelas` passou a conferir o aviso preciso de desativar, que substituiu o genérico.

### 6.6 Evidências de falha no checkout

- **[F] Antes:** a falha intermitente "o roteiro chegou ao fim" mostrava só a etapa e a primeira linha do erro, sem guardar nada.
- **Agora** (`tests/helpers/evidencias.mjs`, ligado ao `test:checkout`; a lógica do checkout não mudou):
  - cada contexto do navegador grava um rastreamento do Playwright, descartado quando termina sem falha;
  - na falha, uma pasta fora do repositório recebe: o erro inteiro com a etapa; a tela, o HTML, o endereço, o console e as falhas de rede de cada aba aberta; e o rastreamento, que se abre com `pnpm exec playwright show-trace`;
  - a pasta fica em `$EVIDENCIAS`, ou na pasta temporária do sistema, e o caminho sai na própria mensagem da falha.
- **Conferido:** com uma falha simulada (`CHECKOUT_FALHA_SIMULADA=<etapa>`), a pasta saiu completa, com tela, HTML, console e o rastreamento de 83 arquivos.
- **Sem custo perceptível:** a rodada normal levou 34 s (antes, cerca de 46 s), com 21/21.

## 7. Publicação das ondas 1a e 1b (2026-12-20)

Autorizada depois da verificação dos dois eventos de histórico (§4.2). Sem migration; nenhum dado de produção alterado; a loja segue em modo demonstração. Horários em UTC.

1. **Verificações sobre os commits finais** (1a `c8744b5`, 1b `8082b1b`): modo comum, demonstração (16/16), `test:janelas` 18/18 e `test:personalizacao` 15/15 nos dois modos, `test:melhorias` 7/7 nos dois modos, checkout 21/21, hidratação 13/13 nos dois ramos; no GitHub, segredos e prévias da Vercel verdes.
2. **Linha de base antes** (00:33): sem mudança desde a conferência da validação do F3.
3. **Merges:**
   - a base do #78 foi redirecionada para a `main` antes do merge do #77;
   - o #77 foi mesclado em squash (`af55431`), com a árvore idêntica a `c8744b5`;
   - a `main` foi trazida para o ramo da 1b com `merge -s ours` (`b2d3af0`), sem mudar o conteúdo, e o diff do #78 ficou idêntico ao revisado (42 arquivos, +1538 −421);
   - o #78 foi mesclado em squash (`ffdef76`), com a árvore idêntica a `8082b1b`.
4. **Publicação:** a implantação de produção de `ffdef76` terminou às 00:35:22.
5. **Conferências sem escrita:**
   - páginas públicas com 200, em modo demonstração; o painel redireciona quem não está logado;
   - linha de base depois (00:35) sem nenhuma mudança: estrutura, migrations e dados;
   - conferência da loja 12/12: sacola antiga e peça nova simuladas sem "novos valores", no computador e no celular; proteções da demonstração intactas; só leituras e a simulação.
6. **Validação funcional pela Ana** (o painel exige login): pendente.
