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
 * Se já há uma chamada real medida (com o `usage`) nesta variante. Sem ela, a chamada vai
 * sozinha: a estimativa ainda depende só das premissas; depois dela, passa a usar o uso
 * medido, e o custo real é conferido antes das próximas.
 * @param {Array<{ variante?: string, uso?: unknown, [campo: string]: unknown }>} chamadas
 * @param {string} variante
 */
export const temMedida = (chamadas, variante) => chamadas.some((c) => c.variante === variante && c.uso)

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
export const CHAVES_DO_PEDIDO = ["model", "prompt", "images", "size", "quality", "complexity", "output_format", "n", "store"]

/**
 * O corpo JSON do pedido de edição. A foto vai como data URL, então não há nome de
 * arquivo; `store: false` pede para a OpenAI não guardar a edição (num pedido em JSON,
 * ela guarda por padrão quando o projeto tem edições salvas). Sem `safety_identifier`
 * nem qualquer dado do produto.
 * @param {{ imagem: Uint8Array, tipo: string, variante: string, texto: string }} p
 */
export function corpoDoPedido({ imagem, tipo, variante, texto }) {
  const v = VARIANTES[variante]
  if (!v) throw new Error(`variante desconhecida: ${variante}`)
  const prompt = TEXTOS[texto]
  if (!prompt) throw new Error(`texto desconhecido: ${texto}`)
  if (!["image/webp", "image/jpeg", "image/png"].includes(tipo)) throw new Error(`tipo de imagem não aceito: ${tipo}`)
  /** @type {Record<string, unknown>} */
  const corpo = {
    model: MODELO,
    prompt,
    images: [{ image_url: `data:${tipo};base64,${base64(imagem)}` }],
    size: v.size,
    quality: v.quality,
    output_format: "png",
    n: 1,
    store: false,
  }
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
 * Se já há uma geração da mesma foto na mesma variante (para não repetir sem querer).
 * @param {Array<{ foto: number, variante: string, estado: string }>} chamadas
 */
export const jaGerada = (chamadas, foto, variante) => chamadas.some((c) => c.foto === foto && c.variante === variante && contaComoChamada(c))
