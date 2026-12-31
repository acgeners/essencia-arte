# Ferramentas de IA da administração: MVP

> Proposta aprovada pela Ana em 2026-12-22, com os ajustes da seção 2. **Revista em 2026-12-27:** depois da avaliação da Ana, as imagens passam do tratamento local (A e B) para a **edição generativa**, com um só estilo e aprovação humana de cada resultado (seções 2 e 5). **Revista em 2026-12-28:** depois da rodada inicial, aprovada pela Ana, a ferramenta passa a ter três modos de edição e quatro paletas, numa só integração (seções 2 e 5). No mesmo dia, a avaliação complementar dos modos e das paletas foi executada, e o editor foi redesenhado (seções 5.5 e 5.6). Depois, a Ana encerrou as gerações com 11 chamadas e passou a validação para uma avaliação representativa; os pontos técnicos da implementação ficaram registrados (seção 5.7). **Revista em 2026-12-29:** a Ana incluiu no MVP as instruções adicionais, opcionais, que complementam o estilo sem passar da fidelidade (seção 5.8). No mesmo dia, aprovou a seção 5.8 com três ressalvas e autorizou a implementação local do MVP completo: feita, testada só com o simulado e o banco local, num PR próprio, sem publicação (seção 5.9). Registra o escopo, as decisões, os pré-requisitos e o estado de cada um. Autor: Claude (Anthropic), a pedido da Ana; revisores: ChatGPT e Antigravity.
>
> **Transparência:** quem propôs e implementou é um modelo da Anthropic, e um dos provedores avaliados é a Anthropic. Por isso a avaliação de texto compara sempre com um modelo de outro provedor, e a escolha é da Ana.

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação · [L] questão jurídica

## 1. Escopo do MVP

Duas funções, integradas primeiro à edição do produto no painel:

1. **Edição de fotografias com IA** (edição generativa e direção fotográfica; revista em 2026-12-28).
   - Parte da foto real do produto, num de três modos: melhorar a original, fotografia de estúdio ou cenário decorativo. Os dois últimos têm quatro paletas.
   - Preserva o que o cliente compra, com as mesmas regras de fidelidade em todos os modos.
   - Mostra a original ao lado do resultado.
   - O resultado só entra no formulário depois da aprovação, e nunca substitui a original sozinho.
2. **Descrição dos produtos.**
   - Usa os dados cadastrados e as informações complementares da administração.
   - Gera um texto comercial sem inventar características.
   - O texto é editável e só é salvo depois da aprovação.

A IA nunca grava nada: o resultado aprovado entra no formulário, e a gravação segue o fluxo normal do produto (`salvar_produto`, com a conferência de versão EA009).

**Atualização de 2026-12-31:** o conteúdo promocional, que o planejamento previa como uma terceira ferramenta, saiu do escopo por decisão da Ana. Os textos da vitrine são escritos diretamente (`docs/PROPOSTA-CONTEUDO-CATALOGO.md`).

## 2. Decisões (2026-12-22)

| Tema | Decisão da Ana |
|---|---|
| Imagens | Tratamento local como primeira alternativa, **condicionado à qualidade demonstrada na prova de conceito**. Preservar a imagem original. *Substituída em 2026-12-27 (abaixo)* |
| Texto | Descrição manual com sugestão por IA, editável e sujeita à aprovação. **Evitar validações excessivamente rígidas ou complexas** |
| Segurança | **MFA para todo o painel**, com implantação segura para não bloquear as contas existentes |
| Modelos de texto | Começar por **Claude Haiku 5.5** e **GPT-6 Luna**; modelos superiores só se necessário |
| Custos | Nenhuma contratação, compra de créditos ou chamada paga nesta etapa |
| Provas de conceito | Vêm antes da integração definitiva ao painel |
| Avaliação | Testes representativos e avaliação qualitativa, sem baterias extensas, métricas arbitrárias ou infraestrutura desproporcional |
| Tratamento local | Não é adotado só por ser gratuito: precisa atender às particularidades da resina (transparências, reflexos e detalhes pequenos). *Não atendeu (2026-12-27)* |

**Revisão de 2026-12-27** (avaliação da galeria do PR #94 pela Ana):

| Tema | Decisão da Ana |
|---|---|
| Resultado de A e B | A melhora a foto, mas ela continua amadora. B isola a peça, mas não chega a uma foto profissional: a luz, as transparências, os reflexos, a profundidade e os detalhes continuam com problemas. **Nenhuma das duas segue como solução principal**; podem voltar como ferramentas auxiliares, se houver benefício concreto |
| Objetivo | Transformar a foto amadora de um produto real numa **foto profissional de catálogo**, com edição generativa |
| Escopo | **Uma ferramenta e um estilo predefinido** (seção 5). Ficam fora: vários estilos, cenários personalizados ou lifestyle, produto inteiramente gerado, geração em lote, editor de pedidos, referências por categoria, escolha de provedor no painel, banners e validação automática complexa da fidelidade |
| Fidelidade | Não se presume fidelidade absoluta. **A fidelidade ao produto é eliminatória** para o uso comercial do resultado, e a aprovação humana de cada resultado é obrigatória |
| Provedor | Primeiro a API de edição de imagens da OpenAI, porque o teste da Ana no ChatGPT se aproximou da qualidade pretendida. Outro provedor só com vantagem concreta ou limitação relevante da OpenAI |
| Prova de conceito | Antes da integração. **Progressiva:** uma geração por foto primeiro; as chamadas adicionais (variação, complexidade reduzida, problemas de fidelidade) conforme os primeiros resultados; 1536×1536 só com benefício concreto. No máximo 13 chamadas e **US$ 3** |
| Teto | A próxima chamada só sai com a estimativa conservadora dela dentro do teto; chamadas com resposta incerta ou tempo esgotado contam como possivelmente cobradas |
| Fotos reais | O teste no ChatGPT não autoriza enviar o catálogo a provedores. **O envio de cada foto da prova de conceito tem autorização específica e posterior** |
| Privacidade | Sem metadados, nome de arquivo neutro e o armazenamento mais restritivo disponível. Registrar que `store: false` não equivale a nenhuma retenção pelo provedor |
| Texto | A sugestão de descrição continua planejada, com o escopo aprovado, **sem escolha antecipada do modelo de texto** |
| PR #94 | Fechado sem merge; o ramo fica como registro. Os arquivos locais da prova anterior não são excluídos por enquanto |

**Revisão de 2026-12-28** (avaliação da rodada inicial pela Ana):

| Tema | Decisão da Ana |
|---|---|
| Rodada inicial | **Satisfatória:** qualidade fotográfica, consistência estética, tempo e custo (US$ 0,2567 por quatro imagens). A abordagem é adequada ao Essência & Arte. Valida de forma preliminar o modo Estúdio |
| Escopo | Não limitar a ferramenta à troca do fundo. **Três modos:** A, melhorar a original; B, fotografia de estúdio; C, cenário decorativo |
| Paletas | Nos modos B e C: off-white quente (padrão), branco neutro, rosa suave e lavanda. Orientam a composição, sem prometer uma cor exata. O A não tem escolha de fundo |
| Implementação | Presets compartilhados e uma só integração com a API. Nem três ferramentas técnicas, nem um sistema parametrizado demais |
| Formato | Quadrado. Retrato e paisagem ficam para a etapa de conteúdo promocional e redes sociais |
| Interface | No formulário do produto: selecionar a foto, escolher o modo e a paleta, gerar, comparar e usar, descartar ou gerar de novo. Simples e visual, com poucos controles, comparação ampliada e mensagens claras de falha e de cota. Sem parâmetros técnicos nem instruções avançadas |
| Fidelidade | As mesmas regras em todos os modos. Nenhuma imagem é salva sozinha, substitui a original ou é publicada sem aprovação humana |
| Validação | A estética é preliminar, e a fidelidade é definitiva. Os modos A e C e as novas paletas precisam de validação própria antes de ficarem disponíveis |
| Fora do escopo | Referências de estilo enviadas pela administração, estilos personalizados ou por categoria, editor de pedidos, outros formatos, geração em lote, banners e conteúdo promocional. Continuam no planejamento evolutivo. *O conteúdo promocional saiu do planejamento em 2026-12-31 (seção 1)* |

## 3. Avaliação crítica registrada

1. **IA generativa como primeiro passo das imagens.** [F] Um modelo generativo redesenha a imagem inteira. A documentação da OpenAI avisa que "details can still change" e que texto continua difícil. Numa peça personalizada, isso pode mudar exatamente o que o cliente compra: nomes, letras, glitter, tassel, cores. [R] Começar por um tratamento local, que não redesenha o produto, e avaliar a generativa depois. A Ana aprovou com uma condição: o local precisa provar qualidade nas peças de resina (seção 5). **Resultado (2026-12-27):** o tratamento local não chegou a uma foto profissional, e a generativa passou a ser o caminho principal. O risco descrito continua valendo. Por isso a fidelidade é eliminatória, cada resultado passa pela aprovação humana e a original nunca é substituída sozinha.
2. **"Gerar e salvar" a descrição.** [F] O produto não tinha onde guardar uma descrição, e a página usava uma frase genérica para os buscadores. [R] Primeiro o campo manual, útil mesmo sem IA; a sugestão só preenche o campo. ✅ Feito no local (seção 6).
3. **MFA só no app.** [F] As ações do painel usam o token do usuário com a RLS, e o mesmo token pode ser usado direto na API do banco. Exigir o segundo fator só nas telas deixaria esse caminho aberto. [R] Exigir também no banco (`is_admin()`). ✅ Feito no local (`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md`). Na revisão de 2026-12-22, a regra condicional ("aal2 de quem já tem fator") virou a definitiva ("aal2 de toda conta de administração"):
   - remover o último fator não devolve o acesso só com a senha;
   - o cadastro e a recuperação continuam, porque não dependem de `is_admin()`;
   - o risco das sessões antigas fecha com o encerramento delas antes da publicação: o Auth recusa o cadastro de fator por sessão encerrada [F].
   - na segunda revisão do mesmo dia, `is_admin()` passou a conferir também a sessão atual do token no Auth: ela tem de existir, ser da mesma conta, continuar aal2 e estar ligada a um fator verificado. O token de uma sessão encerrada ou rebaixada deixa de valer na hora, inclusive direto na API. É a verificação indicada pela documentação do Supabase, sem gerenciamento próprio de sessões. O painel segue o mesmo resultado (`requireAdmin` e as telas).
4. **Envio de imagens.** [F] Três fotos do celular passam de 4,5 MB, o limite de corpo da Vercel. [R] Para o MVP, reduzir no navegador e manter a gravação numa requisição só, que já é atômica e tem a limpeza dos órfãos. O envio direto ao Storage, por endereço assinado, fica para quando precisarmos de arquivos maiores. Ele exige um registro próprio de envios pendentes. ✅ Feito no local (seção 6).

## 4. Descrição do produto

**Feito (local):**
- campo **Descrição** no formulário do produto, opcional, com até 1.000 caracteres e contador;
- a descrição aparece na página do produto, no lugar do texto geral, e na meta descrição, com até 160 caracteres e corte numa palavra;
- regra leve, como pedido: só o tamanho, mais a normalização das quebras de linha e dos espaços.

**Sugestão por IA (desenho de 2026-12-22, revisto na seção 4.1):**
- botão "Sugerir descrição", que mostra os dados usados:
  - nome, categoria e campos e escolhas da personalização;
  - informações complementares opcionais, com aviso para não incluir dados pessoais (não são guardadas);
- junto com o texto, a lista das afirmações, cada uma com a origem (cadastro ou complemento);
- alertas simples, só como aviso, sem bloquear: número que não está nos dados, preço, prazo, frete, promoção ou garantia;
- regras do texto:
  - sem preço, prazo, frete, promoção, garantia ou promessa de entrega, porque mudam e já aparecem na loja ([L] oferta e publicidade, CDC arts. 30 e 37);
  - sem superlativos;
  - português do Brasil, texto simples;
- técnica:
  - uma Server Action com `requireAdmin` (sessão aal2), o interruptor e a cota;
  - SDK oficial de cada provedor, saída estruturada, sem ferramentas e com tempo limite;
  - nos testes e na CI, um provedor simulado.

### 4.1 Sugestão de descrição por IA: proposta, implementação, publicação, validação e refinamento (2026-12-30 e 31)

Pedido da Ana em 2026-12-30: planejar a sugestão de descrições, que fecha o MVP das ferramentas de IA. Esta seção revê o desenho de 2026-12-22 (seção 4) diante do código, do banco e da infraestrutura atuais. **A Ana aprovou a proposta em 2026-12-30, com as decisões e os ajustes registrados abaixo, e autorizou a implementação local** (o simulado, a migration só no banco local, os testes e o PR). **Atualização de 2026-12-31:** a ferramenta está publicada e ativa no Production desde 2026-12-30 (#101 e #102), e a validação funcional foi aprovada pela Ana, com a qualidade comercial do texto como limitação ("A validação funcional", no fim desta seção). O refinamento das instruções, para essa limitação, foi publicado em 2026-12-31 (#104, `7bf0e23`; "O refinamento do texto comercial").

**O estado atual** [F, conferido em 2026-12-30]:
- **O cadastro** (`products`):
  - o nome, a categoria, o preço, o prazo mínimo e o máximo, as imagens, a situação, a descrição e a personalização;
  - não há campo de material, dimensões, técnica ou cuidados.
- **A descrição manual** (seção 4, em produção desde 2026-12-22):
  - opcional, até 1.000 caracteres;
  - texto simples: a página mostra as quebras de linha, e a meta descrição usa os primeiros 160 caracteres, com corte numa palavra;
  - **nenhum dos 6 produtos publicados tem descrição.**
- **A personalização** (`src/lib/montagem/configuracao.ts`):
  - campos de texto, com rótulo, ajuda, obrigatório, limite de caracteres e acréscimo;
  - campos de escolha, de uma lista própria (rótulo, material, preço) ou de uma biblioteca (cor, glitter, cor do tassel, adicional, material), com mínimo e máximo;
  - condições entre os campos.
- **Os 6 produtos publicados** têm:
  - de 5 a 7 campos;
  - de 25 a 37 opções ativas da biblioteca vinculadas;
  - uma ou duas condições;
  - uma lista própria de 10 itens, num deles.

  A personalização de cada um ocupa de 1 a 2,5 KB.
- **O produto novo** começa sem personalização: ela é configurada depois, em outra tela. A exceção é a categoria com padrão, que o produto pode seguir ou copiar.
- **A infraestrutura de IA** (seção 5.9), já em produção:
  - a configuração só no servidor, com a regra do Production da Vercel (`noProductionDaVercel`);
  - a rota com a mesma origem, o tamanho do corpo e `requireAdmin` (aal2);
  - o registro `ia_chamadas`;
  - as funções de reserva, conclusão e resumo, que já separam por `ferramenta` a trava, a cota, a revisão e o "uma por vez";
  - o cliente da OpenAI por `fetch`, com o endereço permitido e os erros sem a chave;
  - o simulado e o servidor falso dos testes.
- **O projeto de produção da OpenAI** só permite o `gpt-image-2.6-sunburst`, e a chave dele só acessa as imagens.

**Avaliação crítica das diretrizes e do desenho de 2026-12-22:**
1. **"Impedir" afirmações sem fundamento não é garantível** com um modelo de linguagem. [R] Três camadas reduzem o risco:
   - as regras no pedido;
   - avisos locais, que não bloqueiam;
   - a aprovação humana, obrigatória.

   O texto da tela fala em "conferir", não em "garantido".
2. **Os dados são poucos.** Sem descrição, material ou dimensões, a IA escreve a partir do nome, da categoria e da personalização. Sem outra fonte, os textos ficam genéricos ou tentam inventar. [R] Duas fontes, decididas pela Ana (decisões 1 e 3, abaixo):
   - um texto curto de **fatos da loja**, que valem para todas as peças e são aprovados por ela;
   - os **fatos que a administração escrever** nas instruções.

   Acrescentar campos estruturados ao cadastro (material, dimensões) amplia o escopo e fica para depois, se fizer falta.
3. **Enumerar as opções da personalização é mau texto e envelhece.**
   - [F] São de 25 a 37 opções por produto, com estoque e preço que mudam.
   - [R] Descrever o que o cliente personaliza (a cor, o glitter, o nome, o tassel, os adicionais), sem contagens, preços nem estoque, com no máximo alguns exemplos (decisão 3).
4. **No produto novo, antes do primeiro salvamento:**
   - funciona com o nome e a categoria do formulário, mais o padrão da categoria, quando o produto o segue ou copia;
   - sem personalização configurada, a sugestão sai mais pobre, e a tela avisa: "Configure a personalização para uma descrição mais completa".
5. **Quatro pontos do desenho de 2026-12-22 mudam** [R]:
   - **rota, e não Server Action:** o Next despacha as Server Actions uma por vez, e uma sugestão em andamento seguraria o "Salvar". É o motivo da rota da edição de fotos (seção 5.9);
   - **`fetch`, e não o SDK oficial:** o mesmo cliente das fotos, com os testes contra o servidor falso e sem dependência nova;
   - **sem a lista de afirmações com a origem de cada uma:** [I] o próprio modelo diria a origem, o que não prova nada, e a tela ficaria mais complexa. No lugar, ficam os avisos locais (abaixo) e "Dados usados", que mostra exatamente o que foi enviado (decisão 5);
   - **um modelo, sem avaliação comparativa:** a de 2026-12-22 (dois modelos, 12 casos, duas rodadas) pedia uma segunda conta de provedor para uma escolha de pouco risco (abaixo e decisão 4).

**1. A funcionalidade:**
- **No formulário do produto:** o botão "Sugerir com IA" abaixo do campo Descrição. Aparece só com a ferramenta ligada.
- **O painel** se abre abaixo do campo, sem janela sobreposta. Tem:
  - "Dados usados", recolhido: o nome, a categoria, a personalização, a descrição atual e os fatos da loja, exatamente como vão ao modelo;
  - as **instruções adicionais**, opcionais, com até 500 caracteres: tom, extensão, estilo, ênfase e, pela decisão 1, fatos da peça. O aviso diz para não incluir dados pessoais, e elas não são guardadas;
  - "Gerar sugestão", com a cota em texto pequeno: "3 de 100 sugestões neste mês".
- **O resultado** aparece num campo editável, com:
  - os avisos;
  - "Pode melhorar com", a lista curta do que faltou no cadastro, dita pelo modelo;
  - **Usar esta descrição:** troca o texto do campo, e o botão "Desfazer" devolve o anterior até o salvamento;
  - **Gerar outra:** conta na cota e substitui a sugestão;
  - **Descartar:** fecha o painel sem tocar no campo.
- **A descrição atual fica intacta** até "Usar". Se ela existir, vai como fonte, e a sugestão a reescreve.
- **Nada é salvo nem publicado** pela IA. O texto só vai ao banco pelo "Salvar" do produto, pelo fluxo de sempre (`salvar_produto`, com a conferência EA009).

**2. A fidelidade:**
- **Vai ao modelo** (um bloco de texto rotulado, montado no servidor):
  - o nome e a categoria, do formulário, porque podem ainda não estar salvos;
  - a personalização **salva**, ou o padrão da categoria no produto novo. Ela é lida do banco, e não do navegador: é editada em outra tela;
  - de cada campo: o rótulo, a ajuda, se é obrigatório, o limite de caracteres e as condições, em frases simples ("a cor do tassel aparece quando o tassel é escolhido");
  - das escolhas: o tipo e, pela decisão 3, alguns exemplos;
  - a descrição atual, os fatos da loja e as instruções, delimitadas como dados da administração.
- **Não vão ao modelo:**
  - o preço do produto e os acréscimos;
  - os prazos;
  - o estoque e a situação;
  - as fotos (decisão 2);
  - qualquer dado de cliente ou de pedido;
  - os ids da conta e do produto.
- **As regras do texto** (as da seção 4, mantidas):
  - só o que está nos dados;
  - sem materiais, dimensões, durabilidade, cuidados ou benefícios que não estejam lá;
  - sem preço, prazo, frete, promoção, garantia ou promessa de entrega ([L] oferta e publicidade, CDC arts. 30 e 37);
  - sem superlativos;
  - português do Brasil, texto simples, sem markdown nem emojis;
  - a primeira frase se sustenta sozinha, porque vira a meta descrição;
  - até 900 caracteres, abaixo do limite de 1.000 do campo.

  As instruções ajustam o tom e o estilo, mas não derrubam as regras: a mesma ordem de prioridades da seção 5.8.
- **Com dados insuficientes:** um texto curto e verdadeiro, sem enchimento, mais "Pode melhorar com", que sugere o que informar (por exemplo, o material ou o tamanho). O mínimo para gerar é o nome.
- **Os avisos locais** (seção 4, mantidos; só avisam, sem bloquear):
  - um número que não está nos dados (por exemplo, "15 cm");
  - menção a preço ou R$, prazo, dias ou entrega, frete, promoção ou desconto, e garantia;
  - o texto acima de 1.000 caracteres.

  São expressões simples, que podem errar para os dois lados.

**3. A interface:**
- **Nada da complexidade do editor de fotos:** sem janela, sem palco nem comparação, sem estilos nem paletas. Um botão, um painel, um resultado.
- **A espera é curta,** de alguns segundos, só com um indicador e "Cancelar". O cancelamento só some com o resultado, porque a chamada já saiu e conta na cota.
- **As falhas,** em frases curtas, como nas fotos: indisponível sem cobrança, recusada, sem resposta e cota.
- **O produto novo** funciona igual. O painel avisa quando falta a personalização.

**4. O modelo e os custos** (preços oficiais conferidos em 2026-12-30):
- **[R] `gpt-6-luna`, da OpenAI:**
  - [F] US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída;
  - [F] aceita saída estruturada e raciocínio de `none` a `max`, com `medium` como padrão. O raciocínio é cobrado como saída;
  - [F] a OpenAI o apresenta como o de menor custo e menor latência da família.
  - [R] Usar o raciocínio `low` e subir só se a validação pedir.
  - É o fornecedor já em uso: conta verificada, faturamento, controles de dados e o procedimento de projeto e chave da seção 5.10.
- **A alternativa**, o Claude Haiku 5.5, tem o mesmo preço [I, tabelas de 2026-11-03 e 2026-12-22], mas exigiria uma segunda conta, faturamento e chave. Fica como plano B, se a qualidade do Luna não servir.
- **A saída estruturada:** `{ descricao, faltou }`, com leitura tolerante. [I] Há um relato, na comunidade da OpenAI, de um item extra na resposta estruturada do Luna. O teste contra o servidor falso cobre o caso.
- **A estimativa:**
  - **típica:** 1.500 tokens de entrada (as regras, uns 600 dos dados e as instruções) e 800 de saída, com o raciocínio. Cerca de **US$ 0,0006** por sugestão;
  - **pior caso:** 16 KB no máximo no pedido, contado como 16.000 tokens (cada token tem pelo menos um byte), e 2.000 de saída (`max_output_tokens`). Cerca de US$ 0,0026, e por isso a **reserva de US$ 0,003**;
  - **por volume:** 100 sugestões por mês custam cerca de US$ 0,06, e no máximo US$ 0,30. O conteúdo da etapa 4 (uns 30 produtos, com 3 tentativas cada) fica em torno de US$ 0,06.
- **Os limites** servem contra defeito ou abuso, não para caber no orçamento:
  - no app, **100 sugestões e US$ 0,50 por mês** (decisão 7);
  - na OpenAI, um projeto próprio, com limite rígido de US$ 1.
- **[I] A latência:** alguns segundos com o raciocínio baixo, ainda sem medida. O tempo limite do cliente é de 60 s.

**5. A arquitetura e a segurança:**
- **Compartilhado (a infraestrutura):**
  - a regra do Production da Vercel (`noProductionDaVercel`);
  - a mesma origem, `requireAdmin` (aal2) e o tamanho do corpo;
  - o endereço permitido e os erros sem a chave;
  - o registro `ia_chamadas` e as funções de reserva, conclusão e resumo, **sem alterar as funções**: elas já separam tudo por `ferramenta`;
  - os estados e a classificação das falhas (401 e 403 sem cobrança);
  - o padrão de testes.
- **Separado (cotas, credenciais e permissões):**
  - **a cota:** `ferramenta = 'descricao'`, com limites próprios. Uma ferramenta não consome a cota da outra, nem bloqueia a outra com o "uma por vez";
  - **o interruptor:** `IA_DESCRICOES` = `openai` ou `simulado`;
  - **a trava:** a própria, fechada até a validação;
  - **a chave:** `OPENAI_API_KEY_TEXTO`, só no Production;
  - **o projeto na OpenAI:** um próprio, só com o `gpt-6-luna` permitido, a chave restrita às respostas (`/v1/responses`) e o limite de US$ 1. **Substituído pela decisão da Ana em 2026-12-30:** um projeto só para as duas ferramentas, com duas chaves (abaixo).

  A chave e o projeto das imagens não mudam: [F] hoje eles não permitem o modelo de texto, e alargá-los misturaria os limites e as permissões das duas ferramentas.
- **A migration** (pequena e necessária). [F] A tabela aceita hoje só `ferramenta = 'fotos'` e exige o `modo`, das fotos. A migration:
  - acrescenta `'descricao'` à lista;
  - torna o `modo` opcional, com a regra "obrigatório se e só se a ferramenta for fotos";
  - mantém as demais regras: as da paleta e do caminho só valem com dados das fotos;
  - na conclusão, grava o SHA-256 do texto gerado. [F] `ia_concluir` exige uma impressão digital, e um texto não coincide com os bytes de uma imagem válida.

  É testada no banco local, junto com os testes atuais das fotos, e vai à produção pelo procedimento da seção 5.9, com autorização própria.
- **No código:**
  - a configuração e o cliente da API de respostas (o real e o simulado);
  - o registro com a ferramenta como parâmetro;
  - funções puras para os dados, o pedido, os avisos e o custo;
  - a rota `/api/admin/ia/descricao` (GET para a disponibilidade e a cota; POST para a sugestão);
  - o painel no formulário;
  - o `pnpm dev:local` com o simulado.
- **A privacidade** (corrigida pela Ana: os dados de produtos novos, de rascunhos e as instruções não são necessariamente públicos):
  - a minimização: vai só o necessário para descrever a peça, sem preço, prazos, estoque, situação, fotos, ids nem dados de cliente;
  - o pedido vai com `store: false`. [F] Na API de respostas, o padrão é guardar.
  - [F] Os registros de abuso da OpenAI ficam até 30 dias.
  - o registro guarda o custo, o uso, o estado e se houve instruções, mas nem o texto nem as instruções.
- **As falhas:**
  - a classificação é a das fotos;
  - a resposta incompleta (`max_output_tokens`), a recusa e o JSON inválido contam pela reserva;
  - não há nova tentativa automática.
- **A credencial:** só no servidor e só no Production, sem `NEXT_PUBLIC`, e nunca em logs nem em mensagens.

**6. A validação:**
- **Os critérios de aceite:**
  - nenhum dado inventado nos casos de teste;
  - nenhum preço, prazo ou promoção;
  - a primeira frase serve de meta descrição;
  - a descrição atual intacta até "Usar";
  - nada salvo sem "Salvar";
  - o produto novo funciona;
  - a cota e o registro corretos;
  - a trava e o Production como nas fotos.
- **Os testes gratuitos:**
  - **unidade:**
    - os dados enviados: o que entra e o que fica de fora;
    - o pedido;
    - os avisos;
    - o custo e a reserva acima do pior caso;
    - a configuração (o Production, o interruptor e a trava próprios);
    - o cliente contra o servidor falso: o sucesso, o item extra, a resposta incompleta, a recusa, 401, 429, o tempo esgotado e a chave fora das mensagens;
  - **banco:** a descrição aceita sem `modo`, a das fotos ainda exige o `modo`, as cotas independentes e todos os testes atuais das fotos;
  - **e2e com o simulado:** o botão, a sugestão editável, "Usar" e "Desfazer", "Descartar", o produto novo, a cota e as falhas.
- **A validação real** (autorização própria): **3 chamadas**, por menos de US$ 0,01:
  - um produto com a personalização completa;
  - um com poucos dados, que deve sair curto e com "Pode melhorar com";
  - um com instruções de tom e extensão.

  A Ana avalia a fidelidade e o texto. Não há prova de conceito separada. **Revista pela Ana em 2026-12-31:** uma única chamada, a primeira da lista, feita pela interface de produção. As outras duas ficam para o uso normal ("A validação funcional", abaixo).

**A sequência**, cada passo com autorização própria:
1. ✅ a aprovação desta proposta e das decisões abaixo (2026-12-30);
2. ✅ a implementação local com o simulado, a migration só no banco local, os testes e um PR (2026-12-30, abaixo);
3. ✅ a publicação com a ferramenta desligada (a migration em produção e o merge, 2026-12-30);
4. ✅ a Ana configura a OpenAI (um projeto só, com duas chaves) e as variáveis na Vercel (2026-12-30);
5. ✅ a liberação da trava (#102, 2026-12-30) e a validação, com uma chamada pela interface, por decisão da Ana (2026-12-31, abaixo).

**As decisões da Ana** (2026-12-30):
1. **Fontes de fatos:** as instruções adicionais podem trazer fatos da peça, além do tom, do estilo e da extensão.
2. **A foto:** não é fonte de informação no MVP.
3. **O modelo:** o `gpt-6-luna`, sem avaliação comparativa.
4. **"Dados usados" e os avisos ficam;** a lista de afirmações com as fontes sai.
5. **Os limites:**
   - 100 sugestões e US$ 0,50 por mês no app;
   - um projeto e credenciais próprios na OpenAI, com limite rígido de US$ 1. **Revisto pela Ana em 2026-12-30:** um projeto só, com duas chaves e o limite compartilhado (abaixo);
   - a configuração e a cota da edição de fotografias preservadas integralmente.
6. **Os fatos gerais da loja**, como contexto, sem obrigação de aparecerem em todas as descrições e sem textos repetitivos entre produtos:
   - os produtos são confeccionados artesanalmente;
   - são personalizados sob encomenda;
   - as personalizações são escolhidas conforme as opções disponíveis para cada produto;
   - pequenas variações entre peças podem ocorrer, pelo processo artesanal.
7. **A escrita:**
   - português do Brasil, comercial, acolhedora, profissional e natural;
   - o que ajuda o cliente a conhecer e escolher o produto;
   - normalmente de um a três parágrafos curtos, proporcionais aos dados, **sem mínimo de caracteres**;
   - sem clichês, superlativos, exageros, redundâncias nem frases genéricas;
   - a primeira frase informativa, boa para a meta descrição;
   - dentro do limite do campo.
8. **A fidelidade:**
   - distinguir o produto base, as opções de personalização, os adicionais opcionais e o que depende de outra escolha;
   - nunca apresentar uma opção como incluída;
   - com dados insuficientes, um texto curto e verdadeiro, com as sugestões do que enriqueceria o texto à parte.
9. **A interface:**
   - o painel integrado ao campo, sem janela complexa;
   - a descrição existente intacta até a aprovação explícita;
   - **uma resposta atrasada nunca é aplicada a outro produto ou formulário**;
   - nada é salvo ou publicado automaticamente.

**A implementação local** (2026-12-30, ramo `proposta-descricao-ia`; nada publicado) [F]:
- **A migration** `20261230000000_sugestao_de_descricao_ia.sql`, aplicada **só no banco local** (`supabase migration up --local`, sem reset; os dados da avaliação ficaram intactos):
  - a ferramenta `'descricao'`;
  - o modo obrigatório só nas fotos;
  - a paleta e o caminho só nas fotos.

  As funções não mudam. A reversão, como nas outras migrations, fica em `supabase/rollbacks/20261230000000_sugestao_de_descricao_ia_down.sql`: ela tira as linhas da descrição (com a declaração de exportação, se houver alguma) e devolve as três regras.
- **A configuração** (`src/server/ia/configuracao.ts`):
  - `lerConfiguracaoDasDescricoes`, com `IA_DESCRICOES`, `OPENAI_API_KEY_TEXTO` e a trava `CHAMADAS_REAIS_DESCRICOES`, **fechada**;
  - a regra das fotos passou para uma função comum, com o mesmo comportamento (os testes das fotos não mudaram).
- **Os clientes:**
  - o envio (`postarNaOpenAI`) e a regra do endereço (`enderecoDaOpenAI`) saíram do cliente das fotos, e os dois clientes os usam;
  - o de texto (`src/server/ia/texto.ts`): POST em `/v1/responses`, com 45 s, e o simulado.
- **O registro:** `registroDaFerramenta(ferramenta)`. O das fotos é o mesmo de antes.
- **O resto:**
  - os módulos puros em `src/lib/ia/descricao/`: os dados, o pedido (as instruções do modelo, o esquema e a leitura tolerante), os custos, os avisos e as mensagens;
  - no servidor: `descricao.ts` (a prévia, a cota e a sugestão) e `fonte-da-descricao.ts` (a leitura pela sessão, com a RLS);
  - a rota `/api/admin/ia/descricao`;
  - o painel `sugestao-descricao.tsx` no formulário;
  - o `pnpm dev:local` com o simulado.
- **As respostas atrasadas:**
  - cada pedido tem um número, e só o último vale;
  - fechar o formulário, trocar de produto ou "Cancelar" cancela o pedido;
  - o e2e confere os dois casos.
- **Os testes:**
  - unidade: 786 de 786 (36 novos), com tsc e lint limpos;
  - banco: `ia_descricao.sql` 17 de 17 e `ia_fotos.sql` 41 de 41;
  - e2e com o simulado: `test:ia-descricao` 14 de 14 e `test:ia-fotos` 23 de 23, sem regressão;
  - a conferência visual do painel, no computador e no celular, com um produto fictício.
- **As limitações:**
  - [I] O formato da API de respostas (a saída estruturada, o uso, a recusa, a resposta incompleta) segue a documentação e foi testado só contra o servidor falso. As 3 chamadas de validação o confirmam.
  - O simulado escreve um texto de exemplo pelos dados e não segue as instruções: serve para avaliar a tela, não a qualidade do texto.
  - Os avisos são expressões simples e erram para os dois lados. Um número que aparece nos dados por outro motivo, como o limite de caracteres de um campo, não gera aviso.
  - O produto novo só usa o padrão da categoria quando o segue ou copia. Sem padrão, a sugestão sai mais curta, e o painel indica "Pode melhorar com".
  - Uma sugestão cancelada depois de sair conta na cota.
- **A publicação recomendada**, cada passo com autorização própria, no desenho das etapas 7 e 8 das fotos:
  1. a revisão do PR, com a CI verde e a `segredos`;
  2. a migration em produção, pelo procedimento da seção 5.9: a linha de base e o backup, o ensaio local numa transação desfeita, um único POST com a trava e a conferência;
  3. o merge, com a trava da descrição fechada e sem as variáveis. Nada muda para quem usa a loja nem para a edição de fotos;
  4. a Ana cria o projeto na OpenAI e as variáveis na Vercel:
     - o projeto com limite rígido de US$ 1, só o `gpt-6-luna`, a chave restrita a `/v1/responses` e a recarga automática desligada. **Revisto em 2026-12-30:** no projeto das fotos (abaixo);
     - `OPENAI_API_KEY_TEXTO`, sensível, e `IA_DESCRICOES=openai`, as duas só no Production;
  5. o PR da liberação da trava da descrição (o merge liga a ferramenta) e as 3 chamadas de validação, com o registro conferido;
  6. a desativação: revogar a chave, que é imediato, e reverter a liberação.

**O projeto único na OpenAI** (decisão da Ana em 2026-12-30, para simplificar a administração):
- **A configuração:**
  - as duas ferramentas no projeto "EssenciaArte - Produção";
  - os dois modelos permitidos, `gpt-image-2.6-sunburst` e `gpt-6-luna`;
  - duas chaves independentes: a das fotos sem mudança, restrita às imagens (`OPENAI_API_KEY`), e a de texto, restrita à API de respostas (`OPENAI_API_KEY_TEXTO`);
  - um limite rígido compartilhado.

  No app, continuam separados os interruptores, as travas, os registros de uso e as cotas.
- [F] **O código não muda:** cada ferramenta lê a própria variável, e o projeto da chave não faz diferença para o app.
- **As permissões continuam mínimas por chave:** a das fotos não chama a API de respostas, a de texto não chama a edição de imagens, e cada uma se revoga sozinha.
- **O limite rígido recomendado:** US$ 3,50 por mês, a soma das cotas do app (US$ 3 das fotos e US$ 0,50 da descrição), com alertas em US$ 1 e US$ 3. Se o painel só aceitar inteiros, US$ 4.
  - No uso normal, ele não atua: o app conta cada geração pelo pior caso e para cada ferramenta antes do próprio limite.
  - Se atuar, a conta do app subestimou o custo, por exemplo depois de um aumento de preço.
- **As duas consequências, aceitas:**
  - **o limite compartilhado liga as ferramentas:** um bloqueio da OpenAI para as duas;
  - [I] **a chave de texto, se vazar, alcança um pouco mais:** com o modelo de imagem permitido no mesmo projeto, ela poderia gerar imagens pela ferramenta de imagem da API de respostas.
    - O app nunca usa essa ferramenta: [F] o pedido aceita só uma lista fechada de campos, sem ferramentas.
    - A chave fica só no servidor, como variável sensível.
    - O estrago máximo fica preso ao limite do projeto.
- **A conferência mensal:** o painel da OpenAI separa o uso por modelo, e [I] também por chave. O total do projeto é comparado com a soma dos dois registros do app.
- **A configuração foi feita pela Ana em 2026-12-30,** segundo o aviso dela: um projeto e duas chaves independentes.

**O registro da publicação** (2026-12-30, horários em UTC):
- **A reversão da migration** foi acrescentada ao PR, como nas outras migrations, e ensaiada no banco local numa transação desfeita, junto com a aplicação:
  - o estado de partida igual ao da produção;
  - a descrição grava sem modo;
  - as fotos gravam como antes;
  - a segunda aplicação é recusada pela trava.

  O banco local saiu idêntico.
- **22:15:** a linha de base e o backup completo (`completo-producao-2026-12-30-22-15-37-91f3`), com a integridade conferida, sem a restauração local, para preservar os dados da avaliação.
- **22:18:47:** a migration `20261230000000`, num único comando com a trava, com HTTP 201 em 365 ms (md5 `a41a060b`):
  - 41 migrations;
  - a linha das fotos e as funções idênticas;
  - a RLS e as permissões sem mudança;
  - a linha de base mudou só no esperado: o histórico, o modo opcional e as regras novas.
- **22:19:22:** o #101 por squash (`0db8cb1`), com o deploy às 22:20:04. Com a trava da descrição fechada, nada mudou para a loja nem para as fotos.
- **As conferências:**
  - as páginas públicas e as 6 de produto respondem;
  - as duas rotas da IA recusam quem não tem sessão e pedidos de outra origem;
  - a linha de base não mudou com o deploy;
  - a imagem da validação das fotos continua salva e servida;
  - a CI verde na `main`.

**A liberação** (autorizada pela Ana em 2026-12-30): o #102, com `CHAMADAS_REAIS_DESCRICOES.liberadas = true`, mesclado por squash (`7ddc653`) às 23:31:53 UTC, com o deploy às 23:32:16.
- **As conferências:**
  - as duas rotas da IA recusam quem não tem sessão (401) e pedidos sem origem (403);
  - o modo demonstração continua ligado;
  - o registro da descrição estava vazio;
  - a linha das fotos não mudou;
  - a CI está verde na `main`.

**A validação funcional** (2026-12-31 UTC, 30/12 no horário de Brasília). A Ana reviu o método: em vez de três gerações feitas por ela no painel, com os textos colados na conversa, uma única geração real pela interface de produção, num produto que precisava de descrição. Os outros cenários ficam para o uso normal, no preenchimento do catálogo.
- **O método** [F]:
  - uma janela do navegador automatizado (Playwright), com um perfil temporário, apagado ao fechar;
  - a Ana fez só o login e o segundo fator. A automação não viu nem digitou credenciais, não leu cookies e não fez capturas de tela, porque o formulário mostra fotos reais. A conferência foi pelo conteúdo da página;
  - uma guarda de rede deixava passar só leituras, o Auth, a montagem de "Dados usados" e uma única geração. Qualquer outra gravação, inclusive o salvamento do produto, ficava bloqueada;
  - antes, o mesmo roteiro foi ensaiado no app local, com o provedor simulado e um produto fictício, depois removido. A guarda bloqueou a segunda geração e o salvamento sem aprovação, e recusou um texto diferente do aprovado.
- **A geração** [F]:
  - às 01:03:45 UTC, no Chaveiro Profissões, publicado e sem descrição, sem instruções adicionais;
  - é o produto mais completo: 6 campos de personalização, uma lista própria, duas condições e os adicionais.
- **Os resultados** [F]:
  - **a integração:**
    - a chamada `concluida` com o `gpt-6-luna`, com 897 tokens de entrada e 102 de saída, sem raciocínio;
    - custo de **US$ 0,000141**, igual ao cálculo pelo uso. A reserva de US$ 0,003 foi substituída pelo custo real;
    - 2,5 s no servidor e 3,4 s na tela;
    - a cota passou de 0 para 1 de 100, na tela e no registro;
  - **a interface:**
    - sem o selo "simulado", com o foco no título do painel;
    - "Dados usados" é idêntico ao bloco reconstruído a partir do banco;
    - durante a geração, "Gerando…" e "Cancelar"; depois, o texto editável, com 403 de 1.000 caracteres e sem avisos;
    - "Usar esta descrição" fica como botão principal, e o anúncio acessível aparece;
    - o campo Descrição ficou intacto;
    - "Descartar" devolveu o foco ao botão, e o "Cancelar" do formulário fechou sem pedir confirmação;
  - **os dados:**
    - a linha de base (`00-41-43`, comparada às `01-03-57`) mudou só na nova linha do registro da IA;
    - a linha das fotos ficou idêntica (md5 `84d08f28`), e as 6 descrições continuam vazias;
    - a guarda não bloqueou nada, porque não houve tentativa de gravação.
- **O texto gerado** (não salvo, por decisão da Ana):

  > O Chaveiro Profissões é um chaveiro artesanal personalizado conforme as opções disponíveis para você. Escolha uma profissão e de uma a duas cores; se selecionar "Outra profissão", informe qual. Você também pode acrescentar um nome personalizado e escolher glitter. A cor do tassel só pode ser escolhida quando o glitter for preenchido. Há ainda adicionais opcionais, como folha de ouro, tassel e pompom.

- **A avaliação:**
  - **aprovadas pela Ana:** a integração, a interface e os controles de custo;
  - **a fidelidade, boa** [F]: todas as afirmações correspondem aos dados. O texto separa o que o cliente escolhe dos adicionais e diz as condições como condições. Não inventa material, tamanho, preço nem prazo;
  - **a qualidade comercial, insuficiente** (avaliação da Ana): o texto reproduz as regras do formulário de personalização (obrigatoriedade, quantidades, condições e o "preenchido", que é jargão de formulário), em vez de apresentar o produto ao cliente;
  - **as causas prováveis** [I]:
    1. as instruções pedem para distinguir as escolhas e dizer as condições, mas não dizem que a descrição não explica o formulário, que a página do produto já mostra. O bloco de dados também traz essas regras;
    2. faltam fatos da peça: o catálogo não tem material, tamanho, acabamento nem ocasião de uso, e sem eles sobra a personalização para descrever;
    3. "Pode melhorar com" veio vazio, embora faltassem o material e o tamanho.
- **Os cenários:**
  - **validados na produção, com o modelo real:**
    - um produto publicado com a personalização completa, sem instruções;
    - a configuração do Production, as duas chaves e a trava;
    - o registro, o custo e a cota;
    - "Dados usados";
    - os estados da geração;
    - "Descartar" e o "Cancelar" do formulário;
    - a preservação dos dados e da ferramenta de fotos;
  - **conferidos até aqui só com o simulado e os testes automáticos** (no uso normal, ao preencher o catálogo):
    - o produto com poucos dados, que deve sair curto e com "Pode melhorar com";
    - o produto novo, ainda não salvo;
    - as instruções de tom e extensão e os fatos da peça informados nas instruções;
    - "Usar", "Desfazer" e o salvamento pelo "Salvar";
    - "Gerar outra";
    - a resposta atrasada e o cancelamento;
    - as falhas: recusa, resposta incompleta, tempo esgotado, 401 e 429;
    - a cota esgotada e a virada do mês.
- **Pendências** [F]: nenhuma técnica impede o encerramento desta etapa. As que ficam:
  - **o ajuste das instruções do modelo,** para a qualidade comercial: só com alinhamento, como primeiro passo da etapa do conteúdo do catálogo, já que muda o código e precisa de gerações pagas para validar;
  - **com a Ana:** a conferência da cobrança oficial no painel da OpenAI (as fotos, até US$ 0,0624, e a descrição, US$ 0,000141) e a revogação da chave da prova.

**O refinamento do texto comercial** (2026-12-31; autorizado pela Ana como primeira atividade da etapa do conteúdo, num PR próprio, sem merge e sem geração paga):
- **O pedido:** textos comerciais naturais, informativos e específicos de cada produto, sem reproduzir desnecessariamente as regras do formulário. A fidelidade, as restrições e os controles de segurança e custo ficam como estão. "Pode melhorar com" deve apontar as informações que de fato melhorariam a descrição.
- **O que muda** [F]: só as instruções do modelo (`INSTRUCOES_DO_MODELO`) e a versão delas (`INSTRUCOES_VERSAO`), de `2026-12-30` para `2026-12-31`. A versão é gravada em `presets_versao`, e o registro separa as gerações de cada uma.
  - **O papel da descrição,** novo no início: apresentar o produto (o que a peça é, o que é próprio dele e o que dá para personalizar, em termos gerais). A página já mostra o formulário, e a descrição não o repete nem o explica.
  - **A regra da condição:** antes, o que depende de outra escolha "deve ser dito como possibilidade condicionada", o que levou o texto a explicar a regra ("a cor do tassel só pode ser escolhida quando o glitter for preenchido"). Agora, ele nunca aparece como sempre disponível: fica de fora ou é citado de forma geral, sem a regra.
  - **Como falar da personalização,** seção nova:
    - as escolhas viram características da peça ("nas cores que você escolher"), e não instruções de preenchimento ("escolha de uma a duas cores");
    - sem termos de formulário (campo, preenchido, selecionar, obrigatório, mínimo, máximo, caracteres);
    - sem citar todas as escolhas, com destaque para as que definem a peça;
    - uma quantidade só entra quando descreve a peça;
    - uma opção "Outra" indica possibilidades além dos exemplos, sem explicar como pedir.
  - **A especificidade:** um texto que serviria igual para qualquer produto da loja não serve. A primeira frase fica curta, porque a meta descrição corta em 160 caracteres.
  - **A fidelidade, reforçada:** "ocasiões de uso" e "públicos" entram na lista do que não inventar. O uso óbvio do objeto pode ser dito. O que falta vai para "Pode melhorar com".
  - **"Pode melhorar com"** ganha critério: até 3 fatos da peça que só a loja sabe e que mudariam a descrição, do mais útil ao menos útil. Os exemplos são o material, o tamanho, o acabamento, o uso ou a ocasião, o que acompanha a peça e os cuidados. Cada item nomeia o fato, sem pergunta, e não repete o que a página já mostra. A lista fica vazia só quando os dados já trazem o material e o tamanho. A frase "vazio se nada faltar", a saída fácil que a validação mostrou, sai das instruções.
- **O que não muda** [F]:
  - os dados enviados: "Dados usados" continua idêntico;
  - o modelo, o raciocínio baixo, o teto de saída, a saída estruturada e `store: false`;
  - os avisos locais, a trava, a cota, a reserva, o registro e a interface;
  - o simulado, que já escrevia no estilo pretendido e já listava o material e o tamanho. Por isso os testes passavam, e só o modelo real mostrou o problema.
- **Por que não mexer nos dados agora** [R]:
  - as regras do formulário que vão nos dados servem à fidelidade: o obrigatório é o que toda peça tem, e a condição impede apresentar uma escolha como sempre disponível;
  - mudar só as instruções isola a causa e permite comparar com a geração de 2026-12-31, com os mesmos dados.
- **O custo** [I, estimado pelo tamanho, sem chamada]:
  - as instruções passam de 2.212 para 4.409 bytes;
  - a entrada estimada passa de 897 tokens (medidos) para uns 1.435, cerca de US$ 0,0002 por sugestão com a saída;
  - a reserva (US$ 0,003, calculada sobre os 16 KB do pedido inteiro) e a cota não mudam. As instruções deixam mais de 10 KB para os dados, e o teste confere isso.
- **Os testes** [F]:
  - unidade: 791 de 791, com 1 novo sobre o refinamento;
  - lint e typecheck sem erros.

  Testes gratuitos não medem a qualidade do texto do modelo real. Isso só uma geração paga mostra.
- **A validação proposta** (paga, só com autorização própria; substituída pela decisão da Ana registrada abaixo, em "A publicação"): a primeira geração da etapa do conteúdo, no Chaveiro Profissões, com os mesmos dados de 2026-12-31 e sem instruções. Ela compara as duas versões. Os critérios:
  - o texto não explica o formulário: sem quantidades como regra, limites, condições nem termos de formulário;
  - a fidelidade continua: nada incluído por padrão e nada inventado;
  - "Pode melhorar com" traz o material e o tamanho;
  - a primeira frase se sustenta sozinha, com até uns 160 caracteres.

  Os outros cinco produtos vêm depois, com os fatos da ficha de conteúdo nas instruções.
- **Se não bastar,** as alternativas, nesta ordem [R]:
  1. o raciocínio `medium`, com a saída um pouco mais cara, ainda em frações de centavo;
  2. o bloco de dados em linguagem de produto, sem os números do formulário. Isso muda "Dados usados" e os testes;
  3. um complemento fixo para "Pode melhorar com" (o material e o tamanho) quando não há descrição nem instruções, como o simulado já faz.
- **A publicação:** a ferramenta está ativa no Production. O merge troca as instruções das próximas gerações já no deploy, sem migration e sem mudar a interface, e exige autorização própria. O revert do commit volta à versão `2026-12-30`.
- ✅ **Publicado em 2026-12-31** com a autorização da Ana: o #104 foi mesclado como `7bf0e23`, depois da conferência da verificação `segredos`, e o deploy no Production terminou às 19:44:50 UTC. Desde então, as gerações gravam a versão `2026-12-31`.
- **A decisão da Ana sobre a validação** (2026-12-31): não haverá geração só para comparar as versões. A validação vem na primeira descrição da produção do catálogo, com os critérios acima (`docs/PROPOSTA-CONTEUDO-CATALOGO.md`, seção 6). A produção começa por um produto, e as outras cinco descrições só vêm se o texto cumprir os critérios.

**A revisão técnica e visual do PR** (2026-12-30, pedida pela Ana, sem testes manuais dela):
- **Os dois pontos da revisão do ChatGPT procedem e foram corrigidos** [F]:
  - **"Dados usados" desatualizado:** a prévia só era montada ao expandir a seção. Agora, com a seção aberta, qualquer mudança refaz a prévia, com uma espera de 0,4 s e o texto anterior à vista ("Atualizando…"). Valem as mudanças no formulário (o nome, a categoria, o modo do produto novo e a própria descrição, inclusive por "Usar" e "Desfazer") e nas instruções;
  - **"Usar" acima do limite:** o botão ficava habilitado com mais de 1.000 caracteres e levava ao campo um texto que o salvamento recusa. Agora fica desabilitado, com uma explicação ligada a ele (`aria-describedby`).
- **Dois pontos novos, encontrados na conferência com o código** [F]:
  - **A personalização aplicável:** os dados listavam campos que a loja não mostra: o campo de escolha sem nenhuma opção oferecida e o item de lista com o material inativo. Agora valem as mesmas regras do motor da loja (`src/lib/montagem/motor.ts`): da biblioteca, as opções ativas vinculadas; da lista, os itens ativos cujo material está ativo. O campo sem nenhuma fica fora. O simulado segue a mesma regra;
  - **O "alterado" do formulário:** o painel fica dentro do `<form>`, e digitar nas instruções marcava o produto como alterado. Fechar passava a pedir confirmação sem nada ter mudado. Agora as mudanças no painel não chegam ao `onChange` do formulário.
- **A categoria trocada antes de salvar está correta** [F]:
  - no produto salvo, a personalização continua a salva. O formulário avisa que o produto "fica independente, com a personalização que tem agora", e os dados mostram essa personalização com o nome da categoria nova;
  - no produto novo, vale o padrão da categoria escolhida quando ele o segue ou copia.
- **A avaliação visual e de UX** (capturas em `docs/capturas/descricao-ia/`, com um produto fictício e o simulado):
  - **a hierarquia:** depois da geração, o destaque estava em "Gerar outra", que gasta cota, e não em "Usar esta descrição". Agora "Usar" é o botão principal, e "Gerar outra" vira secundário;
  - **depois de "Usar":** o texto aparecia duas vezes (no campo e no painel), e a confirmação ficava longe do campo. Agora o painel fecha, e a confirmação e "Desfazer" aparecem ao lado do campo. Ao reabrir o painel, as instruções e a última sugestão continuam;
  - **acima do limite:** a mesma mensagem aparecia duas vezes. Fica só a explicação junto do botão;
  - **a acessibilidade:** o foco vai ao título do painel ao abrir e volta ao botão ao fechar, já que o botão some enquanto o painel está aberto. O leitor de tela anuncia o início e o fim da geração;
  - **sem mudança:**
    - nada transborda, no computador nem no celular;
    - o menor alvo de toque tem 28 px, acima dos 24 px da WCAG 2.2;
    - o título em duas linhas no celular e os textos de ajuda ficam como estão, por não haver benefício concreto.
- **Os testes:**
  - unidade: 790 de 790, com 4 novos sobre a personalização aplicável e o simulado;
  - e2e da descrição: 19 de 19. Os novos conferem a atualização de "Dados usados" com o nome, as instruções e a categoria, "Usar" desabilitado acima do limite, o painel fechado depois de "Usar", a reabertura com as instruções, o destaque de "Usar", o foco e o "alterado".

## 5. Edição de fotografias com IA (edição generativa e direção fotográfica)

**Objetivo (revisto em 2026-12-28):** uma ferramenta simples de edição generativa e direção fotográfica. Ela parte da foto real do produto e produz uma foto profissional em poucos tratamentos predefinidos, com a identidade visual da marca e fidelidade ao produto. Não é um editor fotográfico: não troca só o fundo, e também não expõe parâmetros técnicos.

**Os três modos:**

| Modo | O que faz | Paleta | Para quê | Estado |
|---|---|---|---|---|
| **A. Aprimorar original** | Mantém o cenário. Melhora a luz, a exposição, as cores, a nitidez e o enquadramento, e reduz sombras e distrações sem mudar o ambiente de forma significativa | Não | Foto com um cenário aproveitável | Gerado na Caneta Angel e na Letra Nome (seção 5.5); a avaliar |
| **B. Fotografia de estúdio** | Troca o cenário por um fundo profissional e minimalista, com luz difusa e sombras naturais, e padroniza a composição | Sim | O caso geral do catálogo | **Validado de forma preliminar** na rodada inicial, com o off-white (seção 5.2). Branco, rosa e lavanda gerados (seção 5.5); a avaliar |
| **C. Cenário decorativo** | Compõe uma cena profissional com poucos elementos decorativos discretos, em harmonia com a paleta. O produto é o elemento principal | Sim | Destaque e variedade na vitrine | Gerado na Caneta Angel (off-white) e na Placa (lavanda) (seção 5.5); a avaliar |

**As paletas (só em B e C):** off-white quente (o padrão), branco neutro, rosa suave e lavanda. Elas orientam a composição, sem prometer a reprodução exata de uma cor ou de um cenário. A cor vale para o cenário, nunca para a peça.

**Os elementos decorativos do C** (confirmados pela Ana em 2026-12-28): tecido de linho, papel texturizado ou pequenas flores secas, como referências opcionais. Nenhum é obrigatório, e eles não precisam aparecer juntos.

**Formato:** quadrado (1024×1024), como a loja mostra as imagens. Retrato e paisagem ficam para a etapa de conteúdo promocional e redes sociais.

**O que preservar, em todos os modos:**
- formato, dimensões relativas e proporções;
- cores e materiais;
- textos, nomes e desenhos personalizados;
- glitter, transparências e reflexos;
- correntes, pompons e demais acessórios;
- a quantidade de elementos e as características físicas da peça.

Partes ausentes da foto não são completadas, e nenhuma característica é inventada. Nada que possa ser confundido com parte do produto é acrescentado.

**O fluxo no formulário do produto:**
1. A administração escolhe **IA** numa foto do produto.
2. Escolhe o estilo, em cartões com um exemplo real.
3. Escolhe o fundo, por amostras de cor, quando o estilo tiver.
4. Gera uma versão, com a indicação de que está processando.
5. Compara a versão com a original, lado a lado ou alternando, com zoom.
6. Gera outras versões, sempre a partir da original, e as compara entre si. As versões ficam numa tira, só na memória da janela; as indesejadas são descartadas.
7. Confere a escolhida a 100% e a adiciona ao formulário. O produto é salvo pelo fluxo normal.

Estúdio e off-white vêm marcados, então o caso comum se resolve com um clique. A tela mostra as falhas e o consumo da cota com clareza. O protótipo local dessa experiência fica ao lado da galeria (`prototipo.html`); o desenho está na seção 5.6.

O produto original fica preservado. Nenhuma imagem é salva sozinha, substitui a original ou é publicada sem aprovação humana.

### 5.1 A prova anterior: tratamento local (A e B), PR #94 fechado sem merge

*As letras A e B desta seção são da prova anterior e não têm relação com os modos A, B e C da seção 5.*

- **O que foi testado (2026-12-22):**
  - **A:** enquadramento e ajuste de luz, sem recorte;
  - **B:** recorte local com o BiRefNet-lite (MIT) e troca do fundo.
  - As duas rodaram neste computador, sem custo e sem a foto sair do aparelho. A galeria trazia as 14 fotos dos 6 produtos publicados, já processadas.
- **Achados [F, por medidas]:**
  - **As fotos atuais do catálogo não são de estúdio.** O fundo tem luminância de 95 a 171 (escala até 255) e textura ou variação (dispersão de 10 a 45). Seis das 14 fotos estão em resolução de WhatsApp (704 a 851 px de largura; a primeira versão dizia cinco, corrigido em 2026-12-31). O A pensado para fundo claro estourava essas fotos (até 45% dos pontos acima de 250) e teve de virar um ajuste conservador.
  - **B não roda no navegador.** O modelo tem pico de ~4,2 GB, acima dos 4 GB do WebAssembly de 32 bits. No WebGPU, as implementações pedem 11 e 17 buffers por shader, e a GPU da Apple oferece 10. Na prova, B rodou com o `onnxruntime` nativo, num servidor local.
- **Avaliação da Ana (2026-12-27):** A melhora a foto, mas ela continua amadora. B isola a peça, mas não chega a uma foto profissional convincente.
- **Destino:**
  - o PR #94 foi fechado sem merge, e o ramo `poc-imagens` fica no GitHub como registro;
  - os arquivos locais (`poc/imagens/local/`, fora do Git: o modelo, as bibliotecas e as cópias processadas das fotos) ficam no disco por enquanto;
  - da prova anterior, só o zoom sincronizado da galeria foi reaproveitado.

### 5.2 A nova prova de conceito (`poc/imagens-ia`)

**Estado (2026-12-28, PR #95):**
- **Rodada inicial (2026-12-27):** executada com a autorização da Ana, numa conta própria: organização verificada, compartilhamento de dados desligado, projeto exclusivo com limite rígido de US$ 3, só o modelo da prova liberado e a chave restrita a `/v1/images`. Foram quatro gerações, todas concluídas, por US$ 0,2567.
- **Avaliação da Ana (2026-12-28):** satisfatória na qualidade fotográfica, na consistência estética, no tempo e no custo. Ela valida de forma preliminar o modo Estúdio com o off-white.
- **Avaliação complementar (2026-12-28):** as sete chamadas autorizadas pela Ana, com os presets dos três modos e das quatro paletas e a saída em WebP: todas concluídas, por US$ 0,4573 (seção 5.5). A prova inteira: 11 de 13 chamadas, US$ 0,7140.
- **Gerações encerradas (2026-12-28):** decisão da Ana. As duas chamadas que sobravam no teto não serão usadas; uma geração nova só com necessidade concreta e autorização específica (seção 5.7).
- **Ainda não validados:** a fidelidade definitiva de cada imagem (abaixo), os modos A e C e as outras três paletas. A avaliação é representativa, pela Ana, com as imagens existentes (seção 5.7).

Instruções em [`poc/imagens-ia/LEIAME.md`](../poc/imagens-ia/LEIAME.md).

**Resultados da rodada inicial** [F, registro local da prova]:

| # | Foto (enviada) | Texto | Tempo | Tokens: imagem / texto / saída | Custo real | Reservado |
|---|---|---|---|---|---|---|
| 1 | Caneta Angel (924×2000) | original | 31,1 s | 1.482 / 148 / 1.756 | US$ 0,0653 | US$ 0,1904 |
| 2 | Caneta Avião (720×1280) | genérico | 29,7 s | 920 / 152 / 1.756 | US$ 0,0608 | US$ 0,1904 |
| 3 | Letra Nome (924×2000) | genérico | 28,9 s | 1.482 / 152 / 1.756 | US$ 0,0653 | US$ 0,1904 |
| 4 | Placa personalizada (924×2000) | genérico | 32,4 s | 1.482 / 152 / 1.756 | US$ 0,0653 | US$ 0,1904 |
| | **Total** | | | | **US$ 0,2567** | 4 de 13 chamadas |

- **Parâmetros:** `gpt-image-2.6-sunburst`, 1024×1024, `quality` high, `output_format` png, `n` 1, `store: false` e `complexity` no padrão (high). O pedido foi o JSON com data URL descrito abaixo.
- **Custo:** a saída teve exatamente os 1.756 tokens publicados. A entrada ficou muito abaixo dos mínimos conservadores, e o custo real foi de 32% a 34% do reservado. A primeira chamada foi sozinha, e o custo dela foi conferido antes das outras.
- **Tempo:** de 29 s a 32 s, bem abaixo dos 2 minutos que a documentação admite.
- **A chave restrita a `/v1/images`** funcionou na edição. A lista da conta previa a permissão padrão por falta de documentação; a restrição é melhor.
- **Saída quadrada:** as fotos enviadas são verticais, então o modelo recompôs a cena no quadrado. É o formato da loja: a busca, as coleções e a página do produto mostram as imagens em quadrado (`aspect-square`, `object-cover`).
- **O arquivo:** PNG de 1,15 MB a 1,6 MB, com um manifesto C2PA da OpenAI (bloco `caBX`, ~21 KB) que identifica a imagem como gerada por IA. O preparo do painel, que regrava a imagem, apaga esse manifesto: conferido nos 11 resultados da prova (seção 5.4). Na avaliação complementar, em WebP, os arquivos ficaram entre 53 KB e 231 KB, com o manifesto (seção 5.5).
- **O resultado do ChatGPT** da Caneta Angel não está salvo neste computador. A comparação fica pendente, e a galeria a mostra se o arquivo for indicado na lista (`referencia`).
- **Variação:** com uma geração por foto, a variação entre gerações da mesma foto não foi medida.

**Avaliação estética e fidelidade são coisas diferentes:**
- a **avaliação estética** é preliminar: qualidade, aparência profissional e consistência, no tamanho em que a loja mostra. A Ana a aprovou em 2026-12-28;
- a **validação de fidelidade** é definitiva e eliminatória: cada imagem conferida item a item, a 100%, contra a enviada, com os itens da seção 5. Para as quatro imagens da prova, ela fica com a Ana, na galeria;
- no uso real, cada resultado passa por essa conferência antes de entrar no formulário.

**Como funciona:**
1. **Preparar:** cada foto passa pelo mesmo preparo do painel (`src/lib/catalogo/preparar-imagem.ts`), num Chromium sem tela e sem rede: orientação aplicada, lado maior de até 2.000 px, WebP e nenhum metadado. O resultado é exatamente o que seria enviado.
2. **Gerar:** uma chamada por vez, só para as fotos com o envio autorizado, e só se couber no teto.
3. **Galeria:** uma página local, aberta direto do disco:
   - os três critérios separados: a estética (preliminar), a fidelidade (definitiva e eliminatória, com a lista dos itens) e o layout da ferramenta (no protótipo);
   - o **mapa das gerações**: os produtos nas linhas, os modos e as paletas nas colunas;
   - por produto, a enviada e uma versão lado a lado, grandes (cada quadro com quase metade da largura da tela), com zoom sincronizado. As versões ficam em abas, com o modo, a paleta, a rodada, o custo, o tempo, o formato, o manifesto e a instrução enviada. A opção **Todas** mostra a enviada e todas as versões juntas, com o mesmo zoom;
   - a **vitrine simulada**, com o cartão da busca e das coleções da loja, em duas linhas. O estilo de cada linha é escolhido na hora: as fotos atuais ou um modo e uma paleta;
   - os **custos e tempos** de cada chamada, por rodada e no total, com o tamanho do arquivo e o manifesto, antes e depois do preparo do formulário;
   - a referência do ChatGPT, nas abas da Caneta Angel, se o arquivo for indicado na lista;
   - ao lado, o **protótipo da edição no painel** (`prototipo.html`, seção 5.6), sem IA e sem rede, com os resultados reais de cada produto.
   - **Antes do envio**, cada foto ainda sem chamada aparece para conferência:
     - a imagem exata que iria, com zoom;
     - o que vai (a imagem, o texto e o pedido) e o que não vai (o nome do arquivo, o rótulo e os metadados do original);
     - uma lista do que procurar (dados de clientes, rostos, objetos pessoais, reflexos);
     - a frase de autorização das fotos que faltam.

**O pedido** ([referência da edição](https://developers.openai.com/api/reference/resources/images/methods/edit)):
- `POST /v1/images/edits` em JSON;
- modelo `gpt-image-2.6-sunburst`, que a OpenAI indica para edições precisas;
- a foto vai como data URL, então não há nome de arquivo;
- `size` 1024×1024, `quality` high, `output_format` png, `n` 1 e `store: false`;
- sem identificador de segurança e sem nenhum dado do produto.

**Variantes, uma lista fechada:**

| Variante | O que é | Quando |
|---|---|---|
| `padrao` | 1024×1024, alta qualidade | Primeira rodada: uma geração por foto |
| `complexidade-baixa` | A mesma, com `complexity: low`. A OpenAI avisa que a complexidade alta (o padrão) "can … introduce unwanted changes" | Se a fidelidade falhar |
| `1536x1536` | 1536×1536, alta qualidade | Só com benefício concreto sobre o 1024 |

Uma nova geração da mesma foto na mesma variante, para ver a variação, só sai com `--nova`.

**O texto do pedido:**
- [F] O texto do teste da Ana no ChatGPT cita "corrente e pompom", que são da Caneta Angel.
- [I] Numa peça sem esses acessórios, ele pode induzir o modelo a inventá-los, e o resultado falharia pelo pedido, não pelo modelo.
- [R] Usar o texto original só na Caneta Angel, para comparar com o ChatGPT. Nas outras peças, um genérico que troca só a lista do que preservar ("…glitter, transparências e acessórios"). O estilo é idêntico nos dois. A escolha fica na lista das fotos (`texto`) e pode ser mudada pela Ana antes das chamadas.

**As fotos propostas** (conferência visual e autorização da Ana antes de qualquer envio):

| Critério | Foto | O que conferir |
|---|---|---|
| Glitter, transparência e pompom | Caneta Angel, foto 1 (1848×4000) | É a mesma do teste no ChatGPT |
| Detalhes finos | Caneta Avião, foto 1 (720×1280) | Teste de estresse: a peça ocupa ~4% da foto |
| Nome ou texto personalizado | Letra Nome, foto 1 (1848×4000) | Se o nome é de cliente. Se for, trocar de foto ou fotografar uma peça com nome fictício |
| Transparência e reflexos complexos | Placa personalizada, foto 3 (1848×4000) | O mesmo cuidado com o nome |

**O que seria enviado à OpenAI:**
- as fotos preparadas, sem metadados, como data URL;
- o texto do pedido e os parâmetros técnicos;
- dados que vão de qualquer forma: a conta, a chave e o IP deste computador.

Não vão: nomes de arquivo, rótulos, nomes de produto, preços, dados de clientes, outras fotos nem o resultado do ChatGPT. [F] As fotos do catálogo já são públicas na loja, porque o armazenamento das imagens é público.

**Retenção pelo provedor** ([dados na API](https://developers.openai.com/api/docs/guides/your-data)) [F]:
- **`store: false` não equivale a nenhuma retenção.** O pedido desliga as "edições salvas" (num pedido em JSON, quando o projeto tem o recurso, a OpenAI guarda a edição por 30 dias por padrão). Mesmo assim, ficam:
  - os registros de monitoramento de abuso, por até 30 dias, em toda a API;
  - a verificação de abuso sexual infantil nas imagens, que retém para revisão manual o que o classificador apontar, mesmo com retenção zero.
- Os dados da API não treinam modelos, salvo adesão explícita.
- A retenção zero (ZDR) cobre o 2.6 nas edições, mas só em projetos habilitados pela OpenAI. [I] Não é o caso de uma conta nova.

**Custo e teto:**
- **Preços** [F, 2026-12-27]: imagem de entrada a US$ 8, texto a US$ 5 e saída a US$ 30 por milhão de tokens. Na saída de 1024×1024 em alta qualidade, são 1.756 tokens, ou US$ 0,053.
- **O que não é publicado** [F]: quantos tokens custa a foto de entrada no 2.6 (só aparece no `usage` da resposta), a saída acima de 1024 e se pedidos com erro são cobrados.
- **A estimativa conservadora da próxima chamada:**
  - saída: o número publicado vezes 2 (escalado pela área no 1536);
  - foto: 10.000 tokens, ou 1,5 vez o maior já medido;
  - texto: 1.000 tokens, ou 1,5 vez o maior já medido.
  - Dá US$ 0,19 no 1024 e US$ 0,32 no 1536. As 13 chamadas no pior caso somam US$ 2,61, dentro do teto.
- **A regra do teto:** a chamada é gravada como reservada antes do envio, e só sai se o comprometido somado à estimativa dela couber em US$ 3. O comprometido é o custo real das concluídas mais o pior caso das demais.
- **O recálculo depois da primeira chamada real:**
  - a primeira chamada real de cada variante vai sozinha; o script recusa mais de uma foto antes dela;
  - com o `usage` medido, a estimativa da próxima passa a 1,5 vez o maior valor medido, sem baixar das premissas;
  - o custo real é conferido antes das seguintes;
  - se o custo real de uma chamada passar do valor reservado, o script guarda o resultado e para, porque a premissa falhou.
- **As chamadas sem confirmação:**
  - tempo esgotado ou conexão caída depois do envio ficam incertas e pesam o pior caso;
  - um erro do provedor fica como recusa e também pesa o pior caso;
  - uma execução interrompida deixa a chamada reservada, que pesa o pior caso;
  - só a credencial recusada (401/403) [I] e a conexão que nem foi feita não pesam;
  - o script para na primeira falha, sem nova tentativa automática;
  - uma trava impede duas execuções ao mesmo tempo.
- **O controle que vale é o do script, que é preventivo.** Os controles da OpenAI são uma segunda camada e **não garantem um teto absoluto** [F]:
  - os créditos pré-pagos ficam sem recarga automática (mínimo de US$ 5). A OpenAI avisa que o acesso pode não parar na hora em que eles acabam: o uso processado nesse intervalo vira saldo negativo, descontado da compra seguinte ("Do not rely on the prepaid balance as an instantaneous spending cutoff");
  - o limite rígido do projeto fica em US$ 3. O bloqueio também não é instantâneo ("recorded spend can slightly exceed the configured amount"). Além disso, o limite é mensal, e o teto do script vale para a prova inteira.
- **Custo previsto:** em torno de US$ 1 a 1,50, se as 13 chamadas forem usadas. **Medido:** US$ 0,061 a 0,066 por geração; as 11 feitas somam US$ 0,7140.

**Limitações:**
- [F] A documentação não diz qual modelo o ChatGPT usa. Lá, um modelo de conversa pode reescrever o pedido; na rota de edição, o texto vai direto. [I] O resultado do teste no ChatGPT pode não se repetir. A galeria mostra o resultado dele ao lado, na linha da Caneta Angel, quando o arquivo é indicado na lista. Ele não está salvo neste computador.
- [F] "Details can still change." Uma foto pequena agrava o risco: [I] o modelo precisa reconstruir o detalhe que não está na foto. Se a Caneta Avião falhar por isso, a solução é uma foto melhor, não um modelo melhor.
- [I] "Cenário minimalista e elegante" pode variar de produto para produto. A linha de consistência mostra isso.
- [F] A documentação não trata de personagens licenciados. O teste da Ana no ChatGPT passou, mas o filtro da API pode recusar. [L] O uso comercial de personagens licenciados é uma questão que já existe no catálogo, não criada pela IA.
- O teste no ChatGPT segue as regras do ChatGPT: [I] as conversas podem ser usadas em treino, conforme os controles de dados da conta. A API tem as regras acima.

**Critérios da avaliação (qualitativa, pela Ana, na galeria):**
- qualidade fotográfica e aparência profissional;
- consistência estética entre produtos;
- **fidelidade** das cores, formas e proporções, dos textos e desenhos e das transparências, reflexos e sombras;
- nenhum elemento inventado ou removido;
- custo por imagem e tempo.

A fidelidade é eliminatória.

### 5.3 Avaliação crítica do escopo revisado (2026-12-28)

**Conclusão [R]:** o escopo revisado é adequado. A forma recomendada tem três partes:
- uma única integração com a API;
- instruções montadas a partir de blocos predefinidos, com o mesmo bloco de fidelidade em todos os modos;
- Estúdio e off-white marcados por padrão.

A integração pode nascer com os três modos no código, mas cada modo e cada paleta só aparece na tela depois de validado. Os pontos abaixo justificam essas escolhas.

1. **Mais modos não custam mais por geração, mas custam em outros lugares.**
   - [F] O custo de uma geração depende do tamanho da foto de entrada, do texto e da saída, não do modo. Medido: US$ 0,061 a 0,065. Um texto maior acrescenta cerca de US$ 0,001 a cada 200 tokens.
   - [I] O que encarece:
     - **a validação:** cada modo e cada paleta precisa de chamadas próprias (seção 5.5);
     - **a exploração:** com mais escolhas, a administração tende a gerar mais vezes a mesma foto, o que a cota precisa acompanhar;
     - **a manutenção:** são 9 combinações (A, B×4 e C×4). Cada troca de modelo ou de texto pede uma nova conferência, de cerca de US$ 0,60 se for completa.
2. **As paletas coloridas mudam a cor percebida das peças transparentes.** [I] O pedido diz "nas partes transparentes, mostre o novo fundo", e a rodada inicial validou isso com o off-white. Com o rosa ou o lavanda, a resina transparente vai parecer rosada ou lilás. Fisicamente está certo, mas pode confundir o cliente sobre a cor da peça. A avaliação complementar testa uma paleta colorida numa peça transparente.
3. **O modo A não é um filtro.**
   - [F] O modelo redesenha a imagem inteira, inclusive a peça, também quando o pedido é "manter o cenário". O risco de fidelidade é o mesmo dos outros modos.
   - [I] Ele pode ser mais difícil de notar: numa cena conhecida, uma mudança sutil passa despercebida.
   - [F/I] As fotos do catálogo são verticais, e a saída é quadrada. Manter o cenário e mudar a proporção obriga o modelo a cortar ou a estender a cena. Estender é inventar cenário.
   - [F] A OpenAI diz que a complexidade alta (o padrão) pode introduzir mudanças indesejadas, sem custo extra para baixar. [R] Se A falhar na fidelidade, testar `complexity: low` antes de descartar o modo.
4. **No modo C, um enfeite pode parecer parte do produto.** [I] Uma corrente, uma letra ou um pingente ao lado de um chaveiro pode ser lido como incluído na compra. [R] O texto do modo C proíbe objetos parecidos com os do catálogo e objetos que toquem a peça. Os elementos ficam fora de foco e afastados dela, num vocabulário curto, que a Ana escolhe. O C também varia mais de produto para produto.
5. **Paletas diferentes em cada produto tiram a uniformidade da vitrine.** [I] [R] O off-white como padrão e uma frase de orientação no diálogo ("Para uma vitrine uniforme, use a mesma paleta nos produtos da coleção"). Estilos por categoria continuam fora do escopo.
6. **Editar uma imagem já editada acumula desvios.** [I] [R] A edição parte sempre de uma foto real: o botão não aparece nas imagens geradas.
7. **Alternativa considerada:** um ajuste local, sem IA, para o modo A, que não custa nada e não redesenha a peça. [F] A Ana já avaliou o tratamento local como amador (2026-12-27, seção 5.1). [R] Não substitui o A generativo. Volta como ferramenta auxiliar só se o A falhar.

### 5.4 A integração ao painel (proposta técnica, sem implementação)

**O caminho de uma geração:**
1. **No navegador**, o formulário prepara a foto escolhida, se precisar, e a envia com o modo, a paleta, as instruções adicionais, se houver (seção 5.8), e uma chave de idempotência.
2. **No servidor**, a ação:
   - confere a administração (`requireAdmin`, aal2), o interruptor e a foto;
   - reserva a chamada na cota, no banco;
   - chama a OpenAI (`/v1/images/edits`);
   - registra a conclusão e devolve a imagem.
3. **De volta no navegador**, a imagem entra no formulário como prévia nova, ainda não salva. O salvamento segue o fluxo atual: a conferência, o envio ao Storage, o `salvar_produto` e a limpeza dos órfãos.

**As peças:**

| Peça | Onde | O que faz |
|---|---|---|
| Presets | `src/lib/ia/fotos/presets.ts` (puro, com testes) | Os modos, as paletas, `montarInstrucao(modo, paleta)` e uma versão dos presets. A instrução é montada por blocos: abertura, cena (modo e paleta), o bloco comum de fidelidade e as restrições do modo. Cada modo e cada paleta tem o estado "validado"; a tela só mostra os validados |
| Configuração | `src/server/ia/configuracao.ts` (só no servidor) | **Implementado (seção 5.9):** `IA_FOTOS` = `openai` ou `simulado` liga e diz o provedor; a chave sozinha não liga nada; a trava `CHAMADAS_REAIS` no código bloqueia as chamadas reais até a etapa 8. Desenho original: o interruptor `IA_FOTOS` (só `1` liga; ausente ou outro valor, desligado), a `OPENAI_API_KEY` e o provedor (`simulado` nos testes, na CI e no desenvolvimento sem chave). Lidos em tempo de execução, sem o prefixo `NEXT_PUBLIC_` (a lição do HIG-20) |
| Provedor da OpenAI | `src/server/ia/openai-imagens.ts` | O cliente da prova de conceito, que já foi testado contra o servidor falso: `fetch`, sem dependência nova e sem nova tentativa automática. O endereço é fixo, o redirecionamento é recusado, o tempo limite é de 240 s, e as mensagens de erro saem sem o pedaço da chave |
| Provedor simulado | `src/server/ia/simulado.ts` | Sem rede: uma imagem de teste e um uso plausível |
| Registro e cota | Migration nova: tabela `ia_chamadas`, funções `ia_reservar` e `ia_concluir` | A regra do teto da prova de conceito, no banco, sob trava (abaixo) |
| Ação | **Implementado como rota** (`/api/admin/ia/fotos`, seção 5.9: as Server Actions saem uma de cada vez por cliente). Desenho original: Server Action `editarFotoComIA` | Faz a ordem acima. O `maxDuration` vai na página do produto [F: no Next 16, as Server Actions seguem o da página]; o padrão e o máximo da Vercel Hobby já são de 300 s [F] |
| Tela | O diálogo do formulário do produto | A experiência do protótipo, com os componentes do painel |

**O pedido, fixo** (a administração não vê):
- `gpt-image-2.6-sunburst`, 1024×1024, `quality` high, `n` 1 e `store: false`;
- **saída em WebP 90** (`output_format: "webp"`, `output_compression: 90`). [F] Na avaliação complementar: de 53 KB a 231 KB, com o manifesto C2PA e o mesmo custo do PNG (seção 5.5);
- sem `input_fidelity` [F: é legado, e a OpenAI manda omitir a partir do GPT Image 2];
- sem máscara [F: no GPT Image, a máscara é só orientação];
- `complexity` no padrão.

**Segurança:**
- **Só a administração verificada:** `requireAdmin`, com a sessão aal2 confirmada no banco (SEC-18), antes de qualquer outra coisa [F].
- **A chave só no servidor:**
  - num módulo que o navegador não importa;
  - nunca registrada;
  - fora das mensagens de erro.
- **Na Vercel, a chave e o interruptor ficam só no ambiente Production.** [F] As prévias usam o banco de produção. Com a chave nelas, qualquer ramo publicado poderia gastar. Nas prévias, a ferramenta fica desligada.
- **Na OpenAI, um projeto próprio de produção,** com a chave restrita a `/v1/images`, só o modelo liberado e um limite mensal rígido. Como na prova, esses controles são a segunda camada.
- **O que vai para a OpenAI:** só a foto (preparada, sem metadados) e a instrução, com as instruções adicionais escritas pela administração, se houver. Não vão o nome, o preço, o nome do arquivo nem dados de clientes. As instruções adicionais são validadas e normalizadas no servidor e entram só no texto do pedido (seção 5.8).

**Custos, cota e chamadas duplicadas** (a regra da prova, no banco):
- **O registro `ia_chamadas`:** uma linha por chamada, com:
  - a ferramenta, a conta e o produto;
  - os parâmetros: o modo, a paleta, a versão dos presets, o modelo e se houve instruções adicionais (`com_instrucoes`, sem o texto, seção 5.8);
  - o estado: reservada, concluída, recusada, incerta ou sem cobrança;
  - o custo reservado e o real, o uso em tokens, o id do pedido, o código de erro e as datas.

  Não guarda imagens, o texto do pedido nem dados pessoais. Sem instruções adicionais, a versão dos presets basta para reconstruir o texto; com elas, só fica registrado que houve instruções. Guarda a impressão digital (SHA-256) do resultado, para reconhecer a imagem ao salvar (seção 5.7, ponto 4). Só as duas funções escrevem nele, e só o servidor as executa (seção 5.7, ponto 2).
- **`ia_reservar`** (só pelo servidor, depois do `requireAdmin`, e sob `pg_advisory_xact_lock`):
  - **uma geração por vez na loja:** recusa se houver outra reservada há menos de 10 min. Isso também cobre duas abas e o clique duplo;
  - **a chave de idempotência é única:** o mesmo pedido não sai duas vezes;
  - **expiração:** uma reserva com mais de 10 min (acima dos 300 s da função) vira incerta e passa a contar pelo pior caso;
  - **cota mensal:** recusa se o comprometido do mês, somado à reserva nova, passar da cota em dólares ou do número de gerações. O comprometido é o custo real das concluídas mais o reservado das demais, sem as que não tiveram cobrança.
- **`ia_concluir`:**
  - só a conta que reservou, e só de "reservada" para um estado final;
  - grava o uso, o custo real (pelos preços versionados no código) e a impressão digital do resultado. A cobrança oficial é a do painel da OpenAI;
  - um custo real acima da reserva fica gravado, e a próxima reserva é recusada até a revisão (seção 5.7, ponto 1).
- **Valores propostos** [R]:
  - reserva fixa de US$ 0,12 por geração (era US$ 0,10; revista na implementação, seção 5.9, com as instruções no pior caso). O medido foi de US$ 0,061 a 0,066. A justificativa e o que garante a premissa estão na seção 5.7, ponto 1;
  - cota mensal de **US$ 3 e 40 gerações**. A Ana confirma os números na implementação;
  - o diálogo mostra as gerações disponíveis: um número só para os dois limites (seção 5.7, ponto 5).
- **Sem nova tentativa automática:**
  - "Gerar outra" é um clique novo e conta na cota;
  - o botão fica desabilitado durante a geração.
- **SDK oficial ou `fetch`:** o desenho anterior previa o SDK.
  - [I] O SDK da OpenAI repete sozinho alguns pedidos que falham (conexão, tempo esgotado e alguns erros), o que pode cobrar duas vezes por uma geração. Isso precisa ser conferido na implementação.
  - [R] Portar o cliente da prova, que tem cerca de 60 linhas e não traz dependência nova. Se o SDK for preferido, só com `maxRetries: 0`.

**Falhas e interrupções:**

| Situação | Na tela | Na cota |
|---|---|---|
| Cota esgotada, outra geração em andamento ou ferramenta desligada | A mensagem; nada é enviado | Não conta |
| Credencial recusada (401/403) | "A edição com IA está indisponível; a configuração precisa de revisão" | Não conta [I] |
| Recusa do provedor (filtro ou pedido inválido) | "A OpenAI recusou esta foto". Com instruções adicionais, "A OpenAI recusou o pedido", com a sugestão de reformular ou apagar o texto | Conta pelo pior caso: a cobrança de erros não é documentada |
| Tempo esgotado ou conexão caída | "Sem resposta: a geração pode ter sido cobrada" | Conta pelo pior caso |
| A aba fechada durante a geração | O diálogo avisa antes de fechar | [I] A função continua e conclui; o resultado se perde, e a geração conta |
| A função cai antes de concluir | — | A reserva vira incerta depois de 10 min |

**As imagens: a entrada, o resultado e o Storage:**
- **A entrada:**
  - uma foto nova do formulário já vem preparada pelo P1: até 2.000 px, WebP e sem metadados [F];
  - uma foto já salva é baixada pelo navegador, do bucket público, e preparada do mesmo jeito;
  - o servidor confere o tipo pelos bytes e o tamanho, de até 3 MB (`conferirImagem`, a função de hoje), dentro do `bodySizeLimit` de 4 MB [F].
- **O resultado:**
  - volta na resposta da ação [I: em WebP, centenas de KB; mesmo um PNG de 1,6 MB caberia nos 4,5 MB de resposta da Vercel, F];
  - entra no formulário como prévia nova, marcada "IA · ainda não salva", ao lado da original;
  - não passa de novo pelo preparo, que regravaria a imagem e apagaria o manifesto C2PA. [R] Manter o manifesto: ele identifica a edição por IA e não traz dado pessoal.
- **Nada vai ao Storage antes do salvamento.** Um resultado descartado, ou aceito e não salvo, nunca é gravado. O salvamento usa o caminho de hoje (o formulário já trata assim os arquivos novos [F]):
  - a conferência, o limite de 3,5 MB por gravação e o envio;
  - o `salvar_produto`;
  - a limpeza dos órfãos.

  Não há limpeza nova a construir. A contrapartida é que uma interrupção perde o resultado, de uns US$ 0,07 [R: aceitável]. Guardar o resultado numa área temporária exigiria um bucket privado e uma limpeza própria, e fica para quando houver necessidade.
- **A original fica:**
  - a ferramenta nunca remove nem troca uma imagem;
  - a administração decide a ordem (a capa) e pode remover imagens pelo formulário, como hoje [I: a leitura da regra "o produto original deve permanecer preservado"];
  - o servidor grava o arquivo gerado com o prefixo `ia-` no nome quando a impressão digital confirma a geração (seção 5.7, ponto 4). O painel o reconhece por isso e não oferece uma edição sobre outra.
- **Storage:** o plano Free tem 1 GB [F], e cada resultado aprovado ocupa centenas de KB [I].

**A procedência, da OpenAI à loja** (o manifesto C2PA que identifica a imagem como gerada por IA):

| Etapa | O manifesto | Base |
|---|---|---|
| A resposta da OpenAI | Presente nos 11 resultados, PNG e WebP, citando a OpenAI | [F] conferido na prova (`procedencia`) |
| O preparo do formulário (`prepararImagem`) | **Apagado** nos 11, porque o preparo regrava a imagem no canvas | [F] conferido na prova, no mesmo preparo do painel |
| A imagem gerada, do jeito proposto | Preservado: o resultado entra no formulário como arquivo, sem passar pelo preparo | [R] |
| O envio ao Storage (`enviarImagens`) | Preservado: o servidor confere o tipo e o tamanho e envia os bytes como estão | [F] `src/server/catalogo/imagens.ts` |
| A loja | O arquivo do Storage mantém o manifesto, mas a loja mostra versões otimizadas pelo `next/image` (AVIF ou WebP). O otimizador do Next regrava sem os metadados; na Vercel, a otimização é da própria Vercel | [F] `node_modules/next/dist/server/image-optimizer/sharp.js`, sem `withMetadata`; [I] na Vercel |

- [R] **Reconhecer a imagem no servidor, ao salvar,** pela impressão digital gravada na geração, e não pelo nome que vem do navegador (seção 5.7, ponto 4). A leitura dos blocos do manifesto (a função `procedenciaNaImagem` da prova, sem dependência nova) confirma e cobre um arquivo gerado que volte por outro caminho. Validar a assinatura pediria uma biblioteca própria (C2PA), sem necessidade concreta agora.
- [R] **O registro `ia_chamadas`** guarda que a geração aconteceu, com os parâmetros. É a procedência do lado do painel, mesmo que o manifesto se perca numa cópia.
- [L] Um aviso visível ao cliente de que a foto foi editada com IA é outra decisão, de produto e jurídica. O Código de Defesa do Consumidor exige que a apresentação do produto seja correta e não enganosa; a exigência de fidelidade da ferramenta existe para isso. Não conheço uma norma em vigor que obrigue o aviso em fotos de produto; o assunto pede confirmação antes da publicação.

**Os ambientes:**
- **Desenvolvimento local:** o provedor simulado por padrão. Uma chamada real só com a chave e o interruptor explícitos no `.env.local`.
- **Prévias da Vercel:** a ferramenta desligada, sem a chave e sem o interruptor. [F] As prévias usam o banco de produção. Desde 2026-12-30, o código também as desliga, seja qual for a configuração (§5.9, revisão independente).
- **Produção:** o interruptor e a chave, só no ambiente Production.
- **CI e testes:** o provedor simulado e o servidor falso; a chave nunca existe ali.

**As versões da sessão e as chamadas concorrentes:**
- as versões ficam só na memória da janela, com o limite de 8, e são liberadas ao descartar e ao fechar (seção 5.6). Nada vai ao Storage nem ao banco antes de salvar;
- a janela permite uma geração por vez (o botão fica desabilitado enquanto gera). A trava de `ia_reservar` cobre duas abas, duas contas e o clique duplo, e a chave de idempotência cobre o reenvio do mesmo pedido.

**Testes e CI:**
- **Presets (unidade):**
  - toda combinação leva o bloco de fidelidade;
  - o A não aceita paleta;
  - a cena do B com off-white é a mesma da rodada inicial (os blocos de proteção são os da avaliação complementar, seção 5.7);
  - as instruções adicionais: o campo vazio não muda o texto, e o resto está na seção 5.8.
- **Registro e cota** (testes do banco, em `supabase/tests/`):
  - a reserva e uma geração por vez;
  - a cota em dólares e em número;
  - a idempotência e a expiração;
  - só a própria conta conclui;
  - a reserva cobre o pior caso calculado, e um custo acima dela trava a próxima;
  - `anon` e `authenticated` não leem nem gravam o registro e não executam as funções; a administração é conferida na ação (seção 5.7, ponto 2).
- **Ação:**
  - o provedor simulado;
  - o cliente real contra o servidor falso da OpenAI da prova: o pedido, os erros, o tempo esgotado e a chave fora das mensagens;
  - ao salvar, só o arquivo idêntico a uma geração concluída, ou com o manifesto da OpenAI, recebe o `ia-`.
- **Tela:** o fluxo do protótipo, de ponta a ponta, com o simulado.
- **A CI nunca tem a chave:** sem o interruptor e a chave, nada sai.

**O que se compartilha com a sugestão de descrições, sem abstração prematura:**
- **Agora:**
  - o registro `ia_chamadas` e as funções de reserva e conclusão, com a coluna `ferramenta` e uma cota para cada ferramenta;
  - o módulo de configuração, com um interruptor por ferramenta e as chaves só no servidor;
  - os estados das chamadas;
  - o padrão de testes: o simulado e o servidor falso.
- **Depois:** o cliente do provedor, os presets e a tela. Edição de imagem e geração de texto são APIs diferentes, e o provedor do texto ainda não foi escolhido. Uma interface comum de provedor só vale quando a segunda ferramenta existir e mostrar o que de fato se repete.

**Ordem:** a sequência da seção 5.7, decidida pela Ana em 2026-12-28.

No lançamento, aparecem os modos e as paletas aprovados na avaliação representativa da Ana (seção 5.7). Um modo ou uma paleta com problema relevante fica desativado (o estado "validado" dos presets) até a correção.

### 5.5 Avaliação complementar dos modos e paletas (executada em 2026-12-28)

**Autorização da Ana (2026-12-28):** sete chamadas com as quatro fotos já autorizadas, dentro do teto acumulado de US$ 3 e 13 chamadas, com saída em WebP. A distribuição é a dela, para cobrir produtos com características diferentes (transparência, glitter, detalhes finos e acessórios). Ela confirmou tecido de linho, papel texturizado e pequenas flores secas como referências **opcionais** do modo C: nenhuma é obrigatória, e elas não precisam aparecer juntas.

**Avaliação da distribuição** [R: adequada]:
- [F] Cada paleta nova cai num produto que já tem o estúdio com off-white da rodada inicial. A comparação de cada paleta é, portanto, com a mesma peça.
- [F] A peça transparente (Placa) recebe a paleta colorida duas vezes, no B e no C: é o teste do ponto 2 da seção 5.3.
- [I] Limitação: cada paleta foi testada numa peça só, e o rosa e o branco não foram testados numa peça transparente.
- [F] Uma diferença de texto: as gerações novas da Caneta Angel usam o preset genérico, como a integração usaria. O estúdio com off-white da rodada inicial usou o texto do ChatGPT, que cita "corrente e pompom". A comparação do rosa com o off-white na Angel muda, então, um pouco mais que a paleta.

**O plano executado** (`PLANO_COMPLEMENTAR` em `poc/imagens-ia/nucleo.mjs`; cada item vai uma vez, e o primeiro foi sozinho):

| Item | # | Produto | Modo · paleta | Tempo | Tokens: imagem / texto / saída | Custo real | Arquivo |
|---|---|---|---|---|---|---|---|
| 1 | 5 | Caneta Angel | Aprimorar original | 41,3 s | 1.482 / 276 / 1.756 | US$ 0,0659 | WebP, 185 KB |
| 2 | 6 | Letra Nome | Aprimorar original | 37,2 s | 1.482 / 276 / 1.756 | US$ 0,0659 | WebP, 231 KB |
| 3 | 7 | Caneta Avião | Estúdio · Branco neutro | 25,5 s | 920 / 238 / 1.756 | US$ 0,0612 | WebP, 53 KB |
| 4 | 8 | Caneta Angel | Estúdio · Rosa suave | 32,0 s | 1.482 / 240 / 1.756 | US$ 0,0657 | WebP, 167 KB |
| 5 | 9 | Placa personalizada | Estúdio · Lavanda | 32,7 s | 1.482 / 241 / 1.756 | US$ 0,0657 | WebP, 130 KB |
| 6 | 10 | Caneta Angel | Decorativo · Off-white quente | 30,9 s | 1.482 / 373 / 1.756 | US$ 0,0664 | WebP, 181 KB |
| 7 | 11 | Placa personalizada | Decorativo · Lavanda | 35,2 s | 1.482 / 370 / 1.756 | US$ 0,0664 | WebP, 179 KB |
| | | | **Total** | média 33,5 s | | **US$ 0,4573** | |

**A prova inteira:** 11 de 13 chamadas, US$ 0,7140 de US$ 3 [F, registro local]. Nenhuma falha, recusa ou chamada incerta.

**O que os números mostram** [F]:
- **O formato não muda o custo:** a saída teve os mesmos 1.756 tokens em PNG e em WebP.
- **O texto maior custa centavos de centavo:** os presets têm de 238 a 373 tokens, contra 148 a 152 da rodada inicial, o que acrescenta de US$ 0,0004 a 0,0011 por geração.
- **O WebP é de 7 a 22 vezes menor que o PNG:** de 53 KB a 231 KB, contra 1,15 MB a 1,6 MB. Cerca de 23 KB de cada arquivo são o manifesto C2PA.
- **O manifesto está nos 11 resultados**, PNG e WebP, e cita a OpenAI.
- **O WebP da OpenAI vem no formato simples:** um bloco VP8 com o bloco C2PA anexado, sem o cabeçalho estendido (VP8X). O Chromium o abre normalmente, e o servidor do painel o aceita (`tipoPelosBytes`). [I] Uma ferramenta mais estrita pode recusar o arquivo ou descartar o bloco.
- **Nenhuma das 15 imagens tem transparência real** (as quatro enviadas e os 11 resultados), conferido pixel a pixel. As enviadas têm canal alfa no arquivo, porque o canvas do Chrome o grava, mas todos os pixels são opacos.
- **O tempo:** de 25 s a 41 s; o aprimorar foi o mais lento.

**Os presets** (o texto exato de cada geração está na galeria, em "Instrução enviada"). A instrução é montada por blocos, nesta ordem:
1. **Abertura:** "Melhore esta foto…" no A; "Transforme esta foto…" no B e no C; sempre "…em formato quadrado".
2. **Cena:**
   - **A:** mantém o cenário, a superfície e os objetos. Melhora a luz, a exposição e a nitidez, suaviza sombras duras e retira pequenas distrações **do cenário**. A luz é corrigida "só para mostrar as cores como elas são". A peça vai ao centro do quadrado, e para isso o cenário pode ser recortado ou estendido discretamente, nunca a peça;
   - **B:** a superfície da paleta, cenário minimalista, luz difusa e sombra natural (a cena validada);
   - **C:** a superfície da paleta e "um ou dois elementos decorativos discretos, como tecido de linho, papel texturizado ou pequenas flores secas, escolhidos conforme combinem com a peça; não é preciso usar todos". Eles ficam ao fundo ou nas bordas, afastados da peça e um pouco fora de foco.
3. **A paleta só no cenário** (B e C): "A cor da paleta vale só para o cenário: a peça mantém exatamente as cores reais."
4. **Fidelidade** (todos, o mesmo bloco): formato, proporções, cores, materiais, desenhos, textos, glitter, transparências, reflexos, acessórios e a quantidade de elementos. "A luz pode melhorar, mas as cores reais da peça não podem mudar."
5. **Transparência:** no B e no C, "deixe ver o novo fundo, sem tingir a peça: a transparência mantém a cor e a clareza da foto"; no A, "mantenha o que aparece através delas".
6. **Restrições** (todos): não adicionar, remover, completar nem redesenhar nenhum elemento da peça, e não inventar a parte cortada.
7. **Restrições do modo:** no A, nenhum objeto novo; no C, nada parecido com produtos (canetas, chaveiros, letras, placas, pingentes, correntes) e nada que toque a peça ou pareça acompanhá-la na compra.
8. **Prioridade** (todos): "Se a estética e a fidelidade entrarem em conflito, fique com a fidelidade: esta imagem vai representar a peça à venda."

**Os ajustes feitos às diretrizes, com o motivo:**
- **O A não retira mais "reflexos indesejados".** [F] O texto proposto antes pedia isso, e o bloco de fidelidade manda preservar os reflexos. Os dois juntos dariam ao modelo uma ordem contraditória sobre a peça. A limpeza ficou restrita ao cenário.
- **No A, o quadrado obriga a recortar ou estender o cenário.** [F] As fotos são verticais (até 924×2000). [I] Para manter a peça inteira no quadrado, o modelo precisa estender o cenário dos lados, o que é inventar cenário (não a peça). A instrução permite isso de forma explícita e proíbe na peça. Se a Ana achar o cenário estendido inaceitável, a alternativa é o A só com recorte, o que pode cortar peças compridas. [F] A loja já recorta as fotos verticais ao centro do quadrado (`object-cover`).
- **"A paleta vale para o cenário, não para a peça" e "mostre o novo fundo nas partes transparentes" puxam em sentidos opostos.** [I] Numa resina transparente sobre o lavanda, um pouco de lilás através dela é físico. A instrução pede que a transparência mantenha a cor e a clareza da foto. É a Ana quem julga, a 100%, na Placa (B e C com lavanda).

**Pendente, e da Ana:** a qualidade visual e a fidelidade de cada uma das sete imagens, com os critérios de aceitação da seção 5.7, e quais modos e paletas aparecem no painel. A galeria mostra as sete no mapa das gerações (com as combinações não geradas marcadas), por produto (em abas e todas juntas) e na vitrine.

### 5.6 O editor no painel: experiência e layout (protótipo, segunda versão)

O protótipo (`prototipo.html`, ao lado da galeria) foi refeito com as melhorias pedidas pela Ana em 2026-12-28. Ele usa os tokens, as fontes e os padrões dos componentes do painel, sem IA e sem rede. Na faixa do topo, escolhem-se o produto (as quatro peças da prova, com os resultados reais de cada uma) e a situação a simular. **O layout ainda não está aprovado:** ele é o objeto da revisão da Ana, separado da qualidade das fotos e da fidelidade.

**No formulário:**
- **Miniaturas quadradas**, com o recorte que a loja mostra. Hoje, elas têm 96 px de altura e largura variável (`h-24 w-full object-cover`) [F].
- Um botão **"IA"** sempre visível no canto de cada foto real: funciona também no toque, onde não há passar o mouse.
- As imagens geradas não têm o botão (a edição parte sempre da foto real). Elas levam o selo "IA · nova", e o formulário avisa que ainda não foram salvas.
- **Com o interruptor desligado, o botão não aparece.**

**O editor** (uma janela grande, no padrão do `Dialog` do painel):
- **Cabeçalho:** o título, o produto e a cota do mês, discreta (um medidor e "36 de 40 gerações neste mês"; no celular, "36/40").
- **O palco**, à esquerda:
  - a original e a versão escolhida lado a lado, com o zoom sincronizado (ajustar, 100%, 200%, roda do mouse e arrasto);
  - a imagem inteira, sem corte, sobre uma superfície neutra. O quadriculado só aparece se houver transparência real;
  - a opção **Alternar** mostra uma imagem por vez, no mesmo lugar, o que facilita notar diferenças. No celular, é o único modo.
- **A tira das versões**, embaixo do palco: cada geração da sessão, com o número. Ao lado, as ações da versão escolhida:
  - a conferência ("Conferi a 100%: formato, cores, textos, transparências e acessórios estão fiéis à peça");
  - **Descartar**, com "Desfazer" no aviso;
  - **Adicionar ao produto**, só depois da conferência.
- **A lateral**, à direita:
  - **Estilo:** três cartões inteiramente clicáveis, com um exemplo real de cada modo e o nome ("Aprimorar original", "Fotografia de estúdio", "Cenário decorativo"). Embaixo, uma frase sobre o escolhido;
  - **Fundo:** quatro amostras de cor, só no estúdio e no decorativo;
  - **Instruções adicionais** (seção 5.8): recolhidas por padrão, com o selo "opcional", "em uso" ou "revisar";
  - **Gerar versão**, num rodapé fixo da lateral, com "Usa 1 da cota. Sempre a partir da original · cerca de 30 s".

**O que consome a cota:** só **Gerar** e **Tentar de novo** (depois de uma falha). Comparar, descartar e adicionar não consomem.

**Os estados:**

| Situação | O que a tela faz |
|---|---|
| Nenhuma versão | O palco mostra a original e o convite para gerar |
| Gerando | A versão nova aparece na tira e no palco, com o indicador. O estilo e o fundo ficam travados; as versões anteriores continuam disponíveis para comparar |
| Falha (recusa ou sem resposta) | Um alerta na lateral, com o que aconteceu e que conta na cota. O botão vira "Tentar de novo" |
| Cota esgotada | Gerar fica desabilitado, com "A cota do mês acabou. Renova no dia 1º". As versões já geradas continuam |
| Limite de custo atingido antes do número de gerações | O mesmo, com o motivo: "O limite de custo foi atingido antes das 40 gerações" (seção 5.7, ponto 5) |
| Oito versões na sessão | Gerar fica desabilitado até descartar uma (o limite de memória, abaixo) |
| Instruções em conflito com o estilo ou com a fidelidade | Um aviso embaixo do campo, que não bloqueia. Quando é o caso, um botão troca o estilo (seção 5.8) |
| Instruções acima de 500 caracteres | O contador em vermelho e Gerar desabilitado, com o motivo |
| Versão adicionada | O selo "No produto" na tira e no palco. A imagem entra no formulário logo depois da original, sem mudar a capa |
| Fechar com versões não adicionadas | Confirmação: elas não ficam guardadas em lugar nenhum, e a cota usada não volta |
| Fechar durante a geração | Confirmação: a geração continua e conta na cota, e o resultado se perde |
| Combinação sem resultado real (só no protótipo) | Um quadro na cor da paleta, "Sem exemplo real desta combinação". Não pode ser adicionado |

**As versões da sessão** [R]:
- ficam só na memória da janela, como `Blob` com um endereço `blob:`. Nada vai ao Storage nem ao banco;
- **o limite de 8 versões por sessão** mantém a memória pequena: [I] cerca de 200 KB cada em WebP, menos de 2 MB no total;
- descartar libera o endereço (`URL.revokeObjectURL`) quando o prazo do "Desfazer" acaba. Fechar a janela libera todos, menos os das versões adicionadas, que passam a ser arquivos do formulário;
- recarregar a página perde as versões. É o mesmo comportamento de hoje para uma foto escolhida e não salva.

**Acessibilidade:**
- os cartões de estilo e as amostras são grupos de rádio: setas para navegar e foco visível, sem o rádio nativo;
- a tira é uma lista de opções;
- a confirmação é um `alertdialog`;
- o foco fica preso no editor e volta ao botão de origem, e Esc fecha (pedindo confirmação quando há algo a perder);
- a cota é anunciada quando muda (`aria-live`);
- todas as imagens têm texto alternativo.

**Responsividade** [F, conferida no protótipo pelo DOM e em capturas com imagens sintéticas]:
- **notebook de 1366×768:** palco e lateral lado a lado, cada quadro com cerca de 424×470 px;
- **até 1100 px:** a lateral estreita para 330 px;
- **celular (até 760 px):** o editor ocupa a tela, em uma coluna. A comparação alterna, o botão Gerar fica fixo embaixo, e gerar leva a tela de volta à comparação.

**Na implementação, com os componentes do painel** [R]:

| No protótipo | No painel |
|---|---|
| A janela grande | `DialogContent` (Base UI): o foco preso e devolvido, Esc e a página atrás sem rolagem. O padrão de confirmação da `Janela` |
| Os cartões de estilo e as amostras | `RadioGroup` (Base UI, `src/components/ui/radio-group.tsx`) com o visual de cartão e de amostra. [F] O `ColorSwatch` do painel é um botão com `aria-pressed`, que serve para alternar, não para uma escolha única; o padrão de rádio é o correto aqui |
| Lado a lado e Alternar | `Tabs` do painel, no estilo segmentado |
| A conferência | `Checkbox` do painel |
| Desfazer e os avisos | O `sonner`, já usado no painel |
| A confirmação | `useConfirmacao` |
| Os ícones | `lucide-react` (os mesmos desenhados no protótipo) |

**Decisões que ficam para a implementação:**
- **De onde vêm os exemplos dos cartões.** No protótipo, são resultados reais da prova. No painel, precisam ser imagens fixas. Gravá-las no repositório, que é público, publica fotos derivadas do catálogo; a alternativa é guardá-las no Storage. As fotos do catálogo já são públicas na loja [F].
- **O texto de ajuda do primeiro uso.** No protótipo, é uma linha só, embaixo das miniaturas.

**O que mudou em relação à primeira versão do protótipo:**
- os cartões inteiros e maiores, sem o rádio nativo;
- o fundo só onde se aplica;
- a tira de versões, com descartar e desfazer;
- a superfície neutra no lugar do quadriculado;
- as miniaturas quadradas;
- a cota com medidor, e "Usa 1 da cota" no botão;
- a confirmação ao fechar;
- as fontes e os ícones do painel.

### 5.7 Encerramento das gerações e pontos para a implementação (decisões da Ana, 2026-12-28)

**As decisões:**
- **Gerações encerradas** com as 11 feitas (US$ 0,7140). Nenhuma chamada paga nesta etapa, nem as duas que sobravam no teto. Uma geração nova só com necessidade concreta, benefício relevante e autorização específica.
  - [F] O script da prova recusa a OpenAI de verdade antes de ler a chave (`GERACOES_ENCERRADAS` em `poc/imagens-ia/nucleo.mjs`). O simulado e o servidor falso dos testes continuam funcionando.
  - A avaliação da qualidade e da fidelidade, a validação dos estilos, as melhorias da interface e os testes usam só as imagens existentes ou imagens fictícias.
- **Avaliação representativa:** os três modos e as quatro paletas são avaliados pelas gerações existentes, sem testar todas as combinações. Uma combinação não gerada não conta como validada individualmente. Um modo ou uma paleta com problema relevante é corrigido ou desativado antes de qualquer proposta de teste pago.
- **Aprovação humana de cada imagem gerada**, em qualquer estilo.
- **Critérios de aceitação**, acrescentados à conferência de fidelidade (e à galeria):
  - **no Aprimorar**, a extensão discreta do cenário é aceitável, se não mudar o ambiente de forma significativa nem reconstruir partes da peça;
  - **numa resina transparente**, a cor do novo fundo pode aparecer através dela. A pigmentação e as características do material não podem mudar.
- **Os presets já pedem isso** [F]:
  - o A "pode recortar ou estender discretamente o cenário em volta dela, nunca a peça", "sem mudar o ambiente";
  - o B e o C pedem "deixe ver o novo fundo, sem tingir a peça".
  - [I] O fim do bloco da transparência ("a transparência mantém a cor e a clareza da foto") é mais restritivo que o critério e pode ser lido como "não mostrar o fundo".
  - [R] Manter o texto que foi testado e só trocá-lo se a avaliação da Placa mostrar um problema. Mudar o texto agora tiraria a correspondência entre os presets e as imagens avaliadas.

**O que foi gerado** [F, registro local; o mapa da galeria mostra o mesmo, com as não geradas marcadas]:

| Modo | Paleta | Peças | Texto |
|---|---|---|---|
| Aprimorar original | — | Caneta Angel e Letra Nome | presets de 2026-12-28 |
| Fotografia de estúdio | Off-white quente (o padrão) | as quatro | o da rodada inicial (abaixo) |
| Fotografia de estúdio | Branco neutro | Caneta Avião | presets |
| Fotografia de estúdio | Rosa suave | Caneta Angel | presets |
| Fotografia de estúdio | Lavanda | Placa personalizada | presets |
| Cenário decorativo | Off-white quente | Caneta Angel | presets |
| Cenário decorativo | Lavanda | Placa personalizada | presets |
| Cenário decorativo | Branco neutro | **não gerado** | — |
| Cenário decorativo | Rosa suave | **não gerado** | — |

- **7 das 9 combinações foram geradas.** Com o texto atual, só o Aprimorar foi gerado em duas peças; as outras, em uma. A paleta colorida numa peça transparente só foi gerada com o lavanda, na Placa.
- **O estúdio com off-white, que é o padrão, não foi gerado com o texto atual.**
  - [F] A rodada inicial usou o texto anterior aos presets. A cena é idêntica (o teste de unidade confere).
  - [F] O texto atual acrescenta os blocos de proteção: a paleta só no cenário, os materiais e os reflexos, a transparência sem tingir e a prioridade da fidelidade.
  - [I] Os mesmos blocos foram usados nas outras seis combinações. Fica coberto pela avaliação representativa, sem validação individual.

**A chave da prova** [R]: revogá-la agora no painel da OpenAI e apagar a linha do `.env.local`. Com as gerações encerradas, ela não tem mais uso. A validação com a API real (etapa 8, abaixo) usa uma chave nova, num projeto de produção, só no ambiente Production da Vercel. Até a revogação, a trava do script impede uma chamada por engano.

**Os pontos técnicos para a implementação** (soluções proporcionais ao MVP):

1. **A reserva por geração (a prova reservava US$ 0,19; aqui, US$ 0,10; na implementação, US$ 0,12, seção 5.9).**
   - [F] Os US$ 0,19 eram a estimativa feita antes de qualquer medida: a saída em dobro, 10.000 tokens para a foto e 1.000 para o texto (seção 5.2).
   - [F] Medido nas 11 chamadas:
     - a saída teve sempre os 1.756 tokens publicados (US$ 0,0527);
     - o texto dos presets tem no máximo 373 tokens (US$ 0,0019);
     - a foto, no máximo 1.482 tokens (US$ 0,0119);
     - o maior custo real foi de US$ 0,0664.
   - [I] **A foto tem um limite:** as duas medidas coincidem exatamente com a regra de blocos de 32 px, com limite de 1.536 blocos, que a OpenAI documenta para alguns modelos de visão:
     - 720×1280 dá 23×40 = 920 blocos;
     - 924×2000, reduzida pela regra, dá 26×57 = 1.482 blocos.
   - **O pior caso:**
     - com o limite de blocos, cerca de US$ 0,067;
     - sem ele, a maior entrada que o preparo permite (2.000×2.000 px) daria 63×63 = 3.969 blocos, e o total ficaria em cerca de US$ 0,087;
     - nos dois casos, abaixo dos US$ 0,10;
     - com as instruções adicionais (seção 5.8), até 2.000 tokens de texto a mais (US$ 0,010): cerca de US$ 0,077 com o limite e US$ 0,097 sem ele, ainda abaixo da reserva.
   - **As incertas:** uma chamada sem resposta conta pela reserva inteira, que fica entre 1,3 e 1,5 vez o maior custo possível. A contagem erra para cima, nunca para baixo.
   - **O que garante a premissa** [R]:
     - a reserva fica no código, ao lado dos preços e dos parâmetros fixos (modelo, tamanho e qualidade);
     - um teste de unidade falha se a reserva ficar abaixo do pior caso calculado sem o limite de blocos, com as instruções no tamanho máximo. Mudar o modelo, o tamanho, o limite das instruções ou um preço obriga a rever a reserva;
     - se uma chamada concluída custar mais que a reserva, `ia_concluir` grava o custo real (a cota soma o real), e a próxima reserva é recusada até a revisão, como na prova.
   - **A conferência:** a cobrança oficial continua sendo a do painel da OpenAI. [R] Enquanto o uso for pequeno, comparar o registro com o painel da OpenAI uma vez por mês, à mão. A API de custos exige uma chave de administração e fica para quando houver necessidade.

2. **O registro de chamadas fora do alcance do navegador.**
   - [F] O desenho da seção 5.4 dizia que `ia_reservar` "exige `is_admin()`". No padrão do projeto, as funções que conferem `is_admin()` são liberadas para `authenticated` (por exemplo, `salvar_produto`). Qualquer sessão de administração poderia chamá-las direto pela API do banco. Com `ia_concluir` assim, o navegador poderia informar um custo zero e furar a cota.
   - [R] **Só o servidor**, como já é feito com `imagens_descartadas`:
     - a tabela com RLS ligada, sem nenhuma política, e `REVOKE ALL` para `anon` e `authenticated`;
     - as duas funções com `REVOKE ALL … FROM PUBLIC, anon, authenticated` e `GRANT EXECUTE … TO service_role`;
     - a Server Action confere a administração (`requireAdmin`, aal2) e chama as funções pelo cliente de serviço, passando a conta;
     - o uso e o custo vêm da resposta da OpenAI, lida no servidor. Nada disso vem do navegador;
     - a cota que a tela mostra vem da própria ação, sem leitura direta da tabela.
   - **Testes do banco:** `anon` e `authenticated` não leem, não gravam e não executam as funções (`has_table_privilege`, `has_function_privilege` e tentativas recusadas com 42501).

3. **O WebP da OpenAI no Safari e na loja.**
   - [F] No ImageIO do macOS 27.2.1, os 7 WebP da prova abriram inteiros, em 1024×1024. É o decodificador de imagens do Safari. A decodificação foi completa e conferida só por números.
   - [F] O `sharp` 0.35.6, que o `next/image` usa fora da Vercel, lê os 7 arquivos e os regrava em WebP e AVIF. A cópia sai sem metadados.
   - [I] O Safari, no macOS e no iOS, usa o ImageIO. A Ana pode confirmar abrindo a galeria no Safari: as imagens dela são os arquivos da OpenAI, sem regravação.
   - [I] Na loja publicada, o cliente recebe a cópia regravada pela otimização da Vercel, não o arquivo da OpenAI. O que precisa funcionar é a leitura pelo otimizador, e isso não dá para testar sem publicar.
   - [R] **Manter o arquivo como veio.** [I] Regravar o cabeçalho (acrescentar o VP8X) muda os bytes que o manifesto C2PA cobre e o invalidaria. Se algum ambiente recusar o arquivo, a alternativa é pedir PNG:
     - o mesmo custo;
     - o manifesto num bloco padrão;
     - até 1,6 MB, dentro dos limites do envio (3 MB por arquivo e 3,5 MB por gravação).
   - [R] Na validação mínima com a API real, conferir uma imagem gerada na loja, no Safari e no Chrome.

4. **A procedência, sem depender do nome do arquivo.**
   - [F] O nome no Storage já é dado pelo servidor (`caminhoDoArquivoNovo`, com um UUID), e o nome que vem do navegador não é usado. Um prefixo `ia-` pedido pelo navegador seria só uma declaração dele.
   - [R] **A impressão digital (SHA-256) do resultado** (`node:crypto`, sem dependência nova):
     - **ao concluir a geração,** o servidor grava no `ia_chamadas` o SHA-256 dos bytes que a OpenAI devolveu;
     - **ao salvar o produto,** o servidor calcula o SHA-256 de cada arquivo novo. Se bater com uma geração concluída da mesma conta, o arquivo é gravado como `products/ia-<uuid>.webp`, e o caminho fica registrado na linha da geração;
     - **o manifesto:** bytes iguais garantem que ele continua lá. A leitura dos blocos vira uma confirmação, não a prova;
     - **outro caminho:** um arquivo com o manifesto C2PA da OpenAI e sem geração correspondente (por exemplo, baixado e reenviado) também recebe o `ia-`, pela leitura dos blocos (`procedenciaNaImagem`);
     - **no painel:** a imagem gerada é reconhecida pelo caminho, que agora só o servidor decide. O `ia_chamadas` liga o caminho à geração: o modo, a paleta, os presets, o modelo, a data e a conta.
   - [F] O formato `products/ia-<uuid>.webp` cabe na regra de caminho de `imagens_descartadas` (`^products/[^/?#]+$`). A tabela das imagens do produto não muda.
   - **O limite** [I]: uma imagem gerada e regravada fora do painel perde o manifesto e muda de bytes. Sem uma comparação por semelhança, que não se justifica no MVP, ela fica indistinguível de uma foto comum. A ferramenta é só da administração, e o caminho normal preserva tudo: a versão entra no formulário sem passar pelo preparo.

5. **A cota quando o limite em dólares chega antes do número de gerações.**
   - [I] Com os custos medidos, 40 gerações custam cerca de US$ 2,65, e o número acaba antes dos US$ 3. O dólar só chega antes:
     - com muitas chamadas incertas, contadas a US$ 0,10: umas 11 das 40;
     - ou com uma mudança de preço.
   - [R] **Um número só na tela:**
     - o servidor calcula as gerações disponíveis como o que sobra do número, enquanto os dólares cobrirem mais uma reserva; quando não cobrem, zero, com o motivo. (Corrigido na implementação, seção 5.9: a divisão do que sobra em dólares pela reserva, do desenho inicial, mostraria 22 de 40 depois de 4 gerações.);
     - a tela mostra "N de 40 gerações neste mês";
     - no zero, aparece a mesma mensagem de cota esgotada, com o motivo numa frase: "O limite de custo foi atingido antes das 40 gerações. Renova no dia 1º.";
     - o protótipo simula esse estado ("limite de custo atingido").
   - `ia_reservar` continua recusando pelos dois limites, sob a trava; a tela só mostra o resultado.
   - **O limite do projeto na OpenAI** (a segunda camada), se for atingido antes: a OpenAI recusa o pedido, a tela mostra "indisponível", e a reserva vira "sem cobrança". [I] O código de erro precisa ser conferido na implementação, com o servidor falso.

**A sequência das próximas etapas** (a da Ana, com dois detalhes explícitos [R]):
1. A avaliação das imagens já geradas, pela Ana: a qualidade visual e a fidelidade, com os critérios acima.
2. A aprovação e os eventuais ajustes da interface, no protótipo, sem chamadas.
3. A consolidação dos requisitos e da arquitetura (esta seção, a 5.4 e a 5.8, com os modos e as paletas aprovados).
4. A implementação local, com o provedor simulado.
5. Os testes funcionais, de integração e de segurança, sem chamadas pagas.
6. A revisão do PR.
7. A publicação, com autorização específica. **A ferramenta sai desligada**, sem a chave e sem o interruptor na Vercel, e a migration do registro vai à produção com a própria autorização. Sem isso, a primeira chamada real aconteceria antes da validação. ✅ **Feita em 2026-12-30**, com a ferramenta desligada (seção 5.9, registro da publicação).
8. A validação mínima com a API real, com autorização específica:
   - **requisito (decisão da Ana, 2026-12-30): o provedor real só no ambiente Production da Vercel, inclusive depois da liberação da trava.** Desenvolvimento, testes e prévias ficam sem nenhuma possibilidade de chamada real (detalhe na seção 5.9);
   - a chave nova só no ambiente Production;
   - o interruptor ligado;
   - uma ou duas gerações com fotos autorizadas, uma delas com instruções adicionais (seção 5.8, ponto 7);
   - a conferência da cota, do registro, da procedência e da exibição no Safari e no Chrome;
   - **o procedimento, por fases, está na seção 5.10** (preparado em 2026-12-30). ✅ **Concluída funcionalmente em 2026-12-30**, com a ferramenta ativa (registro na seção 5.10).

### 5.8 Instruções adicionais (pedido da Ana em 2026-12-29; proposta, sem implementação)

**O pedido:**
- **O campo:** opcional, chamado "Instruções adicionais" e recolhido por padrão. Serve para personalizar:
  - o cenário e a superfície;
  - os elementos decorativos;
  - a luz;
  - a composição e o enquadramento;
  - a atmosfera;
  - os temas da estação.
- **O que não muda:** o texto complementa o preset, sem substituir as regras de fidelidade.
- **Os requisitos:**
  - até 500 caracteres, conferidos no servidor;
  - a fidelidade continua prioritária, e a aprovação humana de cada versão, obrigatória;
  - o texto é tratado como entrada não confiável: não controla parâmetros, credenciais, ferramentas nem permissões;
  - a tela orienta quando o texto conflita com o estilo;
  - uma chamada por geração e a mesma cota, com os tokens a mais na reserva;
  - as instruções ficam ligadas à versão durante a sessão;
  - não há salvamento, gerenciamento nem compartilhamento de instruções.
- **Quando:** entra junto com a integração definitiva. Com o campo vazio, tudo funciona como antes, e os testes usam só o simulado.

**A avaliação:** a proposta é adequada e cabe no desenho sem peça nova. Há sete pontos, que ajustam ou detalham o pedido:

1. **A prioridade da fidelidade é uma instrução, não uma garantia.**
   - [F] O pedido à OpenAI é um JSON com uma lista fechada de chaves (`CHAVES_DO_PEDIDO`, na prova), e todo o texto vai num campo só, o `prompt`. Diferente de um chat, não há uma parte do sistema separada da parte do usuário.
   - [I] A ordem dos blocos e a frase de prioridade ajudam, mas o modelo pode seguir o texto livre e mudar a peça.
   - [R] A garantia continua sendo a conferência de cada versão, que já é obrigatória. As instruções aumentam o risco e não mudam o controle.
2. **O texto não alcança parâmetros, credenciais, ferramentas ou permissões, pela própria arquitetura.**
   - [F] O modelo de imagem não tem ferramentas nem acesso à chave. O modelo, o tamanho, a qualidade, o formato e o `store` são constantes no servidor.
   - O risco está no código que recebe o texto. [R] Os controles proporcionais:
     - a ação valida a entrada com um esquema fechado: o modo e a paleta da lista, as instruções como texto opcional e nenhuma chave a mais;
     - **a normalização:** a forma NFC; sem caracteres de controle nem invisíveis (os de largura zero e os de direção do texto também); as quebras de linha viram espaço, e os espaços ficam simples. O vazio vira "sem instruções";
     - **o limite:** 500 caracteres (pontos de código), contados depois da normalização. Acima disso, o servidor recusa com uma mensagem, sem cortar o texto em silêncio. O navegador usa a mesma função no contador;
     - o texto entra no pedido só no bloco das instruções, entre aspas, com as aspas duplas trocadas por simples. Ele nunca passa pela troca do `{superficie}` dos presets;
     - ele não vai para logs, nomes de arquivo nem mensagens de erro. Na tela, aparece só como texto (o React escapa).
3. **Orientar sobre os conflitos sem uma segunda chamada.**
   - Um classificador por IA custaria uma chamada a mais por geração, contra o requisito.
   - [R] Duas camadas locais, sem custo:
     - **a ajuda do campo** muda com o estilo e diz o que vale nele;
     - **os avisos por palavras-chave**, que nunca bloqueiam:

   | Aviso | Quando | Na tela |
   |---|---|---|
   | Cenário no Aprimorar | fundo, superfície, elementos ou temas | "O Aprimorar mantém o cenário da foto…", com o botão "Usar Cenário decorativo" |
   | Elementos no estúdio | elementos decorativos ou temas | "A fotografia de estúdio tem fundo liso, sem objetos…", com o mesmo botão |
   | Cor do cenário (estúdio e decorativo) | "fundo azul" e parecidos | "A cor do cenário vem do fundo escolhido (…)" |
   | Mudar a peça | um verbo de mudança junto do nome da peça | "As instruções ajustam a foto, não a peça…" |
   | Ângulo | girar, inclinar, de lado, perspectiva | "Mudar o ângulo ou a posição da peça obriga a IA a redesenhá-la…" |
   | Textos no cenário | escrever, frase, palavra | "Textos no cenário podem parecer parte da peça ou da personalização…" |
   | Luz colorida | luz quente ou colorida, fim de tarde, filtros | "Luz colorida ou filtros podem mudar as cores aparentes da peça…" |

   - [I] Palavras-chave erram para os dois lados. Um "desfoque o fundo" no Aprimorar recebe o aviso do cenário, e um pedido escrito de outro jeito passa sem aviso. Por isso os avisos só orientam; a regra de verdade está no texto do pedido e na conferência.
4. **O que vale quando o texto conflita com o estilo.** O pedido não diz. [R] Uma ordem só:
   1. a fidelidade da peça e as restrições que a protegem (nada parecido com um produto, nada tocando a peça);
   2. a identidade do estilo escolhido: o Aprimorar mantém o ambiente, o estúdio tem fundo liso e sem objetos, e a cor do cenário vem da paleta;
   3. as instruções adicionais;
   4. as escolhas estéticas do preset (por exemplo, "um ou dois elementos" e "centralizada").

   As instruções ajustam o estilo sem trocá-lo, e a tela diz isso.
5. **Três pedidos possíveis no campo exigem cuidado com a fidelidade** [I]:
   - **o enquadramento:** aproximar, afastar ou deixar mais espaço em volta é seguro. Girar a peça ou mudar o ângulo e a perspectiva obriga o modelo a desenhar lados que a foto não mostra, ou seja, a reconstruir a peça;
   - **a luz e a atmosfera:** luz colorida, "fim de tarde" e filtros mudam as cores aparentes da peça, o que a regra "as cores reais não podem mudar" proíbe;
   - **os textos no cenário** (frases, nomes) podem parecer parte da personalização da peça, e a IA erra letras.

   Os três têm aviso, e a conferência decide.
6. **O registro deixa de reconstruir o texto enviado.**
   - [F] A seção 5.4 diz que o `ia_chamadas` não guarda o texto do pedido, porque "a versão dos presets basta para reconstruí-lo". Com instruções, não basta.
   - [R] Guardar só `com_instrucoes` (verdadeiro ou falso), sem o texto. Isso atende ao "sem salvamento", e a procedência no painel diz "gerada com instruções adicionais (texto não guardado)". O tamanho já aparece no uso medido (`text_tokens`).
7. **A validação.**
   - [F] A avaliação representativa cobriu os presets sem instruções.
   - [I] Com o campo vazio, o texto enviado é idêntico ao avaliado, e um teste de unidade garante isso; a validação continua valendo. Com texto, cada pedido é uma combinação nova, sem validação com a API real.
   - [R] Na validação mínima da etapa 8 (seção 5.7), uma das gerações leva instruções, por exemplo um tema da estação no Cenário decorativo. Custa cerca de US$ 0,07 e depende de autorização específica. Até lá, o simulado testa só a mecânica.

**O desenho** [R]:

*Na tela* (já no protótipo, sem chamadas):
- **O bloco** "Instruções adicionais" fica entre o Fundo e o Gerar, recolhido, com um selo:
  - "opcional", sem texto;
  - "em uso", com texto. Recolhido, o texto continua indo para a geração, e o selo avisa;
  - "revisar", com algum aviso.
- **Aberto, ele mostra:**
  - o campo, de 3 linhas, com um exemplo do estilo;
  - o contador "N/500" e "Limpar";
  - a ajuda do estilo e os avisos;
  - a nota "Valem para esta sessão e ficam junto de cada versão gerada. Vão à OpenAI com a foto e não são guardadas".
- **Acima de 500 caracteres,** o contador fica vermelho, e o Gerar fica desabilitado, com o motivo.
- **Trocar de estilo** mantém o texto e refaz os avisos. Durante a geração, o campo trava, como o estilo e o fundo.
- **Depois de gerar,** o texto continua no campo, para ajustar e gerar de novo. A nota do Gerar diz "Com as instruções adicionais".
- **Cada versão guarda as próprias instruções:**
  - o selo "com instruções", na legenda, abre um cartão sobre a imagem, com o texto e "Usar no campo";
  - o cartão não muda a altura do quadro, e a comparação lado a lado continua alinhada;
  - o leitor de tela ouve "com instruções" na tira.
- **Uma recusa da OpenAI,** quando havia texto, sugere reformular ou apagar as instruções.
- **Na lateral, a configuração rola, e o Gerar fica num rodapé fixo.** [F] No protótipo, a 1366×768, com o campo aberto e dois avisos, o Gerar fica à vista, e um aviso novo rola até aparecer (conferido pelo DOM e por capturas com imagens sintéticas).
- **No painel:** o `Textarea` do painel. O bloco recolhido é um botão com `aria-expanded` ou o `Collapsible` do Base UI. [F] O `@base-ui/react` 1.4.1 já está no projeto e tem o `Collapsible`.

*No servidor* (as peças da seção 5.4):
- **`src/lib/ia/fotos/instrucoes.ts`**, um módulo puro, usado pelo navegador e pelo servidor: `normalizarInstrucoes`, `LIMITE_INSTRUCOES` e `avisosDasInstrucoes(texto, modo, paleta)`.
- **`montarInstrucao(modo, paleta, instrucoes?)`**, em `presets.ts`:
  - sem instruções, o texto de hoje, byte a byte;
  - com elas, um bloco depois da cena e antes da fidelidade. As regras de fidelidade ficam depois do texto livre: [I] assim elas têm a última palavra no pedido;
  - a frase final de prioridade passa a citar os ajustes.
- **O rascunho do bloco** (o texto definitivo vai com a implementação):

  > Ajustes pedidos para esta foto, que complementam o estilo: "‹texto›". Siga esses ajustes no cenário, na luz e no enquadramento, ‹limite do estilo›. O que eles pedirem sobre a peça não vale.

  - o limite do estilo: no Aprimorar, "sem mudar o ambiente da foto nem acrescentar objetos"; no estúdio, "com o fundo liso, na cor escolhida, e sem objetos"; no decorativo, "com a cor do cenário escolhida e os elementos seguindo as regras abaixo";
  - a prioridade: "Se a estética ou os ajustes pedidos entrarem em conflito com a fidelidade, fique com a fidelidade: esta imagem vai representar a peça à venda".
- **A ação `editarFotoComIA`** recebe `instrucoes` opcional e normaliza e confere o texto antes de reservar a cota: um texto recusado não gasta nada.
- **O `ia_chamadas`** ganha a coluna `com_instrucoes` (ponto 6).
- **A idempotência não muda:** a chave é de cada clique.

*O custo* [I, sobre os números medidos]:
- **O típico:** o texto dos presets tem no máximo 1.517 caracteres e 373 tokens, cerca de 4 caracteres por token em português. Assim, 500 caracteres de instruções dariam uns 125 tokens, menos de US$ 0,001.
- **O pior caso:** num tokenizador por bytes, cada token tem pelo menos um byte, e 500 caracteres têm no máximo 2.000 bytes. Com a frase do bloco, são uns 2.050 tokens, ou US$ 0,010.
- **A geração inteira, no pior caso,** fica em cerca de US$ 0,077 com o limite de blocos da foto e US$ 0,097 sem ele. As duas estimativas ficam **abaixo da reserva de US$ 0,10**: a cota e a reserva não mudam.
- **O teste da reserva** (seção 5.7, ponto 1) passa a incluir os 2.000 tokens de texto no pior caso. Com a margem menor, um aumento de preço de uns 3% já obriga a rever a reserva, que é o papel do teste.

*As falhas:* o texto pode levar a OpenAI a recusar o pedido pela moderação. [I] O código do erro precisa ser conferido com o servidor falso. Na tela, aparece "A OpenAI recusou o pedido", com a sugestão de reformular. Na cota, conta pelo pior caso, como qualquer recusa (seção 5.4).

*Os testes* (sem chamadas pagas):
- **De unidade:**
  - a normalização: os caracteres de controle e invisíveis, as quebras, os espaços e a forma NFC;
  - o limite em pontos de código (um emoji conta 1);
  - com o campo vazio, o texto é idêntico ao de hoje nas 9 combinações;
  - o bloco na posição certa, as aspas trocadas e um `{superficie}` digitado que fica literal;
  - cada aviso, com um exemplo que dispara e um que não dispara.
- **Da ação, com o simulado:**
  - 501 caracteres são recusados antes da reserva, e a cota não muda;
  - chaves a mais são recusadas;
  - no pedido ao servidor falso, o texto aparece só no `prompt`, e os parâmetros fixos não mudam.
- **Do banco:** o `com_instrucoes` é gravado pela função, não pelo navegador.
- **Da tela:** o fluxo do protótipo. O teste ponta a ponta da prova já confere o campo, em sete verificações novas (88 no total).

*Fora do MVP* (pedido da Ana): salvar, gerenciar ou compartilhar instruções. Também ficam fora as sugestões prontas por tema e uma verificação por IA.

### 5.9 A implementação local (2026-12-29, autorizada pela Ana; PR próprio, sem publicação)

A Ana aprovou a seção 5.8 com três ressalvas e autorizou a implementação local do MVP completo: o código, a migration criada e testada só no banco local, os testes, a documentação, o commit, o push e o PR. **Não autorizados:** chamadas pagas, fotos novas à OpenAI, a migration em produção, credenciais na Vercel, a ferramenta ligada em produção, a revogação da chave e o merge ou a publicação.

**O que foi feito** (código no ramo `edicao-fotos-ia`, empilhado sobre o PR #95):

| Peça | Onde |
|---|---|
| Registro e cota (migration, só a service role) | `supabase/migrations/20261229000000_edicao_de_fotos_ia.sql`, reversão em `supabase/rollbacks/`, testes em `supabase/tests/ia_fotos.sql` |
| Presets, instruções e avisos, custos, pedido, procedência, mensagens (puros) | `src/lib/ia/fotos/` |
| Configuração e trava, provedores (OpenAI e simulado), registro, geração, procedência ao salvar | `src/server/ia/` |
| A rota da geração e da cota | `src/app/api/admin/ia/fotos/route.ts` |
| O editor e o formulário | `src/app/(admin)/admin/produtos/editor-ia/` e `product-form.tsx` |
| O salvamento (prefixo `ia-`, a ordem da tela, o caminho ligado à geração) | `actions.ts`, `src/server/catalogo/imagens.ts`, `src/lib/catalogo/imagens.ts` |

**As ressalvas da Ana:**
1. **Os avisos continuam simples:** sete regras por palavras-chave, sem classificador nem validação semântica, que nunca bloqueiam. Eles aparecem logo abaixo do campo, sem rolar a tela (o protótipo rolava até o aviso novo; isso saiu, por ser intrusivo).
2. **A reserva passou de US$ 0,10 para US$ 0,12.**
   - [I] O pior caso estrito com as instruções no tamanho máximo passa de US$ 0,10. Na conta: o texto pelo número de bytes do pedido (até uns 3.500 tokens com 500 emojis), a foto de 2.000 px sem o limite de blocos (3.969 tokens) e a saída publicada.
   - Sem instruções, a folga sobre o pior caso é de uns 30%. Um teste de unidade falha se a reserva ficar abaixo do pior caso.
   - [F] As 40 gerações típicas (cerca de US$ 0,066 cada) continuam cabendo nos US$ 3.
   - **Reserva, custo efetivo e cobrança:**
     - a reserva é o valor separado antes do envio. Ela pesa enquanto a chamada está em andamento e, no fim, nas que não trazem o uso (incertas, recusadas, concluídas sem uso);
     - o custo efetivo é calculado no servidor pelo uso devolvido e pesa nas concluídas. Quando o uso não permite calcular com segurança (incompleto, inválido, zerado ou incoerente), ele fica vazio e vale a reserva (revisão independente, abaixo);
     - a cobrança oficial é a do painel da OpenAI.
3. **A nota de privacidade:** "O Essência & Arte não guarda estas instruções: elas valem só nesta sessão, junto de cada versão. Elas vão à OpenAI com a foto e seguem a política de dados dela. Não escreva dados pessoais nem informações sensíveis."

**Decisões tomadas na implementação** (técnicas e reversíveis; registradas para a revisão):
- **A geração é uma rota, não uma Server Action.**
  - [F] O Next despacha as Server Actions uma de cada vez por cliente (`node_modules/next/dist/docs/app/guides/server-actions.md`, "Sequential dispatch").
  - Uma geração de 30 s a 2 min seguraria o "Salvar" do formulário e as outras ações do painel.
  - A rota confere, nesta ordem:
    - a mesma origem (um POST de outro site é recusado);
    - o tamanho do corpo (até 4 MB);
    - a administração verificada (`requireAdmin`, aal2).
  - Só então ela lê a configuração e usa a service role. O `maxDuration` é de 300 s, e o cliente da OpenAI desiste aos 270 s, para sobrar tempo de concluir no registro.
- **Uma variável só liga a ferramenta: `IA_FOTOS`.**
  - `openai` usa o provedor real e `simulado`, o provedor sem rede (recusado no ambiente Production da Vercel). Ausente, desligada.
  - A chave sozinha não liga nada.
  - **A trava das chamadas reais está no código** (`CHAMADAS_REAIS.liberadas = false`, em `src/server/ia/configuracao.ts`): com ela fechada, nem `IA_FOTOS=openai` com a chave chama a OpenAI. Liberar é uma mudança de código, com a autorização da etapa 8.
  - O `pnpm dev:local` fixa `IA_FOTOS=simulado` e a chave vazia: a chave da prova, que continua no `.env.local`, nunca é lida pelo app local.
- **A cota na tela: o número de gerações; zera quando os dólares não cobrem mais uma reserva.**
  - Correção do desenho da seção 5.7, ponto 5. Dividir o que sobra em dólares pela reserva supunha que cada geração futura custaria a reserva inteira: a tela mostraria 22 de 40 depois de só 4 gerações.
  - A regra nova é a mesma com que `ia_reservar` recusa.
- **Os cartões de estilo:** primeiro, ilustrações. Elas foram reprovadas na revisão visual da Ana e substituídas por cartões tipográficos e, depois, por referências fotográficas fixas, com uma peça fictícia (abaixo).
- **A ordem das imagens ao salvar foi corrigida.**
  - [F] O formulário mandava as existentes e as novas em listas separadas, e o servidor punha as novas sempre no fim, mesmo que a tela as tivesse posto antes. É um defeito antigo, que também afetava mover uma foto nova para a capa.
  - Agora o formulário manda a ordem, e a versão gerada entra logo depois da original. Sem a ordem (app anterior), vale a de antes.
- **As miniaturas do formulário ficaram quadradas**, com o recorte da loja, como no protótipo aprovado.
- **O simulado devolve a própria foto com uma marca única** (um bloco a mais no WebP).
  - Sem a marca, duas gerações simuladas da mesma foto teriam bytes iguais, e o registro ligaria o arquivo salvo à geração errada.
  - [F] O WebP marcado abre inteiro no ImageIO do macOS e no Chromium.
  - Com `IA_FOTOS_EXEMPLOS` (só fora do build de produção), o simulado devolve resultados já existentes, por produto, modo e paleta: é como o painel local foi preparado para a avaliação visual.
- **O registro marca só se houve instruções** (`com_instrucoes`). O teste ponta a ponta confere que o texto não aparece em nenhuma coluna.

**Os testes** (todos sem chamadas pagas; os do banco e do navegador só no ambiente local):
- **Banco:** `pnpm test:db` com 682 de 682 verificações, 41 delas da migration nova:
  - o navegador não lê nem grava o registro e não executa as funções;
  - a reserva, uma geração por vez, a idempotência e a expiração;
  - a cota em número, em dólares e por mês;
  - a conclusão só pela própria conta, a trava da revisão e a procedência.
- **Unidade:** `pnpm test` com 740 de 740:
  - o texto sem instruções idêntico, byte a byte, ao avaliado nas 9 combinações;
  - o bloco das instruções, a normalização, o limite, os avisos e a nota;
  - a reserva acima do pior caso estrito;
  - a cota e o pedido (só o `prompt` leva o texto);
  - o cliente da OpenAI contra um servidor falso: o sucesso, a credencial recusada sem vazar a chave, o redirecionamento recusado, o tempo esgotado e a conexão recusada;
  - a geração com o registro em memória: nada é reservado antes de conferir a entrada, e os estados das falhas;
  - o salvamento: o `ia-` pela impressão digital e pelo manifesto, nunca pelo nome; a ordem; a falha do registro não impede salvar;
  - a rota recusa sem a sessão e de outra origem, antes da service role.
- **Navegador:** `pnpm test:ia-fotos`, com 23 de 23 verificações depois das referências nos cartões. É o fluxo inteiro no painel local, com o simulado, do botão "IA" ao arquivo `products/ia-<uuid>.webp` ligado à geração. Inclui:
  - os cartões com as referências fixas, o bloqueio dos estilos durante a geração e a cota com as gerações utilizadas;
  - o cabeçalho no celular, sem sobreposição, também com a cota indisponível;
  - os estados de limite de custo, cota esgotada e revisão;
  - as mensagens em rascunho, publicado e arquivado;
  - os controles no celular e a versão movida para a capa sem perder a original;
  - a segurança.
- **O banco local da avaliação:** com os produtos da avaliação da Ana no banco local (rascunhos, mantidos a pedido dela), três arquivos antigos de `pnpm test:db` falham.
  - `checkout.sql` e `devolucao.sql` escolhem "o primeiro produto por nome", que passa a ser um rascunho.
  - `personalizacao.sql` conta os produtos fora da loja no piso de reversão.
  - [F] Em cópias que só renomeiam e publicam esses produtos dentro da transação de teste (sempre desfeita), as 682 verificações passam. Sem os dados da avaliação, a bateria volta ao normal.
- **Layout:** conferido pelo DOM e em capturas só com imagens sintéticas, a 1440×900, 1366×768 e 390×844 (e, para os cartões com as referências, também a 768 e 320 px).
  - os quadros da comparação ficam com a mesma altura;
  - o Gerar fica à vista com o campo aberto;
  - no celular, uma imagem por vez, sem rolagem lateral.
- **A procedência:** a leitura do manifesto e dos metadados dá o mesmo resultado da prova nos 15 arquivos dela (11 resultados com o manifesto da OpenAI e 4 entradas sem metadados), conferido só por números.

**Ajustes da revisão visual e funcional da Ana** (2026-12-29, no painel integrado; aprovados a estrutura, a comparação, as paletas, as versões e a inclusão no formulário):

1. **Cartões de estilo: tipográficos, com um ícone discreto e o que muda e o que fica em cada estilo.**
   - As ilustrações saíram.
   - Fotos de referência com permissão de uso, mostrando o mesmo objeto nos três estilos, não foram encontradas sem nova geração paga. Bancos de imagens livres trariam objetos diferentes em cada cartão, e as gerações da prova são derivadas do catálogo.
   - Por isso ficou a alternativa indicada pela Ana: um cartão por linha, com o nome, uma frase e o rádio. A descrição fica ligada ao rádio para o leitor de tela.
   - [R] Na época, a recomendação era usar a Caneta Angel nos três estilos, gerada na prova. **Substituída:** a Ana optou por referências criadas para esse fim, com uma peça fictícia (abaixo), e as gerações da prova continuam fora do repositório.
2. **A cota: as gerações utilizadas no mês.**
   - O texto é "N de 40 gerações utilizadas", e a barra começa vazia e avança com o uso.
   - Quando não dá para gerar, o motivo vai junto: "limite de custo atingido", "cota do mês esgotada" ou "pausada para revisão".
   - No celular, aparece "N/40 usadas" e, quando for o caso, o selo "indisponível".
   - Nunca aparecem "restantes": o limite de custo pode encerrar a cota antes das 40 (uma dica diz isso).
3. **Instruções adicionais: textos mais curtos.**
   - A ajuda virou uma frase só: "Personalize o cenário, a iluminação e a composição sem alterar o produto"; no Aprimorar, sem mudar o cenário da foto.
   - A nota diz: "As instruções são enviadas à OpenAI e mantidas pelo Essência & Arte apenas nesta sessão. Não inclua dados pessoais ou sensíveis."
   - Os avisos continuam. [F] Rolando a lateral até o fim, todo o conteúdo fica acima do rodapé do Gerar.
4. **A conferência de cada versão:** "Conferi que a foto representa fielmente o produto original, sem elementos inventados, removidos ou reconstruídos."
   - [F] A regra das partes cortadas ("se ela estiver cortada na foto, mantenha o corte encostado na borda da imagem, sem inventar a parte que falta") está nos dois textos usados nas 11 gerações: o da rodada inicial e os presets de 2026-12-28.
   - **O que foi testado e o que não foi:**
     - [F] os presets do código são os de 2026-12-28, sem mudança (um teste compara byte a byte com a prova), e foram testados em 7 das 9 combinações (seção 5.7);
     - nada nos presets mudou depois disso;
     - o bloco das instruções adicionais é a única parte nova do texto enviado e **não foi testado com a API real**.
5. **Inclusão, salvamento e publicação:**
   - a versão adicionada aparece como "No formulário", e não mais "No produto";
   - as mensagens dizem o que salvar faz na situação real do produto: publicado, "a loja passa a mostrar a imagem"; rascunho, arquivado ou novo, "continua fora da loja";
   - [F] as imagens geradas têm os mesmos controles das outras (mover, remover e, movendo para a primeira posição, virar capa). Nada muda a capa sozinho;
   - **os controles das miniaturas aparecem sempre no celular e nas telas de toque.** Antes só apareciam ao passar o mouse, um defeito antigo que valia para todas as imagens.

**Referências fotográficas fixas nos cartões de estilo** (2026-12-29, decisão da Ana):

- **As imagens:** três fotos criadas no ChatGPT para esse fim, com a mesma peça fictícia (um chaveiro de resina com flores) no cenário de cada estilo: sobre madeira (Aprimorar), em fundo liso off-white (Estúdio) e com linho e flores secas (Decorativo). Nada as liga ao catálogo, à cota nem à API.
  - [F] Só a imagem composta das três chegou à sessão de implementação. Os painéis foram recortados (720 px cada) e reduzidos a WebP de 168 px, 3× os 56 px exibidos, de 2,6 a 5,5 KB, sem metadados, em `public/ia/estilos/`.
  - Arquivos estáticos e já no tamanho final: não passam pela otimização de imagens da Vercel.
- **O cartão:** a miniatura quadrada à esquerda, o nome e a descrição ao centro e o rádio à direita, com os mesmos estados de seleção, foco e bloqueio.
  - A nota "Exemplos ilustrativos", ao lado do título "Estilo", diz que não são prévias do produto.
  - O nome do rádio é só o do estilo (`aria-labelledby`), e a descrição vem à parte. Antes, o nome incluía a descrição e o leitor de tela a lia duas vezes.
  - A imagem tem `alt` vazio: o que ela mostra já está na descrição.
- **Alternativa avaliada:** miniaturas maiores numa grade de três colunas. Mostrariam melhor a foto, mas a 330 px de lateral cortariam as descrições, que dizem o que muda e o que fica. A lista vertical pedida pela Ana foi mantida.
- **Dois defeitos achados nas verificações, corrigidos:**
  - no celular, a cota do cabeçalho passava por baixo do Fechar (e, com o selo "indisponível", transbordava). Agora ela ocupa uma segunda linha do cabeçalho no celular;
  - [F] durante a geração, os estilos e os fundos ficavam bloqueados, mas sem esmaecer: os rádios do Base UI são `span`, e a classe `disabled:` nunca valia. Agora é `data-disabled:`.
- **Medidas** (DOM, peça sintética): miniatura de 56 px em todas as larguras; cartões de 79 a 114 px de altura; sem rolagem lateral de 320 a 1440 px; a 1440×900 e a 1366×768, estilo, fundo e instruções cabem na lateral sem rolar.

**Revisão técnica pré-integração** (2026-12-29, o PR #96 inteiro, sem chamadas pagas):

- **Um defeito, confirmado e corrigido: no Safari e em todo navegador do iOS, toda geração seria recusada.**
  - [F] O WebKit não grava WebP no canvas, e o preparo da foto cai para JPEG. O codificador JPEG do WebKit é o `CGImageDestination` do ImageIO. Reproduzido no macOS com as mesmas chamadas, ele grava um APP1 Exif de 76 bytes (só o espaço de cor e as dimensões) e um APP13 de 56 bytes (IPTC vazio).
  - [F] A conferência do servidor recusava qualquer APP1 ou APP13: "A foto ainda tem dados da câmera".
  - **Correção:** o servidor retira do JPEG os segmentos de metadados (APP1, APP13 e comentários) antes de conferir e enviar, e mantém o resto byte a byte (`semMetadadosNoJpeg`). O que sobrar continua recusado, e uma estrutura inesperada fica como veio, para a conferência decidir. [F] O JPEG limpo decodifica com os mesmos pixels no ImageIO e no libvips.
  - A amostra do ImageIO está em `tests/fixtures/imagens/`, com o script que a gera (uma elipse, nada de câmera). Os testes cobrem a amostra, o envio sem metadados ao provedor e as estruturas que não são limpas.
  - [I] **Limitação:** o ambiente não tem um navegador WebKit, e o fluxo inteiro no Safari não foi testado num navegador. A conferência foi feita contra a saída do codificador que o WebKit usa.
- **A integração:**
  - [F] A migration (`20261229000000`) vem depois da última da `main` (`20261228000002`), e a `main` está contida no ramo.
  - [F] O #96 depende do #95: o teste dos presets compara com `poc/imagens-ia/nucleo.mjs`. A ordem é mesclar o #95 e depois o #96, e a base do #96 vai para a `main` antes de mesclar o #95 com `--delete-branch`.
  - [F] A reversão foi testada no banco local, numa transação sempre desfeita. Com linhas no registro e sem a declaração de exportação, ela é recusada. Com a declaração, remove a tabela e as 6 funções, e a migration aplicada de novo recria tudo. Os dados da avaliação ficaram intactos.
  - [F] Publicar o código antes da migration não quebra nada: com `IA_FOTOS` ausente, nada consulta o registro, e a trava das chamadas reais continua fechada no código.
  - [F] O `maxDuration` de 300 s passou no build de prévia da Vercel deste PR. [I] O limite de produção é o mesmo projeto.
- **O resto da revisão** (segurança da rota, registro, cota, procedência, salvamento e interface): nada a corrigir.

**Revisão independente do ChatGPT** (2026-12-30, PRs #95 e #96; três pontos antes da integração, todos procedentes e corrigidos):

1. **O custo efetivo podia ficar abaixo do que foi cobrado.**
   - [F] Com o uso incompleto ou inválido, `custoDoUso` tratava o que faltava como zero, e um teste esperava zero para valores inválidos. Exemplo: sem os tokens de saída, uma geração seria registrada por uns US$ 0,014, e não pelos US$ 0,12 da reserva.
   - **Correção:** quando o uso não permite calcular com segurança, o custo efetivo fica vazio, e o banco soma a reserva. Isso vale para entrada ou saída ausentes, inválidas ou zeradas, e para um total diferente da soma delas. [F] O banco já fazia isso, e há um teste: "concluída sem o uso (custo real vazio) também pesa a reserva".
   - O detalhe da entrada só vale completo e coerente (texto + imagem = entrada). Sem ele, parcial ou incoerente, toda a entrada é cobrada como imagem, a mais cara, pelo maior número que o uso indica.
   - Um custo calculado acima da reserva continua pausando a ferramenta para revisão.
2. **O servidor não conferia as dimensões da foto.**
   - [F] A conferência via o tipo e o tamanho em bytes. O lado máximo de 2.000 px, de que o pior caso da reserva depende, só era garantido pelo preparo no navegador.
   - [I] O risco era limitado: a rota só aceita a administração com o segundo fator, e uma geração acima da reserva pausa a ferramenta. Mesmo assim, a regra precisava valer no servidor.
   - **Correção:** `dimensoesDaImagem` lê a largura e a altura pelo cabeçalho (PNG, os três tipos de WebP e os quadros do JPEG). Usa o mesmo leitor de blocos da procedência, sem nova dependência.
   - Antes da reserva, o servidor recusa a foto acima de 2.000 px no lado maior ou sem dimensões legíveis.
   - [F] O leitor deu o mesmo resultado do `sips` em 11 arquivos reais de cada formato, nas medidas-limite de 2.000 e 2.001 px.
3. **O isolamento dos ambientes dependia só da configuração da Vercel.**
   - [F] O código recusava o simulado só com `VERCEL_ENV=production`. Uma variável marcada para todos os ambientes ligaria a ferramenta nas prévias, que usam o banco de produção (o registro, a cota e o Storage). Com o simulado, gravaria chamadas simuladas no registro de produção; depois da etapa 8, faria chamadas reais.
   - **As regras agora:**
     - as prévias (`VERCEL_ENV=preview`) ficam sempre desligadas;
     - o simulado só roda fora de qualquer build de produção, ou seja, em desenvolvimento e testes;
     - num build de produção, o provedor real só liga no Production da Vercel, e ainda com a trava do código liberada e a chave;
     - num build de produção sem `VERCEL_ENV` (as variáveis de sistema da Vercel não expostas, ou um `next start` local), nada liga.
   - [F] O desenvolvimento e os testes já usavam o simulado: o `pnpm dev:local` fixa `IA_FOTOS=simulado` e a chave vazia, e os testes de unidade usam provedores falsos e um servidor falso em 127.0.0.1.
   - Uma chamada real no desenvolvimento continua possível só com `IA_FOTOS=openai` definido à mão, a chave e a trava liberada no código (a etapa 8). **Isso deixa de valer na etapa 8**, pelo requisito abaixo.

**A sequência segura de integração** (executada em 2026-12-30, com a autorização da Ana; o registro vem logo depois):

- **[F] Os fatos:**
  - o projeto mescla por squash (os merges recentes da `main` têm um pai só);
  - a `main` não tem proteção de ramo, e o repositório não apaga ramos ao mesclar;
  - todo merge na `main` publica: o deploy de produção começa sozinho, uns 20 s depois (#61, #65 e #66);
  - as prévias de cada push usam o banco de produção, e agora a ferramenta fica desligada nelas;
  - o #95 não muda o app: só o script da prova, uma entrada no `package.json`, o `.gitignore`, documentos e testes. O #96 depende dele: o teste dos presets compara com `poc/imagens-ia/nucleo.mjs`.
- **[F] O #95 não deve ir por squash.** O #96 contém os commits originais do #95 e muda trechos que o #95 criou. Ensaio local, numa cópia descartada:
  - com o #95 por squash, o merge do #96 conflita em `DIAGNOSTICO-E-PLANO.md` e nesta proposta, e o diff dele passaria a mostrar o #95 de novo;
  - com o #95 por merge commit, a base do #96 passa a ser o último commit do #95, sem conflito, e o resultado fica igual ao conteúdo do #96.
- **A ordem:**
  1. conferir `gh pr checks` com `segredos` verde no último commit dos dois PRs;
  2. **redirecionar a base do #96 para a `main`** antes de qualquer merge do #95. Sem isso, apagar o ramo do #95 fecha o #96;
  3. **mesclar o #95 por merge commit** (`gh pr merge 95 --merge`, sem `--delete-branch`). O deploy de produção que vem em seguida publica o mesmo app;
  4. conferir que o diff do #96 mostra só os commits dele, sem conflito, e que a CI continua verde;
  5. **aplicar a migration em produção** (etapa 7, com autorização própria), como nas publicações anteriores: primeiro a migration, depois o app. Ela só cria a tabela e as funções, restritas à service role, e o app atual não as usa;
  6. **mesclar o #96** (squash, como de costume). O deploy publica o código com a ferramenta desligada (`IA_FOTOS` ausente e a trava fechada). Com a migration aplicada antes, nada fica sem a tabela;
  7. só depois apagar os ramos, se a Ana quiser.
- **[F] A ordem inversa também não quebraria** (o app antes da migration): com a ferramenta desligada, nada consulta o registro. A ordem acima segue o costume do projeto.
- **Vão junto para a produção** com o #96, sem depender da ferramenta:
  - a correção antiga da ordem das imagens ao salvar;
  - os controles das miniaturas visíveis no toque;
  - as referências estáticas em `public/ia/estilos/`.

**Registro da publicação (etapa 7, 2026-12-30, horários em UTC)** (autorizada pela Ana: os merges, a migration da ferramenta e os deployments; não autorizados: a chave na Vercel, a liberação da trava, a ativação e chamadas pagas):

- **Antes:**
  - os commits dos dois PRs conferidos (12 no intervalo, nenhum segredo no Gitleaks local);
  - as únicas imagens que entram são as três referências aprovadas e a amostra sintética dos testes;
  - `segredos`, `qualidade` e as prévias da Vercel verdes nas cabeças (`526390a` e `c786e3f`);
  - a produção ativa, com 39 migrations e sem nenhum objeto da IA.
- **Ensaio local da aplicação**, numa transação desfeita, a partir do estado da produção (pela reversão do repositório):
  - a trava passa, a migration entra, e o registro do histórico confere o md5;
  - `anon` e `authenticated` não leem o registro nem executam as funções (42501); a `service_role` lê a cota;
  - uma segunda aplicação seria recusada;
  - os dados locais da avaliação ficaram intactos.
- **04:57:07:** base do #96 na `main`, e o #95 mesclado **por merge commit** (`7cde8f9`, pais `1e1c53e` e `526390a`).
  - Deploy de produção às 04:57:31, com sucesso.
  - Loja conferida: páginas com 200, `/admin` levando ao login, modo demonstração mantido.
- **O #96 depois do #95:** pelo GitHub, 5 commits à frente, 41 arquivos e a base de merge em `526390a`. O commit de teste de merge do GitHub (`refs/pull/96/merge`) tem a árvore idêntica à do `c786e3f`: sem conflito, duplicação ou perda.
  - A página do PR continuou mostrando a lista antiga (12 commits, 54 arquivos), por cache.
- **05:00:48:** linha de base. **05:01:05:** backup completo `completo-producao-2026-12-30-05-01-05-542b` (58 tabelas, 437 linhas e 19 arquivos, com a integridade e a cobertura conferidas).
  - A conferência de restauração no banco local não foi feita: ela sobrescreveria os dados da avaliação, mantidos a pedido da Ana.
- **05:04:35: migration `20261229000000`** num único POST à Management API, com a trava, em 379 ms. O md5 da migration é `ccebf138ed187d3ce3905d3d171cd800`, o mesmo no commit aprovado, e o do texto de aplicação é `783d341e`.
  - Ficaram 40 migrations, com a RLS ligada, nenhuma policy e 0 linhas no registro.
  - `anon` e `authenticated` ficaram sem acesso; os produtos e as categorias, iguais.
- **Depois da migration:**
  - a impressão digital da estrutura ficou igual à do banco local com a migration (a única diferença são dados do estoque reservado);
  - a linha de base mudou só no que a migration cria.
- **05:05:08:** o #96 mesclado **por squash** (`a2efdda`). A árvore da `main` é idêntica à do `c786e3f`. Deploy de produção às 05:05:48, com sucesso.
- **Conferências depois da publicação** (só leitura):
  - a linha de base não mudou desde a migration (estrutura, dados e páginas);
  - `/`, `/login`, `/busca` e `/favoritos` com 200, e as 6 páginas de produto com 200;
  - `/admin` e `/admin/produtos` levam ao login, e o modo demonstração continua;
  - as três referências em `/ia/estilos/` com 200: o código novo está no ar;
  - a rota da IA sem sessão responde 401, e o registro está vazio;
  - `qualidade` e `segredos` verdes na `main`, nos dois commits.
- **A ferramenta continua desligada pelo código**, seja qual for a configuração da Vercel:
  - a trava fechada (`CHAMADAS_REAIS.liberadas = false` no `a2efdda`) impede o provedor real;
  - o simulado é recusado em qualquer build de produção.
- **Com a Ana:** conferir no painel que o botão "IA" não aparece nas fotos dos produtos. O painel da produção pede o segundo fator, e esta conferência não entra nele.

**Requisito da etapa 8** (decisão da Ana, 2026-12-30): **o provedor real só no ambiente Production da Vercel, inclusive depois da liberação da trava.** Desenvolvimento, testes e prévias ficam sem nenhuma possibilidade de chamada real.

- [F] **Hoje:** com a trava fechada, nenhuma chamada real é possível em nenhum ambiente.
  - As prévias ficam sempre desligadas.
  - Num build de produção, o provedor real só liga no Production da Vercel.
  - [F] **A lacuna:** fora de um build de produção (o `next dev`), a regra atual aceitaria `IA_FOTOS=openai` com a chave, depois de liberada a trava.
- **O que a etapa 8 precisa fazer, junto com a liberação da trava** (feito no #98, `c5756f9`, com a trava ainda fechada; seção 5.10):
  - exigir `VERCEL_ENV=production` para o provedor real em qualquer build, inclusive fora do de produção;
  - com testes de que o provedor real fica desligado nos outros casos, mesmo com a trava liberada e a chave: `next dev` sem `VERCEL_ENV` ou com `VERCEL_ENV=development`, `NODE_ENV=test`, as prévias e o `next start` local;
  - o `pnpm dev:local` continua fixando o simulado e a chave vazia;
  - [R] a chave nova só no ambiente Production da Vercel. Com a regra acima, uma chave no `.env.local` ou nas prévias não faria chamada nenhuma.

**O que falta e as limitações:**
- **Nada foi validado com a API real.**
  - A qualidade das instruções adicionais só se conhece na etapa 8, numa das gerações já previstas, com autorização.
  - O código de erro da moderação da OpenAI também fica para essa etapa.
- **A exibição da versão gerada na loja pela otimização da Vercel** e no Safari do iOS também ficam para a etapa 8 (seção 5.7, ponto 3).
- **A migration está em produção desde 2026-12-30** (etapa 7), com a ferramenta desligada. Ligar depende da etapa 8, com autorização própria.
- **Com a ferramenta desligada,** o salvamento não consulta o registro (ele pode nem existir ainda no banco de produção). O manifesto da OpenAI continua marcando o `ia-`.
- **O aviso de sucesso** (o `sonner` do painel, no topo da tela) cobre por alguns segundos os botões de zoom do editor. É o padrão do painel, e ficou como está.
- **No simulado sem exemplos,** cada "versão" é a própria foto: serve para testar o fluxo, não o resultado.
- **O Safari e o iOS** não foram testados num navegador WebKit; a foto deles foi conferida contra a saída do codificador que o WebKit usa (revisão pré-integração, acima). Vale incluir o Safari na validação da etapa 8.

### 5.10 A etapa 8: configuração e validação operacional (procedimento aprovado pela Ana em 2026-12-30, com ajustes)

**Situação** (2026-12-30, 20:05 UTC): **etapa 8 concluída funcionalmente.** A ferramenta está ativa em produção para o uso normal, dentro dos limites (decisão da Ana). Fica pendente só a conferência da cobrança oficial no painel da OpenAI, que atrasa até 24 h. Decisões finais da Ana: a imagem fica no catálogo, a ferramenta segue ativa e a chave da prova é revogada por ela.

**Registro da validação** (2026-12-30, horários em UTC):
- **As configurações, confirmadas pela Ana:**
  - **na Vercel:** `OPENAI_API_KEY` protegida e `IA_FOTOS=openai`, as duas só no Production;
  - **na OpenAI:**
    - o projeto de produção, com limite rígido mensal de US$ 3 e alertas em US$ 1 e US$ 2,50;
    - só o `gpt-image-2.6-sunburst` permitido;
    - a chave restrita às imagens;
    - a recarga automática desativada.
- **18:41:12:** o #99 mesclado por squash (`d416f48`, árvore idêntica à do `d6b23a1`), com a `segredos` verde. O deploy de ativação terminou às 18:41:37.
  - A loja e as 6 páginas de produto seguiram normais, e a rota da IA continuou recusando quem não tem sessão.
  - O registro ainda estava vazio.
- **A geração**, uma só, autorizada pela Ana e feita por ela no painel:
  - a Caneta Avião, no Cenário decorativo com Off-white e as instruções adicionais da Ana;
  - [F] concluída em 30,7 s.
  - A Ana aprovou a qualidade e a fidelidade, e as instruções foram atendidas.
- **O salvamento** foi feito pela Ana depois da aprovação, com a mensagem "Produto atualizado!".
  - Na primeira conferência, o produto ainda não tinha sido salvo: a versão estava só no formulário. Ela foi salva em seguida, sem nova geração.

**Os critérios** [F, conferidos por leitura no banco, no Storage e na loja]:

| Critério | Resultado |
|---|---|
| 1. A geração | ✅ Uma chamada, concluída em 30,7 s, sem erro e sem nova tentativa |
| 2. A fidelidade e as instruções | ✅ Aprovadas pela Ana |
| 3. O registro | ✅ `concluida`, com o modelo, `decorativo`, `offwhite`, os presets `2026-12-28` e `com_instrucoes`. Custo real de US$ 0,06242, igual ao recalculado pelo uso e abaixo da reserva de US$ 0,12 (sem revisão). Entrada de 1.396 tokens (476 de texto e 920 da foto, o que bate com a foto de 720×1280) e saída de 1.756. O id do pedido presente |
| 4. A procedência | ✅ O arquivo `products/ia-38bcdaac-….webp`, em 1024×1024 e com 77.174 bytes. O SHA-256 é igual ao do registro, o manifesto C2PA da OpenAI está presente, e o caminho ficou ligado à geração |
| 5. A loja | ✅ A imagem está na página do produto. A otimização da Vercel responde 200 em todos os tamanhos usados (de 32 a 3.840 px de largura pedida, servidos até 1024×1024): WebP com o Accept do Safari e AVIF com o do Chrome |
| 6. A cota | ✅ "1 de 40 gerações utilizadas" (a Ana viu na tela); uma linha no registro |
| 7. A cobrança | ⏳ No painel da OpenAI, em até 24 h; o custo do projeto deve ser de até US$ 0,0624 |
| 8. A linha de base | ✅ Só as mudanças esperadas (abaixo) |

**A Caneta Avião depois do salvamento** [F]:
- 3 imagens: as 2 originais, iguais e na mesma ordem entre si, e a gerada na posição 2, logo depois da capa, como previsto.
- A capa é a mesma, e a segunda original passou para a terceira posição.
- Os demais dados são iguais, campo por campo, aos do backup de antes: nome, categoria, preço, prazos, situação, descrição e os campos e o formato da personalização.
  - A única diferença é a `versao` da personalização, que foi de 2 para 3. É o controle de edição simultânea que o banco sobe a cada salvamento (migration `20261223000000`).

**As mudanças na produção** (linha de base `20-04-03` contra a `18-04-35`, de antes da geração), todas esperadas:
- uma linha em `ia_chamadas`;
- os dados de `products` (a imagem nova e a `versao`);
- uma linha em `personalizacao_historico`, gravada pelo gatilho a cada salvamento;
- o contador `catalogo_versao`;
- um arquivo a mais no Storage, com exatamente os 77.174 bytes do WebP.

Nada mais mudou: as estruturas, as contas e as outras tabelas continuam iguais, e não houve arquivos órfãos nem imagens descartadas.

**Limitações e observações:**
- **A cobrança oficial** ainda não foi conferida: o painel da OpenAI atrasa. É o critério 7.
- **O navegador usado na geração** não ficou registrado. A exibição no Safari e no Chrome foi conferida pelo formato que a otimização serve a cada um, não por inspeção visual nos dois.
- **O Safari do iPhone** não foi testado. Uma foto que o servidor não aceite é recusada antes da reserva, sem cobrança.
- **"Adicionar ao produto" só põe a versão no formulário,** e é "Salvar" que grava. O aviso "Imagens geradas com IA ainda não salvas" já existe.
  - [I] Foi o que atrasou o salvamento.
  - [R] Por ora, nenhuma mudança: a versão continuou no formulário, e nada se perdeu.
- **A posição da versão:** gerada a partir da capa, ela entra logo depois e empurra a segunda original para a terceira posição.
- **Uma geração** prova a integração, não a qualidade em todos os estilos. A avaliação representativa da prova continua valendo, e cada imagem segue com aprovação humana.
- **A imagem gerada fica como fotografia adicional da Caneta Avião** (decisão da Ana, 2026-12-30).
- **A chave da prova é revogada pela Ana, direto na OpenAI** (decisão de 2026-12-30). A de produção continua. Mesmo antes da revogação, a regra do Production já impedia chamadas com ela fora da Vercel, inclusive no `next dev`. Depois, a linha dela no `.env.local` fica inerte.

**O uso normal:**
- a ferramenta fica ativa, dentro da cota do app (40 gerações e US$ 3 por mês) e do limite rígido do projeto na OpenAI (US$ 3);
- uma vez por mês, o registro é conferido com o painel da OpenAI;
- desligar segue a desativação abaixo: revogar a chave e depois o revert da liberação, pré-autorizado para problemas relevantes.

**As decisões da Ana** (2026-12-30), que ajustam a proposta inicial desta seção:
- **Os limites:**
  - o interno, de US$ 3 e 40 gerações por mês, já no código;
  - o limite rígido do projeto na OpenAI, de **US$ 3**, onde eu tinha proposto US$ 5;
  - alertas em US$ 1 e US$ 2,50;
  - a recarga automática desativada;
  - a reserva de US$ 0,12 por geração, condicionada aos preços vigentes.
- **A validação:**
  - **uma geração paga**, na **Caneta Avião**: a foto original mostra a peça inteira, o que evita a ambiguidade de reconstrução das partes cortadas da Angel;
  - **o estilo e a paleta:** Cenário decorativo, Off-white quente;
  - **as instruções adicionais:** "Utilize apenas uma pequena dobra de tecido de linho bege no canto superior esquerdo, sem flores ou outros elementos decorativos. Mantenha a iluminação suave, a composição minimalista e preserve integralmente o produto.";
  - **nenhuma nova geração automática**, nem depois de uma falha sem cobrança. Uma segunda geração depende de necessidade concreta, justificada, e de nova autorização.
- **O navegador:** a geração usa o navegador da administração da loja. O Safari é requisito secundário, conferido sem chamadas pagas.
- **O salvamento (opção A):** a imagem gerada entra na Caneta Avião como imagem adicional, **só depois de a Ana aprovar a qualidade visual e a fidelidade**.
  - As imagens originais, a capa e os demais dados do produto ficam preservados.
  - Uma imagem insatisfatória não é salva.
  - Depois da validação, a Ana decide se a imagem fica no catálogo.
- **A cota:** com o registro vazio, a tela mostra "0 de 40 gerações utilizadas" e, depois da geração, "1 de 40 gerações utilizadas". O "39 de 40" da versão anterior desta seção estava errado.
- **A operação:**
  - o revert de emergência da liberação fica pré-autorizado, para problemas relevantes de segurança, cobrança ou integridade;
  - depois da aprovação funcional e da conferência da cobrança, a ferramenta continua ativa para o uso normal, dentro dos limites.

**A avaliação dessas decisões** (contra o código):
- **O limite de US$ 3 na OpenAI**, igual à cota do app, é a escolha melhor.
  - [F] O app conta cada geração pelo pior caso e recusa a reserva que passaria de US$ 3. O gasto real fica, portanto, abaixo do que o app registra.
  - A OpenAI só bloqueia se a conta do app subestimar o custo, por exemplo depois de um aumento de preço. Com US$ 5, ela nunca atuaria dentro das 40 gerações.
  - **Primeiro efeito, o mês:** [F] a cota do app vira o mês no horário de Brasília, e [I] a OpenAI provavelmente no UTC. Só pesaria com muito uso nas últimas 3 horas de um mês.
  - **Segundo efeito, a mensagem:** [F] o bloqueio da OpenAI (429) aparece como "A OpenAI recusou esta foto" e conta US$ 0,12 na cota. É conservador. [R] Fica como está: se aparecer, é o sinal para conferir a cobrança.
- **A Caneta Avião:**
  - [F] A foto já foi enviada na prova, então não há exposição nova.
  - As instruções se conferem sozinhas. O estilo deixa o modelo escolher "um ou dois elementos [...] linho, papel texturizado ou pequenas flores secas", e pedir só o linho no canto superior esquerdo dá um efeito fácil de verificar.
  - [F] O texto passa na conferência do servidor (213 de 500 caracteres), sem avisos.
- **A opção A:**
  - [F] O editor exige a conferência a 100% antes de "Adicionar ao produto". Nada vai ao Storage nem ao banco antes de salvar o produto.
  - [F] A versão entra logo depois da foto de origem e nunca a substitui. Gerada a partir da capa, a capa continua, e a segunda foto original passa para a terceira posição.
  - [F] A versão vai ao servidor com os bytes que a OpenAI devolveu, sem novo preparo: a impressão digital bate, e o arquivo recebe o `ia-`.
  - [F] O Storage de produção libera a foto original para o editor (`access-control-allow-origin: *`).
  - [F] A otimização da Vercel cobre o caminho `products/`, onde já há 3 imagens salvas pelo painel.
- **O Safari:**
  - [F] Num teste local (2026-12-30), o Safari do Mac esperou pedidos de 45 s, 90 s sem nenhum dado no meio e 90 s com um sinal a cada 15 s. O servidor confirmou que nenhuma conexão foi fechada.
  - O limite de 60 s dos relatos antigos do WebKit não se reproduz nesta versão, e a rota não muda (decisão da Ana). A geração mais lenta da prova levou 41 s.

**Fase 0. Preparação** ✅ (PR #98).
- **A restrição em duas camadas:**
  - a configuração (`lerConfiguracaoDasFotos`) só liga `IA_FOTOS=openai` com `NODE_ENV=production` e `VERCEL_ENV=production` juntos (`noProductionDaVercel`);
  - o cliente da OpenAI (`provedorOpenAI`) recusa o endereço real fora desse ambiente, antes de qualquer envio.
- **Os testes:** com a trava liberada e a chave, o provedor real fica desligado em nove ambientes fora do Production. Com as regras anteriores, os testes novos reprovam.
- **Uma conferência só de leitura**, num script local fora do Git: o registro, o custo recalculado pelo uso, o arquivo salvo e a loja.

**Fase 1. A restrição em produção** ✅
- O #98 mesclado por squash às 16:48:56 UTC (`c5756f9`); deploy às 16:49:23.
- A loja normal, a rota da IA com 401 sem sessão e o registro vazio.

**Fase 2. OpenAI** ✅ (a Ana, 2026-12-30, pelo relato dela: o projeto de produção e a chave nova).
- O desenho é o do projeto da prova, segundo o aviso da Ana em 2026-12-27: limite rígido, só o modelo permitido e a chave restrita a `/v1/images`.
- Aqui, o limite rígido é de **US$ 3** por mês, com alertas em US$ 1 e US$ 2,50 e a recarga automática desligada.
- A chave foi copiada direto para a Vercel.
- [F] O código aceita a chave no formato `sk-` seguido de letras, números, `_` e `-`, o que inclui as chaves de projeto (`sk-proj-…`).

**Fase 3. Vercel** ✅ (a Ana, 2026-12-30): `OPENAI_API_KEY` e `IA_FOTOS` cadastradas, com um redeploy.
- [F] O redeploy é do `c5756f9`, com sucesso às 18:02:51 UTC, e a trava fechada.
- [F] Nenhum commit da `main` teve a trava liberada.
- O que a Ana confirma, porque eu não vejo o painel:
  - as duas variáveis só no Production, a chave como sensível;
  - nada em Preview nem em Development;
  - o Fluid Compute ligado;
  - as variáveis de sistema expostas.

**Fase 4. Conferências antes de liberar** ✅ (2026-12-30, 18:05 UTC, só leitura).
- **Os preços oficiais** do `gpt-image-2.6-sunburst` são os do código: US$ 5 por milhão de tokens de texto, US$ 8 de imagem de entrada e US$ 30 de saída. As edições pela API de imagens não têm desconto de cache, o que mantém a conta do app por cima.
- **A linha de base** (`linha-de-base-2026-12-30-18-04-35`) não mudou desde a de 05:06, depois da migration: estrutura, dados, Storage e páginas.
- **O registro:** vazio, sem nenhuma imagem `ia-` nos produtos, com RLS e sem policies, e as funções só para a `service_role`.
- **A CI** verde na `main` (`c5756f9`).
- **O isolamento dos ambientes:**
  - [F] o código liga o provedor real só no Production da Vercel (testes da fase 0);
  - [F] o `pnpm dev:local` fixa o simulado e a chave vazia.

**Fase 5. A liberação** ✅ (autorização: o merge do PR da liberação; #99, `d416f48`, 18:41:12 UTC).
- **O PR:**
  - `CHAMADAS_REAIS.liberadas = true`;
  - os testes da trava: o valor desta versão e o comportamento com ela fechada;
  - este registro.
- **O merge liga a ferramenta,** com as variáveis do Production. A geração deve vir logo depois do deploy.
- **Conferências, sem custo:**
  - a loja;
  - a rota com 401 sem sessão;
  - o registro vazio;
  - a Ana, logada no painel, abre `/api/admin/ia/fotos`, que deve mostrar `"disponivel": true`, `"simulado": false` e a cota com `"usadas": 0`;
  - o botão "IA" aparece nas fotos, e o editor mostra "0 de 40 gerações utilizadas".
  - Se `disponivel` vier `false`, falta configuração no Production: a variável, o formato da chave ou as variáveis de sistema. Corrige-se sem custo.

**Fase 6. A validação** ✅ (autorização: a geração paga e o envio da foto da Caneta Avião; registro acima).
- **Os passos:**
  1. a foto da Caneta Avião com a peça inteira e o botão "IA";
  2. o Cenário decorativo, o Off-white quente e as instruções da Ana;
  3. Gerar, uma vez, sem fechar o editor nem a aba até o fim;
  4. a conferência a 100%;
  5. só com a qualidade e a fidelidade aprovadas, "Adicionar ao produto" e salvar;
  6. a página do produto no navegador da administração e no Safari.
- **Se a imagem não for satisfatória:** fechar o editor sem adicionar. Nada é salvo, e a geração conta na cota e na cobrança.
- **Depois de qualquer falha:** parar e reportar, sem nova tentativa.
- **O custo esperado:** cerca de US$ 0,07, abaixo da reserva de US$ 0,12.

**Critérios de aprovação** (todos):
1. **A geração:** conclui no navegador da administração, sem erro, em menos de 270 s.
2. **O resultado:** a Ana aprova a fidelidade (critérios da seção 5.7), e as instruções aparecem: uma dobra de linho no canto superior esquerdo, sem flores nem outros elementos.
3. **O registro:** uma linha `concluida`, com:
   - o modelo, o modo `decorativo`, a paleta `offwhite`, os presets `2026-12-28` e `com_instrucoes` verdadeiro;
   - o custo real até US$ 0,12 e igual ao recalculado pelo uso;
   - a saída com 1.756 tokens, o id do pedido presente e nenhum erro.
4. **A procedência** (se salva):
   - o arquivo `products/ia-<uuid>.webp` na Caneta Avião, em 1024×1024;
   - o SHA-256 igual ao do registro;
   - o manifesto C2PA da OpenAI presente;
   - o caminho ligado à geração;
   - as imagens originais e a capa preservadas.
5. **A loja** (se salva):
   - a imagem na página do produto;
   - a otimização da Vercel com 200, com o Accept do Safari e com o do Chrome;
   - a Ana vê a imagem no navegador da administração e no Safari.
6. **A cota:** o editor mostra "1 de 40 gerações utilizadas".
7. **A cobrança:** em até 24 h (o painel da OpenAI atrasa), o custo do projeto até o valor registrado. O cálculo do app erra para cima. Se o painel mostrar mais, os preços são revistos.
8. **A linha de base:** só as mudanças esperadas.
   - Uma linha no registro.
   - Se salva, também uma imagem na Caneta Avião e um arquivo no Storage.

**Em caso de falha:** parar e reportar sempre, sem nova geração.

| Sintoma | Custo | O que fazer |
|---|---|---|
| A foto recusada antes do envio (metadados ou dimensões) | nenhum | Desligar (passo 2 da desativação) e corrigir no local |
| "Indisponível" (401 ou 403) | nenhum | A Ana confere a chave e o ambiente das variáveis. Uma nova tentativa só com o aval dela |
| "A OpenAI recusou" (moderação ou limite) | pode ter havido | Decidir com a Ana. Se a causa provável forem as instruções, reformular antes de qualquer nova autorização |
| "Sem resposta" (incerta) | a reserva conta | Conferir no painel da OpenAI e no registro |
| O custo acima da reserva | o real | A ferramenta pausa sozinha (a revisão). Retomar exige gravar `revisada_em` no banco de produção, com autorização própria, depois de rever a reserva e os preços no código |
| A fidelidade reprovada | o da geração | Não salvar. A ferramenta fica ligada ou é desligada, conforme a decisão da Ana sobre os presets |
| A exibição falha (otimização ou Safari) | o da geração | Remover a imagem do produto pelo painel e salvar. Desligar se o problema for do formato; a alternativa é pedir PNG (seção 5.7, ponto 3) |

**A desativação**, na ordem:
1. **Imediata,** em segundos e sem deploy: a Ana revoga a chave de produção na OpenAI.
   - [F] O código trata 401 e 403 como "sem cobrança": a tela mostra "A edição com IA está indisponível", e a tentativa não conta na cota.
2. **Definitiva:** o revert do commit da liberação, com a trava fechada de novo, em PR, merge e deploy.
   - Fica pré-autorizado pela Ana para problemas relevantes de segurança, cobrança ou integridade.
3. **A limpeza:** a Ana tira `IA_FOTOS` e `OPENAI_API_KEY` do Production. Não precisa de redeploy, porque a trava já fechou.
4. **As conferências:**
   - a loja;
   - a rota com 401;
   - o registro: uma reserva em aberto vira "incerta" em 10 minutos.

O Instant Rollback da Vercel fica só para o caso de o revert estar indisponível.
- [F] No Hobby, ele volta só ao deploy anterior.
- [F] Ele também desliga a atribuição automática do domínio de produção. Depois dele, é preciso promover de novo um deploy.

**Depois da aprovação:**
- a ferramenta continua ativa, dentro da cota do app e do limite do projeto na OpenAI (decisão da Ana);
- uma vez por mês, o registro é conferido com o painel da OpenAI;
- a Ana decide se a imagem da validação fica no catálogo.

**Riscos e limitações:**
- **A restrição depende de `NODE_ENV` e `VERCEL_ENV`.** [F] Alguém pode definir as duas à mão num `next start` local com uma chave. Seria um ato deliberado, não um acidente.
  - A única chave fora da Vercel é a da prova, no `.env.local`.
  - [R] Revogá-la depois da validação, já que a de produção a substitui. A decisão é da Ana.
- **A validação é uma geração.** [I] Prova a integração, não a qualidade em todos os estilos. A avaliação representativa da prova continua valendo, e cada imagem segue com aprovação humana.
- **O Safari do iPhone não foi testado.**
  - [F] Uma foto que o servidor não aceita é recusada antes da reserva, sem cobrança.
  - O primeiro uso no iPhone faz essa verificação.
- **A leitura do WebP da OpenAI, com o manifesto, pela otimização da Vercel** só se confirma depois de salvar. Uma falha deixa a imagem quebrada na página pública até a remoção, que é conferida logo depois do salvamento.
- **As prévias usam o banco de produção.** Continuam desligadas pelo código, e os testes cobrem isso.

**As autorizações:**
- **feitas:**
  - a preparação;
  - o merge do #98;
  - a configuração das credenciais, pela Ana;
  - o revert de emergência, pré-autorizado;
  - o merge do PR da liberação (fase 5, feito);
  - a geração paga e o envio da foto da Caneta Avião (fase 6, feita);
- **pendente:** nenhuma autorização. Uma nova geração no uso normal fica a critério da Ana, dentro da cota.

## 6. Pré-requisitos e estado

| Pré-requisito | Estado (2026-12-22; em produção desde então, #92) |
|---|---|
| P1. Envio de imagens confiável | ✅ **Em produção desde 2026-12-22** (#92). O navegador reduz cada foto (lado maior de até 2.000 px, WebP ou JPEG) e tira os metadados da câmera. A tela limita a 3,5 MB e 12 imagens novas por gravação. O servidor confere tipo pelos bytes e tamanho (3 MB) antes de enviar qualquer arquivo. O bucket aceita só JPEG, PNG e WebP até 5 MiB, e o `bodySizeLimit` caiu para 4 MB. Uma recusa do Storage agora aparece e o produto não é gravado sem o arquivo. A limpeza da onda 3 continua valendo: num envio interrompido, os arquivos enviados e o da falha (que pode ter sido gravado sem resposta) viram órfãos certos e saem pela reserva sob a trava, com lápide |
| Descrição manual | ✅ **Em produção desde 2026-12-22** (#92). Coluna `products.descricao`, `salvar_produto` com a chave `descricao` (o app anterior continua gravando), formulário, página do produto e meta descrição |
| SEC-12 | ✅ **Em produção desde 2026-12-22** (#92). `REVOKE EXECUTE` de `handle_new_user` (visitante, cliente, service role); o gatilho continua criando o cadastro do cliente |
| P2. SEC-18 | ✅ **Em produção desde 2026-12-22** (#92). O autenticador foi ativado numa das duas contas de administração; a outra segue sem acesso de administração até ativar. MFA (TOTP) obrigatório em todo o painel, com ativação pela própria conta (sem bloqueio) e `is_admin()` aceitando só o token de uma sessão verificada (aal2) que ainda existe e está ligada a um fator verificado. A ativação encerra as outras sessões da conta; uma sessão encerrada não cadastra fator, e o token dela deixa de valer na hora [F]. Publicado na ordem do procedimento (`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md` §4) |
| Catálogo local de exemplo | ✅ `pnpm catalogo:exemplo`: a estrutura do catálogo de demonstração depois da etapa 3a, sem dados pessoais e com imagens substitutas geradas pelo script |
| P3. Controle de custos | ⬜ **Desenho detalhado em 2026-12-28 (seção 5.4), sem implementação.** Um registro `ia_chamadas` no banco, compartilhado pelas duas ferramentas, com reserva antes da chamada sob trava, uma geração por vez, chave de idempotência, expiração das reservas para o pior caso e cota mensal por ferramenta (proposta para as imagens: US$ 3 e 40 gerações). O interruptor fica desligado por padrão, e a chave fica só em Production. A cota é o controle principal; os créditos e os limites da OpenAI são uma segunda camada, porque o bloqueio deles não é instantâneo [F]. A prova de conceito já aplica a mesma regra num registro local. **Revisto em 2026-12-28 (seção 5.7):** o registro e as funções só pelo servidor, a reserva justificada pelo pior caso medido e a cota com um número só |
| P4. Provedor simulado nos testes | ⬜ Na primeira integração, compartilhado pelas duas ferramentas: o provedor simulado nos testes, na CI e no desenvolvimento sem chave, e o cliente real testado contra o servidor falso da OpenAI da prova de conceito (seção 5.4) |

## 7. Provedores, custos e limites (pesquisa de 2026-12-22)

**Texto.** Estimativa de 2.000 tokens de entrada e até 1.500 de saída por geração.

| Modelo | US$ por 1M tokens (entrada / saída) | Por geração | Dados na API |
|---|---|---|---|
| Claude Haiku 5.5 | 0,10 / 0,50 | ≈ 0,001 | não treinam o modelo; apagados em até 30 dias |
| GPT-6 Luna | 0,10 / 0,50 | ≈ 0,001 | não treinam por padrão; 30 dias de retenção |
| Teto, se necessário: Claude Sonnet 5.5 | 2 / 10 | ≈ 0,02 | como o Haiku |

Com ~30 gerações de uso, o custo fica em centavos. **Conferido em 2026-12-30:** o GPT-6 Luna continua a US$ 0,10 e US$ 0,50 (seção 4.1). A avaliação inicial, com os dois modelos e cerca de 12 casos repetidos, fica abaixo de US$ 1. A compra mínima de créditos pesa mais que o uso [I].

**Imagens (revisto em 2026-12-27, pela documentação oficial da OpenAI):**
- **Modelos [F]:**
  - o `gpt-image-1` foi desligado em 2026-10-23, e o `gpt-image-2` está obsoleto, com desligamento em 2027-02-10;
  - os atuais são o 2.6 Sunburst ("Detailed image editing", o indicado para edições precisas) e o 2.6 Flare (para velocidade).
  - Os US$ 0,17 a 0,21 da OpenAI registrados em 2026-12-22 eram de modelos antigos.
- **Preços do 2.6 [F]:**
  - saída em 1024×1024: US$ 0,043 em média qualidade, 0,053 em alta, 0,094 em `xhigh` e 0,21 em `max`;
  - entrada: imagem a US$ 8 e texto a US$ 5 por milhão de tokens. O número de tokens da foto de entrada não é publicado; vem no `usage` da resposta.
- **Tempo [F, pelo resumo do guia]:** até cerca de 2 minutos por imagem. Na rodada inicial, de 29 s a 32 s.
- **Parâmetros da edição [F, conferidos em 2026-12-28]:**
  - `output_format` png (o padrão), jpeg ou webp, com `output_compression` de 0 a 100 para jpeg e webp;
  - `input_fidelity` é legado e deve ser omitido a partir do GPT Image 2;
  - `complexity` low, medium ou high (o padrão no 2.6), sem custo à parte. A OpenAI avisa que a complexidade alta pode introduzir mudanças indesejadas;
  - `size` auto (o padrão), 1024×1024, 1536×1024 ou 1024×1536, e tamanhos próprios no 2.6 (lados múltiplos de 16, proporção entre 1:3 e 3:1);
  - `n` de 1 a 10 por pedido. A integração usa 1;
  - `mask` existe, mas no GPT Image é só orientação: o modelo pode não seguir o contorno com precisão;
  - `background` auto, opaque ou transparent.
- **Acesso [F]:**
  - não funciona no nível gratuito;
  - pode exigir a verificação da organização;
  - a compra mínima de créditos é US$ 5, sem reembolso e com validade de 1 ano.
- **Dados:** seção 5.2.
- **Outros provedores** (Gemini, FLUX Kontext; US$ 0,03 a 0,05 por imagem em 2026-12-22) só entram se a OpenAI falhar na fidelidade ou tiver outra limitação relevante.
- A e B, que custam US$ 0, saíram do caminho principal.

**Plataformas, sem custo:**
- **Vercel Hobby** (conferido de novo em 2026-12-28):
  - corpo de até 4,5 MB por requisição, motivo do P1, e também por resposta, salvo as respostas em stream [F];
  - funções de 300 s, que é ao mesmo tempo o padrão e o máximo, com o Fluid compute [F];
  - uso não comercial, compatível com o portfólio.
- **Supabase Free:**
  - Storage de 1 GB, 50 MB por arquivo e 5 GB de tráfego;
  - sem transformação de imagens;
  - TOTP gratuito;
  - tempo limite de sessão só no Pro.

## 8. Avaliação (enxuta)

- **Descrições:**
  - os 6 produtos do catálogo (dados públicos) e uns 6 casos fictícios: sem material, complemento contraditório, instrução escondida no complemento;
  - duas rodadas por modelo;
  - a Ana lê às cegas e escolhe, pelos critérios: nenhuma afirmação sem origem, nenhum preço ou prazo, e texto bom para a loja.
- **Imagens:**
  - quatro peças reais, depois da autorização de cada foto, revistas pela Ana na galeria, pelos critérios da seção 5.2;
  - de forma progressiva: uma geração por foto primeiro, e as demais só conforme os resultados. ✅ Rodada inicial em 2026-12-27, aprovada pela Ana em 2026-12-28 (estética, preliminar);
  - ✅ a avaliação complementar dos modos A e C e das paletas, com 7 chamadas, em 2026-12-28 (seção 5.5). A avaliação da Ana, em três critérios separados (a qualidade visual, a fidelidade e o layout), está pendente;
  - ✅ gerações encerradas em 2026-12-28, com 11 chamadas. A avaliação é representativa: as combinações não geradas ficam marcadas, sem validação individual (seção 5.7);
  - imagens fictícias geradas por código servem para os testes automáticos.
- **Reavaliação:** a cada troca de modelo ou de instrução, com os mesmos casos e com autorização própria das chamadas.

## 9. Próximas etapas (cada uma com autorização própria)

1. ✅ Revisão e publicação da preparação técnica (P1, descrição, SEC-12 e o MFA), na ordem do procedimento do SEC-18: concluídas em 2026-12-22 (#92).
2. Ativação do segundo fator nas contas de administração: ✅ numa delas em 2026-12-22. A outra fica pendente e, até ativar, não age como administração.
3. Prova de conceito do tratamento local (A e B): ✅ avaliada pela Ana em 2026-12-27. Não atende; o PR #94 foi fechado sem merge.
4. Prova de conceito da edição generativa: ✅ preparada em 2026-12-27 (#95: script, provedor simulado e galeria; testada sem chamadas reais).
   - ✅ Rodada inicial em 2026-12-27: uma geração padrão por produto, US$ 0,2567 no total.
   - ✅ Avaliação da Ana em 2026-12-28: satisfatória, e o escopo foi revisto para três modos e quatro paletas (seção 5).
   - ✅ Galeria melhorada (comparação grande, vitrine simulada) e protótipo local da edição no painel, sem chamadas novas.
   - ✅ Avaliação complementar em 2026-12-28: as sete chamadas autorizadas, US$ 0,4573 (seção 5.5). A galeria ganhou o mapa das gerações, as versões em abas e juntas, a vitrine com estilos e os custos. O protótipo foi refeito (seção 5.6).
   - ✅ Gerações encerradas em 2026-12-28, com 11 chamadas e US$ 0,7140 (decisão da Ana, seção 5.7). A validação passa a ser representativa, e os pontos técnicos da implementação ficaram registrados.
   - ✅ Instruções adicionais incluídas no MVP pela Ana em 2026-12-29: desenho na seção 5.8 e campo no protótipo, sem chamadas. A implementação vai junto com a integração.
   - ✅ Seção 5.8 aprovada com três ressalvas e implementação local do MVP completo em 2026-12-29 (seção 5.9): a migration testada no banco local, a rota, o editor no formulário, as instruções adicionais e os testes, sem chamadas pagas. Num PR próprio, para revisão.
   - **Próximo:** a avaliação da Ana, em três critérios separados: a qualidade visual das imagens, a fidelidade de cada uma (eliminatória) e o layout do editor. Dela saem os modos e as paletas que entram no painel.
5. Depois da avaliação da Ana, a sequência da seção 5.7:
   - a aprovação da interface e a consolidação dos requisitos;
   - a integração da **Edição de fotografias com IA** ao formulário (seção 5.4), com as instruções adicionais (seção 5.8) e com P3 e P4 compartilhados pelas duas ferramentas. A implementação é local, com o provedor simulado, num PR, e os testes não fazem chamadas pagas;
   - a publicação, com autorização própria, com a ferramenta desligada. No lançamento, só os modos e as paletas aprovados;
   - a validação mínima com a API real, com autorização própria.
6. Sugestão de descrição: **proposta aprovada e implementação local em 2026-12-30** (seção 4.1), com o `gpt-6-luna`, o simulado nos testes e 3 chamadas de validação, no lugar da avaliação comparativa. A publicação segue a sequência da seção 4.1, com autorização própria.

**Continuam dependendo de autorização própria:**
- chamadas pagas;
- envio de fotos reais a provedores externos (cada foto da prova de conceito tem autorização específica);
- implementação definitiva das ferramentas de IA;
- migrations e alterações em produção;
- merge e publicação.

## 10. Fontes

- Vercel: [limites das funções](https://vercel.com/docs/functions/limitations), [preços do AI Gateway](https://vercel.com/docs/ai-gateway/pricing)
- Next.js 16: [`maxDuration`](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/maxDuration) (as Server Actions seguem o valor da página)
- Supabase: [preços](https://supabase.com/pricing), [MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Google: [preços do Gemini](https://aistudio.google.com/docs/pricing), [teto de gasto](https://blog.google/innovation-and-ai/technology/developers-tools/more-control-over-gemini-api-costs/)
- OpenAI: [preços](https://developers.openai.com/api/docs/pricing), [geração de imagens](https://developers.openai.com/api/docs/guides/image-generation), [referência da edição](https://developers.openai.com/api/reference/resources/images/methods/edit), [2.6 Sunburst](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst), [2.6 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare), [entradas de imagem](https://developers.openai.com/api/docs/guides/images-vision), [dados na API](https://developers.openai.com/api/docs/guides/your-data), [códigos de erro](https://developers.openai.com/api/docs/guides/error-codes), [créditos pré-pagos](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing), [limites de gasto](https://developers.openai.com/api/docs/guides/spend-limits), [chaves da API](https://developers.openai.com/api/docs/guides/api-keys), [projetos e permissões das chaves](https://help.openai.com/en/articles/8867743-assign-api-key-permissions), [verificação da organização](https://help.openai.com/en/articles/10910291-api-organization-verification), [compartilhamento de dados](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai)
- Anthropic: [retenção na API](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention)
- Imagens: [FLUX Kontext na fal.ai](https://fal.ai/models/fal-ai/flux-pro/kontext), [Photoroom](https://photoroom.com/api/api-pricing-transition), [BiRefNet-lite ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)
