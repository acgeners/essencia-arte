import { Buffer } from "node:buffer"

// CRC16-CCITT-FALSE calculado à parte, sobre os BYTES em UTF-8, como os apps
// dos bancos fazem ao ler o QR. Serve de referência independente do pix.ts.
export function crcReferencia(text: string): string {
  let crc = 0xffff
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Lê o TLV do EMV (id de 2 dígitos, tamanho de 2 dígitos, valor). Tamanho em bytes UTF-8. */
export function tlv(payload: string): Record<string, string> {
  const bytes = Buffer.from(payload, "utf8")
  const out: Record<string, string> = {}
  let i = 0
  while (i < bytes.length) {
    const id = bytes.subarray(i, i + 2).toString()
    const len = Number(bytes.subarray(i + 2, i + 4).toString())
    out[id] = bytes.subarray(i + 4, i + 4 + len).toString("utf8")
    i += 4 + len
  }
  return out
}

/** Payload válido pelo padrão: TLV fecha certinho e o CRC confere. */
export function valido(payload: string): boolean {
  const campos = tlv(payload)
  const semCrc = payload.slice(0, -4)
  return campos["63"] === payload.slice(-4) && crcReferencia(semCrc) === payload.slice(-4)
}
