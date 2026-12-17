# Levantamento da personalização por produto (RO-16 e RO-28)

> **Situação:** levantamento para a Ana definir os requisitos (2026-12-15). **Nada foi implementado** do bloco F: as regras do ateliê não foram presumidas.
>
> **Desde 2026-12-16,** os requisitos foram alinhados entre a Ana e o ChatGPT, e a proposta técnica está em [`PROPOSTA-PERSONALIZACAO.md`](PROPOSTA-PERSONALIZACAO.md), em revisão. Este levantamento foi o insumo. Nada será implementado antes da aprovação da proposta e de uma autorização própria.
>
> Marcação: **[F]** fato (código ou catálogo de produção, lido só por consulta, sem dado pessoal) · **[H]** hipótese, para a Ana confirmar ou descartar.

## 1. O que vale para todos os produtos hoje [F]

A montagem (`/pedido/novo`) tem os mesmos campos para qualquer produto:

| Campo | Regra atual | Onde |
|---|---|---|
| Cor principal | Obrigatória | `step-customization.tsx`; `problemaDaPeca` |
| 2ª cor | Opcional ("Deseja 2 cores?"); desde o COE-39, ligada exige a escolha | `src/lib/montagem/regras.ts` |
| Glitter ("Glitter & Efeitos") | Opcional; ligado exige o glitter (COE-39) | idem |
| Cor do tassel | Aparece **só dentro do glitter ligado**; opcional | `step-customization.tsx` |
| Nome personalizado | Opcional, +R$ 2,00, até **15 caracteres** para todos | `DEFAULT_NAME_CHAR_LIMIT`, `PERSONALIZATION_FEE` |
| Adicionais | Opcionais, com preço e estoque | `catalog.ts` |
| Embalagem | Fora da montagem desde o COE-3 (OPS-9) | — |

O que muda de um produto para outro hoje são só os **vínculos de opções** (`product_options`): uma opção vinculada a alguns produtos só aparece neles, e uma seção sem opções some. Além disso, cada produto tem o seu preço base e o seu prazo de produção.

## 2. Configuração atual de cada produto (catálogo de produção) [F]

| Produto | Categoria | Preço | Prazo | Cores | Glitter | Cor do tassel | Adicionais |
|---|---|---|---|---|---|---|---|
| Caneta Angel | Canetas | R$ 12 | 3 a 5 dias | 12 | 8 | 6 | 5 (Chaveiro, Folha de ouro, Pingente, Pompom, Tassel) |
| Caneta Avião | Canetas | R$ 12 | 3 a 5 dias | 12 | 8 | 6 | os mesmos 5 |
| Caneta Nome | Canetas | R$ 12 | 3 a 5 dias | 12 | 8 | 6 | os mesmos 5 |
| Chaveiro Profissões | Chaveiros | R$ 12 | 3 a 5 dias | 12 | 8 | 6 | os mesmos 5 |
| Letra Nome | Letras | R$ 12 | 3 a 5 dias | 12 | 8 | 6 | os mesmos 5 |
| Placa personalizada | Placas | R$ 45 | 3 a 5 dias | 12 | 8 | **nenhuma** | **nenhum** |

Observações [F]:
- Os cinco primeiros produtos estão vinculados exatamente às **mesmas** opções. Na prática, a configuração por produto só diferencia a Placa.
- Todos os produtos aceitam nome, 2 cores e glitter: a montagem não deixa recusá-los por produto.
- A Placa não tem cores de tassel. Com o glitter ligado, a seção aparece sem a cor do tassel.
- Vínculos de envio e de embalagem existem, mas **não têm efeito** na loja. A entrega é escolhida para a sacola inteira (COE-13), e a embalagem está fora da montagem (COE-34). Exemplo: a Placa não está vinculada à Transportadora, mas a Transportadora continua oferecida.
- "Chaveiro" é um adicional oferecido também ao Chaveiro Profissões.

## 3. Regras entre opções (RO-16)

**O que existe [F]:** três condições fixas no código.
1. A cor do tassel depende do glitter.
2. A 2ª cor depende de "2 cores".
3. Uma seção sem opções some.

| # | Situação | Fato | Pergunta para a Ana [H] |
|---|---|---|---|
| 1 | Adicional "Tassel" (físico, com preço e estoque) | Não pede cor. A "Cor do tassel" só aparece com o glitter ligado | A cor do tassel é do adicional "Tassel" ou de um tassel que acompanha o glitter? Quem escolhe o adicional sem glitter precisa escolher a cor? |
| 2 | Pompom e Tassel | Podem ser escolhidos juntos | Podem ir os dois na mesma peça? |
| 3 | Folha de ouro | Combina com qualquer cor e com glitter | Há cor ou glitter com que ela não combine? |
| 4 | Quantidade de adicionais | Sem limite | Há um máximo por peça? |
| 5 | "Chaveiro" no Chaveiro Profissões | Oferecido | Faz sentido nesse produto, ou é outra coisa (argola extra)? |
| 6 | Glitter "Holográfico" | Uma opção entre as 8 | Algum glitter é só para alguns produtos ou cores? |

## 4. Campos de personalização por produto (RO-28)

**O que existe [F]:** nenhum campo se configura por produto, além do preço e do prazo.

| Produto | Fato | Perguntas para a Ana [H] |
|---|---|---|
| Caneta Nome | O nome é opcional, como em tudo | O nome é obrigatório (é o que a peça é)? Qual o limite real de letras? |
| Letra Nome | Idem; 2 cores e glitter disponíveis | O nome é obrigatório? Quantas letras cabem? É de uma cor só? |
| Caneta Avião e Caneta Angel | Nome, 2 cores, glitter e adicionais disponíveis | Aceitam nome? Quantas cores? |
| Chaveiro Profissões | Não há onde escolher a profissão | Que profissões existem (lista fechada ou texto livre)? É obrigatório escolher? |
| Placa personalizada | Nome de até 15 caracteres; sem adicionais | Que texto vai na placa (nome, frase, data)? Quantos caracteres ou linhas? Quantas cores? Aceita glitter? |
| Todos | Limite de 15 caracteres para o nome | O limite muda por produto? |

## 5. Possibilidades, do mais simples ao mais flexível

Cada item abaixo é uma **possibilidade**. A escolha depende das respostas da §3 e da §4.

| Possibilidade | Cobre | O que exige |
|---|---|---|
| **Corrigir a dependência do tassel** | Situação 1 da §3 | Código (montagem e servidor); sem migration se a cor do tassel passar a depender do adicional |
| **Configuração simples no produto:** nome (não aceita, opcional ou obrigatório), limite de caracteres, número de cores (1 ou 2) e se aceita glitter | Quase todas as perguntas da §4, menos profissão e frase | Migration (colunas no produto), tela do produto no painel, `regras.ts` e servidor |
| **Lista de escolha por produto** (ex.: profissões) | Chaveiro Profissões | Campo de escolha no produto e resposta gravada no item do pedido (migration) |
| **Texto livre extra** (frase, data) | Placa | Idem, com limite e validação |
| **Regras configuráveis entre opções** (exige, exclui, no máximo N) | Situações 2 a 6 da §3, se forem reais | Tabela de regras, tela de regras, validação na montagem e no servidor |

## 6. Como evitar retrabalho [F]

As correções da montagem (COE-35 e COE-39) ficaram num módulo só, `src/lib/montagem/regras.ts`, usado pela tela e pelo servidor. A configuração por produto entra ali:
- a tela passa a ler as regras do produto em vez das fixas;
- o servidor (`problemaDaPeca`) recusa pelas mesmas regras.

O limite do nome (`DEFAULT_NAME_CHAR_LIMIT`, uma constante só) é lido em dois pontos: a montagem (`step-customization.tsx`) e o servidor (`problemaDaPeca`). Ele vira uma regra por produto no mesmo módulo.

## 7. O que se pede à Ana

1. Responder às perguntas das §3 e §4, mesmo que só para alguns produtos.
2. Dizer se algum produto deve sair da loja ou mudar de categoria.
3. Escolher as possibilidades da §5 que entram no portfólio, e em que ordem diante do resto do plano.
