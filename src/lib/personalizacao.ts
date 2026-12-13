import type { WizardState } from "@/stores/wizard-store"

/**
 * Nome personalizado de uma peça: sem espaços nas pontas, ou null se a
 * personalização está desligada ou o nome ficou vazio. Só com espaços é o mesmo
 * que sem nome (COE-23): não cobra a taxa e não é gravado (o banco já gravava
 * com btrim, vazio). Mesma regra no preço, no servidor e no wizard.
 */
export function nomePersonalizado(state: Pick<WizardState, "personalization">): string | null {
  if (!state.personalization?.enabled) return null
  const nome = typeof state.personalization.name === "string" ? state.personalization.name.trim() : ""
  return nome || null
}
