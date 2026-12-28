# Ferramentas de IA da administração: MVP

> Proposta aprovada pela Ana em 2026-12-22, com os ajustes da seção 2. **Revista em 2026-12-27:** depois da avaliação da Ana, as imagens passam do tratamento local (A e B) para a **edição generativa**, com um só estilo e aprovação humana de cada resultado (seções 2 e 5). **Revista em 2026-12-28:** depois da rodada inicial, aprovada pela Ana, a ferramenta passa a ter três modos de edição e quatro paletas, numa só integração (seções 2 e 5). Registra o escopo, as decisões, os pré-requisitos e o estado de cada um. Autor: Claude (Anthropic), a pedido da Ana; revisores: ChatGPT e Antigravity.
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
| Fora do escopo | Referências de estilo enviadas pela administração, estilos personalizados ou por categoria, editor de pedidos, outros formatos, geração em lote, banners e conteúdo promocional. Continuam no planejamento evolutivo |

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

## 5. Edição de fotografias com IA (edição generativa e direção fotográfica)

**Objetivo (revisto em 2026-12-28):** uma ferramenta simples de edição generativa e direção fotográfica. Ela parte da foto real do produto e produz uma foto profissional em poucos tratamentos predefinidos, com a identidade visual da marca e fidelidade ao produto. Não é um editor fotográfico: não troca só o fundo, e também não expõe parâmetros técnicos.

**Os três modos:**

| Modo | O que faz | Paleta | Para quê | Estado |
|---|---|---|---|---|
| **A. Melhorar a original** | Mantém o cenário. Melhora a luz, a exposição, as cores, a nitidez e o enquadramento, e reduz sombras e distrações sem mudar o ambiente de forma significativa | Não | Foto com um cenário aproveitável | A validar |
| **B. Fotografia de estúdio** | Troca o cenário por um fundo profissional e minimalista, com luz difusa e sombras naturais, e padroniza a composição | Sim | O caso geral do catálogo | **Validado de forma preliminar** na rodada inicial, com o off-white (seção 5.2) |
| **C. Cenário decorativo** | Compõe uma cena profissional com poucos elementos decorativos discretos, em harmonia com a paleta. O produto é o elemento principal | Sim | Destaque e variedade na vitrine | A validar |

**As paletas (só em B e C):** off-white quente (o padrão), branco neutro, rosa suave e lavanda. Elas orientam a composição, sem prometer a reprodução exata de uma cor ou de um cenário.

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
1. A administração seleciona uma foto do produto e escolhe **Editar fotografia com IA**.
2. Escolhe o modo, em cartões com um exemplo e uma frase.
3. Escolhe a paleta, por amostras de cor, quando o modo tiver.
4. Gera a imagem, com a indicação de que está processando.
5. Compara o resultado com a original, ampliado e com zoom.
6. Usa o resultado, descarta ou pede uma nova geração.
7. A imagem aprovada entra no formulário, e o produto é salvo pelo fluxo normal.

Estúdio e off-white vêm marcados, então o caso comum se resolve com um clique. A tela mostra as falhas e o consumo da cota com clareza. O protótipo local dessa experiência fica ao lado da galeria (`prototipo.html`, seção 5.2).

O produto original fica preservado. Nenhuma imagem é salva sozinha, substitui a original ou é publicada sem aprovação humana.

### 5.1 A prova anterior: tratamento local (A e B), PR #94 fechado sem merge

*As letras A e B desta seção são da prova anterior e não têm relação com os modos A, B e C da seção 5.*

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

**Estado (2026-12-28, PR #95):**
- **Rodada inicial (2026-12-27):** executada com a autorização da Ana, numa conta própria: organização verificada, compartilhamento de dados desligado, projeto exclusivo com limite rígido de US$ 3, só o modelo da prova liberado e a chave restrita a `/v1/images`. Foram quatro gerações, todas concluídas, por US$ 0,2567.
- **Avaliação da Ana (2026-12-28):** satisfatória na qualidade fotográfica, na consistência estética, no tempo e no custo. Ela valida de forma preliminar o modo Estúdio com o off-white.
- **Ainda não validados:** a fidelidade definitiva de cada imagem (abaixo), os modos A e C e as outras três paletas (seção 5.5).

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
- **O arquivo:** PNG de 1,15 MB a 1,6 MB, com um manifesto C2PA da OpenAI (bloco `caBX`, ~21 KB) que identifica a imagem como gerada por IA. O preparo do painel, que regrava a imagem, apagaria esse manifesto (seção 5.4).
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
   - a foto enviada e os resultados lado a lado, grandes (cada quadro com quase metade da largura da tela), com zoom sincronizado e o custo e o tempo de cada geração;
   - a separação entre a avaliação estética e a validação de fidelidade, com a lista dos itens;
   - a **vitrine simulada**, com o cartão da busca e das coleções da loja: as fotos atuais numa linha e as editadas na outra;
   - a referência do ChatGPT, na linha da Caneta Angel, se o arquivo for indicado na lista;
   - ao lado, o **protótipo da edição no painel** (`prototipo.html`): o fluxo inteiro (modo, paleta, gerar, comparar, conferir, usar), sem IA e sem rede, com o resultado real da Caneta Angel no modo Estúdio e as falhas simuladas.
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
- **Custo previsto:** em torno de US$ 1 a 1,50, se as 13 chamadas forem usadas. **Medido na rodada inicial:** US$ 0,061 a 0,065 por geração; com isso, as 13 ficariam em cerca de US$ 0,85.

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
1. **No navegador**, o formulário prepara a foto escolhida, se precisar, e a envia com o modo, a paleta e uma chave de idempotência.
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
| Configuração | `src/server/ia/configuracao.ts` (só no servidor) | O interruptor `IA_FOTOS` (só `1` liga; ausente ou outro valor, desligado), a `OPENAI_API_KEY` e o provedor (`simulado` nos testes, na CI e no desenvolvimento sem chave). Lidos em tempo de execução, sem o prefixo `NEXT_PUBLIC_` (a lição do HIG-20) |
| Provedor da OpenAI | `src/server/ia/openai-imagens.ts` | O cliente da prova de conceito, que já foi testado contra o servidor falso: `fetch`, sem dependência nova e sem nova tentativa automática. O endereço é fixo, o redirecionamento é recusado, o tempo limite é de 240 s, e as mensagens de erro saem sem o pedaço da chave |
| Provedor simulado | `src/server/ia/simulado.ts` | Sem rede: uma imagem de teste e um uso plausível |
| Registro e cota | Migration nova: tabela `ia_chamadas`, funções `ia_reservar` e `ia_concluir` | A regra do teto da prova de conceito, no banco, sob trava (abaixo) |
| Ação | Server Action `editarFotoComIA` | Faz a ordem acima. O `maxDuration` vai na página do produto [F: no Next 16, as Server Actions seguem o da página]; o padrão e o máximo da Vercel Hobby já são de 300 s [F] |
| Tela | O diálogo do formulário do produto | A experiência do protótipo, com os componentes do painel |

**O pedido, fixo** (a administração não vê):
- `gpt-image-2.6-sunburst`, 1024×1024, `quality` high, `n` 1 e `store: false`;
- **saída em WebP** (`output_format: "webp"`, com `output_compression` de 0 a 100 [F]). A compressão é escolhida na avaliação complementar; a proposta é 90. [I] O arquivo deve ficar em centenas de KB, contra 1,15 MB a 1,6 MB do PNG;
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
- **O que vai para a OpenAI:** só a foto (preparada, sem metadados) e a instrução. Não vão o nome, o preço, o nome do arquivo nem dados de clientes.

**Custos, cota e chamadas duplicadas** (a regra da prova, no banco):
- **O registro `ia_chamadas`:** uma linha por chamada, com:
  - a ferramenta, a conta e o produto;
  - os parâmetros: o modo, a paleta, a versão dos presets e o modelo;
  - o estado: reservada, concluída, recusada, incerta ou sem cobrança;
  - o custo reservado e o real, o uso em tokens, o id do pedido, o código de erro e as datas.

  Não guarda imagens, o texto do pedido (a versão dos presets basta para reconstruí-lo) nem dados pessoais. Só as duas funções escrevem nele.
- **`ia_reservar`** (exige `is_admin()` e roda sob `pg_advisory_xact_lock`):
  - **uma geração por vez na loja:** recusa se houver outra reservada há menos de 10 min. Isso também cobre duas abas e o clique duplo;
  - **a chave de idempotência é única:** o mesmo pedido não sai duas vezes;
  - **expiração:** uma reserva com mais de 10 min (acima dos 300 s da função) vira incerta e passa a contar pelo pior caso;
  - **cota mensal:** recusa se o comprometido do mês, somado à reserva nova, passar da cota em dólares ou do número de gerações. O comprometido é o custo real das concluídas mais o reservado das demais, sem as que não tiveram cobrança.
- **`ia_concluir`:**
  - só a conta que reservou, e só de "reservada" para um estado final;
  - grava o uso e o custo real, pelos preços versionados no código. A cobrança oficial é a do painel da OpenAI.
- **Valores propostos** [R]:
  - reserva fixa de US$ 0,10 por geração (o medido foi de US$ 0,061 a 0,065);
  - cota mensal de **US$ 3 e 40 gerações**. A Ana confirma os números na implementação;
  - o diálogo mostra a cota usada.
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
| Recusa do provedor (filtro ou pedido inválido) | "A OpenAI recusou esta foto" | Conta pelo pior caso: a cobrança de erros não é documentada |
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
  - não passa de novo pelo preparo, que regravaria a imagem e apagaria o manifesto C2PA. [R] Manter o manifesto: ele identifica a edição por IA e não traz dado pessoal. [I] O WebP pode não trazer o manifesto; isso é conferido na avaliação complementar.
- **Nada vai ao Storage antes do salvamento.** Um resultado descartado, ou aceito e não salvo, nunca é gravado. O salvamento usa o caminho de hoje (o formulário já trata assim os arquivos novos [F]):
  - a conferência, o limite de 3,5 MB por gravação e o envio;
  - o `salvar_produto`;
  - a limpeza dos órfãos.

  Não há limpeza nova a construir. A contrapartida é que uma interrupção perde o resultado, de uns US$ 0,07 [R: aceitável]. Guardar o resultado numa área temporária exigiria um bucket privado e uma limpeza própria, e fica para quando houver necessidade.
- **A original fica:**
  - a ferramenta nunca remove nem troca uma imagem;
  - a administração decide a ordem (a capa) e pode remover imagens pelo formulário, como hoje [I: a leitura da regra "o produto original deve permanecer preservado"];
  - o arquivo gerado é gravado com o prefixo `ia-` no nome, para o painel reconhecê-lo e não oferecer uma edição sobre outra.
- **Storage:** o plano Free tem 1 GB [F], e cada resultado aprovado ocupa centenas de KB [I].

**Testes e CI:**
- **Presets (unidade):**
  - toda combinação leva o bloco de fidelidade;
  - o A não aceita paleta;
  - o B com off-white difere do texto validado na rodada inicial só na lista do que preservar.
- **Registro e cota** (testes do banco, em `supabase/tests/`):
  - a reserva e uma geração por vez;
  - a cota em dólares e em número;
  - a idempotência e a expiração;
  - só a própria conta conclui;
  - quem não é administração é recusado.
- **Ação:**
  - o provedor simulado;
  - o cliente real contra o servidor falso da OpenAI da prova: o pedido, os erros, o tempo esgotado e a chave fora das mensagens.
- **Tela:** o fluxo do protótipo, de ponta a ponta, com o simulado.
- **A CI nunca tem a chave:** sem o interruptor e a chave, nada sai.

**O que se compartilha com a sugestão de descrições, sem abstração prematura:**
- **Agora:**
  - o registro `ia_chamadas` e as funções de reserva e conclusão, com a coluna `ferramenta` e uma cota para cada ferramenta;
  - o módulo de configuração, com um interruptor por ferramenta e as chaves só no servidor;
  - os estados das chamadas;
  - o padrão de testes: o simulado e o servidor falso.
- **Depois:** o cliente do provedor, os presets e a tela. Edição de imagem e geração de texto são APIs diferentes, e o provedor do texto ainda não foi escolhido. Uma interface comum de provedor só vale quando a segunda ferramenta existir e mostrar o que de fato se repete.

**Ordem proposta** (cada passo com autorização própria):
1. A avaliação complementar (seção 5.5).
2. A implementação local, com o simulado e um PR.
3. A revisão, depois a migration em produção e o merge, com a chave só em Production e o interruptor desligado.
4. Ligar o interruptor e conferir com uma foto autorizada.

No começo, só o Estúdio com off-white aparece. Os outros modos e paletas entram conforme forem validados.

### 5.5 Avaliação complementar dos modos e paletas (proposta, não executada)

**Objetivo:** validar o modo A, o modo C e as paletas branco neutro, rosa suave e lavanda com o menor número de chamadas.

**As fotos:** as mesmas quatro da rodada inicial, já preparadas e conferidas pela Ana. Os textos são novos, então o envio precisa de uma autorização nova.

**As chamadas** (recomendado: 7; mínimo: as 5 primeiras):

| # | Foto | Modo | Paleta | O que mostra |
|---|---|---|---|---|
| 1 | Caneta Angel | A | — | O A na peça de referência |
| 2 | Caneta Angel | C | off-white | O C ao lado do B já gerado, na mesma peça e na mesma paleta |
| 3 | Caneta Angel | B | branco neutro | Só a paleta muda: mesma peça e mesmo modo do resultado #1 |
| 4 | Caneta Angel | B | rosa suave | Idem |
| 5 | Caneta Angel | B | lavanda | Idem |
| 6 | Placa personalizada | C | lavanda | O C e uma paleta colorida numa peça transparente com reflexos (o ponto 2 da seção 5.3) |
| 7 | Letra Nome | A | — | O A com texto personalizado. Se a Ana achar outra das quatro fotos com um cenário mais aproveitável, ela entra no lugar |

**Como:**
- uma chamada por vez; a primeira de cada modo novo vai sozinha, e o custo real é conferido antes das outras;
- todas em WebP, com compressão 90, o que valida o formato da integração sem chamadas a mais.

**A galeria:**
- a matriz da Caneta Angel: a original, o A, o B e o C, e as quatro paletas lado a lado;
- a vitrine com as opções;
- os exemplos reais nos cartões do protótipo.

**Custo:**
- **Por chamada:** cerca de US$ 0,066 (o medido), com uma reserva conservadora de US$ 0,19.
- **As 7:** cerca de US$ 0,46, com até US$ 1,33 reservados. A prova inteira fica em cerca de US$ 0,72, em 11 de 13 chamadas, dentro do teto de US$ 3.
- **As 5:** cerca de US$ 0,33.

**A preparação, depois da aprovação e sem chamadas:**
- o script passa a aceitar modo e paleta, com os presets abaixo, e saída em WebP;
- o teste ponta a ponta é ampliado;
- a galeria ganha a matriz.

**Os textos propostos:** o B com off-white é o texto validado, com a lista do que preservar ampliada pelas regras da seção 5. Cada instrução é a junção dos blocos:
- **Abertura:**
  - A: "Melhore esta foto para uma fotografia profissional de catálogo, em formato quadrado."
  - B e C: "Transforme esta foto em uma fotografia profissional de catálogo, em formato quadrado."
- **Cena:**
  - **A:** "Mantenha o cenário, a superfície e os objetos da foto. Melhore a iluminação, a exposição, as cores e a nitidez, suavize sombras duras e retire pequenas distrações, como poeira, manchas e reflexos indesejados, sem mudar o ambiente. Ajuste o enquadramento ao quadrado, com a peça centralizada."
  - **B:** "Substitua o fundo por uma superfície {paleta}, com cenário minimalista e elegante, luz difusa e sombra suave e natural."
  - **C:** "Componha um cenário fotográfico profissional sobre uma superfície {paleta}, com poucos elementos decorativos discretos ao fundo, fora de foco e afastados da peça, como {decoração}, em harmonia com a paleta, luz difusa e sombra suave e natural. A peça é o elemento principal: nítida, centralizada e em destaque."
  - **{paleta}:**
    - off-white: "neutra e clara, em tom off-white quente" (o texto validado);
    - branco: "branca e neutra";
    - rosa: "clara, em tom rosa suave";
    - lavanda: "clara, em tom lavanda suave".
  - **{decoração}:** proposta "tecido de linho, papel texturizado ou pequenas flores secas". É uma escolha da Ana.
- **Fidelidade** (todos): "Preserve exatamente a peça e tudo o que faz parte dela: formato, proporções, cores, materiais, desenhos, textos, glitter, transparências, reflexos, acessórios e a quantidade de elementos."
- **Transparência:**
  - B e C: "Nas partes transparentes, mostre o novo fundo."
  - A: "Nas partes transparentes, mantenha o que aparece através delas."
- **Restrições** (todos): "Não adicione, remova nem redesenhe nenhum elemento da peça. Se ela estiver cortada na foto, mantenha o corte encostado na borda da imagem, sem inventar a parte que falta."
- **Restrições do modo:**
  - A: "Não acrescente objetos ao cenário."
  - C: "Não use objetos parecidos com o produto, como canetas, chaveiros, letras, placas, pingentes ou correntes, nem objetos que toquem a peça ou pareçam acompanhá-la na compra."

## 6. Pré-requisitos e estado

| Pré-requisito | Estado (2026-12-22; em produção desde então, #92) |
|---|---|
| P1. Envio de imagens confiável | ✅ **Em produção desde 2026-12-22** (#92). O navegador reduz cada foto (lado maior de até 2.000 px, WebP ou JPEG) e tira os metadados da câmera. A tela limita a 3,5 MB e 12 imagens novas por gravação. O servidor confere tipo pelos bytes e tamanho (3 MB) antes de enviar qualquer arquivo. O bucket aceita só JPEG, PNG e WebP até 5 MiB, e o `bodySizeLimit` caiu para 4 MB. Uma recusa do Storage agora aparece e o produto não é gravado sem o arquivo. A limpeza da onda 3 continua valendo: num envio interrompido, os arquivos enviados e o da falha (que pode ter sido gravado sem resposta) viram órfãos certos e saem pela reserva sob a trava, com lápide |
| Descrição manual | ✅ **Em produção desde 2026-12-22** (#92). Coluna `products.descricao`, `salvar_produto` com a chave `descricao` (o app anterior continua gravando), formulário, página do produto e meta descrição |
| SEC-12 | ✅ **Em produção desde 2026-12-22** (#92). `REVOKE EXECUTE` de `handle_new_user` (visitante, cliente, service role); o gatilho continua criando o cadastro do cliente |
| P2. SEC-18 | ✅ **Em produção desde 2026-12-22** (#92). O autenticador foi ativado numa das duas contas de administração; a outra segue sem acesso de administração até ativar. MFA (TOTP) obrigatório em todo o painel, com ativação pela própria conta (sem bloqueio) e `is_admin()` aceitando só o token de uma sessão verificada (aal2) que ainda existe e está ligada a um fator verificado. A ativação encerra as outras sessões da conta; uma sessão encerrada não cadastra fator, e o token dela deixa de valer na hora [F]. Publicado na ordem do procedimento (`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md` §4) |
| Catálogo local de exemplo | ✅ `pnpm catalogo:exemplo`: a estrutura do catálogo de demonstração depois da etapa 3a, sem dados pessoais e com imagens substitutas geradas pelo script |
| P3. Controle de custos | ⬜ **Desenho detalhado em 2026-12-28 (seção 5.4), sem implementação.** Um registro `ia_chamadas` no banco, compartilhado pelas duas ferramentas, com reserva antes da chamada sob trava, uma geração por vez, chave de idempotência, expiração das reservas para o pior caso e cota mensal por ferramenta (proposta para as imagens: US$ 3 e 40 gerações). O interruptor fica desligado por padrão, e a chave fica só em Production. A cota é o controle principal; os créditos e os limites da OpenAI são uma segunda camada, porque o bloqueio deles não é instantâneo [F]. A prova de conceito já aplica a mesma regra num registro local |
| P4. Provedor simulado nos testes | ⬜ Na primeira integração, compartilhado pelas duas ferramentas: o provedor simulado nos testes, na CI e no desenvolvimento sem chave, e o cliente real testado contra o servidor falso da OpenAI da prova de conceito (seção 5.4) |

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
  - a avaliação complementar dos modos A e C e das paletas, com 5 a 7 chamadas (seção 5.5);
  - imagens fictícias geradas por código servem para os testes automáticos.
- **Reavaliação:** a cada troca de modelo ou de instrução, com os mesmos casos.

## 9. Próximas etapas (cada uma com autorização própria)

1. ✅ Revisão e publicação da preparação técnica (P1, descrição, SEC-12 e o MFA), na ordem do procedimento do SEC-18: concluídas em 2026-12-22 (#92).
2. Ativação do segundo fator nas contas de administração: ✅ numa delas em 2026-12-22. A outra fica pendente e, até ativar, não age como administração.
3. Prova de conceito do tratamento local (A e B): ✅ avaliada pela Ana em 2026-12-27. Não atende; o PR #94 foi fechado sem merge.
4. Prova de conceito da edição generativa: ✅ preparada em 2026-12-27 (#95: script, provedor simulado e galeria; testada sem chamadas reais).
   - ✅ Rodada inicial em 2026-12-27: uma geração padrão por produto, US$ 0,2567 no total.
   - ✅ Avaliação da Ana em 2026-12-28: satisfatória, e o escopo foi revisto para três modos e quatro paletas (seção 5).
   - ✅ Galeria melhorada (comparação grande, vitrine simulada) e protótipo local da edição no painel, sem chamadas novas.
   - **Próximo:** a autorização da avaliação complementar (seção 5.5) e a escolha dos elementos decorativos do modo C. A conferência de fidelidade das quatro imagens fica com a Ana, na galeria.
5. Depois da avaliação complementar:
   - a integração da **Edição de fotografias com IA** ao formulário (seção 5.4), com P3 e P4 compartilhados pelas duas ferramentas. A implementação é local, com o provedor simulado, num PR;
   - a publicação, com autorização própria. No começo, só os modos e as paletas validados.
6. Sugestão de descrição: continua planejada, com o escopo aprovado. Primeiro com o provedor simulado; depois, uma avaliação comparativa antes de escolher o modelo.

**Continuam dependendo de autorização própria:**
- chamadas pagas;
- envio de fotos reais a provedores externos (cada foto da prova de conceito tem autorização específica);
- implementação definitiva das ferramentas de IA;
- merge e publicação.

## 10. Fontes

- Vercel: [limites das funções](https://vercel.com/docs/functions/limitations), [preços do AI Gateway](https://vercel.com/docs/ai-gateway/pricing)
- Next.js 16: [`maxDuration`](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/maxDuration) (as Server Actions seguem o valor da página)
- Supabase: [preços](https://supabase.com/pricing), [MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Google: [preços do Gemini](https://aistudio.google.com/docs/pricing), [teto de gasto](https://blog.google/innovation-and-ai/technology/developers-tools/more-control-over-gemini-api-costs/)
- OpenAI: [preços](https://developers.openai.com/api/docs/pricing), [geração de imagens](https://developers.openai.com/api/docs/guides/image-generation), [referência da edição](https://developers.openai.com/api/reference/resources/images/methods/edit), [2.6 Sunburst](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst), [2.6 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare), [entradas de imagem](https://developers.openai.com/api/docs/guides/images-vision), [dados na API](https://developers.openai.com/api/docs/guides/your-data), [códigos de erro](https://developers.openai.com/api/docs/guides/error-codes), [créditos pré-pagos](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing), [limites de gasto](https://developers.openai.com/api/docs/guides/spend-limits), [chaves da API](https://developers.openai.com/api/docs/guides/api-keys), [projetos e permissões das chaves](https://help.openai.com/en/articles/8867743-assign-api-key-permissions), [verificação da organização](https://help.openai.com/en/articles/10910291-api-organization-verification), [compartilhamento de dados](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai)
- Anthropic: [retenção na API](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention)
- Imagens: [FLUX Kontext na fal.ai](https://fal.ai/models/fal-ai/flux-pro/kontext), [Photoroom](https://photoroom.com/api/api-pricing-transition), [BiRefNet-lite ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)
