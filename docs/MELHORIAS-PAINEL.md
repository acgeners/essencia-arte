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

## 8. Onda 3: rascunho, publicado e arquivado (local; migration `20261226000000`)

Proposta aprovada em 2026-12-20, com as seis decisões recomendadas e os complementos da Ana. Implementação só no local, com os testes primeiro: nada foi enviado nem publicado, e os cinco arquivos antigos do Storage ficaram intactos. A onda 4 não foi iniciada.

### 8.1 Decisões aprovadas

1. Não há transição direta de publicado para rascunho: arquivar cobre o caso.
2. "Restaurar" leva o arquivado de volta a rascunho, e publicar passa de novo pelas exigências.
3. A exclusão definitiva vale só para rascunho ou arquivado sem pedido. O publicado precisa ser arquivado antes.
4. As imagens são limpas na origem, com um relatório só de leitura. Os cinco arquivos antigos (pasta "Canetas", postos à mão) só saem com autorização.
5. A regra da imagem fica no banco (forma final em D1, abaixo).
6. O piso passa a ser a O3, e a publicação segue a ordem migration → app.

Também aprovadas: a política de leitura combinada com o filtro explícito nas leituras da loja.

### 8.2 Complementos e como foram tratados

**1. Limpeza de imagens segura (gravações concorrentes, referência compartilhada, salvamento incerto).**
- [F] A fila (`imagens_descartadas`) é gravada pelo gatilho de `products` na mesma transação em que a imagem sai do produto. Um salvamento incerto, portanto, não exige palpite: se gravou, o caminho está na fila; se não gravou, a imagem continua no produto.
- Antes de remover, o servidor confere que nenhum produto, em nenhuma situação, usa o caminho. A comparação é pelo caminho no bucket, não pelo endereço inteiro.
- Se o produto passa a usar a imagem de novo, a linha sai da fila (gatilho).
- Só entra na fila a pasta do app (`products/`). As outras pastas nunca entram.
- **Na dúvida, o arquivo fica:**
  - envio com salvamento incerto é registrado como `envio_incerto` e nunca é removido sozinho; o relatório o lista;
  - falha do Storage mantém a linha, com a tentativa e o erro;
  - depois da remoção há uma segunda conferência, e uma referência nova vira erro registrado.
- A conferência e a remoção não são atômicas, porque o Storage está fora da transação. Na revisão (§8.10), uma reserva e uma lápide no banco passaram a impedir a reinclusão de referências durante e depois da remoção.

**2. Listagem pública do Storage.**
- [F] Local e produção (leitura de catálogo em 2026-12-20): `storage.objects` e `storage.buckets` têm RLS ligada e nenhuma política.
- Pela API local:
  - a service role lista o arquivo;
  - visitante e cliente logado recebem lista vazia;
  - o endereço público abre o arquivo (200).
- Concordo: o nome aleatório (`products/<uuid>.<ext>`, sem sobrescrita) não é controle de acesso. Ele só evita a sobrescrita entre envios simultâneos e a adivinhação de endereços.
- A imagem de um rascunho continua acessível a quem tem o endereço. O endereço só sai pela linha do produto, que a política esconde. Risco aceito na proposta (D3).

**3. Publicar o estado que a administração conferiu.**
- `alterar_situacao_produto` recebe a situação e a versão da configuração que a lista mostrou. Se outra tela mudou o produto, recusa com EA009 e nada muda. Toda gravação do produto e do editor da personalização sobe a versão.
- A janela de publicação resume o estado salvo: capa, número de imagens, preço, categoria e campos, com o aviso de "sem campos".
- As ações de situação ficam na lista, com o formulário fechado: não há como publicar alterações não salvas.
- Limitações (D2): os vínculos mudados pela página de opções e as mudanças na biblioteca (preço ou opção desativada) não sobem a versão do produto. É o desenho do F3, que soma diferenças. Essas mudanças já valem na hora para os produtos publicados.
- Na revisão (§8.10), mudar a situação passou a subir a versão. Uma tela aberta antes da mudança recebe EA009 ao salvar.

**4. Ordem das travas e garantias de concorrência.**
- As duas funções novas travam primeiro a versão do catálogo e depois a linha do produto, como `salvar_produto` e `alterar_vinculos_da_opcao`.
- A recusa da função de pedido acontece sob a trava compartilhada da versão (2b'), depois do reconhecimento da compra já registrada (2b).
- Mudar a situação sobe a versão do catálogo (gatilho existente). Uma compra em andamento termina antes, e uma compra que chega espera e recebe EA010.
- Corridas novas (`tests/concorrencia/situacao.mjs`, 7/7) e as antigas seguem verdes.

**5. Consultas de pedidos históricos, inclusive as do cliente.**
- [F] Levantamento completo:

  | Caminho | Acesso | Efeito |
  |---|---|---|
  | Painel de pedidos e relatórios | `products(name)` pela sessão da administração | A política dela lê tudo: sem efeito |
  | Acompanhamento (`track_order`) | `SECURITY DEFINER` | Sem efeito |
  | Confirmação da compra | Chave de serviço | Sem efeito |
  | Cliente logado pela API direta | `orders` e `order_items` dos próprios pedidos | Afetado (sem tela hoje) |

- Para o último caminho, a versão inicial tinha uma política que deixava o cliente ler a linha inteira dos produtos dos próprios pedidos. Na revisão (§8.10), ela deu lugar à função `produtos_dos_meus_pedidos()`, que devolve só o id e o nome.
- [F] Na produção, os 15 itens são antigos, sem instantâneo: o nome deles só existe pelo produto. 7 deles são de clientes com conta (leitura de 2026-12-20).

**6. Produtos fictícios sem imagem.**
- No banco não há exceção: a migration deixa como rascunho o produto sem imagem e valida a regra. Na produção, nenhum: conferido em 2026-12-20, e a conferência se repete antes da publicação.
- A exceção é do ambiente local: o `pnpm db:local` dá aos cinco produtos fictícios da migration de sementes uma imagem de exemplo e os publica.
  - A imagem vai embutida no endereço (`data:`), sem arquivo no Storage e sem nada na pasta `public/`.
  - O ajuste vale só para esses cinco, só sem imagem e só em rascunho.

### 8.3 Divergências

**D1. A regra da imagem é uma restrição validada (CHECK), não o gatilho aprovado.**
- **Problema:** o gatilho só se justificava pelo catálogo fictício local (D2 da proposta). Com o complemento 6 tratado no ambiente local, a forma mais forte fica possível.
- **Evidências:**
  - [F] a migration deixa sem imagem só o rascunho;
  - [F] a restrição é validada no local e na produção;
  - [F] diferentemente do gatilho, ela vale também na restauração com `session_replication_role = replica`, procedimento documentado no README.
- **O que ficou com gatilho:** as transições.
- **Risco:** nenhum para a produção, onde nenhum produto está sem imagem.
- **Volta ao gatilho:** se preferirem, é uma troca pequena.

**D2. Vínculos pela página de opções.** Ver o complemento 3. Fazer a mudança de vínculos subir a versão do produto mudaria o F3: o editor aberto receberia EA009 com a configuração intacta. Recomendo manter.

**D3. A página do produto fora da loja sai com HTTP 200 e `noindex`, não 404.**
- [F] A loja tem `loading.tsx`, e a resposta começa em streaming. O Next documenta que o `notFound()` mantém 200 e põe `<meta name="robots" content="noindex">`. Isso já valia para produto inexistente.
- A página é a amigável, dentro do layout da loja, igual para rascunho, arquivado e inexistente.
- Um 404 de verdade exigiria consultar o banco no proxy a cada visita de produto. Não recomendo.

### 8.4 Banco (migration `20261226000000_situacao_do_produto`)

- **Coluna e regras:**
  - `products.situacao` (`rascunho`, `publicado`, `arquivado`): os produtos com imagem ficam publicados; o padrão passa a ser rascunho;
  - `products_publicado_com_imagem`: CHECK validada, com `tem_imagem()`;
  - gatilho `products_situacao_guarda`: as transições.
- **Funções** (só a administração logada):
  - `alterar_situacao_produto(produto, de, para, versão)`;
  - `alterar_situacao_produto` também sobe a versão da configuração, com registro no histórico;
  - `excluir_produto(produto, versão)`: recusa o publicado (`arquivar_antes`) e o que tem pedido (`produto_com_pedido`);
  - `produtos_dos_meus_pedidos()`: o histórico do cliente logado, só com o id e o nome;
  - a exclusão direta pela API foi revogada.
- **Políticas:**
  - a loja (público) lê só os produtos publicados e os vínculos deles;
  - o cliente não lê a linha do produto fora da loja, nem do próprio pedido;
  - a administração continua lendo tudo.
- **Função de pedido:** o corpo do F4b, com a recusa `produto_indisponivel`. O detalhe traz a linha da sacola. Mesma assinatura e mesmo acesso.
- **Imagens:**
  - a fila `imagens_descartadas` (RLS, só a service role), com a reserva e a lápide;
  - `caminho_da_imagem()`;
  - `reservar_imagens_para_remocao()` (só a service role, sob a trava da versão do catálogo);
  - o gatilho `products_imagens_descartadas`, que recusa referência a um caminho reservado ou removido.
- **Piso:** `piso_de_reversao` com `produtos_nao_publicados`. Pela estrutura, O3; pelos dados, O3 quando houver produto fora da loja.
- **Reversão** (`supabase/rollbacks/20261226000000_situacao_do_produto_down.sql`):
  - recusa se houver produto fora da loja;
  - devolve a função de pedido do F4b e o piso do F4a, idênticos.
  - A reversão do F4b ganhou a trava: recusa enquanto a onda 3 estiver aplicada.

### 8.5 App

- **Loja:**
  - as leituras filtram `situacao = 'publicado'`: catálogo, menu de categorias, categoria, busca, imagens da sacola e vínculos;
  - o produto fora da loja tem página própria;
  - a sacola com ele é recusada na finalização, com a peça indicada: "Este produto não está mais disponível. Remova-o da sacola para continuar.";
  - a recusa do banco (`produto_indisponivel`) também indica a peça.
- **Painel:**
  - **Lista:** abas Publicados, Rascunhos e Arquivados, com contagem, e a aba vai no endereço. Etiquetas de situação e "Sem imagem". Ações Publicar, Arquivar, Restaurar e Excluir, cada uma com a confirmação própria.
  - **Formulário:** mostra a situação; com o produto publicado, não envia a gravação que tiraria todas as imagens.
  - **Editor da personalização:** avisa quando o produto é rascunho ou arquivado.
  - **"Onde é usada":** marca os produtos fora da loja.
- **Imagens** (`src/server/catalogo/imagens.ts`):
  - envio com nome aleatório e sem sobrescrita;
  - o resultado da gravação decide o que fazer com os arquivos enviados;
  - a fila é processada depois da resposta (`after()`): só o que o banco reservou sai do Storage, e fica a lápide.
- **Relatório:** `pnpm imagens:orfas` (local) ou `pnpm imagens:orfas --producao` (leitura pela Management API). Não remove nada.

### 8.6 Testes

Os testes foram escritos primeiro e falharam contra o estado anterior: por exemplo, `situacao.sql` parou na primeira verificação, sem a coluna. Resultados com a onda 3, todos no local:

- **Banco:** 518/518; o arquivo novo `situacao.sql` tem 72 verificações (com a falha do Storage: reserva mantida, referência recusada, nova tentativa depois de 10 minutos).
  - Ajustes de regra: o piso esperado em `personalizacao.sql`. Em `rls.sql`, "o cliente não apaga produtos" passou a ser barrado pela permissão (42501).
- **Corridas:** 61/61, das quais 8 novas em `situacao.mjs`:
  - ordem das travas;
  - arquivar × comprar, nas duas ordens;
  - publicar × tirar a última imagem;
  - duas telas;
  - excluir × comprar;
  - laço de seis sessões, sem impasse;
  - reserva de imagens × referência nova, nas duas ordens.
- **Compatibilidade:** toda verde, inclusive a nova `situacao-reversao.mjs` (11/11):
  - ordem das reversões e piso;
  - API pública por visitante, cliente e administração;
  - Storage não listável;
  - reversão recusada com produto fora da loja;
  - função do F4b idêntica depois da reversão;
  - reaplicação.
  - As reversões do F1, do F3, do F4a e do F4b tiram a onda 3 antes.
- **Unidade:** 528/528, com 15 novos (`situacao.test.ts` e `imagens-limpeza.test.ts`).
  - A limpeza é testada com banco e Storage simulados: só sai o que o banco reservou, e fica a lápide; falha da reserva não remove nada; falha do Storage (erro devolvido ou exceção) mantém a reserva, com a tentativa e o erro.
- **Navegador:**
  - **`test:situacao`:** 16/16 nos dois modos (com a edição aberta no rascunho e a publicação por outra aba).
  - **Demais roteiros:** verdes nos dois modos.
  - **Hidratação:** 13/13 (build de produção).
  - **Backup:** 7/7.
  - **Checkout:** 21/21 em duas repetições. Na bateria completa, uma falha intermitente na etapa "recusa atrasada" (POST abortado no servidor de desenvolvimento), a mesma da §6.6.
  - **Roteiros ajustados à regra nova** (o produto criado nasce rascunho):
    - `painel-catalogo` (publica pela lista; arquiva antes de excluir; a imagem do produto excluído sai do Storage);
    - `painel-janelas` (arquiva antes de excluir);
    - `painel-personalizacao` (publica o produto copiado);
    - os produtos que os testes criam direto no banco vão publicados, com a imagem de exemplo.
- **Tipos e lint:** sem erro.

### 8.7 Limitações

- **Vínculos pela página de opções e mudanças da biblioteca** (D2): não contam como alteração do produto na hora de publicar.
- **Página do produto fora da loja:** sai com HTTP 200 e `noindex` (D3).
- **Imagem de rascunho:** acessível a quem tem o endereço. O cache do otimizador de imagens também pode servi-la por um tempo.
- **Envio incerto:** nunca é removido sozinho. Sai por decisão, a partir do relatório.
- **Mudança de situação pela gravação direta na API:** não sobe a versão da configuração. A detecção da §8.10 vale para o painel, que usa a função.
- **Lápides:** ficam na fila para sempre. São poucas linhas, uma por arquivo removido.
- **`after()` é de melhor esforço:** o que não terminar fica na fila e sai na próxima gravação.
- **Entre a migration e o app novo** (minutos): o painel anterior cria rascunhos que não publica e não exclui produtos. A loja fica protegida.
- **Fora da onda 3** (observação): o preço aparece como "30.00" no formulário de edição (comportamento anterior).

### 8.8 Publicação proposta (etapa futura, com autorização)

1. **Leitura da produção:**
   - estrutura e funções com o md5 do F4b;
   - nenhum produto sem imagem (a migration deixaria como rascunho);
   - linha de base e advisors.
2. **Backup completo,** com a restauração da estrutura.
3. **Ensaio local na estrutura da produção:** aplicação, travas, reversão e reaplicação.
4. **Migration primeiro,** num script com trava: F4b aplicado, coluna ausente e nenhum produto sem imagem.
5. **Merge do PR e publicação do app.**
6. **Conferências:**
   - estrutura igual à do ensaio;
   - dados (os 6 produtos publicados; a loja igual);
   - linha de base só com o previsto;
   - advisors: esperados avisos novos das funções `SECURITY DEFINER` executáveis por usuário logado (três, com a função do histórico do cliente da §8.10) e a fila com RLS sem política;
   - loja 12/12;
   - modo demonstração;
   - piso O3.

### 8.9 Capturas

Banco local, dados de teste: `docs/capturas/onda-3/`.
- Rascunho no editor, lista por situação e página de "não disponível".
- Publicação com resumo e aviso (em outra aba), edição aberta no rascunho recusada, e produto na loja.
- Recusa por outra tela e publicado sem imagem recusado.
- Arquivar e sacola com produto arquivado.
- Arquivados no computador e no celular.

A imagem de teste é um PNG de 1 pixel, por isso aparece como um bloco de cor.

### 8.10 Revisão antes da publicação (2026-12-20)

Três pontos levantados pela Ana na aprovação de D1 a D3, mais a falha intermitente do checkout.

**1. Acesso a produtos fora da loja pelo cliente.**
- [F] A política "Cliente lê os produtos dos próprios pedidos" deixava o cliente ler a linha inteira do produto arquivado ou em rascunho: a configuração, o preço e as imagens de agora.
- [F] O histórico precisa só do nome:
  - os itens novos levam o contratado no próprio item (instantâneo);
  - os antigos (15 na produção, 7 de clientes com conta) só têm o nome pelo produto.
- **Solução:** a política saiu. No lugar, a função `produtos_dos_meus_pedidos()`, só para o cliente logado, devolve o id e o nome dos produtos dos próprios pedidos, em qualquer situação.
  - O acompanhamento (`track_order`) e o painel não mudam.
  - Testado no banco e pela API: o cliente não lê a linha; o item traz o contratado; a função traz só id e nome; outro cliente não vê; o visitante não chama.

**2. Edição concorrente.**
- **Solução:** reaproveitar a versão que já existe. `alterar_situacao_produto` passou a subir a versão da configuração, como toda gravação do produto, com registro no histórico.
- Uma tela aberta antes da mudança de situação recebe EA009 ao salvar. Vale para o formulário e para o editor da personalização.
- Testado:
  - no banco;
  - nas corridas (a gravação com a versão de antes espera e é recusada);
  - no navegador, com duas abas: a edição aberta no rascunho, a outra aba publica pela lista, e salvar mostra "alterado em outra tela" sem mudar nada.
- Custo: uma linha a mais no histórico da configuração por mudança de situação, igual à das outras gravações do produto.

**3. Imagens: reinclusão de referência durante a remoção.**
- **Garantia:** [F] toda gravação em `products` trava a linha da versão do catálogo para escrever até o fim da transação, seja pelas funções, seja pelo gatilho da versão na gravação direta.
- **Reserva:** `reservar_imagens_para_remocao()` toma essa linha em modo compartilhado. Assim:
  - nenhuma gravação que acrescente uma referência fica em andamento durante a conferência;
  - só é reservado o que nenhum produto usa;
  - as compras não esperam, porque também usam a trava compartilhada.
- **Gatilho:** recusa (`imagem_removida`) referência a um caminho reservado ou removido.
- **Lápide:** depois da remoção do Storage, a linha fica com `removida_em`. Uma referência nova continua recusada, o que evita endereço para arquivo inexistente.
- **Na dúvida, o arquivo fica:**
  - envio incerto nunca é reservado;
  - falha do Storage, devolvida ou lançada, deixa o resultado incerto (a remoção pode ter acontecido). A reserva fica, com a tentativa e o erro, e a referência continua recusada, inclusive durante as novas tentativas. Isso atende à ressalva da Ana na revisão do PR #83; antes, a reserva era liberada;
  - sem a lápide gravada, a reserva continua (recusando referências) e a próxima rodada refaz;
  - uma reserva parada há mais de 10 minutos é refeita, ainda reservada.
- Testado nas duas ordens da corrida: com a referência em andamento, a reserva espera e não reserva; com a reserva em andamento, a referência espera e é recusada.
- [I] Fica fora da garantia só quem desliga os gatilhos, como na restauração de backup (`session_replication_role = replica`), que é um procedimento à parte.

**4. Falha intermitente do checkout** (evidência de `tests/helpers/evidencias.mjs`, na rodada de 2026-12-20 06:13 UTC).
- [F] **Etapa "recusa atrasada":**
  - o teste segura a resposta de uma compra da aba H (`route.fetch` e, depois, `route.fulfill`);
  - a aba G compra e é fechada;
  - a resposta de H é liberada 3 ms depois.
- [F] **O que se viu:** o Chromium registrou a requisição retida como `net::ERR_ABORTED` no instante da liberação, e o evento `requestfinished` não veio. O teste esperou 45 s e falhou.
  - A aplicação não chegou a ser exercitada nessa etapa: o app não aborta requisições (nenhum `AbortController`), e o cliente de ações do Next também não.
- [I] **Causa provável:** a interação entre a resposta retida pela interceptação do Playwright e o fechamento da outra aba do mesmo contexto. É do roteiro, não do app.
- [F] **Não é regressão:**
  - a onda 3 não toca esse fluxo;
  - a falha intermitente do checkout já existia antes (§6.6);
  - depois dela, 5 rodadas seguidas passaram 21/21.
- Escopo não ampliado. [R] Se voltar a ocorrer: no roteiro, liberar a resposta antes de fechar a aba G, ou esperar também `requestfailed` e repetir a etapa.

### 8.11 Publicação (2026-12-20)

Autorizada depois da ressalva da revisão do PR #83: com falha do Storage, a reserva fica (commit `d922e34`). Horários em UTC.

Nenhum pedido criado, nenhum dado comercial alterado e os cinco arquivos antigos do Storage intactos. A loja continua em modo demonstração.

1. **Conferência prévia** (17:33; só leitura):
   - 34 migrations, a última do F4b;
   - a função de pedido e o piso com os md5 dos arquivos do F4b e do F4a;
   - sem a coluna `situacao` e sem a fila;
   - 6 produtos, nenhum sem imagem; 210 vínculos;
   - 14 pedidos cancelados, 15 itens, 9 adicionais; estoque 151 em 5;
   - versão do catálogo 39; modo demonstração ligado;
   - 19 arquivos no Storage, 5 sem uso (os antigos);
   - piso F3.
   - Linha de base sem mudança desde a publicação do F4b. Advisors: 25 de segurança e 34 de desempenho.
2. **Backup** `completo-producao-2026-12-20-17-33-33-4b4a`:
   - 52 tabelas e 441 linhas conferidas; 19 arquivos; pasta 700, arquivos 600;
   - restauração da estrutura numa pilha local separada: 19/19.
3. **Ensaio local** (7/7):
   - a partida foi o ramo com a onda 3 revertida pelo próprio script de reversão, com a estrutura igual, campo a campo, à lida na produção;
   - a trava recusou um produto sem imagem e a repetição;
   - aplicada, a estrutura ficou igual à do ramo;
   - a reversão foi recusada com produto arquivado;
   - revertida, ficou igual à produção de antes; reaplicada, igual ao ramo.
   - O script de aplicação traz a trava, a migration do commit revisado (md5 `7095a189…`) e o registro no histórico, numa transação só.
4. **Migration** às 17:38:56 (HTTP 201, 753 ms), com o mesmo script do ensaio. Antes, uma nova leitura confirmou a produção igual à da conferência.
5. **Conferências depois da migration** (app anterior ainda no ar):
   - estrutura igual à do ramo, campo a campo;
   - dados iguais (produtos, vínculos, opções, estoque, pedidos, itens, adicionais, catálogo 39, loja, histórico da configuração, Storage);
   - os 6 produtos publicados; a fila vazia;
   - linha de base só com o previsto;
   - advisors de segurança 29 (+1 a fila com RLS sem política; +3 funções `SECURITY DEFINER` executáveis por usuário logado: situação, exclusão e histórico do cliente, que conferem a administração ou o próprio usuário por dentro); desempenho 34;
   - loja 12/12.
6. **Merge do #83** em squash (`f826079`) às 17:40:39, com a árvore idêntica a `d922e34`. Segredos e prévia da Vercel verdes no último commit.
7. **Publicação do app** às 17:41:14.
8. **Conferências depois do app:**
   - páginas públicas com 200;
   - a página de produto inexistente é a de "não disponível", com `noindex`;
   - o visitante lê, pela API, os 6 produtos, todos publicados;
   - loja 12/12: sacola antiga e peça nova simuladas sem "novos valores", no computador e no iPhone; só leituras e a simulação;
   - dados e linha de base sem mudança desde a migration;
   - modo demonstração ligado.

**Piso de reversão vigente: O3** (pela estrutura). Pelos dados, "qualquer": nenhum produto fora da loja.
- O app não pode voltar a uma versão anterior à onda 3: o painel anterior criaria rascunhos que não publica e não excluiria produtos.
- A reversão da migration segue a pilha: onda 3, F4b, F4a, F3. A da onda 3 é recusada enquanto houver produto fora da loja.

**Validação funcional pela Ana** (o painel exige login): pode ocorrer durante o uso normal do painel.

## 9. Onda 4: personalização por categoria (migration `20261227000000`; em produção desde 2026-12-20, §9.12)

Proposta aprovada em 2026-12-20, com as cinco decisões recomendadas e cinco complementos da Ana. Implementação só no local, com os testes primeiro (commit `ba9fe5a`): nada foi enviado nem publicado.

### 9.1 Decisões aprovadas

1. **Ids:** cada produto que segue o padrão guarda um mapa "id do padrão → id do produto", montado na adoção. Os produtos de hoje mantêm os ids.
2. **Produto que muda de categoria:** fica independente, com a personalização atual.
3. **Padrão removido:** quem o seguia fica independente, sem mudar a loja.
4. **Vínculo de um seguidor:** só pelo editor do padrão; a página de opções mostra, sem permitir alterar.
5. **Piso:** O3 pela estrutura; O4 pelos dados quando houver padrão gravado, com ou sem seguidor (§9.10).

Fora do escopo: histórico próprio dos padrões e padrão herdado entre categorias.

### 9.2 Complementos e como foram tratados

**1. Correspondência só com equivalência inequívoca.** O painel casa os campos na adoção (`casarComPadrao`, `src/lib/montagem/padrao.ts`), nesta ordem:
1. o mesmo id, com o mesmo tipo (o produto já veio do padrão);
2. a marca da configuração inicial (`legado`), com o mesmo tipo;
3. o mesmo tipo, a mesma origem e o mesmo nome (sem diferença de maiúsculas e espaços), único dos dois lados.

- Nas escolhas de uma lista casada: o mesmo id, ou o nome e o material juntos, únicos dos dois lados.
- **Ambiguidade:** dois candidatos com a mesma assinatura não casam; a prévia diz qual nome ficou sem correspondência.
- **Colisão:** um id do padrão que o produto usa para outra coisa ganha um id novo.
- **Reutilização indevida:** o banco confere o mapa (`padrao_mapa_problemas`): só ids do padrão, nenhum id do produto para dois do padrão, e o mesmo papel e tipo (campo × escolha, texto × lista × biblioteca de outro tipo, escolha do campo certo).
- [I] Interpretação de "sem presumir equivalência apenas pelo nome ou material": o nome nunca decide sozinho num campo (tipo e origem também), e numa escolha de lista vale junto com o material, dentro de um campo já casado. [R] Se preferirem mais rigor, a escolha sem material pode deixar de casar pelo nome: a sacola com ela passaria a pedir revisão na adoção.

**2. Sacolas sem revisão quando a configuração efetiva continua equivalente.** [F] Com os ids preservados e o conteúdo igual, a peça guardada antes da adoção finaliza sem revisão (unidade, pelo motor da loja, e navegador, com uma compra de verdade no local). Mudanças de conteúdo seguem as regras de sempre: o preço é recalculado, o limite menor aponta o texto longo, e a resposta a um campo que saiu pede revisão.

**3. Versões conferidas e vínculo de herança protegido.**
- A adoção vai com o mapa mostrado na prévia e as versões do produto e do padrão daquela prévia; qualquer mudança depois é recusada (EA009), e nada muda.
- Toda mudança no vínculo de herança (seguir, tornar independente, remover o padrão, mudar de categoria) sobe a versão da configuração do produto, mesmo com o conteúdo igual: uma tela aberta antes recebe EA009 ao salvar. Pela gravação direta na API, mudar a categoria de um seguidor só é aceito com a versão seguinte na mesma gravação (§9.10).
- Os outros caminhos ficam fechados no banco (EA012, `segue_padrao`): `salvar_produto`, a página de opções e a gravação direta pela API. A personalização de um seguidor só pode ficar igual à derivada do padrão, e os vínculos da personalização só entram ou saem pelo padrão. As tabelas do padrão só são gravadas pelas funções.

**4. Bloqueio só no que é herdado.** [F] Nome, preço, prazos, imagens, categoria e situação de um seguidor continuam editáveis; os vínculos de envio e de embalagem também (não fazem parte do padrão).

**5. Criar o padrão a partir de um produto.** A janela exige a escolha "passa a seguir" ou "continua independente" (sem valor inicial; o botão só habilita depois). Um resumo diz o que acontece antes da confirmação, e o banco recusa a chamada sem a escolha.

### 9.3 Divergências e pontos de atenção

- **D1. A versão sobe mesmo sem mudança de conteúdo** quando o vínculo de herança muda. A recomendação antiga da §3 era "adoção sem mudança efetiva não regrava a configuração". O conteúdo não é regravado; só a versão sobe, para cumprir o complemento 3. As sacolas não dependem da versão: [F] continuam válidas.
- **D2. O banco confere a integridade do mapa, não a equivalência.** A equivalência é calculada no painel e mostrada na prévia; o banco garante papel, tipo e unicidade. Uma chamada montada à mão pela API (só a administração) poderia ligar, por exemplo, dois campos de texto de nomes diferentes. [R] Manter assim: refazer a correspondência no banco duplicaria a regra em SQL sem ganho de segurança.

### 9.4 Banco (migration `20261227000000_padrao_por_categoria`)

- **Tabelas, só da administração (leitura) e gravadas só pelas funções:**
  - `padroes_personalizacao` (uma por categoria; validada como a do produto; versão de 1 em 1);
  - `padrao_opcoes` (os vínculos da biblioteca);
  - `padrao_referencias` (protege as opções usadas como material ou em condição, como o índice do produto);
  - `padrao_seguidores` (produto, categoria e mapa; a chave (produto, categoria) → `products(id, category_id)` garante que o seguidor é da categoria).
- **Funções do painel**, todas com a trava da versão do catálogo antes de qualquer outra:
  - `criar_padrao_do_produto`, `salvar_padrao` (cria ou grava e propaga), `seguir_padrao`, `tornar_independente`, `remover_padrao`;
  - `salvar_produto` aceita `seguir_padrao` na criação (com a versão do padrão que a tela mostrou).
- **Propagação:** em ordem de id, para rascunhos e arquivados também; a versão de um seguidor sobe só se a configuração derivada ou os vínculos dele mudam.
- **Gatilhos:** a personalização e os vínculos herdados de um seguidor (EA012); mudar de categoria deixa o produto independente, desde que a mesma gravação suba a versão (`categoria_sem_versao`). Excluir o produto ou a opção continua possível.
- **Espelhos no app:** `personalizacao_remapeada` e `padrao_mapa_problemas`, com paridade testada.
- **Piso:** O3 pela estrutura; pelos dados, O4 com algum padrão gravado (`padroes`), mesmo sem seguidor.
- **Reversão:** `supabase/rollbacks/20261227000000_padrao_por_categoria_down.sql`.
  - Com padrão gravado, só com a declaração de que foi exportado (`SET essencia.padroes_exportados = 'sim'`).
  - Os seguidores ficam com a configuração e os vínculos.
  - `salvar_produto` volta idêntica à do F4a e o piso, à da onda 3.
  - A reversão da onda 3 passa a recusar enquanto a O4 estiver aplicada.

### 9.5 App

- **Categorias:** a coluna "Personalização" (padrão, campos e quantos seguem). Criar (do zero ou de um produto, com a escolha explícita), editar e remover (com a contagem de quem fica independente).
- **Editor do padrão** (`/admin/categorias/[id]/personalizacao`): o mesmo editor do produto. Antes de gravar, mostra o efeito em cada seguidor (rascunho, publicado e arquivado). Sem padrão, abre vazio; a primeira gravação cria.
- **Personalização do produto:**
  - seguidor: só leitura (abre e mostra, sem editar), com "Editar o padrão" e "Tornar independente";
  - independente numa categoria com padrão: "Seguir o padrão", com a prévia (iguais, mudam, entram, saem, ambíguos, opções que entram e saem). Só sem alterações pendentes.
- **Produtos:** a etiqueta "Padrão" ou "Própria". Na criação numa categoria com padrão, três caminhos: seguir (recomendado), copiar e editar à parte, ou começar vazio. Na edição de um seguidor, o aviso de que mudar de categoria o deixa independente.
- **Opções:** o vínculo de um seguidor aparece sem poder mudar, com o caminho para o padrão. "Onde é usada" lista também os padrões, inclusive sem seguidores, sem contá-los como produtos; a confirmação de desativar faz a mesma distinção.

### 9.6 Testes

- **Banco** (`supabase/tests/padroes.sql`, 86 verificações): estrutura e leitura; criação com a escolha explícita; recusas por todos os caminhos; dados próprios editáveis; adoção com versões e mapa conferidos e ids preservados; propagação para rascunho e arquivado, com a versão subindo só em quem muda; proteção das opções; criação seguindo ou como cópia; independência, troca de categoria (pelo painel e pela gravação direta), exclusão, remoção do padrão; padrão recriado e mudança só de vínculos (§9.11); exclusão de categoria com padrão; piso com e sem seguidor.
- **Corridas** (`tests/concorrencia/padroes.mjs`, 7): padrão × compra, × adoção, × gravação do seguidor, × página de opções, × independência, exclusão de categoria × criação do padrão, nas duas ordens, e um laço de seis sessões. Nenhum impasse; no fim, todo seguidor igual ao derivado do padrão.
- **Paridade** (`tests/compat/padroes-paridade.mjs`, 624): remapeamento e mapa no app e no banco, nos casos compartilhados e em 300 casamentos aleatórios (todos aceitos pelo banco).
- **Reversão e compatibilidade** (`tests/compat/padroes-reversao.mjs`, 10): ordem das camadas; estrutura e md5; API (visitante, cliente, administração); o app da onda 3 com a O4; reversão recusada sem a declaração; revertida e reaplicada.
- **Unidade** (`tests/unit/padrao.test.ts`, 44): casamento (marca, nome, ambiguidade, tipo, colisão, listas, condições), sacola pelo motor, prévia, vínculos e efeito nos seguidores. Mais 2 em `tests/unit/usos-das-opcoes.test.ts`: o padrão sem seguidores em "Onde é usada", fora das contagens de produtos.
- **Navegador** (`tests/e2e/painel-padroes.mjs`, 14), com capturas.
- **Regressão:** banco 604/604; corridas 68/68; compatibilidade toda verde (as reversões antigas tiram a O4 antes da O3 e a recolocam no fim); unidade 575/575; navegador sem regressão (catálogo 15/15, com a exclusão de categoria pela função nova; personalização 16/16, melhorias 7/7, janelas 18/18, situação 16/16, montagem 10/10, vitrine 4/4, checkout 21/21, instantâneo 5/5); build de produção sem erro.

### 9.7 Limitações

- **Padrão criado do zero, sem as marcas da configuração inicial:** um produto que o adota perde as marcas. Peças muito antigas na sacola (de antes do bloco F, em campos fixos) pedem revisão nesse produto. A prévia mostra "ajuste interno". O padrão criado a partir de um produto de hoje mantém as marcas.
- **Sem histórico próprio do padrão** (fora do escopo): o histórico de cada seguidor registra cada versão dele.
- **A prévia da adoção é calculada no navegador.** O banco garante a integridade (D2).
- **Laço das corridas:** sob escrita contínua do catálogo, as compras do laço recebem EA010 (a versão mudou durante a espera), o que é o comportamento certo. Compra × padrão está nas corridas dedicadas.
- **Entre a migration e o app novo** (minutos): o painel anterior não vê os padrões. Como nenhum produto segue um padrão até o app novo ser usado, nada muda para ele.

### 9.8 Publicação proposta (etapa futura, com autorização)

1. **Leitura da produção:** migrations até a onda 3; `salvar_produto` com o md5 do F4a e o piso com o da onda 3; tabelas do padrão ausentes; linha de base e advisors.
2. **Backup completo,** com a restauração da estrutura.
3. **Ensaio local na estrutura da produção:** aplicação, travas, reversão (com e sem padrão gravado) e reaplicação.
4. **Migration primeiro,** num script com trava: onda 3 aplicada e tabelas do padrão ausentes. Nenhum produto passa a seguir um padrão.
5. **Merge do PR e publicação do app.**
6. **Conferências:**
   - estrutura igual à do ensaio;
   - dados iguais (configurações e vínculos de todos os produtos, pelo md5);
   - linha de base só com o previsto;
   - advisors: [I] esperados os avisos novos das funções `SECURITY DEFINER` executáveis por usuário logado (as do painel; conferem a administração por dentro). Eram cinco; com `excluir_categoria` (§9.11), seis, e mais um da tabela de versões com RLS sem política (§9.12);
   - loja 12/12; modo demonstração; piso O3 (nenhum padrão ainda).
7. **Primeiro uso (pela Ana, no painel, depois da publicação):** criar o padrão da categoria com 3 produtos a partir de um deles e adotar nos outros dois pela prévia. [I] Esperado: todos os campos "ficam iguais" (mesma estrutura e mesmos vínculos), sem mudança na loja. A partir do primeiro padrão gravado, o piso passa a O4.

**Reversão:**
- **Do app:** volta ao da onda 3. Com seguidores, a personalização deles fica bloqueada para o app anterior (o banco recusa, nada se perde).
- **Da migration:** pela pilha (onda 4 antes da 3). Com padrão gravado, exige o backup dos padrões e a declaração; os seguidores ficam com o que têm.

### 9.9 Capturas

Banco local, dados de teste: `docs/capturas/onda-4/`.
- Criar o padrão com a escolha explícita e o editor do padrão.
- O seguidor só para leitura; a adoção com a prévia; a sacola de antes da adoção finalizada.
- A gravação do padrão com o efeito em cada seguidor; a adoção de um arquivado com o campo que sai.
- A etiqueta na lista, os três caminhos da criação e o vínculo do seguidor na página de opções.
- A prévia desatualizada recusada, o produto de volta a independente e a remoção do padrão.
- "Onde é usada" de uma opção que só um padrão sem seguidores usa.
- A exclusão de categoria com o padrão criado em outra aba: recusada; recarregada, a confirmação o cita.
- As categorias no celular.

### 9.10 Ajustes antes do PR (2026-12-20)

Aprovadas a implementação, as divergências D1 e D2 e a correspondência pelo nome das opções de lista sem material. Três pontos avaliados antes do PR:

1. **Mudança de categoria pela gravação direta na API.** [F] O gatilho deixava o seguidor independente sem subir a versão: uma tela aberta antes não receberia EA009.
   - Ajuste: a mudança de categoria de um seguidor só é aceita se a mesma gravação subir a versão da configuração. `salvar_produto` (o painel) já sobe; a gravação direta precisa mandar a configuração com a versão seguinte, e só a categoria é recusada (`categoria_sem_versao`).
   - [R] Por que não subir a versão dentro do gatilho: os gatilhos da configuração só disparam quando a gravação a inclui, então a versão nova ficaria fora do histórico. Recusar mantém uma regra só.
2. **Piso com padrão sem seguidores.** [F] A proposta aprovada dizia "O4 pelos dados quando existir padrão ou produto que o siga"; a implementação contava só os seguidores. Divergência minha, corrigida.
   - Com padrão gravado, o app anterior não o vê nem o edita. A exclusão de uma categoria sem produtos apagaria o padrão sem aviso (o app atual avisa na confirmação).
   - Agora: piso O4 pelos dados e no total com qualquer padrão gravado, com ou sem seguidor.
   - [R] Não adotado: trocar a exclusão em cascata do padrão por recusa. O piso já impede o app anterior com padrões, e a recusa acrescentaria um passo à exclusão de categoria no app atual.
3. **"Onde é usada".** [F] Os dados já incluíam os padrões, inclusive sem seguidores; a tela os contava como produtos ("Usada em 1 produto"; "some da loja em 1 produto").
   - Ajuste: a contagem e os cabeçalhos separam produtos e padrões ("Usada no padrão de 1 categoria"; "em 3 produtos e no padrão de 1 categoria").
   - Desativar uma opção que só um padrão usa diz que nenhum produto a oferece agora e que ela está no padrão.

**Testes direcionados:**
- banco: gravação direta só da categoria recusada e, com a versão seguinte, aceita e registrada no histórico; piso O4 com um padrão sem seguidores; O3 sem padrões;
- unidade: o padrão sem seguidores nos usos e nas contagens;
- navegador: "Onde é usada" e "Desativar" de uma opção que só um padrão usa.

**Isolamento dos testes:**
- os testes novos de reversão e de corridas passaram a limpar a fila das imagens descartadas, como os da onda 3;
- a conferência "excluir um produto sem imagem não registra nada" (`supabase/tests/situacao.sql`) passou a contar só o que o próprio teste registra. Antes, falhava se rodasse depois de outro teste que deixa na fila um produto excluído (dependência de ordem que já existia).

### 9.11 Revisão do PR #85 (2026-12-20)

Aprovados os ajustes da §9.10 e a estratégia de publicação. Dois pontos restantes, ambos procedentes:

1. **Identidade do padrão.** [F] Removido e recriado, o padrão voltava à versão 1. Uma tela antiga, com a versão do padrão removido, passava pela conferência de edição, remoção, adoção e criação de produto seguindo o padrão. [F] Além disso, o banco aceitava uma gravação do padrão sem subir a versão quando o documento vinha idêntico: uma mudança só nos vínculos podia não invalidar as telas antigas.
   - Ajuste: a versão do padrão é contínua por categoria (`padrao_versoes`, só dos gatilhos e das funções). O padrão recriado continua a contagem, e nenhuma versão vista por uma tela antiga se repete. Toda gravação do padrão sobe a versão, inclusive a que muda só os vínculos (`personalizacao_versao`).
   - [R] Por que não um identificador novo por padrão: daria o mesmo resultado, mas mudaria a assinatura de todas as funções e o que o painel guarda. A versão contínua resolve só no banco, sem mudar as chamadas.
2. **Exclusão de categoria.** [F] A confirmação usava o estado da tela, e a cascata apagava um padrão criado em outra aba depois.
   - Ajuste: o padrão não sai mais em cascata (a exclusão direta de categoria com padrão é recusada). `excluir_categoria` exclui a categoria e o padrão juntos, com a versão do padrão que a confirmação mostrou (nenhuma, se não mostrou padrão). Outra tela criou, mudou ou removeu o padrão: EA009, nada sai.
   - Atomicidade: a função trava a linha da categoria antes; quem cria o padrão trava a mesma linha (chave estrangeira). A criação em andamento termina antes e é vista; a que vem depois não acha mais a categoria.
   - Efeito a mais: o app anterior não consegue excluir a categoria com padrão (o banco recusa), o que reforça o piso O4 da §9.10.

**Testes direcionados:**
- banco: padrão recriado com a versão seguinte; tela com a versão do padrão removido recusada em gravar, remover, adotar e criar seguindo; mudança só de vínculos sobe a versão; documento sem subir a versão recusado; exclusão direta recusada; exclusão pela função sem ter visto o padrão, com outra versão e com a certa; categoria sem padrão e com produtos;
- corridas: exclusão de categoria × criação do padrão, nas duas ordens;
- navegador: a exclusão com o padrão criado em outra aba depois de a lista abrir;
- compatibilidade: a estrutura nova (versões, função, sem cascata) e a reversão sem ela.

### 9.12 Publicação (2026-12-20)

Autorizada depois da revisão do PR #85 (§9.11). Horários em UTC.

Nenhum pedido criado, nenhum dado comercial alterado, e nenhum produto passou a seguir um padrão. A loja continua em modo demonstração.

1. **Conferência prévia** (21:21; só leitura):
   - 35 migrations, a última da onda 3;
   - a função de pedido, `salvar_produto` e o piso com os md5 dos arquivos da onda 3, do F4a e da onda 3 (`4df9a7bc…`, `1b6d51e7…`, `eb782ff0…`);
   - sem as tabelas do padrão e sem a chave (id, categoria);
   - 6 produtos, todos publicados e com categoria; 210 vínculos; 7 categorias;
   - 14 pedidos cancelados, 15 itens, 9 adicionais; estoque 151 em 5;
   - versão do catálogo 39; modo demonstração ligado; 19 arquivos no Storage; fila de imagens vazia;
   - piso O3 (pelos dados, "qualquer").
   - Linha de base sem mudança desde a publicação da onda 3. Advisors: 29 de segurança e 34 de desempenho.
2. **Backup** `completo-producao-2026-12-20-21-22-08-0f2e`:
   - 53 tabelas e 442 linhas conferidas; 19 arquivos; pasta 700, arquivos 600;
   - restauração da estrutura numa pilha local separada: 19/19.
3. **Ensaio local** (6/6):
   - a partida foi o ramo com a onda 4 revertida pelo próprio script de reversão, com a estrutura igual, campo a campo, à lida na produção;
   - aplicada, a estrutura ficou igual à do ramo, com os dados iguais e nenhum padrão;
   - a trava recusou a repetição;
   - a reversão foi recusada com um padrão gravado, sem a declaração;
   - revertida, ficou igual à produção de antes; reaplicada, igual ao ramo.
   - O script de aplicação traz a trava (histórico, md5 das três funções e objetos da onda 4 ausentes), a migration do commit revisado (md5 `75cc8271…`) e o registro no histórico, numa transação só.
4. **Migration** às 21:26:46 (HTTP 201, 563 ms), com o mesmo script do ensaio. Antes, uma nova leitura confirmou a produção igual à da conferência.
5. **Conferências depois da migration** (app anterior ainda no ar):
   - estrutura igual à do ramo, campo a campo;
   - dados iguais (produtos e configurações, vínculos, opções, categorias, estoque, pedidos, itens, adicionais, catálogo 39, loja, histórico da configuração, Storage, fila);
   - só mudaram o histórico (36), `salvar_produto` (`eef5ec50…`), o piso (`02b9132b…`), as cinco tabelas novas e a chave (id, categoria); nenhum padrão nem seguidor;
   - advisors de segurança 36: +1 a tabela de versões com RLS sem política (por desenho: só os gatilhos e as funções a usam); +6 funções `SECURITY DEFINER` do painel executáveis por usuário logado (conferem a administração por dentro);
   - advisors de desempenho 40: +5 índices ainda sem uso nas tabelas novas (vazias); +1 a chave composta do seguidor sem índice próprio (informativo; o da chave primária cobre o produto);
   - loja 12/12.
6. **Merge do #85** em squash (`d9dddfa`) às 21:28, com a árvore idêntica a `bf90bdb`. Segredos e prévia da Vercel verdes no último commit.
7. **Publicação do app** às 21:29:25.
8. **Conferências depois do app:**
   - páginas públicas com 200; a página de produto inexistente é a de "não disponível", com `noindex`;
   - loja 12/12: sacola antiga e peça nova simuladas sem "novos valores", no computador e no iPhone; só leituras e a simulação;
   - dados e estrutura iguais aos de depois da migration;
   - linha de base só com os objetos novos da onda 4;
   - modo demonstração ligado;
   - piso O3, com 0 padrões e 0 produtos seguindo.
- [F] Observação: a sequência da tabela de referências do padrão ficou com as permissões padrão do Supabase, como a do índice de referências do bloco F. A tabela não tem escrita para ninguém além das funções, e a sequência não é exposta pela API.

**Piso de reversão vigente: O3** (pela estrutura e no total). Pelos dados, "qualquer". Com o primeiro padrão gravado, passa a O4.
- **Do app:** pode voltar ao da onda 3 enquanto não houver padrão. Com padrão, não (piso O4).
- **Da migration:** pela pilha (onda 4 antes da 3). Com padrão gravado, exige o backup dos padrões e a declaração.

**Validação funcional pela Ana** (o painel exige login): o primeiro uso da §9.8 (item 7), no uso normal do painel.
