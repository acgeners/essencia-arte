// Código TOTP (RFC 6238: HMAC-SHA1, 30 s, 6 dígitos), o mesmo de um aplicativo
// autenticador, para os testes do painel no ambiente LOCAL (SEC-18). O segredo é
// o que o Auth devolve no cadastro do fator (base32).
import { createHmac } from "node:crypto"

function base32(segredo) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits = ""
  for (const c of segredo.replace(/=+$/, "").toUpperCase()) {
    const v = alfabeto.indexOf(c)
    if (v < 0) throw new Error("segredo TOTP fora do base32")
    bits += v.toString(2).padStart(5, "0")
  }
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

/** O código da janela de 30 s que contém `instante` (ms), deslocada em `janelas`. */
export function codigoTotp(segredo, { instante = Date.now(), janelas = 0 } = {}) {
  const contador = Math.floor(instante / 30000) + janelas
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(contador))
  const h = createHmac("sha1", base32(segredo)).update(msg).digest()
  const o = h[h.length - 1] & 0xf
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1_000_000).padStart(6, "0")
}
