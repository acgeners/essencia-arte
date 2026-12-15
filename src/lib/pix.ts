/**
 * PIX estático (BR Code, padrão EMV) para a entrada dos pedidos.
 *
 * Referência: Manual de Padrões para Iniciação do Pix, BCB, v2.10.0
 * https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/II_ManualdePadroesparaIniciacaodoPix.pdf
 *   §2.5.1  formato das chaves (o do Manual Operacional do DICT)
 *   §2.6.2  txid do QR estático: até 25 caracteres, só a-z, A-Z e 0-9; "***" se ausente
 *   nota 26 o pagador vê o nome do DICT; o nome do QR (campo 59) é ignorado por ele
 *
 * Tudo aqui é ASCII imprimível: os tamanhos dos campos e o CRC são contados em
 * bytes, e em ASCII byte = caractere (COE-22: acento no nome ou na cidade
 * deixava o tamanho e o CRC errados).
 */

import { emDemonstracao } from "@/lib/demonstracao"

export type TipoChave = "celular" | "cpf" | "cnpj" | "email" | "aleatoria"

export const TIPOS_CHAVE: readonly TipoChave[] = ["celular", "cpf", "cnpj", "email", "aleatoria"]

export interface ConfiguracaoPix {
  chave: string
  tipo: TipoChave
  nome: string
  cidade: string
}

export type ResultadoChave = { ok: true; chave: string; tipo: TipoChave } | { ok: false; problema: string }

const CELULAR = /^\+55[1-9]{2}9\d{8}$/
const ALEATORIA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EMAIL = /^[a-z0-9.!#$&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

/** CPF: 11 dígitos com os dois dígitos verificadores certos (e não todos iguais). */
export function cpfValido(digitos: string): boolean {
  if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false
  const dv = (n: number) => {
    let soma = 0
    for (let i = 0; i < n; i++) soma += Number(digitos[i]) * (n + 1 - i)
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }
  return dv(9) === Number(digitos[9]) && dv(10) === Number(digitos[10])
}

/**
 * CNPJ, numérico ou alfanumérico (12 caracteres 0-9/A-Z e 2 dígitos
 * verificadores). Cada caractere vale o código ASCII menos 48, então os
 * numéricos dão o mesmo resultado da regra antiga.
 */
export function cnpjValido(valor: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(valor) || /^(\d)\1{13}$/.test(valor)) return false
  const dv = (n: number) => {
    let soma = 0
    for (let i = 0; i < n; i++) {
      const peso = ((n - 1 - i) % 8) + 2
      soma += (valor.charCodeAt(i) - 48) * peso
    }
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  return dv(12) === Number(valor[12]) && dv(13) === Number(valor[13])
}

/**
 * Chave PIX no formato do DICT, a partir do valor configurado.
 *
 * Com o tipo declarado (PIX_KEY_TYPE), a chave é lida como desse tipo: um
 * celular escrito sem +55 vira +55DDNNNNNNNNN; um CPF com pontuação perde a
 * pontuação. Sem o tipo, só formatos inequívocos são aceitos: "+55...", e-mail,
 * chave aleatória e CNPJ. Onze dígitos sem "+" podem ser CPF ou celular sem o
 * +55 (o erro do COE-22, em 2026-12-08), então exigem o tipo declarado.
 *
 * Isto confere só o formato. Se a chave existe e é da loja, só o banco sabe
 * (por isso o QR foi lido no app do banco em 2026-12-08).
 */
export function normalizarChave(valor: string | undefined, tipoDeclarado?: string): ResultadoChave {
  const bruta = (valor ?? "").trim()
  if (!bruta) return { ok: false, problema: "chave PIX não configurada (PIX_KEY)" }

  const declarado = (tipoDeclarado ?? "").trim().toLowerCase()
  if (declarado && !TIPOS_CHAVE.includes(declarado as TipoChave)) {
    return { ok: false, problema: `PIX_KEY_TYPE inválido (use ${TIPOS_CHAVE.join(", ")})` }
  }
  const tipo = (declarado || inferirTipo(bruta)) as TipoChave | "ambigua" | null
  if (tipo === "ambigua") {
    return {
      ok: false,
      problema: "chave PIX com 11 dígitos pode ser CPF ou celular sem +55: escreva o celular como +55DDNNNNNNNNN ou defina PIX_KEY_TYPE (cpf ou celular)",
    }
  }
  if (!tipo) return { ok: false, problema: "chave PIX em formato não reconhecido" }

  switch (tipo) {
    case "celular": {
      let digitos = bruta.replace(/[\s().-]/g, "")
      if (digitos.startsWith("+")) digitos = digitos.slice(1)
      else if (/^\d{10,11}$/.test(digitos)) digitos = "55" + digitos
      const chave = "+" + digitos
      return CELULAR.test(chave)
        ? { ok: true, chave, tipo }
        : { ok: false, problema: "chave de celular inválida (formato +55DDNNNNNNNNN, celular com 9 dígitos)" }
    }
    case "cpf": {
      const chave = bruta.replace(/[\s.-]/g, "")
      return cpfValido(chave) ? { ok: true, chave, tipo } : { ok: false, problema: "CPF da chave PIX inválido" }
    }
    case "cnpj": {
      const chave = bruta.replace(/[\s./-]/g, "").toUpperCase()
      return cnpjValido(chave) ? { ok: true, chave, tipo } : { ok: false, problema: "CNPJ da chave PIX inválido" }
    }
    case "email": {
      // [I] O DICT guarda e-mails em minúsculas, com até 77 caracteres.
      const chave = bruta.toLowerCase()
      return chave.length <= 77 && EMAIL.test(chave)
        ? { ok: true, chave, tipo }
        : { ok: false, problema: "e-mail da chave PIX inválido" }
    }
    case "aleatoria": {
      const chave = bruta.toLowerCase()
      return ALEATORIA.test(chave)
        ? { ok: true, chave, tipo }
        : { ok: false, problema: "chave aleatória inválida (formato 8-4-4-4-12, com hífens)" }
    }
  }
}

function inferirTipo(bruta: string): TipoChave | "ambigua" | null {
  if (bruta.startsWith("+")) return "celular"
  if (bruta.includes("@")) return "email"
  if (ALEATORIA.test(bruta.toLowerCase())) return "aleatoria"
  const semPontuacao = bruta.replace(/[\s./-]/g, "").toUpperCase()
  if (/^[0-9A-Z]{12}\d{2}$/.test(semPontuacao)) return "cnpj"
  if (/^\d{11}$/.test(semPontuacao.replace(/[()]/g, ""))) return "ambigua"
  return null
}

/** Texto só com ASCII imprimível: tira acentos e o que não couber. */
export function paraAscii(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Nome e cidade de reserva, os mesmos de antes (compatibilidade com a configuração de produção). */
const NOME_PADRAO = "Essencia e Arte"
const CIDADE_PADRAO = "BRASIL"

/** Motivo da falha de propósito no modo demonstração (o painel mostra um aviso próprio). */
export const PIX_EM_DEMONSTRACAO = "modo demonstração: nenhum PIX é gerado"

export type ResultadoConfiguracao =
  | { ok: true; config: ConfiguracaoPix; avisos: string[] }
  | { ok: false; problemas: string[]; avisos: string[] }

/**
 * Confere a configuração do PIX (variáveis de ambiente do servidor). Sem ela
 * válida, a loja não cria pedido (decisão da Ana, item 38): o estoque não fica
 * preso a um pedido sem instrução de pagamento confiável. As mensagens não
 * repetem a chave.
 */
export function conferirConfiguracaoPix(env: Record<string, string | undefined> = process.env): ResultadoConfiguracao {
  // Modo demonstração (portfólio): nenhum PIX, nem com chave aleatória. Sem
  // configuração válida, nenhum caminho do app consegue montar um.
  if (emDemonstracao(env)) return { ok: false, problemas: [PIX_EM_DEMONSTRACAO], avisos: [] }

  const problemas: string[] = []
  const avisos: string[] = []

  const chave = normalizarChave(env.PIX_KEY, env.PIX_KEY_TYPE)
  if (!chave.ok) problemas.push(chave.problema)

  const nomeBruto = env.PIX_MERCHANT_NAME?.trim() || NOME_PADRAO
  let nome = paraAscii(nomeBruto)
  if (nome !== nomeBruto) avisos.push("nome do recebedor sem acentos ou símbolos no QR")
  if (nome.length > 25) {
    nome = nome.slice(0, 25).trim()
    avisos.push("nome do recebedor cortado em 25 caracteres no QR")
  }
  if (!nome) problemas.push("nome do recebedor vazio (PIX_MERCHANT_NAME)")

  const cidadeBruta = env.PIX_MERCHANT_CITY?.trim() || CIDADE_PADRAO
  let cidade = paraAscii(cidadeBruta).toUpperCase()
  if (cidade !== cidadeBruta.toUpperCase()) avisos.push("cidade sem acentos ou símbolos no QR")
  if (cidade.length > 15) {
    cidade = cidade.slice(0, 15).trim()
    avisos.push("cidade cortada em 15 caracteres no QR")
  }
  if (!cidade) problemas.push("cidade vazia (PIX_MERCHANT_CITY)")

  if (problemas.length > 0 || !chave.ok) return { ok: false, problemas, avisos }
  return { ok: true, config: { chave: chave.chave, tipo: chave.tipo, nome, cidade }, avisos }
}

/* ===== Montagem do BR Code ===== */

function bytes(texto: string): number {
  return Buffer.byteLength(texto, "utf8")
}

function campo(id: string, valor: string): string {
  const n = bytes(valor)
  if (n > 99) throw new Error(`campo ${id} do PIX com ${n} bytes (máximo 99)`)
  return `${id}${String(n).padStart(2, "0")}${valor}`
}

/** CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) sobre os bytes UTF-8. */
export function crc16(texto: string): string {
  let crc = 0xffff
  for (const byte of Buffer.from(texto, "utf8")) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Centavos inteiros em "1234.56", sem passar por número com vírgula flutuante. */
export function valorPix(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos <= 0) throw new Error("valor do PIX inválido")
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`
}

export const TXID = /^[A-Za-z0-9]{1,25}$/

/**
 * Copia-e-cola do PIX estático com valor. txid: o código do pedido sem o
 * hífen (PEDXXXXXXXX), para a conciliação (COE-21).
 */
export function gerarPix(config: ConfiguracaoPix, valorCentavos: number, txid: string): string {
  if (!TXID.test(txid)) throw new Error("txid do PIX inválido")
  for (const [nome, valor, max] of [["nome", config.nome, 25], ["cidade", config.cidade, 15]] as const) {
    if (!valor || valor.length > max || !/^[\x20-\x7E]+$/.test(valor)) throw new Error(`${nome} do recebedor inválido`)
  }
  const semCrc =
    campo("00", "01") + // formato do payload
    campo("01", "12") + // QR estático (reutilizável)
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", config.chave)) +
    campo("52", "0000") + // categoria do estabelecimento (não informada)
    campo("53", "986") + // real
    campo("54", valorPix(valorCentavos)) +
    campo("58", "BR") +
    campo("59", config.nome) +
    campo("60", config.cidade) +
    campo("62", campo("05", txid)) +
    "6304"
  return semCrc + crc16(semCrc)
}

/** Campos de primeiro nível de um BR Code (tamanhos em bytes). null se malformado. */
export function lerCampos(payload: string): Record<string, string> | null {
  const b = Buffer.from(payload, "utf8")
  const campos: Record<string, string> = {}
  let i = 0
  while (i < b.length) {
    if (i + 4 > b.length) return null
    const id = b.subarray(i, i + 2).toString()
    const n = Number(b.subarray(i + 2, i + 4).toString())
    if (!/^\d{2}$/.test(id) || !Number.isInteger(n) || i + 4 + n > b.length) return null
    campos[id] = b.subarray(i + 4, i + 4 + n).toString("utf8")
    i += 4 + n
  }
  return campos
}

