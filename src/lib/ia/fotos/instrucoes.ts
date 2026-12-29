/**
 * As instruções adicionais da edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md,
 * §5.8, aprovada pela Ana em 2026-12-29): um texto opcional que complementa o estilo
 * escolhido, sem passar das regras de fidelidade. Funções puras, usadas pela tela (o
 * contador e os avisos) e pelo servidor (a conferência antes de reservar a cota).
 *
 * O texto é entrada não confiável: ele só entra no texto do pedido, no bloco das
 * instruções (src/lib/ia/fotos/presets.ts), e nunca decide parâmetros, credenciais
 * ou permissões. Não é guardado: o registro só marca que houve instruções.
 */
import type { Modo } from "./presets"

export const LIMITE_INSTRUCOES = 500

/**
 * Sem caracteres de controle nem invisíveis (largura zero, direção do texto), na
 * forma NFC, com as quebras de linha como espaço e os espaços simples. Vazio vira null.
 */
export function normalizarInstrucoes(texto: unknown): string | null {
  if (typeof texto !== "string") return null
  const t = texto
    .normalize("NFC")
    .replace(/[\r\n\t\u2028\u2029]+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
  return t || null
}

/** O tamanho em caracteres (pontos de código): um emoji conta 1, como na tela. */
export const tamanhoDasInstrucoes = (texto: string | null) => (texto ? [...texto].length : 0)

/** A conferência do servidor: o texto normalizado, ou a recusa (nunca corta em silêncio). */
export function conferirInstrucoes(texto: unknown): { ok: true; texto: string | null } | { ok: false; erro: string } {
  if (texto !== undefined && texto !== null && typeof texto !== "string") return { ok: false, erro: "As instruções adicionais precisam ser texto." }
  const t = normalizarInstrucoes(texto)
  const n = tamanhoDasInstrucoes(t)
  if (n > LIMITE_INSTRUCOES) {
    return { ok: false, erro: `As instruções adicionais têm ${n} caracteres; o limite é ${LIMITE_INSTRUCOES}. Encurte o texto e tente de novo.` }
  }
  return { ok: true, texto: t }
}

/** A ajuda do campo e um exemplo, por estilo: o que as instruções podem ajustar nele. */
export const AJUDA_DAS_INSTRUCOES: Record<Modo, { ajuda: string; exemplo: string }> = {
  aprimorar: {
    ajuda: "Neste estilo, o cenário da foto fica. Use para a luz, a nitidez e o enquadramento.",
    exemplo: "Ex.: luz mais suave, sem reflexos fortes; enquadramento um pouco mais aberto.",
  },
  estudio: {
    ajuda: "Neste estilo, o fundo é liso, na cor escolhida. Use para a superfície, a luz, a sombra e o enquadramento.",
    exemplo: "Ex.: superfície levemente brilhante, com reflexo suave; sombra mais curta.",
  },
  decorativo: {
    ajuda: "Neste estilo, dá para ajustar o cenário, a superfície, os elementos decorativos, a luz, o enquadramento, a atmosfera e temas da estação.",
    exemplo: "Ex.: tema de Natal, com ramos de pinheiro desfocados ao fundo.",
  },
}

/**
 * A nota de privacidade (ressalva 3 da Ana, 2026-12-29): o que a loja guarda, sem
 * prometer o que o provedor faz, e o pedido de não escrever dados pessoais.
 */
export const NOTA_DE_PRIVACIDADE =
  "O Essência & Arte não guarda estas instruções: elas valem só nesta sessão, junto de cada versão. " +
  "Elas vão à OpenAI com a foto e seguem a política de dados dela. Não escreva dados pessoais nem informações sensíveis."

export type AvisoDasInstrucoes = { id: string; texto: string; trocarPara: Modo | null }

// Avisos locais, por palavras-chave (ressalva 1 da Ana: simples, proporcionais e não
// intrusivos, sem classificador nem validação semântica). Nunca bloqueiam e erram
// para os dois lados: a garantia continua sendo a conferência de cada versão.
const TEMAS = "natal|pascoa|dia das maes|namorados|halloween|junin\\w*|outono|primavera|verao|inverno|tema\\w*|sazona\\w*"
const ELEMENTOS = `flor\\w*|folha\\w*|ramo\\w*|vela\\w*|decora\\w*|enfeite\\w*|objeto\\w*|elemento\\w*|pinh\\w*|laco\\w*|fita\\w*|${TEMAS}`
const REGRAS: { id: string; modos: Modo[] | null; trocarPara?: Modo; teste: (t: string) => boolean; texto: (paleta: string | null) => string }[] = [
  {
    id: "cenario", modos: ["aprimorar"], trocarPara: "decorativo",
    teste: (t) => new RegExp(`\\b(fundo|cenario|superficie|mesa|tecido\\w*|linho|madeira|marmore|${ELEMENTOS})\\b`).test(t),
    texto: () => "O Aprimorar mantém o cenário da foto: pedidos para trocá-lo ou incluir elementos não valem aqui. Para isso, use o Cenário decorativo.",
  },
  {
    id: "elementos", modos: ["estudio"], trocarPara: "decorativo",
    teste: (t) => new RegExp(`\\b(${ELEMENTOS}|tecido\\w*|linho)\\b`).test(t),
    texto: () => "A fotografia de estúdio tem fundo liso, sem objetos. Para elementos ou temas, use o Cenário decorativo.",
  },
  {
    id: "cor", modos: ["estudio", "decorativo"],
    teste: (t) => /\b(fundo|cenario|superficie|parede)\s+(\w+\s+){0,3}(azul|verde|amarel|vermelh|pret|cinza|roxo|laranja|marrom|dourad|prat|bege|rosa|lilas|lavanda|branc|colorid)\w*/.test(t),
    texto: (paleta) => `A cor do cenário vem do fundo escolhido${paleta ? ` (${paleta})` : ""}. Para outra cor, escolha outra amostra.`,
  },
  {
    id: "peca", modos: null,
    teste: (t) => /\b(mud|troc|alter|remov|apag|pint|redesenh|recolor|aument|diminu)\w*/.test(t) && /\b(peca|caneta|chaveiro|placa|letra|pingente|topo|glitter|resina|produto)\w*/.test(t),
    texto: () => "As instruções ajustam a foto, não a peça: formato, cores, textos e acessórios ficam como são. O que pedir para mudar a peça é ignorado.",
  },
  {
    id: "angulo", modos: null,
    teste: (t) => /\b(gire|girar|girad[ao]|rotacion\w*|inclin\w*|vire|virar|virad[ao]|de lado|de perfil|angulo|perspectiva|vista de cima|visto de cima)\b/.test(t),
    texto: () => "Mudar o ângulo ou a posição da peça obriga a IA a redesenhá-la. Prefira o enquadramento: mais perto, mais aberto ou com mais espaço em volta.",
  },
  {
    id: "texto", modos: null,
    teste: (t) => /\b(escrev\w*|frase\w*|letreiro\w*|palavra\w*|legenda\w*|lettering)\b/.test(t),
    texto: () => "Textos no cenário podem parecer parte da peça ou da personalização, e a IA costuma errar letras. Prefira um cenário sem textos.",
  },
  {
    id: "luz", modos: null,
    teste: (t) => /\b(luz (quente|dourada|colorida|azul|rosa|amarela|neon)|por do sol|fim de tarde|neon|filtro\w*|sepia|preto e branco|vintage)\b/.test(t),
    texto: () => "Luz colorida ou filtros podem mudar as cores aparentes da peça, que não podem mudar. Confira com atenção antes de adicionar.",
  },
]

/** Os avisos de um texto no estilo e no fundo escolhidos (o nome da paleta, para a mensagem). */
export function avisosDasInstrucoes(texto: string | null, modo: Modo, nomeDaPaleta: string | null): AvisoDasInstrucoes[] {
  if (!texto) return []
  const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  return REGRAS.filter((r) => (!r.modos || r.modos.includes(modo)) && r.teste(t)).map((r) => ({
    id: r.id,
    texto: r.texto(nomeDaPaleta),
    trocarPara: r.trocarPara ?? null,
  }))
}
