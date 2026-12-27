# Prova de conceito: foto profissional por edição generativa

Transforma a foto amadora de um produto real numa foto de catálogo, num estilo só, pela API de edição de imagens da OpenAI (`gpt-image-2.6-sunburst`). Serve para decidir se a ferramenta atende ao catálogo antes de qualquer integração ao painel. O desenho, as decisões e as limitações estão em [`docs/PROPOSTA-FERRAMENTAS-IA.md`](../../docs/PROPOSTA-FERRAMENTAS-IA.md) §5.2.

**Estado (2026-12-27):** pronta e testada só com fotos fictícias e o provedor simulado. Nenhuma chamada real foi feita e nenhuma foto real foi enviada.

## Onde fica cada coisa

| Caminho | O quê | No Git? |
|---|---|---|
| `nucleo.mjs` | Contas e regras: textos do pedido, variantes, preços, estimativa conservadora, teto, montagem do pedido, metadados | Sim |
| `provedores.mjs` | OpenAI (fetch, sem SDK) e o simulado | Sim |
| `galeria.js`, `vista.js`, `estilos.css` | A galeria (o zoom sincronizado veio da prova anterior) | Sim |
| `fotos.exemplo.json` | Modelo da lista das fotos | Sim |
| `local/fotos.json` | A lista das fotos: rótulo, caminho, `texto`, `envioAutorizado`, `referencia` | **Não** |
| `local/entradas/` | As fotos preparadas: exatamente o que seria enviado | **Não** |
| `local/resultados/` | O que o provedor devolveu | **Não** |
| `local/registro-openai.json` | Cada chamada real: estado, custo estimado e real, tempo, erro | **Não** |
| `local/galeria/index.html` | A galeria montada (abre direto do disco) | **Não** |

## Comandos

```sh
pnpm poc:imagens-ia preparar                       # prepara as fotos da lista, sem rede
pnpm poc:imagens-ia gerar --fotos 1,2,3,4          # simulado: sem rede e sem custo
pnpm poc:imagens-ia galeria --abrir                # galeria do simulado

pnpm poc:imagens-ia situacao --provedor openai     # chamadas, custo real, pior caso, restante
pnpm poc:imagens-ia gerar --provedor openai --fotos 1,2,3,4   # REAL: só depois da autorização
pnpm poc:imagens-ia galeria --provedor openai --abrir
```

- `--variante padrao | complexidade-baixa | 1536x1536`: o padrão é `padrao` (1024×1024, alta qualidade).
- `--nova`: uma nova geração da mesma foto na mesma variante (sem ela, a repetição é recusada).
- `pnpm test:poc-imagens-ia`: o teste ponta a ponta, com fotos fictícias e um servidor falso da OpenAI.

## Proteções

- **Envio:** com `--provedor openai`, só sai foto com `"envioAutorizado": true` na lista.
- **Preparo:** cada foto passa pelo mesmo preparo do painel (`src/lib/catalogo/preparar-imagem.ts`), num Chromium sem rede. O resultado tem a orientação aplicada, até 2.000 px, WebP e nenhum metadado. O script confere os metadados de novo antes de enviar e recusa a foto se achar algum.
- **O pedido:**
  - JSON, com a foto como data URL, então sem nome de arquivo;
  - `store: false`;
  - nenhum rótulo, caminho ou dado do produto.
- **O teto, 13 chamadas e US$ 3:**
  - cada chamada fica reservada no registro antes do envio, com a estimativa conservadora dela;
  - só sai se couber;
  - tempo esgotado, erro do provedor ou interrupção pesam esse pior caso;
  - o script para na primeira falha, sem nova tentativa;
  - uma trava impede duas execuções ao mesmo tempo.
- **A chave:**
  - vem de `OPENAI_API_KEY` no `.env.local`, e só essa linha é lida;
  - nunca é impressa nem gravada, e o pedaço dela que a OpenAI repete numa recusa sai da mensagem;
  - o endereço só pode ser a API da OpenAI (ou `127.0.0.1`, nos testes).
- **A galeria:**
  - local, com uma política de conteúdo que só aceita os arquivos da própria pasta;
  - as mensagens do provedor entram como texto, nunca como HTML.

## Antes das chamadas reais: o que a Ana precisa fazer

1. **Conta na plataforma da OpenAI** (platform.openai.com, separada do ChatGPT):
   - criar ou usar a organização;
   - conferir que a organização não aderiu ao compartilhamento de dados com a OpenAI. O padrão é sem adesão [F]; a opção costuma ficar em **Data controls** [I];
   - se a OpenAI pedir a **verificação da organização** para os modelos de imagem, fazê-la. [I] Pode envolver documento de identidade.
2. **Créditos:**
   - comprar **US$ 5**, o mínimo, com a **recarga automática desligada**;
   - os créditos não têm reembolso e valem por 1 ano;
   - o saldo é o teto absoluto, além dos US$ 3 do script.
3. **Projeto e chave:**
   - criar um projeto só para esta prova;
   - criar nele uma chave **restrita**, com permissão só para imagens, se a tela oferecer;
   - se houver limite de gasto por projeto, pôr US$ 3;
   - colar a chave numa linha `OPENAI_API_KEY=...` no `.env.local`, sem mostrá-la a ninguém (nem a mim).
4. **Fotos** (`local/fotos.json`, já com as quatro propostas e `envioAutorizado: false`):
   - conferir cada uma: nomes de clientes, rostos, mãos ou qualquer dado pessoal no quadro. Se a foto da Letra Nome ou da Placa mostrar o nome de um cliente, trocá-la por outra ou por uma foto nova com nome fictício;
   - conferir o texto de cada foto: `original` (o do ChatGPT) só na Caneta Angel, e `generico` nas outras;
   - indicar onde está o resultado do ChatGPT, para a coluna de referência (opcional; ele nunca é enviado).
5. **Autorizar por escrito:**
   - a preparação local das fotos confirmadas, que não envia nada;
   - o envio de cada foto, pelo nome;
   - a rodada inicial: uma chamada `padrao` por foto, com teto de US$ 3 para a prova inteira.

Depois da rodada inicial, a galeria mostra os resultados. As chamadas seguintes (variação, complexidade baixa, 1536) só saem com uma nova decisão, conforme os resultados.
