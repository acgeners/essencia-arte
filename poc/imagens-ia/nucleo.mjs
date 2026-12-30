// Núcleo da prova de conceito da edição generativa das fotos (2026-12-27): as contas e
// as regras, sem rede e sem disco. O script (scripts/poc-imagens-ia.mjs) cuida do
// resto; os testes (tests/unit/poc-imagens-ia.test.ts) cobrem tudo o que está aqui.
//
// Fontes (conferidas em 2026-12-27):
// - preços: https://developers.openai.com/api/docs/pricing (Images, Standard)
// - tokens de saída por qualidade: https://developers.openai.com/api/docs/guides/image-generation
//   ("Calculating costs", GPT-Image-2.6)
// - formato do pedido e da resposta: https://developers.openai.com/api/reference/resources/images/methods/edit

/** O modelo indicado pela OpenAI para edições precisas ("Detailed image editing"). */
export const MODELO = "gpt-image-2.6-sunburst"

/**
 * O texto usado pela Ana no teste do ChatGPT, sem mudança: é a referência de qualidade.
 * Ele cita "corrente e pompom", que são da Caneta Angel; numa peça sem eles, o pedido
 * pode induzir o modelo a inventá-los. Por isso o genérico, abaixo, para as outras peças.
 */
export const TEXTO_ORIGINAL =
  "Transforme esta foto em uma fotografia profissional de catálogo, em formato quadrado. " +
  "Substitua o fundo por uma superfície neutra e clara, em tom off-white quente, com cenário minimalista e elegante, " +
  "luz difusa e sombra suave e natural. Preserve exatamente a peça: formato, proporções, cores, desenhos, textos, " +
  "glitter, transparências, corrente e pompom. Nas partes transparentes, mostre o novo fundo. Não adicione, remova " +
  "nem redesenhe nenhum elemento da peça. Se ela estiver cortada na foto, mantenha o corte encostado na borda da " +
  "imagem, sem inventar a parte que falta."

/** O mesmo texto, sem citar acessórios que a peça pode não ter. O estilo é idêntico. */
export const TEXTO_GENERICO = TEXTO_ORIGINAL.replace(
  "Preserve exatamente a peça: formato, proporções, cores, desenhos, textos, glitter, transparências, corrente e pompom.",
  "Preserve exatamente a peça e tudo o que faz parte dela: formato, proporções, cores, desenhos, textos, glitter, transparências e acessórios.",
)

/** @type {Record<string, string>} */
export const TEXTOS = { original: TEXTO_ORIGINAL, generico: TEXTO_GENERICO }

/**
 * Os presets da avaliação complementar (2026-12-28): os três modos e as quatro paletas
 * do escopo revisto (docs/PROPOSTA-FERRAMENTAS-IA.md, seção 5). A instrução é montada por
 * blocos, com o mesmo bloco de fidelidade em todos os modos; é o desenho proposto para a
 * integração (src/lib/ia/fotos/presets.ts). Uma mudança em qualquer texto muda a versão.
 */
export const PRESETS_VERSAO = "2026-12-28"

/** @type {Record<string, { nome: string, paleta: boolean }>} */
export const MODOS = {
  aprimorar: { nome: "Aprimorar original", paleta: false },
  estudio: { nome: "Fotografia de estúdio", paleta: true },
  decorativo: { nome: "Cenário decorativo", paleta: true },
}

/** As paletas orientam a composição; a cor é do cenário, nunca da peça. */
/** @type {Record<string, { nome: string, superficie: string }>} */
export const PALETAS = {
  offwhite: { nome: "Off-white quente", superficie: "neutra e clara, em tom off-white quente" },
  branco: { nome: "Branco neutro", superficie: "branca e neutra" },
  rosa: { nome: "Rosa suave", superficie: "clara, em tom rosa suave" },
  lavanda: { nome: "Lavanda", superficie: "clara, em tom lavanda suave" },
}

/** Referências opcionais do modo decorativo, confirmadas pela Ana (2026-12-28): nenhuma é obrigatória. */
export const DECORACAO = "tecido de linho, papel texturizado ou pequenas flores secas"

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
}

/**
 * A instrução de um modo e uma paleta (o aprimorar não tem paleta).
 * @param {string} modo
 * @param {string | null | undefined} paleta
 */
export function montarInstrucao(modo, paleta) {
  const m = MODOS[modo]
  if (!m) throw new Error(`modo desconhecido: ${modo}`)
  if (m.paleta && !PALETAS[paleta ?? ""]) throw new Error(`o modo ${modo} precisa de uma paleta: ${Object.keys(PALETAS).join(", ")}`)
  if (!m.paleta && paleta) throw new Error(`o modo ${modo} não aceita paleta`)
  const outros = modo === "aprimorar" ? "aprimorar" : "outros"
  const cena = BLOCOS.cena[modo].replace("{superficie}", m.paleta ? PALETAS[paleta ?? ""].superficie : "")
  return [
    BLOCOS.abertura[outros], cena, m.paleta ? BLOCOS.paletaSoNoCenario : "", BLOCOS.fidelidade, BLOCOS.transparencia[outros],
    BLOCOS.restricoes, BLOCOS.restricaoDoModo[modo], BLOCOS.prioridade,
  ].filter(Boolean).join(" ")
}

/** A saída da avaliação complementar: WebP, com a compressão proposta para a integração. */
export const SAIDA_WEBP = { formato: "webp", compressao: 90 }

/**
 * O plano da avaliação complementar, autorizado pela Ana em 2026-12-28: sete chamadas,
 * nesta ordem, com as quatro fotos da rodada inicial. É uma lista fechada; cada item vai
 * uma vez. O produto confere a foto: se a lista local mudar de número, o item é recusado.
 * @type {Array<{ item: number, foto: number, produto: string, modo: string, paleta: string | null }>}
 */
export const PLANO_COMPLEMENTAR = [
  { item: 1, foto: 1, produto: "Caneta Angel", modo: "aprimorar", paleta: null },
  { item: 2, foto: 3, produto: "Letra Nome", modo: "aprimorar", paleta: null },
  { item: 3, foto: 2, produto: "Caneta Avião", modo: "estudio", paleta: "branco" },
  { item: 4, foto: 1, produto: "Caneta Angel", modo: "estudio", paleta: "rosa" },
  { item: 5, foto: 4, produto: "Placa personalizada", modo: "estudio", paleta: "lavanda" },
  { item: 6, foto: 1, produto: "Caneta Angel", modo: "decorativo", paleta: "offwhite" },
  { item: 7, foto: 4, produto: "Placa personalizada", modo: "decorativo", paleta: "lavanda" },
]

/**
 * O modo e a paleta de uma chamada do registro. As da rodada inicial não têm os campos:
 * foram o estúdio com off-white (o texto validado).
 * @param {{ modo?: string, paleta?: string | null }} c
 */
export const estiloDaChamada = (c) => ({ modo: c.modo ?? "estudio", paleta: c.modo ? (c.paleta ?? null) : "offwhite" })

/** Preços em US$ por 1 milhão de tokens (Standard, sem lote). */
export const PRECOS = { textoEntrada: 5, imagemEntrada: 8, imagemSaida: 30 }

/**
 * Tokens de saída publicados para o GPT-Image-2.6 no quadrado de 1024×1024, por qualidade.
 * @type {{ low: number, medium: number, high: number, xhigh: number, max: number, [qualidade: string]: number }}
 */
export const SAIDA_1024 = { low: 824, medium: 1449, high: 1756, xhigh: 3122, max: 7024 }

/**
 * As variantes possíveis, uma lista fechada: a avaliação é progressiva, não uma varredura
 * de parâmetros. Cada uma vira exatamente os parâmetros do pedido.
 * @type {Record<string, { size: string, quality: string, complexity?: string }>}
 */
export const VARIANTES = {
  padrao: { size: "1024x1024", quality: "high" },
  "complexidade-baixa": { size: "1024x1024", quality: "high", complexity: "low" },
  "1536x1536": { size: "1536x1536", quality: "high" },
}

/** O teto aprovado pela Ana para a prova de conceito inteira. */
export const LIMITES = { chamadas: 13, dolares: 3 }

/**
 * As gerações da prova de conceito foram encerradas pela Ana em 2026-12-28, com 11 das 13
 * chamadas: nenhuma chamada paga nesta etapa, nem as duas que sobravam no teto. Com isto,
 * o script recusa a OpenAI de verdade antes de ler a chave; o servidor falso dos testes
 * (127.0.0.1) continua valendo. Reabrir exige uma autorização nova e específica.
 */
export const GERACOES_ENCERRADAS = { em: "2026-12-28", motivo: "decisão da Ana; novas chamadas pagas só com autorização específica" }

/**
 * Premissas da estimativa conservadora da próxima chamada. A OpenAI não publica quantos
 * tokens custa a foto de entrada no 2.6 (só aparece no `usage` da resposta), nem a saída
 * acima de 1024×1024; e o efeito da `complexity` no custo não é documentado. Daí:
 * - saída: o número publicado, escalado pela área quando o quadrado é maior, vezes 2;
 * - foto de entrada: no mínimo 10.000 tokens (US$ 0,08), ou 1,5 vez o maior já medido;
 * - texto: no mínimo 1.000 tokens, ou 1,5 vez o maior já medido (o pedido tem uns 250).
 */
export const PREMISSAS = { margemSaida: 2, margemMedida: 1.5, imagemEntradaMinima: 10_000, textoEntradaMinimo: 1_000 }

const porMilhao = (tokens, preco) => (tokens * preco) / 1_000_000

/**
 * O custo de uma chamada concluída, pelo `usage` da resposta. Sem o detalhe da entrada,
 * toda ela é cobrada como imagem (a mais cara); toda a saída é cobrada como imagem.
 * O desconto de entrada em cache é ignorado (a conta fica por cima).
 * @param {{ input_tokens?: number, output_tokens?: number, input_tokens_details?: { text_tokens?: number, image_tokens?: number } } | null | undefined} uso
 */
export function custoDoUso(uso) {
  if (!uso) return null
  const entrada = uso.input_tokens ?? 0
  const det = uso.input_tokens_details
  const texto = det?.text_tokens ?? 0
  const imagem = det ? (det.image_tokens ?? Math.max(0, entrada - texto)) : entrada
  return porMilhao(texto, PRECOS.textoEntrada) + porMilhao(imagem, PRECOS.imagemEntrada) + porMilhao(uso.output_tokens ?? 0, PRECOS.imagemSaida)
}

/** @param {string} size */
function area(size) {
  const [w, h] = size.split("x").map(Number)
  return (w ?? 0) * (h ?? 0)
}

/**
 * A estimativa conservadora (pior caso plausível) da próxima chamada, em US$. É o valor
 * reservado antes do envio e o que fica contabilizado se a resposta não trouxer o uso.
 * @param {string} variante
 * @param {Array<{ provedor?: string, uso?: any }>} chamadas as já registradas (para usar o maior medido)
 */
export function estimativaConservadora(variante, chamadas = []) {
  const v = VARIANTES[variante]
  if (!v) throw new Error(`variante desconhecida: ${variante}`)
  const medidas = chamadas.filter((c) => c.uso)
  const maior = (/** @type {(u: any) => number} */ f) => Math.max(0, ...medidas.map((c) => f(c.uso) || 0))
  const publicada = (SAIDA_1024[v.quality] ?? SAIDA_1024.max) * Math.max(1, area(v.size) / (1024 * 1024))
  const saida = Math.max(publicada * PREMISSAS.margemSaida, maior((u) => u.output_tokens) * PREMISSAS.margemMedida)
  const imagem = Math.max(PREMISSAS.imagemEntradaMinima, maior((u) => u.input_tokens_details?.image_tokens ?? u.input_tokens) * PREMISSAS.margemMedida)
  const texto = Math.max(PREMISSAS.textoEntradaMinimo, maior((u) => u.input_tokens_details?.text_tokens) * PREMISSAS.margemMedida)
  const tokens = { saida: Math.ceil(saida), imagemEntrada: Math.ceil(imagem), textoEntrada: Math.ceil(texto) }
  return {
    dolares: porMilhao(tokens.saida, PRECOS.imagemSaida) + porMilhao(tokens.imagemEntrada, PRECOS.imagemEntrada) + porMilhao(tokens.textoEntrada, PRECOS.textoEntrada),
    tokens,
  }
}

/**
 * Os estados de uma chamada no registro:
 * - reservada: gravada antes do envio; se o script parar no meio, continua assim;
 * - concluida: resposta com a imagem e o uso (custo real);
 * - concluida_sem_uso: resposta com a imagem, sem o uso;
 * - recusada: o provedor respondeu com erro (a cobrança de pedidos com erro não é documentada);
 * - incerta: sem resposta (tempo esgotado ou conexão caída depois do envio): pode ter sido processada;
 * - sem_cobranca: credencial recusada (401/403), antes de o modelo processar [inferência];
 * - nao_enviada: a conexão nem chegou a ser feita.
 */
export const ESTADOS = ["reservada", "concluida", "concluida_sem_uso", "recusada", "incerta", "sem_cobranca", "nao_enviada"]

/** @param {{ estado: string }} c */
export const contaComoChamada = (c) => c.estado !== "sem_cobranca" && c.estado !== "nao_enviada"

/**
 * O que a chamada pesa no teto: o custo real, se houver; zero, se não chegou a ser
 * processada; senão, o pior caso reservado antes do envio.
 * @param {{ estado: string, custoEstimado?: number, custoReal?: number | null }} c
 */
export function custoContabilizado(c) {
  if (!contaComoChamada(c)) return 0
  if (c.estado === "concluida" && typeof c.custoReal === "number") return c.custoReal
  return c.custoEstimado ?? 0
}

/** @param {Array<{ estado: string, custoEstimado?: number, custoReal?: number | null }>} chamadas */
export function situacao(chamadas, limites = LIMITES) {
  const contadas = chamadas.filter(contaComoChamada)
  const real = contadas.reduce((s, c) => s + (c.estado === "concluida" && typeof c.custoReal === "number" ? c.custoReal : 0), 0)
  const comprometido = contadas.reduce((s, c) => s + custoContabilizado(c), 0)
  return {
    chamadas: contadas.length,
    custoReal: real,
    piorCasoPendente: comprometido - real,
    comprometido,
    restante: limites.dolares - comprometido,
    chamadasRestantes: limites.chamadas - contadas.length,
  }
}

/**
 * Se a próxima chamada cabe no teto: ela só sai se o já comprometido (custo real mais o
 * pior caso das incertas) somado à estimativa conservadora dela não passar do teto.
 * @param {Array<{ estado: string, custoEstimado?: number, custoReal?: number | null }>} chamadas
 * @param {number} estimativa
 */
export function podeChamar(chamadas, estimativa, limites = LIMITES) {
  const s = situacao(chamadas, limites)
  if (s.chamadasRestantes <= 0) return { ok: false, motivo: `o limite de ${limites.chamadas} chamadas foi atingido` }
  if (s.comprometido + estimativa > limites.dolares + 1e-9) {
    return { ok: false, motivo: `a estimativa conservadora (US$ ${estimativa.toFixed(4)}) passaria do teto: comprometido US$ ${s.comprometido.toFixed(4)} de US$ ${limites.dolares.toFixed(2)}` }
  }
  return { ok: true, motivo: null }
}

/**
 * Se já há uma chamada real medida (com o `usage`) nesta variante e neste formato de
 * saída. Sem ela, a chamada vai sozinha: a estimativa ainda depende só das premissas;
 * depois dela, passa a usar o uso medido, e o custo real é conferido antes das próximas.
 * As chamadas da rodada inicial não têm o campo: foram em PNG.
 * @param {Array<{ variante?: string, formato?: string, uso?: unknown, [campo: string]: unknown }>} chamadas
 * @param {string} variante
 */
export const temMedida = (chamadas, variante, formato = "png") =>
  chamadas.some((c) => c.variante === variante && (c.formato ?? "png") === formato && c.uso)

/**
 * Se o custo real passou do valor reservado antes do envio: a premissa da estimativa
 * falhou, e o script para para conferir (a próxima estimativa já usa o valor medido).
 * @param {{ estado: string, custoEstimado?: number, custoReal?: number | null }} c
 */
export const passouDaEstimativa = (c) =>
  c.estado === "concluida" && typeof c.custoReal === "number" && typeof c.custoEstimado === "number" && c.custoReal > c.custoEstimado + 1e-12

/**
 * Só o formato da chave (sk- e o resto sem espaços nem aspas), para avisar de uma linha
 * mal colada no .env.local sem mostrar nada dela.
 * @param {unknown} chave
 */
export const formatoDeChave = (chave) => typeof chave === "string" && /^sk-[A-Za-z0-9_-]{20,}$/.test(chave)

/** Erros de rede em que a conexão não chegou a ser feita: o pedido não saiu. */
const SEM_CONEXAO = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ENETUNREACH", "EHOSTUNREACH"])

/**
 * Classifica uma falha. Na dúvida, "incerta" ou "recusada": as duas pesam o pior caso.
 * @param {{ status?: number | null, codigoDeRede?: string | null }} falha
 */
export function classificarFalha({ status, codigoDeRede }) {
  if (!status && codigoDeRede && SEM_CONEXAO.has(codigoDeRede)) return "nao_enviada"
  if (status === 401 || status === 403) return "sem_cobranca"
  if (status) return "recusada"
  return "incerta"
}

/** Base64 de bytes, sem depender de Buffer (o núcleo roda no Node e nos testes). */
function base64(/** @type {Uint8Array} */ bytes) {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** As chaves que o pedido pode ter, e nenhuma outra (o teste confere). */
export const CHAVES_DO_PEDIDO = ["model", "prompt", "images", "size", "quality", "complexity", "output_format", "output_compression", "n", "store"]

/**
 * O corpo JSON do pedido de edição. A foto vai como data URL, então não há nome de
 * arquivo; `store: false` pede para a OpenAI não guardar a edição (num pedido em JSON,
 * ela guarda por padrão quando o projeto tem edições salvas). Sem `safety_identifier`
 * nem qualquer dado do produto. O texto vem de `texto` (os da rodada inicial) ou de
 * `modo` e `paleta` (os presets da avaliação complementar, que saem em WebP).
 * @param {{ imagem: Uint8Array, tipo: string, variante: string, texto?: string, modo?: string, paleta?: string | null }} p
 */
export function corpoDoPedido({ imagem, tipo, variante, texto, modo, paleta }) {
  const v = VARIANTES[variante]
  if (!v) throw new Error(`variante desconhecida: ${variante}`)
  if (texto && modo) throw new Error("use o texto da rodada inicial ou o modo, não os dois")
  const prompt = modo ? montarInstrucao(modo, paleta) : TEXTOS[texto ?? ""]
  if (!prompt) throw new Error(`texto desconhecido: ${texto}`)
  if (!["image/webp", "image/jpeg", "image/png"].includes(tipo)) throw new Error(`tipo de imagem não aceito: ${tipo}`)
  /** @type {Record<string, unknown>} */
  const corpo = {
    model: MODELO,
    prompt,
    images: [{ image_url: `data:${tipo};base64,${base64(imagem)}` }],
    size: v.size,
    quality: v.quality,
    output_format: modo ? SAIDA_WEBP.formato : "png",
    n: 1,
    store: false,
  }
  if (modo) corpo.output_compression = SAIDA_WEBP.compressao
  if (v.complexity) corpo.complexity = v.complexity
  return corpo
}

/**
 * Lê a resposta de sucesso: a imagem (base64) e o uso.
 * @param {any} json
 */
export function lerResposta(json) {
  const b64 = json?.data?.[0]?.b64_json
  if (typeof b64 !== "string" || b64.length === 0) throw new Error("a resposta não trouxe a imagem (data[0].b64_json)")
  return { b64, uso: json.usage ?? null, tamanho: json.size ?? null, qualidade: json.quality ?? null }
}

/**
 * O tipo da imagem pelos primeiros bytes.
 * @param {Uint8Array} b
 */
export function tipoDaImagem(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png"
  const ascii = (/** @type {number} */ i, /** @type {string} */ s) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0))
  if (b.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp"
  return null
}

/**
 * Os metadados encontrados na imagem (EXIF, XMP, IPTC, comentários, textos do PNG).
 * A foto só é enviada se a lista vier vazia. Perfis de cor (ICC) não contam: não
 * identificam ninguém.
 * @param {Uint8Array} b
 * @returns {string[]}
 */
export function metadadosNaImagem(b) {
  const achados = new Set()
  const tipo = tipoDaImagem(b)
  const ascii = (/** @type {number} */ i, /** @type {number} */ n) => String.fromCharCode(...b.subarray(i, i + n))
  if (tipo === "image/jpeg") {
    let i = 2
    while (i + 4 <= b.length && b[i] === 0xff) {
      const m = b[i + 1] ?? 0
      if (m === 0xd9 || m === 0xda) break
      const len = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)
      if (m === 0xe1) achados.add(ascii(i + 4, 4) === "Exif" ? "exif" : "xmp")
      else if (m === 0xed) achados.add("iptc")
      else if (m === 0xfe) achados.add("comentario")
      i += 2 + len
    }
  } else if (tipo === "image/webp") {
    let i = 12
    while (i + 8 <= b.length) {
      const id = ascii(i, 4)
      const len = (b[i + 4] ?? 0) | ((b[i + 5] ?? 0) << 8) | ((b[i + 6] ?? 0) << 16) | ((b[i + 7] ?? 0) << 24)
      if (id === "EXIF") achados.add("exif")
      else if (id === "XMP ") achados.add("xmp")
      i += 8 + len + (len % 2)
    }
  } else if (tipo === "image/png") {
    let i = 8
    while (i + 8 <= b.length) {
      const len = (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0
      const id = ascii(i + 4, 4)
      if (id === "eXIf") achados.add("exif")
      else if (id === "tEXt" || id === "iTXt" || id === "zTXt") achados.add("texto")
      else if (id === "tIME") achados.add("data")
      i += 12 + len
    }
  }
  return [...achados]
}

/**
 * Se já há uma geração da mesma foto na mesma variante e no mesmo estilo (modo e
 * paleta), para não repetir sem querer. Sem estilo, vale o da rodada inicial.
 * @param {Array<{ foto: number, variante: string, estado: string, modo?: string, paleta?: string | null }>} chamadas
 * @param {number} foto
 * @param {string} variante
 * @param {{ modo?: string, paleta?: string | null }} [estilo]
 */
export function jaGerada(chamadas, foto, variante, estilo = {}) {
  const alvo = estiloDaChamada(estilo)
  return chamadas.some((c) => {
    const e = estiloDaChamada(c)
    return c.foto === foto && c.variante === variante && e.modo === alvo.modo && e.paleta === alvo.paleta && contaComoChamada(c)
  })
}

/**
 * O manifesto C2PA (a procedência que a OpenAI grava na imagem), procurado pela
 * estrutura do arquivo: o bloco caBX do PNG, o bloco C2PA do WebP ou o segmento APP11
 * (JUMBF) do JPEG. Não valida a assinatura (isso pede uma biblioteca própria); diz se o
 * manifesto está lá, o tamanho e se ele cita a OpenAI.
 * @param {Uint8Array} b
 * @returns {{ c2pa: boolean, bytes: number, openai: boolean }}
 */
export function procedenciaNaImagem(b) {
  const tipo = tipoDaImagem(b)
  const ascii = (/** @type {number} */ i, /** @type {number} */ n) => String.fromCharCode(...b.subarray(i, i + n))
  const blocos = []
  if (tipo === "image/png") {
    let i = 8
    while (i + 8 <= b.length) {
      const len = (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0
      if (ascii(i + 4, 4) === "caBX") blocos.push([i + 8, len])
      i += 12 + len
    }
  } else if (tipo === "image/webp") {
    let i = 12
    while (i + 8 <= b.length) {
      const len = (b[i + 4] ?? 0) | ((b[i + 5] ?? 0) << 8) | ((b[i + 6] ?? 0) << 16) | ((b[i + 7] ?? 0) << 24)
      if (ascii(i, 4) === "C2PA") blocos.push([i + 8, len])
      i += 8 + len + (len % 2)
    }
  } else if (tipo === "image/jpeg") {
    let i = 2
    while (i + 4 <= b.length && b[i] === 0xff) {
      const m = b[i + 1] ?? 0
      if (m === 0xd9 || m === 0xda) break
      const len = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)
      if (m === 0xeb && ascii(i + 4, len - 2).includes("c2pa")) blocos.push([i + 4, len - 2])
      i += 2 + len
    }
  }
  const bytes = blocos.reduce((s, [, n]) => s + n, 0)
  const openai = blocos.some(([ini, n]) => ascii(ini, Math.min(n, b.length - ini)).includes("OpenAI"))
  return { c2pa: blocos.length > 0, bytes, openai }
}

/**
 * Se a imagem pode ter transparência, pelo cabeçalho: o PNG com canal alfa (tipo de cor 4
 * ou 6) ou com tRNS, e o WebP com a marca de alfa (VP8X) ou o alfa do sem perdas (VP8L).
 * O JPEG nunca tem. A galeria só põe o quadriculado atrás das imagens que podem ter.
 * @param {Uint8Array} b
 */
export function podeTerTransparencia(b) {
  const tipo = tipoDaImagem(b)
  const ascii = (/** @type {number} */ i, /** @type {number} */ n) => String.fromCharCode(...b.subarray(i, i + n))
  if (tipo === "image/png") {
    if (b[25] === 4 || b[25] === 6) return true
    let i = 8
    while (i + 8 <= b.length) {
      const len = (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0
      const id = ascii(i + 4, 4)
      if (id === "tRNS") return true
      if (id === "IDAT") return false
      i += 12 + len
    }
    return false
  }
  if (tipo === "image/webp") {
    const id = ascii(12, 4)
    if (id === "VP8X") return ((b[20] ?? 0) & 0x10) !== 0
    if (id === "VP8L") return (((b[24] ?? 0) >> 4) & 1) === 1
    return false
  }
  return false
}
