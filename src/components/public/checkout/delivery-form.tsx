"use client"

import { useState, useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { formatBRL } from "@/lib/format"
import { calculateCorreiosFreight } from "@/lib/pricing/freight"
import { ADDRESS_MAX } from "@/lib/address"
import type { Delivery, ShippingOption } from "@/lib/delivery"
import { ENDERECO_DE_EXEMPLO, emDemonstracao } from "@/lib/demonstracao"
import { MapPin, Truck, Package, Loader2, CheckCircle2, AlertCircle } from "lucide-react"

type CepResult = {
  street: string
  district: string
  city: string
  state: string
}

/**
 * Modo demonstração: a entrega pelos Correios com o CEP e o endereço de exemplo
 * (ENDERECO_DE_EXEMPLO), mantendo a modalidade escolhida (PAC por padrão) e o
 * frete calculado como na loja. Usada ao escolher Correios e ao abrir o checkout.
 */
export function entregaDeExemplo(delivery: Delivery, shippingOptions: ShippingOption[]): Partial<Delivery> {
  const correios = shippingOptions.filter((s) => s.name === "PAC" || s.name === "SEDEX")
  const { cep, address } = ENDERECO_DE_EXEMPLO
  const freight = calculateCorreiosFreight(cep, address.state)
  const opcao =
    correios.find((o) => o.id === delivery.shippingOptionId) ?? correios.find((o) => o.name === "PAC") ?? correios[0]
  const quote = opcao ? (opcao.name === "SEDEX" ? freight.sedex : freight.pac) : null
  return {
    type: "correios",
    cep,
    address: { ...address },
    shippingOptionId: opcao?.id ?? null,
    shippingQuote:
      opcao && quote ? { optionId: opcao.id, name: opcao.name, price: quote.price, minDays: quote.minDays, maxDays: quote.maxDays } : null,
  }
}

/**
 * Entrega da compra, na sacola (COE-13): uma vez para todos os itens. Antes era
 * um passo do wizard, repetido em cada peça, com um frete por peça.
 */
export function DeliveryForm({
  delivery,
  setDelivery,
  shippingOptions,
}: {
  delivery: Delivery
  setDelivery: (data: Partial<Delivery>) => void
  shippingOptions: ShippingOption[]
}) {

  const [cepLoading, setCepLoading] = useState(false)
  const [cepError, setCepError] = useState<string | null>(null)
  const [cepResult, setCepResult] = useState<CepResult | null>(
    delivery.address
      ? {
          street: delivery.address.street,
          district: delivery.address.district,
          city: delivery.address.city,
          state: delivery.address.state,
        }
      : null
  )
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Modo demonstração (portfólio): CEP e endereço de exemplo, sem consultar o ViaCEP. */
  const demonstracao = emDemonstracao()

  const deliveryTypes = [
    { type: "pickup" as const, label: "Retirar pessoalmente", icon: MapPin },
    { type: "correios" as const, label: "Correios", icon: Truck },
    { type: "transportadora" as const, label: "Transportadora", icon: Package },
  ]

  const correiosOptions = shippingOptions.filter(
    (s) => s.name === "PAC" || s.name === "SEDEX"
  )
  const pickupOption = shippingOptions.find((s) => s.name === "Retirar pessoalmente")
  const transportadoraOption = shippingOptions.find((s) => s.name === "Transportadora")

  /** Demonstração: entrega pelos Correios com o endereço de exemplo e o frete calculado. */
  function aplicarEnderecoDeExemplo() {
    const { address } = ENDERECO_DE_EXEMPLO
    setCepError(null)
    setCepResult({ street: address.street, district: address.district, city: address.city, state: address.state })
    setDelivery(entregaDeExemplo(delivery, shippingOptions))
  }

  async function fetchCep(rawCep: string) {
    // Demonstração: nenhum CEP sai do site.
    if (demonstracao) return
    setCepLoading(true)
    setCepError(null)
    setCepResult(null)
    setDelivery({ shippingOptionId: null, shippingQuote: null })
    try {
      const res = await fetch(`https://viacep.com.br/ws/${rawCep}/json/`)
      const data = await res.json()
      if (data.erro) {
        setCepError("CEP não encontrado. Verifique e tente novamente.")
        setDelivery({ address: null })
        return
      }
      const result: CepResult = {
        street: data.logradouro ?? "",
        district: data.bairro ?? "",
        city: data.localidade ?? "",
        state: data.uf ?? "",
      }
      setCepResult(result)
      const freight = calculateCorreiosFreight(rawCep, result.state)
      const pacOption = correiosOptions.find((opt) => opt.name === "PAC")
      const currentOption = stateSafeOption(stateSafeShippingOptionId())
      const selectedOption = currentOption ?? pacOption ?? correiosOptions[0]
      const selectedFreight =
        selectedOption?.name === "SEDEX" ? freight.sedex : freight.pac
      setDelivery({
        shippingOptionId: selectedOption?.id ?? null,
        shippingQuote: selectedOption
          ? {
              optionId: selectedOption.id,
              name: selectedOption.name,
              price: selectedFreight.price,
              minDays: selectedFreight.minDays,
              maxDays: selectedFreight.maxDays,
            }
          : null,
        address: {
          street: result.street,
          number: delivery.address?.number ?? "",
          complement: delivery.address?.complement ?? "",
          district: result.district,
          city: result.city,
          state: result.state,
        },
      })
    } catch {
      setCepError("Erro ao buscar o CEP. Verifique sua conexão.")
      setDelivery({ address: null, shippingQuote: null })
    } finally {
      setCepLoading(false)
    }
  }

  function handleCepChange(value: string) {
    if (demonstracao) return
    const digits = value.replace(/\D/g, "").slice(0, 8)
    setDelivery({ cep: digits })
    setCepError(null)
    if (digits.length < 8) {
      setCepResult(null)
      setDelivery({ shippingOptionId: null, shippingQuote: null })
      if (debounceRef.current) clearTimeout(debounceRef.current)
      return
    }
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchCep(digits), 400)
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  function formatCep(digits: string) {
    if (digits.length <= 5) return digits
    return digits.slice(0, 5) + "-" + digits.slice(5)
  }

  function stateSafeShippingOptionId() {
    return delivery.shippingOptionId
  }

  function stateSafeOption(optionId: string | null) {
    if (!optionId) return null
    return correiosOptions.find((opt) => opt.id === optionId) ?? null
  }

  // Rua e bairro vêm da consulta do CEP, mas podem estar vazios (CEP geral de
  // cidade pequena) ou desatualizados: o cliente pode corrigir. Número e
  // complemento só o cliente sabe.
  function setAddressField(
    field: "street" | "number" | "complement" | "district",
    value: string
  ) {
    if (demonstracao || !delivery.address) return
    setDelivery({ address: { ...delivery.address, [field]: value } })
  }

  function selectCorreiosOption(optionId: string) {
    const option = correiosOptions.find((opt) => opt.id === optionId)
    if (!option || !cepResult || delivery.cep.length !== 8) return
    const freight = calculateCorreiosFreight(delivery.cep, cepResult.state)
    const quote = freight
      ? option.name === "SEDEX" ? freight.sedex : freight.pac
      : null

    setDelivery({
      shippingOptionId: option.id,
      shippingQuote: quote
        ? {
            optionId: option.id,
            name: option.name,
            price: quote.price,
            minDays: quote.minDays,
            maxDays: quote.maxDays,
          }
        : null,
    })
  }

  return (
    <div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Forma de entrega">
        {deliveryTypes.map((dt) => (
          <button
            key={dt.type}
            type="button"
            aria-pressed={delivery.type === dt.type}
            onClick={() => {
              if (dt.type === "pickup") {
                setDelivery({ type: "pickup", shippingOptionId: pickupOption?.id ?? null, shippingQuote: null })
              } else if (dt.type === "transportadora") {
                setDelivery({ type: "transportadora", shippingOptionId: transportadoraOption?.id ?? null, shippingQuote: null })
              } else if (demonstracao) {
                aplicarEnderecoDeExemplo()
              } else {
                setDelivery({ type: "correios", shippingOptionId: null, shippingQuote: null })
              }
            }}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-[var(--radius-lg)] border-2 px-2 py-3 text-center transition-all duration-200",
              delivery.type === dt.type
                ? "border-primary bg-primary/5 shadow-card"
                : "border-border hover:border-primary/30"
            )}
          >
            <dt.icon aria-hidden className={cn("h-5 w-5", delivery.type === dt.type ? "text-primary" : "text-muted-foreground")} />
            <span className="text-xs font-semibold leading-tight text-foreground">{dt.label}</span>
          </button>
        ))}
      </div>

      {delivery.type === "pickup" && (
        <div className="mt-4 rounded-[var(--radius-md)] bg-primary/5 px-4 py-3">
          <p className="text-sm font-medium text-foreground">Retirada no local</p>
          <p className="mt-1 text-sm text-muted-foreground">
            O endereço e os horários de retirada são confirmados pelo WhatsApp após o pedido.
          </p>
        </div>
      )}

      {delivery.type === "correios" && (
        <div className="mt-4 space-y-5">
          <div>
            <label htmlFor="cep-entrega" className="mb-2 block text-sm font-medium text-foreground">CEP de entrega</label>
            <div className="flex items-center gap-3">
              <div className="relative">
                <input
                  id="cep-entrega"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  aria-invalid={cepError ? true : undefined}
                  aria-describedby={cepError ? "cep-entrega-erro" : undefined}
                  value={formatCep(delivery.cep)}
                  placeholder="00000-000"
                  readOnly={demonstracao}
                  data-testid="cep-entrega"
                  onChange={(e) => handleCepChange(e.target.value)}
                  className={cn(
                    "h-10 w-36 rounded-[var(--radius-md)] border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    cepError ? "border-destructive" : "border-input"
                  )}
                />
                {cepLoading && (
                  <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                )}
              </div>
              {cepResult && !cepLoading && (
                <div className="flex items-center gap-1.5 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="font-medium">{cepResult.city} - {cepResult.state}</span>
                </div>
              )}
            </div>
            {cepError && (
              <p id="cep-entrega-erro" className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden />
                {cepError}
              </p>
            )}
            {demonstracao ? (
              <p data-testid="endereco-demonstracao" className="mt-1.5 text-xs text-muted-foreground">
                Demonstração: CEP e endereço de exemplo. Nenhum CEP é consultado fora do site.
              </p>
            ) : (
              !cepResult && !cepLoading && !cepError && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Informe o CEP para calcular o frete
                </p>
              )
            )}
          </div>

          {correiosOptions.length > 0 && (
            <div className="space-y-3" role="group" aria-labelledby="modalidade-de-entrega">
              <p id="modalidade-de-entrega" className="text-sm font-medium text-foreground">Modalidade</p>
              {correiosOptions.map((opt) => {
                const freight =
                  cepResult && delivery.cep.length === 8
                    ? calculateCorreiosFreight(delivery.cep, cepResult.state)
                    : null
                const dynamicQuote = freight
                  ? opt.name === "SEDEX" ? freight.sedex : freight.pac
                  : null
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={delivery.shippingOptionId === opt.id}
                    onClick={() => selectCorreiosOption(opt.id)}
                    disabled={!dynamicQuote}
                    className={cn(
                      "flex w-full items-center justify-between rounded-[var(--radius-lg)] border-2 px-5 py-4 transition-all duration-200",
                      delivery.shippingOptionId === opt.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/30",
                      !dynamicQuote && "cursor-not-allowed opacity-60 hover:border-border"
                    )}
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{opt.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {dynamicQuote
                          ? `Prazo estimado: ${dynamicQuote.minDays} a ${dynamicQuote.maxDays} dias úteis`
                          : "Digite o CEP para calcular prazo e valor"}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-primary">
                      {dynamicQuote ? formatBRL(dynamicQuote.price) : "Calcular"}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {cepResult && delivery.address && !cepLoading && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-foreground">Endereço de entrega</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                <AddressInput
                  className="sm:col-span-4"
                  label="Rua"
                  required
                  value={delivery.address.street}
                  maxLength={ADDRESS_MAX.street}
                  autoComplete="address-line1"
                  readOnly={demonstracao}
                  onChange={(v) => setAddressField("street", v)}
                />
                <AddressInput
                  className="sm:col-span-2"
                  label="Número"
                  required
                  placeholder="Ex.: 123 ou S/N"
                  value={delivery.address.number}
                  maxLength={ADDRESS_MAX.number}
                  readOnly={demonstracao}
                  onChange={(v) => setAddressField("number", v)}
                />
                <AddressInput
                  className="sm:col-span-3"
                  label="Complemento (opcional)"
                  placeholder="Apto, bloco, referência"
                  value={delivery.address.complement}
                  maxLength={ADDRESS_MAX.complement}
                  autoComplete="address-line2"
                  readOnly={demonstracao}
                  onChange={(v) => setAddressField("complement", v)}
                />
                <AddressInput
                  className="sm:col-span-3"
                  label="Bairro"
                  required
                  value={delivery.address.district}
                  maxLength={ADDRESS_MAX.district}
                  readOnly={demonstracao}
                  onChange={(v) => setAddressField("district", v)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {delivery.type === "transportadora" && (
        <div className="mt-4 rounded-[var(--radius-md)] bg-muted/50 px-4 py-3">
          <p className="text-sm font-medium text-foreground">Transportadora / Motoboy</p>
          <p className="mt-1 text-sm text-muted-foreground">
            O valor e o prazo são combinados pelo WhatsApp após a confirmação do pedido.
          </p>
        </div>
      )}
    </div>
  )
}

function AddressInput({
  label,
  value,
  onChange,
  required,
  className,
  ...props
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
  placeholder?: string
  maxLength?: number
  autoComplete?: string
  readOnly?: boolean
}) {
  const missing = required && !value.trim()
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      <input
        type="text"
        value={value}
        required={required}
        aria-invalid={missing || undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-10 w-full rounded-[var(--radius-md)] border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          missing ? "border-primary/50" : "border-input"
        )}
        {...props}
      />
    </label>
  )
}
