import { describe, expect, it } from "vitest"
import { generatePixPayload } from "@/lib/pix"

// CRC16-CCITT-FALSE calculado à parte, sobre os BYTES em UTF-8, como os apps
// dos bancos fazem ao ler o QR. Serve de referência independente do pix.ts.
function crcReferencia(text: string): string {
  let crc = 0xffff
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Lê o TLV do EMV (id de 2 dígitos, tamanho de 2 dígitos, valor). Tamanho em bytes UTF-8. */
function tlv(payload: string): Record<string, string> {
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
function valido(payload: string): boolean {
  const campos = tlv(payload)
  const semCrc = payload.slice(0, -4)
  return campos["63"] === payload.slice(-4) && crcReferencia(semCrc) === payload.slice(-4)
}

const base = { key: "+5519999999999", merchantName: "Essencia e Arte", merchantCity: "PAULINIA", amount: 18.45 }

describe("generatePixPayload (PIX estático, padrão EMV-BR)", () => {
  it("a referência de CRC está certa (vetor conhecido do CRC16-CCITT-FALSE)", () => {
    expect(crcReferencia("123456789")).toBe("29B1")
  })

  it("monta os campos obrigatórios com os valores certos", () => {
    const p = generatePixPayload(base)
    const c = tlv(p)
    expect(c["00"]).toBe("01")
    expect(c["01"]).toBe("12") // QR estático (reutilizável)
    expect(tlv(c["26"]!)).toEqual({ "00": "br.gov.bcb.pix", "01": "+5519999999999" })
    expect(c["52"]).toBe("0000")
    expect(c["53"]).toBe("986")
    expect(c["54"]).toBe("18.45")
    expect(c["58"]).toBe("BR")
    expect(c["59"]).toBe("Essencia e Arte")
    expect(c["60"]).toBe("PAULINIA")
    expect(tlv(c["62"]!)).toEqual({ "05": "***" })
    expect(valido(p)).toBe(true)
  })

  it("valor sempre com 2 casas decimais", () => {
    expect(tlv(generatePixPayload({ ...base, amount: 0.1 }))["54"]).toBe("0.10")
    expect(tlv(generatePixPayload({ ...base, amount: 1000 }))["54"]).toBe("1000.00")
  })

  it("corta o nome em 25 e a cidade em 15 caracteres; cidade em maiúsculas", () => {
    const c = tlv(generatePixPayload({ ...base, merchantName: "N".repeat(40), merchantCity: "sao jose do rio preto" }))
    expect(c["59"]).toHaveLength(25)
    expect(c["60"]).toBe("SAO JOSE DO RIO")
  })

  it("txid: só letras e números, até 25 (pronto para levar o código do pedido)", () => {
    const c = tlv(generatePixPayload({ ...base, txid: "PED-AB12CD34" }))
    expect(tlv(c["62"]!)["05"]).toBe("PEDAB12CD34")
    expect(valido(generatePixPayload({ ...base, txid: "PED-AB12CD34" }))).toBe(true)
  })

  it("payload válido para chave e-mail e aleatória", () => {
    expect(valido(generatePixPayload({ ...base, key: "loja@exemplo.com.br" }))).toBe(true)
    expect(valido(generatePixPayload({ ...base, key: "123e4567-e12b-12d1-a456-426655440000" }))).toBe(true)
  })

  // O CRC e os tamanhos dos campos são contados em caracteres (UTF-16), não em
  // bytes: com acento no nome ou na cidade, o QR sai inválido para os bancos.
  // Hoje a produção usa nome e cidade sem acento (conferido em 2026-12-10).
  it.fails("BUG conhecido: nome com acento gera QR inválido", () => {
    expect(valido(generatePixPayload({ ...base, merchantName: "Essência & Arte" }))).toBe(true)
  })
  it.fails("BUG conhecido: cidade com acento gera QR inválido", () => {
    expect(valido(generatePixPayload({ ...base, merchantCity: "Paulínia" }))).toBe(true)
  })
})
