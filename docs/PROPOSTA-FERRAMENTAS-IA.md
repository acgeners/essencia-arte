# Ferramentas de IA da administração: MVP

> Proposta aprovada pela Ana em 2026-12-22, com os ajustes da seção 2. **Revista em 2026-12-27:** depois da avaliação da Ana, as imagens passam do tratamento local (A e B) para a **edição generativa**, com um só estilo e aprovação humana de cada resultado (seções 2 e 5). Registra o escopo, as decisões, os pré-requisitos e o estado de cada um. Autor: Claude (Anthropic), a pedido da Ana; revisores: ChatGPT e Antigravity.
>
> **Transparência:** quem propôs e implementou é um modelo da Anthropic, e um dos provedores avaliados é a Anthropic. Por isso a avaliação de texto compara sempre com um modelo de outro provedor, e a escolha é da Ana.

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação · [L] questão jurídica

## 1. Escopo do MVP

Duas funções, integradas primeiro à edição do produto no painel:

1. **Foto profissional do produto** (edição generativa, desde 2026-12-27).
   - Parte da foto real do produto e aplica um único estilo de catálogo, predefinido.
   - Troca fundo, luz e enquadramento, preservando o que o cliente compra.
   - Mostra o original ao lado do resultado.
   - O resultado só entra no formulário depois da aprovação, e nunca substitui a original sozinho.
2. **Descrição dos produtos.**
   - Usa os dados cadastrados e as informações complementares da administração.
   - Gera um texto comercial sem inventar características.
   - O texto é editável e só é salvo depois da aprovação.

A IA nunca grava nada: o resultado aprovado entra no formulário, e a gravação segue o fluxo normal do produto (`salvar_produto`, com a conferência de versão EA009).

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

**Sugestão por IA (próxima etapa, depois da prova de conceito):**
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

## 5. Foto profissional do produto (edição generativa)

**Objetivo (2026-12-27):** transformar a foto amadora de um produto real numa foto profissional de catálogo. Não é só tirar o fundo ou padronizar o enquadramento.

**O estilo, um só:**
- quadrado (1:1), como a loja mostra as imagens;
- fundo neutro e claro, off-white quente, com composição minimalista e elegante;
- luz difusa de estúdio e sombras suaves e naturais;
- enquadramento profissional e aparência fotográfica realista;
- transparências e reflexos da resina bem resolvidos.

**O que preservar, tanto quanto possível:**
- formato, dimensões relativas e proporções;
- cores e materiais;
- textos, nomes e desenhos personalizados;
- glitter, transparências e reflexos;
- correntes, pompons e outros acessórios;
- a quantidade de elementos e as características físicas da peça.

Partes ausentes da foto não são completadas, e nenhuma característica é inventada.

**O fluxo pretendido no painel:**
1. A administração escolhe uma foto do produto e clica em **Gerar foto profissional**.
2. A IA edita a foto no estilo predefinido.
3. O painel mostra a original e o resultado lado a lado, com zoom 1:1.
4. A administração usa o resultado, descarta ou pede uma nova geração.
5. O resultado aprovado entra no formulário como imagem nova, e o salvamento segue o fluxo normal do produto.

A original fica preservada. Nenhuma imagem gerada substitui a original sozinha nem é publicada sem aprovação.

### 5.1 A prova anterior: tratamento local (A e B), PR #94 fechado sem merge

- **O que foi testado (2026-12-22):**
  - **A:** enquadramento e ajuste de luz, sem recorte;
  - **B:** recorte local com o BiRefNet-lite (MIT) e troca do fundo.
  - As duas rodaram neste computador, sem custo e sem a foto sair do aparelho. A galeria trazia as 14 fotos dos 6 produtos publicados, já processadas.
- **Achados [F, por medidas]:**
  - **As fotos atuais do catálogo não são de estúdio.** O fundo tem luminância de 95 a 171 (escala até 255) e textura ou variação (dispersão de 10 a 45). Cinco das 14 fotos estão em resolução de WhatsApp (704 a 851 px de largura). O A pensado para fundo claro estourava essas fotos (até 45% dos pontos acima de 250) e teve de virar um ajuste conservador.
  - **B não roda no navegador.** O modelo tem pico de ~4,2 GB, acima dos 4 GB do WebAssembly de 32 bits. No WebGPU, as implementações pedem 11 e 17 buffers por shader, e a GPU da Apple oferece 10. Na prova, B rodou com o `onnxruntime` nativo, num servidor local.
- **Avaliação da Ana (2026-12-27):** A melhora a foto, mas ela continua amadora. B isola a peça, mas não chega a uma foto profissional convincente.
- **Destino:**
  - o PR #94 foi fechado sem merge, e o ramo `poc-imagens` fica no GitHub como registro;
  - os arquivos locais (`poc/imagens/local/`, fora do Git: o modelo, as bibliotecas e as cópias processadas das fotos) ficam no disco por enquanto;
  - da prova anterior, só o zoom sincronizado da galeria foi reaproveitado.

### 5.2 A nova prova de conceito (`poc/imagens-ia`)

**Estado (2026-12-27, PR #95):** testada só com fotos fictícias e um provedor simulado. A Ana aprovou o avanço para a preparação da rodada real, com o texto original só na Caneta Angel e o genérico nas outras. As quatro fotos foram preparadas neste computador, sem rede, e estão numa galeria local de conferência. Nenhuma chamada real foi feita, e nenhuma foto real foi enviada. A rodada inicial depende da configuração da conta pela Ana e da autorização das fotos e dos custos. Instruções em [`poc/imagens-ia/LEIAME.md`](../poc/imagens-ia/LEIAME.md).

**Como funciona:**
1. **Preparar:** cada foto passa pelo mesmo preparo do painel (`src/lib/catalogo/preparar-imagem.ts`), num Chromium sem tela e sem rede: orientação aplicada, lado maior de até 2.000 px, WebP e nenhum metadado. O resultado é exatamente o que seria enviado.
2. **Gerar:** uma chamada por vez, só para as fotos com o envio autorizado, e só se couber no teto.
3. **Galeria:** uma página local, aberta direto do disco, com a foto enviada e os resultados lado a lado, zoom sincronizado, custo e tempo de cada geração e uma linha de consistência entre produtos.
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
- **Custo previsto:** em torno de US$ 1 a 1,50, se as 13 chamadas forem usadas.

**Limitações:**
- [F] A documentação não diz qual modelo o ChatGPT usa. Lá, um modelo de conversa pode reescrever o pedido; na rota de edição, o texto vai direto. [I] O resultado do teste no ChatGPT pode não se repetir. A galeria mostra o resultado dele ao lado, na linha da Caneta Angel.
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

### 5.3 A integração, se a prova passar (desenho, sem implementação)

| Necessidade | O que já existe ou o que muda |
|---|---|
| Só administração verificada | `requireAdmin` com a sessão aal2 (SEC-18) |
| Foto de entrada leve e sem metadados | O P1 já entrega até 2.000 px, WebP, até 3 MB e sem metadados [F, `src/lib/catalogo/imagens.ts`] |
| 4,5 MB de corpo na Vercel | A entrada já cabe. O resultado deve ser pedido em WebP comprimido [I: centenas de KB] |
| Até cerca de 2 min por geração | Funções de até 300 s na Vercel Hobby (pesquisa de 2026-12-22). Sem processamento pesado no servidor, ao contrário de B |
| Salvar só depois de aprovar | O resultado entra no formulário como imagem nova e segue o salvamento atual, com a limpeza de órfãos. Um resultado descartado não chega ao Storage [I, a confirmar na implementação] |
| Custos, cotas e chamadas duplicadas | P3, mais uma geração por vez por conta. A regra do teto da prova de conceito serve de base |
| Testes | P4: provedor simulado, compartilhado com a descrição |
| Tamanho do resultado | A página do produto mostra a imagem a até metade da tela [F, `product-gallery.tsx`]. Com isso, 1024 px atendem à maioria das telas [I] |
| Novo | Uma ação no servidor com o interruptor desligado por padrão, a chave só no servidor, o SDK oficial da OpenAI, `store: false` e a comparação no formulário |

## 6. Pré-requisitos e estado

| Pré-requisito | Estado (2026-12-22; em produção desde então, #92) |
|---|---|
| P1. Envio de imagens confiável | ✅ **Em produção desde 2026-12-22** (#92). O navegador reduz cada foto (lado maior de até 2.000 px, WebP ou JPEG) e tira os metadados da câmera. A tela limita a 3,5 MB e 12 imagens novas por gravação. O servidor confere tipo pelos bytes e tamanho (3 MB) antes de enviar qualquer arquivo. O bucket aceita só JPEG, PNG e WebP até 5 MiB, e o `bodySizeLimit` caiu para 4 MB. Uma recusa do Storage agora aparece e o produto não é gravado sem o arquivo. A limpeza da onda 3 continua valendo: num envio interrompido, os arquivos enviados e o da falha (que pode ter sido gravado sem resposta) viram órfãos certos e saem pela reserva sob a trava, com lápide |
| Descrição manual | ✅ **Em produção desde 2026-12-22** (#92). Coluna `products.descricao`, `salvar_produto` com a chave `descricao` (o app anterior continua gravando), formulário, página do produto e meta descrição |
| SEC-12 | ✅ **Em produção desde 2026-12-22** (#92). `REVOKE EXECUTE` de `handle_new_user` (visitante, cliente, service role); o gatilho continua criando o cadastro do cliente |
| P2. SEC-18 | ✅ **Em produção desde 2026-12-22** (#92). O autenticador foi ativado numa das duas contas de administração; a outra segue sem acesso de administração até ativar. MFA (TOTP) obrigatório em todo o painel, com ativação pela própria conta (sem bloqueio) e `is_admin()` aceitando só o token de uma sessão verificada (aal2) que ainda existe e está ligada a um fator verificado. A ativação encerra as outras sessões da conta; uma sessão encerrada não cadastra fator, e o token dela deixa de valer na hora [F]. Publicado na ordem do procedimento (`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md` §4) |
| Catálogo local de exemplo | ✅ `pnpm catalogo:exemplo`: a estrutura do catálogo de demonstração depois da etapa 3a, sem dados pessoais e com imagens substitutas geradas pelo script |
| P3. Controle de custos | ⬜ Desenho aprovado, sem implementação: créditos pré-pagos sem recarga automática, cota no banco reservada antes da chamada e interruptor desligado por padrão. A cota é o controle principal; os créditos e os limites da OpenAI são uma segunda camada, porque o bloqueio deles não é instantâneo [F]. A prova de conceito das imagens já aplica a mesma regra num registro local (seção 5.2): reserva antes do envio e pior caso para o que ficar sem confirmação |
| P4. Provedor simulado nos testes | ⬜ Na primeira integração (imagens ou descrição), compartilhado pelas duas. A prova de conceito das imagens já tem um provedor simulado e, nos testes, um servidor falso da OpenAI |

## 7. Provedores, custos e limites (pesquisa de 2026-12-22)

**Texto.** Estimativa de 2.000 tokens de entrada e até 1.500 de saída por geração.

| Modelo | US$ por 1M tokens (entrada / saída) | Por geração | Dados na API |
|---|---|---|---|
| Claude Haiku 5.5 | 0,10 / 0,50 | ≈ 0,001 | não treinam o modelo; apagados em até 30 dias |
| GPT-6 Luna | 0,10 / 0,50 | ≈ 0,001 | não treinam por padrão; 30 dias de retenção |
| Teto, se necessário: Claude Sonnet 5.5 | 2 / 10 | ≈ 0,02 | como o Haiku |

Com ~30 gerações de uso, o custo fica em centavos. A avaliação inicial, com os dois modelos e cerca de 12 casos repetidos, fica abaixo de US$ 1. A compra mínima de créditos pesa mais que o uso [I].

**Imagens (revisto em 2026-12-27, pela documentação oficial da OpenAI):**
- **Modelos [F]:**
  - o `gpt-image-1` foi desligado em 2026-10-23, e o `gpt-image-2` está obsoleto, com desligamento em 2027-02-10;
  - os atuais são o 2.6 Sunburst ("Detailed image editing", o indicado para edições precisas) e o 2.6 Flare (para velocidade).
  - Os US$ 0,17 a 0,21 da OpenAI registrados em 2026-12-22 eram de modelos antigos.
- **Preços do 2.6 [F]:**
  - saída em 1024×1024: US$ 0,043 em média qualidade, 0,053 em alta, 0,094 em `xhigh` e 0,21 em `max`;
  - entrada: imagem a US$ 8 e texto a US$ 5 por milhão de tokens. O número de tokens da foto de entrada não é publicado; vem no `usage` da resposta.
- **Tempo [F, pelo resumo do guia]:** até cerca de 2 minutos por imagem.
- **Acesso [F]:**
  - não funciona no nível gratuito;
  - pode exigir a verificação da organização;
  - a compra mínima de créditos é US$ 5, sem reembolso e com validade de 1 ano.
- **Dados:** seção 5.2.
- **Outros provedores** (Gemini, FLUX Kontext; US$ 0,03 a 0,05 por imagem em 2026-12-22) só entram se a OpenAI falhar na fidelidade ou tiver outra limitação relevante.
- A e B, que custam US$ 0, saíram do caminho principal.

**Plataformas, sem custo:**
- **Vercel Hobby:**
  - corpo de até 4,5 MB por requisição, motivo do P1;
  - funções de até 300 s;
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
  - de forma progressiva: uma geração por foto primeiro, e as demais só conforme os resultados;
  - imagens fictícias geradas por código servem para os testes automáticos.
- **Reavaliação:** a cada troca de modelo ou de instrução, com os mesmos casos.

## 9. Próximas etapas (cada uma com autorização própria)

1. ✅ Revisão e publicação da preparação técnica (P1, descrição, SEC-12 e o MFA), na ordem do procedimento do SEC-18: concluídas em 2026-12-22 (#92).
2. Ativação do segundo fator nas contas de administração: ✅ numa delas em 2026-12-22. A outra fica pendente e, até ativar, não age como administração.
3. Prova de conceito do tratamento local (A e B): ✅ avaliada pela Ana em 2026-12-27. Não atende; o PR #94 foi fechado sem merge.
4. Prova de conceito da edição generativa: ✅ preparada em 2026-12-27 (#95: script, provedor simulado e galeria; testada sem chamadas reais).
   - ✅ Aprovada a preparação da rodada real; fotos preparadas localmente e galeria de conferência aberta.
   - **Próximo:** a conta, os créditos e a chave, pela Ana (lista no [LEIAME](../poc/imagens-ia/LEIAME.md)), e a autorização das fotos e dos custos.
   - Depois, a rodada inicial: uma geração padrão por produto. A primeira chamada vai sozinha; as estimativas são recalculadas e conferidas antes das outras três. Em seguida, a avaliação na galeria.
5. Se a prova passar:
   - P3 e P4, compartilhados pelas duas ferramentas;
   - a integração do **Gerar foto profissional** ao formulário (seção 5.3);
   - a publicação, com autorização própria.
6. Sugestão de descrição: continua planejada, com o escopo aprovado. Primeiro com o provedor simulado; depois, uma avaliação comparativa antes de escolher o modelo.

**Continuam dependendo de autorização própria:**
- chamadas pagas;
- envio de fotos reais a provedores externos (cada foto da prova de conceito tem autorização específica);
- implementação definitiva das ferramentas de IA;
- merge e publicação.

## 10. Fontes

- Vercel: [limites das funções](https://vercel.com/docs/functions/limitations), [preços do AI Gateway](https://vercel.com/docs/ai-gateway/pricing)
- Supabase: [preços](https://supabase.com/pricing), [MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Google: [preços do Gemini](https://aistudio.google.com/docs/pricing), [teto de gasto](https://blog.google/innovation-and-ai/technology/developers-tools/more-control-over-gemini-api-costs/)
- OpenAI: [preços](https://developers.openai.com/api/docs/pricing), [geração de imagens](https://developers.openai.com/api/docs/guides/image-generation), [referência da edição](https://developers.openai.com/api/reference/resources/images/methods/edit), [2.6 Sunburst](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst), [2.6 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare), [entradas de imagem](https://developers.openai.com/api/docs/guides/images-vision), [dados na API](https://developers.openai.com/api/docs/guides/your-data), [códigos de erro](https://developers.openai.com/api/docs/guides/error-codes), [créditos pré-pagos](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing), [limites de gasto](https://developers.openai.com/api/docs/guides/spend-limits), [chaves da API](https://developers.openai.com/api/docs/guides/api-keys), [projetos e permissões das chaves](https://help.openai.com/en/articles/8867743-assign-api-key-permissions), [verificação da organização](https://help.openai.com/en/articles/10910291-api-organization-verification), [compartilhamento de dados](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai)
- Anthropic: [retenção na API](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention)
- Imagens: [FLUX Kontext na fal.ai](https://fal.ai/models/fal-ai/flux-pro/kontext), [Photoroom](https://photoroom.com/api/api-pricing-transition), [BiRefNet-lite ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)
