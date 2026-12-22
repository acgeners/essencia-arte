# Prova de conceito: tratamento de imagens

Ferramenta local para comparar, nas fotos reais das peças, as duas alternativas sem custo da proposta (`docs/PROPOSTA-FERRAMENTAS-IA.md` §5):

- **A. Enquadramento e ajuste geral, sem recorte.** Centraliza a peça na proporção e na margem da referência, neutraliza a dominante de cor pelo fundo e acerta a exposição, sem estourar os reflexos. Não troca o fundo, e por isso não mexe nas transparências.
- **B. Recorte, fundo padrão e sombra.** O modelo BiRefNet-lite (licença MIT) separa a peça. O resultado compõe a peça sobre a cor de fundo da referência, enquadra e põe uma sombra suave.

Não é a integração ao painel: serve para decidir se o tratamento local atende à resina (transparências, reflexos, detalhes pequenos e cores).

## Privacidade

- Tudo roda neste computador: a página e o recorte, feito pelo servidor local (`127.0.0.1`).
- A página só fala com esse servidor. A política de segurança dela bloqueia qualquer endereço de fora. O servidor não grava nada em disco e só atende pelo endereço local.
- A foto original nunca é alterada. Os resultados existem só na página, até você baixá-los.
- As avaliações ficam no navegador. A exportação (JSON) leva só as notas, sem as fotos.
- As fotos reais não vão para o Git nem para provedores de IA.

## Como usar

1. **Uma vez:** `pnpm poc:imagens:preparar`.
   - Baixa o modelo (~224 MB, conferido pelo sha256) e o `onnxruntime` nativo (~250 MB, versão exata).
   - Ficam em `poc/imagens/local/`, fora do Git. Sem custo.
2. `pnpm poc:imagens` e abrir http://127.0.0.1:3300/.
3. **Foto de referência:** uma foto aprovada, que define a proporção, a margem e a cor do fundo. Os valores ficam editáveis.
4. **Foto da peça:** escolher a foto, dar um nome (ex.: "Caneta Angel, foto 1") e ver o A.
   - "Gerar B" faz o recorte. A primeira vez demora mais (~10 s, para carregar o modelo); as seguintes, uns 6 s.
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

A qualidade da máscara não depende de onde o modelo roda: mesmo modelo e mesmos pesos dão a mesma máscara. Se B for aprovado, a integração precisa de outro caminho. Isso fica para a decisão seguinte.

## Testes

- `pnpm test`: as contas (`tests/unit/poc-imagens.test.ts`).
- `pnpm test:poc-imagens`: a página com uma foto fictícia. Confere:
  - A e B;
  - os downloads e a avaliação exportada;
  - que nenhum pedido sai do `127.0.0.1` e que um envio para fora é barrado.
- Não usa o banco nem o app da loja.
