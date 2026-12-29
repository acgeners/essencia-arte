# Prova de conceito: foto profissional por edição generativa

Transforma a foto amadora de um produto real numa foto de catálogo pela API de edição de imagens da OpenAI (`gpt-image-2.6-sunburst`). Serve para decidir se a ferramenta atende ao catálogo antes de qualquer integração ao painel. O desenho, as decisões e as limitações estão em [`docs/PROPOSTA-FERRAMENTAS-IA.md`](../../docs/PROPOSTA-FERRAMENTAS-IA.md) §5: os modos e as paletas, os resultados (§5.2), a proposta de integração (§5.4), a avaliação complementar (§5.5), a experiência do editor (§5.6) e o encerramento das gerações, com os pontos da implementação (§5.7).

**Estado (2026-12-28):**
- **Rodada inicial, em 2026-12-27:** uma geração padrão (estúdio com off-white, em PNG) por produto, com as quatro fotos autorizadas pela Ana: 4 chamadas, US$ 0,2567.
- **Avaliação complementar, em 2026-12-28:** as sete chamadas autorizadas pela Ana, com os presets dos três modos e das quatro paletas e a saída em WebP: 7 chamadas, US$ 0,4573, de 25 s a 41 s cada. Todas concluídas, sem falha.
- **A prova inteira:** 11 de 13 chamadas, US$ 0,7140 de US$ 3. O detalhe está na proposta, §5.2 e §5.5.
- **Gerações encerradas em 2026-12-28** (decisão da Ana): as duas chamadas que sobravam no teto não serão usadas. O script recusa a OpenAI de verdade antes de ler a chave (`GERACOES_ENCERRADAS` em `nucleo.mjs`); o simulado e o servidor falso dos testes continuam. A avaliação, as melhorias da interface e os testes usam só as imagens existentes ou imagens fictícias.
- **Galeria e protótipo:** a galeria tem o mapa das gerações, as versões de cada produto em abas e juntas, a vitrine com o estilo escolhido e os custos. O protótipo foi refeito: os estilos em cartões com exemplos reais, a tira de versões da sessão e a aprovação. Em 2026-12-29, ganhou o campo de instruções adicionais, pedido pela Ana (proposta, seção 5.8), sem chamadas.
- **Ainda pendentes, da Ana e separados:** a qualidade visual, a fidelidade de cada imagem (eliminatória) e o layout do editor. A avaliação é representativa: 7 das 9 combinações de modo e paleta foram geradas, e as outras duas ficam marcadas como não testadas (§5.7).

## Onde fica cada coisa

| Caminho | O quê | No Git? |
|---|---|---|
| `nucleo.mjs` | Contas e regras: os textos da rodada inicial, os presets (modos, paletas e a instrução por blocos), o plano da avaliação complementar, variantes, preços, estimativa conservadora, teto, montagem do pedido, metadados, o manifesto C2PA e a transparência pelo cabeçalho | Sim |
| `provedores.mjs` | OpenAI (fetch, sem SDK) e o simulado | Sim |
| `galeria.js`, `vista.js`, `estilos.css` | A galeria: a conferência antes do envio; o mapa das gerações, com as nove combinações e as não geradas marcadas; por produto, a enviada e uma versão lado a lado, grandes, com zoom sincronizado (veio da prova anterior), ou todas juntas; a vitrine simulada, com o cartão da loja e o estilo de cada linha escolhido; os custos e os tempos | Sim |
| `prototipo.js`, `prototipo.css` | O protótipo da edição no painel: o estilo e o fundo, as instruções adicionais (recolhidas, com avisos e ligadas a cada versão), gerar, a tira de versões, comparar, descartar (com desfazer), conferir e adicionar, com falhas, cota esgotada, limite de custo atingido e ferramenta desligada simulados. Não usa IA nem rede | Sim |
| `fotos.exemplo.json` | Modelo da lista das fotos | Sim |
| `local/fotos.json` | A lista das fotos: rótulo, caminho, `texto`, `envioAutorizado`, `referencia` | **Não** |
| `local/entradas/` | As fotos preparadas: exatamente o que seria enviado | **Não** |
| `local/resultados/` | O que o provedor devolveu | **Não** |
| `local/registro-openai.json` | Cada chamada real: estado, custo reservado e real, tempo, erro; nas da avaliação complementar, o item, o modo, a paleta, o formato e o manifesto C2PA | **Não** |
| `local/procedencia-openai.json` | O manifesto de cada resultado, como veio e depois do preparo do formulário, e a transparência real de cada imagem | **Não** |
| `local/galeria/index.html`, `prototipo.html` | A galeria e o protótipo montados (abrem direto do disco). As fontes do painel vêm do build local (`.next`), se houver | **Não** |

## Comandos

```sh
pnpm poc:imagens-ia preparar                       # prepara as fotos da lista, sem rede
pnpm poc:imagens-ia galeria --provedor openai --abrir   # conferência antes do envio; depois, os resultados e o protótipo

pnpm poc:imagens-ia situacao --provedor openai     # a chave (sem mostrá-la), as fotos, as chamadas e as estimativas
# As chamadas reais estão encerradas desde 2026-12-28: as quatro linhas com "REAL" são recusadas antes de ler a chave.
pnpm poc:imagens-ia gerar --provedor openai --fotos 1   # REAL: só depois da autorização; a primeira vai sozinha
pnpm poc:imagens-ia gerar --provedor openai --fotos 2,3,4

pnpm poc:imagens-ia gerar --provedor openai --plano complementar --itens 1        # REAL: a avaliação complementar
pnpm poc:imagens-ia gerar --provedor openai --plano complementar --itens 2,3,4,5,6,7
pnpm poc:imagens-ia procedencia --provedor openai  # o manifesto C2PA antes e depois do preparo, sem rede

pnpm poc:imagens-ia gerar --fotos 1,2,3,4          # simulado: sem rede e sem custo
pnpm poc:imagens-ia gerar --plano complementar --itens 1,2,3,4,5,6,7   # o plano no simulado
pnpm poc:imagens-ia galeria --abrir                # galeria do simulado
```

- `--plano complementar --itens`: só os itens do plano fechado (`PLANO_COMPLEMENTAR`), cada um uma vez, com o preset do modo e da paleta e a saída em WebP 90. A foto precisa ser do produto do item.

- `--variante padrao | complexidade-baixa | 1536x1536`: o padrão é `padrao` (1024×1024, alta qualidade).
- `--nova`: uma nova geração da mesma foto na mesma variante (sem ela, a repetição é recusada).
- `pnpm test:poc-imagens-ia`: o teste ponta a ponta, com fotos fictícias e um servidor falso da OpenAI.

## Proteções

- **Encerramento:** desde 2026-12-28, `gerar` com a OpenAI de verdade é recusado antes de ler a chave (`GERACOES_ENCERRADAS`). Reabrir exige uma autorização nova e específica da Ana, e só então a trava sai.
- **Envio:** com `--provedor openai`, só sai foto com `"envioAutorizado": true` na lista. Na avaliação complementar, só os sete itens do plano, uma vez cada (sem `--nova`).
- **A fonte de cada geração:** sempre a foto original preparada, nunca um resultado anterior.
- **Preparo:** cada foto passa pelo mesmo preparo do painel (`src/lib/catalogo/preparar-imagem.ts`), num Chromium sem rede. O resultado tem a orientação aplicada, até 2.000 px, WebP e nenhum metadado. O script confere os metadados de novo antes de enviar e recusa a foto se achar algum.
- **O pedido:**
  - JSON, com a foto como data URL, então sem nome de arquivo;
  - `store: false`, que desliga as edições salvas, mas não é retenção zero (proposta §5.2);
  - nenhum rótulo, caminho ou dado do produto.
- **O teto, 13 chamadas e US$ 3:**
  - cada chamada fica reservada no registro antes do envio, com a estimativa conservadora dela;
  - só sai se couber;
  - tempo esgotado, erro do provedor ou interrupção pesam esse pior caso;
  - o script para na primeira falha, sem nova tentativa;
  - uma trava impede duas execuções ao mesmo tempo.
- **O recálculo depois da primeira chamada real:**
  - a primeira chamada real de cada variante vai sozinha;
  - depois dela, a estimativa usa o uso medido (1,5 vez o maior, sem baixar das premissas);
  - se o custo real passar do valor reservado, o script guarda o resultado e para para conferir.
- **Os controles da OpenAI são uma segunda camada, sem garantia absoluta:**
  - a OpenAI avisa que o bloqueio pelos créditos pré-pagos e pelo limite de gasto não é instantâneo, e o uso no intervalo é cobrado;
  - por isso o controle que vale é o do script, antes de cada envio.
- **A chave:**
  - vem de `OPENAI_API_KEY` no `.env.local`, e só essa linha é lida;
  - o `.env.local` está no `.gitignore` (regra `.env*`), nunca foi commitado e só a dona pode ler (600);
  - a varredura de segredos reconhece uma chave nesse formato;
  - a chave nunca é impressa nem gravada, e o pedaço dela que a OpenAI repete numa recusa sai da mensagem;
  - `situacao` diz só se a chave está lá, se o formato parece certo e as permissões do arquivo;
  - o endereço só pode ser a API da OpenAI (ou `127.0.0.1`, nos testes).
- **A galeria e o protótipo:**
  - locais, com uma política de conteúdo que só aceita os arquivos da própria pasta;
  - as mensagens do provedor entram como texto, nunca como HTML;
  - o protótipo não chama nada: a "geração" mostra o resultado real que já existe para o produto, o modo e a paleta, ou um quadro de "sem exemplo real";
  - atrás das imagens, uma superfície neutra; o quadriculado só aparece numa imagem com transparência real (pelos pixels, no comando `procedencia`). Nenhuma das 15 imagens da prova tem;
  - a comparação com o ChatGPT aparece se a imagem for salva no computador e indicada na lista (`"referencia": "<caminho>"` na foto 1).

## Antes das chamadas reais: o que a Ana precisa fazer

O resto fica com o Claude: o preparo das fotos, a galeria, a conferência da chave, as chamadas, o registro e a galeria dos resultados.

1. **Conferir as fotos na galeria** e responder com a frase de autorização que ela mostra. Para deixar uma foto de fora, tire-a da frase; para trocá-la, diga qual foto usar.
2. **Conta e verificação** ([platform.openai.com](https://platform.openai.com); o login pode ser o mesmo do ChatGPT, mas o faturamento é separado):
   - em **Settings → Organization → General**, fazer a **verificação da organização**, se a tela oferecer:
     - a OpenAI diz que ela pode ser exigida antes de usar os modelos GPT Image;
     - pede um documento oficial com foto, o original, e às vezes uma selfie;
     - faça antes de comprar créditos: se for negada, nada foi gasto;
   - em **Settings → Organization → Data controls → Sharing**, confirmar que o compartilhamento com a OpenAI está desligado. É o padrão.
3. **Créditos:** em **Settings → Billing**, *Add payment details* e comprar **US$ 5**, o mínimo. **Desligar "Use auto-reload"** antes de confirmar: vem ligado. Os créditos não têm reembolso e valem por 1 ano.
4. **Projeto:** criar um projeto só para esta prova. Nos limites dele (**Limits**):
   - **Spend → Edit spend limit:** limite mensal de **US$ 3**, com **Enforce a hard limit** ligado;
   - **Model usage:** deixar liberado só o `gpt-image-2.6-sunburst`, se a tela oferecer a lista.
5. **Chave:** em **API keys**, *Create new secret key* no projeto da prova:
   - dona: você (*You*);
   - permissões: a Ana restringiu a chave a `/v1/images`, e a edição funcionou assim (2026-12-27). É melhor que o padrão (*All*), sugerido aqui antes porque a OpenAI não documenta os escopos;
   - copiar a chave: ela só aparece uma vez.
6. **Gravar a chave no `.env.local`:**
   - no Terminal, na pasta do projeto: `open -e .env.local`. O arquivo abre no TextEdit;
   - numa linha nova, no fim, escrever `OPENAI_API_KEY=` e colar a chave logo depois do sinal de igual, sem espaços nem aspas;
   - salvar (⌘S) e fechar;
   - não abrir esse arquivo no editor ligado ao assistente: a extensão pode enviar a ele o texto selecionado;
   - avisar o Claude, que confere com `situacao` sem ver o valor.
7. **Ao fim da prova:** revogar a chave em **API keys** e apagar a linha do `.env.local`. Com as gerações encerradas em 2026-12-28, a chave não tem mais uso: a validação com a API real (proposta, §5.7, etapa 8) usa uma chave nova, num projeto de produção.

**A rodada inicial**, ✅ feita em 2026-12-27: uma geração `padrao` por produto. A primeira chamada foi sozinha; o custo real (US$ 0,0653, contra US$ 0,1904 reservados) foi conferido antes das outras três.

**A avaliação complementar**, ✅ feita em 2026-12-28: os sete itens do plano. O item 1 foi sozinho (US$ 0,0659, WebP de 185 KB com o manifesto C2PA); os outros seis foram em seguida, sem falha. Sobraram 2 chamadas e US$ 2,29 no teto, que não serão usadas: as gerações foram encerradas pela Ana no mesmo dia.
