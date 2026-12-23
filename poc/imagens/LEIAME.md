# Prova de conceito: tratamento de imagens

Ferramenta local para comparar, nas fotos reais das peças, as duas alternativas sem custo da proposta (`docs/PROPOSTA-FERRAMENTAS-IA.md` §5):

- **A. Enquadramento e ajuste geral, sem recorte.** Centraliza a peça na proporção e na margem da referência e ajusta a cor da foto inteira. Não troca o fundo, e por isso não mexe nas transparências.
  - **Enquadramento:** com B já gerado, A usa a máscara só para achar a peça. Antes disso, usa a diferença para a cor da borda ou, se essa caixa não parecer de uma peça, o centro da foto. O quadro fica sempre dentro da foto.
  - **Ajuste de cor, conforme a foto:**
    - com fundo claro e liso, neutraliza a dominante pelo fundo e o leva ao alvo, sem estourar os reflexos;
    - com fundo escuro, colorido ou com textura (como as fotos atuais do catálogo), faz um ajuste conservador: não mexe no branco e clareia pela própria peça, com ganho de no máximo 1,6×.
- **B. Recorte, fundo padrão e sombra.** O modelo BiRefNet-lite (licença MIT) separa a peça. O resultado compõe a peça sobre a cor de fundo da referência, enquadra e põe uma sombra suave.

Não é a integração ao painel: serve para decidir se o tratamento local atende à resina (transparências, reflexos, detalhes pequenos e cores).

## Galeria: o jeito mais simples de avaliar

A galeria mostra os resultados de A e B já processados para as fotos do catálogo. Não é preciso carregar nem processar nada.

1. `pnpm poc:imagens` e abrir http://127.0.0.1:3300/galeria.
2. Começar pelas fotos sugeridas. As outras ficam em "Outras fotos do catálogo".
3. Para cada foto, comparar a original, A, B e a máscara:
   - "100% (pixel real)" mostra cada ponto da imagem num ponto da tela;
   - arrastar move os quatro quadros juntos;
   - as setas ← → trocam de foto.
4. Basta a impressão geral: A ou B servem para a loja? Onde falham?

**Como a galeria foi montada.** `pnpm poc:imagens:galeria --fotos <pasta> [--rotulos <json>] [--sugerir 4]`:
- processa cada foto pela própria página da ferramenta, num navegador sem tela, e grava os resultados em `poc/imagens/local/galeria/`, fora do Git;
- as fotos vieram do backup local da produção: as 14 usadas pelos 6 produtos publicados;
- as sugeridas são escolhidas **por medidas, sem olhar as fotos**, uma por produto:
  - a de mais transição na máscara (bordas finas ou partes translúcidas);
  - a de luz mais diferente;
  - a de fundo com mais textura;
  - e a mais diferente das já escolhidas;
- os parâmetros são os padrões da página: 1:1, como na loja, margem de 10% e fundo claro.

## Privacidade

- Tudo roda neste computador: a página e o recorte, feito pelo servidor local (`127.0.0.1`), um processo curto por foto.
- A página só fala com esse servidor. A política de segurança dela bloqueia qualquer endereço de fora. O servidor não grava nada em disco e só atende pelo endereço local.
- A foto original nunca é alterada. Os resultados existem só na página, até você baixá-los.
- As avaliações ficam no navegador. A exportação (JSON) leva só as notas, sem as fotos.
- As fotos reais não vão para o Git nem para provedores de IA.

## Ferramenta interativa (para testar outras fotos ou outros parâmetros)

1. **Uma vez:** `pnpm poc:imagens:preparar`.
   - Baixa o modelo (~224 MB, conferido pelo sha256) e o `onnxruntime` nativo (~250 MB, versão exata).
   - Ficam em `poc/imagens/local/`, fora do Git. Sem custo.
2. `pnpm poc:imagens` e abrir http://127.0.0.1:3300/.
3. **Foto de referência:** uma foto aprovada, que define a proporção, a margem e a cor do fundo. Os valores ficam editáveis.
4. **Foto da peça:** escolher a foto, dar um nome (ex.: "Caneta Angel, foto 1") e ver o A.
   - "Gerar B" faz o recorte, em 7 a 9 s neste computador (o modelo é carregado a cada foto, para devolver a memória depois).
5. **Comparação:**
   - "100% (pixel real)" mostra cada ponto da imagem num ponto da tela;
   - arrastar move os quatro quadros juntos;
   - o quadro "Máscara" mostra sobre o xadrez o que o recorte considerou peça.
6. **Avaliação:** marcar cada critério para A e B e salvar.
   - No fim, "Exportar as avaliações" gera um JSON sem as fotos, que pode ser enviado para o registro.
   - Os botões "Baixar A/B" salvam o resultado em WebP, se quiser guardá-lo.

## Critério de aprovação (da proposta)

Nas peças reais do catálogo, o resultado precisa preservar:
- as transparências, sem fundo antigo aparecendo nem partes sumindo;
- os reflexos, sem manchas;
- os detalhes pequenos: letras, glitter, tassel e argola;
- as cores.

E precisa ser melhor que a original para a loja.

## Por que o recorte roda no computador, e não no navegador

Medido em 2026-12-22 (Apple M4, Chrome, `onnxruntime-web` 1.31.1) [F]:
- **Memória:** o modelo tem entrada fixa de 1024×1024 e pico de ~4,2 GB, acima dos 4 GB do WebAssembly de 32 bits. O resultado é falta de memória.
- **WebGPU:** a implementação nova pede 11 buffers por shader, e a antiga (JSEP) pede 17. A GPU da Apple no Chrome oferece 10.

**Memória.** Cada recorte roda num processo curto, que devolve ao sistema os ~4,2 GB do modelo ao terminar. Um servidor com o modelo aberto os manteria presos e, com mais de um aberto, o computador passou a usar o disco como memória (medido no teste).

A qualidade da máscara não depende de onde o modelo roda: mesmo modelo e mesmos pesos dão a mesma máscara. Se B for aprovado, a integração precisa de outro caminho. Isso fica para a decisão seguinte.

## Testes

- `pnpm test`: as contas (`tests/unit/poc-imagens.test.ts`).
- `pnpm test:poc-imagens`: a página com uma foto fictícia. Confere:
  - A e B;
  - os downloads e a avaliação exportada;
  - a galeria montada com duas fotos fictícias;
  - que nenhum pedido sai do `127.0.0.1` e que um envio para fora é barrado.
- Não usa o banco nem o app da loja.
