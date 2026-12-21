# Planejamento para portfólio

**Status:** 2026-12-15. Direcionamento aprovado pelos revisores e pela Ana (§10). **Atualização de 2026-12-21:** as pendências vigentes e a sequência das próximas etapas estão no [diagnóstico](../DIAGNOSTICO-E-PLANO.md) §0, que substitui a §6 e a §9 daqui. **Modo demonstração publicado** em 2026-12-15 (§12 e [procedimento](PROCEDIMENTO-MODO-DEMONSTRACAO.md) §5). A loja não aceita pedidos reais: a trava do banco está ligada e o cadastro, desligado.
- O modo demonstrativo, a exclusão de arquivos, a mudança de permissões, a mudança de visibilidade do repositório e qualquer custo precisam de alinhamento.
- Cada escrita em produção precisa de autorização própria.

**Decisão da Ana (2026-12-15):** por enquanto, o Essência & Arte será usado só como portfólio, sem operação comercial real. As funcionalidades comerciais já implementadas ficam preservadas.

**Substitui:**
- a sequência de fases da [validação funcional](PLANO-VALIDACAO-FUNCIONAL.md) (§6 e §9.5 de lá);
- a ordem recomendada do [diagnóstico](../DIAGNOSTICO-E-PLANO.md) no que se refere ao lançamento.

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação, **[L]** questão jurídica.

---

## 1. O que muda

| Tema | Antes (lançamento comercial) | Agora (portfólio) |
|---|---|---|
| Objetivo | Vender | Demonstração pública e evidência técnica para recrutadores |
| Hospedagem (OPS-11) | Plano comercial antes dos pagamentos reais | **Adiada.** [F] Os termos da Vercel limitam o Hobby a "personal or non-commercial use": a demonstração cabe nisso **desde que não aceite pedidos nem pagamentos reais** (§2 e §3) |
| Supabase (OPS-0) | Pro antes de vender | **Gratuito.** O ping diário (OPS-7) passa a ser essencial: projeto pausado é demonstração fora do ar |
| Jurídico (OPS-13) | Orientação antes de regras de reembolso | **Adiado** |
| Privacidade (OPS-12) | Política completa antes do lançamento | **Reavaliada:** basta um aviso curto da demonstração, se o site não coletar dados pessoais (§3) |
| Validação | Fase 1 com pagamentos reais | **Validações controladas com dados fictícios** (§7) |
| Repositório (SEC-16) | Tornar privado junto com o OPS-11 | [R] **Manter público** (§5) |
| COE-31 | Correção antes do lançamento | Continua prioritária, como integridade do catálogo (§6) |

## 2. Risco atual: a produção ainda é uma loja de verdade [F]

> **Resolvido em 2026-12-15:** o modo demonstração foi publicado, e a trava do banco recusa qualquer pedido novo ([procedimento](PROCEDIMENTO-MODO-DEMONSTRACAO.md) §5). O texto abaixo fica como registro.

- **O que um visitante consegue fazer hoje:**
  - criar um pedido real;
  - receber o PIX gerado com a chave real;
  - ver o WhatsApp real.
- **O que fica gravado:** nome e telefone vão para o banco.
- **Por que isso importa agora:** um pagamento feito por um visitante seria uma venda, o que contraria o uso não comercial e traz obrigações de consumo.
- **Situação até aqui:** desde 2026-12-13 não houve pedido novo. Os 14 pedidos existentes são de teste, e todos estão cancelados.

**[R] Medida provisória, sem código, até existir o modo demonstrativo:**
- **Quem faz e como:** a Ana remove `PIX_KEY` nas variáveis da Vercel e publica de novo.
- **Efeito [F] (item 38):** o servidor recusa todo pedido antes de gravar, com a mensagem "O pagamento pelo site está indisponível no momento. Nada foi gravado: fale com a gente no WhatsApp para fazer o pedido". O painel avisa "PIX com problema".
- **Opcional:** remover também `NEXT_PUBLIC_WHATSAPP_NUMBER`. Os botões continuam funcionando, só que sem um número de destino.
- **Reversão:** basta recolocar as variáveis.
- **Limite:** a mensagem ainda fala em WhatsApp, e a montagem e a sacola continuam funcionando normalmente.

## 3. Modo demonstrativo (proposta)

**Objetivo:** a loja continua navegável de ponta a ponta e mostra o que o sistema faz, mas nada sai do site: nenhum pedido gravado, nenhum pagamento possível e nenhum dado pessoal real coletado.

**[R] Uma variável de servidor (`MODO_DEMONSTRACAO`), lida num único módulo, com estes efeitos:**

| Parte | No modo demonstrativo |
|---|---|
| Todas as páginas | Faixa fixa: "Loja de demonstração (portfólio). Nenhum pedido é processado" |
| Checkout | Formulário pré-preenchido com dados fictícios e o aviso "não use dados reais". "Finalizar" passa pelas mesmas validações do servidor (preços, estoque e limites) e **para antes de gravar**. O servidor recusa a gravação: a proteção não fica só na tela |
| Tela de pagamento | O layout real, **sem nenhum PIX** (decisão dos revisores: nem com chave aleatória). O QR Code e o copia-e-cola aparecem desativados |
| WhatsApp | Sem número real. O botão explica que esta é uma demonstração |
| Cadastro de clientes | Recusado no servidor do app e, na publicação, desligado no Auth (`disable_signup`). **Sem credenciais de demonstração nesta etapa** (decisão dos revisores) |
| Acompanhar pedido | A página lista códigos de pedidos fictícios para testar |
| Dados | O catálogo atual é mantido. [R] Nenhum dado fictício é gravado em produção nesta etapa: as capturas do painel saem do ambiente local, com dados fictícios. Assim, nenhum lançamento permanente vai para o livro |

**Pontos de atenção:**
- **[F] O livro financeiro e as confirmações só aceitam acréscimos.** Dados de demonstração gravados na produção ficam lá para sempre. ~~[R] Tratar o banco atual como o banco da demonstração; uma operação comercial futura começaria num projeto novo.~~ **Revisto em 2026-12-15 (§10):** nada de demonstração é gravado em produção nesta etapa, para não presumir outro banco numa operação futura.
- **Dados pessoais atuais [F]:** 3 contas no Auth (2 admins), 3 clientes e 14 pedidos de teste cancelados, nenhum endereço. [R] Substituí-los por dados fictícios, com autorização e respeitando as travas do banco.
- **Privacidade:** com o checkout sem gravação, o cadastro desligado e sem analytics (não há biblioteca de analytics no projeto [F]), resta só o registro técnico de acesso da hospedagem. [R] Basta uma página curta, "Sobre esta demonstração", com essa informação. [L] Se algum dia houver coleta real, a política completa (OPS-12) volta a ser necessária.
- **Esforço [I]:** pequeno a médio. São uma variável, uma faixa, um desvio na ação de compra, a tela simulada, um script de dados fictícios e um ajuste no Auth, com testes locais do modo e uma verificação em produção de que nada é gravado (linha de base igual antes e depois).

**Alternativas descartadas:**
- **Tirar a loja do ar e mostrar só capturas:** perde a demonstração ao vivo, que é o principal atrativo.
- **Ambiente de demonstração separado:** [F] a organização do Supabase já usa os 2 projetos gratuitos, então um terceiro exigiria pagar ou pausar o outro. Além disso, dobra a manutenção.

## 4. Painel administrativo com segurança

| Opção | Segurança | Esforço | Custo |
|---|---|---|---|
| **A. Capturas e um vídeo curto (GIF) no README** | Total: nada fica exposto | Baixo | Zero |
| **B. Conta de demonstração só de leitura, no ar** | O banco recusa escritas: o papel de demonstração não tem políticas de escrita, e as funções do painel exigem `is_admin()`. O app também bloqueia. Só ficam expostos dados fictícios | Médio. Mexe em RLS e em autenticação, por isso exige revisão de segurança própria | Zero |
| C. Conta de demonstração com escrita e restauração periódica | Ruim: um visitante alteraria a vitrine pública e enviaria imagens, e o livro não se apaga | Alto | Zero |
| **D. Rodar localmente** (`pnpm db:local` com dados fictícios) | Total | Baixo, porque já existe | Zero |

- **[R] A e D agora.**
- **B** só se a Ana quiser o painel ao vivo, como etapa própria e depois do modo demonstrativo.
- **SEC-18 (sessões de admin) continua relevante:** quem entra no painel real altera a vitrine pública. As contas já estão decididas: a Ana confirmou a manutenção das duas contas de administração (2026-12-16).

## 5. Repositório público

**[R] Manter público:**
- Num portfólio, o código é a principal evidência.
- O motivo para torná-lo privado era não expor a arquitetura e as análises de uma loja com dados reais e dinheiro. Com uma demonstração sem coleta nem pagamentos, esse motivo perde força.
- **O que continua gratuito [F]:**
  - a varredura de segredos e o bloqueio de push do GitHub;
  - o Gitleaks, no hook e no workflow;
  - o Actions, sem custo em repositório público.

  A pré-condição de cobrança da [proposta de varredura](PROPOSTA-VARREDURA-SEGREDOS.md) §7.5 deixa de valer.

**Cuidados:**
- "Nada sensível no Git" continua valendo.
- **E-mail de autor [F]:** 101 commits trazem o e-mail pessoal da Ana como autor, o que já é público desde abril.
  - [R] Opcional: usar o e-mail "noreply" do GitHub nos próximos commits.
  - Reescrever o histórico não é recomendado.
- **Documentos de processo ficam visíveis:** o diagnóstico, as propostas e o `AGENTS.md`, com o protocolo de colaboração com IA. [R] Apresentar isso de propósito, numa seção "Como o projeto foi desenvolvido". **A Ana decide o enquadramento.**
- **Licença [F]:** não há arquivo de licença, então valem todos os direitos reservados, o que é adequado para portfólio. [L] Uma licença aberta só se a Ana quiser permitir reúso.

## 6. Pendências que continuam relevantes

**P0: antes de divulgar a demonstração**
- Modo demonstrativo (§3) ou, até ele existir, a medida provisória (§2).
- **OPS-7:** confirmar na Vercel que o ping diário roda. Sem ele, a demonstração pausa em 7 dias e mostra erro. **Conferido em 2026-12-21** pelos registros da API do Supabase (diagnóstico, OPS-7).
- **SEC-18:** gerenciamento das sessões administrativas. As contas já estão decididas: a Ana confirmou a manutenção das duas contas de administração (2026-12-16).
- **SEC-5:** cadastro aberto com autoconfirmação. Fica resolvido com o cadastro desligado (§3). **Resolvido em 2026-12-15.**
- **COE-30:** a vitrine promete o que não existe ("Dia das Mães" em dezembro, "Promoção", "Mais vendido", kits e porta-alianças). Afeta a credibilidade da peça de portfólio. **Desde 2026-12-21:** fica para a etapa do conteúdo do catálogo (diagnóstico §0).
- **Dados pessoais atuais:** substituir por dados fictícios (§3). **Feito e concluído em 2026-12-16** (`PROCEDIMENTO-ANONIMIZACAO.md`, decisões da Ana de 2026-12-15): pedidos de teste anonimizados, conta de cliente neutralizada e bloqueada (sem exclusão), administração, PIX, hashes e backups preservados. Os limites estão na §6 do procedimento, e o prazo de guarda dos backups anteriores continua com a Ana.

**P1: qualidade visível**
- **COE-31:** a exclusão de uma categoria apaga os produtos dela. Tratar junto com o VF-07. **Em produção desde 2026-12-15 (#61, migration às 22:55:45 UTC).**
- **HIG-20:** a flag do navegador depende do build (incidente da publicação). Passar a flag do servidor aos componentes. **Em produção desde 2026-12-15 (#59).**
- **UI-13:** a tela de pagamento abre rolada para o meio. **Desde 2026-12-21:** na etapa de acabamento.
- **HIG-8:** `pnpm lint` com 7 erros (conferido em 2026-12-15). Um avaliador que rode o lint vê isso. **Corrigido no PR do item 1 (2026-12-21)**, com a CI de qualidade.
- **LAY-7, LAY-4 e LAY-5:** acessibilidade, SEO, legibilidade e consistência.
- **UI-11:** as mensagens de "Minha conta". **Em produção desde 2026-12-15 (#62).**
- **COE-36 e COE-37 (integridade, revisão de requisitos):** preço base sem validação e ajuste de estoque que sobrescreve reservas. Antes da conclusão do portfólio. **Em produção desde 2026-12-16 (#65).**
- **SEC-19:** contas existentes gravam perfil, senha e endereços na demonstração. **Em produção desde 2026-12-16 (#66)**; o acesso direto ao Auth foi fechado com a neutralização da conta de cliente na anonimização (2026-12-16).
- **HIG-25:** testes da montagem e dos endereços. **Na `main` desde 2026-12-16 (#66).**
- **Documentação para recrutadores** (§8).

**P2: depois**
- EF-6 (paginação);
- SEC-12, SEC-17 e EF-7 (advisors e higiene);
- HIG-9, HIG-10, HIG-15, HIG-16 e HIG-18;
- COE-27 e COE-28;
- UI-12: sem recuperação de senha, o que perde peso com o cadastro desligado.

**Adiadas, por serem comerciais:**
- OPS-11, OPS-13 e a política completa do OPS-12;
- OPS-8 (rastreio) e OPS-9 (embalagem);
- o Pro do OPS-0;
- EF-5 (estoque preso por PIX abandonado), irrelevante sem pedidos reais;
- a parte pendente do OPS-10;
- HIG-24 (versão do livro conferida de forma atômica): avaliar a solução definitiva **antes** de uma eventual reativação comercial.
- a mensagem do COE-38 (prazo): também antes de reativar (`REVISAO-REQUISITOS.md` §6, D9).

## 7. Validação revisada

| Antes | Agora |
|---|---|
| Fase 1: VF-01 e VF-02 em produção, com pagamentos reais | **No local, com dados fictícios.** Usar os roteiros automatizados que já existem (checkout, pagamentos, fluxos, devolução e limites, em `tests/e2e`) mais uma passada manual guiada, com capturas |
| Fase 2: VF-05, VF-06 e VF-09 em produção | **No local.** O VF-09 também com a conta de demonstração, depois do §3 |
| VF-07 no local | Mantido; **inclui o COE-31** (§13) |
| VF-04 (requisitos de lançamento) | **Suspenso** |
| HIG-19 | **Incluído na validação financeira (§13). Investigar:** o teste `test:fluxos` é intermitente desde antes do modo demonstração, e o diálogo de pagamento do painel pode mostrar um valor desatualizado logo depois de um registro [I] |
| Em produção | **VF-03** (configuração), **VF-08** (aparelhos reais), **VF-11** (números do painel) e, depois do §3, a **prova de que a demonstração não grava nada:** uma compra de demonstração com a linha de base igual antes e depois |

## 8. Documentação para recrutadores

1. **README reescrito**, que é o documento principal. Conteúdo:
   - o que é e o link da demonstração;
   - de 3 a 5 capturas ou um GIF;
   - as funcionalidades;
   - um diagrama simples da arquitetura;
   - as decisões técnicas com links: RLS, pedido criado só pelo servidor, limites contra abuso, livro imutável, checkout idempotente e PIX estático com CRC;
   - os testes: unidade, banco, concorrência e ponta a ponta;
   - como rodar localmente;
   - o status: "demonstração, sem operação comercial".

   ~~[F] O README atual está desatualizado num ponto: diz que, sem `PIX_KEY`, o checkout orienta pelo WhatsApp.~~ Já corrigido (conferido em 2026-12-21): o README diz que o servidor recusa a compra.
2. **Uma página de arquitetura**, ou uma seção do README.
3. **Organizar a pasta `docs/`** com um índice. Levar o `DIAGNOSTICO-E-PLANO.md` (cerca de 500 linhas de registro de processo) da raiz para `docs/`. Mover não apaga nada, mas mexe em links, por isso precisa de alinhamento.
4. **Idioma:** [R] português, com um resumo em inglês no topo. **A Ana decide** conforme o público.
5. **Selo de CI:** um workflow de lint e testes de unidade, gratuito em repositório público. Pressupõe zerar o HIG-8. **O workflow `qualidade` (lint, tipos e unidade) entra no PR do item 1 (2026-12-21);** o selo fica para o README.

## 9. Sequência proposta

1. **Agora, sem código:**
   - a Ana decide a medida provisória (§2);
   - confirma o OPS-7;
   - confirma as contas de admin (SEC-18). ✅ Feito: a Ana confirmou a manutenção das duas contas de administração (2026-12-16); as sessões continuam pendentes.
2. **Etapa A: modo demonstrativo**, com dados fictícios e a página "Sobre esta demonstração". Implementação com alinhamento; a escrita em produção tem autorização própria.
3. **Etapa B: acabamento.** COE-30, COE-31 (com o VF-07), HIG-8 e LAY-7.
4. **Etapa C: documentação para recrutadores**, com as capturas e o workflow de CI.
5. **Opcional:** painel ao vivo só de leitura (§4, B).

## 10. Decisões da Ana

**Decididas em 2026-12-15:**
- repositório público;
- Vercel e Supabase gratuitos;
- modo demonstração com a experiência completa e pagamento simulado;
- painel mostrado por capturas e vídeo, sem acesso público;
- README em português, com resumo em inglês;
- autoria, participação da Ana e desenvolvimento assistido por IA apresentados com transparência;
- dados fictícios.

**Complementos dos revisores:**
- nenhum PIX pagável;
- nenhuma credencial de demonstração;
- trava no servidor;
- atenção aos deployments antigos;
- nenhuma mensagem a contatos reais;
- coleta mínima de dados;
- fluxos comerciais preservados e reativáveis;
- sem presumir outro banco para uma futura operação comercial;
- testes locais exercitando o fluxo comercial completo.

**Revisão de uma recomendação minha:** eu tinha escrito, na §3, que uma operação comercial futura "começaria num projeto novo". Os revisores pediram que isso não seja presumido. Correção: os dados de demonstração não vão para a produção nesta etapa, e a trava do banco é reversível, então o banco atual continua apto para uma operação futura.

Lista original das perguntas:

1. Aplicar agora a medida provisória (§2)?
2. Aprovar o modo demonstrativo como descrito, inclusive o PIX de demonstração e o cadastro desligado?
3. Manter o repositório público?
4. Para o painel: capturas e vídeo (A e D) ou conta de demonstração só de leitura (B)?
5. Em que idioma fica o README?
6. Como apresentar a autoria e o uso de IA?
7. Substituir os dados atuais por dados fictícios?
8. O que fazer com o clone antigo (§11)?

## 11. Clone antigo: investigação e proposta de arquivamento

**Pasta:** `~/Documents/EssenciaArte/essencia-arte`. Leitura feita sem alterar nada.

**[F] O que há nele:**
- **6 arquivos versionados com alterações sem commit, de 2026-05-09:** uma tentativa de integração com o Asaas (cobrança por PIX, boleto e cartão, CPF e tipos de "payments").
  - Essa abordagem foi descartada depois, em favor do PIX estático com confirmação manual.
  - Ela nunca chegou à produção: não existe a migration `20260509000000`, a tabela `payments` nem colunas do Asaas.
  - [I] Não tem valor para o código atual; interessa só como histórico.
- **40 arquivos não versionados:**
  - os arquivos novos da mesma tentativa: biblioteca, webhook, migration e um `middleware.ts`;
  - 22 cópias com sufixo " 2" ou " 3", típicas de sincronização na nuvem (hoje não há cópia do projeto no iCloud Drive);
  - os backups de componentes de 29/04 (HIG-9), logs de desenvolvimento e 3 imagens de logo.
- **`.env.local`:** fora do Git e com permissão 600.
  - Tem **as mesmas credenciais do Supabase do clone em uso**, inclusive a chave de serviço e o token da Management API. Comparei só resumos criptográficos (hashes) dos valores, sem lê-los.
  - Tem também variáveis do Asaas: chave de API e token de webhook.
  - Nunca entrou num commit.
- **Gitleaks:** nada nas alterações nem nos 40 arquivos não versionados. Os únicos achados estão no `.env.local` e na pasta `.next`, ambos ignorados pelo Git e esperados.
- **Ref "main 2":** aponta para um commit de abril que já está no histórico. É inofensiva.

**[R] Proposta de arquivamento, que só será executada com autorização:**
1. **Guardar o que tem valor histórico** em `../backups/arquivo-clone-antigo-<data>/` (pasta 700, arquivos 600): o diff dos 6 arquivos e os arquivos não versionados da tentativa do Asaas. **Sem** o `.env.local`.
2. **A Ana revoga a chave de API do Asaas** no painel do Asaas, se a conta ainda existir, já que a integração foi descartada. Revogar não tem custo.
3. **Sair de uso:**
   - (a) **recomendado:** renomear a pasta para `essencia-arte-arquivado-2026-05` e apagar só o `.env.local` e a `.next`, para não manter uma segunda cópia de credenciais vivas;
   - (b) remover o clone inteiro depois do passo 1, já que todo o resto está no histórico do Git.

   As duas opções apagam arquivos e precisam da sua autorização.
4. **Atalhos antigos:** os editores e agentes que apontam para essa pasta deixam de abri-la. Nenhuma outra mudança é necessária.

## 12. Implementação do modo demonstração (2026-12-15, só no local)

**Onde está [F]:** o ponto central é `src/lib/demonstracao.ts`, ativado por `MODO_DEMONSTRACAO=1`, lida no servidor em tempo de execução (HIG-20; na transição, a antiga `NEXT_PUBLIC_MODO_DEMONSTRACAO`). A publicação segue o [procedimento](PROCEDIMENTO-MODO-DEMONSTRACAO.md).

| Exigência | Como ficou | Teste |
|---|---|---|
| Experiência completa | Vitrine, montagem, sacola e checkout iguais. `simularCompra` faz as mesmas validações e valores do servidor e devolve um pedido `DEMO-` só para a tela. As peças saem da sacola, como na compra real | Unidade e navegador |
| Nenhum PIX pagável | `conferirConfiguracaoPix` falha de propósito: nenhum caminho (checkout, painel ou lembretes) monta BR Code. O PIX já gravado num pedido antigo não aparece **nem no painel**: `getOrderById` o descarta antes de enviar ao navegador. A tela mostra QR e copia-e-cola desativados | Unidade; navegador, inclusive na página do pedido no painel (com controle negativo: sem a correção, o teste falha) |
| Trava no servidor | `finalizarCompra` recusa antes de qualquer acesso ao banco, mesmo chamada direto | Unidade |
| Deployments antigos e configuração | Os endereços antigos estão protegidos pela Vercel [F]. A trava do banco (`configuracao_loja`, EA008) cobre uma restauração ou a proteção desligada. **Na dúvida, recusa:** sem a linha de configuração, a compra é recusada; a linha não pode ser apagada nem esvaziada. A variável do app também: um valor inesperado liga a demonstração | 21 verificações de banco; navegador com o app comum (`--trava-banco`); unidade |
| Nenhuma mensagem a contatos reais | `whatsappUrl` leva a `/demonstracao#whatsapp`: loja, clientes e mensagens prontas do painel | Unidade; navegador (nenhum link nem chamada ao WhatsApp) |
| Coleta mínima | O checkout vem com os dados de exemplo **travados** (example.com), e o servidor da simulação **descarta** o cliente e o endereço recebidos e usa os de exemplo. Pelos Correios, CEP e endereço de exemplo, **sem consulta ao ViaCEP**. Nada é gravado nem registrado em log, e o cadastro é recusado no servidor | Unidade e navegador (nenhuma consulta de CEP) |
| Fluxos comerciais preservados | Sem a variável, nada muda. A trava do banco nasce desligada | As suítes completas, abaixo |
| Sem credenciais de demonstração | Nenhuma conta criada | — |

**Resultados dos testes [F] (2026-12-15, tudo local, depois dos ajustes finais):**
- **Unidade:** 273 de 273.
- **Banco:** 316 de 316, sendo 21 da trava.
- **Navegador:**
  - modo demonstração: 14 de 14;
  - trava do banco com o app comum: 3 de 3.
- **Suítes comerciais:**
  - checkout: 20 de 20;
  - painel: 7 de 7;
  - revisão: 11 de 11;
  - limites: 11 de 11;
  - devolução: 8 de 8;
  - pagamentos: 8 de 8;
  - fluxos: 9 de 9, mas intermitente, **anterior** a este trabalho (HIG-19; com o código da `main`, falhou em 3 de 4 rodadas);
  - compatibilidade: 51 de 51;
  - concorrência: todas as corridas certas.
- **Tipos:** sem erros.
- **Lint:** os mesmos 7 erros anteriores (HIG-8), nenhum novo.

**Arquivamento do clone antigo (preparado):**
- **Cópia feita:** em `../backups/arquivo-clone-antigo-<data>/` (700/600), com o diff dos 6 arquivos, os 40 não versionados e um manifesto com sha256.
- **Excluído de propósito:** o `.env.local` e a `.next`.
- **Gitleaks:** nenhum achado.
- **Origem:** intacta.
- **Falta, com autorização:** renomear a pasta e apagar só o `.env.local` e a `.next` (§11, passo 3a). A revogação da chave do Asaas é com a Ana.

## 13. Validação funcional com dados fictícios

> **Blocos 0 a 4 executados em 2026-12-15.** Os resultados estão em [`PLANO-VALIDACAO-FUNCIONAL.md`](PLANO-VALIDACAO-FUNCIONAL.md) §11. O bloco 5 depende da Ana.

**Escopo:** os cenários do [plano de validação](PLANO-VALIDACAO-FUNCIONAL.md) §4, com os passos e critérios de lá, adaptados à §7 deste plano: sem pagamento real e sem dado pessoal real.
- **Local:** tudo o que escreve. Banco local, com o app nos dois modos.
- **Produção:** só leitura.
- **Capturas:** saem do local, com dados fictícios. Servem também à documentação para recrutadores (§8).

| Ordem | Bloco | Onde | Conteúdo | Critério de saída |
|---|---|---|---|---|
| 0 | Pré-condição | Produção | HIG-20 publicado (`PROCEDIMENTO-MODO-DEMONSTRACAO.md` §6), com as conferências feitas | `<html>` com "1", sem erro #418 e linha de base igual |
| 1 | **Validação financeira** | Local, modo comum | VF-01 (compra com entrada parcial, registro, confirmação, entrega e quitação), VF-02 (cancelamento com reembolso pelo PIX original), VF-10 (duas abas e conexão ruim), VF-13 e VF-14. Suítes `test:checkout`, `test:pagamentos`, `test:fluxos`, `test:devolucao` e `test:concorrencia`, mais uma passada manual guiada no painel. **HIG-19:** rodar `test:fluxos` repetidas vezes, registrando qual verificação falha; reproduzir à mão (registrar um recebimento parcial e reabrir o diálogo na hora); classificar como tempo do teste ou dado desatualizado na tela | Critérios do VF-01 e do VF-02 (§4.1 do plano de validação), com o livro batendo centavo por centavo. HIG-19 classificado, com evidência e proposta de correção (implementar exige alinhamento) |
| 2 | **Validação do catálogo** | Local, modo comum | VF-07 (§4.2 do plano de validação). **COE-31:** reproduzir a exclusão de categoria por uma aba desatualizada (o produto some sem aviso) e confirmar a correção proposta: `RESTRICT` no banco e conferência no servidor | Critérios do VF-07. O COE-31 reproduzido e a correção decidida; o critério "o banco recusa a exclusão" só fecha depois dela (implementar e aplicar em produção exigem autorização) |
| 3 | Demais fluxos | Local, modo comum | VF-05 (pedido vencido), VF-06 (Correios) e VF-09 (conta do cliente; na demonstração o cadastro fica desligado) | Critérios do §4.2 |
| 4 | **Demonstração** | Local e produção (só leitura) | `test:demonstracao` e `test:hidratacao` no local. Na produção: a compra simulada com a guarda de rede e a linha de base antes e depois; VF-03 (configuração, advisors, rotinas e Auth) | Nada gravado em produção. Nenhum PIX, WhatsApp ou consulta de CEP |
| 5 | Com a Ana | Produção | VF-08 em aparelhos reais; VF-11 (números do painel); o painel em modo demonstração (aviso e PIX oculto) | Registro da Ana |

**Fora deste escopo:**
- corrigir o HIG-19, o COE-31, o UI-13 ou o COE-30 (cada um precisa de alinhamento);
- trocar os dados atuais da produção;
- qualquer escrita em produção.

**Evidência:** como na §5 do plano de validação, com os identificadores mascarados. O resultado entra numa seção nova do plano de validação.
