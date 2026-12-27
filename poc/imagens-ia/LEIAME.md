# Prova de conceito: foto profissional por edição generativa

Transforma a foto amadora de um produto real numa foto de catálogo, num estilo só, pela API de edição de imagens da OpenAI (`gpt-image-2.6-sunburst`). Serve para decidir se a ferramenta atende ao catálogo antes de qualquer integração ao painel. O desenho, as decisões e as limitações estão em [`docs/PROPOSTA-FERRAMENTAS-IA.md`](../../docs/PROPOSTA-FERRAMENTAS-IA.md) §5.2.

**Estado (2026-12-27):** testada só com fotos fictícias e o provedor simulado. A preparação da rodada real foi aprovada: as quatro fotos estão preparadas neste computador, sem rede, e numa galeria local de conferência. Nenhuma chamada real foi feita e nenhuma foto real foi enviada. A rodada inicial depende das providências da Ana (abaixo) e da autorização das fotos e dos custos.

## Onde fica cada coisa

| Caminho | O quê | No Git? |
|---|---|---|
| `nucleo.mjs` | Contas e regras: textos do pedido, variantes, preços, estimativa conservadora, teto, montagem do pedido, metadados | Sim |
| `provedores.mjs` | OpenAI (fetch, sem SDK) e o simulado | Sim |
| `galeria.js`, `vista.js`, `estilos.css` | A galeria: a conferência antes do envio e os resultados (o zoom sincronizado veio da prova anterior) | Sim |
| `fotos.exemplo.json` | Modelo da lista das fotos | Sim |
| `local/fotos.json` | A lista das fotos: rótulo, caminho, `texto`, `envioAutorizado`, `referencia` | **Não** |
| `local/entradas/` | As fotos preparadas: exatamente o que seria enviado | **Não** |
| `local/resultados/` | O que o provedor devolveu | **Não** |
| `local/registro-openai.json` | Cada chamada real: estado, custo reservado e real, tempo, erro | **Não** |
| `local/galeria/index.html` | A galeria montada (abre direto do disco) | **Não** |

## Comandos

```sh
pnpm poc:imagens-ia preparar                       # prepara as fotos da lista, sem rede
pnpm poc:imagens-ia galeria --provedor openai --abrir   # conferência antes do envio; depois, os resultados

pnpm poc:imagens-ia situacao --provedor openai     # a chave (sem mostrá-la), as fotos, as chamadas e as estimativas
pnpm poc:imagens-ia gerar --provedor openai --fotos 1   # REAL: só depois da autorização; a primeira vai sozinha
pnpm poc:imagens-ia gerar --provedor openai --fotos 2,3,4

pnpm poc:imagens-ia gerar --fotos 1,2,3,4          # simulado: sem rede e sem custo
pnpm poc:imagens-ia galeria --abrir                # galeria do simulado
```

- `--variante padrao | complexidade-baixa | 1536x1536`: o padrão é `padrao` (1024×1024, alta qualidade).
- `--nova`: uma nova geração da mesma foto na mesma variante (sem ela, a repetição é recusada).
- `pnpm test:poc-imagens-ia`: o teste ponta a ponta, com fotos fictícias e um servidor falso da OpenAI.

## Proteções

- **Envio:** com `--provedor openai`, só sai foto com `"envioAutorizado": true` na lista.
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
- **A galeria:**
  - local, com uma política de conteúdo que só aceita os arquivos da própria pasta;
  - as mensagens do provedor entram como texto, nunca como HTML.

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
   - permissões: o padrão (*All*). A OpenAI não documenta qual permissão restrita cobre a edição de imagens, e um escopo errado só daria erro. A contenção vem do projeto exclusivo, da lista de modelos e do limite;
   - copiar a chave: ela só aparece uma vez.
6. **Gravar a chave no `.env.local`:**
   - no Terminal, na pasta do projeto: `open -e .env.local`. O arquivo abre no TextEdit;
   - numa linha nova, no fim, escrever `OPENAI_API_KEY=` e colar a chave logo depois do sinal de igual, sem espaços nem aspas;
   - salvar (⌘S) e fechar;
   - não abrir esse arquivo no editor ligado ao assistente: a extensão pode enviar a ele o texto selecionado;
   - avisar o Claude, que confere com `situacao` sem ver o valor.
7. **Ao fim da prova:** revogar a chave em **API keys** e apagar a linha do `.env.local`.

**A rodada inicial**, depois da autorização: uma geração `padrao` por produto, dentro do teto de US$ 3. A primeira chamada vai sozinha; a estimativa é recalculada com o uso medido e conferida antes das outras três. Depois, a galeria mostra os resultados. As chamadas seguintes (variação, complexidade baixa, 1536) só saem com uma nova decisão, conforme os resultados.
