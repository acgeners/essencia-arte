# Ferramentas de IA da administração: MVP

> Proposta aprovada pela Ana em 2026-12-22, com os ajustes da seção 2. Registra o escopo, as decisões, os pré-requisitos e o estado de cada um. Autor: Claude (Anthropic), a pedido da Ana; revisores: ChatGPT e Antigravity.
>
> **Transparência:** quem propôs e implementou é um modelo da Anthropic, e um dos provedores avaliados é a Anthropic. Por isso a avaliação de texto compara sempre com um modelo de outro provedor, e a escolha é da Ana.

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação · [L] questão jurídica

## 1. Escopo do MVP

Duas funções, integradas primeiro à edição do produto no painel:

1. **Padronização das imagens dos produtos.**
   - Parte de uma imagem de referência.
   - Melhora fundo, iluminação e enquadramento, preservando as características do produto.
   - Mostra o original ao lado do resultado.
   - Só salva depois da aprovação.
2. **Descrição dos produtos.**
   - Usa os dados cadastrados e as informações complementares da administração.
   - Gera um texto comercial sem inventar características.
   - O texto é editável e só é salvo depois da aprovação.

A IA nunca grava nada: o resultado aprovado entra no formulário, e a gravação segue o fluxo normal do produto (`salvar_produto`, com a conferência de versão EA009).

## 2. Decisões (2026-12-22)

| Tema | Decisão da Ana |
|---|---|
| Imagens | Tratamento local como primeira alternativa, **condicionado à qualidade demonstrada na prova de conceito**. Preservar a imagem original |
| Texto | Descrição manual com sugestão por IA, editável e sujeita à aprovação. **Evitar validações excessivamente rígidas ou complexas** |
| Segurança | **MFA para todo o painel**, com implantação segura para não bloquear as contas existentes |
| Modelos de texto | Começar por **Claude Haiku 5.5** e **GPT-6 Luna**; modelos superiores só se necessário |
| Custos | Nenhuma contratação, compra de créditos ou chamada paga nesta etapa |
| Provas de conceito | Vêm antes da integração definitiva ao painel |
| Avaliação | Testes representativos e avaliação qualitativa, sem baterias extensas, métricas arbitrárias ou infraestrutura desproporcional |
| Tratamento local | Não é adotado só por ser gratuito: precisa atender às particularidades da resina (transparências, reflexos e detalhes pequenos) |

## 3. Avaliação crítica registrada

1. **IA generativa como primeiro passo das imagens.** [F] Um modelo generativo redesenha a imagem inteira. A documentação da OpenAI avisa que "details can still change" e que texto continua difícil. Numa peça personalizada, isso pode mudar exatamente o que o cliente compra: nomes, letras, glitter, tassel, cores. [R] Começar por um tratamento local, que não redesenha o produto, e avaliar a generativa depois. A Ana aprovou com uma condição: o local precisa provar qualidade nas peças de resina (seção 5).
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

## 5. Padronização das imagens

**Princípios:**
- a original fica na lista até a administração retirá-la;
- o resultado entra como imagem nova, só depois de "Usar resultado";
- comparação lado a lado, com zoom 1:1.

**A imagem de referência:** uma foto aprovada pela Ana define os parâmetros do resultado: cor do fundo, margem, proporção e sombra.

**Prova de conceito (antes de integrar), com três alternativas comparadas nas mesmas peças:**

| Alternativa | O que faz | Risco na resina |
|---|---|---|
| A. Enquadramento e ajuste geral, **sem recorte** | Corta para a proporção padrão, centraliza e acerta exposição e branco na imagem inteira | Baixo: transparência e reflexos ficam como na foto. Não troca o fundo |
| B. **Recorte local** no navegador (BiRefNet-lite, MIT) e fundo padrão | Separa a peça, compõe sobre o fundo da referência, enquadra, ajusta e põe sombra suave | Alto nas partes translúcidas: o recorte pode levar o fundo junto ou cortar bordas finas e o tassel |
| C. **Generativa** (fora do MVP) | O modelo refaz fundo e luz | Pode alterar letras, glitter e cores. Exige a decisão sobre fotos reais e chamadas pagas |

- **Critério de aprovação (qualitativo, revisão da Ana):** nas peças reais do catálogo, o resultado preserva:
  - as transparências, sem fundo antigo aparecendo nem partes sumindo;
  - os reflexos, sem manchas;
  - os detalhes pequenos (letras do nome, glitter, tassel, argola);
  - as cores.
  O resultado precisa ser melhor que a original para a loja.
- **Se B falhar na resina e A for insuficiente:** a próxima decisão é sobre a C. Se a C for o caminho, envio de fotos reais e chamadas pagas exigem autorização própria. [R] Uma alternativa sem IA e sem custo melhora a entrada de qualquer opção: um roteiro de fotografia (fundo, luz difusa, enquadramento, mesmo lugar).
- **Prova de conceito pronta (2026-12-22), à espera da avaliação da Ana com as peças reais:** [`poc/imagens/LEIAME.md`](../poc/imagens/LEIAME.md).
  - Página local com A e B lado a lado, mais a original e a máscara, com zoom sincronizado e 100% (pixel real).
  - Parâmetros vindos da foto de referência e ficha de avaliação pelos critérios acima, exportável em JSON sem as fotos.
  - Testada com foto fictícia (`pnpm test:poc-imagens`, 14/14).
- **Galeria pronta para a primeira avaliação (2026-12-22):** A e B já processados nas 14 fotos usadas pelos 6 produtos publicados, vindas do backup local, em http://127.0.0.1:3300/galeria.
  - As 4 sugeridas são escolhidas por medidas, uma por produto, **sem olhar as fotos**.
  - Os resultados ficam em `poc/imagens/local/`, fora do Git.
- **Achado: as fotos atuais do catálogo não são de estúdio** [F, por medidas]. O fundo tem luminância de 95 a 171 (escala até 255) e textura ou variação (dispersão de 10 a 45). Várias fotos estão em resolução de WhatsApp (720 a 851 px de largura).
  - Com isso, o A pensado para fundo claro (levar o fundo ao branco) estouraria a foto. A primeira versão o fez: até 45% dos pontos acima de 250.
  - O A ficou conforme a foto:
    - **enquadramento:** pela máscara de B, só para achar a peça;
    - **cor:** nessas fotos, um ajuste conservador que não mexe no branco, clareia pela peça e não deixa o percentil 99 da foto passar de 250. Resultado: no máximo 1,5% de pontos acima de 250.
  - B troca o fundo, que é justamente o problema dessas fotos. O risco continua o mesmo: o fundo antigo, visto através da resina translúcida, fica dentro da peça.
- **Achado: B não roda no navegador** (medido em 2026-12-22, Apple M4, Chrome, `onnxruntime-web` 1.31.1) [F]:
  - o BiRefNet-lite tem entrada fixa de 1024×1024 e pico de ~4,2 GB, acima dos 4 GB do WebAssembly de 32 bits;
  - no WebGPU, as implementações do `onnxruntime-web` pedem 11 e 17 buffers por shader, e a GPU da Apple oferece 10.
  - Na prova de conceito, o recorte roda **neste computador**, pelo servidor local, com o `onnxruntime` nativo: cerca de 6 a 10 s por foto, sem custo e sem a foto sair do aparelho. A qualidade da máscara é a mesma (mesmo modelo, mesmos pesos).
  - Se B for aprovado, a integração ao painel precisa de outro caminho. Uma função da Vercel Hobby tem 2 GB [I], abaixo do pico. Fica para a decisão seguinte.
- **Privacidade da prova de conceito:**
  - A e B rodam neste computador (a página e o servidor local), e nenhuma foto sai do aparelho: a página só fala com o `127.0.0.1`;
  - as fotos reais ficam fora do Git;
  - quem olha as fotos reais é a Ana: eu não as abro (abrir uma imagem a envia a um provedor de IA).

## 6. Pré-requisitos e estado

| Pré-requisito | Estado (2026-12-22; em produção desde então, #92) |
|---|---|
| P1. Envio de imagens confiável | ✅ **Em produção desde 2026-12-22** (#92). O navegador reduz cada foto (lado maior de até 2.000 px, WebP ou JPEG) e tira os metadados da câmera. A tela limita a 3,5 MB e 12 imagens novas por gravação. O servidor confere tipo pelos bytes e tamanho (3 MB) antes de enviar qualquer arquivo. O bucket aceita só JPEG, PNG e WebP até 5 MiB, e o `bodySizeLimit` caiu para 4 MB. Uma recusa do Storage agora aparece e o produto não é gravado sem o arquivo. A limpeza da onda 3 continua valendo: num envio interrompido, os arquivos enviados e o da falha (que pode ter sido gravado sem resposta) viram órfãos certos e saem pela reserva sob a trava, com lápide |
| Descrição manual | ✅ **Em produção desde 2026-12-22** (#92). Coluna `products.descricao`, `salvar_produto` com a chave `descricao` (o app anterior continua gravando), formulário, página do produto e meta descrição |
| SEC-12 | ✅ **Em produção desde 2026-12-22** (#92). `REVOKE EXECUTE` de `handle_new_user` (visitante, cliente, service role); o gatilho continua criando o cadastro do cliente |
| P2. SEC-18 | ✅ **Em produção desde 2026-12-22** (#92). O autenticador foi ativado numa das duas contas de administração; a outra segue sem acesso de administração até ativar. MFA (TOTP) obrigatório em todo o painel, com ativação pela própria conta (sem bloqueio) e `is_admin()` aceitando só o token de uma sessão verificada (aal2) que ainda existe e está ligada a um fator verificado. A ativação encerra as outras sessões da conta; uma sessão encerrada não cadastra fator, e o token dela deixa de valer na hora [F]. Publicado na ordem do procedimento (`docs/PROCEDIMENTO-VERIFICACAO-EM-DUAS-ETAPAS.md` §4) |
| Catálogo local de exemplo | ✅ `pnpm catalogo:exemplo`: a estrutura do catálogo de demonstração depois da etapa 3a, sem dados pessoais e com imagens substitutas geradas pelo script |
| P3. Controle de custos | ⬜ Desenho aprovado, sem implementação: créditos pré-pagos sem recarga automática, cota no banco reservada antes da chamada e interruptor desligado por padrão |
| P4. Provedor simulado nos testes | ⬜ Junto com a sugestão de descrição |

## 7. Provedores, custos e limites (pesquisa de 2026-12-22)

**Texto.** Estimativa de 2.000 tokens de entrada e até 1.500 de saída por geração.

| Modelo | US$ por 1M tokens (entrada / saída) | Por geração | Dados na API |
|---|---|---|---|
| Claude Haiku 5.5 | 0,10 / 0,50 | ≈ 0,001 | não treinam o modelo; apagados em até 30 dias |
| GPT-6 Luna | 0,10 / 0,50 | ≈ 0,001 | não treinam por padrão; 30 dias de retenção |
| Teto, se necessário: Claude Sonnet 5.5 | 2 / 10 | ≈ 0,02 | como o Haiku |

Com ~30 gerações de uso, o custo fica em centavos. A avaliação inicial, com os dois modelos e cerca de 12 casos repetidos, fica abaixo de US$ 1. A compra mínima de créditos pesa mais que o uso [I].

**Imagens:**
- A e B custam US$ 0 e não enviam nada;
- a C custa de US$ 0,03 a 0,05 por imagem (Gemini Nano Banana 3 ou FLUX Kontext pro), e a OpenAI em alta qualidade custa US$ 0,17 a 0,21; nenhum modelo de imagem do Gemini tem nível gratuito [F].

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
  - as peças reais, revistas pela Ana lado a lado (seção 5);
  - imagens fictícias geradas por código servem para os testes automáticos.
- **Reavaliação:** a cada troca de modelo ou de instrução, com os mesmos casos.

## 9. Próximas etapas (cada uma com autorização própria)

1. ✅ Revisão e publicação da preparação técnica (P1, descrição, SEC-12 e o MFA), na ordem do procedimento do SEC-18: concluídas em 2026-12-22 (#92).
2. Ativação do segundo fator nas contas de administração: ✅ numa delas em 2026-12-22. A outra fica pendente e, até ativar, não age como administração.
3. Prova de conceito das imagens (A e B): ✅ ferramenta pronta em 2026-12-22 (`poc/imagens`). Falta a avaliação da Ana com as peças reais, neste computador.
4. Sugestão de descrição com o provedor simulado; depois, a avaliação real com Haiku 5.5 e GPT-6 Luna (compra mínima de créditos, com autorização).
5. Integração definitiva ao painel do que passar nas provas.
6. Decisão sobre a alternativa C (fotos reais a provedores e chamadas pagas).

**Continuam dependendo de autorização própria:**
- chamadas pagas;
- envio de fotos reais a provedores externos;
- implementação definitiva das ferramentas de IA.

## 10. Fontes

- Vercel: [limites das funções](https://vercel.com/docs/functions/limitations), [preços do AI Gateway](https://vercel.com/docs/ai-gateway/pricing)
- Supabase: [preços](https://supabase.com/pricing), [MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Google: [preços do Gemini](https://aistudio.google.com/docs/pricing), [teto de gasto](https://blog.google/innovation-and-ai/technology/developers-tools/more-control-over-gemini-api-costs/)
- OpenAI: [preços](https://developers.openai.com/api/docs/pricing), [geração de imagens](https://developers.openai.com/api/docs/guides/image-generation), [dados na API](https://developers.openai.com/api/docs/guides/your-data)
- Anthropic: [retenção na API](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention)
- Imagens: [FLUX Kontext na fal.ai](https://fal.ai/models/fal-ai/flux-pro/kontext), [Photoroom](https://photoroom.com/api/api-pricing-transition), [BiRefNet-lite ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)
