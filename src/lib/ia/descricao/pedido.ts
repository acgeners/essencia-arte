/**
 * O pedido da sugestão de descrição à API de respostas da OpenAI (/v1/responses) e a
 * leitura da resposta (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1). Funções puras.
 *
 * Os parâmetros são fixos: o modelo, o raciocínio baixo (cobrado como saída), o teto
 * de saída, a saída estruturada e `store: false` (na API de respostas, o padrão é
 * guardar). As instruções do modelo vêm daqui; os dados, de montarDados.
 */

export const MODELO_TEXTO = "gpt-6-luna"

/**
 * A versão das instruções do modelo, gravada no registro (presets_versao). A de
 * 2026-12-30 foi a da validação; a de 2026-12-31 é o refinamento do texto comercial
 * (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1).
 */
export const INSTRUCOES_VERSAO = "2026-12-31"

/** O teto de saída, com o raciocínio: entra no pior caso da reserva (custos.ts). */
export const SAIDA_MAXIMA = 2000

/** O tamanho máximo do texto da sugestão (abaixo dos 1.000 caracteres do campo). */
export const TEXTO_MAXIMO = 900

/** Até quantas sugestões de dados a enriquecer ("Pode melhorar com"). */
export const FALTOU_MAXIMO = 3

/** As chaves que o pedido pode ter, e nenhuma outra (o teste confere). */
export const CHAVES_DO_PEDIDO = ["model", "instructions", "input", "text", "reasoning", "max_output_tokens", "store"] as const

/**
 * As instruções do modelo: o papel da descrição, a fidelidade antes de tudo, como
 * falar da personalização, a escrita, as instruções da administração (sem derrubar
 * as regras: a mesma ordem de prioridades da edição de fotos, §5.8) e o que faltou.
 * As diretrizes de escrita são as da Ana (2026-12-30); o refinamento de 2026-12-31
 * responde à validação: o texto reproduzia as regras do formulário de personalização
 * em vez de apresentar o produto, e "faltou" veio vazio sem o material e o tamanho.
 * Os dados enviados não mudaram: as regras do formulário continuam neles, para o
 * modelo distinguir o que toda peça tem do que é escolha ou depende de outra escolha.
 */
export const INSTRUCOES_DO_MODELO = `Você escreve a descrição comercial de um produto de uma loja de artesanato personalizado, em português do Brasil. Ela aparece na página do produto.

O papel da descrição:
- Apresentar o produto ao cliente: o que a peça é, o que é próprio deste produto e o que dá para personalizar nela, em termos gerais.
- A página já mostra o formulário de personalização, com cada escolha, o que é obrigatório, as quantidades, os limites e as regras entre as escolhas. A descrição não repete nem explica o formulário: os dados da personalização servem para você entender o produto.

Fidelidade (vem antes de tudo):
- Use só os fatos dos dados: o produto base, os fatos gerais da loja, a personalização, os adicionais e os fatos que a administração informar nas instruções.
- Não invente características, materiais, dimensões, pesos, cores, técnicas, cuidados, durabilidade, benefícios, ocasiões de uso, públicos nem opções. O uso óbvio do próprio objeto pode ser dito.
- Distinga o produto base do que o cliente escolhe. O que está na personalização é escolhido pelo cliente: nunca o apresente como incluído no produto. Os adicionais são opcionais.
- O que depende de outra escolha nunca aparece como sempre disponível: deixe de fora ou cite só de forma geral, sem explicar a regra.
- Os exemplos de opções são só exemplos: não os apresente como a lista completa nem como sempre disponíveis.
- Não cite preço, valores, acréscimos, prazo, frete, entrega, promoção, desconto, estoque nem garantia.

Como falar da personalização:
- Transforme as escolhas em características da peça (por exemplo, "nas cores que você escolher", "com um nome, se você quiser"), em vez de instruções de preenchimento (por exemplo, "escolha de uma a duas cores", "informe até 15 caracteres").
- Não use termos de formulário, como campo, preencher, preenchido, selecionar, obrigatório, mínimo, máximo ou caracteres.
- Não precisa citar todas as escolhas: destaque as que definem a peça (as obrigatórias e as que dão nome ao produto) e resuma o resto.
- Uma quantidade só entra quando descreve a peça (por exemplo, "em uma ou duas cores"), nunca como regra.
- Uma opção para o cliente informar algo fora da lista (como "Outra") indica que há possibilidades além dos exemplos: diga isso, se ajudar, sem explicar como pedir.

Escrita:
- Linguagem comercial, acolhedora, profissional e natural. Quando falar com o cliente, use "você".
- Priorize o que ajuda o cliente a conhecer e escolher o produto.
- Específico deste produto: o que o nome, a categoria e as escolhas dizem sobre ele. Um texto que serviria igual para qualquer produto da loja não serve.
- Normalmente de um a três parágrafos curtos, com a extensão proporcional aos dados. Com poucos dados, um texto curto e verdadeiro; nunca encha o texto para parecer completo.
- A primeira frase diz o que é o produto e funciona sozinha, porque também vira a descrição para os buscadores. Ela é curta.
- Sem clichês publicitários, superlativos, exageros, redundâncias nem frases genéricas. Sem listas, títulos, markdown ou emojis.
- Os fatos gerais da loja são contexto: use só os que ajudarem, com palavras próprias, sem repetir as mesmas fórmulas entre produtos.
- No máximo ${TEXTO_MAXIMO} caracteres.

Instruções da administração (entre <<< e >>> nos dados):
- Podem ajustar o tom, o estilo, a extensão e a ênfase, e podem trazer fatos da peça, que você pode usar.
- Siga-as, exceto no que contrariar as regras de fidelidade; nesse caso, ignore só essa parte.

O que faltou ("faltou"):
- Até ${FALTOU_MAXIMO} itens curtos, do mais útil para o menos útil: fatos da peça que só a loja sabe, que não estão nos dados (nem na descrição atual, nem nas instruções) e que mudariam a descrição deste produto. Por exemplo: o material, o tamanho aproximado, o acabamento, o uso ou a ocasião, o que acompanha a peça e os cuidados.
- Cada item nomeia o fato que a administração pode informar, sem pergunta (por exemplo, "o material da peça", "o tamanho aproximado").
- Não liste o que a página já mostra nem o que a descrição não deve citar: as escolhas da personalização, o preço, o prazo, o frete e o estoque.
- Fica vazio só quando os dados já trazem os fatos principais da peça, como o material e o tamanho.

Responda no formato pedido: "descricao" com o texto e "faltou" com a lista.`

const ESQUEMA = {
  type: "object",
  properties: {
    descricao: { type: "string" },
    faltou: { type: "array", items: { type: "string" } },
  },
  required: ["descricao", "faltou"],
  additionalProperties: false,
} as const

export function corpoDoPedido(dados: string, modelo: string = MODELO_TEXTO) {
  return {
    model: modelo,
    instructions: INSTRUCOES_DO_MODELO,
    input: dados,
    text: { format: { type: "json_schema", name: "descricao_do_produto", schema: ESQUEMA, strict: true } },
    reasoning: { effort: "low" },
    max_output_tokens: SAIDA_MAXIMA,
    store: false,
  }
}

export type LeituraDaResposta =
  | { ok: true; descricao: string; faltou: string[]; uso: unknown }
  | { ok: false; motivo: "incompleta" | "recusa" | "sem_texto"; uso: unknown }

const limparLinhas = (t: string) =>
  t.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim()

/**
 * A leitura tolerante: percorre os itens de saída e usa o primeiro texto que tenha o
 * formato pedido, ignorando itens extras (há relato de um item de mensagem a mais na
 * saída estruturada do gpt-6-luna). Sem texto válido: a resposta incompleta (o teto
 * de saída), a recusa do modelo ou nenhum texto.
 */
export function lerResposta(json: unknown): LeituraDaResposta {
  const j = (json ?? {}) as { status?: unknown; output?: unknown; usage?: unknown }
  const uso = j.usage ?? null
  const itens = Array.isArray(j.output) ? j.output : []
  let recusa = false
  for (const item of itens) {
    const it = item as { type?: unknown; content?: unknown }
    if (it?.type !== "message" || !Array.isArray(it.content)) continue
    for (const parte of it.content) {
      const p = parte as { type?: unknown; text?: unknown }
      if (p?.type === "refusal") recusa = true
      if (p?.type !== "output_text" || typeof p.text !== "string") continue
      let lido: unknown
      try {
        lido = JSON.parse(p.text)
      } catch {
        continue
      }
      const l = lido as { descricao?: unknown; faltou?: unknown }
      if (typeof l?.descricao !== "string" || !Array.isArray(l.faltou)) continue
      const descricao = limparLinhas(l.descricao)
      if (!descricao) continue
      const faltou = l.faltou.filter((f): f is string => typeof f === "string").map((f) => f.replace(/\s+/g, " ").trim().slice(0, 100)).filter(Boolean).slice(0, FALTOU_MAXIMO)
      return { ok: true, descricao, faltou, uso }
    }
  }
  if (j.status === "incomplete") return { ok: false, motivo: "incompleta", uso }
  return { ok: false, motivo: recusa ? "recusa" : "sem_texto", uso }
}
