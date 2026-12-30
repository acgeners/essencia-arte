/**
 * Os estilos da edição de fotografias com IA (docs/PROPOSTA-FERRAMENTAS-IA.md, §5):
 * três modos e quatro paletas, e o texto enviado ao provedor, montado por blocos,
 * com o mesmo bloco de fidelidade em todos os modos.
 *
 * Os blocos são os da avaliação complementar da prova de conceito (2026-12-28),
 * sem mudança: sem instruções adicionais, o texto sai idêntico, byte a byte, ao que
 * foi avaliado pela Ana (tests/unit/ia-fotos-presets.test.ts compara com
 * poc/imagens-ia/nucleo.mjs). Uma mudança em qualquer bloco muda PRESETS_VERSAO.
 *
 * As instruções adicionais (§5.8) entram num bloco próprio, depois da cena e antes
 * da fidelidade, entre aspas: a fidelidade fica com a última palavra. A ordem que
 * vale nos conflitos, aprovada pela Ana em 2026-12-29: a fidelidade da peça, a
 * identidade do estilo e da paleta escolhidos, as instruções adicionais e, por fim,
 * os detalhes estéticos do preset.
 */
import { normalizarInstrucoes } from "./instrucoes"

/** O modelo indicado pela OpenAI para edições precisas (o da prova de conceito). */
export const MODELO = "gpt-image-2.6-sunburst"

export const PRESETS_VERSAO = "2026-12-28"

export type Modo = "aprimorar" | "estudio" | "decorativo"
export type Paleta = "offwhite" | "branco" | "rosa" | "lavanda"

export const MODOS: Record<Modo, { nome: string; descricao: string; paleta: boolean }> = {
  aprimorar: { nome: "Aprimorar original", descricao: "Mantém o cenário da foto e melhora a luz, a nitidez e o enquadramento.", paleta: false },
  estudio: { nome: "Fotografia de estúdio", descricao: "Troca o fundo por uma superfície lisa na cor escolhida, com luz difusa e sombra suave.", paleta: true },
  decorativo: { nome: "Cenário decorativo", descricao: "Monta uma cena na cor escolhida, com um ou dois elementos discretos ao fundo.", paleta: true },
}
export const ORDEM_DOS_MODOS: Modo[] = ["aprimorar", "estudio", "decorativo"]

/** As paletas orientam a composição; a cor é do cenário, nunca da peça. */
export const PALETAS: Record<Paleta, { nome: string; superficie: string; cor: string }> = {
  offwhite: { nome: "Off-white quente", superficie: "neutra e clara, em tom off-white quente", cor: "#f1e9df" },
  branco: { nome: "Branco neutro", superficie: "branca e neutra", cor: "#f7f7f5" },
  rosa: { nome: "Rosa suave", superficie: "clara, em tom rosa suave", cor: "#f3deda" },
  lavanda: { nome: "Lavanda", superficie: "clara, em tom lavanda suave", cor: "#e6e0f0" },
}
export const ORDEM_DAS_PALETAS: Paleta[] = ["offwhite", "branco", "rosa", "lavanda"]
export const PALETA_PADRAO: Paleta = "offwhite"

export const ehModo = (v: unknown): v is Modo => typeof v === "string" && Object.hasOwn(MODOS, v)
export const ehPaleta = (v: unknown): v is Paleta => typeof v === "string" && Object.hasOwn(PALETAS, v)

/** Referências opcionais do modo decorativo, confirmadas pela Ana (2026-12-28): nenhuma é obrigatória. */
const DECORACAO = "tecido de linho, papel texturizado ou pequenas flores secas"

const BLOCOS = {
  abertura: {
    aprimorar: "Melhore esta foto para uma fotografia profissional de catálogo, em formato quadrado.",
    outros: "Transforme esta foto em uma fotografia profissional de catálogo, em formato quadrado.",
  },
  cena: {
    aprimorar:
      "Mantenha o cenário, a superfície e os objetos da foto. Melhore a iluminação, a exposição e a nitidez, suavize sombras " +
      "duras e retire pequenas distrações do cenário, como poeira e manchas, sem mudar o ambiente. Corrija a luz " +
      "só para mostrar as cores como elas são. Enquadre a peça no centro do quadrado; para isso, você pode recortar ou " +
      "estender discretamente o cenário em volta dela, nunca a peça.",
    estudio: "Substitua o fundo por uma superfície {superficie}, com cenário minimalista e elegante, luz difusa e sombra suave e natural.",
    decorativo:
      "Componha um cenário fotográfico profissional sobre uma superfície {superficie}, com luz difusa e sombra suave e natural. " +
      `Inclua um ou dois elementos decorativos discretos, como ${DECORACAO}, escolhidos conforme combinem com a peça; não é ` +
      "preciso usar todos. Eles ficam ao fundo ou nas bordas, afastados da peça, um pouco fora de foco e em harmonia com a " +
      "paleta. A peça é o elemento principal: nítida, centralizada e em destaque.",
  },
  paletaSoNoCenario: "A cor da paleta vale só para o cenário: a peça mantém exatamente as cores reais.",
  fidelidade:
    "Preserve exatamente a peça e tudo o que faz parte dela: formato, proporções, cores, materiais, desenhos, textos, " +
    "glitter, transparências, reflexos, acessórios e a quantidade de elementos. A luz pode melhorar, mas as cores reais " +
    "da peça não podem mudar.",
  transparencia: {
    aprimorar: "Nas partes transparentes, mantenha o que aparece através delas.",
    outros: "Nas partes transparentes, deixe ver o novo fundo, sem tingir a peça: a transparência mantém a cor e a clareza da foto.",
  },
  restricoes:
    "Não adicione, remova, complete nem redesenhe nenhum elemento da peça. Se ela estiver cortada na foto, mantenha o " +
    "corte encostado na borda da imagem, sem inventar a parte que falta.",
  restricaoDoModo: {
    aprimorar: "Não acrescente objetos ao cenário.",
    estudio: "",
    decorativo:
      "Não use objetos parecidos com produtos, como canetas, chaveiros, letras, placas, pingentes ou correntes, nem objetos " +
      "que toquem a peça, pareçam fazer parte dela ou acompanhá-la na compra.",
  },
  prioridade: "Se a estética e a fidelidade entrarem em conflito, fique com a fidelidade: esta imagem vai representar a peça à venda.",
  /** §5.8: o bloco das instruções adicionais e o limite do estilo (a identidade dele não muda). */
  instrucoes: "Ajustes pedidos para esta foto, que complementam o estilo: \"{texto}\". Siga esses ajustes no cenário, na luz e no enquadramento, {limite}. O que eles pedirem sobre a peça não vale.",
  limiteDoEstilo: {
    aprimorar: "sem mudar o ambiente da foto nem acrescentar objetos",
    estudio: "com o fundo liso, na cor escolhida, e sem objetos",
    decorativo: "com a cor do cenário escolhida e os elementos seguindo as regras abaixo",
  },
  prioridadeComInstrucoes:
    "Se a estética ou os ajustes pedidos entrarem em conflito com a fidelidade, fique com a fidelidade: esta imagem vai representar a peça à venda.",
} as const

/** O modo e a paleta conferidos: o aprimorar não tem paleta; os outros precisam de uma. */
export function conferirEstilo(modo: unknown, paleta: unknown): { ok: true; modo: Modo; paleta: Paleta | null } | { ok: false } {
  if (!ehModo(modo)) return { ok: false }
  if (!MODOS[modo].paleta) return paleta === null || paleta === undefined || paleta === "" ? { ok: true, modo, paleta: null } : { ok: false }
  return ehPaleta(paleta) ? { ok: true, modo, paleta } : { ok: false }
}

/**
 * O texto enviado ao provedor. As instruções já devem estar conferidas (até o limite);
 * aqui elas são normalizadas de novo e as aspas duplas viram simples, para não fechar
 * o bloco. Elas nunca passam pela troca do {superficie} da cena.
 */
export function montarInstrucao(modo: Modo, paleta: Paleta | null, instrucoes?: string | null): string {
  const m = MODOS[modo]
  if (!m) throw new Error(`modo desconhecido: ${modo}`)
  if (m.paleta && !(paleta && PALETAS[paleta])) throw new Error(`o modo ${modo} precisa de uma paleta`)
  if (!m.paleta && paleta) throw new Error(`o modo ${modo} não aceita paleta`)
  const outros = modo === "aprimorar" ? "aprimorar" : "outros"
  const cena = BLOCOS.cena[modo].replace("{superficie}", m.paleta && paleta ? PALETAS[paleta].superficie : "")
  const texto = normalizarInstrucoes(instrucoes)
  const ajustes = texto
    ? BLOCOS.instrucoes.replace("{limite}", BLOCOS.limiteDoEstilo[modo]).replace("{texto}", () => texto.replace(/["“”«»]/g, "'"))
    : ""
  return [
    BLOCOS.abertura[outros], cena, m.paleta ? BLOCOS.paletaSoNoCenario : "", ajustes, BLOCOS.fidelidade, BLOCOS.transparencia[outros],
    BLOCOS.restricoes, BLOCOS.restricaoDoModo[modo], texto ? BLOCOS.prioridadeComInstrucoes : BLOCOS.prioridade,
  ].filter(Boolean).join(" ")
}

export const nomeDoEstilo = (modo: Modo, paleta: Paleta | null) => `${MODOS[modo].nome}${paleta ? ` · ${PALETAS[paleta].nome}` : ""}`
