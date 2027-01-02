# Essência & Arte

Loja online de produtos artesanais personalizados, com painel administrativo.

O cliente monta o pedido em um wizard de 5 passos (Produto → Modelo → Personalização → Entrega → Resumo), adiciona à sacola e paga o **sinal via PIX estático** (QR Code + copia-e-cola). A confirmação do pagamento é **manual no admin**.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript. Atenção: esta versão tem mudanças incompatíveis com versões anteriores; leia [AGENTS.md](AGENTS.md).
- **Supabase**: Postgres, Auth e Storage. Migrations em [`supabase/migrations/`](supabase/migrations/).
- Tailwind CSS 4, componentes base em [`src/components/ui/`](src/components/ui/), Zustand (sacola/wizard), react-hook-form + zod.
- Deploy na **Vercel**: cada push na `main` publica em produção, e cada PR gera uma prévia.

## Rodando localmente

```bash
pnpm install
cp .env.example .env.local   # preencha os valores
pnpm dev                     # http://localhost:3000
```

Outros comandos: `pnpm build` (build de produção), `pnpm lint`, `pnpm typecheck` (tipos, com as rotas geradas pelo `next typegen`) e os testes (ver "Testes", abaixo).

As variáveis de ambiente estão documentadas em [`.env.example`](.env.example). Sem `PIX_KEY` válida, o servidor recusa a compra antes de gravar (item 38) e o painel avisa "PIX com problema".

## Administradores

Admin é quem tem `app_metadata.role = "admin"` no Supabase Auth. A mesma regra vale no app ([`src/lib/auth/admin.ts`](src/lib/auth/admin.ts)) e no banco (função `public.is_admin()`, usada pelas policies de RLS). Só a service role grava `app_metadata`, então ninguém se promove sozinho.

Para tornar alguém admin, a pessoa precisa ter conta (cadastro no site). Depois, no SQL Editor do Supabase:

```sql
UPDATE auth.users
SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'
WHERE email = 'pessoa@exemplo.com';
```

Para remover, use `raw_app_meta_data - 'role'`. Vale na hora para o banco; o painel pode pedir novo login.

**Verificação em duas etapas (SEC-18):**
- o painel inteiro exige, além da senha, o código de um aplicativo autenticador (TOTP);
- quem ainda não tem o fator o ativa na primeira entrada, com a senha digitada há até 15 minutos;
- no banco, `is_admin()` só aceita o token de uma sessão verificada (aal2) que ainda existe e está ligada a um fator verificado: sem fator, a conta não age como administração, nem direto na API, e o token de uma sessão encerrada deixa de valer na hora;
- o painel segue o banco: se a sessão perdeu a verificação, ele pede o código de novo;
- ativar o fator encerra as outras sessões da conta que estão só com a senha;
- a página **Segurança** do painel cadastra um segundo aplicativo.

Publicação, recuperação de acesso e o que continua em aberto: [`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md`](docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md).

## Testes

Nenhum teste grava em produção. O desenvolvimento local, as prévias e a produção usam hoje o **mesmo banco**; por isso os testes de banco rodam só num Supabase local (Docker), montado com as migrations do repositório e sem dados reais.

**Ambiente** (Docker Desktop aberto e `psql` instalado):

```bash
pnpm db:local    # sobe o Supabase local (~1 min; a 1ª vez baixa as imagens)
pnpm db:reset    # refaz o banco LOCAL do zero com todas as migrations (ex.: depois de criar uma)
pnpm db:stop     # desliga os contêineres (os dados locais ficam num volume do Docker)
pnpm dev:local   # o app (porta 3200) contra o banco local; as chaves vêm de `supabase status` e valem mais que o .env.local
                 # (o PIX é fictício; para testar outro: PIX_KEY=... pnpm dev:local)
pnpm catalogo:exemplo   # troca o catálogo fictício das migrations pela estrutura do catálogo de demonstração
                        # (etapa 3a), sem dados pessoais e com imagens substitutas; --ensaio importa, confere e desfaz.
                        # Os testes usam o catálogo fictício: pnpm db:reset o restaura
```

Para entrar no painel local, crie uma conta de administração fictícia pela API de Auth local e cadastre um aplicativo autenticador na primeira entrada; os testes fazem isso sozinhos ([`tests/helpers/segundo-fator.mjs`](tests/helpers/segundo-fator.mjs)).

**Testes:**

| Comando | O que testa | Onde |
|---|---|---|
| `pnpm test` | Preço, entrada, frete, endereço, PIX (formatos de chave, bytes, CRC), a compra no servidor (identificação, repetição, valores exibidos, respostas do banco, logs sem dados pessoais) e a sacola e as compras no navegador com várias abas, as ações do painel de pedidos (inclusive o cancelamento com devolução de materiais e a recusa de operação financeira feita com o livro desatualizado, HIG-19), o rascunho financeiro com duas abas abertas (HIG-23), os arquivos `"use server"` (só exportam funções assíncronas), os preços do catálogo (COE-36) e o ajuste de estoque condicional (COE-37) e o nome dos arquivos da linha de base | Sem banco ([`tests/unit`](tests/unit); o banco é simulado) |
| `pnpm test:db` | Cada [`supabase/tests/*.sql`](supabase/tests): o que visitante, cliente e admin podem ler e alterar; criação de pedido (mesma compra, PIX coerente, estoque somado, COE-25, imutabilidade) e estoque; preços e estoque válidos (COE-36, COE-37); endereços dos clientes e a trava da demonstração para contas existentes (SEC-19, [`contas.sql`](supabase/tests/contas.sql)). Cada arquivo roda numa transação desfeita no fim | Banco local |
| `pnpm test:concorrencia` | Corridas entre sessões de verdade: dois cancelamentos e cancelar × confirmar ([`pedidos.mjs`](tests/concorrencia/pedidos.mjs)); a mesma compra em duas conexões, várias compras pela última unidade e criar × cancelar em ordens opostas ([`checkout.mjs`](tests/concorrencia/checkout.mjs)); limites contra abuso (item 39b) com pedidos simultâneos, repetições e linhas sobrepostas ([`limites.mjs`](tests/concorrencia/limites.mjs)); cancelamento com devolução de materiais (item 39c-1): dois cancelamentos simultâneos, cancelar × outra mudança de status, cancelar × compra nova com os mesmos materiais e opção apagada do catálogo no meio do cancelamento ([`devolucao.mjs`](tests/concorrencia/devolucao.mjs)); livro financeiro (item 39c-2a): o mesmo envio em duas abas, a mesma transação em dois pedidos, anular × registrar de novo, dois reembolsos que juntos passam do recebido e cancelar × registrar ([`financeiro.mjs`](tests/concorrencia/financeiro.mjs)); fluxos (item 39c-2b): confirmar × cancelar, a mesma confirmação em duas abas, aplicações acima do disponível, aplicações e anulações pelos lados opostos, sem 40P01, e devoluções do mesmo PIX original pela origem e pelo destino, inclusive com a anulação desse PIX ([`fluxos.mjs`](tests/concorrencia/fluxos.mjs)); catálogo: incluir produto × excluir a categoria (COE-31) e reserva de pedido × ajuste de estoque do painel (COE-37), nas duas ordens ([`catalogo.mjs`](tests/concorrencia/catalogo.mjs)) | Banco local |
| `pnpm test:compat` | Pela API local (PostgREST): a migration dos limites (item 39b), aplicada com o app atual criando pedidos, a reversão idêntica, o limite por telefone também para o app atual e as tabelas fora da API; o caminho anterior fechado e a reversão do fechamento; a reversão da migration do item 38, o 40P01 no estado anterior, a migration aplicada com o app publicado criando pedidos, a chamada do app novo e as permissões; o fechamento aplicado com o app novo criando pedidos; a devolução de materiais (item 39c-1) com o painel publicado (cancela antes da produção, recusado em produção), a função nova pela API, a reversão que preserva os registros (inclusive de um cancelamento em andamento) e a migration reaplicada; o livro financeiro (item 39c-2a) com o app publicado intacto, as permissões pela API, a reversão recusada com qualquer lançamento (inclusive em andamento) e a migration reaplicada; os fluxos (item 39c-2b) com o painel publicado recusado sem mudar nada, a entrega com saldo só com a justificativa, o truncamento da leitura direta (1000 linhas) contra os relatórios agregados, a reversão recusada com aplicação ou confirmação registrada e a que devolve o gatilho da 39c-1 e as funções da 2a idênticos com o painel publicado criando e cancelando; e, no bloco F, a paridade das regras da configuração entre o app e o banco e as reversões do F1, do F3, do F4a e do F4b (a de baixo recusa enquanto a de cima estiver aplicada; cada uma devolve as funções idênticas às da camada anterior); no F4b, o formato antigo do pedido recusado e os pedidos antigos intactos (acompanhamento, painel, cancelamento com devolução e repetição da compra) ([`tests/compat`](tests/compat)). Volta ao estado do branch no fim | Banco e API locais |
| `pnpm test:painel` | Painel de pedidos no navegador (Playwright): confirmar, agir a partir de uma tela desatualizada (duas abas), falha de conexão e cancelar em produção informando a devolução. Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:pagamentos` | Livro financeiro (item 39c-2a) no navegador: formulário sem valores pré-preenchidos e txid barrado; entrada parcial no painel, no lembrete e no acompanhamento do cliente; lançamento igual e anulação; resposta perdida depois de gravar, recarga e reenvio sem duplicar; cancelamento com dinheiro, devolução pelo PIX original e saída a mais com confirmação; pendências e conciliação ([`painel-pagamentos.mjs`](tests/e2e/painel-pagamentos.mjs)). Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:fluxos` | Fluxos financeiros (item 39c-2b) no navegador: confirmar pagamento e entrega pelo livro (entrega com saldo só com a justificativa, registrada e visível), o diálogo reaberto logo depois de um registro já com o valor novo e uma aba desatualizada recusada com aviso, sem gravar (HIG-19), aplicação entre pedidos com consentimento e titulares, e o cliente (sacola e acompanhamento): a situação guardada no aparelho escondida até a verificação, a verificação falhando sem PIX, o pagamento parcial percebido ao voltar à página, a entrada coberta por aplicação e o livro indisponível ([`painel-fluxos.mjs`](tests/e2e/painel-fluxos.mjs)). Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:catalogo` | Catálogo pelo painel (VF-07) no navegador: preço inválido barrado na tela (COE-36), cadastro, vitrine, edição com imagem no Storage local (HIG-21), opção desativada, estoque ajustado e devolvido, ajuste recusado quando uma reserva acontece durante a edição (COE-37), produto com pedido recusado com mensagem clara (COE-32), categoria com produto recusada, inclusive por uma aba desatualizada (COE-31), e exclusão sem sobras ([`painel-catalogo.mjs`](tests/e2e/painel-catalogo.mjs)). Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:conta` | Conta do cliente (VF-09) no navegador: cadastro, Minha conta, nome editado, troca de senha (erro e sucesso), endereços (criar, marcar o padrão, editar, remover) e sair, com as mensagens da loja (UI-11) ([`loja-conta.mjs`](tests/e2e/loja-conta.mjs)). Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:montagem` | Montagem de uma peça pelos passos, como um cliente (HIG-25). Desde o bloco F, os campos vêm da configuração do produto: cores de 1 a 2 na ordem (D1), cor física sem estoque esgotada (COE-35), glitter opcional com a cor do tassel só com glitter (e retirada com aviso), nome no limite com a taxa, adicional esgotado, preço a cada passo, resumo e sacola com as respostas; um produto de teste com lista obrigatória, texto condicionado e escolha paga; e campo obrigatório sem opções (lista toda inativa, cores sem vínculo), que aparece e avisa. Com pendência, o "Continuar" não avança e leva o foco ao campo pendente (UI-16). Nos dois modos ([`montagem.mjs`](tests/e2e/montagem.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:sacola` | Sacola e montagem como um cliente (etapa 5, entrega 1): alterar uma peça troca a linha certa no mesmo lugar (UI-14), cancelar, a linha removida em outra aba, a peça numa compra sem resposta, remover e desfazer; a concorrência entre abas (salvar a alteração de uma peça cuja compra outra aba acabou de registrar; desfazer a remoção de uma peça que virou pedido em outra aba); a sacola e o menu do celular como janelas (UI-15); cada tela da sacola no topo (UI-13); a montagem que leva ao que falta e o foco no título a cada passo (UI-16); o foco no primeiro erro do formulário da compra (UI-17, modo comum). Nos dois modos ([`sacola.mjs`](tests/e2e/sacola.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:acessibilidade` | Axe (`@axe-core/playwright`) na montagem, na sacola, no finalizar, no menu do celular e no cabeçalho, sem violações (inclusive de contraste, desde a paleta acessível); o contorno e o foco dos campos de texto, com 3:1 contra o fundo de fora (o axe não mede isso); o teclado, com Tab e Shift+Tab, num indicador de foco de 3:1 e sem nada escondido atrás do cabeçalho fixo; nenhuma rolagem horizontal em 320 px; e as páginas gerais comparadas com a referência por modo ([`tests/fixtures/acessibilidade-referencia.json`](tests/fixtures/acessibilidade-referencia.json); `--gravar` regrava a do modo atual) ([`acessibilidade.mjs`](tests/e2e/acessibilidade.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:instantaneo` | Bloco F: o painel e o acompanhamento mostram o pedido como foi contratado (instantâneo), mesmo depois de renomear o produto e o material, mudar o preço e a configuração; pedidos antigos continuam como antes ([`painel-instantaneo.mjs`](tests/e2e/painel-instantaneo.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:personalizacao` | Bloco F, F3: o editor da personalização no painel. Validação no campo; lista própria e texto condicionados; mover, remover e desmarcar recusados com o nome do dependente; prévia com o motor da loja; gravação e a loja seguindo a configuração; Material com estoque e "onde é usada"; edição de nome, preço e cor de opção e aviso ao desativar; gravações concorrentes recusadas; vínculos pela página de opções (aberta ou desatualizada) sem desfazer o editor; gravação lenta com a edição travada e falha de comunicação destravando; produto novo vazio e cópia de outro ([`painel-personalizacao.mjs`](tests/e2e/painel-personalizacao.mjs)). Com `PRINTS=/pasta`, grava capturas de tela. Precisa do app local rodando | App e banco locais |
| `pnpm test:janelas` | Onda 1a das melhorias do painel: janelas próprias no lugar dos diálogos do navegador (excluir, desativar, remover campo, descartar; foco preso, Esc e foco devolvido); aviso ao sair do editor com alterações (links, barra lateral, "Voltar" do navegador, gaveta do celular; fechar a aba continua com o aviso do navegador; no conflito, "Recarregar a versão atual" sem a entrada extra no histórico); botão "Personalização" com a contagem na lista de produtos; dica do nome apagado ([`painel-janelas.mjs`](tests/e2e/painel-janelas.mjs), `docs/MELHORIAS-PAINEL.md`). Com `PRINTS=/pasta`, grava capturas de tela. Precisa do app local rodando | App e banco locais |
| `pnpm test:melhorias` | Onda 1b das melhorias do painel: prévia da personalização no computador (altura da janela, rolagem própria, preço sempre visível com a página rolada, recolher pelo teclado e guardado no navegador) e no celular (barra com o preço e gaveta); campos obrigatórios do produto com a mensagem em cada campo e a nota da entrega (vínculos de entrega preservados); "Onde é usada" com cabeçalho, contagem, grupos por categoria e usos protegidos; aviso exato ao desativar a única opção de um campo obrigatório ([`painel-melhorias.mjs`](tests/e2e/painel-melhorias.mjs), `docs/MELHORIAS-PAINEL.md`). Com `PRINTS=/pasta`, grava capturas de tela. Precisa do app local rodando | App e banco locais |
| `pnpm test:situacao` | Onda 3: rascunho, publicado e arquivado. Produto novo nasce rascunho, com as imagens de nome aleatório no Storage; a loja não mostra nem vende o que não está publicado (início, busca, categoria, página própria de "não disponível" com `noindex`); publicar pela lista com o resumo e o aviso de "sem campos"; recusa quando outra tela mudou o produto (EA009); edição aberta no rascunho e salva depois de outra aba publicar é recusada; tirar a última imagem de um publicado é recusado; imagem retirada e produto excluído saem do Storage, e um envio com a gravação recusada não deixa arquivo; sacola antiga com produto arquivado recusada com a peça indicada; produto com pedido não se exclui; lista no celular ([`painel-situacao.mjs`](tests/e2e/painel-situacao.mjs), `docs/MELHORIAS-PAINEL.md` §8). Com `PRINTS=/pasta`, grava capturas de tela. Precisa do app local rodando | App e banco locais |
| `pnpm test:ia-fotos` | Edição de fotografias com IA no painel, com o provedor simulado (o `pnpm dev:local` fixa `IA_FOTOS=simulado` e a chave vazia: nada sai para a OpenAI): o botão "IA" na foto, o editor (estilos em cartões com referências ilustrativas, fundos, a cota com as gerações utilizadas e os estados de limite de custo, cota esgotada e revisão), gerar, conferir e adicionar (com as mensagens conforme o produto esteja em rascunho, publicado ou arquivado), as instruções adicionais (avisos, troca de estilo, limite de 500, a versão com as próprias instruções, nada do texto no registro), descartar e desfazer, fechar com confirmação, salvar com a versão como `products/ia-<uuid>` ligada à geração, a imagem gerada reconhecida ao reabrir e movida para a capa sem perder a original, o celular (controles das miniaturas sempre visíveis) e a segurança (o registro fora do alcance do navegador; a rota recusa sem sessão e de outra origem) ([`painel-ia-fotos.mjs`](tests/e2e/painel-ia-fotos.mjs), `docs/PROPOSTA-FERRAMENTAS-IA.md` §5.9). Precisa do app local rodando | App e banco locais |
| `pnpm test:padroes` | Onda 4: padrão de personalização por categoria. Criar o padrão a partir de um produto, com a escolha explícita de ele seguir; seguidor só para leitura; adoção com a prévia, com os ids do produto preservados e a sacola montada antes finalizando sem revisão; gravação do padrão com o efeito em cada seguidor (rascunho, publicado, arquivado); etiqueta na lista e os três caminhos da criação; vínculo do seguidor travado na página de opções; prévia desatualizada recusada; tornar independente; remover o padrão; "Onde é usada" de um padrão sem seguidores; exclusão de categoria com o padrão criado em outra aba recusada; categorias no celular ([`painel-padroes.mjs`](tests/e2e/painel-padroes.mjs), `docs/MELHORIAS-PAINEL.md` §9). Com `PRINTS=/pasta`, grava capturas de tela. Precisa do app local rodando | App e banco locais |
| `pnpm test:segundo-fator` | SEC-18 no navegador e no banco: conta sem fator levada à ativação; ativação pelo código QR e pela chave, com código errado recusado; a outra sessão da conta, só com a senha, encerrada, e o token dela sem valer como administração; entrada com senha e código; página Segurança (o único aplicativo não sai; segundo cadastrado e removido); token só de senha recusado pelo banco e aal2 aceito; na API direta, tokens aal2 ainda válidos recusados depois do "Sair", da sessão apagada e do fator removido (pela conta ou pela API de administração); recuperação: o token de antes recusado na hora, e a entrada volta à ativação ([`painel-segundo-fator.mjs`](tests/e2e/painel-segundo-fator.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:imagens` | Envio de imagens e descrição (2026-12-22), só com imagens fictícias: três fotos de 4000×1848 (mais de 4,5 MB juntas) reduzidas a 2.000 px, sem os metadados da câmera, e salvas; arquivo que não é imagem e limite por gravação recusados na tela; recusa do Storage mostrada, sem gravar o produto; descrição normalizada na loja e na meta descrição, e acima de 1.000 caracteres recusada no campo; bucket recusando outro tipo e arquivo acima de 5 MiB ([`painel-imagens.mjs`](tests/e2e/painel-imagens.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:poc-imagens-ia` | Prova de conceito da edição generativa das fotos (2026-12-27), sem rede e sem chamadas reais: fotos fictícias com EXIF e nomes de pessoa nos arquivos, preparadas como no painel (orientação, 2.000 px, WebP, sem metadados); um servidor falso da OpenAI em 127.0.0.1 confere o pedido (JSON, só as chaves previstas, `store: false`, sem nome de arquivo nem rótulo); o teto (incertas e recusas pelo pior caso, 13 chamadas, US$ 3, a primeira chamada de cada variante sozinha, a parada quando o custo real passa do reservado), as recusas (foto sem autorização, repetição, trava, endereço) e a chave fora da saída e do registro, conferida sem mostrar o valor; o plano da avaliação complementar (só os itens dele, uma vez cada, os presets dos três modos e das quatro paletas, a saída em WebP 90) e a procedência (o manifesto C2PA no resultado e a perda dele no preparo do formulário); a galeria aberta do disco (a conferência antes do envio, o mapa das gerações, as versões em abas e todas juntas, a vitrine com o estilo de cada linha escolhido e os custos), sem pedidos para fora e sem HTML do provedor; o protótipo da edição no painel, de ponta a ponta, sem IA (os estilos e fundos, a tira de versões, descartar e desfazer, adicionar depois de conferir, a confirmação ao fechar, a falha, a cota e a ferramenta desligada) ([`poc-imagens-ia.mjs`](tests/e2e/poc-imagens-ia.mjs); uso em [`poc/imagens-ia/LEIAME.md`](poc/imagens-ia/LEIAME.md)) | Nenhum (Chromium do Playwright) |
| `pnpm test:vitrine` | Busca pelo nome e favoritos, no computador e no celular (HIG-25); `%`, `_` e `*` na busca como texto (COE-40); favoritos com os dados do site bloqueados (HIG-16); início do painel com escolhas guardadas, sem divergência na hidratação ([`loja-vitrine.mjs`](tests/e2e/loja-vitrine.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:produtos` | Vitrine, cartões e página do produto (etapa 5, entrega 2), com produtos de ensaio temporários e fotos sintéticas nas proporções das reais: a grade única com filtros (botões, `?categoria=` e o link antigo `/#slug`); o cartão como link de verdade, sem interativos aninhados, com "Personalizar" no produto e o indicador de fotos; os favoritos; a foto inteira e a ampliação por teclado e toque; os relacionados só da mesma categoria. Nos dois modos ([`loja-produtos.mjs`](tests/e2e/loja-produtos.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:base` | Base de acessibilidade, SEO e identidade da loja (etapa 5, entrega 3): um `h1` por página e títulos sem a marca repetida; `nav` e "Pular para o conteúdo"; o sitemap com os produtos; o banner (pausa, foco, menos movimento, alvos de 24 px, controles fora do texto); as âncoras abaixo do cabeçalho; nenhum texto menor que 12 px nas telas da compra; o botão da senha; o WhatsApp (nenhum acesso na demonstração, com a indicação discreta; os acessos no modo comum); a montagem abrindo sem deslocar o layout (CLS abaixo de 0,1). Nos dois modos ([`loja-base.mjs`](tests/e2e/loja-base.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:painel-base` | Base do painel (etapa 5, entrega 4): o cabeçalho comum (um `h1` por página, igual ao menu) e os títulos de aba num padrão só; nenhum texto menor que 12 px, valor cru, caminho interno nem "Em breve"; o axe nas 14 páginas do menu; o menu fixo no computador e a gaveta do celular como janela; as miniaturas, o "Tornar capa" e o aviso de foto não quadrada; o erro do login anunciado, e o login sem comunicação, que não fica preso em "Entrando..."; o contorno e o foco dos campos de texto. Cria um pedido de apoio e um admin fictícios e apaga os dois ([`painel-base.mjs`](tests/e2e/painel-base.mjs)). Precisa do app local rodando | App e banco locais |
| `pnpm test:backup-registros` | Backup e restauração preservam os registros imutáveis (lançamentos, anulações, aplicações, confirmações com saldo declarado, devolução de materiais) e um pedido no formato anterior ao F4b: conteúdo e guardas ativas iguais à origem. Sobe um 2º Supabase local; demora ([`backup-registros.mjs`](tests/compat/backup-registros.mjs)) | Banco local |
| `pnpm test:devolucao` | Cancelamento com devolução de materiais (item 39c-1) no navegador: em produção, campos vazios e botão travado até decidir (0 é decisão; acima do reservado, não), registro e cartão; antes da produção, devolução integral com os avisos da 39a; pedido antigo, sem materiais, material removido do catálogo e tela desatualizada ([`painel-devolucao.mjs`](tests/e2e/painel-devolucao.mjs)). Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:limites` | Limites contra abuso (item 39b) no navegador: as mensagens ao cliente no limite do telefone e da conexão (nada gravado, a sacola fica), a origem gravada como HMAC, e os estados do aviso no painel (normal, falha na identificação, limpeza). `--sem-configuracao`, com o app sem o segredo (`ORIGEM_HMAC_SEGREDO= pnpm dev:local`): o painel acusa a configuração ausente. Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:revisao` | Pedidos aguardando pagamento (item 39a) no navegador: pedidos de 10 h, 50 h e 80 h e um pago; confere que o painel inicial, a lista "A revisar", a página do pedido (prazo, roteiro, lembrete, avisos do cancelamento), o estoque reservado e o acompanhamento do cliente concordam com o banco. Não envia mensagens. Precisa do `pnpm dev:local` rodando | App e banco locais |
| `pnpm test:demonstracao` | Modo demonstração (portfólio) no navegador: faixa, checkout com dados de exemplo, pagamento simulado sem nenhum PIX, acompanhamento só com pedidos fictícios (RV-41), nenhum link de WhatsApp, cadastro desativado, entrada de conta de cliente recusada (SEC-19), aviso no painel e nada gravado no banco. Precisa do app em modo demonstração (`MODO_DEMONSTRACAO=1 pnpm dev:local`). Com `--trava-banco`, e o app comum, confere a chave do banco: a compra é recusada (EA008) sem gravar nada, e, pela API direta, o cliente não grava cadastro nem endereço (SEC-19) ([`demonstracao.mjs`](tests/e2e/demonstracao.mjs)) | App e banco locais |
| `pnpm test:hidratacao` | HIG-20: o navegador segue o servidor no modo demonstração, mesmo com build e execução configurados de forma diferente (inclusive o incidente da publicação: build sem a variável, servidor com ela). Dois builds de produção e cinco execuções (`next start`, porta 3201): depois da hidratação, faixa, checkout, links de WhatsApp e compra seguem o servidor, sem erro de hidratação. Pare o `pnpm dev:local` antes; demora ([`hidratacao-demonstracao.mjs`](tests/e2e/hidratacao-demonstracao.mjs)) | App (build) e banco locais |
| `pnpm test:checkout` | Checkout no navegador (Playwright): clique duplo, fechar e recarregar, resposta perdida, duas abas, valores alterados, esgotado, status mudado, WhatsApp, PIX no painel ([`tests/e2e/checkout.mjs`](tests/e2e/checkout.mjs)). Precisa do `pnpm dev:local`; com `--pix-invalido`, do app iniciado com `PIX_KEY=19999999999` | App e banco locais |

**Não são testes de aprovação** (rodam à parte, com nomes próprios):

| Comando | O que faz |
|---|---|
| `pnpm bugs:abertos` | Confirma os bugs conhecidos ainda abertos ([`tests/bugs-conhecidos`](tests/bugs-conhecidos)): cada teste, com o ID da pendência, afirma o comportamento errado exato de hoje. "passed" aqui quer dizer "o bug continua presente". Se um falhar, o comportamento mudou: se foi a correção, mova o teste para `tests/unit` com o comportamento certo; se não, investigue. Vazio desde 2026-12-21: o COE-40 virou regressão em `tests/unit/busca.test.ts`. Ao trazer um teste para cá, o falso banco precisa acompanhar a consulta (o do COE-40 parou de exercitar o bug quando a onda 3 acrescentou um filtro). |

**Isolamento:**
- Todo script que escreve no banco ([`scripts/banco-local.mjs`](scripts/banco-local.mjs)) usa uma conexão fixa (`127.0.0.1:54322`, com `hostaddr`, sem URL vinda de fora), roda o `psql` sem nenhuma variável `PG*` herdada e sem `.psqlrc`, e só começa depois de conferir o marcador que o `pnpm db:local` grava no banco local (`essencia.ambiente`); a produção não o tem. Não há modo remoto: testes que escrevem, mesmo com rollback, não rodam em produção.
- `pnpm test:db` falha se um arquivo não devolver o resultado esperado ou não executar nenhuma verificação.
- Os scripts também recusam rodar se as migrations aplicadas no banco local não forem exatamente as do branch atual. **Depois de trocar de branch, rode `pnpm db:reset`**: o volume do Docker guarda o banco do branch anterior. Conferir uma migration contra os dados reais antes de aplicá-la é um procedimento à parte, só com autorização explícita (consultas de leitura bastam na maioria dos casos).
- `pnpm test` apaga as chaves do Supabase do ambiente antes de rodar ([`tests/setup.ts`](tests/setup.ts)): nenhum teste unitário alcança um banco, mesmo com o `.env.local` de produção na pasta.
- `pnpm db:reset` usa sempre `--local`. A pasta do projeto está ligada ao Supabase remoto (`supabase/.temp`): **nunca** rode `supabase db reset --linked` nem `supabase db push`.

**Banco local igual à produção:** o `pnpm db:local` usa a mesma imagem do Postgres de produção (17.12.0.002, desde a atualização de 2026-12-10) e a mesma configuração do `supautils`. Até essa data, a imagem 17.6.1.111 tinha um defeito do supautils ([supabase/supautils#214](https://github.com/supabase/supautils/issues/214)) que obrigava o ambiente local a desligar o `hint_roles`; o `pnpm db:local` desfaz esse contorno em volumes antigos. Gravar a versão não basta: com um contêiner de outra imagem ainda ligado, ou um volume criado por outra imagem, a CLI segue usando o antigo. Por isso o `pnpm db:local` e todos os testes conferem o servidor e o catálogo (extensões na versão da imagem) e recusam o banco misto; `pnpm db:reset` o recria certo. **Depois de trocar de branch, `pnpm db:reset`.**

## Modo demonstração (portfólio)

Desde 2026-12-15, o projeto é usado como portfólio, sem operação comercial ([planejamento](docs/PLANO-PORTFOLIO.md)). Com `MODO_DEMONSTRACAO=1`, a loja continua navegável de ponta a ponta, mas nada sai do site:

- **Compra:** o servidor faz as mesmas validações e calcula os mesmos valores, mas não grava o pedido ([`simularCompra`](src/app/(public)/pedido/confirmacao/actions.ts)). O cliente e o endereço são sempre os de exemplo, e o CEP não é consultado fora do site. `finalizarCompra` recusa mesmo chamada direto.
- **Pagamento:** nenhum PIX é gerado, nem com chave aleatória. O PIX gravado em pedidos antigos não sai do servidor, nem para o painel. A tela de pagamento mostra o QR Code e o copia-e-cola desativados.
- **WhatsApp:** nenhum link abre conversa, nem com a loja nem com clientes. Os links levam a [`/demonstracao`](src/app/(public)/demonstracao/page.tsx).
- **Cadastro:** recusado no servidor.

O ponto central é [`src/lib/demonstracao.ts`](src/lib/demonstracao.ts). **Uma fonte só (HIG-20):** o servidor decide em tempo de execução, e o layout raiz, dinâmico, grava a decisão no `<html>` (`data-modo-demonstracao`). O navegador só lê esse atributo e nunca a variável, então servidor e navegador não divergem. **Seguro por padrão (desde 2026-12-21):** num build de produção (Vercel, prévias, `next start`), só `MODO_DEMONSTRACAO=0`, explícito, habilita a loja; sem a variável, vazia ou com qualquer outro valor, demonstração. Em desenvolvimento (`pnpm dev`, `pnpm dev:local`), vazia ou `0` é a loja comum, e os testes locais continuam exercitando o fluxo comercial completo. Um valor digitado errado nunca reabre as compras. O nome antigo, `NEXT_PUBLIC_MODO_DEMONSTRACAO`, não tem mais efeito.

**Trava no banco:** a migration `20261218000000` cria `public.configuracao_loja.modo_demonstracao`, desligada por padrão. Ligada, ela recusa qualquer pedido novo (EA008), venha de que versão do app vier, inclusive de um deployment antigo restaurado. Na dúvida, recusa: sem a linha de configuração, nada entra, e a linha não pode ser apagada. Publicação e reversão: [procedimento](docs/PROCEDIMENTO-MODO-DEMONSTRACAO.md).

## Plano gratuito da Supabase: ping e cópias

No plano gratuito, a Supabase pausa o projeto depois de 7 dias com pouca atividade no banco (a loja sai do ar até reativar em *Restore*, no painel da Supabase) e não garante restauração de backup pelo painel. Enquanto a loja estiver nesse plano:

- **Ping diário:** a Vercel chama [`/api/keep-alive`](src/app/api/keep-alive/route.ts) uma vez por dia (agendado em [`vercel.json`](vercel.json)), que faz uma consulta mínima ao banco. Os disparos aparecem na Vercel, em *Settings → Cron Jobs*. Opcional: definir `CRON_SECRET` na Vercel para que só a chamada agendada seja aceita.
- **Cópia dos dados:** `pnpm backup:dados` exporta todas as tabelas do schema `public` para um JSON em `../backups` (fora do repositório; o script se recusa a salvar dentro dele). Só leitura; precisa de `SUPABASE_ACCESS_TOKEN` no `.env.local`. O arquivo tem dados pessoais de clientes: não compartilhar nem versionar. Rodar antes de mudanças grandes e periodicamente.

## Backup completo e recuperação

O plano gratuito não tem backup automático; a Supabase recomenda exportar com `db dump` e guardar fora da plataforma. Um único `pg_dump` não basta: o backup completo da loja tem várias partes.

| Parte | Onde está | Como volta |
|---|---|---|
| Esquema de `public` (tabelas, funções, gatilhos, RLS) | No repositório (`supabase/migrations`) e no `schema.sql` do backup | Migrations ou `schema.sql` |
| Permissões exatas dos papéis da API, inclusive por coluna (ex.: o cliente só altera nome e telefone) | `permissoes.sql` do backup | **Obrigatório, por último**: um projeto novo dá `EXECUTE` a `anon`/`authenticated` em toda função de `public`, e sem este arquivo visitantes poderiam criar pedidos direto (conferido no ensaio) |
| O que o projeto criou em esquemas que o dump exclui: o gatilho `on_auth_user_created` (cadastro → `customers`) e as tabelas da publicação do realtime | `gerenciados.sql` | Depois dos dados. O backup **falha** se encontrar outra customização em esquema gerenciado que ele não cubra |
| Dados de todas as tabelas, contas de login (`auth`, com o hash das senhas) e metadados do Storage | `data.sql` | `psql` |
| Histórico de migrations | `historico-*.sql` | `psql` |
| Papéis próprios (sem senhas) | `roles.sql` | `psql`. Ajustes de papéis reservados da plataforma (ex.: `supabase_admin`) saem comentados: um projeto novo já os traz e o papel `postgres` não pode alterá-los |
| Arquivos do Storage (fotos dos produtos) | `storage/` + `storage.json` | Reenvio pela API do Storage |
| Configurações do projeto (Auth, PostgREST, Postgres, rede, SSL) | `config/*.json` | Reaplicar no painel ou pela Management API |
| Variáveis da Vercel (PIX, WhatsApp, chaves) | **Não entram**: anotar na Vercel | Cadastrar de novo |

**Fazer o backup (produção):**

1. Uma vez: guardar a senha do banco no Chaveiro do macOS, **no seu Terminal** (nunca no chat, num arquivo ou no Git). O comando pede a senha duas vezes, sem mostrar e sem gravar no histórico:
   ```bash
   security add-generic-password -s essencia-arte-banco -a postgres -w
   ```
   Se não souber a senha, redefina em Supabase → Project Settings → Database → *Reset database password*. Nada do projeto usa essa senha (o site e os scripts usam as chaves da API), então a troca não quebra nada. Para apagar depois: `security delete-generic-password -s essencia-arte-banco -a postgres`.
2. `pnpm backup:completo`. O macOS pode pedir permissão para o `node` ler o item do Chaveiro: *Permitir*. O script confere que o pooler, a API e o projeto vinculado são o mesmo projeto, conecta pelo Session pooler (IPv4), roda os dumps com os mesmos comandos da CLI da Supabase (a senha só no ambiente do processo; erros passam por um filtro que a remove), baixa os arquivos do Storage (recusando nomes que escapariam da pasta) e as configurações. Valida **integridade** (sha256 de cada arquivo) e **cobertura** (cada tabela, objetos de `public`, Storage, customizações em esquemas gerenciados) e termina com "Integridade e cobertura conferidas" ou com a lista do que não bateu. Cada execução cria uma pasta nova.
3. **Capacidade de recuperação:** `pnpm backup:restaurar-local <pasta> --so-estrutura` restaura num Supabase local novo e vazio, sem dados pessoais, e confere que estrutura e permissões ficaram iguais à origem, que um cadastro novo cria o cliente, que o cliente altera só nome e telefone e que o visitante não cria pedido. Sem `--so-estrutura` (só para backups de ensaio, `--local`), restaura também os dados e o Storage.
4. A pasta `../backups/completo-producao-<data>` (fora do repositório) é criada só para o seu usuário (700, arquivos 600) e tem dados pessoais e o hash das senhas: manter no disco criptografado (FileVault), não compartilhar, não versionar.

`pnpm backup:completo --local` faz o mesmo no Supabase local de testes (dados fictícios), para ensaiar.

**Item 39b:** os dados de origem das compras e o contador de recusas (`compras_por_origem`, `recusas_por_limite`) ficam **fora** do backup de propósito, porque são efêmeros (72 h e 7 dias); restaurados, os limites recomeçam do zero. A rotina agendada de limpeza (pg_cron) não vem no dump: o `gerenciados.sql` a recria com `cron.schedule`, e a restauração confere que ela voltou.

**Restaurar** (num projeto novo, ou num Supabase local novo para conferir):

```bash
cd ../backups/completo-producao-<data>
psql "<conexão do banco de destino>" -X --single-transaction -v ON_ERROR_STOP=1 \
  -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql \
  -f historico-schema.sql -f historico-dados.sql -f gerenciados.sql -f permissoes.sql
```

Depois: reenviar os arquivos de `storage/` para os mesmos caminhos (API do Storage, com a chave de serviço do destino), reaplicar as configurações de `config/` e as variáveis da Vercel. **Ensaio de 2026-12-10** (dados fictícios, `pnpm backup:restaurar-local`): 15/15. Estrutura (funções, quem as executa, tabelas e RLS, permissões por tabela e por coluna, policies, gatilhos inclusive em `auth.users`, realtime, migrations) idêntica à origem; contagens das 43 tabelas, inclusive `auth` e `storage`; Storage com o mesmo sha256; cadastro novo cria o cliente; o cliente altera só nome e telefone; o visitante não cria pedido.

**Imagens sem uso no Storage (onda 3):** `pnpm imagens:orfas` lista, só com leituras, os arquivos que nenhum produto usa (por pasta e idade), a fila das imagens descartadas ainda pendentes (possíveis órfãs, com o motivo, a reserva e o erro), quantas lápides (arquivos já removidos) e as referências a arquivos ausentes; `--producao` faz a mesma leitura na produção pela Management API. Não remove nada: a remoção automática é só a do painel, na pasta `products/`, do que o banco reservou por nenhum produto usar (uma referência a um caminho reservado ou removido é recusada).

**Antes e depois de operações no banco:** `pnpm linha-de-base` grava, só com leituras (sem senha), versão, extensões, impressão digital do esquema e das permissões, migrations, contagem e checksum de cada tabela, Auth, Storage e as páginas públicas; `pnpm linha-de-base --comparar <arquivo>` mostra o que mudou. O arquivo novo tem a data até os segundos e nunca grava por cima de outro nem da referência (HIG-17).

## Integração contínua

Dois workflows no GitHub, os dois sem custo em repositório público:
- [`qualidade`](.github/workflows/qualidade.yml), em todo PR e em todo push na `main`: `pnpm lint`, `pnpm typecheck` e `pnpm test`. Não usa credenciais nem banco: o job não lê nenhum segredo, e os testes de unidade usam o banco simulado. O fuso do runner é UTC, de propósito. As suítes de banco, corridas, compatibilidade e navegador continuam locais (precisam do Supabase em Docker), e o build é conferido pela prévia da Vercel em cada PR.
- [`segredos`](.github/workflows/segredos.yml), em todo push (abaixo).

## Varredura de segredos

O repositório não pode conter segredos: chaves, tokens, senhas e URLs de banco com senha. Dois controles com o [Gitleaks](https://github.com/gitleaks/gitleaks) (MIT) cobrem isso ([proposta](docs/PROPOSTA-VARREDURA-SEGREDOS.md); SEC-16). Os valores nunca aparecem na saída (`--redact`).

**1. Antes do commit, em cada clone.** O hook [`.githooks/pre-commit`](.githooks/pre-commit) recusa o commit se o que está preparado tiver um segredo. Ele também recusa o commit quando o Gitleaks não está instalado. O Git não ativa hooks sozinho, então, em cada clone novo:

```bash
brew install gitleaks
git config core.hooksPath .githooks
pnpm segredos:verificar
```

O `pnpm segredos:verificar` confere quatro coisas: se o Gitleaks está instalado (e na mesma versão do GitHub), se o hook está ativo e se ele aceita um commit limpo e recusa um segredo sintético. O teste usa um índice e objetos temporários e não mexe no repositório.

**2. No GitHub, a cada push.** O workflow [`segredos`](.github/workflows/segredos.yml) roda em todo push, de qualquer branch ou tag, e também sob demanda. Ele:
- faz um autoteste com um segredo sintético gerado fora do repositório;
- varre o histórico inteiro de todas as branches, tags e refs de PR. As refs de PR guardam commits de branches já apagadas, que o GitHub continua servindo.

As dependências são fixadas: runner `ubuntu-24.04`, `actions/checkout` por hash de commit e Gitleaks por versão e SHA-256. A permissão é só de leitura. A credencial não fica gravada: o token só é usado para baixar as refs de PR. O limite é de 5 minutos.

**Regras (também no `AGENTS.md`):**
- **Antes de qualquer merge:** a verificação `segredos` do último commit do PR deve estar concluída com sucesso (`gh pr checks <n>`). Se estiver pendente ou falhando, não mescle. Num repositório privado do plano gratuito, o GitHub não deixa tornar a verificação obrigatória; a regra é de processo.
- **Não pular o hook** (`git commit --no-verify`) nem desligar o `core.hooksPath` sem justificativa registrada no PR e autorização da Ana.
- **Segredo real:** troque o segredo no serviço de origem (rotação) antes de qualquer outra coisa. Apagar o commit não basta: o histórico pode ter sido copiado.
- **Falso positivo:** registre a impressão digital (`Fingerprint`) do achado no `.gitleaksignore`, nunca o valor. Justifique no PR e só mescle com a aprovação da Ana.

**Atualizar o Gitleaks:** troque `GITLEAKS_VERSION` e `GITLEAKS_SHA256` no workflow, com o hash do arquivo de checksums da release. Depois, rode `brew upgrade gitleaks` e `pnpm segredos:verificar`.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `src/app/(public)/` | Loja: home, produto, wizard (`/pedido/novo`), busca, acompanhar pedido, minha conta, favoritos |
| `src/app/(admin)/admin/` | Painel: pedidos, produtos, categorias, opções, estoque, clientes (+ telas ainda não funcionais: relatórios, financeiro, configurações, integrações) |
| `src/app/(auth)/login/` | Login |
| `src/proxy.ts` | Proteção das rotas `/admin` (equivalente ao antigo `middleware.ts` no Next 16) |
| `src/lib/auth/`, `src/server/auth.ts` | Quem é admin e a checagem `requireAdmin()` usada pelas server actions do painel |
| `src/lib/pricing/` | Cálculo de preço (`calculatePrice`), fonte única de verdade |
| `src/lib/pix.ts` | Gerador do payload PIX (padrão EMV-BR do BACEN) |
| `src/server/queries/` | Consultas ao banco usadas pelas páginas |
| `src/stores/` | Estado do cliente (sacola, wizard) |
| `src/types/database.ts` | Tipos gerados do schema do Supabase |

## Planejamento

O diagnóstico do sistema, as decisões tomadas e o plano por fases (com o status de cada item) ficam em [DIAGNOSTICO-E-PLANO.md](DIAGNOSTICO-E-PLANO.md). Consulte-o antes de começar uma nova frente.
