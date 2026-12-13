import { describe, expect, it } from "vitest"
import {
  cnpjValido,
  conferirConfiguracaoPix,
  cpfValido,
  gerarPix,
  lerCampos,
  normalizarChave,
  valorPix,
  type ConfiguracaoPix,
} from "@/lib/pix"
import { crcReferencia, tlv, valido } from "../fixtures/pix"

const config: ConfiguracaoPix = { chave: "+5519999999999", tipo: "celular", nome: "Essencia e Arte", cidade: "PAULINIA" }

describe("gerarPix (BR Code estático)", () => {
  it("a referência de CRC está certa (vetor conhecido do CRC16-CCITT-FALSE)", () => {
    expect(crcReferencia("123456789")).toBe("29B1")
  })

  it("monta os campos obrigatórios, com o txid do pedido (COE-21)", () => {
    const p = gerarPix(config, 1845, "PEDAB23CD45")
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
    expect(tlv(c["62"]!)).toEqual({ "05": "PEDAB23CD45" })
    expect(valido(p)).toBe(true)
  })

  it("valor a partir de centavos inteiros, sempre com 2 casas", () => {
    expect(valorPix(10)).toBe("0.10")
    expect(valorPix(100000)).toBe("1000.00")
    expect(valorPix(2270)).toBe("22.70")
    expect(() => valorPix(0)).toThrow()
    expect(() => valorPix(10.5)).toThrow()
  })

  it("txid: só letras e números, até 25; nome e cidade só ASCII e no tamanho", () => {
    expect(() => gerarPix(config, 100, "PED-AB12CD34")).toThrow()
    expect(() => gerarPix(config, 100, "A".repeat(26))).toThrow()
    expect(() => gerarPix({ ...config, nome: "Essência" }, 100, "PEDX")).toThrow()
    expect(() => gerarPix({ ...config, cidade: "X".repeat(16) }, 100, "PEDX")).toThrow()
  })

  it("payload válido para cada tipo de chave", () => {
    for (const chave of ["loja@exemplo.com.br", "123e4567-e12b-12d1-a456-426655440000", "12345678909", "12ABC34501DE35"]) {
      expect(valido(gerarPix({ ...config, chave }, 500, "PEDTESTE234"))).toBe(true)
    }
  })

  it("lerCampos lê o que gerarPix monta e recusa TLV quebrado", () => {
    const p = gerarPix(config, 775, "PEDAAAAAAAA")
    expect(lerCampos(p)?.["54"]).toBe("7.75")
    expect(lerCampos(p.slice(0, -3))).toBeNull()
  })
})

describe("COE-22 (regressão): configuração conferida e normalizada antes de qualquer pedido", () => {
  it("acento no nome e na cidade sai sem acento no QR, com tamanho e CRC certos em bytes", () => {
    const r = conferirConfiguracaoPix({ PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "Essência e Arte", PIX_MERCHANT_CITY: "Paulínia" })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.config.nome).toBe("Essencia e Arte")
    expect(r.config.cidade).toBe("PAULINIA")
    expect(r.avisos).toEqual(["nome do recebedor sem acentos ou símbolos no QR", "cidade sem acentos ou símbolos no QR"])
    const p = gerarPix(r.config, 1000, "PEDTESTE234")
    expect(p).toContain("5915Essencia e Arte")
    expect(valido(p)).toBe(true)
  })

  it("celular sem +55 e sem tipo declarado: recusado como ambíguo (o erro de 2026-12-08)", () => {
    const r = conferirConfiguracaoPix({ PIX_KEY: "19999999999" })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.problemas[0]).toContain("pode ser CPF ou celular")
    expect(r.problemas.join()).not.toContain("19999999999") // a mensagem não repete a chave
  })

  it("com o tipo declarado, 11 dígitos são lidos sem ambiguidade (CPF continua aceito)", () => {
    expect(normalizarChave("19999999999", "celular")).toEqual({ ok: true, chave: "+5519999999999", tipo: "celular" })
    expect(normalizarChave("(19) 99999-9999", "celular")).toEqual({ ok: true, chave: "+5519999999999", tipo: "celular" })
    expect(normalizarChave("123.456.789-09", "cpf")).toEqual({ ok: true, chave: "12345678909", tipo: "cpf" })
    expect(normalizarChave("12345678900", "cpf").ok).toBe(false) // dígito verificador errado
    expect(normalizarChave("19999999999", "cpf").ok).toBe(false) // um celular declarado como CPF não passa por acaso
  })
})

describe("normalizarChave: formatos do DICT (manual §2.5.1)", () => {
  it("sem tipo declarado, só formatos inequívocos", () => {
    expect(normalizarChave("+55 19 99999-9999")).toEqual({ ok: true, chave: "+5519999999999", tipo: "celular" })
    expect(normalizarChave("Loja@Exemplo.com.br")).toEqual({ ok: true, chave: "loja@exemplo.com.br", tipo: "email" })
    expect(normalizarChave("123E4567-E12B-12D1-A456-426655440000")).toEqual({
      ok: true,
      chave: "123e4567-e12b-12d1-a456-426655440000",
      tipo: "aleatoria",
    })
    expect(normalizarChave("00.038.166/0001-05")).toEqual({ ok: true, chave: "00038166000105", tipo: "cnpj" })
    expect(normalizarChave("12.ABC.345/01DE-35")).toEqual({ ok: true, chave: "12ABC34501DE35", tipo: "cnpj" })
  })

  it("recusa celular fora do formato, CNPJ com dígito errado, chave vazia e tipo desconhecido", () => {
    expect(normalizarChave("+551999999999").ok).toBe(false) // 8 dígitos: não é celular
    expect(normalizarChave("+5519899999999").ok).toBe(false) // celular começa com 9
    expect(normalizarChave("+1 415 555 0100").ok).toBe(false) // só +55
    expect(normalizarChave("00038166000106").ok).toBe(false)
    expect(normalizarChave("").ok).toBe(false)
    expect(normalizarChave(undefined).ok).toBe(false)
    expect(normalizarChave("loja@exemplo.com", "telefone").ok).toBe(false)
    expect(normalizarChave("loja@exemplo.com", "celular").ok).toBe(false)
  })

  it("dígitos verificadores: CPF e CNPJ (inclusive o alfanumérico do exemplo do manual)", () => {
    expect(cpfValido("12345678909")).toBe(true)
    expect(cpfValido("11111111111")).toBe(false)
    expect(cnpjValido("00038166000105")).toBe(true) // CNPJ do BCB
    expect(cnpjValido("12ABC34501DE35")).toBe(true)
    expect(cnpjValido("12ABC34501DE36")).toBe(false)
  })
})

describe("conferirConfiguracaoPix", () => {
  it("a configuração de produção conferida em 2026-12-10 (celular +55, nome e cidade) continua válida", () => {
    const r = conferirConfiguracaoPix({ PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "Essencia e Arte", PIX_MERCHANT_CITY: "PAULINIA" })
    expect(r).toEqual({ ok: true, avisos: [], config: { ...config } })
  })

  it("sem nome e cidade, usa os valores de antes (compatibilidade)", () => {
    const r = conferirConfiguracaoPix({ PIX_KEY: "+5519999999999" })
    expect(r.ok && r.config.nome).toBe("Essencia e Arte")
    expect(r.ok && r.config.cidade).toBe("BRASIL")
  })

  it("nome e cidade longos são cortados no limite, com aviso", () => {
    const r = conferirConfiguracaoPix({ PIX_KEY: "+5519999999999", PIX_MERCHANT_NAME: "N".repeat(40), PIX_MERCHANT_CITY: "sao jose do rio preto" })
    expect(r.ok && r.config.nome).toHaveLength(25)
    expect(r.ok && r.config.cidade).toBe("SAO JOSE DO RIO")
    expect(r.avisos).toContain("nome do recebedor cortado em 25 caracteres no QR")
  })

  it("sem chave: recusada", () => {
    expect(conferirConfiguracaoPix({})).toMatchObject({ ok: false, problemas: ["chave PIX não configurada (PIX_KEY)"] })
  })
})
